// Aufbau der Farm: Insel, Teich, Grundstücke (Regionen) und die Startbelegung eines neuen Spielstands.
// Feldkoordinaten: i entlang x, j entlang z; Feld (i, j) hat die Mitte (i + 0.5, j + 0.5).
// Die Kamera blickt von +x/+z – kleine i/j liegen "hinten" (oben im Bild), große vorne.
import { WORLD } from './config.js'
import { createRng, hash2, noise2 } from './rng.js'
import { OBJECTS } from './objects.js'

export const W = WORLD.w
export const H = WORLD.h
export const tileIndex = (i, j) => j * W + i
export const inBounds = (i, j) => i >= 0 && j >= 0 && i < W && j < H

// ---------- Insel ----------
const CORNER = 1.4
/** Liegt der Punkt (Weltkoordinaten) auf der Insel? Leicht unregelmäßiger, abgerundeter Rand. */
export function islandInside(x, z) {
  const inset = 0.18 + 0.32 * noise2(x * 0.8, z * 0.8, 3)
  const dx = Math.min(x, W - x)
  const dz = Math.min(z, H - z)
  if (dx < CORNER && dz < CORNER) return Math.hypot(CORNER - dx, CORNER - dz) < CORNER - inset
  return Math.min(dx, dz) > inset
}

// ---------- Teich ----------
export const POND = { cx: 8.3, cz: 15.7, rx: 2.9, rz: 2.15, depth: 9 }
/** Normierter Abstand zum Teich (< 1 = Wasser). Wellige Uferlinie. */
export function pondDist(x, z) {
  const ux = (x - POND.cx) / POND.rx
  const uz = (z - POND.cz) / POND.rz
  const a = Math.atan2(uz, ux)
  const wobble =
    0.07 * Math.sin(3 * a + 1.3) + 0.045 * Math.sin(5 * a + 0.4) + 0.025 * Math.sin(9 * a + 2.1)
  return Math.hypot(ux, uz) / (1 + wobble)
}
export const isWaterAt = (x, z) => pondDist(x, z) < 1
/** Feld zählt als Wasser (für Gießkanne/Bauen), wenn seine Mitte im Teich liegt. */
export const isWaterTile = (i, j) => pondDist(i + 0.5, j + 0.5) < 1.02
/** Ufer: kein Beet, kein Gebäude (Steine/Schilf des Teichmodells) */
export const isShoreTile = (i, j) => pondDist(i + 0.5, j + 0.5) < 1.32

// ---------- Grundstücke ----------
// rect = [x0, z0, x1, z1) in Feldern. minLevel = ab diesem Farm-Level kaufbar. sign = Feld des "Zu verkaufen"-Schilds (liegt im gesperrten Gebiet).
export const REGIONS = [
  { id: 'home', name: 'Hof', rect: [2, 2, 24, 21], cost: 0 },
  {
    id: 'east',
    name: 'Ostwiese',
    rect: [24, 2, 34, 21],
    cost: 1500,
    minLevel: 4,
    sign: [24, 10],
    desc: 'Eine sonnige Wiese mit alten Bäumen – viel Platz für neue Felder.',
  },
  {
    id: 'south',
    name: 'Südhang',
    rect: [2, 21, 34, 28],
    cost: 3200,
    minLevel: 7,
    sign: [13, 21],
    desc: 'Ein breiter Streifen Land am Südrand mit Steinen und Wildblumen.',
  },
]
export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r]))

export function regionAt(i, j) {
  for (const r of REGIONS)
    if (i >= r.rect[0] && i < r.rect[2] && j >= r.rect[1] && j < r.rect[3]) return r
  return null
}
export const isUnlocked = (state, i, j) => {
  const r = regionAt(i, j)
  return !!r && (r.cost === 0 || !!state.regions?.[r.id])
}

