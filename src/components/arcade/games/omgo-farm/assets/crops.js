// Pflanzen-Modelle: je Pflanze fünf eigenständige Wachstumsstadien (kein bloßes Skalieren) und Beete.
// Stadien: 0 Keimling · 1 jung · 2 mittel · 3 fast reif · 4 erntereif. Alle Modelle stehen mittig auf einem Feld.
import { VoxelModel, SWAY } from '../voxel/model.js'
import { createRng, hash3, noise3 } from '../shared/rng.js'
import { P } from './palette.js'

const S = 32 // Modellgröße = ein Feld
const C = 16 // Mitte

function base(h = 48) {
  return new VoxelModel(S, h, S, { origin: [C, 0, C] })
}

const greens = (m) => P.green.map((c) => m.pal(c, SWAY))

/** Kleiner Erdhügel mit Saatkorn – gemeinsamer Start aller Pflanzen */
function seedMound(m, spots = [[C, C]]) {
  const dirt = P.soilDry.map((c) => m.pal(c))
  for (const [x, z] of spots) {
    m.ellipsoid(x, 0, z, 3.2, 2, 3.2, (xx, yy, zz) => dirt[1 + ((hash3(xx, yy, zz, 3) * 3) | 0)])
  }
}

/** Sprössling: zwei Keimblätter */
function sprout(m, x, z, h = 3, col = null) {
  const g = col ?? greens(m)
  m.line([x, 1, z], [x, h, z], g[1])
  m.set(x - 1, h + 1, z, g[2])
    .set(x + 1, h + 1, z, g[2])
    .set(x - 2, h + 1, z, g[3])
    .set(x + 2, h + 1, z, g[3])
}

/** Federblatt (Karotte): Stiel mit kleinen Seitenfiedern */
function featherLeaf(m, x, z, a, len, rise, g) {
  const ex = x + Math.cos(a) * len
  const ez = z + Math.sin(a) * len
  m.line([x, 1, z], [ex, rise, ez], g[1])
  const steps = Math.ceil(len)
  for (let s = 2; s <= steps; s += 2) {
    const t = s / steps
    const px = x + (ex - x) * t
    const py = 1 + (rise - 1) * t
    const pz = z + (ez - z) * t
    m.set(Math.round(px - Math.sin(a)), Math.round(py + 1), Math.round(pz + Math.cos(a)), g[2])
    m.set(Math.round(px + Math.sin(a)), Math.round(py + 1), Math.round(pz - Math.cos(a)), g[3])
  }
}

function leafFan(m, x, z, n, len, rise, g, seed, spread = 0.4) {
  const rng = createRng(seed)
  for (let k = 0; k < n; k++)
    featherLeaf(
      m,
      x,
      z,
      (k / n) * Math.PI * 2 + rng() * spread,
      len * (0.75 + rng() * 0.35),
      rise * (0.8 + rng() * 0.4),
      g,
    )
}

// ---------- Karotte ----------
function carrot(stage) {
  const m = base(26)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 2)
    return m
  }
  const orange = P.orange.map((c) => m.pal(c))
  const sizes = [null, [4, 5, 7], [6, 7, 10], [8, 9, 13], [9, 10, 14]][stage]
  leafFan(m, C, C, sizes[0], sizes[1], sizes[2], g, 40 + stage)
  if (stage >= 3) {
    // Karottenkopf schaut aus dem Boden
    const h = stage === 4 ? 3 : 1
    m.cylinder(
      C,
      C,
      0,
      h,
      stage === 4 ? 3.2 : 2.4,
      (x, y) => orange[y === h ? 2 : y % 2 ? 0 : 1],
      stage === 4 ? 2.6 : 2,
    )
  }
  return m
}

