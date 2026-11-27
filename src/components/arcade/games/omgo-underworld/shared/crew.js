// Mitarbeiter der eigenen Gang (reine Logik): Rollen, Bewerber, Einstellen, Entlassen, Ausrüsten, Befördern,
// Aufgaben, Gehalt, Moral, Loyalität, Erfahrung.
//
//   Member { id, name, role, level, xp, loyalty, combat, efficiency, salary, morale, health, gear, vest,
//            task: { kind, territory }, status: ok | injured | jailed, until, hired, sold, earned }
//   Aufgaben je Rolle (task.kind):
//     deal      Dealer verkauft Ware aus dem Gang-Lager in einem Gebiet
//     produce   Producer betreibt die Mischstation im Hauptquartier automatisch
//     supply    Fahrer kauft Grundstoffe am Pier 8 und beliefert die Dealer (mehr Absatz)
//     guard     bewacht ein Gebiet (Verteidigung, schützt Dealer, mehr Einfluss)
//     lead      Lieutenant führt ein Gebiet (starke Verteidigung, Einfluss, +4 Plätze in der Gang)
//     escort    begleitet den Spieler als bewaffneter NPC
//     contract  Hitman erledigt Kampfaufträge (fiktiv, abstrakt) gegen Bezahlung
//     op        ist auf einem Gebietseinsatz (shared/operations.js)
import { createRng } from '../../omgo-farm/shared/rng.js'
import { logEvent } from './gangs.js'

export const ROLES = {
  dealer: {
    name: 'Dealer',
    icon: 'mdi-account-cash',
    salary: [60, 110],
    combat: [10, 35],
    efficiency: [35, 80],
    tasks: ['idle', 'deal', 'escort'],
    desc: 'Verkauft Ware aus dem Lager in einem Gebiet – Einnahmen, aber auch Risiko.',
  },
  enforcer: {
    name: 'Enforcer',
    icon: 'mdi-arm-flex',
    salary: [90, 150],
    combat: [45, 75],
    efficiency: [25, 55],
    tasks: ['idle', 'guard', 'escort', 'op'],
    desc: 'Schützt Gebiete und Dealer, begleitet dich, kämpft bei Einsätzen.',
  },
  hitman: {
    name: 'Hitman',
    icon: 'mdi-target-account',
    salary: [240, 380],
    combat: [75, 95],
    efficiency: [50, 80],
    tasks: ['idle', 'contract', 'op', 'escort', 'guard'],
    desc: 'Teuer und selten. Bessere Ausrüstung, entscheidet schwere Gebietskämpfe.',
  },
  driver: {
    name: 'Fahrer',
    icon: 'mdi-steering',
    salary: [70, 120],
    combat: [20, 45],
    efficiency: [40, 85],
    tasks: ['idle', 'supply', 'op'],
    desc: 'Beschafft Grundstoffe, beliefert Dealer, fährt Einsätze (schnellere Anfahrt).',
  },
  producer: {
    name: 'Producer',
    icon: 'mdi-flask',
    salary: [80, 140],
    combat: [5, 25],
    efficiency: [45, 90],
    tasks: ['idle', 'produce'],
    desc: 'Betreibt die Mischstation automatisch und verpackt die Ware ins Lager.',
  },
  lieutenant: {
    name: 'Lieutenant',
    icon: 'mdi-account-star',
    salary: [0, 0],
    combat: [0, 0],
    efficiency: [0, 0],
    tasks: ['idle', 'lead', 'guard', 'op', 'escort'],
    desc: 'Führt ein Gebiet und ein Team. Jeder Lieutenant schafft Platz für vier weitere Leute.',
  },
}
export const TASK_NAMES = {
  idle: 'Bereit',
  deal: 'Verkauft',
  produce: 'Produziert',
  supply: 'Beschafft',
  guard: 'Bewacht',
  lead: 'Führt',
  escort: 'Begleitet dich',
  contract: 'Auftragsarbeit',
  op: 'Im Einsatz',
  heist: 'Banküberfall',
}
/** Aufgaben, die ein Gebiet brauchen */
export const TERRITORY_TASKS = new Set(['deal', 'guard', 'lead'])
export const GEAR = {
  pistol: { name: 'Pistole', price: 650, power: 1.1 },
  shotgun: { name: 'Schrotflinte', price: 1800, power: 1.3 },
  smg: { name: 'Maschinenpistole', price: 2400, power: 1.35 },
  vest: { name: 'Schutzweste', price: 350 },
}
export const MAX_ESCORT = 3

