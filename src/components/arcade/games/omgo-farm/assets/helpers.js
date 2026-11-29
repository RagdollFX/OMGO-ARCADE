// Hofhelfer: Sprinkler in drei Stufen, Futtertrog, Sammelkiste, Erntehelfer (je ein Feld) und der
// Steinbruch in drei Ausbaustufen (2×2 Felder).
import { VoxelModel, METAL, GLOSS, GLOW, SWAY } from '../voxel/model.js'
import { hash3, noise3 } from '../shared/rng.js'
import { P } from './palette.js'

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))
const tile = (h = 32) => new VoxelModel(32, h, 32, { origin: [16, 0, 16] })

// Farbstufen der drei Sprinkler: Kupfer · Silber · Gold
const TIERS = [
  { metal: ['#9c5530', '#b86a3c', '#d4864f', '#e8a56c'], nozzles: 4, r: 3.5, h: 9 },
  { metal: ['#7d8590', '#949ca6', '#adb4bc', '#cfd5dc'], nozzles: 8, r: 4.5, h: 11 },
  { metal: ['#c9952e', '#e7b545', '#f5cd5e', '#ffe7a0'], nozzles: 8, r: 5.5, h: 13 },
]

/** Sprinkler: Standrohr aus dem Boden mit Düsenkopf; höhere Stufen sind größer und glänzender */
export function sprinkler(tier = 1) {
  const t = TIERS[Math.max(0, Math.min(2, tier - 1))]
  const m = tile(t.h + 8)
  const metal = pals(m, t.metal, METAL)
  const stone = pals(m, P.stone)
  const water = m.pal('#7fd3e6', GLOSS)
  // Fundament aus Feldsteinen
  m.cylinder(16, 16, 0, 1, 6, (x, y, z) => stone[Math.floor(hash3(x >> 1, y, z >> 1, 7) * 4)])
  // Standrohr
  m.cylinder(16, 16, 2, t.h, 1.6, (x, y) => metal[y % 4 === 0 ? 0 : 1])
  // Kopf: Scheibe + Kuppel
  m.cylinder(16, 16, t.h + 1, t.h + 1, t.r, metal[2])
  m.ellipsoid(16, t.h + 2, 16, t.r - 1, 2.5, t.r - 1, (x, y, z, nx, ny) =>
    ny < 0 ? null : metal[ny > 0.6 ? 3 : 2],
  )
  // Düsen rundherum mit kleinen Wassertropfen
  for (let k = 0; k < t.nozzles; k++) {
    const a = (k / t.nozzles) * Math.PI * 2
    const x = Math.round(16 + Math.cos(a) * (t.r + 0.5))
    const z = Math.round(16 + Math.sin(a) * (t.r + 0.5))
    m.set(x, t.h + 1, z, metal[0])
    if (k % 2 === 0)
      m.set(
        Math.round(16 + Math.cos(a) * (t.r + 2)),
        t.h + 2,
        Math.round(16 + Math.sin(a) * (t.r + 2)),
        water,
      )
  }
  // Goldene Stufe: kleiner Edelstein obenauf
  if (tier >= 3) m.box(16, t.h + 5, 16, 16, t.h + 6, 16, m.pal('#5fd0e0', GLOSS))
  return m
}
export const sprinkler2 = () => sprinkler(2)
export const sprinkler3 = () => sprinkler(3)

/** Futtertrog: langer Holztrog auf Füßen, mit Heu gefüllt */
export function trough() {
  const m = tile(18)
  const wood = pals(m, P.wood)
  const dark = pals(m, P.woodDark)
  const straw = pals(m, P.straw, SWAY)
  // Füße
  for (const x of [5, 25]) for (const z of [9, 22]) m.box(x, 0, z, x + 1, 4, z + 1, dark[1])
  // Trog: Wanne (innen hohl)
  m.box(3, 5, 8, 28, 12, 23, (x, y, z) => {
    const wall = x === 3 || x === 28 || z === 8 || z === 23 || y === 5
    if (!wall) return null
    return (y + (x >> 2)) % 4 === 0 ? wood[1] : wood[(y >> 1) % 2 ? 2 : 3]
  })
  // Heu
  m.box(4, 6, 9, 27, 11, 22, (x, y, z) =>
    y === 11 && hash3(x, y, z, 2) < 0.35 ? null : straw[Math.floor(hash3(x, y, z, 5) * 4)],
  )
  for (let k = 0; k < 14; k++) {
    const x = 5 + ((k * 7) % 22)
    const z = 10 + ((k * 5) % 12)
    m.line([x, 12, z], [x + (k % 3) - 1, 13, z + ((k >> 1) % 3) - 1], straw[k % 4])
  }
  // Metallbänder an den Enden
  const band = m.pal(P.metal[0], METAL)
  m.box(6, 5, 8, 6, 12, 23, (x, y, z) => (z === 8 || z === 23 || y === 5 ? band : null))
  m.box(25, 5, 8, 25, 12, 23, (x, y, z) => (z === 8 || z === 23 || y === 5 ? band : null))
  return m
}

