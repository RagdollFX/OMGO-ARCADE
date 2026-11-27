// Gebietseinsätze und Gebietskämpfe (reine Logik).
//
// Einsatz des Spielers: Zielgebiet wählen → Mitglieder (Enforcer, Hitmen, Lieutenants, Fahrer) und optional ein
// eigenes Fahrzeug zuweisen → Start. Die Leute sind unterwegs (Anfahrt nach Entfernung; mit Fahrzeug und Fahrer
// deutlich schneller), dann kämpfen sie gegen die Verteidiger des Besitzers.
//   • In Spielernähe kämpfen echte NPCs in der Welt (client/gangWorld.js), das Ergebnis ergibt sich aus den
//     Überlebenden (resolveLive).
//   • Weit weg: vereinfachte, konsistente Simulation aus der Kampfkraft der tatsächlich beteiligten Einheiten
//     (resolveRemote) – mit denselben Verlusten an echten Mitgliedern.
// Angriffe von KI-Gangs auf Gebiete des Spielers laufen über dieselbe Struktur (Bedrohung → Kampf).
import { TERRITORY_BY_ID, addInfluence, terrState } from './territories.js'
import { RIVAL_BY_ID, rivalOf, logEvent } from './gangs.js'
import { crewOf, memberPower, hurtMember, gainXp, ROLES } from './crew.js'
import { absMinute } from './production.js'

export const OP_ROLES = new Set(['enforcer', 'hitman', 'lieutenant', 'driver'])
export const WIN_INFLUENCE = 35

/** Verteidiger eines Gebiets: Anzahl und Kampfkraft je Einheit */
export function defendersOf(state, id) {
  const st = terrState(state, id)
  const owner = st.owner
  if (!owner) {
    // herrenlos: ein paar Kleinkriminelle der stärksten Gang im Gebiet
    const top = Object.entries(st.inf).sort((a, b) => b[1] - a[1])[0]
    if (!top || top[0] === 'player') return { gang: null, count: 0, power: 0 }
    return { gang: top[0], count: 2, power: 12 * RIVAL_BY_ID[top[0]].combat }
  }
  if (owner === 'player') {
    const guards = crewOf(state).filter(
      (m) =>
        m.status === 'ok' && ['guard', 'lead'].includes(m.task.kind) && m.task.territory === id,
    )
    return {
      gang: 'player',
      count: guards.length,
      // Sicherheitsanlagen im Hauptquartier stärken dessen Gebiet
      power:
        guards.reduce((a, m) => a + memberPower(m) * (m.role === 'lieutenant' ? 1.4 : 1), 0) *
        (id === state.gang?.hqTerritory ? 1 + 0.3 * (state.gang?.hqUp?.security ?? 0) : 1),
      guards,
    }
  }
  const r = rivalOf(state, owner)
  const owned = state.territories.filter((t) => t.owner === owner).length || 1
  const count = Math.max(
    2,
    Math.min(8, Math.round((r.members / owned) * (id === RIVAL_BY_ID[owner].hq ? 2 : 1))),
  )
  return { gang: owner, count, power: count * 12 * RIVAL_BY_ID[owner].combat }
}

/** Anfahrt in Spielminuten (zu Fuß ~60 m/min, mit Fahrzeug und Fahrer ~350 m/min) */
export function travelMinutes(from, to, fast, speedup = 0) {
  const a = TERRITORY_BY_ID[from]
  const b = TERRITORY_BY_ID[to]
  const d = Math.hypot(a.cx - b.cx, a.cz - b.cz)
  return Math.max(10, Math.round((d / (fast ? 350 : 60)) * (1 - speedup)))
}

