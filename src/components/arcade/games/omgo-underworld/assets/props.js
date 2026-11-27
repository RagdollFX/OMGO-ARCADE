// Props: Straßenmöbel, Vegetation und Kleinkram als VoxelModels.
//
// Jede Funktion liefert ein Modell (Ursprung = Mitte der Standfläche, +z = Blickrichtung) und seine Detailstufe:
//   base  Grundraster 1/16 m (Laternen, Bäume, Haltestellen …)
//   fine  Detailstufe 2, 1/32 m (Hydranten, Bänke, Mülleimer …)
// Props werden nur in Vierteldrehungen gedreht und auf das Raster gesetzt – sie bleiben deckungsgleich mit der Stadt.
// Laub trägt das SWAY-Flag (Wind im Shader), Leuchtmittel FLAME (nachts an, mit Bloom).
import { VoxelModel, SWAY, METAL, GLOSS, GLOW, FLAME } from '../../omgo-farm/voxel/model.js'
import { shade } from '../../omgo-farm/voxel/colors.js'
import { hash3, createRng } from '../../omgo-farm/shared/rng.js'

const leafSets = [
  ['#3f6b2f', '#4c7a35', '#5a8a3c', '#355c28'],
  ['#4a7231', '#5b833a', '#6b9142', '#3c5f2a'],
  ['#56702e', '#6a8236', '#7d9040', '#455c26'],
]

function canopy(m, cx, cy, cz, rx, ry, rz, seed, leaves) {
  const L = leaves.map((c) => m.pal(c, SWAY))
  // Farben in Büscheln (4 × 4 × 4 Voxel) statt je Voxel: lebendig, aber der Greedy Mesher kann zusammenfassen
  m.blob(
    cx,
    cy,
    cz,
    rx,
    ry,
    rz,
    { amp: 0.25, freq: 0.16, clump: 0.12, cell: 4, seed },
    (x, y, z, nx, ny) => {
      const h = hash3(Math.floor(x / 4), Math.floor(y / 4), Math.floor(z / 4), seed)
      const lit = ny > 0.45 ? 2 : ny > -0.2 ? 1 : 0
      return L[Math.min(3, lit + (h > 0.7 ? 1 : 0)) % 4]
    },
  )
}

function trunk(m, x, z, y0, y1, r0, bark, r1 = r0) {
  const B = bark.map((c) => m.pal(c))
  m.cylinder(x, z, y0, y1, r0, (xx, y) => B[(hash3(0, y >> 3, 0) * B.length) | 0], r1)
}

