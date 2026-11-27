// Gang-Imperium in der Welt: macht sichtbar, was die Hintergrund-Simulation (shared/empire.js) rechnet.
//
//   Mitarbeiter  Dealer stehen an ihrer Ecke im zugewiesenen Gebiet, Wachen/Lieutenants an Posten, Begleiter folgen
//                dem Spieler, Producer arbeiten im Apartment an der Mischstation – jeweils als echte NPCs, sobald der
//                Spieler in der Nähe ist. Ihre Gesundheit wird beim Verschwinden zurückgeschrieben, Tote sind tot.
//   KI-Gangs     bewachen ihre Gebiete mit Posten; feindlich, wenn Krieg herrscht oder der Spieler angreift
//   Kämpfe       Einsätze des Spielers und Angriffe von KI-Gangs auf seine Gebiete werden in Spielernähe als echter
//                Kampf ausgetragen (Ergebnis aus den Überlebenden), sonst entscheidet die Simulation.
import { CITY } from '../shared/config.js'
import { ringPoint, walkable, CROWD } from '../shared/crowd.js'
import { TERRITORIES, TERRITORY_BY_ID, terrState } from '../shared/territories.js'
import { RIVAL_BY_ID, rivalOf, stance, logEvent } from '../shared/gangs.js'
import { crewOf, hurtMember, ROLES, TASK_NAMES } from '../shared/crew.js'
import { defendersOf, resolveLive, resolveThreatLive } from '../shared/operations.js'
import { absMinute } from '../shared/production.js'
import { hqDoor } from '../shared/hq.js'

const C = CITY.cell
const NEAR = 80 // Posten erscheinen in diesem Umkreis
const FAR = 105 // … und verschwinden jenseits davon
const FIGHT_RANGE = 160
const MIXER = { x: 2.2, z: 4.0 } // Arbeitsplatz im Apartment (lokal)

const hex = (c) => c.replace('#', '')
const idHash = (s, n = 0) => {
  let h = 2166136261 ^ n
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619)
  return (h >>> 0) / 4294967296
}

/** Gehweg-Posten in einem Gebiet (deterministisch aus einem Schlüssel) */
export function postIn(tid, key, inset = CROWD.inset + 1.3) {
  const T = TERRITORY_BY_ID[tid]
  const cells = T.cells.filter(([i, j]) => walkable(i, j))
  const [i, j] = (cells.length ? cells : T.cells)[
    Math.floor(idHash(key, 1) * (cells.length || T.cells.length))
  ]
  const L = C - 2 * inset
  return ringPoint(i, j, idHash(key, 2) * 4 * L, inset, {})
}

