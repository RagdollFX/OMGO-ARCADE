// Boden und Sonderbauten eines Chunks: Fahrbahnen, Gehwege mit Platten und Bordstein, Rasen in Flecken,
// Plätze, Höfe, Markierungen, Gullys sowie Brunnen, Pools, Hecken, Zäune, Mauern, Container, Kräne, Tanks, Felder.
//
// Decals (Markierungen, Platten, Flecken) liegen 1/256 m über ihrer Fläche statt auf einem eigenen Voxel: so bleiben
// Fahrbahn und Gehweg plan, ohne dass gleich hohe Flächen um die Tiefe streiten.
import { hash2 } from '../../omgo-farm/shared/rng.js'
import { VoxelModel } from '../../omgo-farm/voxel/model.js'
import { meshModel } from '../../omgo-farm/voxel/mesher.js'
import { VOXEL } from '../shared/config.js'
import { M } from './facade.js'
import { NY, PY, PX, NX, PZ, NZ } from './brush.js'
import { cylinderMesh } from './buildingsIndustrial.js'

const EPS = 1 / 16 // Decal-Abstand in Voxeln (1/16 Voxel = 1/256 m)

const GROUND = {
  asphalt: { c: '#2c2d30', r: 0.93 },
  lot: { c: '#303134', r: 0.92 },
  sidewalk: { c: '#9b978f', r: 0.9, tile: 16, seam: '#6f6c66', vary: 0.05 },
  plaza: { c: '#aca598', r: 0.86, tile: 32, seam: '#7e786f', alt: '#b8b1a3', vary: 0.03 },
  paving: { c: '#b2a893', r: 0.86, tile: 12, seam: '#857c6a', vary: 0.06 },
  path: { c: '#9b907c', r: 0.95, patches: ['#9b907c', '#958a76', '#a39882'] },
  concrete: { c: '#7f7c76', r: 0.94, tile: 64, seam: '#64625d', vary: 0.04 },
  yard: { c: '#67655f', r: 0.95, patches: ['#67655f', '#5f5d58', '#6e6b64', '#5a5954'] },
  grass: { c: '#4f6d38', r: 0.98, patches: ['#4b6934', '#56743c', '#4f6f37', '#5d7b42'] },
  lawn: { c: '#567b3d', r: 0.98, patches: ['#547a3b', '#5c8141', '#507436', '#5a7f3f'] },
  'lawn-worn': {
    c: '#68703f',
    r: 0.98,
    patches: ['#6a7242', '#76704c', '#5f6c3d', '#7b7454', '#626e40'],
  },
  meadow: {
    c: '#5a7642',
    r: 0.98,
    patches: ['#587540', '#617d45', '#53703c', '#6b8049', '#5d6f3e'],
  },
  dirt: { c: '#6b5843', r: 0.98, patches: ['#6b5843', '#735f48', '#63523f'] },
  sand: { c: '#c4ae84', r: 0.98, patches: ['#c4ae84', '#bba57b', '#cdb88e'] },
  shoulder: { c: '#6d6658', r: 0.98, patches: ['#6d6658', '#5f6a45', '#66604f', '#58663f'] },
  quay: { c: '#73716b', r: 0.92, tile: 48, seam: '#58564f', vary: 0.03 },
  drive: { c: '#8d8982', r: 0.92 },
  deck: { c: '#8a6a4a', r: 0.85, planks: 6 },
}

const MARKS = {
  white: { c: '#d8d6cf', r: 0.6 },
  yellow: { c: '#d6a224', r: 0.6 },
  stain: { c: '#1b1c1f', r: 0.35 },
  patch: { c: '#38393c', r: 0.9 },
  court: { c: '#2f5d74', r: 0.8 },
  courtline: { c: '#e7e3d9', r: 0.6 },
}

const toV = (m) => m / VOXEL

