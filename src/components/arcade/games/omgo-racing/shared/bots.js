// KI-Fahrer. Bots erzeugen nur Eingaben (Gas, Bremse, Lenkung, Drift, Item) und fahren damit über dieselbe
// Physik wie Menschen – keine Tempo-Boni, keine Abkürzungen durch Wände.
//
// Bausteine:
//   Rennlinie        je Linie ein geglätteter Versatz zur Mitte (Relaxation → Ideallinie), daraus ein
//                    Geschwindigkeitsprofil (Kurvenradius + Bremswege)
//   Routenwahl       Abkürzungen / alternative Routen je nach Schwierigkeit und Lage
//   Zustände         drive | recover (rückwärts frei fahren) | reset
//   Hindernisse      Karts vor einem, Minen und Öl → seitlicher Ausweichversatz
//   Drift            vor Kurven einleiten, Driftwinkel regeln, Charge bis zur Ziel-Stufe halten, lösen bei
//                    Kurvenausgang oder wenn zu weit eingedreht
//   Items            situationsabhängige Nutzung (Schwierigkeit bestimmt Logik und Reaktionszeit)
import { BOT_DIFFICULTY, DRIFT, KART, ITEM_FREQUENCY } from './config.js'
import { BTN, driftTier } from './physics.js'

import { ITEMS } from './items.js'
import { clamp, wrapAngle, lerp } from './math.js'

const LAT_ACCEL = 16 // m/s² – erlaubte Querbeschleunigung im Geschwindigkeitsprofil (knapp unter dem Grip-Limit des Fahrzeug-Rigs)
const BOT_TURNIN_TICKS = 14 // Bots lenken erst ein …
const BOT_KICK_TICKS = 15 // … und tippen dann so lange die Handbremse an
const BRAKE = 15
const BOT_DRIFT_GAIN = 1.6 // Kurskorrektur im Drift (rad/s je rad Abweichung, × steerGain)
const BOT_DRIFT_OVERTURN = 0.15 // Kursabweichung nach innen (rad), ab der Bots den Drift durch Gegenlenken beenden

/** Rennlinien und Geschwindigkeitsprofile einer Strecke (einmal berechnet, an der Strecke zwischengespeichert). */
export function trackAI(track) {
  if (track._ai) return track._ai
  const out = []
  for (const p of track.paths) {
    const n = p.n
    const o = new Float32Array(n)
    const lx = new Float32Array(n)
    const lz = new Float32Array(n)
    const idx = (i) => (p.closed ? (i + n) % n : clamp(i, 0, n - 1))
    for (let it = 0; it < 220; it++) {
      for (let i = 0; i < n; i++) {
        if (!p.closed && (i < 3 || i > n - 4)) continue
        const a = idx(i - 2)
        const b = idx(i + 2)
        const ax = p.x[a] - p.tz[a] * o[a]
        const az = p.z[a] + p.tx[a] * o[a]
        const bx = p.x[b] - p.tz[b] * o[b]
        const bz = p.z[b] + p.tx[b] * o[b]
        const mx = (ax + bx) / 2
        const mz = (az + bz) / 2
        const want = (mx - p.x[i]) * -p.tz[i] + (mz - p.z[i]) * p.tx[i]
        const lim = Math.max(0, p.hw[i] - (p.edge[i] === 1 ? 4.6 : 3.4)) // am Abgrund mehr Abstand
        o[i] = clamp(lerp(o[i], want, 0.5), -lim, lim)
      }
    }
    for (let i = 0; i < n; i++) {
      lx[i] = p.x[i] - p.tz[i] * o[i]
      lz[i] = p.z[i] + p.tx[i] * o[i]
    }
    // Krümmung der Linie → Kurvengeschwindigkeit
    const vmax = new Float32Array(n)
    const curv = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const a = idx(i - 4)
      const b = idx(i + 4)
      const ax = lx[i] - lx[a]
      const az = lz[i] - lz[a]
      const bx = lx[b] - lx[i]
      const bz = lz[b] - lz[i]
      const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz)
      const dist = Math.hypot(ax, az) + Math.hypot(bx, bz)
      const c = dist > 0.1 ? ang / dist : 0
      curv[i] = c
      vmax[i] = Math.min(KART.maxSpeed * 1.05, Math.sqrt(LAT_ACCEL / Math.max(1e-4, Math.abs(c))))
      // ohne Geländer vorsichtiger (kein Rutschen über die Kante)
      if (p.edge[i] === 1 && !p.gap[i]) vmax[i] = Math.min(vmax[i], Math.sqrt((LAT_ACCEL * 0.7) / Math.max(1e-4, Math.abs(c))))
    }
    // Bremswege rückwärts propagieren (zweimal bei geschlossener Linie)
    for (let pass = 0; pass < (p.closed ? 2 : 1); pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const nx = p.closed ? (i + 1) % n : i + 1
        if (nx >= n) continue
        vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[nx] ** 2 + 2 * BRAKE * p.step))
      }
    }
    // Lücken: Mindesttempo davor sicherstellen (Sprung muss klappen)
    out.push({ o, lx, lz, vmax, curv })
  }
  track._ai = { paths: out }
  return track._ai
}