export const PROPS = {
  lamp(v) {
    if (v === 2) {
      // Parklaterne (klassisch, 3,6 m)
      const m = new VoxelModel(8, 60, 8, { origin: [4, 0, 4] })
      const iron = m.pal('#24262a', METAL)
      const glow = m.pal('#ffd59a', FLAME)
      m.box(2, 0, 2, 5, 3, 5, iron)
      m.box(3, 4, 3, 4, 48, 4, iron)
      m.box(2, 46, 2, 5, 47, 5, iron)
      m.box(2, 48, 2, 5, 54, 5, glow)
      m.box(1, 55, 1, 6, 56, 6, iron)
      m.box(3, 57, 3, 4, 58, 4, iron)
      return m
    }
    const wood = v === 1
    const m = new VoxelModel(10, 104, 34, { origin: [5, 0, 5] })
    const pole = wood ? m.pal('#5a4634') : m.pal('#3b3f44', METAL)
    const dark = m.pal('#25272b', METAL)
    const glow = m.pal('#ffcf8a', FLAME)
    if (!wood) m.box(3, 0, 3, 6, 4, 6, dark)
    m.box(4, 0, 4, 5, 98, 5, pole)
    if (!wood) m.box(3, 30, 3, 6, 31, 6, dark)
    // Ausleger mit leichter Steigung
    for (let z = 5; z < 28; z++)
      m.box(4, 96 + Math.floor((z - 5) / 10), z, 5, 97 + Math.floor((z - 5) / 10), z, pole)
    m.box(3, 95, 24, 6, 98, 31, dark)
    m.box(3, 94, 25, 6, 94, 30, glow)
    return m
  },

  signal() {
    const m = new VoxelModel(16, 90, 60, { origin: [8, 0, 4] })
    const pole = m.pal('#2f3236', METAL)
    const housing = m.pal('#1d1f22')
    const visor = m.pal('#141517')
    const off = [m.pal('#4a1512'), m.pal('#4a3a12'), m.pal('#12401f')]
    // Leuchten im Modell aus – die aktuelle Ampelphase zeichnet render/traffic.js als eigene Leuchtpunkte darüber
    m.box(7, 0, 3, 8, 82, 4, pole)
    m.box(6, 0, 2, 9, 3, 5, pole)
    // Ausleger über die Fahrbahn
    m.box(7, 80, 4, 8, 81, 56, pole)
    // Signalgeber am Auslegerende (blickt nach +x)
    const head = (z0, y0) => {
      m.box(8, y0, z0, 11, y0 + 15, z0 + 4, housing)
      for (let k = 0; k < 3; k++) {
        const y = y0 + 11 - k * 5
        m.box(12, y, z0 + 1, 12, y + 2, z0 + 3, off[k])
        m.box(12, y + 3, z0, 13, y + 3, z0 + 4, visor)
      }
    }
    head(50, 64)
    head(4 + 22, 64)
    // Fußgängersignal am Mast
    m.box(9, 40, 2, 11, 48, 5, housing)
    m.box(12, 41, 3, 12, 43, 4, m.pal('#3a2418'))
    return m
  },

  hydrant(v) {
    const m = new VoxelModel(16, 26, 16, { origin: [8, 0, 8] })
    const c = v === 1 ? '#d9a520' : '#b3261e'
    const body = m.pal(c, GLOSS)
    const dark = m.pal(shade(c, 0.7), GLOSS)
    const metal = m.pal('#9aa0a6', METAL)
    m.cylinder(8, 8, 0, 2, 6, dark)
    m.cylinder(8, 8, 3, 18, 4.5, body)
    m.cylinder(8, 8, 19, 20, 5.5, dark)
    m.cylinder(8, 8, 21, 23, 4, body, 2.5)
    m.box(7, 24, 7, 8, 25, 8, metal)
    m.box(1, 12, 6, 3, 15, 9, body)
    m.box(12, 12, 6, 14, 15, 9, body)
    m.box(6, 10, 12, 9, 14, 14, body)
    m.box(7, 11, 15, 8, 13, 15, metal)
    return m
  },

  bin() {
    const m = new VoxelModel(20, 32, 20, { origin: [10, 0, 10] })
    const body = m.pal('#2f4a3a', METAL)
    const dark = m.pal('#1f2f27', METAL)
    const bag = m.pal('#1a1a1c')
    m.cylinder(10, 10, 0, 1, 8, dark)
    m.cylinder(10, 10, 2, 27, 8.5, (x, y, z, t, d) =>
      y % 6 === 0 ? dark : d > 0.8 && (x + z) % 3 === 0 ? dark : body,
    )
    m.cylinder(10, 10, 28, 29, 9.5, dark)
    m.cylinder(10, 10, 27, 28, 7, bag)
    return m
  },

  bench() {
    const m = new VoxelModel(62, 30, 20, { origin: [31, 0, 10] })
    const wood = [m.pal('#7a5436'), m.pal('#8a603d'), m.pal('#6c4a30')]
    const iron = m.pal('#25272b', METAL)
    for (const x of [4, 29, 54]) {
      m.box(x, 0, 2, x + 3, 13, 4, iron)
      m.box(x, 0, 14, x + 3, 13, 16, iron)
      m.box(x, 12, 2, x + 3, 14, 16, iron)
      m.box(x, 14, 2, x + 3, 28, 4, iron)
    }
    for (let k = 0; k < 4; k++) m.box(0, 14, 4 + k * 3, 61, 15, 5 + k * 3, wood[k % 3])
    for (let k = 0; k < 3; k++) m.box(0, 18 + k * 4, 1, 61, 20 + k * 4, 2, wood[(k + 1) % 3])
    return m
  },

  newsbox(v) {
    const m = new VoxelModel(18, 36, 16, { origin: [9, 0, 8] })
    const c = ['#1f5fa8', '#b3261e', '#d9a520'][v % 3]
    const body = m.pal(c, GLOSS)
    const dark = m.pal(shade(c, 0.6))
    const glass = m.pal('#7f9fae', GLOW)
    const paper = m.pal('#e6e2d6')
    m.box(2, 0, 2, 3, 8, 3, dark)
      .box(14, 0, 2, 15, 8, 3, dark)
      .box(2, 0, 12, 3, 8, 13, dark)
      .box(14, 0, 12, 15, 8, 13, dark)
    m.box(1, 8, 1, 16, 33, 14, body)
    m.box(3, 18, 15, 14, 29, 15, glass)
    m.box(4, 19, 14, 13, 27, 14, paper)
    m.box(12, 30, 15, 14, 31, 15, dark)
    return m
  },

  tree(v) {
    const m = new VoxelModel(60, 96, 60, { origin: [30, 0, 30] })
    const grate = m.pal('#26282b', METAL)
    m.box(20, 0, 20, 39, 0, 39, (x, y, z) => ((x + z) % 2 ? grate : null))
    trunk(m, 30, 30, 0, 44, 2.6, ['#5a4232', '#4c382b', '#634a38'], 1.8)
    const r = createRng(100 + v)
    for (let k = 0; k < 3; k++) {
      const a = r() * 6.28
      m.capsule(
        [30, 36, 30],
        [30 + Math.cos(a) * 10, 52, 30 + Math.sin(a) * 10],
        1.5,
        0.8,
        m.pal('#5a4232'),
      )
    }
    canopy(m, 30, 62, 30, 22, 20, 22, 11 + v, leafSets[v % 3])
    canopy(m, 30 + (v - 1) * 6, 74, 30, 15, 13, 15, 21 + v, leafSets[v % 3])
    return m
  },

  oak(v) {
    const m = new VoxelModel(100, 128, 100, { origin: [50, 0, 50] })
    trunk(m, 50, 50, 0, 54, 5, ['#55402f', '#4a3729', '#5f4836', '#433226'], 3.2)
    const r = createRng(300 + v)
    const bark = m.pal('#4f3b2c')
    const tops = []
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * 6.28 + r()
      const e = [50 + Math.cos(a) * 26, 72 + r() * 12, 50 + Math.sin(a) * 26]
      m.capsule([50, 44, 50], e, 3, 1.4, bark)
      tops.push(e)
    }
    const leaves = leafSets[(v + 1) % 3]
    canopy(m, 50, 86, 50, 34, 26, 34, 40 + v, leaves)
    for (const [x, y, z] of tops) canopy(m, x, y + 8, z, 18, 15, 18, 60 + Math.round(x), leaves)
    return m
  },

  pine(v) {
    const m = new VoxelModel(64, 124, 64, { origin: [32, 0, 32] })
    trunk(m, 32, 32, 0, 60, 3, ['#4f3a2b', '#5a4331'], 1.5)
    const L = ['#2c4a2c', '#335533', '#3b5f38', '#264126'].map((c) => m.pal(c, SWAY))
    const tiers = 6 + (v % 2)
    for (let k = 0; k < tiers; k++) {
      const y0 = 22 + k * 15
      const r = 26 - k * 3.6
      for (let y = y0; y < y0 + 20; y++) {
        const t = (y - y0) / 20
        const rr = r * (1 - t) + 1
        for (let x = Math.floor(32 - rr); x <= 32 + rr; x++)
          for (let z = Math.floor(32 - rr); z <= 32 + rr; z++) {
            const d = Math.hypot(x + 0.5 - 32, z + 0.5 - 32)
            if (d <= rr - hash3(x >> 1, y >> 1, z >> 1, 7) * 2)
              m.set(x, y, z, L[Math.floor(hash3(x >> 2, y >> 2, z >> 2, v) * 4)])
          }
      }
    }
    return m
  },

  palm(v) {
    const m = new VoxelModel(70, 120, 70, { origin: [35, 0, 35] })
    const B = [m.pal('#8a7458'), m.pal('#7a6650'), m.pal('#9a8466')]
    const lean = (v - 1) * 0.12
    let x = 35
    let z = 35
    for (let y = 0; y < 96; y += 2) {
      x += lean + Math.sin(y * 0.03) * 0.15
      m.cylinder(x, z, y, y + 1, y < 8 ? 3 : 2.2, B[((y / 2) % 3) | 0])
    }
    const F = ['#4f7a2e', '#5f8a34', '#3e6326'].map((c) => m.pal(c, SWAY))
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.28 + v
      let px = x
      let pz = z
      let py = 96
      for (let s = 0; s < 22; s++) {
        px += Math.cos(a) * 1.4
        pz += Math.sin(a) * 1.4
        py += s < 8 ? 0.6 : -0.9
        m.sphere(px, py, pz, s < 16 ? 1.6 : 1.1, F[(s + k) % 3])
      }
    }
    m.sphere(x, 95, z, 3, m.pal('#6b5030'))
    return m
  },

  busstop() {
    const m = new VoxelModel(62, 44, 26, { origin: [31, 0, 13] })
    const frame = m.pal('#3a3f45', METAL)
    const glass = m.pal('#8fa8b4', GLOW)
    const roof = m.pal('#d7d9db', METAL)
    const ad = m.pal('#ffe2b8', FLAME)
    const seat = m.pal('#5f6a72', METAL)
    for (const x of [1, 60]) for (const z of [1, 23]) m.box(x, 0, z, x + 1, 38, z + 1, frame)
    m.box(0, 39, 0, 61, 41, 25, roof)
    m.box(2, 4, 1, 59, 37, 1, glass)
    m.box(0, 4, 2, 0, 37, 22, glass)
    m.box(61, 4, 2, 61, 37, 22, ad)
    m.box(6, 8, 4, 50, 9, 9, seat)
    m.box(6, 0, 4, 7, 8, 5, frame).box(49, 0, 4, 50, 8, 5, frame)
    return m
  },

  dumpster(v) {
    const m = new VoxelModel(66, 44, 38, { origin: [33, 0, 19] })
    const c = ['#2f5d3f', '#2d4f7a', '#7a3f2a'][v % 3]
    const body = m.pal(c, METAL)
    const dark = m.pal(shade(c, 0.65), METAL)
    const lid = m.pal('#1c1d1f')
    const wheel = m.pal('#111')
    m.box(4, 0, 4, 7, 3, 7, wheel)
      .box(58, 0, 4, 61, 3, 7, wheel)
      .box(4, 0, 30, 7, 3, 33, wheel)
      .box(58, 0, 30, 61, 3, 33, wheel)
    m.box(2, 4, 2, 63, 38, 35, (x, y, z) => (y % 8 === 0 || x === 2 || x === 63 ? dark : body))
    for (let z = 0; z <= 37; z++)
      m.box(1, 39 + Math.floor(z / 14), z, 64, 39 + Math.floor(z / 14), z, lid)
    m.box(0, 26, 6, 1, 28, 31, dark).box(64, 26, 6, 65, 28, 31, dark)
    return m
  },

  barrel(v) {
    const m = new VoxelModel(22, 30, 22, { origin: [11, 0, 11] })
    const c = ['#2d5b8a', '#9b3b2a', '#6f5a3a'][v % 3]
    const body = m.pal(c, METAL)
    const rib = m.pal(shade(c, 0.7), METAL)
    m.cylinder(11, 11, 0, 28, 9.5, (x, y) => (y % 9 === 2 ? rib : body))
    m.cylinder(11, 11, 28, 28, 8, rib)
    return m
  },

  pallet(v) {
    const m = new VoxelModel(40, 40, 40, { origin: [20, 0, 20] })
    const wood = [m.pal('#a3865e'), m.pal('#94784f')]
    for (const x of [0, 18, 36]) m.box(x, 0, 0, x + 3, 2, 39, wood[1])
    for (let z = 0; z < 40; z += 6) m.box(0, 3, z, 39, 3, z + 3, wood[0])
    if (v > 0) {
      const box = [m.pal('#b08a5a'), m.pal('#9c7a4e'), m.pal('#c29a68')]
      m.box(
        2,
        4,
        2,
        37,
        4 + v * 12,
        37,
        (x, y, z) => box[(Math.floor(x / 12) + Math.floor(y / 12) + Math.floor(z / 12)) % 3],
      )
    }
    return m
  },

  mailbox() {
    const m = new VoxelModel(10, 40, 18, { origin: [5, 0, 9] })
    const post = m.pal('#6b5440')
    const box = m.pal('#2f3134', METAL)
    const flag = m.pal('#c0281f')
    m.box(4, 0, 8, 5, 30, 9, post)
    m.box(1, 30, 1, 8, 36, 16, box)
    m.box(2, 37, 2, 7, 37, 15, box)
    m.box(9, 32, 6, 9, 38, 7, flag)
    return m
  },

  hoop() {
    const m = new VoxelModel(32, 64, 30, { origin: [16, 0, 4] })
    const pole = m.pal('#3b3f44', METAL)
    const board = m.pal('#e8e6e0')
    const red = m.pal('#c0281f')
    const rim = m.pal('#e0602a', METAL)
    m.box(15, 0, 3, 16, 50, 4, pole)
    m.box(15, 48, 4, 16, 49, 14, pole)
    m.box(4, 44, 14, 27, 58, 15, board)
    m.box(12, 46, 16, 19, 46, 16, red)
      .box(12, 46, 16, 12, 51, 16, red)
      .box(19, 46, 16, 19, 51, 16, red)
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * 6.28
      m.set(Math.round(15.5 + Math.cos(ang) * 4), 46, Math.round(20 + Math.sin(ang) * 4), rim)
    }
    return m
  },

  planter(v) {
    const m = new VoxelModel(26, 40, 26, { origin: [13, 0, 13] })
    const con = m.pal('#9c968c')
    const soil = m.pal('#3f3326')
    m.box(1, 0, 1, 24, 9, 24, (x, y, z) =>
      x > 2 && x < 23 && z > 2 && z < 23 && y > 7 ? null : con,
    )
    m.box(3, 7, 3, 22, 7, 22, soil)
    if (v === 1) canopy(m, 13, 20, 13, 10, 9, 10, 5, leafSets[1])
    else {
      trunk(m, 13, 13, 8, 22, 1, ['#5a4232'], 1)
      canopy(m, 13, 28, 13, 9, 8, 9, 9, leafSets[0])
    }
    return m
  },

  bollard() {
    const m = new VoxelModel(10, 22, 10, { origin: [5, 0, 5] })
    const iron = m.pal('#1f2124', METAL)
    m.cylinder(5, 5, 0, 16, 3.5, iron)
    m.cylinder(5, 5, 16, 19, 4.5, iron, 2)
    return m
  },

  phone() {
    const m = new VoxelModel(16, 38, 16, { origin: [8, 0, 8] })
    const frame = m.pal('#2d4f7a', METAL)
    const glass = m.pal('#8fa8b4', GLOW)
    const sign = m.pal('#cfe6ff', FLAME)
    for (const x of [1, 14]) for (const z of [1, 14]) m.box(x, 0, z, x + 1, 33, z + 1, frame)
    m.box(1, 33, 1, 15, 34, 15, frame)
    m.box(2, 35, 2, 13, 36, 13, sign)
    m.box(1, 37, 1, 15, 37, 15, frame)
    m.box(3, 4, 1, 12, 30, 1, glass).box(1, 4, 3, 1, 30, 12, glass).box(14, 4, 3, 14, 30, 12, glass)
    m.box(5, 14, 13, 10, 24, 15, m.pal('#2a2c30'))
    return m
  },

  crate() {
    const m = new VoxelModel(36, 36, 36, { origin: [18, 0, 18] })
    const w = [m.pal('#9a7a52'), m.pal('#86683f'), m.pal('#a88a60')]
    m.box(0, 0, 0, 35, 35, 35, (x, y, z) => {
      const edge = (x < 3 || x > 32) + (y < 3 || y > 32) + (z < 3 || z > 32)
      return edge >= 2 ? w[1] : w[(Math.floor(y / 6) + (x > z ? 1 : 0)) % 2 ? 0 : 2]
    })
    return m
  },
}

