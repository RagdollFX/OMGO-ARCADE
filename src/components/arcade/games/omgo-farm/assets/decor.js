// Dekorationen (je ein Feld): Bank, Laterne, Blumenkübel, Kiste, Fass, Vogelscheuche, Zaun, Pflasterweg.
import { VoxelModel, FLAME, SWAY } from '../voxel/model.js'
import { createRng, hash2, hash3, noise3 } from '../shared/rng.js'
import { VOXEL } from '../shared/config.js'
import { P } from './palette.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))

export function bench() {
  const m = new VoxelModel(32, 24, 32, { origin: [16, 0, 16] })
  const wood = pals(m, P.wood)
  const iron = m.pal('#4b4247')
  // Beine (Gusseisen)
  for (const x of [4, 26]) {
    m.box(x, 0, 10, x + 1, 9, 11, iron)
    m.box(x, 0, 20, x + 1, 9, 21, iron)
    m.box(x, 9, 10, x + 1, 9, 21, iron)
    m.box(x, 10, 10, x + 1, 20, 11, iron)
  }
  // Sitzbretter
  for (let k = 0; k < 4; k++)
    m.box(
      2,
      9 + (k === 3 ? 0 : 0),
      12 + k * 3,
      29,
      10,
      13 + k * 3,
      (x) => wood[(k + (x % 11 === 0 ? 1 : 2)) % 5],
    )
  // Lehne
  for (let k = 0; k < 3; k++)
    m.box(2, 13 + k * 3, 10, 29, 14 + k * 3, 10, (x) => wood[(k + 2 + (x % 13 === 0 ? 1 : 0)) % 5])
  m.box(1, 9, 25, 3, 12, 26, iron)
  m.box(28, 9, 25, 30, 12, 26, iron)
  return m
}

export function lantern() {
  const m = new VoxelModel(16, 40, 16, { origin: [8, 0, 8] })
  const metal = m.pal('#3d3436')
  const metal2 = m.pal('#544a4c')
  const flame = m.pal('#ffd27a', FLAME)
  const flame2 = m.pal('#fff0c2', FLAME)
  m.box(5, 0, 5, 10, 1, 10, metal2)
  m.box(7, 2, 7, 8, 26, 8, metal)
  m.box(4, 27, 4, 11, 27, 11, metal2)
  for (const [x, z] of [
    [4, 4],
    [11, 4],
    [4, 11],
    [11, 11],
  ])
    m.box(x, 28, z, x, 33, z, metal)
  m.box(6, 28, 6, 9, 32, 9, (x, y) => (y >= 30 && x > 6 && x < 9 ? flame2 : flame))
  m.box(4, 34, 4, 11, 34, 11, metal2)
  m.box(5, 35, 5, 10, 35, 10, metal)
  m.box(7, 36, 7, 8, 37, 8, metal)
  m.meta = { lights: [[0, 30 * VOXEL, 0]] }
  return m
}

export function planter() {
  const m = new VoxelModel(32, 26, 32, { origin: [16, 0, 16] })
  const wood = pals(m, P.wood)
  m.box(6, 0, 6, 25, 9, 25, (x, y, z) =>
    y === 9 || y === 0
      ? wood[0]
      : x === 6 || x === 25 || z === 6 || z === 25
        ? wood[(y >> 1) % 2 ? 2 : 3]
        : wood[1],
  )
  m.box(7, 9, 7, 24, 9, 24, m.pal(P.soilDry[1]))
  const leaf = pals(m, P.green, SWAY)
  m.blob(
    16,
    12,
    16,
    9,
    4,
    9,
    { seed: 3, amp: 0.25, freq: 0.3 },
    (x, y, z) => leaf[(hash3(x, y, z) * 4) | 0],
  )
  const cols = [P.pink, P.yellow, P.purple, ['#fffaf3', '#ffffff', '#ffffff']].map((l) =>
    pals(m, l, SWAY),
  )
  const rng = createRng(7)
  for (let k = 0; k < 9; k++) {
    const x = 9 + rng.int(0, 14)
    const z = 9 + rng.int(0, 14)
    const y = m.top(x, z) + 1 + rng.int(0, 2)
    const c = cols[k % 4]
    m.line([x, y - 3, z], [x, y - 1, z], leaf[1])
    m.set(x, y, z, c[0])
      .set(x + 1, y, z, c[1])
      .set(x - 1, y, z, c[1])
      .set(x, y, z + 1, c[1])
      .set(x, y, z - 1, c[1])
      .set(x, y + 1, z, m.pal('#ffe08a', SWAY))
  }
  return m
}

export function crate() {
  const m = new VoxelModel(32, 22, 32, { origin: [16, 0, 16] })
  const wood = pals(m, P.plank)
  const dark = m.pal(P.wood[0])
  m.box(5, 0, 5, 26, 14, 26, (x, y, z) => {
    const edge = (x === 5 || x === 26) + (z === 5 || z === 26) + (y === 0 || y === 14)
    if (edge >= 2) return dark
    if (x > 5 && x < 26 && z > 5 && z < 26 && y > 2) return null
    return y % 5 === 0 ? dark : wood[(Math.floor(y / 5) + ((x + z) % 2)) % 4]
  })
  const red = pals(m, P.red)
  for (let k = 0; k < 9; k++)
    m.sphere(9 + (k % 3) * 6.5, 14, 9 + Math.floor(k / 3) * 6.5, 3, (x, y) => red[y > 15 ? 2 : 1])
  m.box(9, 17, 9, 9, 18, 9, m.pal('#5b3b2a'))
  return m
}

