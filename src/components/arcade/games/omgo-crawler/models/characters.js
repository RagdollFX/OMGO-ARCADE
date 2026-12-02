// OMGO CRAWLER: Gegner als Micro-Voxel-Figuren (Kante 2,5 cm × Typ-Größe) aus 11 Körperteilen.
// Jedes Teil ist ein volles Volumen mit Anatomie: Haut/Kleidung (Oberfläche) → Unterhaut/Fett → Muskel (Faserstreifen)
// → Knochen mit Mark (Gliedmaßen), Schädel + Gehirn (Kopf), Rippen, Wirbelsäule und Organe (Brust), Becken + Gedärm.
// Schnitte (voxels.split/carve) legen genau diese Schichten frei.
//
// Teile und Gelenke (Voxel-Koordinaten, Figur blickt nach +z, L = +x):
//   pelvis (Wurzel) ─ chest ─ head
//                   │       ├ armUL ─ armLL      (Ober-/Unterarm links, rechts: armUR/armLR)
//                   │       └ armUR ─ armLR
//                   ├ legUL ─ legLL            (Oberschenkel/Unterschenkel+Fuß)
//                   └ legUR ─ legLR
import { VoxelModel, GLOSS, GLOW, METAL, layerFill } from '../voxels.js'
import { hash3, noise3 } from '../../omgo-farm/shared/rng.js'
import { shade } from '../../omgo-farm/voxel/colors.js'

export const VOXEL = 0.025 // m bei scale 1

export const PART_DEFS = [
  { name: 'pelvis', parent: null, joint: [0, 40, 0] },
  { name: 'chest', parent: 'pelvis', joint: [0, 4, 0] },
  { name: 'head', parent: 'chest', joint: [0, 21, 0] },
  { name: 'armUL', parent: 'chest', joint: [10.5, 18, 0] },
  { name: 'armLL', parent: 'armUL', joint: [0, -14, 0] },
  { name: 'armUR', parent: 'chest', joint: [-10.5, 18, 0] },
  { name: 'armLR', parent: 'armUR', joint: [0, -14, 0] },
  { name: 'legUL', parent: 'pelvis', joint: [4, -3, 0] },
  { name: 'legLL', parent: 'legUL', joint: [0, -18, 0] },
  { name: 'legUR', parent: 'pelvis', joint: [-4, -3, 0] },
  { name: 'legLR', parent: 'legUR', joint: [0, -18, 0] },
]

// Anatomie-Farben
const A = {
  dermis: '#d98f7c',
  fat: '#e7c48c',
  muscle: ['#8f1820', '#a62a30', '#7b121a', '#b43a3c'],
  bone: '#ebe3cc',
  boneDark: '#cdbf9e',
  marrow: '#8a1f2e',
  brain: ['#d8929c', '#c27482'],
  lung: '#c96b7a',
  heart: '#650a12',
  liver: '#5c1a1f',
  gut: ['#b8727c', '#a35e68'],
  blood: '#6a0710',
}

const TYPES = {
  ghoul: {
    skin: ['#b1ae63', '#999852', '#747943'],
    blotch: '#5d6a4f',
    cloth: ['#66332c', '#4d2925'],
    eyes: '#ffe14a',
    mouth: '#2a0608',
    chestW: 16,
    belly: 0,
    ribs: true,
    hair: null,
    clothChest: true,
    rags: true,
    weapon: 'shiv',
  },
  spitter: {
    skin: ['#937aae', '#7f6799', '#6c5685'],
    blotch: '#5a476e',
    cloth: ['#2f4a3a', '#253b2e'],
    eyes: '#8dff5a',
    mouth: '#1d3a10',
    chestW: 18,
    belly: 3,
    pustules: '#9cff4a',
    clothChest: true,
    robe: true,
    weapon: 'knife',
  },
  brute: {
    skin: ['#bf8a68', '#ab785a', '#94664c'],
    blotch: '#8a5a44',
    cloth: ['#5a3a24', '#4a2e1c'],
    eyes: '#ff5a2a',
    mouth: '#2a0608',
    chestW: 19,
    belly: 3,
    apron: '#5a3a24',
    belt: true,
    scars: true,
    weapon: 'club',
    shield: true,
  },
  butcher: {
    skin: ['#cf9a7c', '#bb8668', '#a47256'],
    blotch: '#94664e',
    cloth: ['#3b2e2a', '#2e2420'],
    eyes: '#ff2020',
    mouth: '#2a0608',
    chestW: 19,
    belly: 4,
    apron: '#d6cfbe',
    belt: true,
    hood: '#2a1d16',
    weapon: 'cleaver',
  },
}