/** Sammelkiste: rote Holzkiste mit Deckel und Ei-Schild */
export function collector() {
  const m = tile(26)
  const red = pals(m, P.barn)
  const plank = pals(m, P.plank)
  const dark = m.pal(P.woodDark[0])
  m.box(5, 0, 6, 26, 15, 25, (x, y, z) => {
    const edge = (x === 5 || x === 26) + (z === 6 || z === 25) + (y === 0 || y === 15)
    if (edge >= 2) return dark
    return y % 5 === 0 ? red[0] : red[(Math.floor(y / 5) + ((x + z) >> 2)) % 3 ? 2 : 1]
  })
  // Deckel (leicht überstehend)
  m.box(4, 16, 5, 27, 17, 26, (x, y, z) => (y === 17 ? plank[(x >> 2) % 2 ? 1 : 2] : plank[0]))
  // Griff
  m.box(13, 18, 15, 18, 18, 16, dark)
  // Schild vorne: Ei auf hellem Grund
  m.box(11, 5, 26, 20, 12, 26, m.pal(P.plaster[1]))
  m.ellipsoid(15.5, 8.5, 26, 2, 3, 0.6, m.pal('#f6e3c0', GLOSS))
  // Beschläge
  const iron = m.pal('#4b4247', METAL)
  for (const x of [7, 24]) m.box(x, 13, 26, x + 1, 17, 26, iron)
  return m
}

/** Erntehelfer: Holzgestell mit Strohhut und großem Weidenkorb */
export function harvester() {
  const m = tile(50)
  const wood = pals(m, P.wood)
  const straw = pals(m, P.straw)
  const basket = ['#a8743f', '#bd8749', '#d29d5c'].map((c) => m.pal(c))
  const cloth = pals(m, P.denim)
  // Mittelpfosten und Arme
  m.box(15, 0, 15, 16, 38, 16, wood[1])
  m.box(6, 28, 15, 25, 29, 16, wood[2])
  // Weste
  m.box(11, 20, 13, 20, 30, 18, (x, y) => cloth[(y + x) % 5 === 0 ? 0 : 1])
  // Kopf (Jutesack) und Strohhut
  m.sphere(15.5, 35, 15.5, 4, m.pal('#d9c08c'))
  m.set(14, 36, 19, m.pal(P.dark)).set(17, 36, 19, m.pal(P.dark))
  m.cylinder(15.5, 15.5, 39, 39, 8, (x, y, z) => straw[Math.floor(hash3(x, y, z, 1) * 4)])
  m.cylinder(15.5, 15.5, 40, 43, 4.2, (x, y) => straw[y === 41 ? 0 : 2])
  m.cylinder(15.5, 15.5, 40, 40, 4.5, m.pal(P.red[1]))
  // Korb vor dem Bauch mit Gemüse
  m.cylinder(
    16,
    22,
    2,
    12,
    7,
    (x, y, z, t, d) => (d < 0.78 && y > 2 ? null : basket[(x + y + z) % 3]),
    7.8,
  )
  const veg = [P.orange[1], P.red[1], P.yellow[1], P.green[2]].map((c) => m.pal(c, GLOSS))
  for (let k = 0; k < 10; k++)
    m.sphere(12 + ((k * 3) % 9), 12 + (k % 2), 19 + ((k * 5) % 7), 1.6, veg[k % 4])
  // Korbhenkel
  m.line([9, 12, 22], [16, 19, 22], basket[1])
  m.line([16, 19, 22], [23, 12, 22], basket[1])
  return m
}

/**
 * Steinbruch (2×2 Felder = 64×64 Voxel): Felskuppe hinten links mit abgebauter, heller Bruchkante,
 * davor Kiesplatz, Steinhaufen und Spitzhacke. Stufe 2 bekommt einen Holzkran mit Seilwinde,
 * Stufe 3 zusätzlich Schienen mit beladener Lore und eine Laterne.
 * Die Kamera blickt von +x/+z – Fels hinten (kleine x/z), Arbeitsplatz vorne.
 */