/** Flächen eines Chunks zeichnen. lod 1 = ohne Platten/Flecken */
export function drawGround(brush, d, lod) {
  const mats = {}
  const mat = (hex, r = 0.92, metal = 0, group = 'solid') =>
    (mats[`${hex}${r}${metal}${group}`] ??= brush.mat(hex, { rough: r, metal, group }))
  for (const g of d.ground) {
    const k = GROUND[g.kind] ?? GROUND.concrete
    const x0 = toV(g.x0)
    const z0 = toV(g.z0)
    const x1 = toV(g.x1)
    const z1 = toV(g.z1)
    const lift = g.lift ?? 0
    let y = toV(g.y) + lift + (g.flat ? EPS * 2 : 0)
    if (g.kind === 'sidewalk') {
      sidewalk(brush, d, g, mat, lod)
      continue
    }
    if (lift) brush.box(x0, toV(g.y), z0, x1, y, z1, mat(k.c, k.r), { skip: NY })
    // Kaimauer bis unter die Wasserlinie
    if (g.kind === 'quay')
      brush.box(x0, -24, z0, x1, y, z1, mat('#5f5d58', 0.95), { skip: PY | NY, gao: 0.5, gaoH: 10 })
    if (lod > 0 || (!k.tile && !k.patches && !k.planks)) {
      if (!lift) brush.quad(1, 1, y, z0, x0, z1, x1, mat(k.c, k.r))
      continue
    }
    if (k.tile) {
      // Fugen = Grundfläche, Platten leicht darüber
      if (!lift) brush.quad(1, 1, y, z0, x0, z1, x1, mat(k.seam, k.r))
      const t = k.tile
      for (let x = x0; x < x1; x += t)
        for (let z = z0; z < z1; z += t) {
          const h = hash2(x / t, z / t, 77)
          const alt = k.alt && (Math.floor(x / t) + Math.floor(z / t)) % 2 === 0
          brush.quad(
            1,
            1,
            y + EPS,
            z + 1,
            x + 1,
            Math.min(z + t, z1),
            Math.min(x + t, x1),
            mat(alt ? k.alt : k.c, k.r),
            null,
            { tint: 1 - k.vary + h * k.vary * 2 },
          )
        }
      continue
    }
    if (k.planks) {
      for (let z = z0; z < z1; z += k.planks)
        brush.quad(1, 1, y, z, x0, Math.min(z + k.planks - 1, z1), x1, mat(k.c, k.r), null, {
          tint: 0.92 + hash2(z, 3, 9) * 0.16,
        })
      continue
    }
    // Flecken (Rasen, Erde, Hof): 2-m-Zellen mit gestreuten Tönen
    const cell = 32
    if (!lift) brush.quad(1, 1, y, z0, x0, z1, x1, mat(k.c, k.r))
    for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell)
      for (let z = Math.floor(z0 / cell) * cell; z < z1; z += cell) {
        const h = hash2(x / cell, z / cell, 31)
        if (h < 0.45) continue
        const c = k.patches[Math.floor(hash2(x, z, 5) * k.patches.length)]
        const ox = Math.floor(hash2(x, z, 6) * 12)
        const oz = Math.floor(hash2(x, z, 7) * 12)
        const ax = Math.max(x0, x + ox)
        const az = Math.max(z0, z + oz)
        const bx = Math.min(x1, x + ox + 12 + Math.floor(h * 20))
        const bz = Math.min(z1, z + oz + 12 + Math.floor(hash2(x, z, 8) * 20))
        if (bx > ax && bz > az) brush.quad(1, 1, y + EPS, az, ax, bz, bx, mat(c, k.r))
      }
  }
  // Markierungen
  for (const m of d.marks) {
    const k = MARKS[m.color] ?? MARKS.white
    const y = toV(m.y ?? 0) + EPS * 3
    brush.quad(1, 1, y, toV(m.z0), toV(m.x0), toV(m.z1), toV(m.x1), mat(k.c, k.r))
  }
}

