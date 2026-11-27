// Geräte der Weiterverarbeitung (je ein Feld) und die daraus entstehenden Hofprodukte als Item-Modelle.
// meta.vent = Austritt für Dampf/Rauch, solange das Gerät arbeitet; meta.lights = Glut/Feuer nachts.
import { VoxelModel, FLAME, METAL, GLOSS } from '../voxel/model.js'
import { hash3, noise3 } from '../shared/rng.js'
import { VOXEL } from '../shared/config.js'
import { P } from './palette.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))
const tile = (h = 40) => new VoxelModel(32, h, 32, { origin: [16, 0, 16] })
const icon = (s = 24) => new VoxelModel(s, s, s, { origin: [s / 2, 0, s / 2] })
const COPPER = ['#a85a32', '#c46f3e', '#d98a52', '#eaa66c']

// ---------- Geräte ----------

/** Einmachkessel: Kupferkessel über einer kleinen Feuerstelle aus Feldsteinen */
export function kettle() {
  const m = tile(30)
  const stone = pals(m, P.stone)
  const cu = pals(m, COPPER, GLOSS)
  const fire = pals(m, ['#ff9a3c', '#ffc35a', '#fff0a8'], FLAME)
  const coal = m.pal('#3a2a26')
  // Steinring
  m.cylinder(16, 16, 0, 6, 12, (x, y, z, t, d) =>
    d < 0.72 ? null : stone[Math.floor(hash3(x >> 1, y >> 1, z >> 1, 3) * 4)],
  )
  // Feueröffnung vorne
  m.box(12, 1, 24, 20, 5, 29, 0)
  m.box(11, 0, 11, 21, 0, 21, coal)
  for (let k = 0; k < 9; k++) {
    const x = 12 + ((k * 5) % 9)
    const z = 13 + ((k * 3) % 8)
    m.box(x, 1, z, x, 1 + (k % 3), z, fire[k % 3])
  }
  // Kessel (Halbkugel mit Rand)
  m.ellipsoid(16, 16, 16, 11, 10, 11, (x, y, z, nx, ny, nz) =>
    ny > 0.25 ? null : cu[(ny < -0.5 ? 0 : 1) + (Math.floor((Math.atan2(nz, nx) + 4) * 3) % 2)],
  )
  m.cylinder(16, 16, 18, 19, 11.5, (x, y, z, t, d) => (d > 0.82 ? cu[3] : null))
  // Inhalt (Marmelade)
  m.cylinder(16, 16, 17, 17, 9.6, (x, y, z) =>
    hash3(x, y, z, 5) < 0.12 ? m.pal('#e8607a', GLOSS) : m.pal('#b8283f', GLOSS),
  )
  // Rührlöffel
  const wood = pals(m, P.wood)
  m.line([19, 17, 14], [25, 29, 9], wood[2])
  m.line([20, 17, 14], [26, 29, 9], wood[1])
  // Henkel
  m.line([5, 19, 16], [4, 23, 16], cu[0])
  m.line([27, 19, 16], [28, 23, 16], cu[0])
  m.line([4, 23, 16], [28, 23, 16], cu[0])
  m.meta = { vent: [0, 20 * VOXEL, 0], lights: [[0, 3 * VOXEL, 9 * VOXEL]] }
  return m
}

/** Mühle: kleine Turmmühle aus Stein und Holz mit Flügelkreuz */
export function mill() {
  const m = tile(64)
  const stone = pals(m, P.stoneWarm)
  const plank = pals(m, P.plank)
  const roof = pals(m, P.roof)
  const sail = pals(m, ['#f4ead6', '#fbf4e4'])
  const dark = m.pal('#5e4030')
  // Steinsockel (leicht verjüngt)
  m.cylinder(
    16,
    16,
    0,
    20,
    12,
    (x, y, z) => stone[Math.floor(hash3(x >> 1, y >> 1, z >> 1, 8) * 4)],
    10.5,
  )
  // Holzturm
  m.cylinder(16, 16, 21, 38, 10, (x, y) => plank[(y >> 1) % 4], 8)
  // Tür und Fenster
  m.box(13, 0, 26, 19, 11, 28, dark)
  m.box(14, 1, 27, 18, 10, 28, m.pal('#8a6142'))
  m.box(15, 27, 23, 17, 30, 24, m.pal('#a9d8e6', GLOSS))
  // Kegeldach
  m.cylinder(16, 16, 39, 52, 10.5, (x, y) => roof[Math.min(3, (y - 39) >> 2)], 0.8)
  // Achse und Flügelkreuz vorne
  m.box(15, 36, 24, 17, 38, 28, dark)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4
    for (let r = 2; r <= 15; r++) {
      const cx = 16 + Math.cos(a) * r
      const cy = 37 + Math.sin(a) * r
      m.set(Math.round(cx), Math.round(cy), 29, plank[0])
      if (r > 4)
        for (let w = 1; w <= 3; w++) {
          const px = Math.round(cx - Math.sin(a) * w)
          const py = Math.round(cy + Math.cos(a) * w)
          m.set(px, py, 29, (r + w) % 4 === 0 ? plank[1] : sail[w & 1])
        }
    }
  }
  m.box(15, 36, 29, 17, 38, 30, dark)
  return m
}

