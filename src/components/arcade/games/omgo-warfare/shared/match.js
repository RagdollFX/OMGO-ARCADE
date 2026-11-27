// Match-Simulation: Spieler, Bots, Kampf, Respawns, Punkte und Rundenende.
//
// Dieselbe Klasse läuft
//  - im Browser für "Solo vs. Bots" (LocalSession, keine Netzwerkverbindung nötig) und
//  - auf dem Node-Server für Multiplayer-Lobbys (serverautoritativ, mit Lag Compensation).
// Menschen und Bots durchlaufen exakt denselben Code (simulatePlayer); Bots erzeugen ihre Eingaben
// lediglich selbst (bots/brain.js), statt sie über Tastatur oder Netzwerk zu bekommen.
import { TICK, TICK_RATE, COMBAT, MATCH_DEFAULTS, PLAYER_COLORS, WEAPON_ORDER } from './config.js'
import { loadMap } from './maps/index.js'
import { getNav } from './nav.js'
import { getMode } from './modes/index.js'
import { createBody, stepMovement, bodyHeight } from './movement.js'
import { resetWeapons, stepWeapon, weaponSpeedMult, weaponId } from './weapons.js'
import { resolveShot } from './combat.js'
import { createBrain } from './bots/brain.js'
import { createRng, hashSeed } from './math.js'

const HISTORY = 40 // Ticks Positionsverlauf für Lag Compensation (≈ 0,66 s)
const r2 = (v) => Math.round(v * 100) / 100

/** Leere Eingabe (nichts gedrückt). */
export const emptyCmd = (yaw = 0, pitch = 0) => ({ seq: 0, viewTick: 0, fwd: 0, right: 0, yaw, pitch, buttons: 0, weapon: 0 })

