// Gang-Hauptquartier (reine Logik): Umzug in ein eigenes Gebäude und Ausbauten.
//
// Anfangs ist das Apartment das Hauptquartier. Ein gekauftes Büro, eine Lagerhalle oder Villa kann es werden –
// erst dann sind Ausbauten möglich (je bis Stufe 2):
//   capacity  Mannschaftsräume: +3 Plätze in der Gang je Stufe
//   armory    Waffenkammer: Ausrüstung für Mitglieder 25 % günstiger je Stufe
//   office    Organisationsbüro: +2 Bewerber je Stufe, Einsätze 20 % schneller vor Ort
//   security  Sicherheitsanlagen: Verteidigung des HQ-Gebiets +30 % je Stufe, weniger Razzien
//   garage    Tiefgarage: +2 Fahrzeugplätze je Stufe
import { KINDS, holding, propertyById } from './properties.js'
import { territoryAt } from './territories.js'
import { logEvent } from './gangs.js'

export const HQ_UPGRADES = {
  capacity: {
    name: 'Mannschaftsräume',
    icon: 'mdi-bunk-bed',
    desc: '+3 Plätze in der Gang',
    cost: [15000, 40000],
  },
  armory: {
    name: 'Waffenkammer',
    icon: 'mdi-pistol',
    desc: 'Ausrüstung 25 % günstiger',
    cost: [20000, 50000],
  },
  office: {
    name: 'Organisationsbüro',
    icon: 'mdi-desk',
    desc: '+2 Bewerber, Einsätze schneller',
    cost: [18000, 45000],
  },
  security: {
    name: 'Sicherheitsanlagen',
    icon: 'mdi-cctv',
    desc: 'HQ-Gebiet +30 % Verteidigung',
    cost: [25000, 60000],
  },
  garage: {
    name: 'Tiefgarage',
    icon: 'mdi-garage-variant',
    desc: '+2 Fahrzeugplätze',
    cost: [12000, 30000],
  },
}
export const HQ_MAX = 2

export const hqLevel = (state, key) => state.gang?.hqUp?.[key] ?? 0
export const hasHqBuilding = (state) => !!state.gang?.hqProperty

/** Hauptquartier in eine eigene Immobilie verlegen (Büro, Lagerhalle, Villa) */
export function moveHq(state, city, id) {
  const g = state.gang
  if (!g) return { ok: false, error: 'Keine Gang' }
  const p = propertyById(city, id)
  const h = holding(state, id)
  if (!p || !h) return { ok: false, error: 'Gehört dir nicht.' }
  if (h.mode !== 'own')
    return { ok: false, error: 'Ein Hauptquartier muss dir gehören, nicht gemietet sein.' }
  if (!KINDS[p.kind].hq)
    return { ok: false, error: 'Taugt nicht als Hauptquartier (Büro, Lagerhalle oder Villa).' }
  if (g.hqProperty === id) return { ok: false, error: 'Ist schon dein Hauptquartier.' }
  g.hqProperty = id
  g.hqTerritory = territoryAt(p.door.x, p.door.z)?.id ?? g.hqTerritory
  g.hqUp ??= {}
  logEvent(state, `Neues Hauptquartier: ${p.name}.`, 'success')
  return { ok: true }
}

export function upgradeHq(state, key) {
  const g = state.gang
  const U = HQ_UPGRADES[key]
  if (!g || !U) return { ok: false, error: 'Unbekannt' }
  if (!g.hqProperty)
    return { ok: false, error: 'Ausbauten gibt es erst in einem eigenen HQ-Gebäude.' }
  const lvl = hqLevel(state, key)
  if (lvl >= HQ_MAX) return { ok: false, error: 'Voll ausgebaut.' }
  const cost = U.cost[lvl]
  if (g.bank >= cost) g.bank -= cost
  else if (g.bank + state.player.cash >= cost) {
    state.player.cash -= cost - g.bank
    g.bank = 0
  } else return { ok: false, error: `Kostet $${cost.toLocaleString('de-DE')}.` }
  g.spent += cost
  g.hqUp = { ...(g.hqUp ?? {}), [key]: lvl + 1 }
  logEvent(state, `HQ ausgebaut: ${U.name} Stufe ${lvl + 1}.`, 'success')
  return { ok: true, cost }
}

/** Tür des Hauptquartiers in der Stadt (null = Apartment) */
export function hqDoor(state, city) {
  const id = state.gang?.hqProperty
  return id ? (propertyById(city, id)?.door ?? null) : null
}