const FIRST = [
  'Nico',
  'Rafi',
  'Jonas',
  'Mara',
  'Dex',
  'Leni',
  'Toni',
  'Sami',
  'Kira',
  'Milo',
  'Yara',
  'Bo',
  'Enzo',
  'Luca',
  'Zoe',
  'Ivo',
  'Nia',
  'Kofi',
  'Elif',
  'Viktor',
  'Juno',
  'Ray',
  'Ada',
  'Omar',
]
const LAST = [
  '„Shadow“',
  '„Flint“',
  'Kovac',
  'Duarte',
  'Brandt',
  '„Needle“',
  'Okafor',
  '„Ghost“',
  'Novak',
  'Reyes',
  'Hale',
  '„Tiny“',
  'Stone',
  'Marić',
  '„Lucky“',
  'Varga',
  'Wolf',
  '„Smoke“',
]

const between = (rng, [a, b]) => Math.round(a + rng() * (b - a))

export function makeMember(rng, role, id, day) {
  const R = ROLES[role]
  const m = {
    id,
    name: `${FIRST[Math.floor(rng() * FIRST.length)]} ${LAST[Math.floor(rng() * LAST.length)]}`,
    role,
    level: 1,
    xp: 0,
    loyalty: between(rng, [35, 70]),
    combat: between(rng, R.combat),
    efficiency: between(rng, R.efficiency),
    salary: between(rng, R.salary),
    morale: between(rng, [60, 85]),
    health: 100,
    gear: role === 'hitman' ? 'smg' : role === 'enforcer' ? 'pistol' : null,
    vest: role === 'hitman',
    task: { kind: 'idle', territory: null },
    status: 'ok',
    until: 0,
    hired: day,
    sold: 0,
    earned: 0,
  }
  return m
}

export const crewOf = (state) => (state.crew ??= [])
export const lieutenants = (state) => crewOf(state).filter((m) => m.role === 'lieutenant').length
/** Plätze: 4 + 4 je Lieutenant + 3 je Ausbaustufe der Mannschaftsräume im Hauptquartier (shared/hq.js) */
export const crewCapacity = (state) =>
  4 + 4 * lieutenants(state) + 3 * (state.gang?.hqUp?.capacity ?? 0)
export const signingFee = (m) => m.salary * 2

/** Bewerber des Tages (mehr und bessere mit mehr Gebieten und Ruf) */
export function candidates(state, ownedCount = 0) {
  const g = state.gang
  if (!g) return []
  if (g.candidatesDay === state.clock.day && Array.isArray(g.candidates)) return g.candidates
  const rng = createRng((state.clock.day * 2654435761) ^ (g.founded * 97) ^ 0xc4e)
  const rep = state.player.rep ?? 0
  const n = Math.min(10, 4 + Math.floor(ownedCount / 2) + 2 * (g.hqUp?.office ?? 0))
  const pool = ['dealer', 'dealer', 'enforcer', 'enforcer', 'driver', 'producer', 'producer']
  if (rep >= 25 || ownedCount >= 2) pool.push('hitman')
  g.candidates = []
  for (let k = 0; k < n; k++) {
    const m = makeMember(
      rng,
      pool[Math.floor(rng() * pool.length)],
      `c${state.clock.day}-${k}`,
      state.clock.day,
    )
    // bessere Leute, wenn die Gang groß ist
    const bonus = Math.min(15, ownedCount * 2)
    m.combat = Math.min(100, m.combat + bonus)
    m.efficiency = Math.min(100, m.efficiency + bonus)
    g.candidates.push(m)
  }
  g.candidatesDay = state.clock.day
  return g.candidates
}