export function startOperation(state, target, memberIds, vehicleId = null) {
  const g = state.gang
  if (!g) return { ok: false, error: 'Keine Gang' }
  const T = TERRITORY_BY_ID[target]
  if (!T) return { ok: false, error: 'Unbekanntes Gebiet' }
  if (terrState(state, target).owner === 'player')
    return { ok: false, error: 'Das Gebiet gehört dir schon.' }
  const owner = terrState(state, target).owner
  if (owner && g.alliance === owner)
    return { ok: false, error: 'Das ist das Gebiet deiner Verbündeten.' }
  g.ops ??= []
  if (g.ops.some((o) => o.target === target))
    return { ok: false, error: 'Dort läuft schon ein Einsatz.' }
  const crew = crewOf(state)
  const members = memberIds.map((id) => crew.find((m) => m.id === id)).filter(Boolean)
  if (!members.length) return { ok: false, error: 'Niemand ausgewählt.' }
  for (const m of members) {
    if (!OP_ROLES.has(m.role)) return { ok: false, error: `${m.name} kämpft nicht.` }
    if (m.status !== 'ok' || m.task.kind === 'op')
      return { ok: false, error: `${m.name} ist nicht verfügbar.` }
  }
  const vehicle = vehicleId ? state.vehicles.find((v) => v.id === vehicleId) : null
  if (vehicleId && !vehicle) return { ok: false, error: 'Fahrzeug nicht gefunden.' }
  const fast = !!vehicle && members.some((m) => m.role === 'driver')
  for (const m of members) m.task = { kind: 'op', territory: target, prev: m.task }
  const op = {
    id: `op${absMinute(state)}-${target}`,
    target,
    members: members.map((m) => m.id),
    vehicle: vehicle?.id ?? null,
    arrive:
      absMinute(state) + travelMinutes(g.hqTerritory, target, fast, 0.2 * (g.hqUp?.office ?? 0)),
    live: false,
  }
  g.ops.push(op)
  if (owner && owner !== 'player') {
    const r = rivalOf(state, owner)
    r.relation = Math.min(r.relation, -60) // Angriff = Krieg
  }
  logEvent(
    state,
    `Einsatz gestartet: ${members.length} Leute nach ${T.name}${fast ? ' (mit Fahrzeug)' : ''}.`,
  )
  return { ok: true, op }
}

/**
 * Kampf aus Kampfkraft (Zufall mit Gewicht): Rückgabe { win, attLoss, defLoss } – Verlustanteile 0 … 1
 */
export function battle(att, def, rng) {
  if (def <= 0) return { win: true, attLoss: 0.05, defLoss: 1 }
  const p = att / (att + def)
  const k = Math.pow(p, 1.6) / (Math.pow(p, 1.6) + Math.pow(1 - p, 1.6)) // Übermacht zählt überproportional
  const win = rng() < k
  return {
    win,
    attLoss: win ? 0.1 + rng() * 0.2 : 0.35 + rng() * 0.3,
    defLoss: win ? 0.4 + rng() * 0.35 : 0.1 + rng() * 0.2,
  }
}

/** Verluste auf echte Mitglieder verteilen (Schaden je Kopf) */
function casualties(state, members, loss, rng) {
  const out = { dead: [], injured: [] }
  for (const m of members) {
    // meist Verletzungen; tödlich nur selten (oder wenn schon schwer angeschlagen)
    const dmg = loss * 100 * (0.5 + rng())
    const res = hurtMember(state, m, rng() < 0.12 ? dmg : Math.min(dmg, m.health - 5))
    if (res === 'dead') out.dead.push(m.name)
    else if (res === 'injured') out.injured.push(m.name)
  }
  return out
}

/** Ende eines Einsatzes: Einfluss, Erfahrung, Moral, Aufgaben zurücksetzen */
function finishOp(state, op, win, rng, defLoss) {
  const g = state.gang
  const T = TERRITORY_BY_ID[op.target]
  const def = defendersOf(state, op.target)
  g.ops = g.ops.filter((o) => o !== op)
  const members = op.members.map((id) => crewOf(state).find((m) => m.id === id)).filter(Boolean)
  for (const m of members) {
    gainXp(m, win ? 60 : 25)
    m.morale = Math.max(0, Math.min(100, m.morale + (win ? 12 : -15)))
    // Sieger bleiben als Wachen im eroberten Gebiet, sonst zurück zur alten Aufgabe
    const canGuard = ROLES[m.role].tasks.includes('guard')
    if (m.status !== 'ok' || !canGuard) m.task = { kind: 'idle', territory: null }
    else if (win) m.task = { kind: 'guard', territory: op.target }
    else
      m.task =
        m.task.prev?.kind && m.task.prev.kind !== 'op'
          ? m.task.prev
          : { kind: 'idle', territory: null }
  }
  if (def.gang && def.gang !== 'player') {
    const r = rivalOf(state, def.gang)
    r.members = Math.max(2, r.members - Math.round(def.count * defLoss))
  }
  let res
  if (win) {
    res = addInfluence(state, op.target, 'player', WIN_INFLUENCE)
    logEvent(
      state,
      `Einsatz in ${T.name} gewonnen${res.after === 'player' ? ' – das Gebiet gehört jetzt dir!' : ' – euer Einfluss wächst.'}`,
      'success',
    )
    state.player.rep = (state.player.rep ?? 0) + 3
  } else {
    if (def.gang && def.gang !== 'player') addInfluence(state, op.target, def.gang, 8)
    logEvent(state, `Einsatz in ${T.name} gescheitert.`, 'warn')
  }
  return {
    win,
    territory: T.name,
    owner: terrState(state, op.target).owner,
    gained: res?.after === 'player' && res.before !== 'player',
  }
}