const h3 = (x, y, z, s = 0) => hash3(x, y, z, s)

// Muskel mit Faserrichtung (Streifen entlang der Teil-Achse)
function muscle(m, x, y, z, axisCoord) {
  const k = Math.floor(axisCoord / 2 + h3(x, 0, z, 3) * 2) % 4
  return m.pal(A.muscle[(k + 4) % 4], GLOSS)
}

function skinColor(m, t, x, y, z) {
  const n = noise3(x * 0.25, y * 0.25, z * 0.25, 7)
  if (n > 0.68) return m.pal(t.blotch)
  const k = h3(x >> 1, y >> 1, z >> 1, 1)
  return m.pal(t.skin[k < 0.55 ? 0 : k < 0.85 ? 1 : 2])
}

function clothColor(m, t, x, y, z, hex = null) {
  const base = hex ?? t.cloth[0]
  const k = h3(x, y, z, 2)
  if (k > 0.93) return m.pal(A.blood, GLOSS)
  return m.pal(k < 0.6 ? base : shade(base, 0.82))
}

// Gliedmaße: Kapsel entlang -y vom Gelenk, Knochen in der Achse
function limb(t, sx, sy, sz, r0, r1, { foot = false, hand = false, clothTo = 0, kind }) {
  const m = new VoxelModel(sx, sy + (foot ? 0 : 0), sz, { origin: [sx / 2, sy, sz / 2 - (foot ? 2.5 : 0)] })
  const cx = sx / 2
  const cz = foot ? sz / 2 - 2.5 : sz / 2
  m.capsule([cx, sy - r0, cz], [cx, (foot ? 4 : hand ? 5 : 0) + r1, cz], r0, r1, 1)
  if (foot) m.ellipsoid(cx, 2.2, cz + 2.5, r1 * 0.95, 2.4, 5.2, 1)
  if (hand) {
    m.ellipsoid(cx, 3.5, cz, r1 * 0.95, 3.2, r1 * 0.8, 1)
    // Finger/Krallen
    for (let f = -1; f <= 1; f++) m.line([cx + f * 1.2, 2, cz + 0.6], [cx + f * 1.4, 0, cz + 1.4], 1)
  }
  const boneR = Math.min(r0, r1) * 0.38
  layerFill(m, (x, y, z, d) => {
    const ax = Math.hypot(x + 0.5 - cx, z + 0.5 - cz)
    if (d === 1) {
      if (hand && y <= 1) return m.pal('#d8ccb0') // Krallen
      if (foot && y <= 1 && z > cz + 5) return m.pal('#c9bd9c')
      if (clothTo && y > sy - clothTo - (h3(x, 0, z, 9) * 3 | 0)) return clothColor(m, t, x, y, z)
      return skinColor(m, t, x, y, z)
    }
    if (ax < boneR && y > (foot || hand ? 4 : 1) && y < sy - 1) return ax < boneR * 0.5 ? m.pal(A.marrow, GLOSS) : m.pal(h3(x, y, z) < 0.8 ? A.bone : A.boneDark)
    if (d === 2) return m.pal(h3(x, y, z, 4) < 0.6 ? A.dermis : A.fat, GLOSS)
    return muscle(m, x, y, z, y)
  })
  m.meta = { kind }
  return m
}

function pelvis(t) {
  const m = new VoxelModel(15, 10, 10, { origin: [7.5, 5, 5] })
  m.ellipsoid(7.5, 5, 5, 7.4, 5, 4.8, 1)
  m.box(1, 0, 2, 13, 5, 7, 1)
  layerFill(m, (x, y, z, d) => {
    if (d === 1) {
      if (t.belt && y >= 7) return x === 7 && z >= 8 ? m.pal('#b9b2a2', METAL) : m.pal('#2e2016')
      if (t.apron && z >= 6) return clothColor(m, t, x, y, z, t.apron)
      return clothColor(m, t, x, y, z)
    }
    // Beckenknochen als Schale, innen Gedärm
    if (d === 2) return m.pal(A.fat, GLOSS)
    if (d === 3 && (y <= 3 || z <= 3)) return m.pal(A.bone)
    if (d >= 4) return m.pal(A.gut[(Math.floor(noise3(x * 0.5, y * 0.5, z * 0.5, 5) * 4) % 2 + 2) % 2], GLOSS)
    return muscle(m, x, y, z, y)
  })
  m.meta = { kind: 'pelvis' }
  return m
}