function payFrom(state, cost) {
  const g = state.gang
  if (g.bank >= cost) {
    g.bank -= cost
  } else if (g.bank + state.player.cash >= cost) {
    state.player.cash -= cost - g.bank
    g.bank = 0
  } else return false
  g.spent += cost
  return true
}

export function hire(state, candidateId) {
  const g = state.gang
  if (!g) return { ok: false, error: 'Erst eine Gang gründen.' }
  const crew = crewOf(state)
  if (crew.length >= crewCapacity(state))
    return { ok: false, error: 'Kein Platz – befördere einen Lieutenant für mehr Leute.' }
  const c = (g.candidates ?? []).find((x) => x.id === candidateId)
  if (!c) return { ok: false, error: 'Der Bewerber ist weg.' }
  const fee = signingFee(c)
  if (!payFrom(state, fee)) return { ok: false, error: `Handgeld $${fee} – nicht genug Geld.` }
  g.candidates = g.candidates.filter((x) => x !== c)
  g.nextId = (g.nextId ?? 0) + 1
  const m = { ...c, id: `m${g.nextId}`, hired: state.clock.day }
  crew.push(m)
  logEvent(state, `${m.name} (${ROLES[m.role].name}) ist dabei.`, 'success')
  return { ok: true, member: m }
}

export function fire(state, id) {
  const crew = crewOf(state)
  const m = crew.find((x) => x.id === id)
  if (!m) return { ok: false, error: 'Unbekannt' }
  if (['op', 'heist'].includes(m.task.kind)) return { ok: false, error: 'Ist gerade im Einsatz.' }
  state.crew = crew.filter((x) => x !== m)
  for (const o of state.crew) o.morale = Math.max(0, o.morale - 4)
  logEvent(state, `${m.name} wurde entlassen.`)
  return { ok: true }
}

export function equip(state, id, gear) {
  const m = crewOf(state).find((x) => x.id === id)
  const G = GEAR[gear]
  if (!m || !G) return { ok: false, error: 'Unbekannt' }
  if (gear === 'vest' ? m.vest : m.gear === gear) return { ok: false, error: 'Hat er schon.' }
  // Waffenkammer im Hauptquartier: 25 % Rabatt je Stufe
  const price = Math.round(G.price * (1 - 0.25 * (state.gang?.hqUp?.armory ?? 0)))
  if (!payFrom(state, price)) return { ok: false, error: `${G.name} kostet $${price}.` }
  if (gear === 'vest') m.vest = true
  else m.gear = gear
  m.morale = Math.min(100, m.morale + 5)
  return { ok: true }
}

export function promote(state, id) {
  const m = crewOf(state).find((x) => x.id === id)
  if (!m) return { ok: false, error: 'Unbekannt' }
  if (m.role === 'lieutenant') return { ok: false, error: 'Ist schon Lieutenant.' }
  if (!['enforcer', 'hitman', 'dealer'].includes(m.role))
    return { ok: false, error: 'Nur Dealer, Enforcer und Hitmen führen Teams.' }
  if (m.level < 3) return { ok: false, error: 'Braucht Erfahrung (Stufe 3).' }
  m.role = 'lieutenant'
  m.salary = Math.round(m.salary * 1.5)
  m.morale = Math.min(100, m.morale + 20)
  m.loyalty = Math.min(100, m.loyalty + 10)
  if (!ROLES.lieutenant.tasks.includes(m.task.kind)) m.task = { kind: 'idle', territory: null }
  logEvent(state, `${m.name} ist jetzt Lieutenant.`, 'success')
  return { ok: true }
}

