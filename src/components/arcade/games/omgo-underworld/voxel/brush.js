// Brush: rastergebundener Quader-Emitter für Architektur, Straßen und Gelände.
//
// Gebäude sind zu groß für dichte Voxelvolumen (ein 30-m-Turm hätte bei 1/16 m rund 50 Mio. Zellen). Stattdessen
// setzt der Brush achsparallele Quader und Flächen, deren Kanten ausschließlich auf dem Voxelraster liegen – das
// Ergebnis ist geometrisch identisch mit einem Voxelvolumen nach Greedy Meshing (große Flächen = ein Viereck),
// kostet aber nur so viele Vierecke wie es Details gibt. Jede Ecke trägt ihre Voxelkoordinate (aVox), damit der
// Shader dieselben Voxel-Fasen und -Farbnuancen zeichnet wie bei echten Voxelmodellen (farm DETAIL_GLSL).
// Komplexe Formen (Tanks, Brunnen, Kräne …) entstehen als VoxelModel, werden mit dem Greedy Mesher von OMGO FARM
// vernetzt und über stamp() in dieselben Puffer übernommen.
//
// Ausgabe je Materialgruppe (solid, glass, emissive, water) als Typed Arrays – direkt als BufferGeometry nutzbar,
// auch aus dem Web Worker (transferierbar).
import { hexToLinear } from '../../omgo-farm/voxel/colors.js'
import { VOXEL } from '../shared/config.js'

export const GROUPS = ['solid', 'glass', 'emissive', 'water']

// Flächen-Bits für box(): welche Seiten weggelassen werden
export const PX = 1
export const NX = 2
export const PY = 4
export const NY = 8
export const PZ = 16
export const NZ = 32

class Buf {
  constructor() {
    this.cap = 2048
    this.n = 0
    this.ni = 0
    this.pos = new Float32Array(this.cap * 3)
    this.nor = new Int8Array(this.cap * 3)
    this.col = new Float32Array(this.cap * 3)
    this.lit = new Float32Array(this.cap)
    this.surf = new Uint8Array(this.cap * 2)
    this.vox = new Int16Array(this.cap * 3)
    this.idx = new Uint32Array(this.cap * 1.5)
  }
  grow(need) {
    if (this.n + need <= this.cap) return
    let cap = this.cap
    while (this.n + need > cap) cap *= 2
    const g = (A, k) => {
      const a = new A.constructor(cap * k)
      a.set(A)
      return a
    }
    this.pos = g(this.pos, 3)
    this.nor = g(this.nor, 3)
    this.col = g(this.col, 3)
    this.lit = g(this.lit, 1)
    this.surf = g(this.surf, 2)
    this.vox = g(this.vox, 3)
    const idx = new Uint32Array(cap * 1.5)
    idx.set(this.idx)
    this.idx = idx
    this.cap = cap
  }
  finish() {
    if (!this.n) return null
    return {
      position: this.pos.slice(0, this.n * 3),
      normal: this.nor.slice(0, this.n * 3),
      color: this.col.slice(0, this.n * 3),
      lit: this.lit.slice(0, this.n),
      surf: this.surf.slice(0, this.n * 2),
      vox: this.vox.slice(0, this.n * 3),
      index: this.idx.slice(0, this.ni),
    }
  }
}

const AXIS_U = [1, 2, 0]
const AXIS_V = [2, 0, 1]

export class Brush {
  /** origin: Weltursprung in Metern (Chunk-Ecke); scale: Kantenlänge eines Voxels */
  constructor(origin = [0, 0, 0], scale = VOXEL) {
    this.o = origin.map((v) => v / scale)
    this.scale = scale
    this.bufs = Object.fromEntries(GROUPS.map((g) => [g, new Buf()]))
    this.mats = []
    this.matKey = new Map()
    this.quads = 0
    this._c = [0, 0, 0]
    this._q = [0, 0, 0]
  }

  /** Material registrieren: Farbe + PBR-Werte + Gruppe → Index */
  mat(hex, { rough = 0.85, metal = 0, group = 'solid', lit = 0 } = {}) {
    const key = `${hex}|${rough}|${metal}|${group}|${lit}`
    let i = this.matKey.get(key)
    if (i !== undefined) return i
    i = this.mats.length
    this.mats.push({
      color: hexToLinear(hex),
      rough: Math.round(rough * 255),
      metal: Math.round(metal * 255),
      group,
      lit,
    })
    this.matKey.set(key, i)
    return i
  }

