// Sitzungen: Quelle des Spielzustands für die Darstellung.
//
//   LocalSession  Solo vs. Bots – das Match läuft komplett im Browser (keine Verbindung, kein Server).
//   NetSession    Multiplayer – der Server ist autoritativ. Der eigene Spieler wird vorhergesagt
//                 (Client-Side Prediction mit derselben Movement-/Waffenlogik) und bei jedem Snapshot
//                 abgeglichen (Reconciliation), andere Spieler werden zwischen Snapshots interpoliert.
//
// Beide liefern dieselbe Schnittstelle, game.js unterscheidet sie nicht.
import { TICK, TICK_RATE, NET, MATCH_DEFAULTS, COMBAT } from '../shared/config.js'
import { pickBotNames } from '../../../botNames.js'
import { createMatch } from '../shared/match.js'
import { loadMap } from '../shared/maps/index.js'
import { stepMovement, copyBody, bodyHeight } from '../shared/movement.js'
import { stepWeapon, weaponSpeedMult } from '../shared/weapons.js'
import { resolveShot } from '../shared/combat.js'
import { decodeSnapshot, encodeInput, quantizeInput, STATE_FIELDS } from '../shared/protocol.js'
import { hashSeed, angleDiff } from '../shared/math.js'
import { randomBotSkins } from '../shared/skins.js'

const r2 = (v) => Math.round(v * 100) / 100
const lerp = (a, b, t) => a + (b - a) * t

function renderState(p, s) {
  return {
    id: p.id,
    x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz,
    yaw: s.yaw, pitch: s.pitch + (s.recoil || 0),
    grounded: !!s.grounded, low: !!s.low, sliding: !!s.sliding,
    alive: p.alive, hp: p.hp, weapon: s.weapon, aimT: s.aimT,
    reloading: s.reloadTime > 0, protect: p.protect > 0,
  }
}

// ======================================================================
// Solo vs. Bots
// ======================================================================
export function createLocalSession({ settings, name, skins }) {
  const match = createMatch({ ...MATCH_DEFAULTS, ...settings, countdown: MATCH_DEFAULTS.countdown, lagComp: false })
  const me = match.addPlayer({ name: name || 'Du', skins })
  const names = pickBotNames(settings.bots)
  for (let i = 0; i < settings.bots; i++) {
    match.addPlayer({
      name: `[BOT] ${names[i]}`,
      isBot: true,
      difficulty: settings.difficulty,
      skins: randomBotSkins(Math.random),
    })
  }
  const roster = new Map()
  for (const p of match.players.values()) roster.set(p.id, { id: p.id, name: p.name, isBot: p.isBot, color: p.color, skins: p.skins })
  const events = match.drainEvents().filter((e) => e.t !== 'join')
  let acc = 0
  let seq = 0
  const prev = new Map() // Positionen vor dem letzten Tick (für flüssige Darstellung zwischen Ticks)

  return {
    kind: 'local',
    localId: me.id,
    roster,
    match,
    map: match.map,
    seed: match.seed,
    get phase() {
      return match.phase
    },
    get timeLeft() {
      return match.timeLeft
    },
    get countdown() {
      return match.countdown
    },
    get ping() {
      return 0
    },
    update(dt, getCmd) {
      acc += Math.min(dt, 0.25)
      while (acc >= TICK) {
        acc -= TICK
        const cmd = getCmd()
        cmd.seq = ++seq
        cmd.viewTick = match.tick
        match.queueInput(me.id, cmd)
        for (const p of match.players.values()) {
          const o = prev.get(p.id) ?? {}
          o.x = p.s.x
          o.y = p.s.y
          o.z = p.s.z
          o.eye = p.s.eye
          prev.set(p.id, o)
        }
        match.step()
        for (const e of match.drainEvents()) {
          if (e.t === 'join') roster.set(e.p, { id: e.p, name: e.name, isBot: !!e.bot, color: e.c, skins: {} })
          events.push(e)
        }
      }
    },
    /** Eigener Spieler (zwischen zwei Ticks interpoliert für die Kamera). */
    local() {
      const s = me.s
      const o = prev.get(me.id)
      const a = acc / TICK
      return {
        s,
        alive: me.alive,
        hp: me.hp,
        protect: me.protect,
        respawn: me.respawn,
        x: o ? lerp(o.x, s.x, a) : s.x,
        y: o ? lerp(o.y, s.y, a) : s.y,
        z: o ? lerp(o.z, s.z, a) : s.z,
        eye: o ? lerp(o.eye, s.eye, a) : s.eye,
      }
    },
    remotes() {
      const a = acc / TICK
      const out = []
      for (const p of match.players.values()) {
        if (p === me) continue
        const r = renderState(p, p.s)
        const o = prev.get(p.id)
        if (o && Math.hypot(o.x - p.s.x, o.z - p.s.z) < 3) {
          r.x = lerp(o.x, p.s.x, a)
          r.y = lerp(o.y, p.s.y, a)
          r.z = lerp(o.z, p.s.z, a)
        }
        out.push(r)
      }
      return out
    },
    scoreboard: () => match.scoreboard(),
    drainEvents() {
      return events.splice(0, events.length)
    },
    results: () => match.results(),
    endMatch() {
      match.end('quit')
    },
    dispose() {},
  }
}