// ---------- Startbelegung ----------
const HOUSE = { type: 'house', i: 4, j: 3 }
const STALL = { type: 'stall', i: 10, j: 5 }
export const HOUSE_DOOR = { x: 6.5, z: 7.05 } // vor der Haustür
const PATH = [
  [6, 7],
  [6, 8],
  [6, 9],
  [6, 10],
  [7, 10],
  [8, 10],
  [9, 10],
  [10, 10],
  [11, 10],
  [12, 10],
  [10, 6],
  [10, 7],
  [10, 8],
  [10, 9],
]
const FIELD = { i0: 13, j0: 9, i1: 18, j1: 11 } // vorbereitete Beete (inklusive)
const STARTER_CROPS = [
  [13, 9, 'carrot', 2],
  [14, 9, 'carrot', 2],
  [15, 9, 'carrot', 2],
  [16, 9, 'wheat', 1],
  [17, 9, 'wheat', 1],
  [18, 9, 'wheat', 1],
]
const HOME_NATURE = [
  ['tree-oak', 2, 12, 0],
  ['tree-oak', 22, 9, 1],
  ['tree-oak', 15, 17, 2],
  ['tree-apple', 12, 2, 0],
  ['tree-apple', 20, 14, 1],
  ['tree-cherry', 3, 17, 0],
  ['tree-cherry', 13, 14, 1],
  ['tree-birch', 22, 3, 0],
  ['tree-birch', 18, 19, 1],
  ['tree-pine', 2, 7, 0],
  ['tree-pine', 20, 2, 1],
  ['rock-small', 16, 6, 0],
  ['rock-small', 20, 11, 1],
  ['rock-small', 3, 14, 2],
  ['rock-small', 18, 16, 0],
  ['rock-big', 21, 18, 0],
  ['stump', 9, 19, 0],
  ['stump', 19, 7, 1],
  ['log', 14, 19, 0],
  ['bush', 2, 4, 0],
  ['bush', 12, 18, 1],
  ['bush', 23, 13, 2],
  ['bush', 9, 3, 1],
]

/** Neue Welt: Objekte, Beete (state.soil) und nächste uid. */
export function createWorld(seed = 1) {
  const rng = createRng(seed)
  const objects = []
  const occupied = new Set()
  let nextUid = 1
  const blocked = new Set()
  const mark = (i, j) => blocked.add(tileIndex(i, j))

  const add = (type, i, j, v = 0) => {
    const def = OBJECTS[type]
    const [w, d] = def.size
    for (let x = i; x < i + w; x++) for (let z = j; z < j + d; z++) occupied.add(tileIndex(x, z))
    objects.push({
      uid: nextUid++,
      type,
      i,
      j,
      v: v % (def.variants ?? 1),
      rot: 0,
      hp: def.hp ?? 0,
    })
  }

  add(HOUSE.type, HOUSE.i, HOUSE.j)
  add(STALL.type, STALL.i, STALL.j)
  for (const [i, j] of PATH) add('path', i, j, hash2(i, j, 5) * 4)

  const soil = {}
  for (let i = FIELD.i0; i <= FIELD.i1; i++)
    for (let j = FIELD.j0; j <= FIELD.j1; j++) {
      soil[tileIndex(i, j)] = { w: 0, crop: null }
      mark(i, j)
    }
  for (const [i, j, id, g] of STARTER_CROPS) soil[tileIndex(i, j)].crop = { id, g, h: 0 }
  // Freiraum: vor Haus/Stand, rund um die Beete, Schilder
  for (let i = 3; i <= 12; i++) for (let j = 7; j <= 11; j++) mark(i, j)
  for (let i = FIELD.i0 - 1; i <= FIELD.i1 + 1; i++)
    for (let j = FIELD.j0 - 1; j <= FIELD.j1 + 1; j++) mark(i, j)
  for (const r of REGIONS)
    if (r.sign)
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) mark(r.sign[0] + di, r.sign[1] + dj)

  const free = (i, j) => {
    const k = tileIndex(i, j)
    return (
      inBounds(i, j) && regionAt(i, j) && !occupied.has(k) && !blocked.has(k) && !isShoreTile(i, j)
    )
  }

  for (const [type, i, j, v] of HOME_NATURE) if (free(i, j)) add(type, i, j, v)

  // Verwildertes Gras im Hof
  const home = REGIONS[0]
  const scatter = (region, list) => {
    const [x0, z0, x1, z1] = region.rect
    for (let i = x0; i < x1; i++)
      for (let j = z0; j < z1; j++) {
        if (!free(i, j)) continue
        const r = rng()
        let acc = 0
        for (const [type, p] of list) {
          acc += p
          if (r < acc) {
            add(type, i, j, rng.int(0, 9))
            break
          }
        }
      }
  }
  scatter(home, [
    ['weed', 0.075],
    ['flowers', 0.055],
    ['mushroom', 0.006],
  ])
  // Gesperrte Grundstücke: dichter, wilder Bewuchs
  for (const r of REGIONS.slice(1)) {
    scatter(r, [
      ['tree-oak', 0.04],
      ['tree-pine', 0.025],
      ['tree-birch', 0.03],
      ['tree-apple', 0.012],
      ['tree-cherry', 0.012],
      ['rock-small', 0.05],
      ['rock-big', 0.022],
      ['bush', 0.05],
      ['log', 0.012],
      ['stump', 0.02],
      ['weed', 0.12],
      ['flowers', 0.07],
      ['mushroom', 0.012],
    ])
  }
  // Waldrand: abbaubare Bäume, Büsche und Steine (Felder außerhalb der Grundstücke)
  for (const e of edgeObjects()) {
    const k = tileIndex(e.i, e.j)
    if (inBounds(e.i, e.j) && !regionAt(e.i, e.j) && !occupied.has(k)) add(e.type, e.i, e.j, e.v)
  }
  return { objects, soil, nextUid }
}