  /**
   * Viereck senkrecht zur Achse d (0 = x, 1 = y, 2 = z) in Ebene plane (Voxel), Ausdehnung in den beiden anderen
   * Achsen: u = (d + 1) % 3, v = (d + 2) % 3. sign = Blickrichtung der Fläche. ao = Abdunklung je Ecke
   * [(u0,v0), (u1,v0), (u1,v1), (u0,v1)]. opt.tint = Helligkeit, opt.lit = Leuchtwert (Fenster/Neon).
   */
  quad(d, sign, plane, u0, v0, u1, v1, mi, ao = null, opt = null) {
    if (u1 <= u0 || v1 <= v0) return
    const m = this.mats[mi]
    const B = this.bufs[m.group]
    B.grow(4)
    const u = AXIS_U[d]
    const v = AXIS_V[d]
    const s = this.scale
    const o = this.o
    const q = this._q
    const tint = opt?.tint ?? 1
    const lit = opt?.lit ?? m.lit
    const start = B.n
    const cu = [u0, u1, u1, u0]
    const cv = [v0, v0, v1, v1]
    for (let k = 0; k < 4; k++) {
      q[d] = plane
      q[u] = cu[k]
      q[v] = cv[k]
      const n = B.n
      B.pos[n * 3] = (q[0] - o[0]) * s
      B.pos[n * 3 + 1] = (q[1] - o[1]) * s
      B.pos[n * 3 + 2] = (q[2] - o[2]) * s
      B.nor[n * 3] = d === 0 ? sign * 127 : 0
      B.nor[n * 3 + 1] = d === 1 ? sign * 127 : 0
      B.nor[n * 3 + 2] = d === 2 ? sign * 127 : 0
      const f = (ao ? ao[k] : 1) * tint
      B.col[n * 3] = m.color[0] * f
      B.col[n * 3 + 1] = m.color[1] * f
      B.col[n * 3 + 2] = m.color[2] * f
      B.lit[n] = lit
      B.surf[n * 2] = m.rough
      B.surf[n * 2 + 1] = m.metal
      B.vox[n * 3] = Math.round(q[0] - o[0])
      B.vox[n * 3 + 1] = Math.round(q[1] - o[1])
      B.vox[n * 3 + 2] = Math.round(q[2] - o[2])
      B.n++
    }
    // Diagonale nach AO wählen (wie der Greedy Mesher), Wicklung nach Blickrichtung
    const flip = ao && ao[0] + ao[2] < ao[1] + ao[3]
    const t = flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]
    if (sign > 0) for (let k = 0; k < 6; k++) B.idx[B.ni++] = start + t[k]
    else
      for (let k = 0; k < 6; k += 3) {
        B.idx[B.ni++] = start + t[k]
        B.idx[B.ni++] = start + t[k + 2]
        B.idx[B.ni++] = start + t[k + 1]
      }
    this.quads++
  }

  /**
   * Quader [x0, x1] × [y0, y1] × [z0, z1] (Voxel). opt: { skip (Bits), tint, lit,
   * gao: Bodenschatten der Seiten (Faktor an der Unterkante), gaoH: Höhe des Verlaufs (Voxel), top: Material oben }
   */
  box(x0, y0, z0, x1, y1, z1, mi, opt = {}) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return
    const skip = opt.skip ?? NY
    const gao = opt.gao ?? 1
    const top = opt.top ?? mi
    const o = { tint: opt.tint, lit: opt.lit }
    if (!(skip & PY)) this.quad(1, 1, y1, z0, x0, z1, x1, top, null, o)
    if (!(skip & NY)) this.quad(1, -1, y0, z0, x0, z1, x1, mi, [0.8, 0.8, 0.8, 0.8], o)
    // Seiten, ggf. mit Bodenschatten-Streifen
    const strip = gao < 1 ? Math.min(y1 - y0, opt.gaoH ?? 10) : 0
    const sides = (ya, yb, aoLow, aoHigh) => {
      // x-Seiten: u = y, v = z → Ecken (y0,z0),(y1,z0),(y1,z1),(y0,z1)
      const ax = [aoLow, aoHigh, aoHigh, aoLow]
      if (!(skip & PX)) this.quad(0, 1, x1, ya, z0, yb, z1, mi, ax, o)
      if (!(skip & NX)) this.quad(0, -1, x0, ya, z0, yb, z1, mi, ax, o)
      // z-Seiten: u = x, v = y → Ecken (x0,y0),(x1,y0),(x1,y1),(x0,y1)
      const az = [aoLow, aoLow, aoHigh, aoHigh]
      if (!(skip & PZ)) this.quad(2, 1, z1, x0, ya, x1, yb, mi, az, o)
      if (!(skip & NZ)) this.quad(2, -1, z0, x0, ya, x1, yb, mi, az, o)
    }
    if (strip > 0) {
      sides(y0, y0 + strip, gao, 1)
      sides(y0 + strip, y1, 1, 1)
    } else sides(y0, y1, 1, 1)
  }

  /**
   * Fertig vernetztes VoxelModel (Ergebnis von meshModel) einsetzen. at = Lage des Modell-Ursprungs in Voxeln
   * dieses Brushs, rot = Vierteldrehungen um y, k = Maßstab (Modellvoxel / Brushvoxel). Gruppen des Farm-Meshers:
   * solid → solid, glow → glass, flame → emissive.
   */
  stamp(mesh, at, rot = 0, k = 1, opt = {}) {
    const map = { solid: 'solid', glow: 'glass', flame: 'emissive' }
    const r = ((rot % 4) + 4) % 4
    const s = this.scale
    for (const [src, dst] of Object.entries(map)) {
      const g = mesh[src]
      if (!g) continue
      const B = this.bufs[opt.group?.[src] ?? dst]
      const nv = g.position.length / 3
      B.grow(nv)
      const base = B.n
      for (let n = 0; n < nv; n++) {
        let x = g.position[n * 3] / s / k
        const y = g.position[n * 3 + 1] / s / k
        let z = g.position[n * 3 + 2] / s / k
        let nx = g.normal[n * 3]
        const ny = g.normal[n * 3 + 1]
        let nz = g.normal[n * 3 + 2]
        for (let t = 0; t < r; t++) {
          ;[x, z] = [z, -x]
          ;[nx, nz] = [nz, -nx]
        }
        x = x * k + at[0]
        const yy = y * k + at[1]
        z = z * k + at[2]
        const m = B.n
        B.pos[m * 3] = (x - this.o[0]) * s
        B.pos[m * 3 + 1] = (yy - this.o[1]) * s
        B.pos[m * 3 + 2] = (z - this.o[2]) * s
        B.nor[m * 3] = Math.round(nx * 127)
        B.nor[m * 3 + 1] = Math.round(ny * 127)
        B.nor[m * 3 + 2] = Math.round(nz * 127)
        const tint = opt.tint ?? 1
        B.col[m * 3] = g.color[n * 3] * tint
        B.col[m * 3 + 1] = g.color[n * 3 + 1] * tint
        B.col[m * 3 + 2] = g.color[n * 3 + 2] * tint
        B.lit[m] = opt.lit ?? 0
        B.surf[m * 2] = g.surf[n * 2]
        B.surf[m * 2 + 1] = g.surf[n * 2 + 1]
        B.vox[m * 3] = g.vox[n * 3]
        B.vox[m * 3 + 1] = g.vox[n * 3 + 1]
        B.vox[m * 3 + 2] = g.vox[n * 3 + 2]
        B.n++
      }
      if (B.ni + g.index.length > B.idx.length) {
        const idx = new Uint32Array(Math.max(B.idx.length * 2, B.ni + g.index.length))
        idx.set(B.idx)
        B.idx = idx
      }
      for (let n = 0; n < g.index.length; n++) B.idx[B.ni++] = base + g.index[n]
      this.quads += g.index.length / 6
    }
  }

  finish() {
    const out = {}
    for (const g of GROUPS) out[g] = this.bufs[g].finish()
    out.quads = this.quads
    return out
  }
}