export function assign(state, id, kind, territory = null, property = null) {
  const m = crewOf(state).find((x) => x.id === id)
  if (!m) return { ok: false, error: 'Unbekannt' }
  if (!ROLES[m.role].tasks.includes(kind)) return { ok: false, error: 'Passt nicht zur Rolle.' }
  if (['op', 'heist'].includes(m.task.kind)) return { ok: false, error: 'Ist gerade im Einsatz.' }
  if (m.status !== 'ok' && kind !== 'idle')
    return { ok: false, error: m.status === 'jailed' ? 'Sitzt in U-Haft.' : 'Ist verletzt.' }
  if (TERRITORY_TASKS.has(kind) && !territory) return { ok: false, error: 'Gebiet wählen.' }
  if (
    kind === 'escort' &&
    crewOf(state).filter((x) => x.task.kind === 'escort').length >= MAX_ESCORT
  )
    return { ok: false, error: `Höchstens ${MAX_ESCORT} Begleiter.` }
  m.task = { kind, territory: TERRITORY_TASKS.has(kind) ? territory : null }
  // Producer: Mischstation im Apartment (property = null) oder eine eigene Produktionsstätte
  if (kind === 'produce' && property) m.task.property = property
  return { ok: true }
}

/** Kampfkraft eines Mitglieds (Kampf, Ausrüstung, Gesundheit) */
export function memberPower(m) {
  const gear = m.gear ? GEAR[m.gear].power : 0.75
  return (6 + m.combat * 0.2) * gear * (m.vest ? 1.15 : 1) * (0.4 + (m.health / 100) * 0.6)
}

/** Erfahrung: alle 100 × Stufe Punkte eine Stufe (Kampf/Effizienz steigen) */
export function gainXp(m, n) {
  m.xp += n
  let up = false
  while (m.xp >= m.level * 100) {
    m.xp -= m.level * 100
    m.level++
    m.combat = Math.min(100, m.combat + 3)
    m.efficiency = Math.min(100, m.efficiency + 3)
    up = true
  }
  return up
}

/** Schaden an einem Mitglied (Kampf). Rückgabe: 'dead' | 'injured' | 'ok' */
export function hurtMember(state, m, dmg) {
  m.health = Math.max(0, m.health - dmg * (m.vest ? 0.75 : 1))
  if (m.health <= 0) {
    state.crew = crewOf(state).filter((x) => x !== m)
    for (const o of state.crew) o.morale = Math.max(0, o.morale - 8)
    logEvent(state, `${m.name} ist tot.`, 'warn')
    return 'dead'
  }
  if (m.health < 40) {
    // die Aufgabe bleibt: nach der Genesung (status ok) arbeitet er dort weiter
    m.status = 'injured'
    return 'injured'
  }
  return 'ok'
}

/**
 * Lohntag (Tageswechsel): Gehälter aus der Gangkasse, sonst vom Bargeld. Unbezahlte verlieren Moral und
 * Loyalität; Moral bestimmt die Entwicklung der Loyalität, wer kaum noch loyal ist, geht.
 * Rückgabe { paid, unpaid, left: [Namen] }
 */
export function payday(state) {
  const crew = crewOf(state)
  let paid = 0
  let unpaid = 0
  for (const m of crew) {
    if (payFrom(state, m.salary)) {
      paid += m.salary
      m.morale = Math.min(100, m.morale + 3)
    } else {
      unpaid++
      m.morale = Math.max(0, m.morale - 25)
      m.loyalty = Math.max(0, m.loyalty - 12)
    }
    if (m.morale > 60) m.loyalty = Math.min(100, m.loyalty + 2)
    else if (m.morale < 30) m.loyalty = Math.max(0, m.loyalty - 4)
  }
  const left = crew.filter((m) => m.loyalty < 10 && m.task.kind !== 'op')
  if (left.length) {
    state.crew = crew.filter((m) => !left.includes(m))
    for (const m of left) logEvent(state, `${m.name} hat die Gang verlassen.`, 'warn')
  }
  if (unpaid) logEvent(state, `${unpaid} Leute nicht bezahlt – die Stimmung kippt.`, 'warn')
  return { paid, unpaid, left: left.map((m) => m.name) }
}

/** Tägliche Gehaltssumme */
export const payroll = (state) => crewOf(state).reduce((a, m) => a + m.salary, 0)
