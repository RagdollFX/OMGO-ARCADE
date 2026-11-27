// Kleine Voxel-Modelle für Gegenstände (Inventar-Icons, Ernte-Anzeige über Tieren) und Effekte.
import { VoxelModel, FLAME } from '../voxel/model.js'
import { createRng, hash3 } from '../shared/rng.js'
import { CROPS } from '../shared/crops.js'
import { P } from './palette.js'
import { ARTISAN_IDS, artisanModel } from './machines.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))
const icon = (s = 24) => new VoxelModel(s, s, s, { origin: [s / 2, 0, s / 2] })

function carrot() {
  // quer zur Icon-Blickrichtung, damit man die ganze Rübe sieht
  const m = icon()
  const o = pals(m, P.orange)
  m.capsule(
    [3, 5, 17],
    [18, 9, 7],
    1,
    3.8,
    (x, y, z, t) => o[(Math.round(t * 14) % 3 === 0 ? 0 : 1) + (y > 8 ? 1 : 0)],
  )
  const g = pals(m, P.green)
  for (const [dx, dy, dz] of [
    [3, 8, -2],
    [4, 6, 1],
    [1, 9, 0],
    [5, 4, -3],
    [2, 7, 2],
  ])
    m.line([19, 10, 7], [19 + dx, 10 + dy, 7 + dz], g[((dx + dz + 3) % 3) + 1])
  return m
}
function potato() {
  const m = icon()
  const s = pals(m, ['#c08a52', '#cf9a5f', '#dcab70'])
  m.blob(12, 6, 12, 8, 6, 6.5, { seed: 3, amp: 0.1, freq: 0.3, clump: 0 }, (x, y, z, nx, ny) =>
    hash3(x, y, z, 1) < 0.05 ? m.pal('#8a5e36') : s[ny > 0.3 ? 2 : 1],
  )
  return m
}
function wheatBundle() {
  const m = icon()
  const g = pals(m, P.straw)
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2
    const x = 12 + Math.cos(a) * 1.8
    const z = 12 + Math.sin(a) * 1.8
    m.line([x, 0, z], [x + Math.cos(a) * 4, 16, z + Math.sin(a) * 4], g[k % 3])
    for (let y = 16; y < 21; y++)
      m.set(
        Math.round(x + Math.cos(a) * 4.5),
        y,
        Math.round(z + Math.sin(a) * 4.5),
        g[(y + k) % 2 ? 1 : 2],
      )
  }
  m.cylinder(12, 12, 6, 8, 3, m.pal('#c9433f'))
  return m
}
function strawberry() {
  const m = icon()
  const r = pals(m, P.red)
  const seed = m.pal('#ffe28a')
  // unten spitz zulaufend
  m.ellipsoid(12, 8, 12, 7, 8, 7, (x, y, z, nx, ny, nz) =>
    ny < 0 && Math.hypot(nx, nz) > 1 + ny * 0.55
      ? null
      : hash3(x, y, z, 2) < 0.08
        ? seed
        : r[ny > 0.3 ? 2 : 1],
  )
  const g = pals(m, P.green)
  for (const [dx, dz] of [
    [4, 0],
    [-4, 0],
    [0, 4],
    [0, -4],
    [3, 3],
    [-3, -3],
  ])
    m.line([12, 15, 12], [12 + dx, 15, 12 + dz], g[2])
  m.box(12, 16, 12, 12, 18, 12, g[1])
  return m
}
function pumpkin() {
  const m = icon()
  const o = pals(m, P.orange)
  m.ellipsoid(
    12,
    7,
    12,
    10,
    7.5,
    9,
    (x, y, z) => o[Math.cos(Math.atan2(z - 12, x - 12) * 8) > 0.5 ? 0 : y > 9 ? 2 : 1],
  )
  m.box(12, 14, 12, 13, 17, 12, m.pal('#6b7a34'))
  return m
}
function sunflower() {
  const m = icon()
  const y = pals(m, P.yellow)
  const b = pals(m, ['#6b4226', '#7f5230'])
  for (let x = 0; x < 24; x++)
    for (let yy = 0; yy < 24; yy++) {
      const r = Math.hypot(x - 11.5, yy - 11.5)
      const a = Math.atan2(yy - 11.5, x - 11.5)
      if (r < 4.5) m.set(x, yy, 12, b[(x + yy) % 2]).set(x, yy, 13, b[1])
      else if (r < 10 + Math.cos(a * 12) * 1.5) m.set(x, yy, 12, y[r > 8 ? 2 : 1])
    }
  return m
}
function tomato() {
  const m = icon()
  const r = pals(m, P.red)
  m.ellipsoid(
    12,
    8,
    12,
    8,
    7,
    8,
    (x, y, z, nx, ny, nz) => r[nx + nz > 0.7 && ny > 0.2 ? 2 : ny > -0.3 ? 1 : 0],
  )
  const g = m.pal(P.green[1])
  for (const [dx, dz] of [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ])
    m.set(12 + dx, 15, 12 + dz, g)
  m.box(12, 15, 12, 12, 17, 12, g)
  return m
}
function egg() {
  const m = icon()
  const c = pals(m, ['#f2e4cf', '#f8eedd', '#fff8ec'])
  m.ellipsoid(12, 8.5, 12, 6, 8.5, 6, (x, y, z, nx, ny) => c[ny > 0.3 ? 2 : 1])
  return m
}
function milk() {
  const m = icon()
  const glass = pals(m, ['#f4f6f8', '#ffffff'])
  m.cylinder(12, 12, 0, 13, 6, (x, y, z) =>
    y === 6 || y === 7 ? m.pal('#7cb3ee') : glass[(x + z) % 3 === 0 ? 1 : 0],
  )
  m.cylinder(12, 12, 14, 17, 3.5, glass[0])
  m.cylinder(12, 12, 18, 19, 4, m.pal('#e0574f'))
  return m
}
function wool() {
  const m = icon()
  const c = pals(m, P.wool)
  m.sphere(
    12,
    9,
    12,
    8.5,
    (x, y, z) =>
      c[(Math.floor((x + y * 0.6) / 2.2) % 2 ? 1 : 2) + (hash3(x, y, z) < 0.15 ? -1 : 0)],
  )
  m.line([18, 3, 18], [22, 0, 21], c[0])
  return m
}
function wood() {
  const m = icon()
  const bark = pals(m, P.bark)
  const ring = [m.pal('#dcb582'), m.pal('#c8995f')]
  for (const [cy, cz] of [
    [3.5, 7],
    [3.5, 16],
    [10.5, 11.5],
  ])
    m.cylinderAxis('x', 3, 20, cy, cz, 3.6, (x, y, z, t, d) =>
      x === 20 ? ring[d < 0.5 ? 0 : 1] : bark[(hash3(x, y, z) * 4) | 0],
    )
  return m
}
function stone() {
  const m = icon()
  const s = pals(m, P.stone)
  m.blob(
    12,
    6,
    12,
    8.5,
    6.5,
    7.5,
    { seed: 5, amp: 0.18, freq: 0.25, clump: 0.05 },
    (x, y, z, nx, ny) =>
      s[Math.min(4, Math.floor((ny + 1) * 2 + hash3(x >> 1, y >> 1, z >> 1) * 1.4))],
  )
  return m
}
function fiber() {
  const m = icon()
  const g = pals(m, ['#9db56a', '#b6c97a', '#cdd98c'])
  for (let k = 0; k < 10; k++) m.line([5 + k, 2, 8 + (k % 3)], [9 + k, 16, 14 - (k % 4)], g[k % 3])
  m.box(8, 7, 7, 16, 8, 14, m.pal('#c9a674'))
  return m
}
function apple() {
  const m = icon()
  const r = pals(m, P.red)
  m.sphere(
    12,
    8,
    12,
    7.5,
    (x, y, z, nx, ny, nz) => r[ny > 0.3 && nx + nz > 0.2 ? 2 : ny > -0.4 ? 1 : 0],
  )
  m.box(12, 15, 12, 12, 18, 12, m.pal('#6b4a36'))
  m.ellipsoid(14.5, 17, 12, 2.4, 1, 1.4, m.pal(P.green[2]))
  return m
}
function mushroomItem() {
  const m = icon()
  m.cylinder(12, 12, 0, 9, 3, m.pal('#f6ead6'))
  m.ellipsoid(12, 10, 12, 9, 7, 9, (x, y, z, nx, ny) =>
    ny < 0
      ? null
      : hash3(x >> 1, y >> 1, z >> 1, 3) < 0.15
        ? m.pal('#fff8ee')
        : m.pal(ny > 0.6 ? '#e85d50' : '#d9473f'),
  )
  return m
}
function hay() {
  const m = icon()
  const s = pals(m, P.straw)
  m.box(3, 0, 5, 20, 12, 18, (x, y, z) =>
    x === 7 || x === 16 ? m.pal('#b98a3c') : s[(hash3(x, y, z) * 4) | 0],
  )
  return m
}
function seedBag(cropId) {
  const m = icon()
  const sack = pals(m, ['#d9b98a', '#e6c79a', '#c9a674'])
  m.ellipsoid(
    12,
    8,
    12,
    8,
    8.5,
    6.5,
    (x, y, z, nx, ny) => sack[ny > 0.3 ? 1 : (x + y) % 5 === 0 ? 2 : 0],
  )
  m.box(9, 15, 9, 15, 18, 15, sack[2])
  m.box(8, 15, 8, 16, 15, 16, m.pal('#a0523d'))
  const col = {
    carrot: P.orange[1],
    potato: '#c99a5e',
    wheat: P.straw[1],
    strawberry: P.red[1],
    tomato: P.red[2],
    sunflower: P.yellow[1],
    pumpkin: P.orange[0],
  }[cropId]
  const c = m.pal(col)
  const leaf = m.pal(P.green[2])
  for (let x = 9; x <= 15; x++)
    for (let y = 5; y <= 11; y++)
      if (Math.hypot(x - 12, y - 8) < 3.4) m.set(x, y, m.front(x, y) + 1, c)
  m.set(12, 12, m.front(12, 12) + 1, leaf).set(13, 12, m.front(13, 12) + 1, leaf)
  return m
}

