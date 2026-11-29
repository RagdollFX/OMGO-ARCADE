// Pflanzen von OMGO FARM. Neue Pflanze: Eintrag hier + Saatgut/Ernte in items.js + Voxel-Modelle in
// assets/crops.js (fünf Wachstumsstadien). Wachstum zählt in Tagen, an denen das Beet bewässert war.
//
//   days     Tage bis zur Ernte
//   regrow   mehrfach erntbar: nach der Ernte erneut reif nach so vielen Tagen (0 = einmalig)
//   yield    [min, max] geerntete Stück
//   seed     Saatgut-Preis (Shop) | sell: Verkaufspreis je Stück
//   minLevel ab diesem Farm-Level im Shop erhältlich (levels.js)
//   xp       Erfahrung je Ernte-Aktion

export const CROPS = {
  carrot: {
    id: 'carrot',
    name: 'Karotte',
    days: 3,
    regrow: 0,
    yield: [1, 2],
    seed: 12,
    sell: 32,
    minLevel: 1,
    xp: 2,
    note: 'Schnelles Wachstum',
  },
  potato: {
    id: 'potato',
    name: 'Kartoffel',
    days: 5,
    regrow: 0,
    yield: [1, 3],
    seed: 18,
    sell: 38,
    minLevel: 1,
    xp: 3,
    note: 'Einfacher Standardanbau',
  },
  wheat: {
    id: 'wheat',
    name: 'Weizen',
    days: 4,
    regrow: 0,
    yield: [1, 1],
    seed: 6,
    sell: 18,
    minLevel: 1,
    xp: 1,
    note: 'Günstig – ideal für große Felder und als Tierfutter',
  },
  strawberry: {
    id: 'strawberry',
    name: 'Erdbeere',
    days: 6,
    regrow: 3,
    yield: [1, 3],
    seed: 45,
    sell: 26,
    minLevel: 2,
    xp: 2,
    note: 'Mehrfach erntbar',
  },
  tomato: {
    id: 'tomato',
    name: 'Tomate',
    days: 7,
    regrow: 3,
    yield: [1, 2],
    seed: 40,
    sell: 34,
    minLevel: 3,
    xp: 3,
    note: 'Mehrfach erntbar',
  },
  sunflower: {
    id: 'sunflower',
    name: 'Sonnenblume',
    days: 6,
    regrow: 0,
    yield: [1, 1],
    seed: 25,
    sell: 72,
    minLevel: 4,
    xp: 4,
    note: 'Dekorativ und verkaufbar – bleibt stehen, bis du sie erntest',
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Kürbis',
    days: 9,
    regrow: 0,
    yield: [1, 1],
    seed: 70,
    sell: 290,
    minLevel: 5,
    xp: 8,
    note: 'Langsames Wachstum, hoher Wert',
  },
}

export const CROP_LIST = Object.values(CROPS)
export const STAGES = 5 // 0 Keimling · 1 jung · 2 mittel · 3 fast reif · 4 erntereif

/**
 * Wachstumsstadium (0…4) aus den gewachsenen Tagen. Der Tag vor der Reife zeigt immer "fast reif" (3),
 * damit auch schnelle Pflanzen alle Stadien durchlaufen, die ihre Tagesanzahl erlaubt.
 */
export function stageOf(cropId, growth) {
  const c = CROPS[cropId]
  if (!c || growth <= 0) return 0
  if (growth >= c.days) return 4
  if (growth >= c.days - 1) return 3
  return Math.min(2, 1 + Math.floor(((growth - 1) / Math.max(1, c.days - 2)) * 2))
}

export const isRipe = (cropId, growth) => !!CROPS[cropId] && growth >= CROPS[cropId].days
