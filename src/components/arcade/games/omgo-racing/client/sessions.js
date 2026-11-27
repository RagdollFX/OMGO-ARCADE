// Spielsitzungen – einheitliche Schnittstelle für die Darstellung:
//
//   createLocalSession   Offline-Rennen gegen Bots / Zeitfahren: die komplette Rennlogik läuft im Browser
//                        (kein Server, keine Netzwerkverbindung nötig – der Bot-Modus ist dauerhaft verfügbar)
//   createNetSession     LAN-Multiplayer: der Host-Server ist autoritativ. Das eigene Kart wird lokal
//                        vorhergesagt (Client-Side Prediction) und bei jedem Snapshot mit dem Serverzustand
//                        abgeglichen (Reconciliation: Serverzustand + noch nicht bestätigte Eingaben neu simulieren).
//                        Andere Karts werden auf denselben Zeitpunkt wie das eigene hochgerechnet (sonst wären
//                        sie um Verzögerung + Ping zurück und Kollisionen passierten neben dem sichtbaren Auto);
//                        Zuschauer ohne eigenes Kart sehen sie zwischen zwei Snapshots interpoliert.
//
// Sitzung: { kind, track, laps, mode, localId, karts[], boxes[], hazards[], projectiles[], phase, time, timer,
//            step(dt, input) → events[], pose(kart) → interpolierte Darstellung, results(), dispose() }
import { TICK, NET } from '../shared/config.js'
import { createRace } from '../shared/race.js'
import { getTrack } from '../shared/tracks/index.js'
import { createKartPhysics, stepKart, copyPhys, PHYS_FIELDS } from '../shared/physics.js'
import { encodeInput, decodeSnapshot, quantizeSteer, applyStatus, MSG } from '../shared/protocol.js'
import { wrapAngle } from '../shared/math.js'
import { createGhostRecorder, loadGhost, ghostPose } from './ghost.js'

const MAX_STEPS = 6

function lerpPose(prev, cur, a, out) {
  out.x = prev.x + (cur.x - prev.x) * a
  out.y = prev.y + (cur.y - prev.y) * a
  out.z = prev.z + (cur.z - prev.z) * a
  out.yaw = prev.yaw + wrapAngle(cur.yaw - prev.yaw) * a
  return out
}

// ---------------------------------------------------------------------------------------------------------
export function createLocalSession({ settings, racers, localId = 1, playerName = 'Du' }) {
  const race = createRace({ ...settings, racers, seed: settings.seed ?? Math.floor(Math.random() * 2 ** 31) })
  const track = race.track
  let acc = 0
  let paused = false
  const prev = new Map(race.karts.map((k) => [k.id, { x: k.p.x, y: k.p.y, z: k.p.z, yaw: k.p.yaw }]))
  let alpha = 1
  const recorder = settings.mode === 'timetrial' ? createGhostRecorder() : null
  const ghost = settings.mode === 'timetrial' ? loadGhost(track.id, race.laps) : null
  void playerName

  const s = {
    kind: 'local',
    track,
    race,
    laps: race.laps,
    mode: race.mode,
    settings,
    localId,
    recorder,
    ghost,
    get karts() {
      return race.karts
    },
    get boxes() {
      return race.boxes
    },
    get hazards() {
      return race.hazards
    },
    get projectiles() {
      return race.projectiles
    },
    get phase() {
      return race.phase
    },
    get time() {
      return race.time
    },
    get timer() {
      return race.phase === 'intro' ? race.introT : race.countdown
    },
    get paused() {
      return paused
    },
    setPaused(v) {
      paused = v
    },
    step(dt, input) {
      if (paused || race.phase === 'done') return race.drainEvents()
      acc += Math.min(dt, 0.1)
      let n = 0
      while (acc >= TICK && n < MAX_STEPS) {
        acc -= TICK
        n++
        for (const k of race.karts) {
          const pv = prev.get(k.id)
          if (pv) Object.assign(pv, { x: k.p.x, y: k.p.y, z: k.p.z, yaw: k.p.yaw })
          else prev.set(k.id, { x: k.p.x, y: k.p.y, z: k.p.z, yaw: k.p.yaw })
        }
        const cmd = input ? input.sample(TICK) : { btn: 0, steer: 0 }
        race.setInput(localId, cmd.btn, cmd.steer)
        race.step()
        if (recorder && race.phase === 'race') {
          const me = race.byId.get(localId)
          if (me && !me.finished) recorder.record(me.p)
        }
      }
      if (n === MAX_STEPS) acc = 0
      alpha = acc / TICK
      return race.drainEvents()
    },
    pose(k, out = {}) {
      const pv = prev.get(k.id)
      // Teleport (Zurücksetzen) nicht interpolieren
      if (!pv || Math.abs(pv.x - k.p.x) + Math.abs(pv.z - k.p.z) > 8) return lerpPose(k.p, k.p, 1, out)
      return lerpPose(pv, k.p, alpha, out)
    },
    ghostPose(out) {
      return ghost && race.phase === 'race' ? ghostPose(ghost, race.time, out) : null
    },
    results: () => race.results(),
    abort() {
      race.end('quit')
    },
    dispose() {},
  }
  return s
}