/** Gehweg: Bordstein zur Fahrbahn, Platten mit Fugen */
function sidewalk(brush, d, g, mat, lod) {
  const y = toV(g.y)
  const curb = mat('#aaa69d', 0.85)
  const x0 = toV(g.x0)
  const z0 = toV(g.z0)
  const x1 = toV(g.x1)
  const z1 = toV(g.z1)
  // Bordsteinkante (4 Voxel breit) entlang des Fahrbahnrands
  const cw = 4
  const side = g.side
  const inner = { x0, z0, x1, z1 }
  if (side === 'n') {
    brush.box(x0, 0, z0, x1, y, z0 + cw, curb, { skip: NY | PZ, gao: 0.7, gaoH: 1 })
    inner.z0 += cw
    // Ecken zum Kreuzungsviertel
    brush.quad(0, -1, x0, 0, z0 + cw, y, z1, curb)
    brush.quad(0, 1, x1, 0, z0 + cw, y, z1, curb)
  } else if (side === 's') {
    brush.box(x0, 0, z1 - cw, x1, y, z1, curb, { skip: NY | NZ, gao: 0.7, gaoH: 1 })
    inner.z1 -= cw
    brush.quad(0, -1, x0, 0, z0, y, z1 - cw, curb)
    brush.quad(0, 1, x1, 0, z0, y, z1 - cw, curb)
  } else if (side === 'w') {
    brush.box(x0, 0, z0, x0 + cw, y, z1, curb, { skip: NY | PX | PZ | NZ })
    inner.x0 += cw
  } else {
    brush.box(x1 - cw, 0, z0, x1, y, z1, curb, { skip: NY | NX | PZ | NZ })
    inner.x1 -= cw
  }
  const k = GROUND.sidewalk
  if (lod > 0) {
    brush.quad(1, 1, y, inner.z0, inner.x0, inner.z1, inner.x1, mat(k.c, k.r))
    return
  }
  brush.quad(1, 1, y, inner.z0, inner.x0, inner.z1, inner.x1, mat(k.seam, k.r))
  const t = k.tile
  for (let x = inner.x0; x < inner.x1; x += t)
    for (let z = inner.z0; z < inner.z1; z += t) {
      const h = hash2(x / t, z / t, 41)
      brush.quad(
        1,
        1,
        y + EPS,
        z + 1,
        x + 1,
        Math.min(z + t, inner.z1),
        Math.min(x + t, inner.x1),
        mat(k.c, k.r),
        null,
        { tint: 0.95 + h * 0.1 - (h > 0.93 ? 0.12 : 0) },
      )
    }
}

// ---------- Sonderbauten ----------

const modelCache = new Map()
function cached(key, build) {
  let m = modelCache.get(key)
  if (!m) modelCache.set(key, (m = build()))
  return m
}

function fountainMesh() {
  return cached('fountain', () => {
    const r = 56
    const m = new VoxelModel(r * 2 + 2, 40, r * 2 + 2, { origin: [r + 1, 0, r + 1] })
    const stone = [m.pal('#b9b2a4'), m.pal('#a69f92'), m.pal('#c7c0b2')]
    const c = r + 1
    // Becken: Ring 6 Voxel breit, 10 hoch
    m.cylinder(c, c, 0, 9, r, (x, y, z, t, d) => (d > (r - 6) / r || y < 2 ? stone[0] : null))
    m.cylinder(c, c, 10, 11, r + 1, (x, y, z, t, d) => (d > (r - 7) / (r + 1) ? stone[2] : null))
    // Säule mit zwei Schalen
    m.cylinder(c, c, 0, 30, 6, stone[1])
    m.cylinder(c, c, 18, 20, 22, stone[0])
    m.cylinder(c, c, 21, 22, 23, (x, y, z, t, d) => (d > 0.85 ? stone[2] : null))
    m.cylinder(c, c, 30, 32, 12, stone[0])
    m.cylinder(c, c, 33, 36, 3, stone[2])
    return meshModel(m, VOXEL)
  })
}

/** Kreisfläche als Zeilen (Wasser in Becken) */
function discRows(brush, cx, cz, r, y, mi) {
  for (let z = -r; z < r; z += 2) {
    const zz = z + 1
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - zz * zz)))
    if (half > 0) brush.quad(1, 1, y, cz + z, cx - half, cz + z + 2, cx + half, mi)
  }
}