const ITEM_MODELS = {
  carrot,
  potato,
  wheat: wheatBundle,
  strawberry,
  pumpkin,
  sunflower,
  tomato,
  egg,
  milk,
  wool,
  wood,
  stone,
  fiber,
  apple,
  mushroom: mushroomItem,
  hay,
  ...Object.fromEntries(ARTISAN_IDS.map((id) => [id, () => artisanModel(id)])),
}

/** item:<id> oder item:seed:<crop> */
export function itemModel(id, arg) {
  if (id === 'seed') return seedBag(arg)
  const b = ITEM_MODELS[id]
  if (!b) throw new Error(`Kein Item-Modell für ${id}`)
  return b()
}

export const ITEM_MODEL_KEYS = [
  ...Object.keys(ITEM_MODELS).map((k) => `item:${k}`),
  ...Object.keys(CROPS).map((c) => `item:seed:${c}`),
]

// ---------- Effekte ----------
export function heart() {
  const m = new VoxelModel(9, 8, 3, { origin: [4.5, 0, 1.5] })
  const c = [m.pal('#ff6f91', FLAME), m.pal('#ff9ab3', FLAME)]
  const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
  rows.forEach((r, k) =>
    [...r].forEach(
      (ch, x) =>
        ch === '#' && m.box(x + 1, 6 - k, 1, x + 1, 6 - k, 1, k < 2 && x < 3 ? c[1] : c[0]),
    ),
  )
  return m
}