/**
 * Gehirn eines Bots (oder Autopilot nach dem Zieleinlauf).
 * think() → { btn, steer }, startThrottle(sekundenBisGo) → 0/1
 */
export function createBrain(kart, race, difficulty, rng) {
  const D = BOT_DIFFICULTY[difficulty] ?? BOT_DIFFICULTY.normal
  const track = race.track
  const ai = trackAI(track)
  const main = track.main
  const L = track.L

  let state = 'drive'
  let stuckT = 0
  let recoverT = 0
  let recoveries = 0
  let lateral = 0 // Ausweichversatz
  let noisePhase = rng() * 100
  let mistakeT = 0
  let mistakeSteer = 0
  let driftKick = 0 // verbleibende Ticks des Handbremsen-Kicks
  let driftAge = 0 // Sekunden seit Beginn des aktuellen Drifts
  let driftDir = 0
  let driftCooldown = 0
  let liftHold = 0 // Gas gelöst: mindestens so lange (Ticks), damit kein ungewollter Gas-Tap-Drift entsteht
  let itemAt = null
  let holdItemT = 0
  let lastItem = null
  const routeChoice = new Map() // branchId → { lap, take }
  // Start: geplanter Zeitpunkt für das Gas (Sekunden vor GO)
  const startSkill = { easy: 0.15, normal: 0.5, hard: 0.8, insane: 0.97 }[difficulty] ?? 0.5
  const startAt = rng() < startSkill ? lerp(1.0, 0.5, rng()) : rng() < 0.5 ? 0.15 : 2.6 + rng() * 0.3

  function startThrottle(left) {
    return left <= startAt ? 1 : 0
  }

  function wantsBranch(br) {
    const rec = routeChoice.get(br.id)
    if (rec && rec.lap === kart.lap) return rec.take
    let chance = br.kind === 'shortcut' ? D.shortcut : 0.15 + D.shortcut * 0.5
    // Sprung über Lücken nur mit genug Tempo bzw. Boost
    const hasGap = br.gap.some((g) => g === 1)
    if (hasGap) chance = D.shortcut >= 1 ? 0.85 : D.shortcut * 0.3
    const take = rng() < chance
    routeChoice.set(br.id, { lap: kart.lap, take })
    return take
  }

  /** Punkt auf der geplanten Route dist Meter voraus (path, s). */
  function routeAhead(path, s, dist) {
    if (path.kind === 'main') {
      let best = null
      for (const br of track.paths) {
        if (br.kind === 'main') continue
        let rel = br.mainS0 - s
        if (rel < -1) rel += L
        if (rel >= -1 && rel <= dist + 2 && wantsBranch(br)) {
          if (!best || rel < best.rel) best = { br, rel }
        }
      }
      if (best) return { path: best.br, s: clamp(dist - best.rel, 0, best.br.length) }
      return { path: main, s: s + dist }
    }
    if (s + dist <= path.length) return { path, s: s + dist }
    return { path: main, s: path.mainS1 + (s + dist - path.length) }
  }

  function linePoint(path, s, extraLat) {
    const pa = ai.paths[path.index]
    const pt = track.pointAt(path, s)
    const o = pa.o[pt.idx] * D.line + extraLat
    // an Abgründen mehr Abstand zur Kante halten
    const lim = Math.max(0, pt.hw - (path.edge[pt.idx] === 1 ? 3.8 : 2.6))
    const off = clamp(o, -lim, lim)
    return { x: pt.x - pt.tz * off, z: pt.z + pt.tx * off, idx: pt.idx, curv: pa.curv[pt.idx], vmax: pa.vmax[pt.idx] }
  }

  function think() {
    const p = kart.p
    const q = kart.q ?? track.query(p.x, p.y, p.z)
    let btn = 0
    let steer = 0
    const dt = 1 / 60
    driftCooldown = Math.max(0, driftCooldown - dt)
    driftAge = kart.p.drift ? driftAge + dt : 0

    if (p.fallT > 0 || p.spinT > 0) {
      driftKick = 0
      return { btn: BTN.throttle, steer: 0 }
    }

    // ---------- Festgefahren / falsche Richtung ----------
    if (state === 'recover') {
      recoverT -= dt
      const err = wrapAngle(Math.atan2(q.tx, q.tz) - p.yaw)
      if (recoverT <= 0) state = 'drive'
      return { btn: BTN.brake, steer: clamp(err * 2, -1, 1) }
    }
    if (race.phase === 'race' && Math.abs(p.v) < 3 && p.grounded) stuckT += dt
    else stuckT = Math.max(0, stuckT - dt * 2)
    if (stuckT > 1.3) {
      stuckT = 0
      recoveries++
      if (recoveries >= 3 || p.resetCd > 0) {
        recoveries = 0
        return { btn: BTN.reset, steer: 0 }
      }
      state = 'recover'
      recoverT = 0.9
    }
    if (kart.wrongWay && p.resetCd <= 0) return { btn: BTN.reset, steer: 0 }
    if (Math.abs(p.v) > 8) recoveries = 0

    // ---------- Ziel voraus ----------
    const speed = Math.max(0, p.v)
    const look = (9 + speed * 0.4) * D.look
    noisePhase += dt * (0.7 + rng() * 0.2)
    const noise = Math.sin(noisePhase) * D.noise * 3 + Math.sin(noisePhase * 2.7) * D.noise * 1.5

    // Ausweichen: Karts vor einem und Gefahren auf der Linie
    let avoidWant = 0
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    const rx = -fz
    const rz = fx
    for (const o2 of race.karts) {
      if (o2 === kart) continue
      const dx = o2.p.x - p.x
      const dz = o2.p.z - p.z
      const fwd = dx * fx + dz * fz
      const side = dx * rx + dz * rz
      if (fwd > 0 && fwd < 24 && Math.abs(side) < 4.4) {
        // schnellerer Hintermann zieht seitlich vorbei (Richtung mit mehr Platz)
        const closing = Math.max(0, p.v - o2.p.v)
        if (closing < 0.5 && fwd > 6) continue
        const roomRight = q.hw - q.lateral
        const roomLeft = q.hw + q.lateral
        const away = Math.abs(side) > 0.4 ? (side > 0 ? -1 : 1) : roomRight > roomLeft ? 1 : -1
        avoidWant += away * (4.9 - Math.abs(side)) * D.avoid * (1 - D.aggression * 0.3)
      }
    }
    for (const h of race.hazards) {
      const dx = h.x - p.x
      const dz = h.z - p.z
      const fwd = dx * fx + dz * fz
      const side = dx * rx + dz * rz
      if (fwd > 0 && fwd < 45 && Math.abs(side) < 5) avoidWant += (side > 0 ? -1 : 1) * (5.4 - Math.abs(side)) * D.avoid
    }
    lateral += (clamp(avoidWant, -7, 7) - lateral) * Math.min(1, dt * 3)

    const r = routeAhead(q.path, q.s, look)
    const tgt = linePoint(r.path, r.s, lateral + noise)
    const want = Math.atan2(tgt.x - p.x, tgt.z - p.z)
    const err = wrapAngle(want - (p.yaw + p.slip)) // Fahrtrichtung, nicht Nase (im Drift weichen beide stark ab)
    steer = clamp(-err * D.steerGain, -1, 1)

    // Fahrfehler (vor allem Easy)
    mistakeT -= dt
    if (mistakeT <= 0 && rng() < D.mistakes * dt * 6) {
      mistakeT = 0.4 + rng() * 0.6
      mistakeSteer = (rng() - 0.5) * 1.6
    }
    if (mistakeT > 0) steer = clamp(steer + mistakeSteer, -1, 1)

    // ---------- Tempo ----------
    let vTarget = Infinity
    for (const f of [0.15, 0.5, 1]) {
      const rr = routeAhead(q.path, q.s, look * f + 3)
      const pa = ai.paths[rr.path.index]
      const idx = track.pointAt(rr.path, rr.s).idx
      vTarget = Math.min(vTarget, pa.vmax[idx] * D.brakeLate)
    }
    vTarget = Math.min(vTarget, KART.maxSpeed * D.speed * (p.boostT > 0 ? 1 + p.boostP : 1))
    // Vor Lücken (Schluchtsprung) Vollgas
    if (r.path.gap && r.path.gap[tgt.idx]) vTarget = Infinity
    if (liftHold > 0) liftHold--
    else if (speed < vTarget + 0.5) btn |= BTN.throttle
    else if (p.prevBtn & BTN.throttle) liftHold = 24
    else if (speed > vTarget + 5 && !p.drift) btn |= BTN.brake
    // Bremsen mit eingeschlagener Lenkung nur dosiert (jeder zweite Tick) – volle Bremse verlagert so viel Last nach
    // vorn, dass das Heck ausbricht (gewollt für Brems-Drifts, nicht für Bots auf der Ideallinie)
    if (btn & BTN.brake && Math.abs(steer) > 0.35 && !p.drift && (race.tick & 1)) btn &= ~BTN.brake
    // starke Fehlausrichtung bei niedrigem Tempo: Gas bleibt, Lenkung macht das
    if (Math.abs(err) > 1.4 && speed > 15) btn = (btn & ~BTN.throttle) | BTN.brake

    // ---------- Drift ----------
    const ahead = routeAhead(q.path, q.s, 20 + speed * 0.35)
    const curvAhead = ai.paths[ahead.path.index].curv[track.pointAt(ahead.path, ahead.s).idx]
    const dirAhead = Math.sign(curvAhead) // Lenkrichtung (rechts +, positive Krümmung = Rechtskurve)
    // Drift-Kurven: mittlere Radien mit Platz (Haarnadeln und schmale Stellen fahren Bots auf Grip)
    const sharp = Math.abs(curvAhead) > 1 / 130 && Math.abs(curvAhead) < 1 / 45 && q.hw >= 12.5
    // Wie ein Fahrer mit Hecktriebler: erst einlenken, dann Handbremse antippen (das Heck bricht aus), den Drift mit
    // Gas und Lenkung halten und am Kurvenausgang gegenlenken bzw. Gas lösen, bis sich das Auto fängt (→ Mini-Turbo).
    if (driftKick > 0) {
      driftKick--
      btn |= BTN.throttle
      btn &= ~BTN.brake
      if (driftKick < BOT_KICK_TICKS) btn |= BTN.drift // erst nach dem Einlenken die Handbremse
      steer = driftDir
    } else if (p.drift) {
      const d = p.drift
      const tier = driftTier(p.charge)
      const curveGoes = Math.abs(curvAhead) > 1 / 110 && Math.sign(dirAhead) === d
      const enough = tier >= D.maxTier
      const inside = -err * d // > 0: Ziel liegt kurveninnen
      let exit = false
      if (driftAge < 0.45) exit = Math.abs(err) > 1.2 // Einleiten: erst ausschwingen lassen
      else if (!curveGoes && (tier >= 1 || Math.abs(err) > 0.5)) exit = true
      else if (enough && Math.abs(curvAhead) < 1 / 70) exit = true
      else if (Math.abs(err) > 1.0) exit = true
      else if (inside < -BOT_DRIFT_OVERTURN) exit = true // zu weit eingedreht → aufrichten
      btn |= BTN.throttle
      btn &= ~BTN.brake
      if (exit) {
        // abfangen: Lenkung loslassen (der Nachlauf stellt die Räder in Fahrtrichtung) und Gas lösen
        steer = 0
        btn &= ~BTN.throttle
      } else if (driftAge < 0.45) steer = d
      else {
        // Driftlenkung: Ziel innen → weiter einlenken (größerer Winkel, engerer Bogen), außen → weniger
        steer = d * clamp(0.55 + inside * 3, 0, 1)
      }
    } else if (sharp && speed > DRIFT.minSpeed + 4 && driftCooldown <= 0 && p.grounded && !q.offroad) {
      driftCooldown = 1.6
      if (rng() < D.drift) {
        driftKick = BOT_TURNIN_TICKS + BOT_KICK_TICKS
        driftDir = dirAhead
        steer = driftDir
        btn |= BTN.throttle
      }
    }

    // ---------- Items ----------
    if (kart.item && kart.roulette <= 0) {
      if (kart.item !== lastItem || itemAt == null) {
        lastItem = kart.item
        itemAt = race.clock + lerp(D.itemDelay[0], D.itemDelay[1], rng())
        holdItemT = 0
      }
      holdItemT += dt
      if (race.clock >= itemAt && wantUse(kart.item, Math.abs(curvAhead), q)) {
        btn |= BTN.item
        itemAt = race.clock + 0.4 + D.reaction // Pause zwischen Triple-Schüssen
      }
    } else {
      lastItem = null
      itemAt = null
    }
    // Item-Taste nur als Flanke: jeden zweiten Tick loslassen
    if (btn & BTN.item && p.prevBtn & BTN.item) btn &= ~BTN.item

    return { btn, steer }
  }

  function wantUse(id, curv, q) {
    const p = kart.p
    if (D.items < 0.5) return rng() < 0.03 // Easy: irgendwann, ohne Plan
    const n = race.karts.length
    const near = (r) => race.karts.filter((o2) => o2 !== kart && !o2.finished && Math.hypot(o2.p.x - p.x, o2.p.z - p.z) < r)
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    switch (id) {
      case 'turbo':
        return curv < 1 / 120 || q.offroad || holdItemT > 6
      case 'mega':
        return curv < 1 / 90 || holdItemT > 3
      case 'rocket':
        return kart.place > 1 || holdItemT > 8
      case 'triple':
        return race.karts.some((o2) => {
          if (o2 === kart) return false
          const dx = o2.p.x - p.x
          const dz = o2.p.z - p.z
          const d = Math.hypot(dx, dz)
          return d < 80 && d > 6 && (dx * fx + dz * fz) / d > 0.96
        }) || holdItemT > 10
      case 'mine':
      case 'oil': {
        const behind = race.karts.some((o2) => {
          if (o2 === kart) return false
          const dx = o2.p.x - p.x
          const dz = o2.p.z - p.z
          const d = Math.hypot(dx, dz)
          return d < 40 && (dx * fx + dz * fz) < 0
        })
        return behind || holdItemT > 9 || (kart.place === 1 && D.aggression < 0.5)
      }
      case 'shield': {
        const threat = race.projectiles.some((pr) => pr.owner !== kart.id && Math.hypot(pr.x - p.x, pr.z - p.z) < 70)
        return threat || holdItemT > 12 || D.aggression < 0.4
      }
      case 'emp':
        return near(ITEMS.emp.radius * 0.8).length >= (n > 3 ? 2 : 1) || holdItemT > 8
      case 'shockwave':
        return near(ITEMS.shockwave.radius * 0.7).length >= 1 || holdItemT > 10
      case 'chaos':
        return true
      default:
        return true
    }
  }

  return { think, startThrottle, difficulty }
}

export { ITEM_FREQUENCY }
