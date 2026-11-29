// Objekttypen der Welt: Natur, Gebäude und Dekorationen. Instanzen liegen in state.objects als
// { uid, type, i, j, v (Variante), rot (0…3), hp }. (i, j) ist das Feld oben links der Grundfläche.
//
//   kind      tree | stump | bush | rock | log | weed | flower | forage | building | decor | path | machine | helper
//   size      Grundfläche [Breite x, Tiefe z] in Feldern
//   block     Kollision: 'circle' (r) | 'box' (inset) | null (begehbar)
//   tool      Werkzeug zum Abbauen, hp = Treffer (Stufe 1), drops = [[itemId, min, max]]
//   becomes   Objekt, das nach dem Abbauen zurückbleibt (Baum → Stumpf)
//   variants  Anzahl Modellvarianten (assets/…)

export const OBJECTS = {
  // ---------- Natur ----------
  'tree-oak': {
    kind: 'tree',
    name: 'Eiche',
    size: [1, 1],
    block: 'circle',
    r: 0.3,
    tool: 'axe',
    hp: 6,
    drops: [['wood', 4, 6]],
    becomes: 'stump',
    variants: 3,
  },
  'tree-apple': {
    kind: 'tree',
    name: 'Apfelbaum',
    size: [1, 1],
    block: 'circle',
    r: 0.3,
    tool: 'axe',
    hp: 6,
    drops: [
      ['wood', 3, 5],
      ['apple', 1, 3],
    ],
    becomes: 'stump',
    variants: 2,
  },
  'tree-birch': {
    kind: 'tree',
    name: 'Birke',
    size: [1, 1],
    block: 'circle',
    r: 0.26,
    tool: 'axe',
    hp: 5,
    drops: [['wood', 3, 5]],
    becomes: 'stump',
    variants: 2,
  },
  'tree-cherry': {
    kind: 'tree',
    name: 'Kirschblüte',
    size: [1, 1],
    block: 'circle',
    r: 0.28,
    tool: 'axe',
    hp: 6,
    drops: [['wood', 4, 6]],
    becomes: 'stump',
    variants: 2,
  },
  'tree-pine': {
    kind: 'tree',
    name: 'Tanne',
    size: [1, 1],
    block: 'circle',
    r: 0.28,
    tool: 'axe',
    hp: 5,
    drops: [['wood', 3, 5]],
    becomes: 'stump',
    variants: 3,
  },
  stump: {
    kind: 'stump',
    name: 'Baumstumpf',
    size: [1, 1],
    block: 'circle',
    r: 0.3,
    tool: 'axe',
    hp: 3,
    drops: [['wood', 1, 3]],
    variants: 2,
  },
  log: {
    kind: 'log',
    name: 'Baumstamm',
    size: [1, 1],
    block: 'circle',
    r: 0.36,
    tool: 'axe',
    hp: 4,
    drops: [['wood', 3, 4]],
    variants: 1,
  },
  bush: {
    kind: 'bush',
    name: 'Busch',
    size: [1, 1],
    block: 'circle',
    r: 0.32,
    tool: 'axe',
    hp: 2,
    drops: [['wood', 1, 1]],
    variants: 3,
  },
  'rock-small': {
    kind: 'rock',
    name: 'Stein',
    size: [1, 1],
    block: 'circle',
    r: 0.24,
    tool: 'pickaxe',
    hp: 2,
    drops: [['stone', 1, 2]],
    variants: 3,
  },
  'rock-big': {
    kind: 'rock',
    name: 'Felsen',
    size: [1, 1],
    block: 'circle',
    r: 0.4,
    tool: 'pickaxe',
    hp: 5,
    drops: [['stone', 4, 6]],
    variants: 2,
  },
  weed: {
    kind: 'weed',
    name: 'Unkraut',
    size: [1, 1],
    block: null,
    tool: 'any',
    hp: 1,
    drops: [['fiber', 0, 1]],
    variants: 3,
  },
  flowers: {
    kind: 'flower',
    name: 'Wildblumen',
    size: [1, 1],
    block: null,
    tool: 'hoe',
    hp: 1,
    drops: [],
    variants: 5,
  },
  mushroom: {
    kind: 'forage',
    name: 'Pilze',
    size: [1, 1],
    block: null,
    tool: 'hand',
    hp: 1,
    drops: [['mushroom', 1, 2]],
    variants: 2,
  },

  // ---------- Gebäude ----------
  house: {
    kind: 'building',
    name: 'Farmhaus',
    size: [5, 4],
    block: 'box',
    inset: 0.12,
    fixed: true,
  },
  stall: {
    kind: 'building',
    name: 'Marktstand',
    size: [2, 1],
    block: 'box',
    inset: 0.1,
    fixed: true,
  },
  coop: {
    kind: 'building',
    name: 'Hühnerstall',
    size: [4, 3],
    block: 'box',
    inset: 0.12,
    animals: { kinds: ['chicken'], capacity: 6 },
  },
  barn: {
    kind: 'building',
    name: 'Scheune',
    size: [5, 4],
    block: 'box',
    inset: 0.12,
    animals: { kinds: ['cow', 'sheep'], capacity: 6 },
  },
  greenhouse: {
    kind: 'building',
    name: 'Gewächshaus',
    size: [4, 4],
    block: 'box',
    inset: 0.1,
    waterRadius: 3.5,
  },
  well: { kind: 'building', name: 'Brunnen', size: [2, 2], block: 'box', inset: 0.2, water: true },
  shed: { kind: 'building', name: 'Lagerschuppen', size: [3, 3], block: 'box', inset: 0.12 },

  // ---------- Dekorationen ----------
  bench: { kind: 'decor', name: 'Holzbank', size: [1, 1], block: 'box', inset: 0.18, sit: true },
  lantern: {
    kind: 'decor',
    name: 'Laterne',
    size: [1, 1],
    block: 'circle',
    r: 0.12,
    light: { y: 1.05, color: '#ffc47a' },
  },
  planter: { kind: 'decor', name: 'Blumenkübel', size: [1, 1], block: 'box', inset: 0.2 },
  crate: { kind: 'decor', name: 'Holzkiste', size: [1, 1], block: 'box', inset: 0.2 },
  barrel: { kind: 'decor', name: 'Fass', size: [1, 1], block: 'circle', r: 0.28 },
  scarecrow: { kind: 'decor', name: 'Vogelscheuche', size: [1, 1], block: 'circle', r: 0.16 },
  fence: { kind: 'decor', name: 'Gartenzaun', size: [1, 1], block: 'fence' },
  path: { kind: 'path', name: 'Pflasterweg', size: [1, 1], block: null },

  // ---------- Geräte (Weiterverarbeitung, shared/processing.js) ----------
  kettle: { kind: 'machine', name: 'Einmachkessel', size: [1, 1], block: 'circle', r: 0.34 },
  mill: { kind: 'machine', name: 'Mühle', size: [1, 1], block: 'box', inset: 0.12 },
  cheesepress: { kind: 'machine', name: 'Käsepresse', size: [1, 1], block: 'box', inset: 0.16 },
  oilpress: { kind: 'machine', name: 'Ölpresse', size: [1, 1], block: 'circle', r: 0.34 },
  oven: { kind: 'machine', name: 'Steinofen', size: [1, 1], block: 'box', inset: 0.1 },
  loom: { kind: 'machine', name: 'Webstuhl', size: [1, 1], block: 'box', inset: 0.14 },

  // ---------- Hofhelfer (Automatisierung, shared/helpers.js) ----------
  sprinkler: { kind: 'helper', name: 'Sprinkler', size: [1, 1], block: 'circle', r: 0.14 },
  'sprinkler-2': {
    kind: 'helper',
    name: 'Qualitäts-Sprinkler',
    size: [1, 1],
    block: 'circle',
    r: 0.16,
  },
  'sprinkler-3': {
    kind: 'helper',
    name: 'Turbo-Sprinkler',
    size: [1, 1],
    block: 'circle',
    r: 0.18,
  },
  trough: { kind: 'helper', name: 'Futtertrog', size: [1, 1], block: 'box', inset: 0.12 },
  collector: { kind: 'helper', name: 'Sammelkiste', size: [1, 1], block: 'box', inset: 0.16 },
  harvester: { kind: 'helper', name: 'Erntehelfer', size: [1, 1], block: 'circle', r: 0.24 },
  quarry: { kind: 'helper', name: 'Steinbruch', size: [2, 2], block: 'box', inset: 0.12 },
  'quarry-2': {
    kind: 'helper',
    name: 'Steinbruch (Stufe 2)',
    size: [2, 2],
    block: 'box',
    inset: 0.12,
  },
  'quarry-3': {
    kind: 'helper',
    name: 'Steinbruch (Stufe 3)',
    size: [2, 2],
    block: 'box',
    inset: 0.12,
  },
}