// ======================================================================
// Multiplayer (Client-Side Prediction + Interpolation)
// ======================================================================
export function createNetSession(conn, start) {
  const settings = start.settings
  const map = loadMap(settings.map)
  const world = map.world
  const localId = start.you
  const roster = new Map(start.players.map((p) => [p.id, p]))
  let scoreboard = start.scoreboard ?? []
  const events = []
  let phase = 'countdown'
  let timeLeft = settings.duration
  let countdown = MATCH_DEFAULTS.countdown
  let results = null
  let endMsg = null

  // ---------- Vorhersage des eigenen Spielers ----------
  const pred = { s: null, alive: false, hp: COMBAT.maxHp, protect: 0 }
  const pending = [] // noch nicht bestätigte Eingaben
  let seq = 0
  const smooth = { x: 0, y: 0, z: 0 } // Darstellungsversatz nach Korrekturen (klingt ab)
  const shotSeed = hashSeed(start.seed, localId)
  const tmpEvents = []

  // ---------- Snapshot-Puffer für andere Spieler ----------
  const buffer = [] // { tick, players: Map }
  let clockOffset = null // Server-Tick ≈ (performance.now()/1000)·60 + offset
  let renderTick = start.tick

  function onSnapshot(view) {
    const snap = decodeSnapshot(view)
    if (!snap) return
    phase = snap.phase
    timeLeft = snap.timeLeft
    countdown = snap.countdown
    const now = performance.now() / 1000
    const off = snap.tick - now * TICK_RATE
    // Uhrabgleich: schnell anpassen, Ausreißer (Paketstau) nur langsam
    if (clockOffset === null || Math.abs(off - clockOffset) > 30) clockOffset = off
    else clockOffset = off > clockOffset ? lerp(clockOffset, off, 0.2) : lerp(clockOffset, off, 0.02)
    const players = new Map(snap.players.map((p) => [p.id, p]))
    buffer.push({ tick: snap.tick, players })
    while (buffer.length > 60) buffer.shift()

    const meNet = players.get(localId)
    pred.alive = !!meNet?.alive
    if (snap.self) {
      pred.hp = snap.selfHp
      pred.protect = snap.selfProtect
      // Reconciliation: Serverzustand übernehmen, unbestätigte Eingaben erneut anwenden
      while (pending.length && pending[0].seq <= snap.ackSeq) pending.shift()
      const before = pred.s ? { x: pred.s.x, y: pred.s.y, z: pred.s.z } : null
      const s = {}
      for (const k of STATE_FIELDS) s[k] = snap.self[k]
      if (pred.alive && phase === 'playing') {
        for (const cmd of pending) simulate(s, cmd)
      }
      if (before && pred.alive) {
        const dx = before.x - s.x
        const dy = before.y - s.y
        const dz = before.z - s.z
        // Kleine Abweichungen weich ausgleichen, große (Respawn, Kollision) sofort übernehmen
        if (dx * dx + dy * dy + dz * dz < 4) {
          smooth.x += dx
          smooth.y += dy
          smooth.z += dz
        } else smooth.x = smooth.y = smooth.z = 0
      }
      pred.s = s
    }
  }

  /** Eingabe erneut anwenden (Reconciliation) – ohne Effekte, die wurden schon beim ersten Mal ausgelöst. */
  function simulate(s, cmd) {
    stepMovement(world, s, cmd, weaponSpeedMult(s), TICK)
    stepWeapon(s, cmd, TICK, shotSeed, null)
  }

  /** Vorhergesagter Schuss: nur für Effekte (Leuchtspur, Einschlag). Treffer entscheidet der Server. */
  function predictedShotEvent(shot) {
    const targets = remotes()
      .filter((r) => r.alive)
      .map((r) => ({ id: r.id, x: r.x, y: r.y, z: r.z, h: r.low ? 0.95 : 1.75 }))
    const res = resolveShot(world, shot, targets, localId)
    return {
      t: 'shot',
      p: localId,
      w: shot.weapon,
      predicted: true,
      o: [shot.origin.x, shot.origin.y, shot.origin.z],
      e: res.pellets.map((pl) => [
        r2(pl.end.x), r2(pl.end.y), r2(pl.end.z),
        pl.target ? (pl.head ? 2 : 1) : pl.normal ? 0 : 3,
        pl.normal?.x ?? 0, pl.normal?.y ?? 0, pl.normal?.z ?? 0, pl.mat,
      ]),
    }
  }

  const unsub = [
    conn.on('binary', onSnapshot),
    conn.on('ev', (msg) => {
      for (const e of msg.list) {
        // Eigene Schüsse und Bewegungsgeräusche wurden bereits vorhergesagt
        if (e.p === localId && (e.t === 'shot' || e.t === 'fx')) continue
        if (e.t === 'end') {
          results = e.results
          continue
        }
        events.push(e)
      }
    }),
    conn.on('score', (msg) => {
      scoreboard = msg.list
    }),
    conn.on('roster', (msg) => {
      for (const p of msg.players) roster.set(p.id, p)
      for (const id of [...roster.keys()]) if (!msg.players.some((p) => p.id === id)) roster.delete(id)
    }),
    conn.on('end', (msg) => {
      results = msg.results
      endMsg = msg
      phase = 'ended'
      events.push({ t: 'end', results: msg.results, reward: msg.reward, reason: msg.reason })
    }),
  ]

  // ---------- Interpolation ----------
  function remotes() {
    const out = []
    if (buffer.length === 0) return out
    // Zwei Snapshots um renderTick finden
    let a = buffer[0]
    let b = buffer[buffer.length - 1]
    for (let i = buffer.length - 1; i > 0; i--) {
      if (buffer[i - 1].tick <= renderTick) {
        a = buffer[i - 1]
        b = buffer[i]
        break
      }
    }
    const t = b.tick > a.tick ? Math.max(0, Math.min(1.2, (renderTick - a.tick) / (b.tick - a.tick))) : 1
    for (const [id, pb] of b.players) {
      if (id === localId) continue
      const pa = a.players.get(id) ?? pb
      const teleport = Math.hypot(pa.x - pb.x, pa.z - pb.z) > 4 || pa.alive !== pb.alive
      const k = teleport ? 1 : t
      out.push({
        id,
        x: lerp(pa.x, pb.x, k), y: lerp(pa.y, pb.y, k), z: lerp(pa.z, pb.z, k),
        vx: pb.vx, vy: pb.vy, vz: pb.vz,
        yaw: pa.yaw + angleDiff(pa.yaw, pb.yaw) * k,
        pitch: lerp(pa.pitch, pb.pitch, k),
        grounded: pb.grounded, low: pb.low, sliding: pb.sliding, alive: pb.alive,
        hp: pb.hp, weapon: pb.weapon, aimT: pb.aimT, reloading: pb.reloading, protect: pb.protect,
      })
    }
    return out
  }

  let acc = 0
  return {
    kind: 'net',
    localId,
    roster,
    map,
    seed: start.seed,
    get phase() {
      return phase
    },
    get timeLeft() {
      return timeLeft
    },
    get countdown() {
      return countdown
    },
    get ping() {
      return Math.round(conn.state.rtt)
    },
    get isHost() {
      return conn.state.lobby?.hostId === conn.state.clientId
    },
    update(dt, getCmd) {
      if (clockOffset !== null) {
        const target = (performance.now() / 1000) * TICK_RATE + clockOffset - NET.interpDelay * TICK_RATE
        renderTick = Math.abs(target - renderTick) > 20 ? target : lerp(renderTick, target, 0.15) + dt * TICK_RATE * 0.85
      }
      acc += Math.min(dt, 0.25)
      while (acc >= TICK) {
        acc -= TICK
        const cmd = quantizeInput({ ...getCmd(), seq: ++seq, viewTick: Math.max(0, Math.round(renderTick)) })
        conn.sendBinary(encodeInput(cmd))
        if (pred.s && pred.alive && phase === 'playing') {
          pending.push(cmd)
          if (pending.length > 120) pending.shift()
          const ev = stepMovement(world, pred.s, cmd, weaponSpeedMult(pred.s), TICK)
          tmpEvents.length = 0
          const shot = stepWeapon(pred.s, cmd, TICK, shotSeed, tmpEvents)
          if (ev.jumped) events.push({ t: 'fx', p: localId, k: 'jump', v: ev.perfectHop ? 1 : 0 })
          if (ev.landed && ev.landSpeed > 3) events.push({ t: 'fx', p: localId, k: 'land', v: ev.landSpeed })
          if (ev.slideStart) events.push({ t: 'fx', p: localId, k: 'slide' })
          for (const k of tmpEvents) events.push({ t: 'fx', p: localId, k })
          if (shot) events.push(predictedShotEvent(shot))
        }
      }
      // Korrekturversatz abklingen lassen (~100 ms)
      const decay = Math.exp(-dt * 12)
      smooth.x *= decay
      smooth.y *= decay
      smooth.z *= decay
    },
    local() {
      const s = pred.s
      if (!s) return null
      return {
        s,
        alive: pred.alive,
        hp: pred.hp,
        protect: pred.protect,
        respawn: 0,
        x: s.x + smooth.x,
        y: s.y + smooth.y,
        z: s.z + smooth.z,
        eye: s.eye,
      }
    },
    remotes,
    scoreboard: () => scoreboard,
    drainEvents() {
      return events.splice(0, events.length)
    },
    results: () => results,
    get endInfo() {
      return endMsg
    },
    endMatch() {
      conn.send({ t: 'endMatch' })
    },
    dispose() {
      for (const u of unsub) u()
    },
  }
}

export { bodyHeight, copyBody }