export function drawFeatures(brush, d, lod) {
  const water = brush.mat('#1e4d5c', { rough: 0.05, group: 'water' })
  for (const f of d.features) {
    const base = toV(d.base)
    switch (f.kind) {
      case 'manhole': {
        const x = toV(f.x)
        const z = toV(f.z)
        const mt = brush.mat('#232428', { rough: 0.45, metal: 0.6 })
        brush.quad(1, 1, EPS * 4, z - 4, x - 6, z + 4, x + 6, mt)
        brush.quad(1, 1, EPS * 4, z - 6, x - 4, z - 4, x + 4, mt)
        brush.quad(1, 1, EPS * 4, z + 4, x - 4, z + 6, x + 4, mt)
        break
      }
      case 'fountain': {
        const x = toV(f.x)
        const z = toV(f.z)
        const y = base + 1
        if (lod > 0) {
          discRows(brush, x, z, 50, y + 8, water)
          break
        }
        brush.stamp(fountainMesh(), [x, y, z])
        discRows(brush, x, z, 50, y + 8, water)
        discRows(brush, x, z, 20, y + 21, water)
        break
      }
      case 'pool': {
        const x0 = toV(f.x0)
        const z0 = toV(f.z0)
        const x1 = toV(f.x1)
        const z1 = toV(f.z1)
        const cope = brush.mat('#efeee9', { rough: 0.6 })
        const tile = brush.mat('#7fc6d6', { rough: 0.3 })
        const pw = brush.mat('#3fa4c0', { rough: 0.04, group: 'water' })
        const y = base
        brush.box(x0 - 4, y, z0 - 4, x1 + 4, y + 2, z0, cope)
        brush.box(x0 - 4, y, z1, x1 + 4, y + 2, z1 + 4, cope)
        brush.box(x0 - 4, y, z0, x0, y + 2, z1, cope)
        brush.box(x1, y, z0, x1 + 4, y + 2, z1, cope)
        brush.quad(0, 1, x0, y - 8, z0, y + 2, z1, tile)
        brush.quad(0, -1, x1, y - 8, z0, y + 2, z1, tile)
        brush.quad(2, 1, z0, x0, y - 8, x1, y + 2, tile)
        brush.quad(2, -1, z1, x0, y - 8, x1, y + 2, tile)
        brush.quad(1, 1, y, z0, x0, z1, x1, pw)
        break
      }
      case 'hedge': {
        const x0 = toV(f.x0)
        const z0 = toV(f.z0)
        const x1 = toV(f.x1)
        const z1 = toV(f.z1)
        const h = M(f.h)
        const leaf = [
          brush.mat('#3d5e2c', { rough: 0.95 }),
          brush.mat('#46692f', { rough: 0.95 }),
          brush.mat('#365526', { rough: 0.95 }),
        ]
        const along = x1 - x0 >= z1 - z0
        const L = along ? x1 - x0 : z1 - z0
        for (let t = 0; t < L; t += 8) {
          const e = Math.min(L, t + 8)
          const hh = h - Math.floor(hash2(t, x0 + z0, 3) * 3)
          const mi = leaf[Math.floor(hash2(t, z0, 4) * 3)]
          if (along) brush.box(x0 + t, base, z0, x0 + e, base + hh, z1, mi, { gao: 0.55, gaoH: 6 })
          else brush.box(x0, base, z0 + t, x1, base + hh, z0 + e, mi, { gao: 0.55, gaoH: 6 })
        }
        break
      }
      case 'fence':
        fence(brush, f, base, lod)
        break
      case 'wall': {
        const st = brush.mat(f.color ?? '#d9d2c3', { rough: 0.8 })
        const cap = brush.mat('#b7b0a2', { rough: 0.8 })
        brush.box(toV(f.x0), base, toV(f.z0), toV(f.x1), base + M(f.h), toV(f.z1), st, {
          gao: 0.6,
          top: cap,
        })
        break
      }
      case 'container':
        container(brush, f, base, lod)
        break
      case 'crane':
        crane(brush, f, base)
        break
      case 'tank': {
        const r = Math.round(toV(f.r))
        const h = M(f.h)
        if (lod > 0) {
          brush.box(
            toV(f.x) - r,
            base,
            toV(f.z) - r,
            toV(f.x) + r,
            base + h,
            toV(f.z) + r,
            brush.mat(f.color, { rough: 0.5, metal: 0.4 }),
          )
          break
        }
        brush.stamp(
          cylinderMesh(r / 2, h / 2, [f.color, '#8a8d8f'], { bands: 20, cap: '#7b8084', scale: 2 }),
          [toV(f.x), base, toV(f.z)],
          0,
          2,
        )
        const ld = brush.mat('#3a3d40', { rough: 0.6, metal: 0.7 })
        const lx = toV(f.x) + r
        const lz = toV(f.z)
        brush.box(lx, base, lz - 3, lx + 1, base + h, lz - 2, ld)
        brush.box(lx, base, lz + 2, lx + 1, base + h, lz + 3, ld)
        for (let y = base + 4; y < base + h; y += 5)
          brush.box(lx, y, lz - 2, lx + 1, y + 1, lz + 2, ld)
        break
      }
      case 'field': {
        const x0 = toV(f.x0)
        const z0 = toV(f.z0)
        const x1 = toV(f.x1)
        const z1 = toV(f.z1)
        const soil = brush.mat('#5a4535', { rough: 1 })
        const crop = [brush.mat('#6f8f3a', { rough: 0.95 }), brush.mat('#7f9b41', { rough: 0.95 })]
        brush.quad(1, 1, base + EPS * 2, z0, x0, z1, x1, soil)
        if (lod === 0)
          for (let z = z0 + 4; z < z1 - 4; z += 12)
            brush.box(x0 + 4, base, z, x1 - 4, base + 5, z + 5, crop[(z / 12) & 1], {
              gao: 0.7,
              gaoH: 2,
            })
        break
      }
      case 'court': {
        const x0 = toV(f.x0)
        const z0 = toV(f.z0)
        const x1 = toV(f.x1)
        const z1 = toV(f.z1)
        const y = base + EPS * 2
        const c = brush.mat(MARKS.court.c, { rough: 0.8 })
        const l = brush.mat(MARKS.courtline.c, { rough: 0.6 })
        brush.quad(1, 1, y, z0, x0, z1, x1, c)
        const y2 = y + EPS
        const mx = Math.floor((x0 + x1) / 2)
        brush.quad(1, 1, y2, z0, x0, z0 + 1, x1, l)
        brush.quad(1, 1, y2, z1 - 1, x0, z1, x1, l)
        brush.quad(1, 1, y2, z0 + 1, x0, z1 - 1, x0 + 1, l)
        brush.quad(1, 1, y2, z0 + 1, x1 - 1, z1 - 1, x1, l)
        brush.quad(1, 1, y2, z0 + 1, mx, z1 - 1, mx + 1, l)
        break
      }
      default:
        break
    }
  }
}

