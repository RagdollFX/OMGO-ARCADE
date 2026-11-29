// Natur-Modelle: Bäume, Büsche, Stümpfe, Steine, Gräser, Blumen, Pilze, Wolken.
// Alle Formen sind parametrisch (Variante v → Seed, Größen, Neigung) und bestehen aus 1/32-Feld-Voxeln.
import { VoxelModel, SWAY } from '../voxel/model.js'
import { createRng, noise3, hash3, hash2 } from '../shared/rng.js'
import { P } from './palette.js'

const clamp01 = (t) => Math.max(0, Math.min(0.999, t))

/** Laubfarbe: oben heller, unten dunkler, dazu weiche Farbflecken */
function leafPainter(m, shades, seed, { light = 0 } = {}) {
  const idx = shades.map((h) => m.pal(h, SWAY))
  return (x, y, z, nx, ny) => {
    const t =
      (ny + 1) * 0.36 +
      (noise3(x / 7, y / 7, z / 7, seed) - 0.5) * 0.55 +
      (nx + nz2(z, m)) * 0.06 +
      light
    return idx[Math.floor(clamp01(t) * idx.length)]
  }
}
// leichte Aufhellung zur Kamera hin (+z)
const nz2 = (z, m) => (z / m.sz - 0.5) * 2

function barkPainter(m, shades, seed) {
  const idx = shades.map((h) => m.pal(h))
  return (x, y, z) =>
    idx[
      Math.floor(
        clamp01(hash3(x, y >> 2, z, seed) * 0.7 + noise3(x / 3, y / 9, z / 3, seed) * 0.4) *
          idx.length,
      )
    ]
}

function trunk(m, cx, cz, h, r0, r1, lean, bark, seed) {
  const rng = createRng(seed)
  m.capsule([cx, 0, cz], [cx + lean[0], h, cz + lean[1]], r0, r1, bark)
  // Wurzelansatz
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rng() * 0.8
    const len = r0 + 4 + rng() * 4
    m.capsule(
      [cx, 3 + rng() * 3, cz],
      [cx + Math.cos(a) * len, 0, cz + Math.sin(a) * len],
      r0 * 0.55,
      1.2,
      bark,
    )
  }
}

/** Laubbaum (Eiche/Apfel/Kirsche): Stamm, Äste, Krone aus mehreren verrauschten Blobs */
function broadleaf(
  v,
  {
    leaves,
    barkShades = P.bark,
    height = 40,
    crown = 20,
    fruit = null,
    blossom = false,
    seedBase = 100,
  },
) {
  const seed = seedBase + v * 31
  const rng = createRng(seed)
  const m = new VoxelModel(92, 128, 92, { origin: [46, 0, 46] })
  const h = height + rng.int(-5, 5)
  const r = crown + rng.int(-2, 2)
  const lean = [rng.int(-3, 3), rng.int(-3, 3)]
  const bark = barkPainter(m, barkShades, seed)
  m.swayBase = h - 6
  trunk(m, 46, 46, h, 5.2, 3.6, lean, bark, seed)
  const top = [46 + lean[0], h, 46 + lean[1]]
  const sats = []
  const n = 5
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rng() * 0.9
    const d = r * (0.62 + rng() * 0.12)
    sats.push([
      top[0] + Math.cos(a) * d,
      h + 6 + rng() * 9,
      top[2] + Math.sin(a) * d,
      r * (0.56 + rng() * 0.12),
    ])
  }
  // Äste zu den Kronenteilen
  for (const s of sats.slice(0, 3))
    m.capsule([top[0], h - 8, top[2]], [s[0], s[1] - 4, s[2]], 2.6, 1.4, bark)
  const paint = leafPainter(m, leaves, seed)
  m.blob(
    top[0],
    h + r * 0.78,
    top[2],
    r,
    r * 0.82,
    r,
    { seed, amp: 0.18, freq: 0.08, clump: 0.1, cell: 5 },
    paint,
  )
  for (const s of sats)
    m.blob(
      s[0],
      s[1],
      s[2],
      s[3],
      s[3] * 0.82,
      s[3],
      { seed: seed + 7, amp: 0.2, freq: 0.1, clump: 0.1, cell: 4 },
      paint,
    )

  if (fruit || blossom) {
    const fr = fruit ? fruit.map((h) => m.pal(h)) : null
    const white = m.pal('#fff5f8', SWAY)
    const pinkHi = m.pal(leaves[leaves.length - 1], SWAY)
    m.recolor((x, y, z, c) => {
      if (!m.exposed(x, y, z) || y < h) return null
      const hh = hash3(x >> 1, y >> 1, z >> 1, seed + 99)
      if (fruit && hh < 0.018 && y < h + r * 1.4) return hash3(x, y, z, 5) < 0.25 ? fr[2] : fr[1]
      if (blossom && hh > 0.965) return hash3(x, y, z, 6) < 0.5 ? white : pinkHi
      return null
    })
  }
  return m
}