export const isNature = (type) =>
  ['tree', 'stump', 'bush', 'rock', 'log', 'weed', 'flower', 'forage'].includes(OBJECTS[type]?.kind)
export const isBuilding = (type) => OBJECTS[type]?.kind === 'building'
export const isPlaceable = (type) =>
  ['decor', 'path', 'machine', 'helper'].includes(OBJECTS[type]?.kind)
export const isMachine = (type) => OBJECTS[type]?.kind === 'machine'

// ---------- Junge Bäume (aus Setzlingen) ----------
// Ein gepflanzter Baum trägt o.g = Wachstumstag (0 = Setzling). Jede Nacht +1, bei TREE_DAYS ist er
// ausgewachsen und o.g fällt weg. Früher fällen geht, bringt aber anteilig weniger Holz.
export const TREE_DAYS = 5
export const isYoungTree = (o) =>
  !!o && OBJECTS[o.type]?.kind === 'tree' && Number.isFinite(o.g) && o.g < TREE_DAYS
/** Modell-Skalierung (Stufe 0 hat ein eigenes Setzling-Modell) */
export const treeScale = (g) => (g == null || g === 0 || g >= TREE_DAYS ? 1 : 0.3 + 0.14 * g)
/** Kollisionsradius-Faktor */
export const treeRadius = (g) => (g == null || g >= TREE_DAYS ? 1 : 0.35 + 0.13 * g)
/** Treffer bis zum Fallen */
export const treeHp = (def, g) =>
  g == null || g >= TREE_DAYS
    ? def.hp
    : Math.max(1, Math.round((def.hp * (g + 1)) / (TREE_DAYS + 1)))
/** Ausbeute eines jungen Baums: nur Holz, anteilig nach Wachstum (Setzling: nichts) */
export function youngTreeDrops(def, g) {
  const f = g / TREE_DAYS
  const [, min, max] = def.drops.find(([id]) => id === 'wood') ?? ['wood', 0, 0]
  if (g <= 0) return []
  return [['wood', Math.max(1, Math.round(min * f)), Math.max(1, Math.round(max * f))]]
}
