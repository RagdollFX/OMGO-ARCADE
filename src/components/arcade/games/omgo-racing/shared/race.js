// Rennlogik: Startphase, Countdown, Checkpoints/Runden, Positionen, Item-Boxen, Items, Treffer,
// Kart-Kollisionen, Windschatten, Zieleinlauf und Ergebnis.
//
// Läuft identisch offline im Browser (Singleplayer gegen Bots) und auf dem Host-Server im LAN
// (serverautoritativ). Menschen setzen ihre Eingabe über setInput(), Bots denken selbst (bots.js).
// Alle sichtbaren Ereignisse landen in einer Event-Liste (drainEvents) für Effekte, Sound und Netzwerk.
import { TICK, KART, RACE, HITS, BOOST, START_BOOST, ITEM_FREQUENCY, RACER_COLORS, DRIFT } from './config.js'
import { createKartPhysics, stepKart, applyBoost, BTN, kartSpeed } from './physics.js'
import { ITEMS, rollItem, ROULETTE_TIME } from './items.js'
import { createBrain } from './bots.js'
import { getTrack } from './tracks/index.js'
import { createRng, wrapAngle, clamp } from './math.js'

let nextProjectileId = 1

/**
 * @param o.track       Strecken-ID
 * @param o.laps        Rundenzahl
 * @param o.items       Item-Häufigkeit (config.ITEM_FREQUENCY)
 * @param o.mode        'race' | 'timetrial'
 * @param o.seed        Zufallsstartwert
 * @param o.racers      [{ id?, name, isBot, difficulty, cosmetics }] – Reihenfolge = Startaufstellung
 * @param o.intro       Länge der Kamerafahrt vor dem Countdown
 */