export const treeOak = (v = 0) => broadleaf(v, { leaves: P.leafOak, seedBase: 100 })
export const treeApple = (v = 0) =>
  broadleaf(v, { leaves: P.leafApple, height: 34, crown: 19, fruit: P.red, seedBase: 300 })
export const treeCherry = (v = 0) =>
  broadleaf(v, {
    leaves: P.leafCherry,
    barkShades: P.barkCherry,
    height: 36,
    crown: 19,
    blossom: true,
    seedBase: 500,
  })

/** Birke: weißer Stamm mit dunklen Strichen, schlanke helle Krone */
export function treeBirch(v = 0) {
  const seed = 700 + v * 31
  const rng = createRng(seed)
  const m = new VoxelModel(76, 128, 76, { origin: [38, 0, 38] })
  const h = 58 + rng.int(-4, 4)
  const white = P.birch.map((c) => m.pal(c))
  const black = m.pal('#3b3434')
  m.swayBase = h - 20
  const lean = [rng.int(-2, 2), rng.int(-2, 2)]
  m.capsule([38, 0, 38], [38 + lean[0], h + 10, 38 + lean[1]], 3.6, 2.2, (x, y, z) => {
    if (hash2(y >> 1, (x + z) >> 2, seed) < 0.1 || (y < 4 && hash3(x, y, z) < 0.5)) return black
    return white[(hash3(x, y >> 2, z, seed) * white.length) | 0]
  })
  const paint = leafPainter(m, P.leafBirch, seed)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rng() * 0.6
    const y = h - 10 + k * 7
    m.capsule(
      [38 + lean[0] * 0.7, y - 6, 38 + lean[1] * 0.7],
      [38 + Math.cos(a) * 12, y + 2, 38 + Math.sin(a) * 12],
      1.6,
      1,
      white[0],
    )
    m.blob(
      38 + Math.cos(a) * 12,
      y + 6,
      38 + Math.sin(a) * 12,
      12,
      13,
      12,
      { seed: seed + k, amp: 0.2, freq: 0.12, clump: 0.12, cell: 4 },
      paint,
    )
  }
  m.blob(
    38 + lean[0],
    h + 20,
    38 + lean[1],
    15,
    19,
    15,
    { seed: seed + 9, amp: 0.2, freq: 0.1, clump: 0.12, cell: 4 },
    paint,
  )
  return m
}