export function createMatch(options = {}) {
  const settings = { ...MATCH_DEFAULTS, ...options }
  const map = loadMap(settings.map)
  const world = map.world
  const mode = getMode(settings.mode)
  const seed = (settings.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0
  const rng = createRng(seed ^ 0x9e3779b9)
  const players = new Map()
  let nextId = 1
  let events = []

  const match = {
    settings,
    seed,
    map,
    world,
    mode,
    players,
    tick: 0,
    phase: settings.countdown > 0 ? 'countdown' : 'playing',
    countdown: settings.countdown,
    timeLeft: settings.duration,
    endReason: null,
    lagComp: !!settings.lagComp,
    rng,
    get nav() {
      return getNav(map)
    },
  }

  function emit(e) {
    events.push(e)
  }

  // ---------- Spieler ----------
  function addPlayer({ name, isBot = false, difficulty = settings.difficulty, skins = {}, color, id } = {}) {
    const pid = id ?? nextId++
    if (id !== undefined && id >= nextId) nextId = id + 1
    const p = {
      id: pid,
      name: String(name || `Spieler ${pid}`).slice(0, 16),
      isBot,
      difficulty,
      skins,
      color: color ?? PLAYER_COLORS[(pid - 1) % PLAYER_COLORS.length],
      s: resetWeapons(createBody()),
      hp: COMBAT.maxHp,
      alive: false,
      respawn: 0,
      protect: 0,
      sinceHurt: 99,
      stats: { score: 0, kills: 0, deaths: 0, shots: 0, hits: 0, headshots: 0, headshotKills: 0, humanKills: 0, damage: 0, streak: 0, bestStreak: 0 },
      joinedTick: match.tick,
      queue: [],
      lastCmd: emptyCmd(),
      ackSeq: 0,
      history: [],
      brain: null,
      lastKiller: null,
    }
    players.set(pid, p)
    if (isBot) p.brain = createBrain(match, p)
    spawn(p)
    emit({ t: 'join', p: pid, name: p.name, bot: isBot ? 1 : 0, c: p.color })
    return p
  }

  function removePlayer(id) {
    if (!players.has(id)) return
    players.delete(id)
    emit({ t: 'leave', p: id })
  }

  /** Spawnpunkt mit möglichst großem Abstand zu lebenden Gegnern. */
  function pickSpawn(p) {
    let best = null
    let bestScore = -Infinity
    for (const s of map.spawns) {
      let minD = 60
      for (const o of players.values()) {
        if (o === p || !o.alive) continue
        const d = Math.hypot(o.s.x - s.x, o.s.y - s.y, o.s.z - s.z)
        if (d < minD) minD = d
      }
      const score = minD + rng() * 6
      if (score > bestScore) {
        bestScore = score
        best = s
      }
    }
    return best
  }

  function spawn(p) {
    const sp = pickSpawn(p)
    const weapon = p.s.weapon || 0
    const shotCounter = p.s.shotCounter || 0
    p.s = resetWeapons(createBody(sp.x, sp.y, sp.z, sp.yaw), weapon)
    p.s.shotCounter = shotCounter
    p.s.grounded = 1
    p.lastCmd = { ...p.lastCmd, yaw: sp.yaw, pitch: 0, buttons: 0 }
    p.hp = COMBAT.maxHp
    p.alive = true
    p.protect = COMBAT.spawnProtection
    p.sinceHurt = 99
    p.history.length = 0
    p.brain?.onSpawn()
    emit({ t: 'spawn', p: p.id, x: r2(sp.x), y: r2(sp.y), z: r2(sp.z), yaw: r2(sp.yaw) })
  }

  // ---------- Eingaben ----------
  const num = (v, min, max, d = 0) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d)

  /** Eingabe eines Menschen (vom Client). Wird geprüft und begrenzt – der Client kann nichts erzwingen. */
  function queueInput(id, cmd) {
    const p = players.get(id)
    if (!p || p.isBot) return
    const clean = {
      seq: cmd.seq >>> 0,
      viewTick: cmd.viewTick >>> 0,
      fwd: num(cmd.fwd, -1, 1),
      right: num(cmd.right, -1, 1),
      yaw: num(cmd.yaw, -1e6, 1e6),
      pitch: num(cmd.pitch, -1.6, 1.6),
      buttons: cmd.buttons & 63,
      weapon: num(cmd.weapon | 0, 0, WEAPON_ORDER.length),
    }
    if (clean.seq && clean.seq <= p.ackSeq) return
    if (p.queue.length && clean.seq && clean.seq <= p.queue[p.queue.length - 1].seq) return
    p.queue.push(clean)
    const max = settings.maxInputQueue ?? 8
    while (p.queue.length > max) p.queue.shift()
  }

  // ---------- Kampf ----------
  /** Positionen der Ziele zum Zeitpunkt viewTick (Lag Compensation, begrenzt). */
  function targetsAt(viewTick, shooter) {
    const maxBack = Math.round(COMBAT.lagCompMax * TICK_RATE)
    const want = match.lagComp ? Math.max(match.tick - maxBack, Math.min(match.tick, viewTick || match.tick)) : match.tick
    const list = []
    for (const o of players.values()) {
      if (o === shooter || !o.alive) continue
      let pos = null
      if (want < match.tick) {
        for (let i = o.history.length - 1; i >= 0; i--) {
          if (o.history[i].tick <= want) {
            pos = o.history[i]
            break
          }
        }
      }
      if (pos && pos.alive) list.push({ id: o.id, x: pos.x, y: pos.y, z: pos.z, h: pos.h })
      else list.push({ id: o.id, x: o.s.x, y: o.s.y, z: o.s.z, h: bodyHeight(o.s) })
    }
    return list
  }

  function applyDamage(attacker, victim, dmg, head, weapon, x, y, z) {
    if (!victim.alive || victim.protect > 0 || match.phase !== 'playing') return
    const amount = Math.max(1, Math.round(dmg))
    victim.hp -= amount
    victim.sinceHurt = 0
    victim.lastAttacker = attacker.id
    attacker.stats.damage += Math.min(amount, amount + Math.min(0, victim.hp))
    emit({ t: 'hit', a: attacker.id, v: victim.id, d: amount, h: head ? 1 : 0, x: r2(x), y: r2(y), z: r2(z) })
    victim.brain?.onHurt(attacker)
    if (victim.hp <= 0) kill(victim, attacker, weapon, head)
  }

  function kill(victim, killer, weapon, head) {
    victim.alive = false
    victim.hp = 0
    victim.respawn = mode.respawnDelay
    victim.stats.deaths++
    victim.stats.streak = 0
    victim.lastKiller = killer?.id ?? null
    if (killer && killer !== victim) {
      killer.stats.kills++
      killer.stats.streak++
      killer.stats.bestStreak = Math.max(killer.stats.bestStreak, killer.stats.streak)
      if (head) killer.stats.headshotKills++
      if (!victim.isBot) killer.stats.humanKills++
    }
    mode.onKill(match, killer, victim)
    emit({
      t: 'kill', k: killer?.id ?? 0, v: victim.id, w: weapon ?? '', h: head ? 1 : 0,
      s: killer?.stats.streak ?? 0,
      x: r2(victim.s.x), y: r2(victim.s.y), z: r2(victim.s.z),
    })
    for (const o of players.values()) o.brain?.onKill(killer, victim)
  }

  // ---------- Simulation eines Spielers für einen Tick ----------
  const fxList = []
  function simulatePlayer(p, cmd) {
    p.lastCmd = cmd
    if (!p.alive || match.phase !== 'playing') return
    const s = p.s
    const ev = stepMovement(world, s, cmd, weaponSpeedMult(s), TICK)
    if (ev.jumped) emit({ t: 'fx', p: p.id, k: 'jump', v: ev.perfectHop ? 1 : 0 })
    if (ev.landed && ev.landSpeed > 3) emit({ t: 'fx', p: p.id, k: 'land', v: r2(ev.landSpeed) })
    if (ev.slideStart) emit({ t: 'fx', p: p.id, k: 'slide' })

    fxList.length = 0
    const shot = stepWeapon(s, cmd, TICK, hashSeed(seed, p.id), fxList)
    for (const k of fxList) emit({ t: 'fx', p: p.id, k, w: weaponId(s) })
    if (shot) fire(p, shot, cmd.viewTick)

    if (s.y < COMBAT.killFloorY) kill(p, null, '', false)
  }

  function fire(p, shot, viewTick) {
    p.protect = 0
    p.stats.shots++
    const result = resolveShot(world, shot, targetsAt(viewTick, p), p.id)
    let anyHit = false
    for (const [id, d] of result.damage) {
      const victim = players.get(id)
      if (!victim) continue
      anyHit = true
      if (d.head) p.stats.headshots++
      applyDamage(p, victim, d.dmg, d.head, shot.weapon, d.x, d.y, d.z)
    }
    if (anyHit) p.stats.hits++
    emit({
      t: 'shot',
      p: p.id,
      w: shot.weapon,
      o: [r2(shot.origin.x), r2(shot.origin.y), r2(shot.origin.z)],
      e: result.pellets.map((pl) => [
        r2(pl.end.x), r2(pl.end.y), r2(pl.end.z),
        pl.target ? (pl.head ? 2 : 1) : pl.normal ? 0 : 3,
        pl.normal ? pl.normal.x : 0, pl.normal ? pl.normal.y : 0, pl.normal ? pl.normal.z : 0,
        pl.mat,
      ]),
    })
    for (const o of players.values()) o.brain?.onSound(p, shot.origin)
  }

  // ---------- Tick ----------
  function step() {
    match.tick++
    if (match.phase === 'countdown') {
      match.countdown -= TICK
      if (match.countdown <= 0) {
        match.phase = 'playing'
        emit({ t: 'phase', phase: 'playing' })
      }
    }

    for (const p of players.values()) {
      if (p.isBot) {
        simulatePlayer(p, p.brain.think(TICK))
      } else {
        // Ein Input pro Tick; staut sich die Warteschlange (Taktabweichung), werden zwei verarbeitet.
        const n = p.queue.length > 3 ? 2 : p.queue.length ? 1 : 0
        for (let i = 0; i < n; i++) {
          const cmd = p.queue.shift()
          if (cmd.seq) p.ackSeq = cmd.seq
          simulatePlayer(p, cmd)
        }
      }
    }

    if (match.phase === 'playing') {
      match.timeLeft = Math.max(0, match.timeLeft - TICK)
      for (const p of players.values()) {
        if (p.alive) {
          p.protect = Math.max(0, p.protect - TICK)
          p.sinceHurt += TICK
          if (p.sinceHurt > COMBAT.regenDelay && p.hp < COMBAT.maxHp) {
            p.hp = Math.min(COMBAT.maxHp, p.hp + COMBAT.regenRate * TICK)
          }
        } else {
          p.respawn -= TICK
          if (p.respawn <= 0) spawn(p)
        }
      }
      const reason = mode.checkEnd(match)
      if (reason) end(reason)
    }

    // Positionsverlauf für Lag Compensation
    for (const p of players.values()) {
      p.history.push({ tick: match.tick, x: p.s.x, y: p.s.y, z: p.s.z, h: bodyHeight(p.s), alive: p.alive })
      if (p.history.length > HISTORY) p.history.shift()
    }
  }

  function end(reason) {
    if (match.phase === 'ended') return
    match.phase = 'ended'
    match.endReason = reason
    emit({ t: 'end', reason, results: results() })
  }

  function results() {
    return mode.rank(players.values()).map((p, i) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      color: p.color,
      place: i + 1,
      score: p.stats.score,
      kills: p.stats.kills,
      deaths: p.stats.deaths,
      kd: p.stats.deaths ? Math.round((p.stats.kills / p.stats.deaths) * 100) / 100 : p.stats.kills,
      accuracy: p.stats.shots ? Math.round((p.stats.hits / p.stats.shots) * 1000) / 10 : 0,
      shots: p.stats.shots,
      hits: p.stats.hits,
      headshots: p.stats.headshots,
      headshotKills: p.stats.headshotKills,
      humanKills: p.stats.humanKills,
      playedTicks: match.tick - p.joinedTick,
      damage: Math.round(p.stats.damage),
      bestStreak: p.stats.bestStreak,
    }))
  }

  /** Aktuelle Punkteliste (Scoreboard). */
  function scoreboard() {
    return mode.rank(players.values()).map((p) => ({
      id: p.id, name: p.name, isBot: p.isBot, color: p.color,
      score: p.stats.score, kills: p.stats.kills, deaths: p.stats.deaths, alive: p.alive,
    }))
  }

  function drainEvents() {
    const out = events
    events = []
    return out
  }

  Object.assign(match, { addPlayer, removePlayer, queueInput, step, end, results, scoreboard, drainEvents, emit })
  return match
}