function chest(t) {
  const W = t.chestW + 2
  const m = new VoxelModel(W + 2, 22, 12 + t.belly, { origin: [(W + 2) / 2, 0, 6] })
  const cx = (W + 2) / 2
  // Brustkorb: oben breiter (Schultern), unten Taille, Bauch nach vorne
  for (let y = 0; y < 21; y++) {
    const ty = y / 20
    const half = (t.chestW / 2) * (0.72 + 0.28 * Math.min(1, ty * 1.6)) * (y > 18 ? 0.9 : 1)
    const depth = 4.6 + (y < 12 ? (t.belly * Math.sin((y / 12) * Math.PI)) : 0) * 0.8
    m.ellipsoid(cx, y + 0.5, 6 + (y < 12 ? t.belly * 0.4 : 0), half, 1, depth, 1)
  }
  // Schultern
  m.ellipsoid(cx + t.chestW / 2 - 1.5, 17.5, 6, 3.4, 3.2, 3.6, 1)
  m.ellipsoid(cx - t.chestW / 2 + 1.5, 17.5, 6, 3.4, 3.2, 3.6, 1)
  // Hals-Ansatz
  m.cylinder(cx, 6, 19, 21, 2.6, 1)
  layerFill(m, (x, y, z, d) => {
    const fx = x + 0.5 - cx
    if (d === 1) {
      if (t.apron && z >= 7 + t.belly * 0.3 && y < 15 && Math.abs(fx) < t.chestW / 2 - 1) {
        // Schürze mit Blutflecken
        if (noise3(x * 0.3, y * 0.3, 1, 11) > 0.62) return m.pal(h3(x, y, z) < 0.5 ? '#6a0a12' : '#8a1018', GLOSS)
        return clothColor(m, t, x, y, z, t.apron)
      }
      if (t.apron && (y === 15 || y === 16) && z >= 6) return m.pal('#3a2618')
      if (t.robe && (y < 18 || z < 5) && !(t.pustules && h3(x, y, z, 13) < 0.06)) return clothColor(m, t, x, y, z)
      if (t.pustules && h3(x, y, z, 13) < 0.06) return m.pal(t.pustules, GLOW)
      if (t.rags && t.clothChest && y < 18 && y > 1 + (x % 4) && !(Math.abs(fx) < 2 && y > 12)) {
        return clothColor(m, t, x, y, z)
      }
      // sichtbare Rippen: dunkle Furchen zwischen den Bögen (Ghul)
      if (t.ribs && z >= 8 && y > 7 && y < 17 && y % 3 === 0 && Math.abs(fx) > 1) return m.pal(shade(t.skin[1], 0.7))
      if (t.scars && Math.abs(fx - (y - 10) * 0.6) < 0.6 && z > 7 && y > 6 && y < 17) return m.pal('#8a4a44')
      return skinColor(m, t, x, y, z)
    }
    if (d === 2) return m.pal(h3(x, y, z, 6) < 0.5 ? A.dermis : A.fat, GLOSS)
    // Wirbelsäule hinten Mitte
    if (Math.abs(fx) < 1.2 && z <= 3 && z >= 1) return m.pal(y % 3 === 0 ? A.boneDark : A.bone)
    // Rippen als Bögen
    if (d <= 4 && y > 6 && y < 18 && y % 3 === 1) return m.pal(A.bone)
    // Organe
    if (y >= 10) return m.pal(Math.abs(fx + 1.5) < 2 && y < 15 && z > 4 ? A.heart : A.lung, GLOSS)
    if (y >= 6) return m.pal(fx < 0 ? A.liver : A.gut[0], GLOSS)
    return m.pal(A.gut[(x + y) % 2], GLOSS)
  })
  m.meta = { kind: 'chest' }
  return m
}