/** Tanne: mehrere gezackte Kegel-Lagen */
export function treePine(v = 0) {
  const seed = 900 + v * 31
  const rng = createRng(seed)
  const m = new VoxelModel(72, 128, 72, { origin: [36, 0, 36] })
  const scale = 0.86 + rng() * 0.22
  const bark = barkPainter(m, P.bark, seed)
  m.cylinder(36, 36, 0, 20, 3.6, bark, 3)
  const shades = P.leafPine.map((c) => m.pal(c, SWAY))
  const tip = m.pal('#76b986', SWAY)
  m.swayBase = 14
  const layers = 4
  for (let k = 0; k < layers; k++) {
    const y0 = Math.round((14 + k * 20) * scale)
    const hgt = Math.round(31 * scale)
    const r0 = (25 - k * 4.8) * scale
    for (let y = y0; y < y0 + hgt; y++) {
      const t = (Math.floor((y - y0) / 4) * 4) / hgt
      const rBase = r0 * (1 - t) + 2
      for (let x = Math.floor(36 - rBase - 2); x <= Math.ceil(36 + rBase + 2); x++)
        for (let z = Math.floor(36 - rBase - 2); z <= Math.ceil(36 + rBase + 2); z++) {
          const dx = x + 0.5 - 36
          const dz = z + 0.5 - 36
          const a = Math.atan2(dz, dx)
          // gezackter Rand: acht hängende Zweigspitzen je Lage
          const jag = 1 + 0.15 * Math.cos(a * 8 + k * 1.7)
          const d = Math.hypot(dx, dz) / (rBase * jag)
          if (d > 1) continue
          const c =
            d > 0.88 && noise3(x / 5, y / 5, z / 5, seed + 1) > 0.6
              ? tip
              : shades[
                  Math.floor(
                    clamp01(
                      (1 - t) * 0.25 +
                        t * 0.55 +
                        d * 0.25 +
                        (noise3(x / 10, y / 10, z / 10, seed) - 0.5) * 0.5 +
                        (z / 72 - 0.5) * 0.15,
                    ) * shades.length,
                  )
                ]
          m.set(x, y, z, c)
        }
    }
  }
  return m
}

/** Baumstumpf mit Jahresringen */
export function stump(v = 0) {
  const seed = 1100 + v * 17
  const m = new VoxelModel(34, 16, 34, { origin: [17, 0, 17] })
  const bark = barkPainter(m, P.bark, seed)
  const ring = [m.pal('#d9b07c'), m.pal('#c49562'), m.pal('#e6c08f')]
  const h = 8 + (v % 2) * 2
  m.cylinder(17, 17, 0, h, 8.5, bark, 7.5)
  m.cylinder(17, 17, h, h, 6.6, (x, y, z) => {
    const d = Math.hypot(x + 0.5 - 17, z + 0.5 - 17)
    return d < 1.2 ? ring[1] : ring[Math.floor(d / 1.6) % 2 === 0 ? 0 : 2]
  })
  const rng = createRng(seed)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rng() * 0.7
    m.capsule([17, 3, 17], [17 + Math.cos(a) * 14, 0, 17 + Math.sin(a) * 14], 3, 1.2, bark)
  }
  const moss = P.moss.map((c) => m.pal(c))
  m.recolor((x, y, z) =>
    y > 2 && y < h && z > 19 && hash3(x >> 1, y >> 1, z, seed) < 0.3
      ? moss[(hash3(x, y, z) * 3) | 0]
      : null,
  )
  return m
}

/** Liegender Baumstamm mit Moos und kleinen Pilzen */
export function log() {
  const m = new VoxelModel(36, 18, 22, { origin: [18, 0, 11] })
  const bark = barkPainter(m, P.bark, 1300)
  const ring = [m.pal('#dcb582'), m.pal('#c8995f')]
  m.cylinderAxis('x', 3, 32, 6.5, 11, 6.5, (x, y, z, t, d) =>
    (x === 3 || x === 32) && d < 0.85 ? ring[Math.floor(d * 5) % 2] : bark(x, y, z),
  )
  const moss = P.moss.map((c) => m.pal(c))
  m.recolor((x, y, z) =>
    y > 9 && hash3(x >> 2, 0, z >> 1, 77) < 0.55 ? moss[(hash3(x, y, z) * 3) | 0] : null,
  )
  const cap = m.pal('#e8a35c')
  const stem = m.pal('#f4e7d0')
  for (const [x, z] of [
    [9, 16],
    [24, 15],
  ]) {
    m.box(x, 4, z, x, 5, z, stem)
    m.box(x - 1, 6, z - 1, x + 1, 6, z + 1, cap)
  }
  return m
}