/**
 * Detailstufe je Prop. 'coarse' = 1/8 m (2 × Grundraster) für Baumkronen: eine unruhige Laubhülle besteht bei
 * 1/16 m aus zehntausenden Flächen; halbiert bleibt die Form erhalten und die Kosten sinken auf ein Viertel.
 */
export const PROP_SCALE = {
  lamp: 'base',
  signal: 'base',
  tree: 'coarse',
  oak: 'coarse',
  pine: 'coarse',
  palm: 'coarse',
  busstop: 'base',
  hoop: 'base',
  planter: 'base',
  phone: 'base',
}

/** Leuchtmittel, die auch tagsüber an sind (Ampeln) */
export const ALWAYS_ON = new Set(['signal'])

/** Anzahl Varianten */
export const PROP_VARIANTS = {
  lamp: 3,
  signal: 2,
  hydrant: 2,
  newsbox: 3,
  tree: 3,
  oak: 3,
  pine: 2,
  palm: 3,
  dumpster: 3,
  barrel: 3,
  pallet: 3,
  planter: 2,
}

/**
 * Modell auf das doppelte Raster verkleinern: je 2 × 2 × 2 Block die häufigste Farbe, wenn mindestens
 * minFill Voxel gefüllt sind (dünne Stämme bleiben erhalten). Ursprung wird mitskaliert.
 */
export function downsample(m, minFill = 2) {
  const sx = Math.ceil(m.sx / 2)
  const sy = Math.ceil(m.sy / 2)
  const sz = Math.ceil(m.sz / 2)
  const out = new VoxelModel(sx, sy, sz, { origin: m.origin.map((v) => v / 2) })
  out.palette = m.palette.map((p) => (p ? { ...p } : null))
  out.paletteKey = new Map(m.paletteKey)
  const count = new Map()
  for (let z = 0; z < sz; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        count.clear()
        let filled = 0
        for (let k = 0; k < 8; k++) {
          const c = m.get(x * 2 + (k & 1), y * 2 + ((k >> 1) & 1), z * 2 + (k >> 2))
          if (!c) continue
          filled++
          count.set(c, (count.get(c) ?? 0) + 1)
        }
        if (filled < minFill) continue
        let best = 0
        let bn = 0
        for (const [c, n] of count) if (n > bn) [best, bn] = [c, n]
        out.data[x + sx * (y + sy * z)] = best
      }
  return out
}