// ---------- Kartoffel ----------
function potato(stage) {
  const m = base(26)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 2)
    return m
  }
  const rng = createRng(60 + stage)
  const r = [0, 5, 8, 10, 11][stage]
  const h = [0, 5, 8, 11, 12][stage]
  // breite, rundliche Blätter in Büscheln
  const leaf = (x, y, z, nx, ny) =>
    g[Math.min(3, Math.max(0, Math.floor((ny + 1) * 1.6 + hash3(x >> 1, y >> 1, z >> 1, 6) * 1.2)))]
  m.line([C, 0, C], [C, h - 2, C], g[0])
  const n = stage + 2
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rng() * 0.5
    const d = r * 0.55
    m.ellipsoid(
      C + Math.cos(a) * d,
      h * 0.55 + rng() * 2,
      C + Math.sin(a) * d,
      3.4 + stage * 0.4,
      2.2 + stage * 0.3,
      3.4 + stage * 0.4,
      leaf,
    )
  }
  m.ellipsoid(C, h * 0.7, C, 3 + stage * 0.6, 2.5 + stage * 0.4, 3 + stage * 0.6, leaf)
  if (stage >= 3) {
    const petal = m.pal(stage === 4 ? '#f2e9ff' : '#ffffff', SWAY)
    const mid = m.pal('#f5cd4e', SWAY)
    for (let k = 0; k < stage; k++) {
      const a = rng() * Math.PI * 2
      const x = Math.round(C + Math.cos(a) * r * 0.4)
      const z = Math.round(C + Math.sin(a) * r * 0.4)
      const y = m.top(x, z) + 1
      m.set(x, y, z, mid)
        .set(x + 1, y, z, petal)
        .set(x - 1, y, z, petal)
        .set(x, y, z + 1, petal)
        .set(x, y, z - 1, petal)
    }
  }
  if (stage === 4) {
    const skin = [m.pal('#c99a5e'), m.pal('#d8ab6e')]
    m.ellipsoid(C + 7, 0.6, C + 6, 3.2, 2.2, 2.6, (x, y) => skin[y > 0 ? 1 : 0])
    m.ellipsoid(C - 6, 0.4, C + 8, 2.6, 1.8, 2.2, skin[0])
  }
  return m
}

// ---------- Weizen ----------
function wheat(stage) {
  const m = base(36)
  if (stage === 0) {
    seedMound(m, [
      [11, 11],
      [21, 11],
      [11, 21],
      [21, 21],
    ])
    for (const [x, z] of [
      [11, 11],
      [21, 21],
    ])
      sprout(m, x, z, 2)
    return m
  }
  const g = greens(m)
  const gold = P.straw.map((c) => m.pal(c, SWAY))
  const rng = createRng(80 + stage)
  const h = [0, 7, 14, 21, 24][stage]
  for (let x = 6; x <= 26; x += 3)
    for (let z = 6; z <= 26; z += 3) {
      const jx = x + rng.int(-1, 1)
      const jz = z + rng.int(-1, 1)
      if (stage < 2 && rng() < 0.45) continue
      const hh = h + rng.int(-2, 2)
      const lean = (rng() - 0.5) * 2
      const stalk =
        stage === 4 ? gold[3] : stage === 3 ? (rng() < 0.4 ? gold[0] : g[2]) : g[1 + (rng() < 0.5)]
      m.line([jx, 0, jz], [jx + lean, hh, jz], stalk)
      if (stage >= 2 && rng() < 0.4)
        m.set(jx + (rng() < 0.5 ? 1 : -1), Math.round(hh * 0.4), jz, g[2])
      if (stage >= 3) {
        // Ähre: dicker Kopf mit Körnern
        const ex = Math.round(jx + lean)
        const ce = stage === 4 ? [gold[1], gold[2]] : [g[3], gold[0]]
        for (let y = hh + 1; y <= hh + 4; y++) {
          m.set(ex, y, jz, ce[y % 2])
          if (y < hh + 4) m.set(ex + ((y % 2) * 2 - 1), y, jz, ce[(y + 1) % 2])
        }
        if (stage === 4) m.set(ex, hh + 5, jz, gold[3])
      }
    }
  return m
}