/** Busch: drei bis vier Laub-Blobs, Variante 1 mit Beeren, Variante 2 mit Blüten */
export function bush(v = 0) {
  const seed = 1500 + v * 13
  const rng = createRng(seed)
  const m = new VoxelModel(40, 30, 40, { origin: [20, 0, 20] })
  const paint = leafPainter(m, v % 3 === 2 ? P.leafApple : P.leafOak, seed, { light: 0.05 })
  m.swayBase = 4
  m.blob(20, 10, 20, 12, 10, 12, { seed, amp: 0.2, freq: 0.18, clump: 0.12 }, paint)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + rng()
    m.blob(
      20 + Math.cos(a) * 8,
      8 + rng() * 4,
      20 + Math.sin(a) * 8,
      8,
      7,
      8,
      { seed: seed + k, amp: 0.22, freq: 0.2, clump: 0.12 },
      paint,
    )
  }
  if (v % 3 !== 0) {
    const dots =
      v % 3 === 1 ? [m.pal('#d8434e'), m.pal('#ef6a6a')] : [m.pal('#fff4f7'), m.pal('#ffd1e0')]
    m.recolor((x, y, z) =>
      m.exposed(x, y, z) && y > 6 && hash3(x, y, z, seed + 4) < 0.05
        ? dots[(hash3(x, y, z, 2) * 2) | 0]
        : null,
    )
  }
  return m
}

/** Stein/Felsen: gestauchter Blob, Moos auf der Oberseite */
function rock(v, rx, ry, rz, seed) {
  const rng = createRng(seed + v * 19)
  const sx = Math.ceil(rx * 2 + 10)
  const sz = Math.ceil(rz * 2 + 10)
  const m = new VoxelModel(sx, Math.ceil(ry * 2 + 6), sz, { origin: [sx / 2, 0, sz / 2] })
  const stone = P.stone.map((c) => m.pal(c))
  const moss = P.moss.map((c) => m.pal(c))
  const paint = (x, y, z, nx, ny) => {
    if (ny > 0.55 && noise3(x / 4, y / 4, z / 4, seed + v) > 0.55)
      return moss[(hash3(x, y, z) * 3) | 0]
    return stone[
      Math.floor(
        clamp01((ny + 1) * 0.35 + (noise3(x / 5, y / 5, z / 5, seed + v) - 0.5) * 0.7 + 0.15) *
          stone.length,
      )
    ]
  }
  m.blob(
    sx / 2,
    ry * 0.55,
    sz / 2,
    rx,
    ry,
    rz,
    { seed: seed + v, amp: 0.18, freq: 0.16, clump: 0.06, cell: 3 },
    paint,
  )
  if (rx > 10)
    m.blob(
      sx / 2 + rx * 0.6,
      ry * 0.3,
      sz / 2 + rz * 0.4,
      rx * 0.45,
      ry * 0.55,
      rz * 0.45,
      { seed: seed + 5, amp: 0.2, freq: 0.2 },
      paint,
    )
  else if (rng() < 0.6)
    m.blob(sx / 2 - rx * 0.7, 2, sz / 2 + rz * 0.6, 3, 2.4, 3, { seed: seed + 7 }, paint)
  return m
}
export const rockSmall = (v = 0) => rock(v, 8 + (v % 3), 5.5 + (v % 2), 7 + (v % 3), 1700)
export const rockBig = (v = 0) => rock(v, 14 + v, 11, 13, 1900)

/** Unkraut: wilde, dunkle Halme */
export function weed(v = 0) {
  const seed = 2100 + v * 7
  const rng = createRng(seed)
  const m = new VoxelModel(26, 16, 26, { origin: [13, 0, 13] })
  const greens = [...P.grassDark, P.grass[1]].map((c) => m.pal(c, SWAY))
  const seedHead = m.pal('#c8b46a', SWAY)
  const n = 9 + rng.int(0, 5)
  for (let k = 0; k < n; k++) {
    const a = rng() * Math.PI * 2
    const r = rng() * 6
    const bx = 13 + Math.cos(a) * r
    const bz = 13 + Math.sin(a) * r
    const h = 5 + rng.int(0, 7)
    const lean = 1.5 + rng() * 2.5
    const c = greens[rng.int(0, greens.length - 1)]
    m.line([bx, 0, bz], [bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean], c)
    if (h > 9 && rng() < 0.4)
      m.set(
        Math.round(bx + Math.cos(a) * lean),
        h + 1,
        Math.round(bz + Math.sin(a) * lean),
        seedHead,
      )
  }
  m.box(10, 0, 10, 15, 0, 15, (x, y, z) => (hash3(x, y, z, seed) < 0.6 ? greens[0] : null))
  return m
}

