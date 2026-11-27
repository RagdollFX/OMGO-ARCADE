// Gebäude-Modelle: Farmhaus, Marktstand, Hühnerstall, Scheune, Gewächshaus, Brunnen, Lagerschuppen,
// dazu Grundstücks-Schild und Seilzaun. Vorderseite zeigt nach +z (zur Kamera), Seite +x ist ebenfalls sichtbar.
// Jedes Modell hat einen Rand (M) für Dachüberstände; Ursprung = Mitte der Grundfläche am Boden.
// meta (in Welteinheiten relativ zum Ursprung): Schornstein, Lichtpunkte für die Nacht.
import { VoxelModel, GLOW, FLAME, SWAY } from '../voxel/model.js'
import { createRng, hash2, hash3, noise3 } from '../shared/rng.js'
import { VOXEL } from '../shared/config.js'
import { P } from './palette.js'

const T = 32 // Voxel pro Feld

function create(w, d, h, M) {
  const m = new VoxelModel(w * T + 2 * M, h, d * T + 2 * M, {
    origin: [M + (w * T) / 2, 0, M + (d * T) / 2],
  })
  m.M = M
  m.meta = { lights: [] }
  return m
}

/** Punkt in Modellkoordinaten → Welteinheiten relativ zum Ursprung */
const toWorld = (m, x, y, z) => [
  (x - m.origin[0]) * VOXEL,
  (y - m.origin[1]) * VOXEL,
  (z - m.origin[2]) * VOXEL,
]

const pals = (m, list, flags = 0) => list.map((c) => m.pal(c, flags))

/** Bruchsteine/Ziegel: versetzte Steine mit Fugen */
function masonry(
  m,
  x0,
  y0,
  z0,
  x1,
  y1,
  z1,
  shades,
  { bw = 7, bh = 4, mortar = '#8e857c', seed = 1 } = {},
) {
  const st = pals(m, shades)
  const mo = m.pal(mortar)
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    const row = Math.floor(y / bh)
    const off = (row % 2) * Math.floor(bw / 2)
    const u = x + z // entlang der Wand (funktioniert für beide sichtbaren Seiten)
    if (y % bh === 0 || (u + off) % bw === 0) return mo
    return st[Math.floor(hash2(Math.floor((u + off) / bw), row, seed) * st.length)]
  })
}

/** Senkrechte Bretter (Wände) */
function planksV(m, x0, y0, z0, x1, y1, z1, shades, { w = 5, seed = 2, gap = true } = {}) {
  const st = pals(m, shades)
  const dark = m.pal(shadeHex(shades[0], 0.82))
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    const u = x + z
    if (gap && u % w === 0) return dark
    const k = Math.floor(u / w)
    return st[
      Math.floor(
        (hash2(k, Math.floor(y / 18), seed) * 0.8 + noise3(u / 3, y / 8, 0, seed) * 0.3) *
          st.length,
      ) % st.length
    ]
  })
}

/** Waagerechte Bretter */
function planksH(m, x0, y0, z0, x1, y1, z1, shades, { h = 4, seed = 3 } = {}) {
  const st = pals(m, shades)
  const dark = m.pal(shadeHex(shades[0], 0.8))
  m.box(x0, y0, z0, x1, y1, z1, (x, y, z) => {
    if (y % h === 0) return dark
    const row = Math.floor(y / h)
    return st[Math.floor(hash2(row, Math.floor((x + z + row * 7) / 16), seed) * st.length)]
  })
}