function fence(brush, f, base, lod) {
  const x0 = toV(f.x0)
  const z0 = toV(f.z0)
  const x1 = toV(f.x1)
  const z1 = toV(f.z1)
  const h = M(f.h)
  const along = x1 - x0 >= z1 - z0
  const L = along ? x1 - x0 : z1 - z0
  const at = (t, a, b, ya, yb, mi, th = 0) => {
    if (along) brush.box(x0 + a, base + ya, z0 - th, x0 + b, base + yb, z1 + th, mi)
    else brush.box(x0 - th, base + ya, z0 + a, x1 + th, base + yb, z0 + b, mi)
  }
  if (f.style === 'chain') {
    const post = brush.mat('#8c9196', { rough: 0.45, metal: 0.8 })
    const mesh = brush.mat('#6f757a', { rough: 0.5, metal: 0.7 })
    for (let t = 0; t <= L - 2; t += 40) at(t, t, t + 2, 0, h, post)
    at(0, 0, L, h - 2, h, post)
    at(0, 0, L, 2, 3, post)
    // Maschendraht als feines Raster (nur nah)
    if (lod === 0) for (let y = 6; y < h - 2; y += 6) at(0, 0, L, y, y + 1, mesh)
    return
  }
  const wood = [
    brush.mat('#8a6a48', { rough: 0.92 }),
    brush.mat('#7d5f40', { rough: 0.92 }),
    brush.mat('#94744f', { rough: 0.92 }),
  ]
  if (lod > 0) return at(0, 0, L, 0, h, wood[0])
  for (let t = 0; t < L; t += 7)
    at(
      t,
      t,
      Math.min(L, t + 6),
      0,
      h - (t % 14 ? 0 : 1),
      wood[Math.floor(hash2(t, x0 + z0, 2) * 3)],
    )
  at(0, 0, L, h - 6, h - 4, wood[1], 1)
}