/** Grasbüschel (Kulisse, in großer Zahl instanziert) */
export function grassTuft(v = 0) {
  const seed = 2300 + v * 11
  const rng = createRng(seed)
  const m = new VoxelModel(16, 10, 16, { origin: [8, 0, 8] })
  const greens = P.grass.slice(1).map((c) => m.pal(c, SWAY))
  const n = 5 + rng.int(0, 4)
  for (let k = 0; k < n; k++) {
    const a = rng() * Math.PI * 2
    const r = rng() * 3
    const bx = 8 + Math.cos(a) * r
    const bz = 8 + Math.sin(a) * r
    const h = 3 + rng.int(0, 4)
    m.line(
      [bx, 0, bz],
      [bx + Math.cos(a) * 1.4, h, bz + Math.sin(a) * 1.4],
      greens[Math.min(greens.length - 1, Math.floor((h / 7) * greens.length))],
    )
  }
  return m
}

const FLOWER_SETS = [
  [P.pink[1], P.pink[2], '#fff2b0'],
  [P.yellow[1], P.yellow[2], '#e88a3a'],
  ['#fffaf3', '#ffffff', '#f5c94a'],
  [P.purple[1], P.purple[2], '#ffe59a'],
  [P.red[1], P.red[2], '#ffd36b'],
  [P.blue[1], P.blue[2], '#ffffff'],
]

/** Wildblumen: Stängel, Blätter, Blütenköpfe in Plus-Form */
export function flowers(v = 0) {
  const seed = 2500 + v * 13
  const rng = createRng(seed)
  const m = new VoxelModel(28, 16, 28, { origin: [14, 0, 14] })
  const stem = m.pal(P.green[1], SWAY)
  const leaf = m.pal(P.green[2], SWAY)
  const sets = [FLOWER_SETS[v % FLOWER_SETS.length], FLOWER_SETS[(v + 2) % FLOWER_SETS.length]]
  const n = 4 + rng.int(0, 3)
  for (let k = 0; k < n; k++) {
    const set = sets[k % 3 === 2 ? 1 : 0]
    const [petal, petal2, center] = set.map((c) => m.pal(c, SWAY))
    const x = 5 + rng.int(0, 17)
    const z = 5 + rng.int(0, 17)
    const h = 5 + rng.int(0, 5)
    m.line([x, 0, z], [x, h, z], stem)
    if (rng() < 0.7) m.set(x + (rng() < 0.5 ? 1 : -1), Math.max(1, h - 3), z, leaf)
    m.set(x, h + 1, z, center)
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      m.set(x + dx, h + 1, z + dz, petal)
    if (rng() < 0.5)
      for (const [dx, dz] of [
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ])
        m.set(x + dx, h + 1, z + dz, petal2)
  }
  // ein paar Gräser dazwischen
  const greens = P.grass.slice(1, 4).map((c) => m.pal(c, SWAY))
  for (let k = 0; k < 6; k++) {
    const x = 3 + rng.int(0, 21)
    const z = 3 + rng.int(0, 21)
    m.line([x, 0, z], [x + rng.int(-1, 1), 2 + rng.int(0, 3), z + rng.int(-1, 1)], greens[k % 3])
  }
  return m
}