/** Alle ArrayBuffer eines Brush-Ergebnisses (postMessage-Transfer) */
export function brushTransferables(res) {
  const list = []
  for (const g of GROUPS) if (res[g]) for (const a of Object.values(res[g])) list.push(a.buffer)
  return list
}

// ---------- Seitenrahmen für Fassaden ----------

// Lokale Achsen einer Gebäudeseite: u = entlang (links → rechts von außen), v = Höhe, d = nach außen.
// Je Achse: [Weltachse, Vorzeichen]; Versatz aus den Gebäudekanten.
const FRAMES = {
  s: { u: [0, 1], v: [1, 1], d: [2, 1] },
  n: { u: [0, -1], v: [1, 1], d: [2, -1] },
  e: { u: [2, -1], v: [1, 1], d: [0, 1] },
  w: { u: [2, 1], v: [1, 1], d: [0, -1] },
}
const BIT = [
  [NX, PX],
  [NY, PY],
  [NZ, PZ],
]

// Lokale Weglass-Bits
export const L_IN = 1 // Rückseite (zur Wand)
export const L_OUT = 2
export const L_DOWN = 4
export const L_UP = 8
export const L_LEFT = 16
export const L_RIGHT = 32

/**
 * Rahmen einer Gebäudeseite. X0…Z1 = Gebäudekanten in Voxeln.
 * Liefert box()/face() in Seitenkoordinaten (u, v, d in Voxeln, v = absolute Höhe).
 */
