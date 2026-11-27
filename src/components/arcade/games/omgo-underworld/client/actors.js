// Spielfigur und Fahrzeuge in der Welt: Steuerung (fester Zeitschritt), Ein- und Aussteigen, Darstellung.
//
// Fahrzeuge:
//   • geparkte Autos sind Teil der Stadtbeschreibung (instanziert gezeichnet, Kollision als Rechteck)
//   • steigt der Spieler in eins ein, wird es zu einem beweglichen Fahrzeug mit eigenem Zustand (bleibt im Spielstand,
//     auch an dem Ort, an dem es abgestellt wurde); das geparkte Original verschwindet dauerhaft
//   • bewegliche Fahrzeuge kollidieren über drei Stützkreise; das gefahrene ist davon ausgenommen
// Fahrphysik: shared/vehicleSim.js (Rig von OMGO RACING). Fußgänger: shared/playerSim.js.
// Milestone 3: geparkte Autos müssen erst aufgebrochen werden (Dauer nach Wert, evtl. Alarm), Kapern meldet den
// Fahrer als Zeugen, Zielen dreht die Figur (aimYaw), Haken für Händler/Garage/Straßenverkauf (hooks).
import * as THREE from 'three'
import { createPlayerSim, stepPlayer } from '../shared/playerSim.js'
import {
  createVehicle,
  stepVehicle,
  vehicleSnapshot,
  vehicleSpeed,
  doorPoint,
  VEHICLE_TICK,
} from '../shared/vehicleSim.js'
import { VEHICLE_TYPES, vehicleKey } from '../shared/vehicles.js'
import { groundHeight } from '../shared/cityGen.js'
import { CITY, PLAYER } from '../shared/config.js'
import { INTERIORS, carHitDamage } from '../shared/interiors.js'
import { breakInTime } from '../shared/economy.js'
import { createCharacterView } from './character.js'
import { createVehicleView } from './vehicleView.js'

const C = CITY.cell
const HR = CITY.halfRoad
const ENTER_TIME = 0.55
const EXIT_TIME = 0.45
const SEAT = new THREE.Vector3(0.36, 0.06, -0.2) // Fahrersitz (links), relativ zur Fahrzeugmitte (Kopf unter dem Dach)