// ---------------------------------------------------------------------------------------------------------
export function createNetSession(conn, start) {
  const track = getTrack(start.settings.track)
  const localId = start.you
  const mirror = {
    track,
    karts: [],
    byId: new Map(),
    boxes: track.boxes.map((b) => ({ ...b, active: start.settings.items !== 'off' })),
    hazards: [],
    projectiles: [],
    phase: 'intro',
    time: 0,
    timer: 0,
    tick: start.tick ?? 0,
  }
  const events = []
  const snaps = [] // { tick, karts: Map(id → state), projectiles }
  let renderTick = null
  let seq = 0
  let acc = 0
  const pending = [] // nicht bestätigte Eingaben
  const smoothOff = { x: 0, y: 0, z: 0 }
  const qbuf = {}
  let ended = null
  const offs = []

  function setRoster(racers) {
    const keep = new Set(racers.map((r) => r.id))
    for (const k of mirror.karts.slice()) {
      if (!keep.has(k.id)) {
        mirror.karts.splice(mirror.karts.indexOf(k), 1)
        mirror.byId.delete(k.id)
      }
    }
    for (const r of racers) {
      let k = mirror.byId.get(r.id)
      if (!k) {
        const spawn = track.gridSlot(mirror.karts.length)
        k = { id: r.id, p: createKartPhysics(spawn), view: createKartPhysics(spawn), lap: 0, place: mirror.karts.length + 1, item: null, itemCount: 0, rouletteOn: false, finished: false, bestLap: null, lapTimes: [], stats: {} }
        mirror.karts.push(k)
        mirror.byId.set(r.id, k)
      }
      Object.assign(k, { name: r.name, color: r.color, cosmetics: r.cosmetics, isBot: r.isBot })
    }
  }
  setRoster(start.racers)

  // ---------- Andere Karts in der Gegenwart des eigenen Karts ----------
  // Das eigene Kart ist um die noch unbestätigten Eingaben (pending) voraus – das entspricht Ping + Puffer
  // des Servers. Die anderen Karts werden aus dem neuesten Snapshot um genau diese Zeit weitergerechnet
  // (Tempo und Drehrate aus den letzten zwei Snapshots, Bahn leicht gekrümmt). So liegt das sichtbare Auto dort,
  // wo der Server es für die Kollision mit dir sieht. Sprünge bei neuen Snapshots werden weich ausgeblendet.
  const MAX_LEAD = 0.35 // s – weiter wird nicht geraten
  const predicted = new Map() // id → { x, y, z, yaw }
  const corr = new Map() // id → { x, y, z, yaw } Korrektur, die abklingt

  function predictPose(id, out) {
    const n = snaps.length
    if (!n) return false
    const sb = snaps[n - 1].karts.get(id)
    if (!sb) return false
    const prev = n > 1 ? snaps[n - 2] : null
    const sa = prev?.karts.get(id)
    let vx = 0
    let vy = 0
    let vz = 0
    let w = 0
    if (sa) {
      const span = (snaps[n - 1].tick - prev.tick) * TICK
      const dx = sb.x - sa.x
      const dz = sb.z - sa.z
      if (span > 0 && Math.abs(dx) + Math.abs(dz) < 8) {
        vx = dx / span
        vy = (sb.y - sa.y) / span
        vz = dz / span
        w = wrapAngle(sb.yaw - sa.yaw) / span
      }
    }
    const t = Math.min(MAX_LEAD, pending.length * TICK)
    const h = (w * t) / 2
    const c = Math.cos(h)
    const s = Math.sin(h)
    out.x = sb.x + (vx * c + vz * s) * t
    out.y = sb.y + vy * t
    out.z = sb.z + (vz * c - vx * s) * t
    out.yaw = wrapAngle(sb.yaw + w * t)
    return true
  }

  function predictAll() {
    for (const k of mirror.karts) {
      if (k.id === localId) continue
      let p = predicted.get(k.id)
      if (!p) predicted.set(k.id, (p = { x: 0, y: 0, z: 0, yaw: 0, ok: false }))
      p.ok = predictPose(k.id, p)
    }
  }

  /** Nach neuem Snapshot: Unterschied alte ↔ neue Hochrechnung als abklingende Korrektur merken. */
  function blendNewSnapshot(before) {
    for (const [id, old] of before) {
      const now = predicted.get(id)
      if (!old.ok || !now?.ok) continue
      let c = corr.get(id)
      if (!c) corr.set(id, (c = { x: 0, y: 0, z: 0, yaw: 0 }))
      const dx = old.x - now.x
      const dz = old.z - now.z
      if (Math.abs(dx) + Math.abs(dz) > 6) {
        c.x = c.y = c.z = c.yaw = 0 // Reset/Respawn: sofort übernehmen
        continue
      }
      c.x += dx
      c.y += old.y - now.y
      c.z += dz
      c.yaw = wrapAngle(c.yaw + wrapAngle(old.yaw - now.yaw))
    }
  }

  function extrapolateOthers(dt) {
    if (!snaps.length) return
    const latest = snaps[snaps.length - 1]
    predictAll()
    const decay = Math.exp(-8 * dt)
    for (const k of mirror.karts) {
      if (k.id === localId) continue
      const sb = latest.karts.get(k.id)
      const p = predicted.get(k.id)
      if (!sb || !p?.ok) continue
      for (const f of PHYS_FIELDS) k.p[f] = sb[f]
      const c = corr.get(k.id)
      if (c) {
        c.x *= decay
        c.y *= decay
        c.z *= decay
        c.yaw *= decay
      }
      k.p.x = p.x + (c?.x ?? 0)
      k.p.y = p.y + (c?.y ?? 0)
      k.p.z = p.z + (c?.z ?? 0)
      k.p.yaw = wrapAngle(p.yaw + (c?.yaw ?? 0))
    }
  }

  offs.push(
    conn.on('binary', (view) => {
      if (view.getUint8(0) !== MSG.SNAPSHOT) return
      const snap = decodeSnapshot(view)
      // Hochrechnung vor dem neuen Snapshot merken (für weiches Ausblenden der Korrektur)
      const before = new Map()
      if (localId != null) {
        predictAll()
        for (const [id, p] of predicted) before.set(id, { ...p })
      }
      mirror.phase = snap.phase
      mirror.time = snap.time
      mirror.timer = snap.timer
      mirror.tick = snap.tick
      mirror.projectiles = snap.projectiles
      const map = new Map(snap.karts.map((p) => [p.id, p]))
      snaps.push({ tick: snap.tick, karts: map })
      if (snaps.length > 30) snaps.shift()
      // Eigenes Kart: Reconciliation
      const me = mirror.byId.get(localId)
      const server = map.get(localId)
      if (me && server) {
        const ox = me.p.x
        const oy = me.p.y
        const oz = me.p.z
        while (pending.length && pending[0].seq <= snap.ack) pending.shift()
        copyPhys(me.p, server)
        const frozen = snap.phase !== 'race'
        for (const cmd of pending) stepKart(me.p, cmd.btn, cmd.steer, track, { frozen, out: qbuf })
        // Korrektur weich ausblenden (kleine Abweichungen), große Sprünge (Reset) sofort übernehmen
        const dx = ox - me.p.x
        const dy = oy - me.p.y
        const dz = oz - me.p.z
        if (Math.abs(dx) + Math.abs(dz) < 6) {
          smoothOff.x += dx
          smoothOff.y += dy
          smoothOff.z += dz
        } else smoothOff.x = smoothOff.y = smoothOff.z = 0
      }
      if (localId != null) {
        predictAll()
        blendNewSnapshot(before)
      }
    }),
    conn.on('status', (msg) => applyStatus(mirror, msg)),
    conn.on('ev', (msg) => events.push(...msg.list)),
    conn.on('roster', (msg) => setRoster(msg.racers)),
    conn.on('end', (msg) => {
      ended = msg
      mirror.phase = 'done'
    }),
  )

  // Verdeckter Tab: der Browser stoppt die Spielschleife, der Server würde die letzte Eingabe
  // (z. B. Gas) weiter anwenden → neutrale Eingabe schicken
  const onVisibility = () => {
    if (document.hidden && localId != null) conn.sendBinary(encodeInput(++seq, 0, 0))
  }
  document.addEventListener('visibilitychange', onVisibility)
  offs.push(() => document.removeEventListener('visibilitychange', onVisibility))

  function interpolateOthers(dt) {
    if (!snaps.length) return
    const latest = snaps[snaps.length - 1].tick
    const target = latest - NET.interpDelay * 60
    if (renderTick == null || Math.abs(renderTick - target) > 30) renderTick = target
    renderTick += dt * 60
    renderTick += (target - renderTick) * Math.min(1, dt * 2)
    let a = null
    let b = null
    for (let i = snaps.length - 1; i >= 0; i--) {
      if (snaps[i].tick <= renderTick) {
        a = snaps[i]
        b = snaps[i + 1] ?? snaps[i]
        break
      }
    }
    if (!a) a = b = snaps[0]
    const w = b.tick > a.tick ? Math.min(1, (renderTick - a.tick) / (b.tick - a.tick)) : 1
    for (const k of mirror.karts) {
      if (k.id === localId) continue
      const sa = a.karts.get(k.id)
      const sb = b.karts.get(k.id) ?? sa
      if (!sa) continue
      for (const f of PHYS_FIELDS) k.p[f] = sb[f]
      const tele = Math.abs(sa.x - sb.x) + Math.abs(sa.z - sb.z) > 8
      if (!tele) lerpPose(sa, sb, w, k.p)
    }
  }

  const s = {
    kind: 'net',
    track,
    laps: start.settings.laps,
    mode: 'race',
    settings: start.settings,
    localId,
    spectator: localId == null,
    get karts() {
      return mirror.karts
    },
    get boxes() {
      return mirror.boxes
    },
    get hazards() {
      return mirror.hazards
    },
    get projectiles() {
      return mirror.projectiles
    },
    get phase() {
      return mirror.phase
    },
    get time() {
      return mirror.time
    },
    get timer() {
      return mirror.timer
    },
    get ended() {
      return ended
    },
    paused: false,
    setPaused() {},
    step(dt, input) {
      acc += Math.min(dt, 0.1)
      let n = 0
      const me = mirror.byId.get(localId)
      while (acc >= TICK && n < MAX_STEPS) {
        acc -= TICK
        n++
        if (!me || mirror.phase === 'done') {
          input?.sample(TICK)
          continue
        }
        const cmd = input ? input.sample(TICK) : { btn: 0, steer: 0 }
        const steer = quantizeSteer(cmd.steer)
        seq++
        conn.sendBinary(encodeInput(seq, cmd.btn, steer))
        pending.push({ seq, btn: cmd.btn, steer })
        if (pending.length > 120) pending.shift()
        stepKart(me.p, cmd.btn, steer, track, { frozen: mirror.phase !== 'race', out: qbuf })
      }
      if (n === MAX_STEPS) acc = 0
      const decay = Math.exp(-10 * dt)
      smoothOff.x *= decay
      smoothOff.y *= decay
      smoothOff.z *= decay
      // Mit eigenem Kart: andere in dieser Gegenwart zeigen; Zuschauer: flüssig mit Verzögerung
      if (localId != null) extrapolateOthers(dt)
      else interpolateOthers(dt)
      // Item-Box-Animation: lokal ausblenden, sobald der Server es meldet
      const out = events.splice(0)
      for (const e of out) {
        if (e.t === 'box' && mirror.boxes[e.bid]) mirror.boxes[e.bid].active = e.active
      }
      return out
    },
    pose(k, out = {}) {
      out.x = k.p.x
      out.y = k.p.y
      out.z = k.p.z
      out.yaw = k.p.yaw
      if (k.id === localId) {
        out.x += smoothOff.x
        out.y += smoothOff.y
        out.z += smoothOff.z
      }
      return out
    },
    ghostPose: () => null,
    results: () => ended?.results ?? [],
    abort() {
      conn.send({ t: 'abort' })
    },
    dispose() {
      for (const off of offs) off()
    },
  }
  return s
}