// ---------- Erdbeere ----------
function strawberry(stage) {
  const m = base(22)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 2)
    return m
  }
  const rng = createRng(100 + stage)
  const n = [0, 3, 5, 7, 7][stage]
  const len = [0, 5, 7, 9, 9][stage]
  // dreiteilige Blätter an Stielen
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rng() * 0.4
    const ex = C + Math.cos(a) * len
    const ez = C + Math.sin(a) * len
    const y = 3 + stage
    m.line([C, 0, C], [ex, y, ez], g[0])
    for (let l = -1; l <= 1; l++) {
      const la = a + l * 0.7
      m.ellipsoid(
        ex + Math.cos(la) * 2,
        y + 0.5,
        ez + Math.sin(la) * 2,
        2.2,
        0.9,
        2.2,
        g[l === 0 ? 3 : 2],
      )
    }
  }
  if (stage >= 3) {
    const white = m.pal('#fffaf3', SWAY)
    const yel = m.pal('#f5cd4e', SWAY)
    const red = P.red.map((c) => m.pal(c, SWAY))
    const seedC = m.pal('#ffe28a', SWAY)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3
      const x = Math.round(C + Math.cos(a) * (len + 1.5))
      const z = Math.round(C + Math.sin(a) * (len + 1.5))
      if (stage === 3) {
        const y = 4
        m.set(x, y, z, yel)
          .set(x + 1, y, z, white)
          .set(x - 1, y, z, white)
          .set(x, y, z + 1, white)
          .set(x, y, z - 1, white)
      } else {
        m.ellipsoid(x, 2.2, z, 2, 2.6, 2, (xx, yy, zz, nx, ny) =>
          ny > 0.6 ? g[1] : hash3(xx, yy, zz, 9) < 0.18 ? seedC : red[ny > 0 ? 1 : 0],
        )
      }
    }
  }
  return m
}

// ---------- Tomate ----------
function tomato(stage) {
  const m = base(48)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 3)
    return m
  }
  const stake = [m.pal('#b88a5a'), m.pal('#a17548')]
  const rng = createRng(120 + stage)
  const h = [0, 9, 18, 28, 30][stage]
  if (stage >= 2) m.box(C + 3, 0, C - 3, C + 4, h + 4, C - 2, (x, y) => stake[y % 6 === 0 ? 1 : 0])
  m.line([C, 0, C], [C + 1, h, C - 1], g[0])
  const leaf = (x, y, z, nx, ny) =>
    g[Math.min(3, Math.max(1, Math.floor((ny + 1) * 1.4 + hash3(x >> 1, y >> 1, z >> 1, 3))))]
  for (let y = 4; y <= h; y += 5) {
    const a = rng() * Math.PI * 2
    for (const s of [0, Math.PI]) {
      const r = 4 + (y / h) * 2
      m.ellipsoid(C + Math.cos(a + s) * r, y, C + Math.sin(a + s) * r, 3.4, 2, 3.4, leaf)
    }
  }
  m.ellipsoid(C, h, C, 3.4, 2.6, 3.4, leaf)
  if (stage >= 3) {
    const fruit =
      stage === 4
        ? P.red.map((c) => m.pal(c, SWAY))
        : [m.pal('#8fc35a', SWAY), m.pal('#a7d06a', SWAY), m.pal('#bfdc7c', SWAY)]
    const cal = m.pal('#3f7d35', SWAY)
    const spots = [
      [C + 5, h * 0.45, C + 4],
      [C - 5, h * 0.6, C + 3],
      [C + 3, h * 0.75, C + 5],
      [C - 2, h * 0.35, C + 6],
      [C + 6, h * 0.62, C - 3],
    ]
    for (const [x, y, z] of spots) {
      m.ellipsoid(x, y, z, 2.6, 2.4, 2.6, (xx, yy, zz, nx, ny, nz) =>
        ny > 0.75 ? cal : fruit[nx + nz > 0.6 && ny > 0 ? 2 : ny > -0.3 ? 1 : 0],
      )
    }
  }
  return m
}