function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16)
  const c = (v) =>
    Math.round(Math.max(0, Math.min(255, v * f)))
      .toString(16)
      .padStart(2, '0')
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`
}

/**
 * Satteldach mit First parallel zur x-Achse. Ziegelreihen, versetzte Ziegel, dunklere Unterkanten.
 * zc = Firstlage, half = halbe Tiefe (inkl. Überstand), yEave = Höhe an der Traufe, rise = Höhe bis zum First.
 */
function gableRoofX(
  m,
  { x0, x1, zc, half, yEave, rise, thick = 4, shades, seed = 5, row = 5, tile = 7 },
) {
  const st = pals(m, shades)
  const edge = m.pal(shadeHex(shades[0], 0.78))
  const ridge = m.pal(shadeHex(shades[0], 0.85))
  for (let z = Math.floor(zc - half); z <= Math.ceil(zc + half); z++) {
    const dz = Math.abs(z + 0.5 - zc)
    if (dz > half) continue
    const yt = Math.round(yEave + rise * (1 - dz / half))
    const fromEave = half - dz
    const r = Math.floor(fromEave / row)
    const bottomOfRow = Math.floor(fromEave) % row === 0
    for (let x = x0; x <= x1; x++) {
      const t = Math.floor((x + (r % 2) * Math.floor(tile / 2)) / tile)
      let c = st[Math.floor(hash2(r, t, seed) * st.length)]
      if (bottomOfRow) c = edge
      if (dz < 1.5) c = ridge
      if (x === x0 || x === x1) c = edge
      for (let y = yt - thick; y <= yt; y++) m.set(x, y, z, c)
    }
  }
}

/** Satteldach mit First parallel zur z-Achse (Giebel zeigt nach vorne) */
function gableRoofZ(
  m,
  { z0, z1, xc, half, yEave, rise, thick = 4, shades, seed = 6, row = 5, tile = 7, profile = null },
) {
  const st = pals(m, shades)
  const edge = m.pal(shadeHex(shades[0], 0.78))
  const ridge = m.pal(shadeHex(shades[0], 0.85))
  for (let x = Math.floor(xc - half); x <= Math.ceil(xc + half); x++) {
    const dx = Math.abs(x + 0.5 - xc)
    if (dx > half) continue
    const yt = Math.round(profile ? profile(dx) : yEave + rise * (1 - dx / half))
    const fromEave = half - dx
    const r = Math.floor(fromEave / row)
    const bottomOfRow = Math.floor(fromEave) % row === 0
    for (let z = z0; z <= z1; z++) {
      const t = Math.floor((z + (r % 2) * Math.floor(tile / 2)) / tile)
      let c = st[Math.floor(hash2(r, t, seed) * st.length)]
      if (bottomOfRow) c = edge
      if (dx < 1.5) c = ridge
      if (z === z1 || z === z0) c = edge
      for (let y = yt - thick; y <= yt; y++) m.set(x, y, z, c)
    }
  }
}

/**
 * Fenster in einer Wand. face 'z': Wand liegt bei z = plane (äußerste Schicht), u = x-Mitte.
 * face 'x': Wand bei x = plane, u = z-Mitte. Glas leuchtet nachts (GLOW), Rahmen und Sprossen in Weiß.
 */
function windowAt(
  m,
  face,
  plane,
  u,
  y0,
  w,
  h,
  { shutters = null, box = null, round = false, frame = P.trim } = {},
) {
  const glass = pals(m, P.glass, GLOW)
  const fr = m.pal(frame)
  const sill = m.pal(shadeHex(frame, 0.88))
  const set = (uu, y, depth, c) =>
    face === 'z' ? m.set(uu, y, plane - depth, c) : m.set(plane - depth, y, uu, c)
  const u0 = Math.round(u - w / 2)
  const u1 = u0 + w - 1
  const cu = (u0 + u1) / 2
  const cy = y0 + (h - 1) / 2
  const inside = (uu, y) => {
    if (!round) return true
    return Math.hypot((uu - cu) / (w / 2), (y - cy) / (h / 2)) <= 1
  }
  for (let uu = u0 - 1; uu <= u1 + 1; uu++)
    for (let y = y0 - 1; y <= y0 + h; y++) {
      const border = uu < u0 || uu > u1 || y < y0 || y >= y0 + h
      if (round) {
        const d = Math.hypot((uu - cu) / (w / 2 + 1), (y - cy) / (h / 2 + 1))
        if (d > 1) continue
        if (!inside(uu, y)) {
          set(uu, y, -1, fr)
          continue
        }
      } else if (border) {
        set(uu, y, -1, fr)
        set(uu, y, 0, fr)
        continue
      }
      // Glas zwei Voxel zurückgesetzt
      set(uu, y, 0, null)
      for (let dd = 0; dd < 2; dd++) {
        if (face === 'z') m.set(uu, y, plane - dd, 0)
        else m.set(plane - dd, y, uu, 0)
      }
      const mun = Math.abs(uu - cu) < 0.6 || Math.abs(y - cy) < 0.6
      const shine = (uu - u0 + (y - y0)) % 7 === 0 && y > cy
      set(uu, y, 2, mun ? fr : glass[shine ? 2 : (y - y0) / h > 0.5 ? 1 : 0])
    }
  // Fensterbank
  if (!round)
    for (let uu = u0 - 2; uu <= u1 + 2; uu++)
      for (let dd = -2; dd <= 0; dd++) set(uu, y0 - 2, dd, sill)
  if (shutters) {
    const sh = pals(m, shutters)
    for (const side of [-1, 1]) {
      const s0 = side < 0 ? u0 - 1 - 6 : u1 + 2
      for (let uu = s0; uu < s0 + 6; uu++)
        for (let y = y0 - 1; y <= y0 + h; y++)
          set(uu, y, -1, sh[(y - y0) % 4 === 0 ? 0 : uu % 3 === 0 ? 2 : 1])
    }
  }
  if (box) {
    // Blumenkasten mit kleinen Blüten
    const wood = pals(m, P.wood)
    const leaf = pals(m, P.green, SWAY)
    const fl = [P.pink[1], P.yellow[1], '#fffaf3', P.red[1], P.purple[1]].map((c) => m.pal(c, SWAY))
    for (let uu = u0 - 1; uu <= u1 + 1; uu++) {
      for (let y = y0 - 7; y <= y0 - 3; y++)
        for (let dd = -5; dd <= -1; dd++) set(uu, y, dd, wood[(y + uu) % 5 === 0 ? 0 : 2])
      for (let dd = -4; dd <= -2; dd++) {
        const r = hash3(uu, dd, 3, 7)
        set(uu, y0 - 2, dd, leaf[(r * 3) | 0])
        if (r < 0.45) set(uu, y0 - 1, dd, fl[Math.floor(hash3(uu, dd, 9) * fl.length)])
      }
    }
  }
  return toWorld(m, face === 'z' ? cu : plane + 1, cy, face === 'z' ? plane + 1 : cu)
}

/** Wandlaterne mit Flamme */
function wallLantern(m, x, y, z, face = 'z') {
  const metal = m.pal('#3d3436')
  const flame = m.pal('#ffd27a', FLAME)
  const out = (d) => (face === 'z' ? [x, z + d] : [x + d, z])
  for (let d = 0; d <= 3; d++) {
    const [a, b] = out(d)
    m.set(a, y + 6, b, metal)
  }
  const [cx, cz] = out(4)
  m.box(cx - 2, y - 1, cz - 2, cx + 2, y, cz + 2, metal)
  m.box(cx - 2, y + 5, cz - 2, cx + 2, y + 6, cz + 2, metal)
  m.box(cx - 1, y + 1, cz - 1, cx + 1, y + 4, cz + 1, flame)
  for (const [dx, dz] of [
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
  ])
    m.box(cx + dx, y + 1, cz + dz, cx + dx, y + 4, cz + dz, metal)
  m.set(cx, y + 7, cz, metal)
  return toWorld(m, cx + 0.5, y + 3, cz + 0.5)
}

// ======================================================================
// Farmhaus
// ======================================================================
export function house() {
  const M = 10
  const m = create(5, 4, 156, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  // Fundament
  masonry(m, X(6), 0, Z(10), X(154), 8, Z(118), P.stone, { seed: 11 })
  // Wände (Fachwerk)
  const plaster = pals(m, P.plaster)
  const beam = pals(m, P.woodDark)
  m.box(
    X(9),
    9,
    Z(13),
    X(151),
    64,
    Z(115),
    (x, y, z) =>
      plaster[Math.floor(noise3(x / 9, y / 9, z / 9, 3) * 2.2 + hash3(x, y, z, 1) * 0.6) % 3],
  )
  const beamC = (x, y, z) => beam[(hash3(x, y >> 2, z, 4) * 3) | 0]
  for (const [x0, z0] of [
    [9, 13],
    [147, 13],
    [9, 111],
    [147, 111],
  ])
    m.box(X(x0), 9, Z(z0), X(x0 + 4), 64, Z(z0 + 4), beamC)
  // Balken: unten, oben, Brüstung
  for (const [y0, y1] of [
    [9, 11],
    [61, 64],
    [36, 37],
  ]) {
    m.box(X(9), y0, Z(115), X(151), y1, Z(116), beamC)
    m.box(X(151), y0, Z(13), X(152), y1, Z(116), beamC)
  }
  // senkrechte Balken der Fassade
  for (const fx of [52, 104]) m.box(X(fx), 9, Z(115), X(fx + 3), 64, Z(116), beamC)
  for (const fz of [62]) m.box(X(151), 9, Z(fz), X(152), 64, Z(fz + 3), beamC)
  // Diagonalstreben in den Seitenfeldern
  for (let t = 0; t <= 22; t++) {
    m.box(X(14 + t), 38 + t, Z(115), X(15 + t), 39 + t, Z(116), beamC)
    m.box(X(146 - t), 38 + t, Z(115), X(147 - t), 39 + t, Z(116), beamC)
  }

  // Tür mit Vordach
  const doorW = [m.pal('#8a5a3a'), m.pal('#9b6743'), m.pal('#ad7750')]
  const doorFrame = m.pal(P.trim)
  m.box(X(64), 9, Z(113), X(96), 52, Z(116), 0)
  m.box(X(64), 9, Z(113), X(96), 52, Z(113), doorFrame)
  m.box(X(66), 9, Z(112), X(94), 50, Z(114), (x, y) =>
    y === 24 || y === 40 ? doorW[0] : doorW[1 + (Math.floor((x - X(66)) / 4) % 2)],
  )
  m.box(X(64), 9, Z(115), X(65), 52, Z(117), doorFrame)
  m.box(X(95), 9, Z(115), X(96), 52, Z(117), doorFrame)
  m.box(X(64), 51, Z(115), X(96), 53, Z(117), doorFrame)
  m.box(X(70), 52, Z(116), X(90), 52, Z(116), m.pal(P.trim))
  const knob = m.pal(P.gold[1])
  m.box(X(88), 29, Z(115), X(89), 30, Z(115), knob)
  // kleines Fenster in der Tür
  m.box(X(75), 40, Z(114), X(85), 46, Z(114), (x, y) =>
    x === X(80) || y === 43 ? doorFrame : m.pal(P.glass[1], GLOW),
  )
  gableRoofX(m, {
    x0: X(58),
    x1: X(102),
    zc: Z(116),
    half: 12,
    yEave: 52,
    rise: 10,
    thick: 2,
    shades: P.roof,
    seed: 21,
  })
  m.box(X(58), 50, Z(108), X(102), 62, Z(115), null)
  // Stufen
  masonry(m, X(62), 0, Z(118), X(98), 3, Z(127), P.stoneWarm, { seed: 13, bw: 9 })
  masonry(m, X(64), 4, Z(116), X(96), 7, Z(122), P.stoneWarm, { seed: 14, bw: 9 })

  // Fenster
  m.meta.lights.push(
    windowAt(m, 'z', Z(116), X(32), 22, 20, 22, {
      shutters: ['#7fae86', '#8fbd93', '#a0cba0'],
      box: true,
    }),
  )
  m.meta.lights.push(
    windowAt(m, 'z', Z(116), X(128), 22, 20, 22, {
      shutters: ['#7fae86', '#8fbd93', '#a0cba0'],
      box: true,
    }),
  )
  windowAt(m, 'x', X(152), Z(38), 26, 18, 20, { shutters: ['#7fae86', '#8fbd93', '#a0cba0'] })
  windowAt(m, 'x', X(152), Z(90), 26, 18, 20, {
    shutters: ['#7fae86', '#8fbd93', '#a0cba0'],
    box: true,
  })

  // Dach (First entlang x) + Giebeldreiecke
  const half = 64
  gableRoofX(m, {
    x0: X(-2),
    x1: X(162),
    zc: Z(64),
    half,
    yEave: 58,
    rise: 64,
    thick: 5,
    shades: P.roof,
    seed: 23,
  })
  for (let z = Z(13); z <= Z(115); z++) {
    const dz = Math.abs(z + 0.5 - Z(64))
    const yt = Math.round(58 + 64 * (1 - dz / half)) - 6
    if (yt <= 64) continue
    m.box(X(9), 65, z, X(151), yt, z, (x, y) =>
      x >= X(150) ? plaster[(hash3(x, y, z) * 3) | 0] : plaster[1],
    )
    m.box(X(151), 65, z, X(152), Math.min(yt, 66), z, beamC)
  }
  // Giebel-Rundfenster
  m.meta.lights.push(windowAt(m, 'x', X(152), Z(64), 86, 13, 13, { round: true }))
  // Schornstein
  masonry(m, X(112), 70, Z(30), X(127), 140, Z(45), P.stoneWarm, { seed: 17, bw: 8 })
  masonry(m, X(110), 141, Z(28), X(129), 144, Z(47), P.stone, { seed: 18, bw: 8 })
  m.box(X(115), 142, Z(33), X(124), 144, Z(42), m.pal('#2b2326'))
  m.meta.chimney = toWorld(m, X(119.5), 146, Z(37.5))
  // Laterne neben der Tür
  m.meta.lights.push(wallLantern(m, X(102), 36, Z(116)))
  // Büsche an den Ecken
  const leaf = (x, y, z, nx, ny) =>
    m.pal(
      P.leafOak[
        Math.max(0, Math.min(4, Math.floor((ny + 1) * 2 + hash3(x >> 1, y >> 1, z >> 1, 2))))
      ],
      SWAY,
    )
  m.blob(X(150), 9, Z(124), 9, 8, 7, { seed: 3, amp: 0.2, freq: 0.2 }, leaf)
  m.blob(X(14), 9, Z(123), 8, 7, 6, { seed: 4, amp: 0.2, freq: 0.2 }, leaf)
  m.meta.door = toWorld(m, X(80), 0, Z(128))
  return m
}

// ======================================================================
// Marktstand
// ======================================================================
export function stall() {
  const M = 6
  const m = create(2, 1, 84, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  planksH(m, X(4), 0, Z(10), X(60), 22, Z(26), P.plank, { seed: 31 })
  m.box(X(2), 23, Z(8), X(62), 25, Z(28), (x) => m.pal(P.wood[3 + (x % 9 === 0 ? -2 : 0)]))
  // Pfosten
  const post = pals(m, P.wood.slice(0, 3))
  for (const [x, z] of [
    [4, 9],
    [58, 9],
    [4, 25],
    [58, 25],
  ])
    m.box(X(x), 0, Z(z), X(x + 2), z < 20 ? 74 : 62, Z(z + 2), (xx, y) => post[(y >> 3) % 3])
  // Markise: Streifen, gewellte Vorderkante
  const stripes = [m.pal('#f7a3bc'), m.pal('#fff4ea')]
  const stripesD = [m.pal('#e88aa6'), m.pal('#efe2d4')]
  for (let z = Z(2); z <= Z(36); z++) {
    const t = (z - Z(2)) / (Z(36) - Z(2))
    const y = Math.round(76 - t * 14)
    for (let x = X(0); x <= X(64); x++) {
      const s = Math.floor((x - X(0)) / 6) % 2
      m.set(x, y, z, stripes[s]).set(x, y - 1, z, stripesD[s])
      if (z === Z(36)) {
        const drop = (x - X(0)) % 6 < 3 ? 4 : 2
        for (let k = 1; k <= drop; k++) m.set(x, y - 1 - k, z, stripesD[s])
      }
    }
  }
  // Kisten mit Ware auf der Theke
  const crate = pals(m, P.wood)
  const goods = [P.orange, P.red, P.green, P.yellow]
  for (let k = 0; k < 4; k++) {
    const x0 = X(6 + k * 14)
    m.box(x0, 26, Z(11), x0 + 11, 31, Z(24), (x, y, z) =>
      y === 26 || x === x0 || x === x0 + 11 || z === Z(11) || z === Z(24)
        ? crate[((y + x) % 3) + 1]
        : null,
    )
    const g = pals(m, goods[k])
    for (let a = 0; a < 7; a++) {
      const cx = x0 + 2.5 + (a % 3) * 3.2
      const cz = Z(13.5) + Math.floor(a / 3) * 3.6
      m.sphere(cx, 32, cz, 2.1, (x, y) => g[y > 32 ? 2 : 1])
    }
  }
  // Tafel mit Münze
  const board = m.pal('#3c4a42')
  m.box(X(26), 6, Z(27), X(38), 18, Z(27), board)
  m.sphere(X(32), 12.5, Z(28), 3.4, (x, y) => m.pal(P.gold[y > 13 ? 2 : 1]))
  // Kürbis daneben
  const pk = pals(m, P.orange)
  m.ellipsoid(
    X(62),
    4,
    Z(30),
    6,
    4.2,
    5,
    (x, y, z) => pk[Math.cos(Math.atan2(z - Z(30), x - X(62)) * 8) > 0.5 ? 0 : 1],
  )
  m.box(X(62), 8, Z(30), X(62), 10, Z(30), m.pal('#6b7a34'))
  return m
}

// ======================================================================
// Hühnerstall
// ======================================================================
export function coop() {
  const M = 8
  const m = create(4, 3, 110, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  const post = pals(m, P.woodDark)
  for (const [x, z] of [
    [18, 12],
    [106, 12],
    [18, 66],
    [106, 66],
  ])
    m.box(X(x), 0, Z(z), X(x + 3), 6, Z(z + 3), post[1])
  planksV(m, X(16), 6, Z(10), X(110), 54, Z(70), P.coop, { seed: 41 })
  const trim = m.pal(P.trim)
  for (const [x, z] of [
    [16, 10],
    [107, 10],
    [16, 67],
    [107, 67],
  ])
    m.box(X(x), 6, Z(z), X(x + 3), 54, Z(z + 3), trim)
  m.box(X(16), 6, Z(69), X(110), 8, Z(70), trim)
  // Dach (First entlang x)
  gableRoofX(m, {
    x0: X(10),
    x1: X(116),
    zc: Z(40),
    half: 38,
    yEave: 50,
    rise: 30,
    thick: 4,
    shades: P.roofSage,
    seed: 43,
  })
  for (let z = Z(10); z <= Z(70); z++) {
    const dz = Math.abs(z + 0.5 - Z(40))
    const yt = Math.round(50 + 30 * (1 - dz / 38)) - 5
    if (yt > 54) m.box(X(16), 55, z, X(110), yt, z, m.pal(P.coop[1]))
  }
  // Tür + Rampe
  m.box(X(54), 6, Z(68), X(72), 28, Z(70), m.pal('#4a3426'))
  m.box(X(52), 6, Z(70), X(53), 30, Z(71), trim)
  m.box(X(73), 6, Z(70), X(74), 30, Z(71), trim)
  m.box(X(52), 29, Z(70), X(74), 30, Z(71), trim)
  const ramp = pals(m, P.plank)
  for (let z = Z(71); z <= Z(92); z++) {
    const y = Math.round(6 - ((z - Z(71)) / 21) * 6)
    m.box(X(56), Math.max(0, y - 1), z, X(70), y, z, (x) =>
      (z - Z(71)) % 4 === 0 ? ramp[0] : ramp[2],
    )
  }
  // Rundfenster + Nistkasten
  m.meta.lights.push(windowAt(m, 'z', Z(70), X(90), 30, 12, 12, { round: true }))
  m.meta.lights.push(windowAt(m, 'x', X(110), Z(40), 28, 14, 12, {}))
  planksV(m, X(111), 18, Z(16), X(122), 34, Z(36), P.coop, { seed: 44 })
  m.box(X(110), 35, Z(14), X(124), 37, Z(38), m.pal(P.roofSage[1]))
  const straw = pals(m, P.straw)
  m.box(X(123), 19, Z(18), X(123), 22, Z(34), straw[1])
  // Stroh auf dem Boden
  m.box(X(46), 0, Z(80), X(84), 0, Z(96), (x, y, z) =>
    hash3(x, y, z, 5) < 0.35 ? straw[(hash3(x, z, 1) * 4) | 0] : null,
  )
  // Wetterhahn
  const vane = m.pal('#4a4045')
  m.box(X(63), 78, Z(40), X(63), 92, Z(40), vane)
  m.box(X(58), 90, Z(40), X(68), 91, Z(40), vane)
  m.box(X(60), 93, Z(40), X(66), 96, Z(40), m.pal(P.gold[1]))
  return m
}

// ======================================================================
// Scheune
// ======================================================================
export function barn() {
  const M = 10
  const m = create(5, 4, 156, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  masonry(m, X(6), 0, Z(8), X(154), 5, Z(120), P.stone, { seed: 51 })
  planksV(m, X(8), 6, Z(10), X(152), 74, Z(118), P.barn, { seed: 52, w: 6 })
  const trim = m.pal(P.trim)
  for (const [x, z] of [
    [8, 10],
    [149, 10],
    [8, 115],
    [149, 115],
  ])
    m.box(X(x), 6, Z(z), X(x + 3), 74, Z(z + 3), trim)
  // Mansarddach (First entlang z): steil unten, flach oben
  const xc = X(80)
  const profile = (dx) => (dx > 52 ? 74 + ((88 - dx) / 36) * 44 : 118 + ((52 - dx) / 52) * 22)
  gableRoofZ(m, {
    z0: Z(2),
    z1: Z(126),
    xc,
    half: 88,
    profile,
    thick: 5,
    shades: P.roofSlate,
    seed: 53,
  })
  // Giebelwand vorne/hinten füllen
  for (let x = X(8); x <= X(152); x++) {
    const yt = Math.round(profile(Math.abs(x + 0.5 - xc))) - 6
    if (yt > 74)
      m.box(x, 75, Z(10), x, yt, Z(118), (xx, y, z) =>
        z >= Z(117)
          ? m.pal(P.barn[Math.floor(hash2(Math.floor(x / 6), 0, 52) * 4)])
          : m.pal(P.barn[1]),
      )
  }
  // Großes Tor mit weißem X
  const door = pals(m, ['#b24f48', '#bf5a52'])
  m.box(X(46), 6, Z(118), X(114), 62, Z(119), (x, y) => door[Math.floor((x - X(46)) / 6) % 2])
  const xb = (x, y) => {
    const u = (x - X(46)) / 34
    const v = (y - 6) / 56
    const lu = u % 1
    return Math.abs(lu - v) < 0.07 || Math.abs(1 - lu - v) < 0.07
  }
  m.box(X(46), 6, Z(120), X(114), 62, Z(120), (x, y) =>
    xb(x, y) || x <= X(48) || x >= X(112) || x === X(80) || y <= 8 || y >= 60 ? trim : null,
  )
  // Heuboden
  const hay = pals(m, P.straw)
  m.box(X(66), 84, Z(116), X(94), 106, Z(119), 0)
  m.box(X(66), 84, Z(116), X(94), 106, Z(116), (x, y, z) => hay[(hash3(x, y, z, 3) * 4) | 0])
  m.box(X(64), 82, Z(119), X(96), 83, Z(120), trim)
  m.box(X(64), 107, Z(119), X(96), 108, Z(120), trim)
  m.box(X(64), 82, Z(119), X(65), 108, Z(120), trim)
  m.box(X(95), 82, Z(119), X(96), 108, Z(120), trim)
  m.meta.lights.push(toWorld(m, X(80), 96, Z(121)))
  // Seitenfenster
  m.meta.lights.push(windowAt(m, 'x', X(152), Z(40), 34, 16, 16, {}))
  windowAt(m, 'x', X(152), Z(88), 34, 16, 16, {})
  // Heuballen
  for (const [x, z, h] of [
    [128, 124, 0],
    [142, 124, 0],
    [135, 124, 12],
  ]) {
    m.box(X(x - 6), h, Z(z - 5), X(x + 6), h + 11, Z(z + 5), (xx, y, zz) =>
      y === h + 4 || y === h + 8 ? m.pal('#b98a3c') : hay[(hash3(xx, y, zz, 8) * 4) | 0],
    )
  }
  m.meta.lights.push(wallLantern(m, X(120), 46, Z(118)))
  return m
}

// ======================================================================
// Gewächshaus
// ======================================================================
export function greenhouse() {
  const M = 6
  const m = create(4, 4, 104, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  masonry(m, X(6), 0, Z(6), X(122), 10, Z(122), ['#c77a5f', '#d4876a', '#b96e55'], {
    seed: 61,
    bw: 8,
    mortar: '#e8d8c8',
  })
  const frame = m.pal(P.trim)
  const glass = pals(m, ['#b8e3df', '#c9ece6', '#daf4ef'], GLOW)
  const plant = pals(m, P.leafApple, SWAY)
  const frameAt = (u, y) => u % 16 === 0 || y === 11 || y === 36 || y === 62
  // Wände aus Glas mit Sprossen; hinter dem Glas scheinen Pflanzen durch (in die Glasschicht gemalt)
  const pane = (u, y, x, z) => {
    if (frameAt(u, y)) return frame
    if (y < 34 && noise3(x / 7, y / 7, z / 7, 9) > 0.55)
      return plant[Math.floor(noise3(x / 4, y / 4, z / 4, 3) * 5)]
    return glass[(Math.floor(u / 16) + Math.floor(y / 26)) % 3]
  }
  m.box(X(8), 11, Z(8), X(120), 62, Z(120), (x, y, z) => {
    const sideX = x === X(8) || x === X(120)
    if (!sideX && z !== Z(8) && z !== Z(120)) return null
    return pane(sideX ? z - Z(8) : x - X(8), y, x, z)
  })
  // Glasdach (First entlang x) und Giebeldreiecke
  for (let z = Z(4); z <= Z(124); z++) {
    const dz = Math.abs(z + 0.5 - Z(64))
    if (dz > 60) continue
    const yt = Math.round(62 + 30 * (1 - dz / 60))
    for (let x = X(6); x <= X(122); x++) {
      const c =
        (x - X(6)) % 16 === 0 || dz < 1.5 || Math.round(dz) % 20 === 0 || x === X(6) || x === X(122)
          ? frame
          : glass[(x + z) % 3]
      for (let y = yt - 2; y <= yt; y++) m.set(x, y, z, c)
    }
    if (z >= Z(8) && z <= Z(120))
      for (const x of [X(8), X(120)])
        for (let y = 63; y < yt - 2; y++)
          m.set(x, y, z, frameAt(z - Z(8), y) || y === 63 ? frame : glass[(y + z) % 3])
  }
  // Tür
  m.box(X(56), 11, Z(120), X(72), 48, Z(121), (x, y) =>
    x === X(56) || x === X(72) || y === 48 || y === 30 ? frame : glass[2],
  )
  // Pflanzkübel vorne
  const pot = pals(m, ['#c77a5f', '#d4876a'])
  for (const x of [X(30), X(98)]) {
    m.box(x - 7, 0, Z(124), x + 7, 7, Z(128), (xx, y) => pot[y % 3 === 0 ? 0 : 1])
    m.blob(
      x,
      10,
      Z(126),
      8,
      4,
      3,
      { seed: x, amp: 0.2, freq: 0.3 },
      (xx, y, z) => plant[(hash3(xx, y, z) * 5) | 0],
    )
  }
  m.meta.lights.push(toWorld(m, X(64), 40, Z(121)))
  return m
}

// ======================================================================
// Brunnen
// ======================================================================
export function well() {
  const M = 4
  const m = create(2, 2, 84, M)
  const c = M + 32
  const stone = pals(m, P.stone)
  const mortar = m.pal('#857c75')
  m.cylinder(c, c, 0, 20, 20, (x, y, z) => {
    const a = Math.atan2(z - c, x - c)
    const row = Math.floor(y / 4)
    const k = Math.floor((a + Math.PI) * 4 + (row % 2) * 0.5)
    return y % 4 === 0 || k % 3 === 0 ? mortar : stone[Math.floor(hash2(k, row, 3) * 5)]
  })
  m.cylinder(c, c, 21, 23, 21.5, m.pal(P.stone[4]))
  m.cylinder(c, c, 6, 23, 14, 0)
  m.cylinder(c, c, 5, 15, 14, (x, y, z) =>
    y === 15 ? m.pal(hash3(x, y, z) < 0.1 ? '#b9ecf2' : P.water) : null,
  )
  const wood = pals(m, P.wood)
  for (const x of [c - 22, c + 20]) m.box(x, 20, c - 2, x + 2, 62, c + 1, wood[1])
  m.box(c - 22, 50, c - 1, c + 22, 51, c, wood[0])
  // Seil und Eimer
  const rope = m.pal('#d8c09a')
  m.box(c, 30, c, c, 49, c, rope)
  m.cylinder(c, c, 24, 30, 4, (x, y) => (y === 27 ? m.pal(P.metal[1]) : wood[2]), 4.6)
  m.cylinder(c, c, 26, 30, 3, 0)
  m.cylinder(c, c, 29, 29, 3, m.pal(P.water))
  // Kurbel
  m.box(c + 23, 50, c, c + 24, 50, c + 5, m.pal(P.metal[0]))
  gableRoofX(m, {
    x0: c - 28,
    x1: c + 28,
    zc: c,
    half: 26,
    yEave: 58,
    rise: 16,
    thick: 3,
    shades: P.roof,
    seed: 71,
  })
  return m
}

// ======================================================================
// Lagerschuppen
// ======================================================================
export function shed() {
  const M = 8
  const m = create(3, 3, 96, M)
  const X = (fx) => M + fx
  const Z = (fz) => M + fz
  masonry(m, X(6), 0, Z(10), X(90), 3, Z(88), P.stone, { seed: 81 })
  planksV(m, X(8), 4, Z(12), X(88), 58, Z(86), ['#8c5f3e', '#9c6b47', '#ab7850'], {
    seed: 82,
    w: 6,
  })
  // Pultdach (fällt nach vorne ab)
  const roof = pals(m, P.roofSlate)
  for (let z = Z(6); z <= Z(94); z++) {
    const y = Math.round(78 - ((z - Z(6)) / 88) * 22)
    for (let x = X(4); x <= X(92); x++) {
      const row = Math.floor((Z(94) - z) / 5)
      const c =
        (Z(94) - z) % 5 === 0
          ? roof[0]
          : roof[1 + Math.floor(hash2(row, Math.floor((x + (row % 2) * 3) / 7), 83) * 3)]
      m.box(x, y - 3, z, x, y, z, c)
    }
    if (z >= Z(12) && z <= Z(86)) m.box(X(8), 59, z, X(88), y - 4, z, m.pal('#9c6b47'))
  }
  // Schiebetor mit Schiene
  const door = pals(m, ['#b98656', '#c79362'])
  m.box(X(26), 4, Z(86), X(64), 48, Z(88), (x, y) =>
    y === 4 || y === 48 || x === X(26) || x === X(64)
      ? m.pal('#6d4a36')
      : door[Math.floor((x - X(26)) / 5) % 2],
  )
  for (let t = 0; t <= 38; t++)
    m.box(
      X(26 + t),
      4 + Math.round(t * 1.15),
      Z(89),
      X(27 + t),
      5 + Math.round(t * 1.15),
      Z(89),
      m.pal('#6d4a36'),
    )
  m.box(X(22), 50, Z(88), X(68), 51, Z(89), m.pal(P.metal[0]))
  m.meta.lights.push(windowAt(m, 'z', Z(88), X(77), 26, 10, 12, {}))
  m.meta.lights.push(windowAt(m, 'x', X(88), Z(48), 26, 14, 12, {}))
  // Brennholzstapel an der Seite
  const ring = [m.pal('#dcb582'), m.pal('#c8995f')]
  const bark = pals(m, P.bark)
  for (let row = 0; row < 4; row++)
    for (let k = 0; k < 6 - (row % 2); k++) {
      const cz = Z(62) + k * 4.4 + (row % 2) * 2.2
      const cy = 2.5 + row * 4
      m.cylinderAxis('x', X(89), X(95), cy, cz, 2.3, (x, y, z, t, d) =>
        x === X(95) ? ring[d < 0.5 ? 0 : 1] : bark[(hash3(x, y, z) * 4) | 0],
      )
    }
  // Rechen und Schaufel an der Wand
  const handle = m.pal('#c08b5b')
  m.line([X(14), 4, Z(89)], [X(17), 44, Z(87)], handle)
  m.box(X(13), 42, Z(87), X(21), 43, Z(88), m.pal(P.metal[1]))
  m.line([X(20), 4, Z(89)], [X(22), 40, Z(87)], handle)
  m.box(X(18), 4, Z(89), X(23), 10, Z(90), m.pal(P.metal[0]))
  return m
}

// ======================================================================
// Grundstücks-Schild und Seilzaun
// ======================================================================
export function sign() {
  const m = new VoxelModel(30, 44, 10, { origin: [15, 0, 5] })
  const post = pals(m, P.woodDark)
  m.box(13, 0, 4, 16, 30, 6, post[1])
  const board = pals(m, P.plank)
  m.box(2, 20, 6, 27, 38, 7, (x, y) =>
    y === 20 || y === 38 || x === 2 || x === 27 ? m.pal('#8a5a3a') : board[(y >> 2) % 3],
  )
  const red = m.pal('#d9534f')
  m.box(5, 33, 8, 24, 35, 8, red)
  // Münze und Pfeil
  m.sphere(10, 27.5, 8, 3.2, m.pal(P.gold[1]))
  m.box(16, 27, 8, 23, 28, 8, m.pal('#5b3b2a'))
  m.box(21, 25, 8, 21, 30, 8, m.pal('#5b3b2a'))
  m.box(22, 26, 8, 22, 29, 8, m.pal('#5b3b2a'))
  return m
}

export function borderPost() {
  const m = new VoxelModel(6, 20, 6, { origin: [3, 0, 3] })
  m.box(1, 0, 1, 4, 16, 4, (x, y) => m.pal(P.woodDark[(y >> 2) % 3]))
  m.box(1, 17, 1, 4, 17, 4, m.pal(P.wood[2]))
  return m
}

/** Seil zwischen zwei Pfosten (entlang x, ein Feld lang) mit leichtem Durchhang */
export function borderRope() {
  const m = new VoxelModel(32, 20, 4, { origin: [0, 0, 2] })
  const rope = [m.pal('#d8c09a'), m.pal('#c9ae84')]
  for (let x = 0; x < 32; x++) {
    const sag = Math.round(Math.sin((x / 31) * Math.PI) * 3)
    m.set(x, 13 - sag, 2, rope[x % 2])
    m.set(x, 6 - Math.round(sag * 0.6), 2, rope[(x + 1) % 2])
  }
  return m
}
