// Farmer und Werkzeuge. Der Farmer besteht aus Teilen mit eigenem Drehpunkt (Kopf, Rumpf, Arme, Beine),
// damit die Animationen (client/player.js) Gliedmaßen schwingen können. Rig-Format:
//   { parts: { name: { model, pos: [x, y, z] } } } – pos = Lage des Drehpunkts relativ zur Figur (Voxel)
import { VoxelModel } from '../voxel/model.js'
import { hash3 } from '../shared/rng.js'
import { P } from './palette.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))

function leg(side) {
  const m = new VoxelModel(5, 10, 6, { origin: [2.5, 10, 3] })
  const denim = pals(m, P.denim)
  const boot = [m.pal('#6b4a36'), m.pal('#7d5840'), m.pal('#5a3d2c')]
  m.box(0, 4, 0, 4, 9, 5, (x, y, z) => denim[y === 4 ? 0 : (x + y + side) % 3 === 0 ? 2 : 1])
  m.box(0, 0, 0, 4, 3, 5, (x, y, z) => (y === 0 ? boot[2] : y === 3 ? boot[0] : boot[1]))
  m.box(0, 0, 6, 4, 1, 6, boot[1])
  return m
}

function torso() {
  const m = new VoxelModel(14, 12, 9, { origin: [7, 0, 4.5] })
  const plaid = [m.pal('#e36b5a'), m.pal('#f08a72'), m.pal('#f8b39a'), m.pal('#c95847')]
  const denim = pals(m, P.denim)
  const gold = m.pal(P.gold[1])
  m.box(0, 0, 0, 13, 11, 8, (x, y, z) => {
    // abgerundete Kanten
    if ((x === 0 || x === 13) && (z === 0 || z === 8)) return null
    if (y <= 4) return denim[(x + y) % 4 === 0 ? 0 : 1]
    const c = (x % 4 < 2 ? 1 : 0) + (y % 4 < 2 ? 1 : 0)
    return [plaid[3], plaid[0], plaid[1]][c] ?? plaid[2]
  })
  // Latz und Träger
  m.box(3, 5, 8, 10, 9, 8, (x, y) => denim[y === 9 ? 0 : 2])
  m.box(3, 5, 9, 10, 8, 9, (x, y) => (x === 3 || x === 10 || y === 8 ? denim[0] : null))
  for (const x of [3, 10]) {
    m.box(x, 9, 8, x, 11, 8, denim[1])
    m.box(x, 9, 0, x, 11, 0, denim[1])
    m.box(x, 11, 0, x, 11, 8, denim[1])
  }
  m.set(4, 8, 9, gold).set(9, 8, 9, gold)
  m.box(5, 6, 9, 8, 7, 9, denim[0]) // Tasche
  return m
}

function arm(side) {
  const m = new VoxelModel(4, 11, 4, { origin: [2, 11, 2] })
  const plaid = [m.pal('#e36b5a'), m.pal('#f08a72')]
  const skin = pals(m, P.skin)
  m.box(0, 3, 0, 3, 10, 3, (x, y, z) => plaid[(y + x + side) % 4 < 2 ? 0 : 1])
  m.box(0, 3, 0, 3, 3, 3, m.pal('#f8b39a'))
  m.box(0, 0, 0, 3, 2, 3, (x, y, z) => skin[y === 0 ? 0 : 1])
  return m
}

function head() {
  const m = new VoxelModel(30, 27, 30, { origin: [15, 0, 15] })
  const skin = pals(m, P.skin)
  const hair = pals(m, P.hair)
  // Kopf: abgerundeter Quader 16 × 15 × 14
  const x0 = 7
  const x1 = 22
  const y0 = 0
  const y1 = 14
  const z0 = 8
  const z1 = 21
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    const ex = Math.min(x - x0, x1 - x)
    const ey = Math.min(y - y0, y1 - y)
    const ez = Math.min(z - z0, z1 - z)
    if (ex + ey + ez < 2 || (ex === 0 && ez === 0) || (ey === 0 && (ex === 0 || ez === 0)))
      return null
    // Haare: Hinterkopf, Seiten oben, Pony
    if (z < z0 + 5 && y > 3) return hair[(hash3(x, y >> 1, z) * 3) | 0]
    if (y > 9 && (ex <= 1 || z < z0 + 8)) return hair[(hash3(x, y, z) * 3) | 0]
    if (y > 11) return hair[1]
    return skin[ey === 0 ? 0 : 1]
  })
  // Pony vorne
  for (let x = x0 + 1; x <= x1 - 1; x++) {
    const len = 1 + ((x * 7) % 3)
    for (let y = y1 - len; y <= y1 - 1; y++) m.set(x, y, z1, hair[(x + y) % 3])
  }
  // Gesicht
  const eye = m.pal('#2b2230')
  const shine = m.pal('#ffffff')
  const blush = m.pal('#f59a9a')
  const mouth = m.pal('#c4625f')
  for (const ex of [x0 + 3, x1 - 4]) {
    m.box(ex, 5, z1, ex + 1, 8, z1, eye)
    m.set(ex, 8, z1, shine)
  }
  m.box(x0 + 1, 4, z1, x0 + 2, 4, z1, blush)
  m.box(x1 - 2, 4, z1, x1 - 1, 4, z1, blush)
  m.box(14, 3, z1, 15, 3, z1, mouth)
  m.set(14, 5, z1 + 1, skin[2]).set(15, 5, z1 + 1, skin[2])
  // Ohren
  m.box(x0 - 1, 5, 14, x0 - 1, 8, 15, skin[0])
  m.box(x1 + 1, 5, 14, x1 + 1, 8, 15, skin[0])
  // Strohhut
  const straw = pals(m, P.straw)
  const band = m.pal('#e0574f')
  m.cylinder(15, 15, 14, 14, 13.5, (x, y, z) => straw[(x + z) % 2 ? 1 : 2])
  m.cylinder(15, 15, 13, 13, 13.5, (x, y, z, t, d) => (d > 0.86 ? straw[3] : null))
  m.cylinder(
    15,
    15,
    15,
    21,
    8.5,
    (x, y, z) => (y === 15 || y === 16 ? band : straw[(x + y + z) % 3]),
    7.5,
  )
  m.cylinder(15, 15, 22, 22, 6.5, straw[1])
  return m
}