function container(brush, f, base, lod) {
  const x0 = toV(f.x0)
  const z0 = toV(f.z0)
  const x1 = toV(f.x1)
  const z1 = toV(f.z1)
  const H = 42
  for (let s = 0; s < f.stack; s++) {
    const y0 = base + s * H
    const c = brush.mat(f.colors[s], { rough: 0.6, metal: 0.4 })
    const dark = brush.mat('#2b2d30', { rough: 0.6, metal: 0.6 })
    brush.box(x0, y0, z0, x1, y0 + H, z1, c, {
      gao: s === 0 ? 0.6 : 0.85,
      gaoH: 4,
      skip: s ? NY : NY,
    })
    if (lod > 0) continue
    // Rippen an den Längsseiten, Türen an der Stirnseite
    const along = f.axis === 'x'
    const L = along ? x1 - x0 : z1 - z0
    for (let t = 6; t < L - 6; t += 6) {
      if (along) {
        brush.box(x0 + t, y0 + 3, z0 - 1, x0 + t + 2, y0 + H - 3, z0, c, { skip: NY | PY | PZ })
        brush.box(x0 + t, y0 + 3, z1, x0 + t + 2, y0 + H - 3, z1 + 1, c, { skip: NY | PY | NZ })
      } else {
        brush.box(x0 - 1, y0 + 3, z0 + t, x0, y0 + H - 3, z0 + t + 2, c, { skip: NY | PY | PX })
        brush.box(x1, y0 + 3, z0 + t, x1 + 1, y0 + H - 3, z0 + t + 2, c, { skip: NY | PY | NX })
      }
    }
    if (along) {
      for (const zz of [z0 + 8, z1 - 10])
        brush.box(x1, y0 + 2, zz, x1 + 1, y0 + H - 2, zz + 2, dark, { skip: NY | NX })
    } else
      for (const xx of [x0 + 8, x1 - 10])
        brush.box(xx, y0 + 2, z1, xx + 2, y0 + H - 2, z1 + 1, dark, { skip: NY | NZ })
  }
}

function crane(brush, f, base) {
  const x = toV(f.x)
  const z = toV(f.z)
  const h = M(f.h)
  const c = brush.mat(f.color, { rough: 0.55, metal: 0.5 })
  const dark = brush.mat('#2a2c30', { rough: 0.6, metal: 0.6 })
  const glass = brush.mat('#9fb8c4', { rough: 0.1, group: 'glass' })
  const red = brush.mat('#ff2a1f', { group: 'emissive', lit: 1 })
  const alongX = Math.abs(Math.sin(f.rot)) < 0.5
  const gap = 140
  const box = (a0, y0, b0, a1, y1, b1, mi) =>
    alongX
      ? brush.box(x + a0, y0, z + b0, x + a1, y1, z + b1, mi)
      : brush.box(x + b0, y0, z + a0, x + b1, y1, z + a1, mi)
  // Portalbeine
  for (const a of [-gap / 2, gap / 2 - 8])
    for (const b of [-60, 52]) {
      box(a, base, b, a + 8, base + h, b + 8, c)
      box(a - 4, base, b - 4, a + 12, base + 6, b + 12, dark)
    }
  // Querträger, Ausleger übers Wasser
  box(-gap / 2, base + h, -64, gap / 2, base + h + 12, 64, c)
  box(-12, base + h + 12, -64, 12, base + h + 22, 380, c)
  box(-12, base + h + 12, -260, 12, base + h + 22, -64, c)
  box(-20, base + h - 20, -40, 20, base + h, 0, c)
  box(-18, base + h - 18, 0, 18, base + h - 2, 1, glass)
  // Laufkatze + Seile + Spreader
  box(-16, base + h + 2, 200, 16, base + h + 12, 240, dark)
  box(-6, base + h - 80, 216, -4, base + h + 2, 218, dark)
  box(4, base + h - 80, 216, 6, base + h + 2, 218, dark)
  box(-30, base + h - 86, 206, 30, base + h - 80, 228, c)
  box(-3, base + h + 22, 376, 3, base + h + 28, 382, red)
}