function head(t, type) {
  const m = new VoxelModel(14, 17, 14, { origin: [7, 0, 7] })
  const cx = 7
  const cz = 7
  m.cylinder(cx, cz, 0, 3, 2.6, 1) // Hals
  m.ellipsoid(cx, 9, cz, 5.6, 6.2, 5.8, 1)
  m.ellipsoid(cx, 5.2, cz + 1.4, 4.4, 3, 4.6, 1) // Kiefer
  if (type === 'brute' || type === 'butcher') m.ellipsoid(cx, 10.5, cz + 4.2, 4.6, 1.8, 1.6, 1) // Stirnwulst
  if (type === 'ghoul') {
    m.box(1, 6, 1, 12, 14, 12, 1)
    m.box(2, 2, 5, 11, 7, 12, 1)
    m.box(1, 11, 11, 5, 12, 13, 1)
    m.box(8, 11, 11, 12, 12, 13, 1)
  }
  layerFill(m, (x, y, z, d) => {
    if (d === 1) {
      if (t.hood && y >= 6 && !(y >= 9 && y <= 10 && z >= 11 && Math.abs(x + 0.5 - cx) > 1 && Math.abs(x + 0.5 - cx) < 4)) {
        return m.pal(h3(x, y, z) < 0.7 ? t.hood : shade(t.hood, 0.75))
      }
      return skinColor(m, t, x, y, z)
    }
    if (d === 2) return m.pal(A.dermis, GLOSS)
    if (y < 3) return muscle(m, x, y, z, y) // Hals
    if (d <= 4) return m.pal(h3(x, y, z) < 0.85 ? A.bone : A.boneDark) // Schädel
    return m.pal(noise3(x * 0.6, y * 0.6, z * 0.6, 21) > 0.5 ? A.brain[0] : A.brain[1], GLOSS)
  })
  // Gesicht: Augenhöhlen mit Leuchtaugen, Nase, Maul mit Zähnen
  const front = (x, y) => m.front(x, y)
  for (const ex of [cx - 4, cx + 2]) {
    for (let ey = 9; ey <= 10; ey++)
      for (let dx = 0; dx < (type === 'ghoul' ? 3 : 2); dx++) {
        const z = front(ex + dx, ey)
        if (z < 0) continue
        m.set(ex + dx, ey, z, 0)
        m.set(ex + dx, ey, z - 1, m.pal(t.eyes, GLOW))
      }
    // Augenbrauen-Schatten
    const zb = front(ex, 11)
    if (zb >= 0) m.set(ex, 11, zb, m.pal(shade(t.skin[2], 0.6)))
  }
  // Nase
  const zn = front(cx, 8)
  if (zn >= 0) {
    m.set(cx - 1, 7, front(cx - 1, 7), m.pal('#1a0a08'))
    m.set(cx, 7, front(cx, 7), m.pal('#1a0a08'))
  }
  // Maul: Öffnung mit Zahnreihen
  for (let x = cx - 3; x <= cx + 2; x++) {
    for (let y = 3; y <= 5; y++) {
      const z = front(x, y)
      if (z < 0) continue
      if (y === 5 || y === 3) m.set(x, y, z, (x + y) % 2 ? m.pal('#e4d9bc') : m.pal(t.mouth))
      else {
        m.set(x, y, z, 0)
        m.set(x, y, z - 1, m.pal(t.mouth, GLOSS))
      }
    }
    // Blut/Galle am Kinn
    if (h3(x, 0, 0, 31) < 0.4) {
      const z = front(x, 2)
      if (z >= 0) m.set(x, 2, z, m.pal(type === 'spitter' ? '#6fbf2a' : A.blood, GLOSS))
    }
  }
  // Haarsträhnen (Ghul)
  if (t.hair) {
    for (let i = 0; i < 14; i++) {
      const a = h3(i, 1, 2) * Math.PI * 2
      const r = h3(i, 3, 4) * 4
      const x = Math.round(cx + Math.cos(a) * r)
      const z = Math.round(cz + Math.sin(a) * r)
      const top = m.top(x, z)
      if (top > 0) m.line([x, top + 1, z], [x + Math.round(Math.cos(a) * 2), top - 2, z + Math.round(Math.sin(a) * 2)], m.pal(t.hair))
    }
  }
  m.meta = { kind: 'head' }
  return m
}