export function farmer() {
  return {
    parts: {
      legL: { model: leg(0), pos: [-3.5, 10, 0] },
      legR: { model: leg(1), pos: [3.5, 10, 0] },
      torso: { model: torso(), pos: [0, 10, 0] },
      armL: { model: arm(0), pos: [-9, 21, 0] },
      armR: { model: arm(1), pos: [9, 21, 0] },
      head: { model: head(), pos: [0, 22, -0.5] },
    },
  }
}

// ---------- Werkzeuge (Drehpunkt = Griff, Stiel entlang +y, Kopf zeigt nach +z) ----------

function handle(m, y0, y1, x = 3, z = 3) {
  const wood = pals(m, ['#b98656', '#c79362', '#a97848'])
  m.box(x, y0, z, x + 1, y1, z + 1, (xx, y) => wood[(y >> 2) % 3])
}

export function toolHoe() {
  const m = new VoxelModel(8, 30, 14, { origin: [4, 4, 4] })
  handle(m, 0, 27)
  const metal = pals(m, P.metal)
  m.box(2, 25, 5, 5, 27, 10, metal[1])
  m.box(2, 22, 10, 5, 27, 11, (x, y) => metal[y < 24 ? 2 : 0])
  return m
}

export function toolAxe() {
  const m = new VoxelModel(8, 26, 14, { origin: [4, 4, 4] })
  handle(m, 0, 23)
  const metal = pals(m, P.metal)
  m.box(3, 16, 5, 4, 23, 9, (x, y, z) => metal[z === 9 ? 2 : 1])
  m.box(3, 15, 9, 4, 24, 10, metal[2])
  m.box(3, 18, 1, 4, 21, 2, metal[0])
  return m
}

export function toolPickaxe() {
  const m = new VoxelModel(8, 28, 26, { origin: [4, 4, 13] })
  handle(m, 0, 23, 3, 12)
  const metal = pals(m, P.metal)
  for (let z = 2; z <= 23; z++) {
    const dz = Math.abs(z - 12.5)
    const y = 23 - Math.round((dz / 11) ** 2 * 4)
    m.box(3, y - (dz < 6 ? 1 : 0), z, 4, y + 1, z, metal[dz > 8 ? 2 : 1])
  }
  return m
}

export function toolCan() {
  const m = new VoxelModel(16, 16, 24, { origin: [8, 13, 8] })
  const body = [m.pal('#7fbfa3'), m.pal('#8fcfb2'), m.pal('#a3dbc1')]
  const metal = m.pal(P.metal[1])
  m.cylinder(8, 8, 0, 9, 5.5, (x, y, z) =>
    y === 0 || y === 9 ? body[0] : body[(x + z) % 5 === 0 ? 2 : 1],
  )
  m.cylinder(8, 8, 9, 9, 4, metal)
  // Tülle nach vorne
  m.capsule([8, 3, 12], [8, 9, 21], 1.4, 1.1, body[0])
  m.box(7, 9, 21, 9, 11, 22, metal)
  // Griff oben
  m.box(7, 10, 4, 8, 13, 4, body[0])
  m.box(7, 13, 4, 8, 13, 12, body[0])
  m.box(7, 10, 12, 8, 13, 12, body[0])
  return m
}

export function toolSeeds() {
  const m = new VoxelModel(10, 12, 10, { origin: [5, 10, 5] })
  const sack = pals(m, ['#d9b98a', '#e6c79a', '#c9a674'])
  m.ellipsoid(5, 4, 5, 4, 4.5, 3.5, (x, y, z) => sack[(x + y) % 3])
  m.box(3, 8, 3, 6, 10, 6, sack[2])
  m.box(3, 8, 3, 6, 8, 6, m.pal('#a0523d'))
  return m
}
