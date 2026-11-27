// Tiere als Rigs (Körper, Kopf, Beine mit Drehpunkten) für kleine Idle-, Lauf- und Fressanimationen.
// Blickrichtung +z. Rig-Format wie beim Farmer (assets/characters.js).
import { VoxelModel } from '../voxel/model.js'
import { hash3, noise3 } from '../shared/rng.js'
import { P } from './palette.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))

// ---------- Huhn ----------
export function chicken(v = 0) {
  const feather =
    v % 2
      ? ['#c27c48', '#d18c55', '#de9d66', '#a9683b']
      : ['#f1ebe0', '#f8f3ea', '#fffdf7', '#e2d9ca']
  const body = new VoxelModel(18, 18, 22, { origin: [9, 0, 11] })
  const f = pals(body, feather)
  body.ellipsoid(9, 7, 11, 6.5, 6, 8, (x, y, z, nx, ny) => f[ny > 0.4 ? 2 : ny < -0.5 ? 3 : 1])
  // Flügel
  for (const s of [-1, 1])
    body.ellipsoid(9 + s * 6, 7, 10, 1.6, 3.6, 5.5, (x, y, z, nx, ny) => f[ny > 0.3 ? 1 : 0])
  // Schwanzfedern
  body.ellipsoid(9, 12, 3.5, 3.5, 5, 2.5, (x, y, z, nx, ny) => f[ny > 0 ? 2 : 0])
  body.box(8, 15, 2, 10, 16, 4, f[3])
  const headM = new VoxelModel(10, 14, 12, { origin: [5, 0, 4] })
  const hf = pals(headM, feather)
  headM.ellipsoid(5, 6, 5, 3.6, 4.2, 3.6, (x, y, z, nx, ny) => hf[ny > 0.3 ? 2 : 1])
  headM.box(4, 3, 4, 5, 4, 5, hf[1])
  const red = headM.pal('#e0574f')
  const beak = headM.pal('#f5b942')
  headM.box(4, 10, 3, 5, 11, 7, red)
  headM.box(4, 12, 4, 5, 12, 6, red)
  headM.box(4, 6, 8, 5, 7, 9, beak)
  headM.box(4, 4, 8, 5, 5, 8, red)
  const eye = headM.pal('#1f1a1d')
  headM.set(1, 7, 6, eye).set(8, 7, 6, eye)
  const legM = () => {
    const l = new VoxelModel(5, 6, 6, { origin: [2.5, 6, 2.5] })
    const o = l.pal('#f2a33c')
    l.box(2, 1, 2, 2, 5, 2, o)
    l.box(1, 0, 1, 3, 0, 4, o)
    return l
  }
  return {
    parts: {
      body: { model: body, pos: [0, 5, 0] },
      head: { model: headM, pos: [0, 15, 5] },
      legL: { model: legM(), pos: [-2.5, 6, 0] },
      legR: { model: legM(), pos: [2.5, 6, 0] },
    },
  }
}