// Hackbeil des Schlächters (wird an den rechten Unterarm gehängt)
export function cleaverModel() {
  const m = new VoxelModel(5, 34, 22, { origin: [2.5, 30, 3] })
  m.box(1, 26, 1, 3, 33, 4, m.pal('#3a2414'))
  for (let y = 27; y < 33; y += 2) m.box(1, y, 1, 3, y, 4, m.pal('#22140c'))
  for (let y = 4; y < 27; y++)
    for (let z = 0; z < 21; z++) {
      const edge = z >= 19 - Math.floor(Math.abs(y - 15) * 0.08)
      const c = edge ? m.pal('#d8dde4', METAL) : h3(0, y, z, 5) < 0.12 ? m.pal('#6a0a10', GLOSS) : m.pal(h3(y, z, 0) < 0.5 ? '#7d848e' : '#6a7079', METAL)
      m.box(2, y, z, 2, y, z, c)
      if (z < 18) m.box(1, y, z, 3, y, z, c)
    }
  return m
}

// Waffen der Gegner (wie das Beil an den rechten Unterarm gehängt): y = entlang des Arms (Griff oben, beim
// Handgelenk), z = Schneide nach vorn. Rost, Scharten, Blut: sie sind lange in Gebrauch.

// Ghul: rostige Klinge aus einem Stück Blech, Griff mit Lumpen umwickelt
export function shivModel() {
  // lang genug, um sie auf Kampfdistanz zu sehen (≈ 0,8 m), helle Schneide gegen den dunklen Hintergrund
  const m = new VoxelModel(4, 36, 9, { origin: [2, 33, 2] })
  for (let y = 27; y < 36; y++) m.box(1, y, 1, 2, y, 3, m.pal(h3(0, y, 0, 4) < 0.5 ? '#6a5844' : '#4a3c2c'))
  m.box(0, 26, 0, 3, 26, 5, m.pal('#5a5e64', METAL))
  for (let y = 2; y < 26; y++) {
    const w = Math.max(1, Math.round(5.5 - (26 - y) * 0.05 - (y < 7 ? (7 - y) * 0.9 : 0)))
    for (let z = 1; z < 1 + w; z++) {
      const nick = z === w && w > 2 && h3(y, z, 1, 9) < 0.15
      if (nick) continue
      const rust = h3(y, z, 0, 5)
      const c = z === w ? m.pal('#d0d5dc', METAL) : rust < 0.18 ? m.pal('#8a5432') : rust < 0.26 ? m.pal('#6a0a10', GLOSS) : m.pal(rust < 0.6 ? '#8f959d' : '#7c828a', METAL)
      m.box(1, y, z, 2, y, z, c)
    }
  }
  return m
}

// Spucker: kurzes Messer mit Knochengriff
export function knifeModel() {
  const m = new VoxelModel(3, 18, 5, { origin: [1.5, 16, 2] })
  for (let y = 11; y < 18; y++) m.box(1, y, 1, 1, y, 2, m.pal(h3(0, y, 1, 6) < 0.6 ? '#d8ceb0' : '#bfb391'))
  for (let y = 2; y < 11; y++) {
    const w = y < 4 ? 1 : 2
    for (let z = 1; z < 1 + w; z++) m.box(1, y, z, 1, y, z, z === w && w > 1 ? m.pal('#b8bec6', METAL) : m.pal('#5f646b', METAL))
  }
  return m
}

// Brutalo: schwere Holzkeule mit eingeschlagenen Nägeln und Eisenband
export function clubModel() {
  const m = new VoxelModel(11, 38, 11, { origin: [5.5, 34, 5.5] })
  m.cylinder(5.5, 5.5, 27, 37, 1.6, m.pal('#3a2414'))
  for (let y = 28; y < 37; y += 2) m.cylinder(5.5, 5.5, y, y, 1.9, m.pal('#22140c'))
  for (let y = 3; y < 27; y++) {
    const r = 2 + (27 - y) * 0.11
    m.cylinder(5.5, 5.5, y, y, r, m.pal(h3(0, y, 0, 7) < 0.5 ? '#6e4a2a' : '#5a3a20'))
  }
  m.cylinder(5.5, 5.5, 22, 23, 3.1, m.pal('#3a3c42', METAL))
  for (let i = 0; i < 16; i++) {
    const y = 4 + Math.floor(h3(i, 1, 0, 8) * 16)
    const a = h3(i, 2, 0, 8) * Math.PI * 2
    const r = 2 + (27 - y) * 0.11
    const x0 = Math.round(5.5 + Math.cos(a) * r)
    const z0 = Math.round(5.5 + Math.sin(a) * r)
    const x1 = Math.round(5.5 + Math.cos(a) * (r + 1.6))
    const z1 = Math.round(5.5 + Math.sin(a) * (r + 1.6))
    m.line([x0, y, z0], [x1, y, z1], m.pal(i % 3 ? '#8a9098' : '#6a0a10', i % 3 ? METAL : GLOSS))
  }
  m.meta = { wood: true }
  return m
}