export function quarry(tier = 1) {
  const m = new VoxelModel(64, 46, 64, { origin: [32, 0, 32] })
  const stone = pals(m, P.stone)
  const cut = pals(m, P.stoneWarm)
  const moss = pals(m, P.moss)
  const dirt = pals(m, P.dirt)
  const wood = pals(m, P.wood)
  const dark = pals(m, P.woodDark)
  const iron = m.pal('#4b4247', METAL)
  const clamp = (t) => Math.max(0, Math.min(0.999, t))

  // Kiesplatz
  m.box(3, 0, 3, 60, 0, 60, (x, y, z) => {
    const h = hash3(x >> 1, 0, z >> 1, 31)
    return h < 0.3 ? stone[1 + Math.floor(h * 6)] : dirt[Math.floor(hash3(x, 0, z, 32) * 4)]
  })

  // Felskuppe: Moos oben, helle Bruchkante zur Kamera hin (ny klein, nx/nz > 0)
  const rockPaint = (x, y, z, nx, ny, nz) => {
    if (ny > 0.6 && noise3(x / 5, y / 5, z / 5, 41) > 0.5) return moss[(hash3(x, y, z, 2) * 3) | 0]
    if (ny < 0.45 && (nx > 0.35 || nz > 0.35) && y > 1)
      return cut[Math.floor(hash3(x >> 2, y >> 1, z >> 2, 43) * 4)]
    return stone[
      Math.floor(
        clamp((ny + 1) * 0.32 + (noise3(x / 6, y / 6, z / 6, 42) - 0.5) * 0.7 + 0.1) * stone.length,
      )
    ]
  }
  m.blob(
    20,
    8,
    20,
    17,
    17,
    16,
    { seed: 41, amp: 0.16, freq: 0.12, clump: 0.05, cell: 3 },
    rockPaint,
  )
  m.blob(41, 4, 13, 12, 11, 9, { seed: 44, amp: 0.2, freq: 0.16 }, rockPaint)
  m.blob(13, 3, 41, 9, 9, 11, { seed: 45, amp: 0.2, freq: 0.16 }, rockPaint)
  // Bruchstufen: herausgeschnittene Quader an der Kante
  for (const [x, y, z, w, h, d] of [
    [28, 1, 30, 6, 5, 5],
    [33, 1, 24, 5, 4, 6],
    [24, 1, 35, 5, 3, 4],
  ])
    m.box(
      x,
      y,
      z,
      x + w,
      y + h,
      z + d,
      (vx, vy, vz) =>
        cut[(vy === y + h ? 3 : 1) + (hash3(vx >> 1, vy, vz >> 1, 47) < 0.3 ? -1 : 0)],
    )

  // Steinhaufen (Ausbeute) vorne rechts
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4
    const r = 2 + (k % 5)
    const x = 47 + Math.cos(a) * r
    const z = 46 + Math.sin(a) * r
    const y = 1 + (k < 5 ? 4 : k < 10 ? 2 : 0)
    m.ellipsoid(x, y, z, 2.6, 2, 2.6, cut[(k * 3) % 4])
  }
  m.ellipsoid(47, 7, 46, 2.4, 2, 2.4, cut[3])

  // Spitzhacke an den Fels gelehnt
  m.line([36, 1, 38], [31, 13, 33], wood[1])
  m.line([37, 1, 38], [32, 13, 33], wood[2])
  m.line([28, 12, 33], [35, 14, 33], iron)
  m.line([28, 11, 33], [29, 12, 33], iron)

  if (tier >= 2) {
    // Holzkran: zwei Pfosten, Querbalken über die Bruchkante, Seil mit hängendem Steinblock, Winde
    for (const z of [26, 40]) {
      m.box(44, 0, z, 45, 30, z + 1, dark[1])
      m.line([44, 1, z - 4], [44, 16, z], dark[0]) // Strebe
    }
    m.box(30, 31, 25, 47, 32, 42, (x, y, z) => (z >= 32 && z <= 34 ? wood[2] : null))
    m.box(42, 29, 26, 46, 30, 41, (x, y, z) => (z === 26 || z === 41 ? null : wood[1]))
    m.line([32, 30, 33], [32, 19, 33], m.pal('#d9c08c'))
    m.box(29, 15, 30, 35, 18, 36, (x, y, z) => cut[1 + ((x + y + z) % 3)])
    m.cylinderAxis('z', 30, 37, 9, 47, 2.2, (x, y, z) => (z === 30 || z === 37 ? dark[0] : wood[3]))
    m.box(47, 0, 32, 48, 8, 33, dark[1])
    m.line([48, 10, 33], [51, 12, 33], iron) // Kurbel
  }

  if (tier >= 3) {
    // Schienen mit Schwellen entlang x, darauf eine beladene Lore
    for (let x = 6; x <= 60; x += 4) m.box(x, 1, 52, x + 1, 1, 61, wood[0])
    for (const z of [54, 59]) m.box(6, 2, z, 60, 2, z, iron)
    const cart = pals(m, ['#7d8590', '#949ca6', '#adb4bc'], METAL)
    m.box(20, 3, 52, 33, 11, 61, (x, y, z) => {
      const wall = x === 20 || x === 33 || z === 52 || z === 61 || y === 3
      if (!wall) return null
      return y === 11 || y === 3 ? cart[0] : cart[(x + y) % 4 === 0 ? 0 : 1]
    })
    for (const x of [22, 31]) for (const z of [52, 61]) m.cylinderAxis('z', z, z, 3, x, 1.8, iron)
    m.ellipsoid(26.5, 11, 56.5, 6, 3, 4, (x, y, z, nx, ny) =>
      ny < 0 ? null : cut[Math.floor(hash3(x, y, z, 51) * 4)],
    )
    // Laterne am Kranpfosten
    m.box(45, 24, 41, 47, 27, 43, m.pal('#ffd27a', GLOW))
    m.box(45, 28, 41, 47, 28, 43, iron)
    m.box(45, 23, 41, 47, 23, 43, iron)
  }
  return m
}
export const quarry1 = () => quarry(1)
export const quarry2 = () => quarry(2)
export const quarry3 = () => quarry(3)