/** Pilzgruppe */
export function mushroom(v = 0) {
  const seed = 2700 + v * 5
  const rng = createRng(seed)
  const m = new VoxelModel(22, 14, 22, { origin: [11, 0, 11] })
  const stem = m.pal('#f6ead6')
  const caps =
    v % 2 === 0 ? [m.pal('#d9473f'), m.pal('#e85d50')] : [m.pal('#b97a4a'), m.pal('#c98c58')]
  const dot = m.pal('#fff8ee')
  const spots = [
    [11, 11, 1],
    [6 + rng.int(0, 2), 14, 0.75],
    [15, 6 + rng.int(0, 2), 0.6],
  ]
  for (const [x, z, s] of spots) {
    const h = Math.round(5 * s + 1)
    const r = 4 * s + 0.6
    m.cylinder(x, z, 0, h, 1.4 * s + 0.3, stem)
    m.ellipsoid(x, h + 0.5, z, r, r * 0.75, r, (xx, yy, zz, nx, ny) =>
      ny < -0.05
        ? null
        : m.exposed(xx, yy, zz) && hash3(xx, yy, zz, seed) < 0.12 && ny > 0.2
          ? dot
          : caps[ny > 0.6 ? 1 : 0],
    )
  }
  return m
}

/** Wolke unter/neben der schwebenden Insel (größere Voxel, siehe voxelScale) */
export function cloud(v = 0) {
  const seed = 2900 + v * 23
  const rng = createRng(seed)
  const m = new VoxelModel(70, 22, 46, { origin: [35, 6, 23] })
  m.voxelScale = 1.8
  const shades = P.cloud.map((c) => m.pal(c))
  const paint = (x, y, z, nx, ny) =>
    shades[
      Math.floor(
        clamp01((ny + 1) * 0.4 + (z / 46) * 0.3 + (noise3(x / 6, y / 6, z / 6, seed) - 0.5) * 0.4) *
          3,
      )
    ]
  m.blob(35, 10, 23, 16, 8, 12, { seed, amp: 0.25, freq: 0.12, clump: 0 }, paint)
  for (let k = 0; k < 4; k++)
    m.blob(
      14 + k * 14 + rng.int(-3, 3),
      7 + rng.int(0, 3),
      23 + rng.int(-6, 6),
      10 + rng.int(0, 4),
      6,
      9,
      { seed: seed + k, amp: 0.25, freq: 0.15, clump: 0 },
      paint,
    )
  return m
}

/** Setzling (frisch gepflanzter Baum): Erdhügel, dünnes Stämmchen, ein paar Blätter in Baumfarbe */
const SAPLING_LEAVES = {
  oak: P.leafOak,
  apple: P.leafApple,
  birch: P.leafBirch,
  cherry: P.leafCherry,
  pine: P.leafPine,
}
export function sapling(kind = 'oak') {
  const seed = 2100 + [...kind].reduce((s, ch) => s + ch.charCodeAt(0), 0)
  const m = new VoxelModel(24, 30, 24, { origin: [12, 0, 12] })
  const dirt = P.dirt.map((c) => m.pal(c))
  m.ellipsoid(12, 0, 12, 6.5, 2.6, 6.5, (x, y, z) => dirt[(hash3(x, y, z, seed) * dirt.length) | 0])
  const stem =
    kind === 'birch'
      ? (x, y) => m.pal(y % 4 === 0 ? P.woodDark[0] : P.birch[0])
      : barkPainter(m, kind === 'cherry' ? P.barkCherry : P.bark, seed)
  m.capsule([12, 1, 12], [12.6, 15, 12.4], 1.3, 0.9, stem)
  const paint = leafPainter(m, SAPLING_LEAVES[kind] ?? P.leafOak, seed, { light: 0.1 })
  m.swayBase = 6
  if (kind === 'pine') {
    for (let k = 0; k < 3; k++)
      m.cylinder(12.6, 12.4, 8 + k * 5, 13 + k * 5, 6 - k * 1.8, paint, 1.2)
  } else {
    m.blob(12.6, 18, 12.4, 6, 5, 6, { seed, amp: 0.2, freq: 0.25, clump: 0.1 }, paint)
    m.blob(9, 14, 13, 3.4, 2.6, 3.4, { seed: seed + 1, amp: 0.2, freq: 0.3, clump: 0.1 }, paint)
    m.blob(16, 12, 11, 3, 2.4, 3, { seed: seed + 2, amp: 0.2, freq: 0.3, clump: 0.1 }, paint)
  }
  return m
}