export function barrel() {
  const m = new VoxelModel(28, 28, 28, { origin: [14, 0, 14] })
  const wood = pals(m, P.wood)
  const band = m.pal(P.metal[0])
  m.cylinder(14, 14, 0, 22, 8.5, (x, y, z) => {
    const bulge = y === 4 || y === 18 ? band : null
    if (bulge) return bulge
    const a = Math.atan2(z - 14, x - 14)
    return wood[Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12) % 2 ? 2 : 3]
  })
  m.cylinder(14, 14, 8, 14, 9.6, (x, y, z) =>
    y === 11 ? band : wood[2 + ((Math.atan2(z - 14, x - 14) * 2) & 1)],
  )
  m.cylinder(14, 14, 23, 23, 8, (x, y, z) => wood[Math.floor((x + 1) / 3) % 2 ? 1 : 2])
  return m
}

export function scarecrow() {
  const m = new VoxelModel(36, 56, 16, { origin: [18, 0, 8] })
  const post = pals(m, P.woodDark)
  m.box(17, 0, 7, 18, 40, 8, post[1])
  m.box(4, 30, 7, 31, 31, 8, post[0])
  // Hemd (kariert)
  const plaid = [m.pal('#d9665a'), m.pal('#ef8a72'), m.pal('#f3c4a8')]
  m.box(11, 20, 4, 24, 34, 11, (x, y) => plaid[(x % 4 < 2) + (y % 4 < 2)])
  m.box(4, 29, 5, 11, 33, 10, (x, y) => plaid[(x % 4 < 2) + (y % 4 < 2)])
  m.box(24, 29, 5, 31, 33, 10, (x, y) => plaid[(x % 4 < 2) + (y % 4 < 2)])
  // Hose
  const denim = pals(m, P.denim)
  m.box(12, 12, 5, 23, 20, 10, (x, y) => denim[(x + y) % 3])
  // Stroh an Händen und Hals
  const straw = pals(m, P.straw, SWAY)
  for (const x of [2, 3, 32, 33])
    m.box(x, 28, 6, x, 33, 9, (xx, y, z) =>
      hash3(xx, y, z) < 0.7 ? straw[(hash3(x, y, z, 2) * 4) | 0] : null,
    )
  // Kopf (Sack) mit Gesicht
  const sack = pals(m, ['#e2c99a', '#ead4a8', '#d6bb88'])
  m.ellipsoid(17.5, 40, 8, 6.5, 6.5, 6, (x, y, z) => sack[(hash3(x >> 1, y >> 1, z, 3) * 3) | 0])
  const eye = m.pal('#3b2b2b')
  m.set(15, 41, 13, eye).set(20, 41, 13, eye)
  m.box(15, 37, 13, 20, 37, 13, eye)
  // Hut
  const hat = pals(m, ['#8a6a3c', '#9c7a48'])
  m.cylinder(17.5, 8, 45, 45, 10, hat[0])
  m.cylinder(17.5, 8, 46, 51, 5.5, hat[1], 4.5)
  m.cylinder(17.5, 8, 47, 47, 5.8, m.pal('#d9534f'))
  // Krähe auf dem Arm
  const crow = m.pal('#3a3440')
  m.ellipsoid(29, 34.5, 8, 2.5, 2, 2, crow)
  m.ellipsoid(31, 36.5, 8, 1.5, 1.5, 1.5, crow)
  m.set(33, 36, 8, m.pal(P.yellow[0]))
  return m
}

/** Zaunpfosten und Querlatten zum Nachbarpfosten (zeigen nach +x, für +z gedreht) */
export function fencePost() {
  const m = new VoxelModel(8, 26, 8, { origin: [4, 0, 4] })
  const wood = pals(m, ['#e9dccb', '#f3e9db', '#fbf4ea'])
  m.box(2, 0, 2, 5, 20, 5, (x, y) => wood[(y >> 2) % 3])
  m.box(3, 21, 3, 4, 22, 4, wood[2])
  return m
}
export function fenceRail() {
  const m = new VoxelModel(32, 20, 4, { origin: [0, 0, 2] })
  const wood = pals(m, ['#e3d4c0', '#efe3d2'])
  for (const y of [8, 15]) m.box(3, y, 1, 29, y + 2, 2, (x) => wood[(x >> 2) % 2])
  return m
}

/** Zaun als Ganzes (Icon): zwei Pfosten mit Latten */
export function fence() {
  const m = new VoxelModel(40, 26, 8, { origin: [20, 0, 4] })
  m.stamp(fencePost(), 2, 0, 0)
  m.stamp(fencePost(), 30, 0, 0)
  m.stamp(fenceRail(), 6, 0, 2)
  return m
}

/** Pflasterweg: unregelmäßige flache Steine */
export function pathStones(v = 0) {
  const m = new VoxelModel(32, 3, 32, { origin: [16, 0, 16] })
  const st = pals(m, P.stoneWarm)
  const rng = createRng(310 + v)
  const centers = []
  for (let gx = 0; gx < 3; gx++)
    for (let gz = 0; gz < 3; gz++)
      centers.push([gx * 11 + 5 + rng.int(-1, 1), gz * 11 + 5 + rng.int(-1, 1), rng.int(0, 3)])
  for (let x = 0; x < 32; x++)
    for (let z = 0; z < 32; z++) {
      let best = Infinity
      let second = Infinity
      let k = 0
      centers.forEach(([cx, cz], i) => {
        const d = Math.hypot(x - cx, z - cz) + hash2(x, z, v) * 0.6
        if (d < best) {
          second = best
          best = d
          k = i
        } else if (d < second) second = d
      })
      if (second - best < 1.2) continue // Fugen
      const h = noise3(x / 4, 0, z / 4, v) > 0.4 ? 1 : 0
      for (let y = 0; y <= h; y++)
        m.set(x, y, z, st[(centers[k][2] + (y === h && hash2(x, z, 9) < 0.2 ? 1 : 0)) % st.length])
    }
  return m
}