export function createRace(o) {
  const track = getTrack(o.track)
  const L = track.L
  const laps = o.laps ?? RACE.defaultLaps
  const mode = o.mode ?? 'race'
  const freq = ITEM_FREQUENCY[mode === 'timetrial' ? 'off' : (o.items ?? 'normal')] ?? ITEM_FREQUENCY.normal
  const rng = createRng(o.seed ?? 12345)
  const K = track.checkpoints.length

  const race = {
    track,
    trackId: track.id,
    laps,
    mode,
    itemsSetting: o.items ?? 'normal',
    seed: o.seed ?? 12345,
    tick: 0,
    clock: 0, // Gesamtzeit seit Erstellung
    time: 0, // Rennzeit seit GO
    phase: 'intro', // intro | countdown | race | done
    countdown: RACE.countdown,
    introT: o.intro ?? RACE.intro,
    karts: [],
    byId: new Map(),
    boxes: track.boxes.map((b, i) => ({ ...b, active: rng() < freq.density || freq.density >= 1, respawn: 0, id: i })),
    projectiles: [],
    hazards: [],
    events: [],
    firstHumanFinish: null,
    endReason: null,
    pending: [], // verzögerte Effekte (Chaos Pulse)
  }
  if (freq.density === 0) for (const b of race.boxes) b.active = false

  const emit = (e) => race.events.push(e)

  // ---------- Fahrer ----------
  function addRacer(r, slot = race.karts.length) {
    const spawn = track.gridSlot(slot)
    const id = r.id ?? race.karts.reduce((m, k) => Math.max(m, k.id), 0) + 1
    const kart = {
      id,
      name: r.name,
      isBot: !!r.isBot,
      difficulty: r.difficulty ?? 'normal',
      cosmetics: r.cosmetics ?? {},
      color: r.color ?? RACER_COLORS[(id - 1) % RACER_COLORS.length],
      p: createKartPhysics(spawn),
      input: { btn: 0, steer: 0 },
      lap: 0,
      nextCp: K, // Startaufstellung liegt vor der Ziellinie
      progS: spawn.s,
      score: spawn.s - L,
      place: slot + 1,
      finished: false,
      finishTime: null,
      lapStart: 0,
      lapTimes: [],
      bestLap: null,
      item: null,
      itemCount: 0,
      roulette: 0,
      rouletteItem: null,
      wrongT: 0,
      wrongWay: false,
      holdStart: null,
      connected: true,
      brain: null,
      stats: { hits: 0, hitsDealt: 0, items: 0, boosts: 0, drifts: 0, maxTier: 0 },
      q: null,
    }
    if (kart.isBot) kart.brain = createBrain(kart, race, kart.difficulty, rng)
    if (mode === 'timetrial') {
      kart.item = 'turbo'
      kart.itemCount = 3
    }
    race.karts.push(kart)
    race.byId.set(id, kart)
    return kart
  }

  function removeRacer(id) {
    const k = race.byId.get(id)
    if (!k) return
    race.karts.splice(race.karts.indexOf(k), 1)
    race.byId.delete(id)
    emit({ t: 'leave', id })
  }

  /** Mensch übernimmt einen Bot oder umgekehrt (Verbindungsabbruch im Multiplayer). */
  function setBot(id, isBot, difficulty = 'normal') {
    const k = race.byId.get(id)
    if (!k) return
    k.isBot = isBot
    k.brain = isBot ? createBrain(k, race, difficulty, rng) : null
  }

  for (const r of o.racers ?? []) addRacer(r)

  function setInput(id, btn, steer) {
    const k = race.byId.get(id)
    if (!k) return
    k.input.btn = btn | 0
    k.input.steer = clamp(Number(steer) || 0, -1, 1)
  }

  // ---------- Treffer ----------
  function hit(k, type, byId = null, cause = '') {
    const p = k.p
    if (k.finished || p.fallT > 0) return false
    if (p.invT > 0) return false
    if (p.shieldT > 0) {
      p.shieldT = 0
      p.invT = 0.5
      emit({ t: 'shield', id: k.id, x: p.x, y: p.y, z: p.z })
      return false
    }
    const H = HITS[type]
    p.spinT = H.spin
    p.spinDir = rng() < 0.5 ? -1 : 1
    p.v *= H.speedKeep
    p.slowT = Math.max(p.slowT, H.slow)
    p.invT = H.invuln + H.spin
    p.drift = 0
    p.charge = 0
    p.boostT = 0
    if (H.hop && p.grounded) {
      p.vy = H.hop
      p.grounded = 0
      p.hopT = 0.2
    }
    k.stats.hits++
    const by = byId != null ? race.byId.get(byId) : null
    if (by && by !== k) by.stats.hitsDealt++
    emit({ t: 'hit', id: k.id, by: byId, type, cause, x: p.x, y: p.y, z: p.z })
    return true
  }

  // ---------- Items ----------
  function useItem(k) {
    const id = k.item
    if (!id || k.roulette > 0) return
    const it = ITEMS[id]
    const p = k.p
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    k.stats.items++
    emit({ t: 'use', id: k.id, item: id, x: p.x, y: p.y, z: p.z })
    switch (id) {
      case 'turbo':
      case 'mega':
        applyBoost(p, it.boost.power, it.boost.time)
        p.boostFx = id === 'mega' ? 31 : 30
        k.stats.boosts++
        break
      case 'rocket': {
        const target = race.karts.find((o2) => o2.place === k.place - 1 && !o2.finished)
        fire(k, 'rocket', target?.id ?? null)
        break
      }
      case 'triple':
        fire(k, 'shot', null)
        break
      case 'mine':
      case 'oil': {
        const h = { id: nextProjectileId++, kind: id, owner: k.id, x: p.x - fx * (KART.radius + 2.5), y: p.y, z: p.z - fz * (KART.radius + 2.5), age: 0, life: it.life }
        const g = track.query(h.x, p.y + 1, h.z)
        if (g.ground) h.y = g.groundY
        race.hazards.push(h)
        if (race.hazards.length > 24) {
          const old = race.hazards.shift()
          emit({ t: 'hazardGone', hid: old.id, x: old.x, y: old.y, z: old.z, kind: old.kind, boom: false })
        }
        emit({ t: 'hazard', hid: h.id, kind: id, x: h.x, y: h.y, z: h.z, owner: k.id })
        break
      }
      case 'shield':
        p.shieldT = it.time
        break
      case 'emp':
        for (const o2 of race.karts) {
          if (o2 === k || o2.finished) continue
          if (dist3(o2.p, p) > it.radius) continue
          if (o2.p.shieldT > 0) {
            o2.p.shieldT = 0
            emit({ t: 'shield', id: o2.id, x: o2.p.x, y: o2.p.y, z: o2.p.z })
            continue
          }
          o2.p.slowT = Math.max(o2.p.slowT, it.slow)
          o2.p.drift = 0
          o2.p.charge = 0
          o2.p.boostT = 0
          emit({ t: 'zap', id: o2.id, by: k.id })
        }
        emit({ t: 'emp', id: k.id, x: p.x, y: p.y, z: p.z, r: it.radius })
        break
      case 'shockwave':
        for (const o2 of race.karts) {
          if (o2 === k || o2.finished) continue
          const dx = o2.p.x - p.x
          const dz = o2.p.z - p.z
          const d = Math.hypot(dx, dz)
          if (d > it.radius || Math.abs(o2.p.y - p.y) > 4) continue
          if (hit(o2, it.hit, k.id, 'shockwave')) {
            const f = it.force * (1 - d / it.radius * 0.5)
            o2.p.ex += (dx / (d || 1)) * f
            o2.p.ez += (dz / (d || 1)) * f
          }
        }
        emit({ t: 'wave', id: k.id, x: p.x, y: p.y, z: p.z, r: it.radius })
        break
      case 'chaos': {
        const ahead = race.karts.filter((o2) => o2.place < k.place && !o2.finished).sort((a, b) => b.place - a.place).slice(0, it.targets)
        ahead.forEach((o2, i) => race.pending.push({ at: race.clock + 0.35 + i * 0.3, fn: 'chaos', target: o2.id, by: k.id }))
        emit({ t: 'chaos', id: k.id, targets: ahead.map((o2) => o2.id) })
        break
      }
      default:
    }
    k.itemCount = Math.max(0, k.itemCount - 1)
    if (k.itemCount <= 0) {
      k.item = null
      k.itemCount = 0
    }
  }

  function fire(k, kind, target) {
    const p = k.p
    const it = ITEMS[kind === 'shot' ? 'triple' : 'rocket']
    const fx = Math.sin(p.yaw)
    const fz = Math.cos(p.yaw)
    const pr = {
      id: nextProjectileId++,
      kind,
      owner: k.id,
      target,
      x: p.x + fx * (KART.radius + 1.6),
      y: p.y + 0.9,
      z: p.z + fz * (KART.radius + 1.6),
      yaw: p.yaw,
      speed: it.speed + Math.max(0, p.v * 0.5),
      age: 0,
      life: it.life,
      bounces: it.bounces ?? 0,
    }
    race.projectiles.push(pr)
  }

  const pq = {}
  function stepProjectiles() {
    const dt = TICK
    for (let i = race.projectiles.length - 1; i >= 0; i--) {
      const pr = race.projectiles[i]
      pr.age += dt
      let dead = pr.age > pr.life
      // Lenken (Homing Rocket)
      track.query(pr.x, pr.y, pr.z, pq)
      if (pr.kind === 'rocket') {
        const tgt = pr.target != null ? race.byId.get(pr.target) : null
        let ax
        let az
        const ahead = track.pointAt(pq.path, pq.s + 26)
        if (tgt && !tgt.finished && dist3(tgt.p, pr) < 55) {
          ax = tgt.p.x
          az = tgt.p.z
        } else {
          ax = ahead.x
          az = ahead.z
        }
        const want = Math.atan2(ax - pr.x, az - pr.z)
        const d = wrapAngle(want - pr.yaw)
        pr.yaw = wrapAngle(pr.yaw + clamp(d, -ITEMS.rocket.turn * dt, ITEMS.rocket.turn * dt))
      }
      pr.x += Math.sin(pr.yaw) * pr.speed * dt
      pr.z += Math.cos(pr.yaw) * pr.speed * dt
      track.query(pr.x, pr.y, pr.z, pq)
      if (pq.ground) pr.y += (pq.groundY + 0.9 - pr.y) * Math.min(1, dt * 10)
      if (pq.outside && !pq.edgeVoid) {
        if (pr.kind === 'shot' && pr.bounces > 0) {
          // Abprallen: Richtung an der Fahrbahnachse spiegeln
          pr.bounces--
          const n = Math.sign(pq.lateral)
          const vx = Math.sin(pr.yaw)
          const vz = Math.cos(pr.yaw)
          const dot = vx * pq.rx * n + vz * pq.rz * n
          pr.yaw = Math.atan2(vx - 2 * dot * pq.rx * n, vz - 2 * dot * pq.rz * n)
          const over = Math.abs(pq.lateral) - pq.wall
          pr.x -= pq.rx * n * (over + 0.3)
          pr.z -= pq.rz * n * (over + 0.3)
          emit({ t: 'bounce', x: pr.x, y: pr.y, z: pr.z })
        } else if (pr.kind === 'rocket') {
          const over = Math.abs(pq.lateral) - pq.wall
          const n = Math.sign(pq.lateral)
          pr.x -= pq.rx * n * (over + 0.2)
          pr.z -= pq.rz * n * (over + 0.2)
        } else dead = true
      }
      // Treffer
      if (!dead) {
        for (const k of race.karts) {
          if (k.finished) continue
          if (k.id === pr.owner && pr.age < 0.6) continue
          const dx = k.p.x - pr.x
          const dz = k.p.z - pr.z
          if (dx * dx + dz * dz < (KART.radius + 0.5) ** 2 && Math.abs(k.p.y + 0.8 - pr.y) < 2.5) {
            hit(k, ITEMS[pr.kind === 'shot' ? 'triple' : 'rocket'].hit, pr.owner, pr.kind)
            dead = true
            break
          }
        }
      }
      // Projektil trifft Mine → beide weg
      if (!dead) {
        for (let j = race.hazards.length - 1; j >= 0; j--) {
          const h = race.hazards[j]
          if (h.kind === 'mine' && (h.x - pr.x) ** 2 + (h.z - pr.z) ** 2 < 9) {
            race.hazards.splice(j, 1)
            emit({ t: 'hazardGone', hid: h.id, x: h.x, y: h.y, z: h.z, kind: h.kind, boom: true })
            dead = true
            break
          }
        }
      }
      if (dead) {
        race.projectiles.splice(i, 1)
        emit({ t: 'boom', kind: pr.kind, x: pr.x, y: pr.y, z: pr.z })
      }
    }
  }

  function stepHazards() {
    for (let i = race.hazards.length - 1; i >= 0; i--) {
      const h = race.hazards[i]
      h.age += TICK
      const it = ITEMS[h.kind]
      let gone = h.age > h.life
      let boom = false
      if (!gone && h.age > (it.arm ?? 0.3)) {
        for (const k of race.karts) {
          if (k.finished) continue
          if (h.kind === 'oil' && k.id === h.owner && h.age < 1.5) continue
          const dx = k.p.x - h.x
          const dz = k.p.z - h.z
          if (dx * dx + dz * dz < it.radius * it.radius && Math.abs(k.p.y - h.y) < 2) {
            if (h.kind === 'mine') {
              hit(k, it.hit, h.owner, 'mine')
              gone = true
              boom = true
              break
            } else if (k.p.grounded && hit(k, it.hit, h.owner, 'oil')) {
              h.life = Math.min(h.life, h.age + 6) // Pfütze wird kleiner
            }
          }
        }
      }
      if (gone) {
        race.hazards.splice(i, 1)
        emit({ t: 'hazardGone', hid: h.id, x: h.x, y: h.y, z: h.z, kind: h.kind, boom })
      }
    }
  }

  function stepBoxes() {
    for (const b of race.boxes) {
      if (!b.active) {
        if (Number.isFinite(freq.respawn) && freq.density > 0) {
          b.respawn -= TICK
          if (b.respawn <= 0) {
            b.active = true
            emit({ t: 'box', bid: b.id, active: true })
          }
        }
        continue
      }
      for (const k of race.karts) {
        if (k.finished || k.p.fallT > 0) continue
        const dx = k.p.x - b.x
        const dz = k.p.z - b.z
        const dy = k.p.y + 0.8 - b.y
        if (dx * dx + dz * dz + dy * dy > (KART.radius + 1.3) ** 2) continue
        b.active = false
        b.respawn = freq.respawn
        emit({ t: 'box', bid: b.id, active: false, by: k.id, x: b.x, y: b.y, z: b.z })
        if (!k.item && k.roulette <= 0) {
          k.rouletteItem = rollItem(k.place, race.karts.length, rng)
          k.roulette = ROULETTE_TIME
          emit({ t: 'roulette', id: k.id })
        }
        break
      }
    }
    for (const k of race.karts) {
      if (k.roulette > 0) {
        k.roulette -= TICK
        if (k.roulette <= 0) {
          k.roulette = 0
          k.item = k.rouletteItem
          k.itemCount = ITEMS[k.item].count ?? 1
          k.rouletteItem = null
          emit({ t: 'item', id: k.id, item: k.item })
        }
      }
    }
  }

  // ---------- Kart gegen Kart ----------
  // Jedes Auto ist eine Kapsel: Mittellinie in Fahrtrichtung (± CAP_HALF), Radius CAP_R → 4,5 × 2,0 m.
  // Kontakt, wenn sich die Mittellinien näher als 2 × CAP_R kommen; Stoßrichtung = kürzeste Verbindung.
  const CAP_R = KART.width / 2
  const CAP_HALF = KART.length / 2 - CAP_R
  const REACH = (CAP_HALF + CAP_R) * 2
  const seg = { ax: 0, az: 0, bx: 0, bz: 0 }

  function closestPoints(a, b) {
    const ux = Math.sin(a.yaw) * CAP_HALF
    const uz = Math.cos(a.yaw) * CAP_HALF
    const vx = Math.sin(b.yaw) * CAP_HALF
    const vz = Math.cos(b.yaw) * CAP_HALF
    // Segmente p1→q1 (a) und p2→q2 (b), Richtungen d1 = 2u, d2 = 2v
    const p1x = a.x - ux
    const p1z = a.z - uz
    const p2x = b.x - vx
    const p2z = b.z - vz
    const d1x = 2 * ux
    const d1z = 2 * uz
    const d2x = 2 * vx
    const d2z = 2 * vz
    const rx = p1x - p2x
    const rz = p1z - p2z
    const aa = d1x * d1x + d1z * d1z
    const e = d2x * d2x + d2z * d2z
    const f = d2x * rx + d2z * rz
    const c = d1x * rx + d1z * rz
    const bb = d1x * d2x + d1z * d2z
    const denom = aa * e - bb * bb
    let s = denom > 1e-9 ? clamp((bb * f - c * e) / denom, 0, 1) : 0
    let t = (bb * s + f) / e
    if (t < 0) {
      t = 0
      s = clamp(-c / aa, 0, 1)
    } else if (t > 1) {
      t = 1
      s = clamp((bb - c) / aa, 0, 1)
    }
    seg.ax = p1x + d1x * s
    seg.az = p1z + d1z * s
    seg.bx = p2x + d2x * t
    seg.bz = p2z + d2z * t
    return seg
  }

  function collide() {
    const ks = race.karts
    for (let i = 0; i < ks.length; i++) {
      const a = ks[i].p
      if (a.fallT > 0) continue
      for (let j = i + 1; j < ks.length; j++) {
        const b = ks[j].p
        if (b.fallT > 0) continue
        const cx = b.x - a.x
        const cz = b.z - a.z
        if (cx * cx + cz * cz >= REACH * REACH || Math.abs(a.y - b.y) > 1.6) continue
        const cp = closestPoints(a, b)
        const dx = cp.bx - cp.ax
        const dz = cp.bz - cp.az
        const r = CAP_R * 2
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        let d = Math.sqrt(d2)
        let nx
        let nz
        if (d > 1e-4) {
          nx = dx / d
          nz = dz / d
        } else {
          // Mittellinien schneiden sich: entlang der Verbindung der Mittelpunkte trennen
          d = 0
          const cl = Math.hypot(cx, cz) || 1
          nx = cx / cl || 1
          nz = cz / cl
        }
        const push = (r - d) / 2 + 0.01
        a.x -= nx * push
        a.z -= nz * push
        b.x += nx * push
        b.z += nz * push
        // Relativgeschwindigkeit entlang der Normalen
        const avx = Math.sin(a.yaw + a.slip) * a.v + a.ex
        const avz = Math.cos(a.yaw + a.slip) * a.v + a.ez
        const bvx = Math.sin(b.yaw + b.slip) * b.v + b.ex
        const bvz = Math.cos(b.yaw + b.slip) * b.v + b.ez
        const rel = (avx - bvx) * nx + (avz - bvz) * nz
        if (rel > 0) {
          // Boostendes Kart schiebt stärker
          const wa = a.boostP > b.boostP + 0.2 ? 0.3 : b.boostP > a.boostP + 0.2 ? 1.7 : 1
          const imp = rel * 0.45 + KART.kartBounce * 0.08
          a.ex -= nx * imp * wa
          a.ez -= nz * imp * wa
          b.ex += nx * imp * (2 - wa)
          b.ez += nz * imp * (2 - wa)
          a.v *= 1 - KART.kartSpeedLoss * Math.min(1, rel / 10)
          b.v *= 1 - KART.kartSpeedLoss * 0.5 * Math.min(1, rel / 10)
          if (rel > 4) emit({ t: 'bump', a: ks[i].id, b: ks[j].id, x: (cp.ax + cp.bx) / 2, y: (a.y + b.y) / 2 + 0.5, z: (cp.az + cp.bz) / 2, f: rel })
        }
      }
    }
  }

  function slipstream() {
    const S = BOOST.slipstream
    const cosCone = Math.cos(S.cone)
    for (const k of race.karts) {
      const p = k.p
      let inDraft = false
      if (p.v > KART.maxSpeed * 0.6 && p.grounded && !k.finished) {
        const fx = Math.sin(p.yaw)
        const fz = Math.cos(p.yaw)
        for (const o2 of race.karts) {
          if (o2 === k) continue
          const dx = o2.p.x - p.x
          const dz = o2.p.z - p.z
          const d = Math.hypot(dx, dz)
          if (d < KART.radius * 2.5 || d > S.range) continue
          if ((dx * fx + dz * fz) / d > cosCone) {
            inDraft = true
            break
          }
        }
      }
      if (inDraft) {
        p.slipT += TICK
        if (p.slipT >= S.charge) {
          p.slipT = 0
          applyBoost(p, S.power, S.time)
          p.boostFx = 21
          emit({ t: 'slip', id: k.id })
        }
      } else p.slipT = Math.max(0, p.slipT - TICK * 2)
    }
  }

  // ---------- Fortschritt ----------
  function progress(k, q) {
    const p = k.p
    if (p.fallT > 0 || !q) return
    const s = q.mainS
    let d = s - k.progS
    if (d > L / 2) d -= L
    else if (d < -L / 2) d += L
    if (Math.abs(d) > 80) {
      // Zurückgesetzt oder Strecke springt: Position übernehmen, nichts zählen
      k.progS = s
      return
    }
    const target = () => (k.nextCp >= K ? 0 : track.checkpoints[k.nextCp].s)
    const prevTarget = () => (k.nextCp <= 1 ? 0 : track.checkpoints[k.nextCp - 1].s)
    const between = (from, delta, c) => {
      // liegt c in (from, from + delta] (vorwärts, modulo L)?
      let rel = c - from
      while (rel <= 0) rel += L
      while (rel > L) rel -= L
      return rel <= delta
    }
    if (d > 0) {
      let guard = 0
      while (guard++ < K + 1 && between(k.progS, d, target())) {
        if (k.nextCp >= K) {
          // Ziellinie mit allen Checkpoints → Runde
          k.lap++
          if (k.lap > 1) {
            const lt = race.time - k.lapStart
            k.lapTimes.push(lt)
            // Plausibilität: schneller als mit doppeltem Höchsttempo geht keine Runde (schützt Rekorde vor Glitches)
            const plausible = lt > L / (KART.maxSpeed * 2)
            if (plausible && (k.bestLap == null || lt < k.bestLap)) k.bestLap = lt
            emit({ t: 'lap', id: k.id, lap: k.lap, time: lt })
          }
          k.prevLapStart = k.lapStart
          k.lapStart = k.lap === 1 ? 0 : race.time
          k.nextCp = K > 1 ? 1 : K
          if (k.lap > laps) {
            finish(k)
            break
          }
          if (k.lap === laps && laps > 1) emit({ t: 'finalLap', id: k.id })
        } else {
          k.nextCp++
          emit({ t: 'cp', id: k.id, cp: k.nextCp - 1 })
        }
      }
    } else if (d < 0) {
      // Rückwärts über den zuletzt passierten Checkpoint → muss erneut passiert werden
      const last = prevTarget()
      if (between(s, -d, last) && !(k.nextCp >= K && k.lap === 0)) {
        if (k.nextCp <= 1 || (K === 1 && k.nextCp === K)) {
          if (k.lap > 0) {
            // Runde rückgängig machen (inkl. der dabei gemessenen Rundenzeit)
            if (k.lap > 1 && k.lapTimes.length >= k.lap - 1) k.lapTimes.pop()
            k.bestLap = k.lapTimes.length ? Math.min(...k.lapTimes) : null
            k.lapStart = k.prevLapStart ?? 0
            k.lap--
            k.nextCp = K
          }
        } else k.nextCp--
      }
    }
    k.progS = s
    // Fortschrittswert für Positionen (gegen Abkürzen über Checkpoints begrenzt)
    let adj = s
    if (k.nextCp >= K && s < L * 0.25) adj = s + L
    if (k.nextCp <= 1 && s > L * 0.75 && k.lap > 0) adj = s - L
    const cap = k.nextCp >= K ? L + 40 : track.checkpoints[k.nextCp].s + 40
    k.score = (k.lap - 1) * L + Math.min(adj, cap) + (k.lap === 0 ? 0 : 0)
    if (k.lap === 0) k.score = adj - L

    // Falsche Richtung
    const dirDot = Math.sin(p.yaw) * q.tx + Math.cos(p.yaw) * q.tz
    if (p.v > 4 && dirDot < -0.35 && q.path.kind === 'main') k.wrongT += TICK
    else k.wrongT = Math.max(0, k.wrongT - TICK * 2)
    const ww = k.wrongT > RACE.wrongWayTime
    if (ww !== k.wrongWay) k.wrongWay = ww
  }

  function finish(k) {
    k.finished = true
    k.finishTime = race.time
    k.lap = laps
    const place = race.karts.filter((o2) => o2.finished).length
    k.place = place
    emit({ t: 'finish', id: k.id, place, time: k.finishTime, bestLap: k.bestLap })
    if (!k.isBot && race.firstHumanFinish == null) race.firstHumanFinish = race.time
    // Danach fährt ein Autopilot weiter (Ehrenrunde)
    if (!k.brain) k.autopilot = createBrain(k, race, 'normal', rng)
  }

  function updatePlaces() {
    const sorted = race.karts.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime
      if (a.finished) return -1
      if (b.finished) return 1
      return b.score - a.score
    })
    sorted.forEach((k, i) => (k.place = i + 1))
  }

  // ---------- Countdown & Start-Boost ----------
  function countdownInputs() {
    for (const k of race.karts) {
      const held = (k.isBot ? k.brain.startThrottle(race.countdown) : k.input.btn & BTN.throttle) !== 0
      if (held && k.holdStart == null) k.holdStart = race.countdown
      if (!held) k.holdStart = null
    }
  }

  function applyStart() {
    for (const k of race.karts) {
      if (k.holdStart == null) continue
      const pressedAt = k.holdStart // Sekunden vor GO
      if (pressedAt <= START_BOOST.early && pressedAt >= START_BOOST.late) {
        applyBoost(k.p, BOOST.start.power, BOOST.start.time)
        k.p.v = KART.maxSpeed * 0.55
        k.p.boostFx = 22
        emit({ t: 'startBoost', id: k.id })
      } else if (pressedAt > START_BOOST.stallBefore) {
        // zu früh: Motor säuft ab
        k.p.slowT = START_BOOST.stallTime
        emit({ t: 'stall', id: k.id })
      }
    }
  }

  // ---------- Hauptschritt ----------
  function step() {
    race.tick++
    race.clock += TICK
    if (race.phase === 'done') return

    if (race.phase === 'intro') {
      race.introT -= TICK
      if (race.introT <= 0) {
        race.phase = 'countdown'
        race.countdown = RACE.countdown
        emit({ t: 'count', n: 3 })
      }
    } else if (race.phase === 'countdown') {
      const before = Math.ceil(race.countdown)
      race.countdown -= TICK
      countdownInputs()
      const after = Math.ceil(race.countdown)
      if (after !== before && after > 0) emit({ t: 'count', n: after })
      if (race.countdown <= 0) {
        race.phase = 'race'
        race.countdown = 0
        emit({ t: 'go' })
        applyStart()
      }
    } else {
      race.time += TICK
    }

    const frozen = race.phase !== 'race'
    for (const k of race.karts) {
      let btn = k.input.btn
      let steer = k.input.steer
      const brain = k.finished ? k.brain ?? k.autopilot : k.brain
      if (brain && !frozen) {
        const cmd = brain.think()
        btn = cmd.btn
        steer = cmd.steer
      } else if (frozen && brain) {
        btn = 0
        steer = 0
      }
      const itemPressed = !frozen && !k.finished && btn & BTN.item && !(k.p.prevBtn & BTN.item)
      const p = k.p
      const wasDrift = p.drift
      k.q = stepKart(p, btn, steer, track, { frozen, controls: true, out: (k.qbuf ??= {}) })
      if (wasDrift && !p.drift && p.boostFx > 10 && p.boostFx < 14) {
        k.stats.drifts++
        k.stats.maxTier = Math.max(k.stats.maxTier, p.boostFx - 10)
        emit({ t: 'miniTurbo', id: k.id, tier: p.boostFx - 10 })
      }
      if (p.boostFx === 20) emit({ t: 'trick', id: k.id })
      if (p.fallT > 0 && p.fallT >= KART.respawnDelay - TICK * 1.5) emit({ t: 'fall', id: k.id })
      if (itemPressed && p.spinT <= 0) useItem(k)
      if (!frozen && !k.finished) progress(k, k.q)
    }
    if (!frozen) {
      collide()
      slipstream()
      stepBoxes()
      stepProjectiles()
      stepHazards()
      for (let i = race.pending.length - 1; i >= 0; i--) {
        const pe = race.pending[i]
        if (race.clock < pe.at) continue
        race.pending.splice(i, 1)
        const k = race.byId.get(pe.target)
        if (k) {
          emit({ t: 'chaosHit', id: k.id, x: k.p.x, y: k.p.y, z: k.p.z })
          hit(k, ITEMS.chaos.hit, pe.by, 'chaos')
        }
      }
      updatePlaces()
      checkEnd()
    }
  }

  function checkEnd() {
    const ks = race.karts
    if (!ks.length) return end('empty')
    const humans = ks.filter((k) => !k.isBot)
    if (ks.every((k) => k.finished)) return end('finished')
    if (humans.length && humans.every((k) => k.finished)) return end('finished')
    if (race.firstHumanFinish != null && race.time - race.firstHumanFinish > (o.finishGrace ?? RACE.finishGrace)) return end('timeout')
    if (!humans.length && o.requireHumans) return end('empty')
  }

  function end(reason) {
    if (race.phase === 'done') return
    // Nicht angekommene Fahrer: geschätzte Zielzeit aus Restdistanz und Schnitt
    const avg = KART.maxSpeed * 0.85
    for (const k of race.karts) {
      if (k.finished) continue
      const remaining = Math.max(0, (laps + 1) * L - (k.score + L))
      k.estTime = race.time + remaining / avg
    }
    const unfinished = race.karts.filter((k) => !k.finished).sort((a, b) => a.estTime - b.estTime)
    const finished = race.karts.filter((k) => k.finished).sort((a, b) => a.finishTime - b.finishTime)
    ;[...finished, ...unfinished].forEach((k, i) => (k.place = i + 1))
    race.phase = 'done'
    race.endReason = reason
    emit({ t: 'end', reason })
  }

  function results() {
    return race.karts
      .slice()
      .sort((a, b) => a.place - b.place)
      .map((k) => ({
        id: k.id,
        name: k.name,
        isBot: k.isBot,
        place: k.place,
        finished: k.finished,
        time: k.finished ? k.finishTime : k.estTime ?? null,
        bestLap: k.bestLap,
        lapTimes: k.lapTimes.slice(),
        color: k.color,
        cosmetics: k.cosmetics,
        stats: { ...k.stats },
      }))
  }

  function drainEvents() {
    const e = race.events
    race.events = []
    return e
  }

  Object.assign(race, { step, setInput, addRacer, removeRacer, setBot, drainEvents, results, end, hit, kartSpeed })
  return race
}

function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export { DRIFT }