/** Kulisse-Typen am Waldrand, die als echte (abbaubare) Objekte im Spielstand liegen */
export const EDGE_OBJECT_TYPES = new Set([
  'tree-oak',
  'tree-pine',
  'tree-birch',
  'tree-cherry',
  'bush',
  'rock-small',
])

/** Abbaubare Objekte des Waldrands (Bäume, Büsche, Steinchen) – ein Objekt pro Feld außerhalb der Grundstücke */
export function edgeObjects() {
  return borderScenery()
    .filter((s) => EDGE_OBJECT_TYPES.has(s.type))
    .map((s) => ({ type: s.type, i: Math.floor(s.x), j: Math.floor(s.z), v: s.v }))
}

/**
 * Kulisse außerhalb der Grundstücke (Waldrand). Bäume, Büsche und Steinchen davon werden als echte
 * Objekte angelegt (edgeObjects, abbaubar); gezeichnet wird hier nur der Rest (Blumen).
 * Hinten (kleine x/z) hohe Bäume, vorne (zur Kamera) niedrige Büsche und Blumen, damit nichts verdeckt wird.
 */
export function borderScenery(seed = 11) {
  const rng = createRng(seed)
  const list = []
  for (let i = 0; i < W; i++)
    for (let j = 0; j < H; j++) {
      if (regionAt(i, j)) continue
      const x = i + 0.5 + (rng() - 0.5) * 0.5
      const z = j + 0.5 + (rng() - 0.5) * 0.5
      if (
        !islandInside(x, z) ||
        !islandInside(x + 0.35, z + 0.35) ||
        !islandInside(x - 0.35, z - 0.35)
      )
        continue
      const back = i < 2 || j < 2
      const r = rng()
      const rot = rng.int(0, 3)
      if (back) {
        if (r < 0.34)
          list.push({
            type: rng.pick([
              'tree-oak',
              'tree-oak',
              'tree-pine',
              'tree-birch',
              'tree-birch',
              'tree-cherry',
            ]),
            x,
            z,
            v: rng.int(0, 5),
            rot,
          })
        else if (r < 0.62) list.push({ type: 'bush', x, z, v: rng.int(0, 5), rot })
        else if (r < 0.75) list.push({ type: 'flowers', x, z, v: rng.int(0, 9), rot })
        else if (r < 0.82) list.push({ type: 'rock-small', x, z, v: rng.int(0, 5), rot })
      } else {
        if (r < 0.2) list.push({ type: 'bush', x, z, v: rng.int(0, 5), rot })
        else if (r < 0.42) list.push({ type: 'flowers', x, z, v: rng.int(0, 9), rot })
        else if (r < 0.5) list.push({ type: 'rock-small', x, z, v: rng.int(0, 5), rot })
        else if (r < 0.56 && (i >= W - 2 ? j % 4 === 1 : i % 5 === 2))
          list.push({ type: 'tree-pine', x, z, v: rng.int(0, 5), rot })
      }
    }
  return list
}