// ---------- Sonnenblume ----------
function sunflower(stage) {
  const m = base(64)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 3)
    return m
  }
  const h = [0, 8, 20, 36, 42][stage]
  m.swayBase = 0
  m.cylinder(C, C, 0, h, 1.4, g[0], 1)
  // große Blätter paarweise
  for (let y = 4; y < h - 4; y += 7) {
    const a = (y * 1.7) % (Math.PI * 2)
    for (const s of [0, Math.PI]) {
      const dx = Math.cos(a + s)
      const dz = Math.sin(a + s)
      m.ellipsoid(
        C + dx * 5,
        y,
        C + dz * 5,
        4 * Math.abs(dx) + 1.6,
        1.2,
        4 * Math.abs(dz) + 1.6,
        (x, yy, z, nx, ny) => g[ny > 0 ? 3 : 2],
      )
    }
  }
  if (stage === 1) {
    m.ellipsoid(C, h + 1, C, 3, 1.5, 3, g[2])
    return m
  }
  if (stage === 2) {
    m.ellipsoid(C, h + 1, C, 2.4, 2, 2.4, g[3])
    return m
  }
  if (stage === 3) {
    // grüne Knospe
    m.ellipsoid(C + 1, h + 2, C + 1, 4, 3.2, 4, (x, y, z, nx, ny) =>
      ny > 0.5 ? m.pal('#d8c95a', SWAY) : g[1],
    )
    return m
  }
  // Blüte neigt sich zur Kamera (+x/+z)
  const petal = P.yellow.map((c) => m.pal(c, SWAY))
  const seedC = [m.pal('#6b4226', SWAY), m.pal('#7f5230', SWAY), m.pal('#94633a', SWAY)]
  const cx = C + 2
  const cy = h + 4
  const cz = C + 2
  const nx = 0.5
  const nz = 0.5
  const ny = 0.7
  for (let x = cx - 12; x <= cx + 12; x++)
    for (let y = cy - 12; y <= cy + 12; y++)
      for (let z = cz - 12; z <= cz + 12; z++) {
        const dx = x + 0.5 - cx
        const dy = y + 0.5 - cy
        const dz = z + 0.5 - cz
        const along = dx * nx + dy * ny + dz * nz
        if (Math.abs(along) > 1.2) continue
        const px = dx - along * nx
        const py = dy - along * ny
        const pz = dz - along * nz
        const r = Math.hypot(px, py, pz)
        const ang = Math.atan2(py, px + pz)
        if (r < 5.2) m.set(x, y, z, seedC[Math.floor(hash3(x, y, z, 4) * 2 + (r < 2.5 ? 1 : 0))])
        else if (r < 9.6 + Math.cos(ang * 12) * 1.6 && along > -0.6)
          m.set(x, y, z, petal[r > 8 ? 2 : r > 6.5 ? 1 : 0])
      }
  return m
}

