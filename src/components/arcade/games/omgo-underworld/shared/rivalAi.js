// KI der rivalisierenden Gangs (reine Logik, eine Spielstunde je Aufruf).
//
// Jede Gang: Einnahmen aus ihren Gebieten + Straßengeschäft, Kosten je Mitglied, rekrutiert bei Geld, und
// handelt in Abständen (Aggressivität): sie
//   • beansprucht herrenlose Nachbargebiete (Einfluss wächst),
//   • greift verfeindete KI-Gangs an (Kampf aus der Kampfkraft, Einfluss wechselt, Verluste),
//   • greift Gebiete des Spielers an, wenn sie mit ihm rivalisiert oder im Krieg ist (Bedrohung mit Vorlauf –
//     der Spieler kann hinfahren und mitkämpfen, sonst entscheidet die Simulation),
//   • reagiert auf Angriffe (Beziehung sinkt bis zum Krieg).
// Verbündete und freundliche Gangs greifen den Spieler nicht an.
import { RIVAL_BY_ID, stance, logEvent } from './gangs.js'
import {
  TERRITORY_BY_ID,
  neighbors,
  ownedBy,
  addInfluence,
  terrState,
  territoryIncome,
} from './territories.js'
import { battle, defendersOf, scheduleAttack } from './operations.js'

export function stepRivals(state, rng) {
  const events = []
  for (const r of state.rivals) {
    const R = RIVAL_BY_ID[r.id]
    const owned = ownedBy(state, r.id)
    const income =
      owned.reduce((a, t) => a + territoryIncome(state, t.id, r.id), 0) + r.members * 14
    r.bank += income - r.members * 12
    if (r.bank < 0) {
      r.bank = 0
      if (rng() < 0.3) r.members = Math.max(2, r.members - 1)
    }
    const cap = 8 + owned.length * 3
    if (r.bank > 1400 && r.members < cap && rng() < 0.35) {
      r.members++
      r.bank -= 1000
    }
    // Beziehungen beruhigen sich sehr langsam (Krieg bleibt lange Krieg)
    if (state.gang?.alliance !== r.id) r.relation += (-10 - r.relation) * 0.004
    for (const o of Object.keys(r.rel)) r.rel[o] += (-10 - r.rel[o]) * 0.004
    // Beziehungen bleiben im Bereich −100 … 100 (Abzüge kommen aus vielen Systemen)
    r.relation = Math.max(-100, Math.min(100, r.relation))
    for (const o of Object.keys(r.rel)) r.rel[o] = Math.max(-100, Math.min(100, r.rel[o]))
    r.cooldown = Math.max(0, r.cooldown - 1)
    if (r.cooldown > 0 || rng() > R.aggression * 0.22) continue
    r.cooldown = 3 + Math.floor(rng() * 4)

    // Ziel wählen: Nachbargebiete der eigenen (oder des Hauptquartiers)
    const front = new Map()
    for (const t of owned.length ? owned : [TERRITORY_BY_ID[R.hq]])
      for (const n of neighbors(t.id)) if (terrState(state, n.id).owner !== r.id) front.set(n.id, n)
    let best = null
    let bs = 0
    const pStance = stance(state, r.id)
    for (const t of front.values()) {
      const owner = terrState(state, t.id).owner
      let score = 0
      let kind = null
      if (!owner) {
        kind = 'expand'
        score = 2.5 + t.strategic * 0.3
      } else if (owner === 'player') {
        if (!state.gang) continue
        kind = 'player'
        score = pStance === 'war' ? 4 : pStance === 'rival' ? 2.2 : pStance === 'neutral' ? 0.5 : 0
      } else if ((r.rel[owner] ?? 0) < -20 && state.gang?.alliance !== owner) {
        kind = 'attack'
        const ratio = (r.members * R.combat) / Math.max(1, defendersOf(state, t.id).power / 12)
        score = (1.5 + R.aggression * 2) * Math.min(2, ratio * 0.6)
      }
      score *= 0.6 + rng() * 0.8
      if (kind && score > bs) {
        bs = score
        best = { t, kind, owner }
      }
    }
    if (!best || bs < 0.4) continue
    const { t, kind, owner } = best
    if (kind === 'expand') {
      addInfluence(state, t.id, r.id, 6 + rng() * 8)
    } else if (kind === 'attack') {
      const att = Math.max(2, Math.round(r.members * 0.35)) * 12 * R.combat
      const def = defendersOf(state, t.id)
      const b = battle(att, def.power, rng)
      const o = state.rivals.find((x) => x.id === owner)
      r.members = Math.max(2, r.members - Math.round(r.members * 0.35 * b.attLoss))
      o.members = Math.max(2, o.members - Math.round(def.count * b.defLoss))
      r.rel[owner] = Math.max(-100, (r.rel[owner] ?? 0) - 15)
      o.rel[r.id] = Math.max(-100, (o.rel[r.id] ?? 0) - 20)
      if (b.win) addInfluence(state, t.id, r.id, 30)
      else addInfluence(state, t.id, owner, 5)
      if (state.gang)
        logEvent(
          state,
          `Revierkampf in ${t.name}: ${R.name} gegen ${RIVAL_BY_ID[owner].name} – ${b.win ? R.name : RIVAL_BY_ID[owner].name} setzen sich durch.`,
        )
      events.push({ type: 'rivalWar', a: r.id, b: owner, territory: t.id, win: b.win })
    } else if (kind === 'player') {
      const th = scheduleAttack(state, r.id, t.id, Math.min(7, 2 + Math.floor(r.members * 0.25)))
      if (th) {
        r.relation = Math.max(-100, r.relation - 10)
        r.cooldown = 18 + Math.floor(rng() * 12) // ein Angriff will vorbereitet sein
        events.push({ type: 'threat', threat: th })
      }
    }
  }
  return events
}
