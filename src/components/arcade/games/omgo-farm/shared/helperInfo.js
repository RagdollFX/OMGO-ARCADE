// Daten der Hofhelfer (ohne Abhängigkeiten, damit items.js sie ohne Import-Zyklus lesen kann).
// Logik und Beschreibung des Ablaufs: helpers.js.
//
//   minLevel  ab diesem Farm-Level in der Werkstatt · cost: { coins, wood, stone }
//   area      Sprinkler: 'square' (radius 1/2/3 → 3×3, 5×5, 7×7) · capacity: Füllmenge
export const HELPER_INFO = {
  sprinkler: {
    minLevel: 3,
    cost: { coins: 120, wood: 5, stone: 10 },
    area: 'square',
    radius: 1,
    desc: 'Gießt jeden Morgen alle 8 Beete im 3×3-Feld um sich herum.',
  },
  trough: {
    minLevel: 4,
    cost: { coins: 400, wood: 30, stone: 0 },
    capacity: 60,
    desc: 'Mit [E] Heu oder Weizen einfüllen – füttert über Nacht alle Tiere, die du nicht gefüttert hast.',
  },
  'sprinkler-2': {
    minLevel: 6,
    cost: { coins: 450, wood: 5, stone: 25 },
    area: 'square',
    radius: 2,
    desc: 'Gießt jeden Morgen alle 24 Beete im 5×5-Feld um sich herum.',
  },
  collector: {
    minLevel: 7,
    cost: { coins: 1500, wood: 40, stone: 20 },
    capacity: 200,
    desc: 'Sammelt jeden Morgen die Eier, Milch und Wolle aller Tiere ein. Mit [E] leeren.',
  },
  'sprinkler-3': {
    minLevel: 9,
    cost: { coins: 1400, wood: 0, stone: 50 },
    area: 'square',
    radius: 3,
    desc: 'Gießt jeden Morgen alle 48 Beete im 7×7-Feld um sich herum.',
  },
  harvester: {
    minLevel: 10,
    cost: { coins: 3000, wood: 50, stone: 40 },
    capacity: 200,
    radius: 2,
    desc: 'Erntet jeden Morgen alle reifen Pflanzen im 5×5-Feld um sich herum in seinen Korb. Mit [E] leeren.',
  },
  // Steinbruch (2×2): liefert alle `every` Nächte `yield` Stein in seinen Vorrat (höchstens `capacity`).
  // Stufe 2 und 3 entstehen durch Ausbau am aufgestellten Steinbruch (upgradeOf) – nicht im Shop.
  // Kauf und Stufe 2 kosten bewusst keinen Stein, sonst fehlt er genau dann, wenn man ihn braucht.
  quarry: {
    minLevel: 2,
    cost: { coins: 300, wood: 20, stone: 0 },
    quarry: { tier: 1, every: 3, yield: 10 },
    capacity: 20,
    desc: 'Liefert alle 3 Tage 10 Stein. Mit [E] abholen und ausbauen.',
  },
  'quarry-2': {
    minLevel: 5,
    upgradeOf: 'quarry',
    cost: { coins: 900, wood: 40, stone: 0 },
    quarry: { tier: 2, every: 2, yield: 12 },
    capacity: 24,
    desc: 'Liefert alle 2 Tage 12 Stein. Mit [E] abholen und ausbauen.',
  },
  'quarry-3': {
    minLevel: 9,
    upgradeOf: 'quarry-2',
    cost: { coins: 2200, wood: 60, stone: 20 },
    quarry: { tier: 3, every: 1, yield: 12 },
    capacity: 36,
    desc: 'Liefert jeden Tag 12 Stein. Mit [E] abholen.',
  },
}
export const HELPERS = HELPER_INFO

// ---------- Steinbrüche ----------
/** Wie viele Steinbrüche ab welchem Farm-Level erlaubt sind: [Level, Anzahl] */
export const QUARRY_LIMITS = [
  [2, 1],
  [5, 2],
  [8, 3],
  [12, 4],
]
export const QUARRY_TYPES = Object.keys(HELPER_INFO).filter((t) => HELPER_INFO[t].quarry)
export const isQuarry = (type) => !!HELPER_INFO[type]?.quarry
/** Nächste Ausbaustufe eines Steinbruchs (Typ) oder null */
export const quarryNext = (type) =>
  QUARRY_TYPES.find((t) => HELPER_INFO[t].upgradeOf === type) ?? null
export function quarryLimit(level) {
  let n = 0
  for (const [l, k] of QUARRY_LIMITS) if (level >= l) n = k
  return n
}
/** Steinbrüche des Hofs: aufgestellt und im Inventar */
export function quarriesOwned(state) {
  const placed = state.objects.filter((o) => isQuarry(o.type)).length
  const carried = state.inventory.slots.reduce((n, s) => n + (s && isQuarry(s.id) ? s.n : 0), 0)
  return placed + carried
}
/** Gesamtwert in Talern (Kauf + alle Ausbauten bis zu diesem Typ) – Grundlage für den Verkaufspreis */
export function helperValue(type) {
  let coins = 0
  for (let t = type; t; t = HELPER_INFO[t]?.upgradeOf) coins += HELPER_INFO[t]?.cost.coins ?? 0
  return coins
}