export function sleepZ() {
  const m = new VoxelModel(7, 7, 2, { origin: [3.5, 0, 1] })
  const c = m.pal('#dfe8ff', FLAME)
  const rows = ['#####', '...#.', '..#..', '.#...', '#####']
  rows.forEach((r, k) => [...r].forEach((ch, x) => ch === '#' && m.set(x + 1, 5 - k, 1, c)))
  return m
}

export function butterfly(v = 0) {
  const cols = [
    [P.pink[1], P.pink[2]],
    [P.yellow[1], '#fff2b0'],
    [P.blue[1], P.blue[2]],
    ['#fffaf3', '#ffe0ec'],
  ][v % 4]
  const wing = (side) => {
    const m = new VoxelModel(6, 1, 7, { origin: [side < 0 ? 6 : 0, 0, 3.5] })
    const a = m.pal(cols[0])
    const b = m.pal(cols[1])
    const dot = m.pal('#3a3440')
    const rows = ['.##...', '####..', '#####.', '###...', '####..', '.###..', '..#...']
    rows.forEach((r, z) =>
      [...r].forEach((ch, k) => {
        if (ch !== '#') return
        const x = side < 0 ? 5 - k : k
        m.set(x, 0, z, k === 2 && z === 2 ? dot : z < 3 ? a : b)
      }),
    )
    return m
  }
  const body = new VoxelModel(1, 1, 6, { origin: [0.5, 0, 3] })
  body.box(0, 0, 0, 0, 0, 5, body.pal('#3a3440'))
  return {
    parts: {
      body: { model: body, pos: [0, 0, 0] },
      wingL: { model: wing(-1), pos: [-0.5, 0, 0] },
      wingR: { model: wing(1), pos: [0.5, 0, 0] },
    },
  }
}