// ---------- Kuh ----------
export function cow() {
  const body = new VoxelModel(24, 22, 38, { origin: [12, 0, 19] })
  const white = pals(body, ['#f4f0ea', '#fbf8f3', '#e8e2d8'])
  const spot = pals(body, ['#3d3534', '#4a403e'])
  const spotted = (x, y, z) => noise3(x / 5, y / 5, z / 5, 21) > 0.62
  body.box(2, 2, 3, 21, 19, 34, (x, y, z) => {
    const ex = Math.min(x - 2, 21 - x)
    const ey = Math.min(y - 2, 19 - y)
    const ez = Math.min(z - 3, 34 - z)
    if (ex + ey < 3 || ex + ez < 3 || ey + ez < 3) return null
    if (spotted(x, y, z)) return spot[(hash3(x, y, z) * 2) | 0]
    return white[ey <= 1 && y < 10 ? 2 : (x + z) % 7 === 0 ? 1 : 0]
  })
  const pink = pals(body, ['#f2a7b0', '#f7bcc3'])
  body.ellipsoid(12, 2, 10, 4, 2.4, 4, pink[0])
  for (const [x, z] of [
    [10, 8],
    [14, 8],
    [10, 12],
    [14, 12],
  ])
    body.box(x, 0, z, x, 0, z, pink[1])
  // Schwanz
  body.line([12, 17, 3], [12, 7, 1], spot[0])
  body.box(11, 5, 0, 13, 7, 2, spot[1])
  const headM = new VoxelModel(22, 22, 18, { origin: [11, 0, 3] })
  const hw = pals(headM, ['#f4f0ea', '#fbf8f3'])
  const hs = headM.pal('#3d3534')
  headM.box(5, 2, 2, 16, 14, 12, (x, y, z) => {
    const ex = Math.min(x - 5, 16 - x)
    const ey = Math.min(y - 2, 14 - y)
    if (ex + ey < 2) return null
    return x < 9 && y > 7 ? hs : hw[(x + y) % 5 === 0 ? 1 : 0]
  })
  const snout = pals(headM, ['#f2a7b0', '#f7bcc3', '#d98a94'])
  headM.box(5, 1, 12, 16, 7, 16, (x, y, z) => {
    const ex = Math.min(x - 5, 16 - x)
    if (ex === 0 && (y === 1 || y === 7)) return null
    if (z === 16 && y === 4 && (x === 8 || x === 13)) return snout[2]
    return snout[y > 5 ? 1 : 0]
  })
  const eye = headM.pal('#1f1a1d')
  const shine = headM.pal('#ffffff')
  for (const x of [6, 15]) {
    headM.box(x, 9, 12, x, 11, 12, eye)
    headM.set(x, 11, 12, shine)
  }
  // Hörner und Ohren
  const horn = pals(headM, ['#efe3c4', '#d9c9a0'])
  for (const s of [-1, 1]) {
    const x = s < 0 ? 5 : 16
    headM.box(x + s * 1, 13, 5, x + s * 2, 14, 6, horn[1])
    headM.box(x + s * 2, 15, 5, x + s * 2, 16, 6, horn[0])
    headM.box(x + s * 1, 10, 3, x + s * 4, 11, 5, hw[0])
    headM.box(x + s * 3, 10, 4, x + s * 3, 10, 4, snout[0])
  }
  const legM = () => {
    const l = new VoxelModel(5, 13, 5, { origin: [2.5, 13, 2.5] })
    const w = l.pal('#f4f0ea')
    const hoof = l.pal('#4a3a34')
    l.box(0, 2, 0, 4, 12, 4, w)
    l.box(0, 0, 0, 4, 1, 4, hoof)
    return l
  }
  return {
    parts: {
      body: { model: body, pos: [0, 11, 0] },
      head: { model: headM, pos: [0, 21, 14] },
      legFL: { model: legM(), pos: [-6.5, 13, 10] },
      legFR: { model: legM(), pos: [6.5, 13, 10] },
      legBL: { model: legM(), pos: [-6.5, 13, -10] },
      legBR: { model: legM(), pos: [6.5, 13, -10] },
    },
  }
}

// ---------- Schaf ----------
export function sheep() {
  const body = new VoxelModel(28, 24, 34, { origin: [14, 0, 17] })
  const wool = pals(body, P.wool)
  body.blob(
    14,
    11,
    17,
    11,
    9.5,
    14,
    { seed: 31, amp: 0.12, freq: 0.3, clump: 0.14, cell: 3 },
    (x, y, z, nx, ny) =>
      wool[Math.min(3, Math.floor((ny + 1) * 1.3 + hash3(x >> 1, y >> 1, z >> 1, 2) * 1.2))],
  )
  const headM = new VoxelModel(18, 18, 16, { origin: [9, 0, 3] })
  const face = pals(headM, ['#4a4044', '#574c50', '#3c3438'])
  headM.box(5, 1, 3, 12, 10, 12, (x, y, z) => {
    const ex = Math.min(x - 5, 12 - x)
    const ey = Math.min(y - 1, 10 - y)
    if (ex + ey < 2) return null
    return face[(x + y) % 4 === 0 ? 1 : 0]
  })
  const hw = pals(headM, P.wool)
  headM.blob(
    8.5,
    11,
    7,
    5,
    3.4,
    5,
    { seed: 7, amp: 0.15, freq: 0.4, clump: 0.2, cell: 2 },
    (x, y, z) => hw[(hash3(x, y, z) * 3) | 0],
  )
  const eye = headM.pal('#f2ece4')
  const pupil = headM.pal('#1a1517')
  for (const x of [6, 11]) headM.set(x, 7, 12, eye).set(x, 6, 12, pupil)
  headM.box(8, 3, 12, 9, 3, 12, headM.pal('#2c2427'))
  for (const s of [-1, 1]) headM.box(s < 0 ? 1 : 13, 7, 6, s < 0 ? 4 : 16, 8, 8, face[2])
  const legM = () => {
    const l = new VoxelModel(4, 10, 4, { origin: [2, 10, 2] })
    l.box(0, 0, 0, 3, 9, 3, (x, y) => l.pal(y < 2 ? '#2c2427' : '#4a4044'))
    return l
  }
  return {
    parts: {
      body: { model: body, pos: [0, 7, 0] },
      head: { model: headM, pos: [0, 15, 13] },
      legFL: { model: legM(), pos: [-6, 10, 9] },
      legFR: { model: legM(), pos: [6, 10, 9] },
      legBL: { model: legM(), pos: [-6, 10, -9] },
      legBR: { model: legM(), pos: [6, 10, -9] },
    },
  }
}