// ---------- Kürbis ----------
function pumpkin(stage) {
  const m = base(26)
  const g = greens(m)
  if (stage === 0) {
    seedMound(m)
    sprout(m, C, C, 2)
    return m
  }
  const rng = createRng(140 + stage)
  // Ranken mit großen Blättern über das ganze Feld
  const vines = stage + 1
  for (let k = 0; k < vines; k++) {
    const a = (k / vines) * Math.PI * 2 + rng() * 0.5
    const len = 5 + stage * 2.2
    const ex = C + Math.cos(a) * len
    const ez = C + Math.sin(a) * len
    m.line([C, 1, C], [ex, 1, ez], g[0])
    m.ellipsoid(
      ex,
      2.5,
      ez,
      3 + stage * 0.35,
      1.6 + stage * 0.2,
      3 + stage * 0.35,
      (x, y, z, nx, ny) => g[ny > 0.2 ? 3 : 2],
    )
    if (stage >= 2 && rng() < 0.5) {
      const yel = m.pal('#f6c445', SWAY)
      m.set(Math.round(ex), 5 + Math.round(stage * 0.3), Math.round(ez), yel)
    }
  }
  m.ellipsoid(C, 3, C, 3.5, 3, 3.5, g[2])
  if (stage >= 2) {
    const size = [0, 0, 3.4, 5.8, 9][stage]
    const cols =
      stage === 4
        ? P.orange.map((c) => m.pal(c))
        : stage === 3
          ? [m.pal('#c9b44a'), m.pal('#d6c25a'), m.pal('#e1cf6c')]
          : [m.pal('#7fae4f'), m.pal('#8fbd58'), m.pal('#9fca62')]
    const px = C + 3
    const pz = C + 4
    const py = size * 0.7
    m.ellipsoid(px, py, pz, size * 1.12, size * 0.8, size, (x, y, z, nx, ny) => {
      const a = Math.atan2(z + 0.5 - pz, x + 0.5 - px)
      const rib = Math.cos(a * 8)
      return cols[rib > 0.55 ? 0 : ny > 0.45 && rib < -0.2 ? 2 : 1]
    })
    const stem = m.pal('#6b7a34')
    m.box(px, Math.round(py + size * 0.8) - 1, pz, px, Math.round(py + size * 0.8) + 1, pz, stem)
    m.set(px + 1, Math.round(py + size * 0.8) + 1, pz, stem)
  }
  return m
}

const BUILDERS = { carrot, potato, wheat, strawberry, tomato, sunflower, pumpkin }

/** Modell einer Pflanze in einem Stadium */
export function cropModel(id, stage) {
  const b = BUILDERS[id]
  if (!b) throw new Error(`Unbekannte Pflanze ${id}`)
  const m = b(Math.max(0, Math.min(4, Number(stage) || 0)))
  if (!m.swayBase) m.swayBase = 0
  return m
}

/** Beet: lockere, aufgehäufte Erde mit drei weichen Furchen und kleinen Klumpen; wet = dunkel und feucht glänzend */
export function soil(wet = false, v = 0) {
  const m = new VoxelModel(S, 6, S, { origin: [C, 0, C] })
  const sh = (wet ? P.soilWet : P.soilDry).map((c) => m.pal(c))
  const clod = m.pal(wet ? '#7a5643' : '#b4805a')
  const glint = m.pal('#9a7a66')
  for (let x = 1; x < S - 1; x++)
    for (let z = 1; z < S - 1; z++) {
      const ex = Math.min(x - 1, S - 2 - x)
      const ez = Math.min(z - 1, S - 2 - z)
      if (ex + ez < 3) continue
      const edge = Math.min(ex, ez)
      const furrow = Math.cos(((z - 1) / (S - 2)) * Math.PI * 6)
      let h = 2 + (furrow > 0.1 ? 1 : 0) + (noise3(x / 3, 0, z / 3, 21 + v) > 0.64 ? 1 : 0)
      if (edge === 0) h = hash3(x, 1, z, v) < 0.5 ? 1 : 2
      else if (edge === 1) h = Math.min(h, 2)
      for (let y = 0; y < h; y++) {
        const t =
          y / 4 + (noise3(x / 4, y, z / 4, 3 + v) - 0.5) * 0.7 + (furrow > 0.1 ? 0.12 : -0.08)
        m.set(x, y, z, sh[Math.max(0, Math.min(sh.length - 1, Math.floor(t * sh.length)))])
      }
      const r = hash3(x, h, z, 9 + v)
      if (edge > 1 && r < 0.035) m.set(x, h, z, clod)
      else if (wet && edge > 1 && r > 0.975) m.set(x, h - 1, z, glint)
    }
  // ein paar Kiesel
  const pebble = m.pal(P.stone[3])
  for (let k = 0; k < 4; k++) {
    const x = 4 + Math.floor(hash3(k, v, 1) * 24)
    const z = 4 + Math.floor(hash3(k, v, 2) * 24)
    m.set(x, m.top(x, z) + 1, z, pebble)
  }
  return m
}