export function createActors({
  scene,
  city,
  collision,
  library,
  materials,
  store,
  audio,
  onEvent,
  onTaken,
  life = null,
  interiors = null,
  hooks = null,
}) {
  const state = () => store.state
  const world = {
    // statische Hindernisse, danach die Verkehrsautos (life)
    collide(x, z, r, out, skip) {
      const res = collision.resolveCircle(x, z, r, out, skip)
      if (life) life.pushOut(res.x, res.z, r, res)
      hooks?.pushOut?.(res.x, res.z, r, res)
      return res
    },
    ground: (x, z) => groundHeight(city, x, z),
    surface(x, z) {
      const c = city.get(Math.floor(x / C), Math.floor(z / C))
      if (!c) return 'grass'
      const lx = x - c.ox
      const lz = z - c.oz
      if (lx < HR || lx > C - HR || lz < HR || lz > C - HR) return 'road'
      return c.base > 0 ? 'curb' : 'grass'
    },
  }

  // ---------- Spieler ----------
  const st = state()
  const sim = createPlayerSim({
    x: st.player.x,
    z: st.player.z,
    yaw: st.player.yaw,
    stamina: st.player.stamina,
  })
  sim.y = world.ground(sim.x, sim.z)
  const view = createCharacterView(library.get('char:player'), materials)
  scene.add(view.root)
  const player = {
    sim,
    view,
    mode: 'foot',
    t: 0,
    vehicle: null,
    prev: { x: sim.x, y: sim.y, z: sim.z, yaw: sim.yaw },
    interactT: 0,
    from: null,
    to: null,
  }
  const scratch = {}

  // ---------- Fahrzeuge ----------
  const vehicles = new Map()

  function addColliders(entry) {
    const v = entry.v
    const T = VEHICLE_TYPES[v.type]
    const r = T.wid / 2
    const off = T.len / 2 - r
    const fx = Math.sin(v.k.yaw)
    const fz = Math.cos(v.k.yaw)
    for (let n = 0; n < 3; n++) {
      const t = (1 - n) * off
      collision.add({ x: v.k.x + fx * t, z: v.k.z + fz * t, r, tag: 'vehicle', id: `${v.id}#${n}` })
    }
  }
  function removeColliders(entry) {
    for (let n = 0; n < 3; n++) collision.remove(`${entry.v.id}#${n}`)
  }

  function spawnVehicle(desc) {
    const v = createVehicle(desc)
    v.k.y = world.ground(desc.x, desc.z)
    const asset = library.get(vehicleKey(desc.type, desc.paint))
    const vw = createVehicleView(asset, materials)
    scene.add(vw.root)
    const entry = { v, view: vw, prev: { x: v.k.x, y: v.k.y, z: v.k.z, yaw: v.k.yaw } }
    vehicles.set(v.id, entry)
    vw.update(v, 0, { night: 0, driven: false })
    return entry
  }

  // Spielstand wiederherstellen
  for (const d of st.vehicles) {
    const e = spawnVehicle(d)
    if (d.id !== st.driving) addColliders(e)
  }
  if (st.driving && vehicles.has(st.driving)) {
    player.mode = 'driving'
    player.vehicle = vehicles.get(st.driving)
  }

  /** Geparktes Auto zu einem beweglichen Fahrzeug machen */
  function takeParked(p) {
    const s = state()
    collision.remove(p.id)
    s.takenParked.push(p.id)
    const e = spawnVehicle({ id: p.id, type: p.type, paint: p.paint, x: p.x, z: p.z, yaw: p.yaw })
    s.vehicles.push(vehicleSnapshot(e.v))
    onTaken()
    return e
  }

  /** Nächstes erreichbares Fahrzeug (Tür in Reichweite) – bewegliche und geparkte */
  function nearestVehicle() {
    const px = sim.x
    const pz = sim.z
    let best = null
    let bd = PLAYER.reach
    const consider = (kind, ref, x, z, yaw, type) => {
      const T = VEHICLE_TYPES[type]
      // Abstand zur Karosserie (Rechteck in Fahrzeugachsen)
      const dx = px - x
      const dz = pz - z
      const c = Math.cos(yaw)
      const s = Math.sin(yaw)
      const lx = dx * c - dz * s
      const lz = dx * s + dz * c
      const ex = Math.max(0, Math.abs(lx) - T.wid / 2)
      const ez = Math.max(0, Math.abs(lz) - T.len / 2)
      const d = Math.hypot(ex, ez)
      if (d < bd) {
        bd = d
        best = { kind, ref, type, d }
      }
    }
    for (const e of vehicles.values())
      if (e !== player.vehicle) consider('dynamic', e, e.v.k.x, e.v.k.z, e.v.k.yaw, e.v.type)
    const taken = new Set(state().takenParked)
    const ci = Math.floor(px / C)
    const cj = Math.floor(pz / C)
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const cell = city.get(i, j)
        if (!cell) continue
        for (const p of cell.parked)
          if (!taken.has(p.id)) consider('parked', p, p.x, p.z, p.yaw, p.type)
      }
    return best
  }

  /** Geparktes Auto aufbrechen (Dauer nach Wert), danach einsteigen */
  function breakIn(target) {
    const d = doorPoint(
      { k: { x: target.ref.x, z: target.ref.z, yaw: target.ref.yaw }, type: target.type },
      1,
      0.55,
    )
    player.mode = 'breakin'
    player.t = 0
    player.breakT = breakInTime(target.type)
    player.target = target
    player.from = { x: sim.x, z: sim.z, yaw: sim.yaw }
    player.to = { x: d.x, z: d.z, yaw: target.ref.yaw - Math.PI / 2 }
    sim.vx = sim.vz = 0
    audio.play('breakin')
  }

  function enter(target) {
    if (target.kind === 'parked' && player.mode !== 'breakin') return breakIn(target)
    const e = target.kind === 'parked' ? takeParked(target.ref) : target.ref
    if (target.kind === 'parked') onEvent('theft', { type: target.type, x: e.v.k.x, z: e.v.k.z })
    removeColliders(e)
    player.vehicle = e
    player.mode = 'entering'
    player.t = 0
    const door = doorPoint(e.v, 1, 0.55)
    player.from = { x: sim.x, z: sim.z, yaw: sim.yaw }
    player.to = { x: door.x, z: door.z, yaw: e.v.k.yaw - Math.PI / 2 }
    sim.vx = sim.vz = 0
    const s = state()
    s.driving = e.v.id
    s.stats.carsEntered++
    audio.play('doorOpen')
  }

  function exit() {
    const e = player.vehicle
    if (!e) return
    if (vehicleSpeed(e.v) > 6) {
      onEvent('toast', { text: 'Erst langsamer werden, dann aussteigen.', kind: 'warn' })
      return
    }
    // Fahrertür frei? Sonst Beifahrerseite
    let door = doorPoint(e.v, 1, 0.75)
    if (collision.blocked(door.x, door.z, PLAYER.radius)) {
      const other = doorPoint(e.v, -1, 0.75)
      if (collision.blocked(other.x, other.z, PLAYER.radius)) {
        onEvent('toast', { text: 'Kein Platz zum Aussteigen.', kind: 'warn' })
        return
      }
      door = other
    }
    e.v.k.v *= 0.2
    player.mode = 'exiting'
    player.t = 0
    player.to = { x: door.x, z: door.z, yaw: e.v.k.yaw }
    audio.play('doorOpen')
  }

  /** Begehbares Gebäude, dessen Tür in Reichweite ist */
  function nearestDoor() {
    const ci = Math.floor(sim.x / C)
    const cj = Math.floor(sim.z / C)
    let best = null
    let bd = 1.9
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const cell = city.get(i, j)
        if (!cell) continue
        for (const b of cell.buildings) {
          if (!b.enter) continue
          const d = Math.hypot(
            b.door.x + b.door.nx * 0.8 - sim.x,
            b.door.z + b.door.nz * 0.8 - sim.z,
          )
          if (d < bd) {
            bd = d
            best = b
          }
        }
      }
    return best
  }

  /** Verkehrsauto kapern: Fahrer flieht, Auto wird ein bewegliches Fahrzeug des Spielers */
  function hijack(agent) {
    const s = state()
    const { driver, ...desc } = life.takeAgent(agent, s.stats.carsStolen ?? 0)
    s.stats.carsStolen = (s.stats.carsStolen ?? 0) + 1
    onEvent('hijack', { driver, x: desc.x, z: desc.z })
    const e = spawnVehicle(desc)
    s.vehicles.push(vehicleSnapshot(e.v))
    onEvent('toast', { text: 'Fahrer rausgezogen – das Auto gehört jetzt dir.', kind: 'info' })
    enter({ kind: 'dynamic', ref: e, type: desc.type })
  }

  function teleport(x, z, yaw) {
    sim.x = player.prev.x = x
    sim.z = player.prev.z = z
    sim.yaw = player.prev.yaw = yaw
    sim.vx = sim.vz = 0
    sim.y = player.prev.y = world.ground(x, z)
  }

  function interact() {
    if (hooks?.interact?.('pre')) return
    if (player.mode === 'driving') return exit()
    if (player.mode !== 'foot' || sim.dodgeT > 0 || sim.downT > 0) return
    // drinnen: Aktionspunkte (Tür, Bett, Theke)
    if (interiors?.current) {
      const spot = interiors.spotAt(sim.x, sim.z)
      if (!spot) return
      if (spot.action === 'exit') {
        const out = interiors.exit()
        teleport(out.x, out.z, out.yaw)
        audio.play('door')
        onEvent('interior', null)
      } else onEvent('spot', spot)
      return
    }
    const door = nearestDoor()
    if (door && hooks?.canEnter && !hooks.canEnter(door)) {
      onEvent('toast', {
        text: 'Geschlossen. (Einen Überfall planst du über das Handy.)',
        kind: 'info',
      })
      return
    }
    if (door) {
      const pos = interiors.enter(door)
      teleport(pos.x, pos.z, pos.yaw)
      audio.play('door')
      onEvent('interior', {
        kind: door.enter,
        name: door.enter === 'home' ? INTERIORS.home.name : (door.sign?.text ?? 'Laden'),
      })
      return
    }
    // Straßenverkauf vor dem Auto, wenn der Passant näher steht als das Auto
    const t = nearestVehicle()
    if (hooks?.interact?.('post', t ? t.d + 0.8 : Infinity)) return
    if (t) return enter(t)
    const agent = life?.hijackable(sim.x, sim.z)
    if (agent) hijack(agent)
  }

  /** Von einem Verkehrsauto erfasst */
  function hitByCar(e) {
    if (player.mode !== 'foot' || sim.downT > 0) return
    const s = state()
    const dmg = carHitDamage(e.speed)
    s.player.health = Math.max(0, s.player.health - dmg)
    sim.downT = 1.4
    sim.vx = e.nx * Math.min(9, e.speed * 0.7)
    sim.vz = e.nz * Math.min(9, e.speed * 0.7)
    sim.crouch = false
    audio.play('thud', 1)
    audio.play('hurt')
    onEvent('damage', { amount: dmg })
    if (s.player.health <= 0) onEvent('ko')
  }

  let regenT = 0

  // ---------- Fester Schritt ----------
  /** controls: { mx, mz, sprint, walk, dodge, crouch (umschalten), throttle, brake, steer, handbrake } */
  function step(c) {
    const dt = VEHICLE_TICK
    const s = state()
    player.prev.x = sim.x
    player.prev.y = sim.y
    player.prev.z = sim.z
    player.prev.yaw = sim.yaw
    for (const e of vehicles.values()) {
      e.prev.x = e.v.k.x
      e.prev.y = e.v.k.y
      e.prev.z = e.v.k.z
      e.prev.yaw = e.v.k.yaw
    }
    // Energydrink-Wirkung und langsame Erholung bis 40 Gesundheit
    if (s.player.boost > 0) {
      s.player.boost = Math.max(0, s.player.boost - dt)
      sim.boostT = s.player.boost
    }
    regenT += dt
    if (regenT > 1) {
      regenT = 0
      if (s.player.health < 40 && s.player.health > 0)
        s.player.health = Math.min(40, s.player.health + 1)
    }
    if (player.mode === 'foot') {
      if (c.crouch) sim.crouch = !sim.crouch
      const before = sim.distance
      const dodging = sim.dodgeT > 0
      stepPlayer(sim, c, dt, world, scratch)
      // Zielen: Figur blickt in Schussrichtung (läuft dabei seitlich/rückwärts weiter)
      if (c.aimYaw != null && sim.dodgeT <= 0 && sim.downT <= 0) sim.yaw = c.aimYaw
      if (!dodging && sim.dodgeT > 0) audio.play('dodge')
      s.stats.walked += sim.distance - before
    } else if (player.mode === 'driving') {
      const e = player.vehicle
      const v = e.v
      const ox = v.k.x
      const oz = v.k.z
      stepVehicle(
        v,
        { throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: c.handbrake },
        world,
      )
      s.stats.driven += Math.hypot(v.k.x - ox, v.k.z - oz)
      s.stats.maxSpeed = Math.max(s.stats.maxSpeed, vehicleSpeed(v))
      if (v.impact > 2.5) {
        onEvent('impact', { strength: v.impact })
        audio.play('crash', Math.min(1, v.impact / 18))
      }
      sim.x = v.k.x
      sim.z = v.k.z
      sim.y = v.k.y
      sim.yaw = v.k.yaw
    } else if (player.mode === 'breakin') {
      player.t += dt
      const a = Math.min(1, player.t / 0.3)
      sim.x = player.from.x + (player.to.x - player.from.x) * a
      sim.z = player.from.z + (player.to.z - player.from.z) * a
      sim.yaw = lerpAngle(player.from.yaw, player.to.yaw, a)
      sim.y = world.ground(sim.x, sim.z)
      // abbrechen mit Bewegung
      if (player.t > 0.35 && Math.hypot(c.mx, c.mz) > 0.6) {
        player.mode = 'foot'
        player.target = null
      } else if (player.t >= player.breakT) {
        const target = player.target
        player.target = null
        if (state().takenParked.includes(target.ref.id)) player.mode = 'foot'
        else enter(target)
      }
    } else if (player.mode === 'entering') {
      player.t += dt
      const a = Math.min(1, player.t / (ENTER_TIME * 0.6))
      sim.x = player.from.x + (player.to.x - player.from.x) * a
      sim.z = player.from.z + (player.to.z - player.from.z) * a
      sim.yaw = lerpAngle(player.from.yaw, player.to.yaw, a)
      sim.y = world.ground(sim.x, sim.z)
      if (player.t >= ENTER_TIME) {
        player.mode = 'driving'
        audio.play('doorClose')
      }
    } else if (player.mode === 'exiting') {
      player.t += dt
      const e = player.vehicle
      stepVehicle(e.v, { throttle: 0, brake: 1, steer: 0, handbrake: true }, world)
      if (player.t >= EXIT_TIME) {
        sim.x = player.to.x
        sim.z = player.to.z
        sim.yaw = player.to.yaw
        sim.y = world.ground(sim.x, sim.z)
        sim.vx = sim.vz = 0
        addColliders(e)
        syncVehicle(e)
        player.vehicle = null
        player.mode = 'foot'
        s.driving = null
        audio.play('doorClose')
      }
    }
  }

  function syncVehicle(e) {
    const s = state()
    const snap = vehicleSnapshot(e.v)
    const n = s.vehicles.findIndex((x) => x.id === snap.id)
    if (n >= 0) s.vehicles[n] = snap
    else s.vehicles.push(snap)
  }

  // ---------- Darstellung ----------
  let stepPhase = 0
  /** Zusätzliche Haltung aus dem Kampf (client/combat.js): aim, twoHand, swing, swingKind, hands */
  const pose = {
    aim: false,
    twoHand: false,
    swing: 0,
    swingKind: 'fists',
    hands: false,
    reload: 0,
    flinch: 0,
  }
  function render(alpha, dt, night) {
    const lerp = (a, b) => a + (b - a) * alpha
    const p = player
    const driving = p.mode === 'driving' || p.mode === 'exiting'
    for (const e of vehicles.values()) {
      const k = e.v.k
      const x = k.x
      const z = k.z
      const yaw = k.yaw
      const y = k.y
      k.x = lerp(e.prev.x, x)
      k.z = lerp(e.prev.z, z)
      k.y = lerp(e.prev.y, y)
      k.yaw = lerpAngle(e.prev.yaw, yaw, alpha)
      e.view.update(e.v, dt, { night, driven: e === p.vehicle && p.mode !== 'entering' })
      k.x = x
      k.z = z
      k.y = y
      k.yaw = yaw
    }
    const anim = {
      down: sim.downT > 0,
      gait: sim.gait,
      speed: sim.speed,
      crouch: sim.crouch,
      dodge: sim.dodgeT > 0 ? 1 - sim.dodgeT / PLAYER.dodgeTime : 0,
      seated: false,
      enter: 0,
      interact: 0,
      turn: 0,
      aim: p.mode === 'foot' && pose.aim,
      twoHand: pose.twoHand,
      swing: p.mode === 'foot' ? pose.swing : 0,
      swingKind: pose.swingKind,
      hands: pose.hands,
      reload: p.mode === 'foot' ? pose.reload : 0,
      flinch: pose.flinch,
    }
    pose.flinch = Math.max(0, pose.flinch - dt * 4)
    if (p.mode === 'breakin') {
      view.root.position.set(sim.x, sim.y, sim.z)
      view.root.rotation.set(0, sim.yaw, 0)
      anim.gait = 'idle'
      anim.speed = 0
      // am Türschloss hantieren
      anim.interact = 0.35 + Math.sin(p.t * 9) * 0.15
    }
    if (p.mode === 'driving' || p.mode === 'entering' || p.mode === 'exiting') {
      const e = p.vehicle
      const inside =
        p.mode === 'driving' ||
        (p.mode === 'entering' && p.t > ENTER_TIME * 0.6) ||
        (p.mode === 'exiting' && p.t < EXIT_TIME * 0.5)
      if (inside) {
        // im Auto: sitzend am Fahrerplatz, folgt der Karosserie
        e.view.root.updateMatrixWorld()
        const seat = SEAT.clone().applyMatrix4(e.view.root.matrixWorld)
        view.root.position.copy(seat)
        view.root.rotation.set(0, e.view.root.rotation.y, 0)
        anim.seated = true
        anim.gait = 'idle'
        anim.speed = 0
      } else {
        view.root.position.set(sim.x, sim.y, sim.z)
        view.root.rotation.set(0, sim.yaw, 0)
        anim.gait = 'idle'
        anim.speed = 0
        anim.interact = p.mode === 'entering' ? p.t / (ENTER_TIME * 0.6) : 0
        anim.enter = p.mode === 'exiting' ? 1 - (p.t - EXIT_TIME * 0.5) / (EXIT_TIME * 0.5) : 0
      }
    } else if (p.mode !== 'breakin') {
      view.root.position.set(lerp(p.prev.x, sim.x), lerp(p.prev.y, sim.y), lerp(p.prev.z, sim.z))
      view.root.rotation.set(0, lerpAngle(p.prev.yaw, sim.yaw, alpha), 0)
    }
    const phase = view.animate(anim, dt)
    // Schritte bei jedem Aufsetzen
    if (!driving && p.mode === 'foot' && sim.speed > 0.6 && sim.gait !== 'dodge') {
      const k = Math.floor(phase / Math.PI)
      if (k !== stepPhase) {
        stepPhase = k
        const surf = world.surface(sim.x, sim.z)
        audio.play(
          surf === 'grass' ? 'stepGrass' : 'step',
          sim.gait === 'sprint' ? 1.3 : sim.gait === 'walk' || sim.crouch ? 0.6 : 1,
        )
      }
    }
    return driving
  }

  /** Hinweis für die Oberfläche (Interaktion) */
  function hint() {
    const pre = hooks?.hint?.('pre')
    if (pre) return pre
    if (player.mode === 'driving') return { key: 'E', text: 'Aussteigen' }
    if (player.mode !== 'foot' || sim.downT > 0) return null
    if (interiors?.current) {
      const spot = interiors.spotAt(sim.x, sim.z)
      return spot ? { key: 'E', text: spot.label } : null
    }
    const door = nearestDoor()
    if (door && hooks?.canEnter && !hooks.canEnter(door))
      return { key: 'E', text: 'First Liberty Bank (geschlossen)' }
    if (door)
      return {
        key: 'E',
        text: `Betreten · ${door.enter === 'home' ? INTERIORS.home.name : (door.sign?.text ?? 'Laden')}`,
      }
    const t = nearestVehicle()
    const post = hooks?.hint?.('post', t ? t.d + 0.8 : Infinity)
    if (post) return post
    if (t) {
      const T = VEHICLE_TYPES[t.type]
      return {
        key: 'E',
        text:
          t.kind === 'parked'
            ? `Aufbrechen · ${T.name} (${T.class})`
            : `Einsteigen · ${T.name} (${T.class})`,
      }
    }
    const agent = life?.hijackable(sim.x, sim.z)
    if (agent) return { key: 'E', text: `Fahrer rausziehen · ${VEHICLE_TYPES[agent.type].name}` }
    return null
  }

  /** Fortschritt einer laufenden Aktion (Aufbrechen) für die Oberfläche */
  function progress() {
    if (player.mode !== 'breakin') return null
    return { label: 'Schloss knacken …', t: player.t / player.breakT }
  }

  /** Gefahrenes Auto abgeben (Verkauf, Auftrag): Spieler steht daneben, das Auto verschwindet */
  function consumeDriven() {
    const e = player.vehicle
    if (!e) return
    const door = doorPoint(e.v, 1, 0.9)
    vehicles.delete(e.v.id)
    e.view.dispose()
    const s = state()
    s.vehicles = s.vehicles.filter((x) => x.id !== e.v.id)
    s.driving = null
    player.vehicle = null
    player.mode = 'foot'
    const free = collision.blocked(door.x, door.z, PLAYER.radius) ? doorPoint(e.v, -1, 0.9) : door
    teleport(free.x, free.z, e.v.k.yaw)
    audio.play('doorClose')
  }

  /** Fahrzeug in die Welt setzen (Ausparken, Lieferung) – Modell muss geladen sein */
  function addVehicle(desc) {
    const e = spawnVehicle(desc)
    addColliders(e)
    state().vehicles.push(vehicleSnapshot(e.v))
    return e
  }

  /** Neue Lackfarbe (Garage): Modell tauschen */
  function repaint(e, paint) {
    e.v.paint = paint
    e.view.dispose()
    e.view = createVehicleView(library.get(vehicleKey(e.v.type, paint)), materials)
    scene.add(e.view.root)
    e.view.update(e.v, 0, { night: 0, driven: e === player.vehicle })
    syncVehicle(e)
  }

  /** Aktuelle Werte in den Spielstand schreiben (vor dem Speichern) */
  function writeState() {
    const s = state()
    s.player.x = sim.x
    s.player.z = sim.z
    s.player.yaw = sim.yaw
    s.player.stamina = sim.stamina
    for (const e of vehicles.values()) syncVehicle(e)
    s.driving =
      player.mode === 'driving' || player.mode === 'exiting' || player.mode === 'entering'
        ? (player.vehicle?.v.id ?? null)
        : null
  }

  function dispose() {
    view.dispose()
    for (const e of vehicles.values()) e.view.dispose()
    vehicles.clear()
  }

  return {
    player,
    vehicles,
    world,
    step,
    render,
    interact,
    hint,
    hitByCar,
    teleport,
    writeState,
    dispose,
    pose,
    progress,
    consumeDriven,
    addVehicle,
    repaint,
    get driving() {
      return player.mode === 'driving' ? player.vehicle : null
    },
    focus() {
      return { x: sim.x, y: sim.y, z: sim.z }
    },
  }
}

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}