/** Käsepresse: Holzgestell, Eisenspindel mit Handrad, Käselaib auf dem Brett */
export function cheesepress() {
  const m = tile(42)
  const wood = pals(m, P.wood)
  const dark = pals(m, P.woodDark)
  const iron = pals(m, ['#4b4247', '#625a5e', '#7d7478'], METAL)
  const cheese = pals(m, ['#f2c14e', '#f7d06a', '#ffe08a'])
  // Grundbrett
  m.box(4, 0, 6, 27, 3, 25, (x) => wood[1 + ((x >> 2) % 3)])
  // Pfosten + Querbalken
  for (const x of [5, 25]) m.box(x, 4, 13, x + 2, 32, 17, dark[1])
  m.box(5, 30, 13, 27, 33, 17, dark[2])
  // Spindel und Handrad
  m.box(15, 18, 14, 16, 38, 16, iron[1])
  m.cylinder(15.5, 15, 39, 39, 7, (x, y, z, t, d) =>
    d > 0.75 || x === 15 || z === 15 ? iron[2] : null,
  )
  // Pressplatte
  m.box(9, 16, 10, 22, 17, 20, wood[3])
  // Käselaib in Form
  m.cylinder(15.5, 15, 4, 14, 7.5, (x, y, z, t, d) =>
    d > 0.9 ? wood[0] : hash3(x, y, z, 4) < 0.06 ? cheese[0] : cheese[1 + (y > 11 ? 1 : 0)],
  )
  // daneben ein fertiger Laib
  m.cylinder(24, 24, 4, 8, 4.5, (x, y, z, t, d) => (y === 8 ? cheese[2] : cheese[1]))
  m.box(20, 4, 20, 22, 8, 22, 0)
  return m
}

/** Ölpresse: Holzbottich mit Eisenreifen, Hebelarm, Ölkrug */
export function oilpress() {
  const m = tile(40)
  const wood = pals(m, P.wood)
  const dark = pals(m, P.woodDark)
  const iron = pals(m, ['#4b4247', '#625a5e', '#7d7478'], METAL)
  const oil = pals(m, ['#d99b23', '#f0b83a', '#ffd765'], GLOSS)
  // Bottich
  m.cylinder(14, 15, 0, 16, 10, (x, y, z, t, d) =>
    d < 0.8
      ? y === 16
        ? m.pal('#5d4a1e')
        : null
      : y % 6 === 2
        ? iron[1]
        : wood[(((x + z) >> 1) % 4) + 1],
  )
  // Spindel + Hebel
  m.box(13, 16, 14, 14, 30, 15, iron[0])
  m.box(4, 28, 13, 27, 30, 16, dark[1])
  m.box(26, 26, 13, 28, 31, 16, dark[2])
  // Pressdeckel
  m.cylinder(14, 15, 14, 15, 7, wood[3])
  // Auslauf und Krug
  m.box(23, 4, 14, 26, 5, 16, wood[2])
  m.cylinder(27, 23, 0, 7, 3.2, (x, y, z, t, d) =>
    y === 7 ? m.pal('#c0a070') : d > 0.6 ? m.pal('#dfe8ea', GLOSS) : oil[1],
  )
  m.box(26, 1, 20, 28, 2, 20, oil[2])
  return m
}

