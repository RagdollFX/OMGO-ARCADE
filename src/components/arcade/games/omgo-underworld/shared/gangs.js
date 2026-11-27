// Gangs (reine Logik): eigene Gang (Gründung, Kasse, Lager, Protokoll) und vier KI-Gangs mit Diplomatie.
//
//   eigene Gang   state.gang = { name, color, logo, hq, founded, bank, stash, log, recipe, alliance }
//   KI-Gangs      state.rivals = [{ id, bank, members, relation (zum Spieler), rel: { andere }, cooldown }]
//   Beziehungen   Zahl −100 … 100 → Im Krieg (≤ −60), Rivalisierend (< −20), Neutral (< 20), Freundlich,
//                 Verbündet (nur mit Bündnis). Krieg = Angriffe, Bündnis = keine Angriffe, gemeinsame Gegner.
import { addInfluence, seedTerritories, ownedBy, TERRITORY_BY_ID } from './territories.js'

export const GANG_COLORS = [
  '#ff3fa4',
  '#38e1ff',
  '#8cf06a',
  '#ffd23f',
  '#ff7a2f',
  '#b36bff',
  '#f2f2f2',
  '#ff4d5a',
]
export const GANG_LOGOS = [
  'mdi-skull',
  'mdi-crown',
  'mdi-snake',
  'mdi-fire',
  'mdi-diamond-stone',
  'mdi-lightning-bolt',
  'mdi-spider',
  'mdi-cards-playing-spade',
]
export const FOUND_REP = 15
export const FOUND_COST = 2500

export const RIVALS = [
  {
    id: 'vipers',
    name: 'The Vipers',
    color: '#5bd14a',
    home: 'projects',
    hq: 't0-3',
    aggression: 0.8,
    combat: 1.25,
    bank: 6000,
    members: 14,
    desc: 'Aggressive Straßengang aus den Projects. Schlagen schnell und hart zu.',
    goal: 'Die Projects und alles drumherum beherrschen.',
  },
  {
    id: 'iron',
    name: 'Iron Syndicate',
    color: '#9aa7b8',
    home: 'industrial',
    hq: 't3-3',
    aggression: 0.45,
    combat: 1.05,
    bank: 22000,
    members: 18,
    desc: 'Industriell organisiert, viel Geld, kalte Rechner. Kaufen sich Einfluss.',
    goal: 'Fabriken und Logistik kontrollieren.',
  },
  {
    id: 'neon',
    name: 'Neon Kings',
    color: '#ff5ad1',
    home: 'entertainment',
    hq: 't3-2',
    aggression: 0.55,
    combat: 0.95,
    bank: 15000,
    members: 12,
    desc: 'Beherrschen Clubs, Bars und das Nachtleben der Neon Mile.',
    goal: 'Jede Nacht der Stadt gehört ihnen.',
  },
  {
    id: 'harbor',
    name: 'Black Harbor',
    color: '#3f7bd8',
    home: 'harbor',
    hq: 't4-4',
    aggression: 0.5,
    combat: 1.1,
    bank: 12000,
    members: 11,
    desc: 'Schmugglerorganisation am Hafen. Geduldig, gut vernetzt.',
    goal: 'Alles, was über die Docks kommt, läuft über sie.',
  },
]
export const RIVAL_BY_ID = Object.fromEntries(RIVALS.map((r) => [r.id, r]))

/** KI-Gangs und Gebiete beim ersten Bedarf anlegen (neue Spiele und alte Spielstände) */
export function ensureUnderworld(state) {
  if (!Array.isArray(state.rivals) || state.rivals.length !== RIVALS.length) {
    state.rivals = RIVALS.map((r) => ({
      id: r.id,
      bank: r.bank,
      members: r.members,
      relation: 0,
      rel: Object.fromEntries(
        RIVALS.filter((o) => o.id !== r.id).map((o) => [o.id, r.home === 'projects' ? -40 : -10]),
      ),
      cooldown: 0,
    }))
  }
  if (!state.territories?.length) seedTerritories(state, RIVALS)
  return state
}