// Brutalo: Bretterschild (linker Unterarm), Bretter mit Eisenbuckel, Nieten und Kerben. Fläche in x/y, blickt nach +z.
export function plankShieldModel() {
  const R = 11
  const m = new VoxelModel(2 * R + 1, 2 * R + 1, 3, { origin: [R + 0.5, R + 0.5, 0] })
  const woods = ['#6e4a2a', '#5e3e22', '#7a5432', '#523620']
  for (let x = 0; x <= 2 * R; x++)
    for (let y = 0; y <= 2 * R; y++) {
      const d = Math.hypot(x - R, y - R)
      if (d > R) continue
      const notch = d > R - 2 && h3(x, y, 0, 11) < 0.12
      if (notch) continue
      const plank = Math.floor(x / 4)
      const rim = d > R - 1.2
      const c = rim ? m.pal('#3a3c42', METAL) : (x % 4 === 0 ? m.pal('#2e1e10') : h3(x, y, 1, 12) < 0.08 ? m.pal('#6a0a10', GLOSS) : m.pal(woods[plank % 4]))
      m.box(x, y, 1, x, y, 1, c)
      if (d < R - 1) m.box(x, y, 0, x, y, 0, m.pal(woods[(plank + 1) % 4]))
    }
  m.ellipsoid(R, R, 2, 3, 3, 1.4, m.pal('#4a4d52', METAL))
  for (const [x, y] of [[R - 6, R], [R + 6, R], [R, R - 6], [R, R + 6]]) m.box(x, y, 2, x, y, 2, m.pal('#8a9098', METAL))
  return m
}

const WEAPON_MODELS = { shiv: shivModel, knife: knifeModel, club: clubModel, cleaver: () => cleaverModel() }

/** Gelenkpositionen je Typ (Schulterbreite folgt der Brust) */
function jointsFor(t, armR0) {
  const j = Object.fromEntries(PART_DEFS.map((p) => [p.name, [...p.joint]]))
  const ax = t.chestW / 2 + armR0 * 0.75
  j.armUL[0] = ax
  j.armUR[0] = -ax
  return j
}

/** Alle Teilmodelle eines Gegnertyps (Vorlage; jede Figur kopiert die Daten) */
export function buildCharacterModels(type) {
  const t = TYPES[type] ?? TYPES.ghoul
  const armR0 = type === 'brute' || type === 'butcher' ? 3.2 : 2.5
  const legR0 = type === 'brute' || type === 'butcher' ? 3.6 : 3.1
  const models = {
    pelvis: pelvis(t),
    chest: chest(t),
    head: head(t, type),
    armUL: limb(t, 8, 15, 8, armR0, armR0 * 0.82, { kind: 'upper', clothTo: t.robe ? 10 : 0 }),
    armLL: limb(t, 8, 16, 8, armR0 * 0.82, armR0 * 0.7, { hand: true, kind: 'lower', clothTo: t.robe ? 4 : 0 }),
    thigh: limb(t, 9, 19, 9, legR0, legR0 * 0.8, { kind: 'upper', clothTo: t.rags ? 11 : 19 }),
    shin: limb(t, 9, 20, 14, legR0 * 0.8, legR0 * 0.62, { foot: true, kind: 'lower', clothTo: t.rags ? 0 : t.robe ? 12 : 9 }),
  }
  return {
    pelvis: models.pelvis,
    chest: models.chest,
    head: models.head,
    armUL: models.armUL,
    armUR: models.armUL,
    armLL: models.armLL,
    armLR: models.armLL,
    legUL: models.thigh,
    legUR: models.thigh,
    legLL: models.shin,
    legLR: models.shin,
    weapon: t.weapon ? WEAPON_MODELS[t.weapon]() : null,
    shield: t.shield ? plankShieldModel() : null,
    joints: jointsFor(t, armR0),
  }
}