/** Steinofen: Kuppel aus Feldsteinen, glühende Öffnung, kleiner Kamin */
export function oven() {
  const m = tile(44)
  const stone = pals(m, P.stoneWarm)
  const brick = pals(m, ['#b86a4f', '#c97a5c', '#d68b6c'])
  const glow = pals(m, ['#ff8a3c', '#ffb35a', '#ffe08a'], FLAME)
  // Sockel
  m.box(2, 0, 3, 29, 7, 29, (x, y, z) => stone[Math.floor(hash3(x >> 2, y >> 1, z >> 2, 2) * 4)])
  // Kuppel
  m.ellipsoid(16, 8, 16, 13, 16, 13, (x, y, z, nx, ny) =>
    ny < 0
      ? null
      : brick[Math.floor(noise3(x / 3, y / 2, z / 3, 6) * 3 + hash3(x, y, z, 7) * 0.6) % 3],
  )
  // Öffnung (Bogen) mit Glut
  for (let y = 8; y <= 16; y++)
    for (let x = 11; x <= 20; x++) {
      const r = Math.hypot(x + 0.5 - 16, Math.max(0, y - 13))
      if (r <= 4.6) for (let z = 22; z <= 29; z++) m.set(x, y, z, z < 24 ? glow[(x + y) % 3] : 0)
    }
  m.box(11, 8, 24, 20, 8, 29, stone[3])
  // Kamin
  m.box(19, 20, 9, 24, 33, 14, (x, y) => brick[(y >> 1) % 2])
  m.box(18, 34, 8, 25, 35, 15, stone[2])
  // Holzscheite seitlich
  const wood = pals(m, P.wood)
  for (let k = 0; k < 3; k++) m.cylinderAxis('z', 22, 30, 1.5 + k * 2.6, 0.5 + k, 1.3, wood[k + 1])
  m.meta = { vent: [5.5 * VOXEL, 36 * VOXEL, -4.5 * VOXEL], lights: [[0, 12 * VOXEL, 13 * VOXEL]] }
  return m
}

/** Webstuhl: Holzrahmen mit bunten Kettfäden und Stoffrolle */
export function loom() {
  const m = tile(44)
  const wood = pals(m, P.wood)
  const dark = pals(m, P.woodDark)
  const threads = pals(m, ['#5f9be0', '#f7a3bc', '#f9d55a', '#fffaf3', '#e0574f'])
  // Seitenrahmen
  for (const x of [3, 27]) {
    m.box(x, 0, 8, x + 2, 36, 10, dark[1])
    m.box(x, 0, 22, x + 2, 22, 24, dark[1])
    m.box(x, 20, 8, x + 2, 22, 24, dark[0])
  }
  // Querbäume
  m.cylinderAxis('x', 3, 29, 35, 9, 1.6, wood[2])
  m.cylinderAxis('x', 3, 29, 21, 23, 1.6, wood[2])
  // Kettfäden
  for (let x = 6; x <= 26; x++) m.line([x, 34, 9], [x, 22, 22], threads[Math.floor(x / 3) % 5])
  // Webblatt
  m.box(5, 27, 14, 27, 28, 15, wood[4])
  // Stoffrolle vorne unten
  m.cylinderAxis('x', 6, 26, 9, 25, 3.6, (x, y, z) => threads[(x >> 2) % 2 ? 0 : 1])
  // Hocker
  m.box(11, 0, 27, 21, 7, 31, (x, y) => (y === 7 ? wood[3] : x === 11 || x === 21 ? wood[1] : null))
  return m
}

// ---------- Hofprodukte (Items, 24³) ----------

function jar(content) {
  const m = icon()
  const glass = m.pal('#e8f4f6', GLOSS)
  const c = pals(m, content, GLOSS)
  m.cylinder(12, 12, 0, 13, 6.5, (x, y, z, t, d) =>
    d > 0.86 && (x + y) % 5 === 0 ? glass : c[(y > 9 ? 1 : 0) + (hash3(x, y, z, 1) < 0.1 ? 1 : 0)],
  )
  // Etikett
  m.cylinder(12, 12, 4, 8, 6.6, (x, y, z, t, d) => (d > 0.9 ? m.pal('#fff4dc') : null))
  // karierter Deckel
  m.cylinder(12, 12, 14, 15, 7.2, (x, y, z) =>
    ((x >> 1) + (z >> 1)) % 2 ? m.pal('#e0574f') : m.pal('#fffaf3'),
  )
  return m
}

