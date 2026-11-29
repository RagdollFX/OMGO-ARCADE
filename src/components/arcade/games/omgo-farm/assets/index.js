// Asset-Registry: Modellschlüssel → Bauanleitung. Schlüssel haben die Form 'name:arg1:arg2'.
// Neue Modelle bekommen hier einen Eintrag (und ggf. einen Platz in STARTUP_KEYS, damit sie beim Laden
// vorbereitet werden). buildAsset() läuft im Web Worker (render/worker.js) – ohne three.js und ohne DOM.
//
// cull: Flächen weglassen, die die feste Iso-Kamera nie sieht (nur für unbewegte, ungedrehte Objekte).
import * as nature from './nature.js'
import { cropModel, soil } from './crops.js'
import * as buildings from './buildings.js'
import * as decor from './decor.js'
import * as machines from './machines.js'
import * as helpers from './helpers.js'
import { farmer, toolHoe, toolAxe, toolPickaxe, toolCan, toolSeeds } from './characters.js'
import { chicken, cow, sheep } from './animals.js'
import { itemModel, ITEM_MODEL_KEYS, heart, sleepZ, butterfly, bird, lilyPad } from './items.js'
import { pond, islandSkirt } from './terrain.js'
import { CROPS, STAGES } from '../shared/crops.js'
import { OBJECTS } from '../shared/objects.js'

const n = (v) => Number(v) || 0

const REGISTRY = {
  tree: {
    cull: true,
    build: (kind, v) =>
      ({
        oak: nature.treeOak,
        apple: nature.treeApple,
        birch: nature.treeBirch,
        cherry: nature.treeCherry,
        pine: nature.treePine,
      })[kind](n(v)),
  },
  sapling: { cull: true, build: (kind) => nature.sapling(kind) },
  stump: { cull: true, build: (v) => nature.stump(n(v)) },
  log: { cull: true, build: () => nature.log() },
  bush: { cull: true, build: (v) => nature.bush(n(v)) },
  rock: {
    cull: true,
    build: (size, v) => (size === 'big' ? nature.rockBig(n(v)) : nature.rockSmall(n(v))),
  },
  weed: { cull: true, build: (v) => nature.weed(n(v)) },
  flowers: { cull: true, build: (v) => nature.flowers(n(v)) },
  mushroom: { cull: true, build: (v) => nature.mushroom(n(v)) },
  grass: { cull: true, build: (v) => nature.grassTuft(n(v)) },
  cloud: { cull: false, build: (v) => nature.cloud(n(v)) },
  crop: { cull: true, build: (id, stage) => cropModel(id, n(stage)) },
  soil: { cull: true, build: (kind, v) => soil(kind === 'wet', n(v)) },
  building: { cull: true, build: (type) => buildings[type]() },
  sign: { cull: true, build: () => buildings.sign() },
  border: {
    cull: false,
    build: (part) => (part === 'post' ? buildings.borderPost() : buildings.borderRope()),
  },
  decor: { cull: false, build: (type) => decor[type]() },
  machine: { cull: false, build: (type) => machines[type]() },
  helper: {
    cull: false,
    build: (type) =>
      ({
        sprinkler: helpers.sprinkler,
        'sprinkler-2': helpers.sprinkler2,
        'sprinkler-3': helpers.sprinkler3,
        trough: helpers.trough,
        collector: helpers.collector,
        harvester: helpers.harvester,
        quarry: helpers.quarry1,
        'quarry-2': helpers.quarry2,
        'quarry-3': helpers.quarry3,
      })[type](),
  },
  fence: {
    cull: false,
    build: (part) => (part === 'post' ? decor.fencePost() : decor.fenceRail()),
  },
  path: { cull: true, build: (v) => decor.pathStones(n(v)) },
  farmer: { cull: false, build: () => farmer() },
  tool: {
    cull: false,
    build: (t) =>
      ({ hoe: toolHoe, axe: toolAxe, pickaxe: toolPickaxe, can: toolCan, seeds: toolSeeds })[t](),
  },
  animal: {
    cull: false,
    build: (kind, v) => ({ chicken: () => chicken(n(v)), cow, sheep })[kind](),
  },
  item: { cull: false, build: (id, arg) => itemModel(id, arg) },
  fx: {
    cull: false,
    build: (kind, v) => ({ heart, z: sleepZ, butterfly: () => butterfly(n(v)), bird })[kind](),
  },
  lily: { cull: true, build: (v) => lilyPad(n(v)) },
  pond: { cull: true, build: () => pond() },
  island: { cull: true, custom: true, build: () => islandSkirt() },
}