export function sideFrame(brush, X0, Z0, X1, Z1, side) {
  const F = FRAMES[side]
  const off = {
    s: [X0, 0, Z1],
    n: [X1, 0, Z0],
    e: [X1, 0, Z1],
    w: [X0, 0, Z0],
  }[side]
  const len = side === 'n' || side === 's' ? X1 - X0 : Z1 - Z0
  const axisOf = { u: F.u, v: F.v, d: F.d }
  const offAxis = (ax) => off[ax]
  const world = (u, v, d) => {
    const p = [0, 0, 0]
    p[F.u[0]] = offAxis(F.u[0]) + F.u[1] * u
    p[F.v[0]] = v
    p[F.d[0]] = offAxis(F.d[0]) + F.d[1] * d
    return p
  }
  function box(u0, v0, d0, u1, v1, d1, mi, opt = {}) {
    const a = world(u0, v0, d0)
    const b = world(u1, v1, d1)
    let skip = 0
    const ls = opt.lskip ?? L_IN
    const mapBit = (axis, positive) => {
      const [wa, sg] = axisOf[axis]
      return BIT[wa][(positive ? 1 : -1) * sg > 0 ? 1 : 0]
    }
    if (ls & L_IN) skip |= mapBit('d', false)
    if (ls & L_OUT) skip |= mapBit('d', true)
    if (ls & L_DOWN) skip |= mapBit('v', false)
    if (ls & L_UP) skip |= mapBit('v', true)
    if (ls & L_LEFT) skip |= mapBit('u', false)
    if (ls & L_RIGHT) skip |= mapBit('u', true)
    brush.box(
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.min(a[2], b[2]),
      Math.max(a[0], b[0]),
      Math.max(a[1], b[1]),
      Math.max(a[2], b[2]),
      mi,
      { ...opt, skip },
    )
  }
  /** Fläche senkrecht zur lokalen Achse ax ('u' | 'v' | 'd') mit Blickrichtung dir (±1) in Ebene p */
  function face(ax, dir, p, r0a, r0b, r1a, r1b, mi, opt) {
    // r0 = Bereich der ersten, r1 = der zweiten übrigen lokalen Achse (Reihenfolge u, v, d ohne ax)
    const others = ['u', 'v', 'd'].filter((x) => x !== ax)
    const lo = { [ax]: p, [others[0]]: r0a, [others[1]]: r1a }
    const hi = { [ax]: p, [others[0]]: r0b, [others[1]]: r1b }
    const a = world(lo.u, lo.v, lo.d)
    const b = world(hi.u, hi.v, hi.d)
    const [wa, sg] = axisOf[ax]
    const u = AXIS_U[wa]
    const v = AXIS_V[wa]
    // yao = [unten, oben]: Abdunklung nach Höhe, passend zur Eckreihenfolge der Weltachse
    let ao = opt?.ao ?? null
    if (opt?.yao) {
      const [lo, hi] = opt.yao
      ao = wa === 0 ? [lo, hi, hi, lo] : wa === 2 ? [lo, lo, hi, hi] : null
    }
    brush.quad(
      wa,
      dir * sg,
      a[wa],
      Math.min(a[u], b[u]),
      Math.min(a[v], b[v]),
      Math.max(a[u], b[u]),
      Math.max(a[v], b[v]),
      mi,
      ao,
      opt,
    )
  }
  /** Wandfläche (nach außen) in der Ebene d */
  const wall = (u0, v0, u1, v1, mi, d = 0, opt) => face('d', 1, d, u0, u1, v0, v1, mi, opt)
  return { len, side, box, face, wall, world }
}