export function bird() {
  const body = new VoxelModel(4, 4, 8, { origin: [2, 0, 4] })
  const c = body.pal('#5b5466')
  body.box(1, 0, 1, 2, 2, 7, c)
  body.box(1, 1, 7, 2, 2, 7, body.pal('#f2a33c'))
  const wing = (side) => {
    const m = new VoxelModel(7, 1, 4, { origin: [side < 0 ? 7 : 0, 0, 2] })
    m.box(0, 0, 0, 6, 0, 3, (x, y, z) =>
      (side < 0 ? 6 - x : x) > 4 && z === 0 ? null : m.pal('#6c6478'),
    )
    return m
  }
  return {
    parts: {
      body: { model: body, pos: [0, 0, 0] },
      wingL: { model: wing(-1), pos: [-1, 2, 0] },
      wingR: { model: wing(1), pos: [1, 2, 0] },
    },
  }
}

/** Lilienblatt für den Teich */
export function lilyPad(v = 0) {
  const m = new VoxelModel(14, 3, 14, { origin: [7, 0, 7] })
  const g = pals(m, ['#5fa86a', '#6fb876', '#80c884'])
  const rng = createRng(40 + v)
  const notch = rng() * Math.PI * 2
  for (let x = 0; x < 14; x++)
    for (let z = 0; z < 14; z++) {
      const dx = x - 6.5
      const dz = z - 6.5
      const a = Math.atan2(dz, dx)
      if (
        Math.hypot(dx, dz) > 6 ||
        Math.abs(((a - notch + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.3
      )
        continue
      m.set(x, 0, z, g[(hash3(x, 0, z) * 3) | 0])
    }
  if (v % 2 === 0) {
    const p = pals(m, ['#fbc7d8', '#fff0f5'])
    m.box(6, 1, 6, 7, 1, 7, p[0])
    m.set(6, 2, 6, p[1]).set(7, 2, 7, p[1])
  }
  return m
}