function bottle(content, cork = '#c0a070') {
  const m = icon()
  const glass = m.pal('#e8f4f6', GLOSS)
  const c = pals(m, content, GLOSS)
  m.cylinder(12, 12, 0, 12, 5, (x, y, z, t, d) =>
    d > 0.85 && y % 4 === 1 ? glass : c[y > 8 ? 1 : 0],
  )
  m.cylinder(12, 12, 13, 15, 5, c[1], 2.4)
  m.cylinder(12, 12, 16, 19, 2.2, glass)
  m.cylinder(12, 12, 20, 21, 2, m.pal(cork))
  m.cylinder(12, 12, 5, 8, 5.1, (x, y, z, t, d) => (d > 0.9 ? m.pal('#fff4dc') : null))
  return m
}

const ARTISAN = {
  jam: () => jar(['#a8233a', '#c63a52', '#e0607a']),
  sauce: () => bottle(['#b9321f', '#d9472c', '#f06a4a']),
  oil: () => bottle(['#d99b23', '#f0b83a', '#ffd765'], '#8a6142'),
  cheese() {
    const m = icon()
    const c = pals(m, ['#e6b23e', '#f2c14e', '#f7d06a', '#ffe08a'])
    m.cylinder(12, 12, 0, 9, 10, (x, y, z, t, d) => {
      const a = Math.atan2(z + 0.5 - 12, x + 0.5 - 12)
      if (a > 0.1 && a < 1.2) return null // Stück herausgeschnitten
      if (hash3(x, y, z, 9) < 0.05 && d < 0.95) return c[0]
      return d > 0.94 ? c[1] : c[y > 7 ? 3 : 2]
    })
    return m
  },
  flour() {
    const m = icon()
    const sack = pals(m, ['#d9c7a3', '#e6d8bb', '#efe4cc'])
    m.blob(
      12,
      8,
      12,
      8,
      9,
      7,
      { seed: 5, amp: 0.08, freq: 0.3, clump: 0 },
      (x, y, z, nx, ny) => sack[ny > 0.4 ? 2 : (x + y) % 7 === 0 ? 0 : 1],
    )
    m.cylinder(12, 12, 16, 19, 3, m.pal('#f6f2ea'), 4.5)
    m.cylinder(12, 12, 15, 15, 3.5, m.pal('#a8774f'))
    m.box(14, 5, 18, 17, 7, 19, m.pal('#5f9be0'))
    return m
  },
  bread() {
    const m = icon()
    const c = pals(m, ['#b5713a', '#c98545', '#dc9c55', '#f0c98a'])
    m.ellipsoid(12, 3, 12, 10, 8, 7, (x, y, z, nx, ny) => {
      if (ny < 0) return null
      const score = Math.abs(((x + z * 0.6) % 6) - 3) < 0.7 && ny > 0.55
      return score ? c[3] : c[ny > 0.6 ? 2 : ny > 0.3 ? 1 : 0]
    })
    return m
  },
  pie() {
    const m = icon()
    const dish = m.pal('#ece6dc', GLOSS)
    const crust = pals(m, ['#d9a15a', '#e8b46a', '#f3c983'])
    const fill = pals(m, ['#e6762f', '#f28c3a'])
    m.cylinder(
      12,
      12,
      0,
      3,
      10.5,
      (x, y, z, t, d) => (d > 0.88 ? dish : y < 2 ? dish : fill[0]),
      11,
    )
    m.cylinder(12, 12, 4, 5, 9.6, (x, y, z, t, d) =>
      d > 0.85 ? crust[2] : x % 4 === 0 || z % 4 === 0 ? crust[1] : y === 4 ? fill[1] : null,
    )
    return m
  },
  cloth() {
    const m = icon()
    const c = pals(m, ['#5f9be0', '#7cb3ee', '#fffaf3', '#f7a3bc'])
    m.cylinderAxis('x', 3, 20, 6, 12, 6, (x, y, z, t, d) =>
      d < 0.25 ? m.pal('#c08b5b') : c[(x >> 1) % 3 === 0 ? 2 : (Math.floor(d * 4) + (x >> 2)) % 2],
    )
    // loses Ende
    m.box(3, 0, 12, 20, 0, 21, (x) => c[(x >> 1) % 3 === 0 ? 2 : 0])
    return m
  },
}

export const ARTISAN_IDS = Object.keys(ARTISAN)
export function artisanModel(id) {
  return ARTISAN[id]()
}