export function createGangWorld({ store, city, forces, interiors, audio, onEvent, getActors }) {
  const st = () => store.state
  const spawned = new Map() // Schlüssel → Einheit
  const deadPosts = new Map() // Rivalen-Posten → Spielminute, ab der wieder jemand dort steht
  const fights = [] // laufende Kämpfe in der Welt
  let scanT = 0

  const gangHex = () => hex(st().gang?.color ?? '#ff3fa4')
  const skinFor = (color, heavy, armed) => `char:gang:${color}:${heavy ? 1 : 0}:${armed ? 1 : 0}`

  /** Einheit für ein Mitglied */
  function spawnMember(m, x, z, mode, extra = {}) {
    const heavy = m.gear === 'smg' || m.gear === 'shotgun'
    const type = !m.gear ? 'dealer' : heavy ? 'crewHeavy' : 'crew'
    return forces.spawnUnit(type, x, z, {
      mode,
      base: mode,
      member: m.id,
      skin: skinFor(gangHex(), heavy, !!m.gear),
      hp: Math.max(5, m.health),
      armor: m.vest ? 40 : 0,
      accuracy: 0.3 + m.combat * 0.004,
      damage: (heavy ? 4.5 : 7) + m.combat * 0.04,
      ...extra,
    })
  }

  function spawnRival(gang, x, z, mode, extra = {}) {
    const heavy = extra.heavy ?? false
    return forces.spawnUnit(heavy ? 'rivalHeavy' : 'rival', x, z, {
      mode,
      base: mode,
      gang,
      skin: skinFor(hex(RIVAL_BY_ID[gang].color), heavy, true),
      hostile: stance(st(), gang) === 'war',
      ...extra,
    })
  }

  function despawn(key) {
    const u = spawned.get(key)
    spawned.delete(key)
    if (!u) return
    if (u.member && u.mode !== 'dead') {
      const m = crewOf(st()).find((x) => x.id === u.member)
      if (m) m.health = Math.max(1, Math.min(100, Math.round(u.hp)))
    }
    const n = forces.units.indexOf(u)
    if (n >= 0 && u.mode !== 'dead') forces.units.splice(n, 1)
  }

  /** Punkt des Spielers in der Stadt (drinnen: Tür) */
  function playerPoint() {
    const door = interiors.door()
    const sim = getActors().player.sim
    return door ? { x: door.x, z: door.z } : { x: sim.x, z: sim.z }
  }

  // ---------- Was soll gerade sichtbar sein? ----------
  function wanted() {
    const s = st()
    const want = new Map()
    const P = playerPoint()
    const a = getActors()
    const inside = interiors.current
    const onFoot = a.player.mode === 'foot' && !inside
    const near = (x, z, r = NEAR) => Math.hypot(x - P.x, z - P.z) < r
    const busy = new Set(fights.flatMap((f) => f.territory))
    const hq = s.gang && city ? hqDoor(s, city) : null
    let idleSlot = 0
    if (s.gang) {
      let slot = 0
      for (const m of crewOf(s)) {
        if (m.status !== 'ok') continue
        const k = m.task.kind
        if ((k === 'deal' || k === 'guard' || k === 'lead') && !inside) {
          const p = postIn(m.task.territory, m.id + k)
          if (near(p.x, p.z))
            want.set(`m:${m.id}`, {
              kind: 'member',
              m,
              x: p.x,
              z: p.z,
              mode: k === 'deal' ? 'dealer' : 'guard',
            })
        } else if (k === 'idle' && hq && !inside && near(hq.x, hq.z)) {
          // freie Leute halten sich am Hauptquartier auf
          const side = -hq.nz
          const fwd = hq.nx
          const n = idleSlot++
          const off = (n % 2 ? 1 : -1) * (1.6 + Math.floor(n / 2) * 1.3)
          want.set(`m:${m.id}`, {
            kind: 'member',
            m,
            x: hq.x + side * off + hq.nx * 0.8,
            z: hq.z + fwd * off + hq.nz * 0.8,
            mode: m.gear ? 'guard' : 'dealer',
            yaw: Math.atan2(hq.nx, hq.nz),
          })
        } else if (k === 'heist' && inside?.kind === 'bank') {
          // in der Schalterhalle: verteilen und sichern
          const o = inside.origin
          want.set(`m:${m.id}`, {
            kind: 'member',
            m,
            x: o[0] + 4 + slot * 2.6,
            z: o[2] + 9,
            mode: 'guard',
            yaw: Math.PI,
          })
          slot++
        } else if ((k === 'escort' || k === 'heist') && onFoot) {
          want.set(`m:${m.id}`, { kind: 'member', m, mode: 'follow', slot: slot++, escort: true })
        } else if (k === 'produce' && inside?.kind === 'home') {
          const o = inside.origin
          want.set(`m:${m.id}`, {
            kind: 'member',
            m,
            x: o[0] + MIXER.x + slot * 0.4,
            z: o[2] + MIXER.z + slot * 0.9,
            mode: 'guard',
            yaw: -Math.PI / 2,
            worker: true,
          })
          slot++
        }
      }
    }
    // Posten der KI-Gangs in ihren Gebieten
    if (!inside) {
      const now = absMinute(s)
      for (const T of TERRITORIES) {
        if (Math.hypot(T.cx - P.x, T.cz - P.z) > 64 * 1.42 + NEAR || busy.has(T.id)) continue
        const owner = terrState(s, T.id).owner
        if (!owner || owner === 'player') continue
        const n = T.id === RIVAL_BY_ID[owner].hq ? 4 : 2
        for (let k = 0; k < n; k++) {
          const key = `r:${T.id}:${k}`
          if ((deadPosts.get(key) ?? 0) > now) continue
          const p = postIn(T.id, `${owner}${k}`)
          if (near(p.x, p.z))
            want.set(key, { kind: 'rival', gang: owner, x: p.x, z: p.z, heavy: k === 3 })
        }
      }
    }
    return want
  }

  function reconcile() {
    const want = wanted()
    for (const key of [...spawned.keys()]) {
      const u = spawned.get(key)
      // von außen entfernt (Aufräumen in großer Entfernung, Festnahme)
      if (!forces.units.includes(u)) {
        spawned.delete(key)
        continue
      }
      if (u.fight) continue // gehört zu einem laufenden Kampf
      const w = want.get(key)
      const P = playerPoint()
      const far = Math.hypot(u.x - P.x, u.z - P.z) > FAR && !(u.x < -1000)
      if (
        !w ||
        (w.escort &&
          Math.hypot(u.x - getActors().player.sim.x, u.z - getActors().player.sim.z) > 45) ||
        (far && !w.escort)
      )
        despawn(key)
    }
    const sim = getActors().player.sim
    for (const [key, w] of want) {
      if (spawned.has(key)) {
        const u = spawned.get(key)
        if (w.slot != null) u.slot = w.slot
        continue
      }
      let u
      if (w.kind === 'member') {
        const x = w.escort ? sim.x - Math.sin(sim.yaw) * 2 + (w.slot - 1) * 0.8 : w.x
        const z = w.escort ? sim.z - Math.cos(sim.yaw) * 2 : w.z
        u = spawnMember(w.m, x, z, w.mode, { slot: w.slot, yaw: w.yaw ?? sim.yaw })
      } else u = spawnRival(w.gang, w.x, w.z, 'guard', { heavy: w.heavy, post: key })
      spawned.set(key, u)
    }
  }

  // ---------- Tote, Feindschaft ----------
  function bookkeeping() {
    const s = st()
    for (const [key, u] of [...spawned]) {
      if (u.mode !== 'dead' || u.booked) continue
      u.booked = true
      spawned.delete(key)
      if (u.member) {
        const m = crewOf(s).find((x) => x.id === u.member)
        if (m) {
          hurtMember(s, m, 999)
          onEvent('toast', { text: `${m.name} ist gefallen.`, kind: 'warn' })
        }
      } else if (u.gang) {
        const r = rivalOf(s, u.gang)
        r.members = Math.max(2, r.members - 1)
        if (u.post) deadPosts.set(u.post, absMinute(s) + 720)
      }
    }
    // Feindschaft der Rivalen folgt der Diplomatie (oder einem Angriff)
    for (const u of forces.units)
      if (u.faction === 'rival' && !u.fightHostile) u.hostile = stance(s, u.gang) === 'war'
  }

  /** Der Spieler hat einen Rivalen angegriffen: Beziehung bricht ein, seine Leute in der Nähe werden feindlich */
  function rivalAttacked(u) {
    const s = st()
    const r = rivalOf(s, u.gang)
    if (!u.hostile) {
      r.relation = Math.max(-100, r.relation - 25)
      if (s.gang?.alliance === u.gang && r.relation < 20) s.gang.alliance = null
      if (s.gang) logEvent(s, `Du hast Leute der ${RIVAL_BY_ID[u.gang].name} angegriffen.`, 'warn')
    }
    for (const o of forces.units)
      if (o.gang === u.gang && Math.hypot(o.x - u.x, o.z - u.z) < 45) {
        o.hostile = o.fightHostile = true
        o.aggro = true
      }
  }

  // ---------- Kämpfe in der Welt ----------
  function edgePoint(T, from, k) {
    // Anmarsch von der Seite des Hauptquartiers bzw. zufällig, 30–40 m vor dem Zentrum
    const a = Math.atan2(from.x - T.cx, from.z - T.cz) + (k - 1.5) * 0.25
    return { x: T.cx + Math.sin(a) * 36, z: T.cz + Math.cos(a) * 36 }
  }

  function startOpFight(op) {
    const s = st()
    const T = TERRITORY_BY_ID[op.target]
    const def = defendersOf(s, op.target)
    const hq = TERRITORY_BY_ID[s.gang.hqTerritory]
    const center = postIn(T.id, 'center', CROWD.inset)
    const att = []
    op.members.forEach((id, k) => {
      const m = crewOf(s).find((x) => x.id === id)
      if (!m) return
      despawn(`m:${id}`)
      const p = edgePoint(T, { x: hq.cx, z: hq.cz }, k)
      const u = spawnMember(m, p.x, p.z, 'move', {
        dest: { x: center.x + (k % 3) - 1, z: center.z + Math.floor(k / 3) },
        fight: true,
      })
      spawned.set(`m:${id}`, u)
      att.push(u)
    })
    const defs = []
    for (let k = 0; k < def.count && def.gang; k++) {
      const p = postIn(T.id, `def${k}`, CROWD.inset + (k % 2) * 2)
      const u = spawnRival(def.gang, p.x, p.z, 'guard', {
        hostile: true,
        fightHostile: true,
        heavy: k % 3 === 2,
        fight: true,
      })
      defs.push(u)
    }
    for (const key of [...spawned.keys()]) if (key.startsWith(`r:${T.id}:`)) despawn(key)
    op.live = true
    fights.push({ kind: 'op', ref: op, territory: T.id, att, def: defs, t: 0 })
    onEvent('toast', { text: `Deine Leute greifen in ${T.name} an!`, kind: 'warn' })
    audio.play('phone')
  }

  function startThreatFight(th) {
    const s = st()
    const T = TERRITORY_BY_ID[th.target]
    const P = playerPoint()
    const hq = TERRITORY_BY_ID[RIVAL_BY_ID[th.gang].hq]
    const dest = postIn(T.id, 'center', CROWD.inset)
    const att = []
    for (let k = 0; k < th.count; k++) {
      const p = edgePoint(T, { x: hq.cx, z: hq.cz }, k)
      // nie direkt neben dem Spieler auftauchen
      if (Math.hypot(p.x - P.x, p.z - P.z) < 18) {
        p.x = T.cx + (T.cx - P.x) * 0.6
        p.z = T.cz + (T.cz - P.z) * 0.6
      }
      att.push(
        spawnRival(th.gang, p.x, p.z, 'move', {
          dest: { x: dest.x + (k % 3) - 1, z: dest.z },
          hostile: true,
          fightHostile: true,
          aggro: true,
          heavy: k % 4 === 3,
          fight: true,
        }),
      )
    }
    th.live = true
    fights.push({ kind: 'threat', ref: th, territory: T.id, att, t: 0 })
    onEvent('toast', {
      text: `${RIVAL_BY_ID[th.gang].name} greifen ${T.name} an – verteidige dein Gebiet!`,
      kind: 'warn',
    })
  }

  const alive = (list) => list.filter((u) => u.mode !== 'dead').length

  function updateFights(dt) {
    const s = st()
    const P = playerPoint()
    for (const f of [...fights]) {
      f.t += dt
      const T = TERRITORY_BY_ID[f.territory]
      const away = Math.hypot(T.cx - P.x, T.cz - P.z) > FIGHT_RANGE + 80
      let result = null
      if (f.kind === 'op') {
        const a = alive(f.att)
        const d = alive(f.def)
        if (a === 0 || d === 0 || f.t > 240 || away) {
          // Gesundheit der Überlebenden übernehmen
          for (const u of f.att) {
            const m = crewOf(s).find((x) => x.id === u.member)
            if (m && u.mode !== 'dead') m.health = Math.max(1, Math.round(u.hp))
          }
          result = {
            type: 'opResult',
            ...resolveLive(
              s,
              f.ref,
              { attackers: a, defenders: f.t > 240 && a > d ? 0 : d },
              Math.random,
            ),
          }
        }
      } else {
        const a = alive(f.att)
        const guards = forces.units.filter(
          (u) =>
            u.faction === 'crew' && u.mode !== 'dead' && Math.hypot(u.x - T.cx, u.z - T.cz) < 90,
        ).length
        const playerHere = !away && s.player.health > 0
        if (a === 0 || f.t > 180 || away)
          result = {
            type: 'threatResult',
            ...resolveThreatLive(s, f.ref, {
              attackers: a === 0 ? 0 : guards + (playerHere ? 1 : 0) > a ? 0 : a,
              defenders: guards,
            }),
          }
      }
      if (!result) continue
      fights.splice(fights.indexOf(f), 1)
      for (const u of [...f.att, ...(f.def ?? [])]) u.fight = false
      onEvent('gangResult', result)
    }
  }

  /**
   * Pro Bild (nur im Spiel). Startet fällige Kämpfe in Spielernähe, verwaltet Posten, bucht Verluste.
   */
  function update(dt) {
    const s = st()
    bookkeeping()
    updateFights(dt)
    // fällige Kämpfe in Spielernähe jedes Bild prüfen – vor der Hintergrund-Simulation, die sie sonst entscheidet
    if (s.gang && !interiors.current) {
      const now = absMinute(s)
      const P = playerPoint()
      for (const op of s.gang.ops ?? []) {
        const T = TERRITORY_BY_ID[op.target]
        if (!op.live && now >= op.arrive && Math.hypot(T.cx - P.x, T.cz - P.z) < FIGHT_RANGE)
          startOpFight(op)
      }
      for (const th of s.gang.threats ?? []) {
        const T = TERRITORY_BY_ID[th.target]
        if (!th.live && now >= th.at - 3 && Math.hypot(T.cx - P.x, T.cz - P.z) < FIGHT_RANGE)
          startThreatFight(th)
      }
    }
    scanT -= dt
    if (scanT > 0) return
    scanT = 0.5
    reconcile()
  }

  /** Eigener NPC in Reichweite (Ansprechen) */
  function memberAt(x, z) {
    for (const [, u] of spawned) {
      if (!u.member || u.mode === 'dead') continue
      if (Math.hypot(u.x - x, u.z - z) < 1.8)
        return crewOf(st()).find((m) => m.id === u.member) ?? null
    }
    return null
  }
  function describe(m) {
    const t = m.task.territory ? ` · ${TERRITORY_BY_ID[m.task.territory].name}` : ''
    return `${m.name} (${ROLES[m.role].name}): ${TASK_NAMES[m.task.kind]}${t} · Moral ${Math.round(m.morale)} · ${m.sold ? `${m.sold} verkauft · ` : ''}Gesundheit ${Math.round(m.health)}`
  }

  /** Alles weg (neues Spiel, Festnahme): Einheiten bleiben in forces und werden dort mit aufgeräumt */
  function reset() {
    for (const f of fights) {
      f.ref.live = false
    }
    fights.length = 0
    spawned.clear()
    deadPosts.clear()
  }

  return { update, rivalAttacked, memberAt, describe, reset, fights, spawned }
}