export const rivalOf = (state, id) => state.rivals.find((r) => r.id === id)

export function relationLabel(rel, allied = false) {
  if (allied) return { id: 'allied', name: 'Verbündet', color: '#8cf06a' }
  if (rel <= -60) return { id: 'war', name: 'Im Krieg', color: '#ff4d5a' }
  if (rel < -20) return { id: 'rival', name: 'Rivalisierend', color: '#ff7a2f' }
  if (rel < 20) return { id: 'neutral', name: 'Neutral', color: '#9aa0ab' }
  return { id: 'friendly', name: 'Freundlich', color: '#38e1ff' }
}

/** Stance der Gang g gegenüber dem Spieler */
export function stance(state, g) {
  const r = rivalOf(state, g)
  return relationLabel(r?.relation ?? 0, state.gang?.alliance === g).id
}

export function logEvent(state, text, kind = 'info') {
  const g = state.gang
  if (!g) return
  g.log.unshift({ t: state.clock.day * 1440 + state.clock.minute, text, kind })
  if (g.log.length > 40) g.log.length = 40
}

/** Gang gründen (Ruf, Gebühr). Startet mit Einfluss im Gebiet des Hauptquartiers. */
export function foundGang(state, { name, color, logo }) {
  if (state.gang) return { ok: false, error: 'Du führst schon eine Gang.' }
  const p = state.player
  if ((p.rep ?? 0) < FOUND_REP)
    return { ok: false, error: `Ruf ${FOUND_REP} nötig – noch kennt dich keiner.` }
  if (p.cash < FOUND_COST) return { ok: false, error: `Gründung kostet $${FOUND_COST}.` }
  const clean = String(name ?? '')
    .replace(/[^\p{L}\p{N} '’.&-]/gu, '')
    .trim()
    .slice(0, 22)
  if (clean.length < 3) return { ok: false, error: 'Der Name braucht mindestens 3 Zeichen.' }
  ensureUnderworld(state)
  p.cash -= FOUND_COST
  state.stats.cashSpent = (state.stats.cashSpent ?? 0) + FOUND_COST
  state.gang = {
    name: clean,
    color: GANG_COLORS.includes(color) ? color : GANG_COLORS[0],
    logo: GANG_LOGOS.includes(logo) ? logo : GANG_LOGOS[0],
    hq: 'home',
    hqTerritory: 't0-2',
    founded: state.clock.day,
    bank: 0,
    stash: [],
    log: [],
    recipe: 'neon',
    alliance: null,
    earned: 0,
    spent: 0,
  }
  state.crew ??= []
  addInfluence(state, 't0-2', 'player', 35)
  logEvent(state, `${clean} gegründet. Das Hauptquartier ist dein Apartment.`, 'success')
  // die Nachbarn bemerken es
  const v = rivalOf(state, 'vipers')
  if (v) v.relation -= 15
  return { ok: true }
}

/** Stärke einer Gang (für Simulation und Diplomatie) */
export function gangStrength(state, id) {
  if (id === 'player')
    return (state.crew ?? [])
      .filter((m) => m.status === 'ok')
      .reduce(
        (a, m) =>
          a +
          6 +
          m.combat * 0.18 * (m.gear === 'smg' || m.gear === 'shotgun' ? 1.3 : m.gear ? 1.1 : 0.8),
        0,
      )
  const r = rivalOf(state, id)
  return r ? r.members * 12 * RIVAL_BY_ID[id].combat : 0
}

// ---------- Diplomatie ----------
export const tributeCost = (state, id) => 400 + (rivalOf(state, id)?.members ?? 10) * 60
export const truceCost = (state, id) => 1200 + (rivalOf(state, id)?.members ?? 10) * 110

function pay(state, cost) {
  const g = state.gang
  if (g.bank >= cost) g.bank -= cost
  else if (state.player.cash >= cost) state.player.cash -= cost
  else return false
  g.spent += cost
  return true
}

/**
 * Diplomatische Aktion: tribute | alliance | war | truce | breakAlliance. rng für Annahme/Ablehnung.
 * Rückgabe { ok, error?, text? }
 */
export function diplomacy(state, id, action, rng = Math.random) {
  const g = state.gang
  const r = rivalOf(state, id)
  if (!g || !r) return { ok: false, error: 'Keine Gang' }
  const R = RIVAL_BY_ID[id]
  if (action === 'tribute') {
    if (r.relation <= -60)
      return { ok: false, error: 'Im Krieg nimmt niemand dein Geld – biete Waffenstillstand an.' }
    const cost = tributeCost(state, id)
    if (!pay(state, cost)) return { ok: false, error: `Tribut kostet $${cost}.` }
    r.relation = Math.min(g.alliance === id ? 100 : 59, r.relation + 25)
    r.bank += cost
    logEvent(state, `Tribut an ${R.name} gezahlt ($${cost}).`)
    return { ok: true, text: `${R.name} nehmen das Geld. Die Stimmung bessert sich.` }
  }
  if (action === 'alliance') {
    if (g.alliance) return { ok: false, error: 'Du hast schon ein Bündnis.' }
    if (r.relation < 40)
      return { ok: false, error: 'Dafür müsst ihr euch erst besser verstehen (freundlich).' }
    const mine = gangStrength(state, 'player')
    if (mine < gangStrength(state, id) * 0.4 || rng() < 0.25) {
      r.relation -= 5
      logEvent(state, `${R.name} lehnen ein Bündnis ab.`, 'warn')
      return { ok: true, text: `${R.name} lachen nur. Ihr seid ihnen (noch) zu klein.` }
    }
    g.alliance = id
    r.relation = 90
    logEvent(state, `Bündnis mit ${R.name} geschlossen.`, 'success')
    return { ok: true, text: `Bündnis mit ${R.name}. Sie greifen dich nicht mehr an.` }
  }
  if (action === 'breakAlliance') {
    if (g.alliance !== id) return { ok: false, error: 'Kein Bündnis' }
    g.alliance = null
    r.relation = 10
    logEvent(state, `Bündnis mit ${R.name} aufgelöst.`, 'warn')
    return { ok: true, text: 'Bündnis aufgelöst.' }
  }
  if (action === 'war') {
    if (g.alliance === id) g.alliance = null
    r.relation = -100
    logEvent(state, `Krieg gegen ${R.name} erklärt!`, 'warn')
    return { ok: true, text: `Krieg gegen ${R.name}. Ihre Leute schießen jetzt auf Sicht.` }
  }
  if (action === 'truce') {
    if (r.relation > -60) return { ok: false, error: 'Ihr seid nicht im Krieg.' }
    const cost = truceCost(state, id)
    if (!pay(state, cost)) return { ok: false, error: `Ein Waffenstillstand kostet $${cost}.` }
    if (
      rng() <
      0.2 +
        Math.min(0.6, (gangStrength(state, 'player') / Math.max(1, gangStrength(state, id))) * 0.5)
    ) {
      r.relation = -30
      r.bank += cost
      logEvent(state, `Waffenstillstand mit ${R.name}.`, 'success')
      return { ok: true, text: `${R.name} nehmen den Waffenstillstand an.` }
    }
    r.relation -= 5
    logEvent(state, `${R.name} lehnen den Waffenstillstand ab – das Geld behalten sie.`, 'warn')
    return { ok: true, text: `${R.name} behalten das Geld und schießen weiter.` }
  }
  return { ok: false, error: 'Unbekannte Aktion' }
}

/** Übersicht einer KI-Gang für die Oberfläche */
export function rivalInfo(state, id) {
  const r = rivalOf(state, id)
  const R = RIVAL_BY_ID[id]
  return {
    ...R,
    bank: Math.round(r.bank),
    members: r.members,
    relation: Math.round(r.relation),
    stance: relationLabel(r.relation, state.gang?.alliance === id),
    territories: ownedBy(state, id).length,
    strength: Math.round(gangStrength(state, id)),
    hqName: TERRITORY_BY_ID[R.hq].name,
  }
}
