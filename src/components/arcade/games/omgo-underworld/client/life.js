// Belebte Stadt: verbindet Verkehr und Fußgänger (shared/traffic.js, shared/crowd.js) mit Spieler, Kollision,
// Darstellung und Ton.
//
//   • Verkehrsautos sind für Spieler und Spielerauto feste Hindernisse (zwei Stützkreise je Auto); rammt der Spieler
//     eines, wird es gestoßen und bleibt kurz stehen
//   • Spielerauto auf dem Gehweg oder mit Tempo nahe Passanten: sie fliehen; erwischt es jemanden, geht er zu Boden
//   • Kapern: steht ein Verkehrsauto (fast) still, holt der Spieler den Fahrer heraus – der flieht zu Fuß
// Dichte richtet sich nach Bezirk, Uhrzeit, Wetter und Qualitätsstufe.
import { createTraffic } from '../shared/traffic.js'
import { createCrowd } from '../shared/crowd.js'
import { VEHICLE_TYPES } from '../shared/vehicles.js'
import { PLAYER } from '../shared/config.js'
import { createTrafficView } from '../render/traffic.js'
import { createCrowdView } from '../render/crowd.js'

const DENSITY = { low: 0.45, medium: 0.7, high: 1, ultra: 1.25 }

export function createLife({ scene, library, materials, collision, ground, surface, audio }) {
  const traffic = createTraffic()
  const crowd = createCrowd()
  const trafficView = createTrafficView({ scene, library, materials })
  const crowdView = createCrowdView({ scene, library, materials, capacity: 96 })
  const world = { collide: (x, z, r, out) => collision.resolveCircle(x, z, r, out) }
  const stats = { cars: 0, peds: 0 }
  const obstacles = []

  /** Kreis aus den Verkehrsautos schieben (für Spieler und Spielerauto). Rückgabe wie resolveCircle (out) */
  function pushOut(x, z, r, out) {
    for (const a of traffic.agents) {
      const fx = Math.sin(a.yaw)
      const fz = Math.cos(a.yaw)
      const rr = a.wid / 2
      const off = a.len / 2 - rr
      for (const t of [off, 0, -off]) {
        const cx = a.x + fx * t
        const cz = a.z + fz * t
        const dx = x - cx
        const dz = z - cz
        const d = Math.hypot(dx, dz)
        if (d >= r + rr || d < 1e-6) continue
        const depth = r + rr - d
        x += (dx / d) * depth
        z += (dz / d) * depth
        out.hit = true
        if (depth > (out.depth ?? 0)) {
          out.depth = depth
          out.nx = dx / d
          out.nz = dz / d
          out.tag = 'traffic'
        }
      }
    }
    out.x = x
    out.z = z
    return out
  }

  /**
   * Pro Bild. ctx: { dt, time (Ampeltakt), hour, rain, focus, quality, playerOnFoot: { x, z } | null,
   * playerCar: { x, z, yaw, type, speed, vx, vz } | null, parked: [{ x, z, len }] (abgestellte Spielerautos),
   * visible (Stadt im Bild?) } → Ereignisse für die Engine
   */
  function update(ctx) {
    const out = []
    const density = DENSITY[ctx.quality] ?? 1
    obstacles.length = 0
    for (const p of crowd.peds)
      if (p.mode !== 'clerk' && p.mode !== 'down' && p.mode !== 'dead')
        obstacles.push({ x: p.x, z: p.z, r: 0.35, kind: 'ped', ref: p })
    for (const p of crowd.peds)
      if (p.mode === 'down' || p.mode === 'dead')
        obstacles.push({ x: p.x, z: p.z, r: 0.6, kind: 'down', ref: p })
    if (ctx.playerOnFoot)
      obstacles.push({ x: ctx.playerOnFoot.x, z: ctx.playerOnFoot.z, r: 0.4, kind: 'player' })
    if (ctx.playerCar)
      obstacles.push({
        x: ctx.playerCar.x,
        z: ctx.playerCar.z,
        half: VEHICLE_TYPES[ctx.playerCar.type].len / 2,
        kind: 'player',
      })
    for (const v of ctx.parked) obstacles.push({ x: v.x, z: v.z, half: v.len / 2, kind: 'car' })
    const events = traffic.step(ctx.dt, {
      time: ctx.time,
      hour: ctx.hour,
      focus: ctx.focus,
      obstacles,
      player: ctx.playerOnFoot
        ? { x: ctx.playerOnFoot.x, z: ctx.playerOnFoot.z, r: PLAYER.radius, onFoot: true }
        : null,
      density,
      blocked: (x, z) => collision.blocked(x, z, 1.2),
    })
    for (const e of events) {
      if (e.type === 'hitPed') {
        crowd.knock(e.ref, e.nx, e.nz, e.speed)
        crowd.scare(e.ref.x, e.ref.z, 9)
        audio.play('thud', Math.min(1, e.speed / 14))
      } else if (e.type === 'honk') audio.play('honk', e)
      else if (e.type === 'hitPlayer') out.push(e)
    }
    crowd.step(ctx.dt, {
      time: ctx.time,
      hour: ctx.hour,
      rain: ctx.rain,
      focus: ctx.focus,
      player: ctx.playerOnFoot,
      density,
      world,
    })
    // Spielerauto gegen Verkehr und Passanten
    const car = ctx.playerCar
    if (car && car.speed > 1) {
      const T = VEHICLE_TYPES[car.type]
      const fx = Math.sin(car.yaw)
      const fz = Math.cos(car.yaw)
      for (const a of traffic.agents) {
        const d = Math.hypot(a.x - car.x, a.z - car.z)
        if (d < (a.len + T.len) / 2 + 0.3 && d > 1e-3) {
          const along = ((a.x - car.x) * fx + (a.z - car.z) * fz) / d
          if (along > 0.2 && a.stun <= 0) {
            traffic.bump(a, (a.x - car.x) / d, (a.z - car.z) / d, car.speed)
            audio.play('honk', a)
          }
        }
      }
      for (const p of crowd.peds) {
        if (p.mode === 'clerk' || p.mode === 'down' || p.mode === 'dead') continue
        const dx = p.x - car.x
        const dz = p.z - car.z
        const along = dx * fx + dz * fz
        const lat = Math.abs(dx * fz - dz * fx)
        if (Math.abs(along) < T.len / 2 + 0.3 && lat < T.wid / 2 + 0.3 && car.speed > 2.5) {
          crowd.knock(p, fx, fz, car.speed)
          // schwerer Aufprall kann tödlich sein
          if (car.speed > 6) crowd.hurt(p, (car.speed - 6) * 6, fx, fz)
          audio.play('thud', Math.min(1, car.speed / 14))
          out.push({ type: 'pedHit', speed: car.speed, ped: p })
        }
      }
      // Auto auf dem Gehweg oder schnell vorbei: Passanten in der Nähe fliehen
      if (surface(car.x, car.z) === 'curb' || car.speed > 14)
        crowd.scare(car.x + fx * 4, car.z + fz * 4, car.speed > 14 ? 5 : 8)
    }
    stats.cars = traffic.agents.length
    stats.peds = crowd.peds.length
    const visible = ctx.visible !== false
    trafficView.update(traffic.agents, ctx.beam, visible)
    // drinnen nur der Verkäufer (steht im Innenraum), draußen alle
    crowdView.update(
      visible ? crowd.peds : crowd.peds.filter((p) => p.mode === 'clerk'),
      ground,
      true,
    )
    return out
  }

  /** Steht ein kaperbares Verkehrsauto in Reichweite? (langsam, Tür nah) */
  function hijackable(x, z) {
    let best = null
    let bd = PLAYER.reach + 0.6
    for (const a of traffic.agents) {
      if (a.v > 3.5) continue
      const d = Math.hypot(a.x - x, a.z - z) - a.wid / 2
      if (d < bd) {
        bd = d
        best = a
      }
    }
    return best
  }

  /** Verkehrsauto übernehmen: Fahrer steigt aus und flieht; Rückgabe: Beschreibung für ein bewegliches Fahrzeug */
  function takeAgent(a, n) {
    traffic.remove(a)
    const lx = Math.cos(a.yaw)
    const lz = -Math.sin(a.yaw)
    const driver = crowd.make(0, 0, 0, {
      x: a.x + lx * 1.6,
      z: a.z + lz * 1.6,
      mode: 'flee',
      timer: 5,
      threat: { x: a.x, z: a.z },
    })
    return {
      driver, // Zeuge des Fahrzeugraubs
      id: `tr:${Date.now().toString(36)}:${n}`,
      type: a.type,
      paint: a.paint,
      x: a.x,
      z: a.z,
      yaw: a.yaw,
    }
  }

  /** Verkäufer im Laden */
  const clerk = (x, z, yaw) => crowd.addClerk(x, z, yaw, 0)
  const removeClerk = () => crowd.removeClerks()

  function dispose() {
    trafficView.dispose()
    crowdView.dispose()
  }

  return {
    traffic,
    crowd,
    update,
    pushOut,
    hijackable,
    takeAgent,
    clerk,
    removeClerk,
    updateSignals: trafficView.updateSignals,
    stats,
    dispose,
  }
}