/** Kampf weit weg vom Spieler: aus der Kampfkraft der beteiligten Mitglieder */
export function resolveRemote(state, op, rng) {
  const members = op.members.map((id) => crewOf(state).find((m) => m.id === id)).filter(Boolean)
  const att = members.reduce((a, m) => a + memberPower(m), 0)
  const def = defendersOf(state, op.target)
  const b = battle(att, def.power, rng)
  const cas = casualties(state, members, b.attLoss * 0.6, rng)
  return { ...finishOp(state, op, b.win, rng, b.defLoss), ...cas, remote: true }
}

/**
 * Kampf in der Welt ist vorbei: survivors = { attackers: n, defenders: n }, Gesundheit der Mitglieder wurde
 * bereits aus den NPCs übernommen.
 */
export function resolveLive(state, op, survivors, rng) {
  const win = survivors.attackers > 0 && survivors.defenders === 0
  const def = defendersOf(state, op.target)
  const defLoss = def.count ? 1 - survivors.defenders / def.count : 1
  return { ...finishOp(state, op, win, rng, defLoss), remote: false }
}

// ---------- Angriffe von KI-Gangs auf Gebiete des Spielers ----------
/** Bedrohung anlegen: Angriff in delay Spielminuten (Zeit für den Spieler, hinzufahren) */
export function scheduleAttack(state, gang, target, count, delay = 45) {
  const g = state.gang
  g.threats ??= []
  if (g.threats.some((t) => t.target === target)) return null
  const th = {
    id: `th${absMinute(state)}-${target}`,
    gang,
    target,
    count,
    at: absMinute(state) + delay,
    live: false,
  }
  g.threats.push(th)
  logEvent(
    state,
    `${RIVAL_BY_ID[gang].name} sammeln sich für einen Angriff auf ${TERRITORY_BY_ID[target].name}!`,
    'warn',
  )
  return th
}

/** Angriff ohne den Spieler: Verteidiger (Wachen) gegen Angreifer */
export function resolveThreatRemote(state, th, rng) {
  const g = state.gang
  g.threats = g.threats.filter((t) => t !== th)
  const def = defendersOf(state, th.target)
  const att = th.count * 12 * RIVAL_BY_ID[th.gang].combat
  // ohne Wachen hält nur der Ruf der Gang das Gebiet (schwach)
  // Heimvorteil der Verteidiger (+40 %), ohne Wachen hält nur der Ruf der Gang das Gebiet (schwach)
  const b = battle(att, def.power * 1.4 + 8, rng)
  const T = TERRITORY_BY_ID[th.target]
  const cas = casualties(state, def.guards ?? [], (b.win ? b.defLoss : b.attLoss * 0.5) * 0.6, rng)
  const r = rivalOf(state, th.gang)
  if (b.win) {
    addInfluence(state, th.target, th.gang, WIN_INFLUENCE)
    r.members = Math.max(2, r.members - Math.round(th.count * b.attLoss * 0.5))
    logEvent(state, `${RIVAL_BY_ID[th.gang].name} haben ${T.name} überrannt.`, 'warn')
  } else {
    addInfluence(state, th.target, 'player', 6)
    r.members = Math.max(2, r.members - Math.round(th.count * b.attLoss))
    logEvent(state, `Angriff der ${RIVAL_BY_ID[th.gang].name} auf ${T.name} abgewehrt.`, 'success')
  }
  return { win: !b.win, territory: T.name, gang: th.gang, ...cas, remote: true }
}

/** Angriff in der Welt vorbei: survivors = { attackers, defenders } (defenders = Wachen + Spieler) */
export function resolveThreatLive(state, th, survivors) {
  const g = state.gang
  g.threats = g.threats.filter((t) => t !== th)
  const T = TERRITORY_BY_ID[th.target]
  const r = rivalOf(state, th.gang)
  r.members = Math.max(2, r.members - (th.count - survivors.attackers))
  const held = survivors.attackers === 0
  if (held) {
    addInfluence(state, th.target, 'player', 10)
    state.player.rep = (state.player.rep ?? 0) + 2
    logEvent(
      state,
      `Angriff der ${RIVAL_BY_ID[th.gang].name} auf ${T.name} zurückgeschlagen.`,
      'success',
    )
  } else {
    addInfluence(state, th.target, th.gang, WIN_INFLUENCE)
    logEvent(state, `${RIVAL_BY_ID[th.gang].name} haben ${T.name} eingenommen.`, 'warn')
  }
  return { win: held, territory: T.name, gang: th.gang, remote: false }
}