export function assetInfo(key) {
  const [name, ...args] = key.split(':')
  const entry = REGISTRY[name]
  if (!entry) throw new Error(`Unbekanntes Asset ${key}`)
  return { entry, args }
}

/** Modell bauen: VoxelModel | { parts: { name: { model, pos } } } | fertige Geometrie (custom) */
export function buildAsset(key) {
  const { entry, args } = assetInfo(key)
  return { result: entry.build(...args), cull: entry.cull, custom: !!entry.custom }
}

// ---------- Zuordnung Objekt → Modell ----------

export const TREE_KIND = {
  'tree-oak': 'oak',
  'tree-apple': 'apple',
  'tree-birch': 'birch',
  'tree-cherry': 'cherry',
  'tree-pine': 'pine',
}

/** Modellschlüssel eines Weltobjekts (Typ + Variante) */
export function objectModelKey(type, v = 0, g = null) {
  if (TREE_KIND[type] && g === 0) return `sapling:${TREE_KIND[type]}`
  const variants = OBJECTS[type]?.variants ?? 1
  const k = ((v % variants) + variants) % variants
  if (TREE_KIND[type]) return `tree:${TREE_KIND[type]}:${k}`
  switch (type) {
    case 'stump':
      return `stump:${k}`
    case 'log':
      return 'log'
    case 'bush':
      return `bush:${k}`
    case 'rock-small':
      return `rock:small:${k}`
    case 'rock-big':
      return `rock:big:${k}`
    case 'weed':
      return `weed:${k}`
    case 'flowers':
      return `flowers:${k}`
    case 'mushroom':
      return `mushroom:${k}`
    case 'path':
      return `path:${v % 4}`
    case 'fence':
      return 'fence:post'
    default:
      if (OBJECTS[type]?.kind === 'machine') return `machine:${type}`
      if (OBJECTS[type]?.kind === 'helper') return `helper:${type}`
      return OBJECTS[type]?.kind === 'building' ? `building:${type}` : `decor:${type}`
  }
}

/** Alle Modelle, die beim Start vorbereitet werden (Reihenfolge: groß zuerst – verteilt sich besser auf die Worker) */
export function startupKeys() {
  const keys = ['island', 'pond']
  for (const t of Object.keys(OBJECTS))
    if (OBJECTS[t].kind === 'building') keys.push(`building:${t}`)
  for (const [type, def] of Object.entries(OBJECTS)) {
    if (def.kind === 'building') continue
    for (let v = 0; v < (def.variants ?? 1); v++) keys.push(objectModelKey(type, v))
  }
  for (const kind of Object.values(TREE_KIND)) keys.push(`sapling:${kind}`)
  keys.push(
    'path:0',
    'path:1',
    'path:2',
    'path:3',
    'fence:rail',
    'decor:fence',
    'sign',
    'border:post',
    'border:rope',
  )
  for (const id of Object.keys(CROPS)) for (let s = 0; s < STAGES; s++) keys.push(`crop:${id}:${s}`)
  keys.push('soil:dry:0', 'soil:dry:1', 'soil:wet:0', 'soil:wet:1')
  keys.push('grass:0', 'grass:1', 'grass:2', 'grass:3', 'cloud:0', 'cloud:1', 'cloud:2')
  keys.push('farmer', 'tool:hoe', 'tool:axe', 'tool:pickaxe', 'tool:can', 'tool:seeds')
  keys.push('animal:chicken:0', 'animal:chicken:1', 'animal:cow', 'animal:sheep')
  keys.push(
    ...ITEM_MODEL_KEYS,
    'fx:heart',
    'fx:z',
    'fx:butterfly:0',
    'fx:butterfly:1',
    'fx:butterfly:2',
    'fx:butterfly:3',
    'fx:bird',
    'lily:0',
    'lily:1',
  )
  return [...new Set(keys)]
}
