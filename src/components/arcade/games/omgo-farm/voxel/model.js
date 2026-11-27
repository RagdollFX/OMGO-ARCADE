// VoxelModel: dichtes Voxel-Volumen mit Palette – die Grundlage aller Modelle von OMGO FARM.
//
// Jedes Voxel speichert einen Palettenindex (0 = leer). Farben werden mit pal('#hex', flags) registriert;
// flags markieren Voxel, die im Wind schwingen (SWAY) oder nachts leuchten (GLOW = Fensterglas,
// FLAME = Flamme/Lampe). Formen (Quader, Ellipsoide, Zylinder, Kapseln, verrauschte Blobs, Linien)
// nehmen als Farbe einen Index oder eine Funktion (x, y, z, …) → Index | null (null = auslassen, 0 = löschen).
//
// Koordinaten: x nach rechts, y nach oben, z nach vorne. origin = Voxel-Koordinate des Drehpunkts
// (Standard: Mitte der Unterseite). Kein three.js – läuft auch im Web Worker und in Node-Tests.
import { noise3, hash3 } from '../shared/rng.js'

export const SWAY = 1
export const GLOW = 2
export const FLAME = 4
/** PBR-Oberflächen: METAL = Metall (glänzend, metallisch), GLOSS = glatt (Glas, Glasur, Kupfer poliert …) */
export const METAL = 8
export const GLOSS = 16

export class VoxelModel {
  constructor(sx, sy, sz, { origin = null, swayBase = 0 } = {}) {
    this.sx = sx
    this.sy = sy
    this.sz = sz
    this.data = new Uint8Array(sx * sy * sz)
    this.palette = [null]
    this.paletteKey = new Map()
    this.origin = origin ?? [sx / 2, 0, sz / 2]
    this.swayBase = swayBase
  }

  /** Farbe registrieren → Palettenindex (gleiche Farbe + Flags = gleicher Index) */
  pal(hex, flags = 0) {
    const key = `${hex}|${flags}`
    let i = this.paletteKey.get(key)
    if (i !== undefined) return i
    if (this.palette.length >= 255) return this.nearest(hex, flags)
    i = this.palette.length
    this.palette.push({ hex, flags })
    this.paletteKey.set(key, i)
    return i
  }

  nearest(hex, flags) {
    const n = parseInt(hex.slice(1), 16)
    let best = 1
    let bd = Infinity
    for (let i = 1; i < this.palette.length; i++) {
      const p = this.palette[i]
      if (p.flags !== flags) continue
      const m = parseInt(p.hex.slice(1), 16)
      const d =
        Math.abs(((n >> 16) & 255) - ((m >> 16) & 255)) +
        Math.abs(((n >> 8) & 255) - ((m >> 8) & 255)) +
        Math.abs((n & 255) - (m & 255))
      if (d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }

  idx(x, y, z) {
    return x + this.sx * (y + this.sy * z)
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz
  }

  get(x, y, z) {
    return this.inside(x, y, z) ? this.data[this.idx(x, y, z)] : 0
  }

  set(x, y, z, c) {
    if (c == null || !this.inside(x, y, z)) return this
    this.data[this.idx(x, y, z)] = c
    return this
  }

  /** Nur bereits gefüllte Voxel umfärben */
  paint(x, y, z, c) {
    if (c == null || !this.get(x, y, z)) return this
    this.data[this.idx(x, y, z)] = c
    return this
  }

  _put(x, y, z, color, args) {
    const c = typeof color === 'function' ? color(x, y, z, ...args) : color
    if (c != null) this.set(x, y, z, c)
  }

  /** Quader inklusive Grenzen */
  box(x0, y0, z0, x1, y1, z1, color) {
    const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)]
    const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)]
    const [az, bz] = [Math.min(z0, z1), Math.max(z0, z1)]
    for (let x = Math.max(0, ax); x <= Math.min(this.sx - 1, bx); x++)
      for (let y = Math.max(0, ay); y <= Math.min(this.sy - 1, by); y++)
        for (let z = Math.max(0, az); z <= Math.min(this.sz - 1, bz); z++)
          this._put(x, y, z, color, [])
    return this
  }

  /** Ellipsoid um (cx, cy, cz). color(x, y, z, nx, ny, nz, d) erhält die normierte Lage (-1…1) und den Abstand d. */
  ellipsoid(cx, cy, cz, rx, ry, rz, color) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
          if (!this.inside(x, y, z)) continue
          const nx = (x + 0.5 - cx) / rx
          const ny = (y + 0.5 - cy) / ry
          const nz = (z + 0.5 - cz) / rz
          const d = nx * nx + ny * ny + nz * nz
          if (d <= 1) this._put(x, y, z, color, [nx, ny, nz, Math.sqrt(d)])
        }
    return this
  }

  sphere(cx, cy, cz, r, color) {
    return this.ellipsoid(cx, cy, cz, r, r, r, color)
  }

  /** Senkrechter Zylinder (y0…y1), Radius darf sich verjüngen (r0 unten, r1 oben). color(x, y, z, t, d) */
  cylinder(cx, cz, y0, y1, r0, color, r1 = r0) {
    for (let y = Math.max(0, y0); y <= Math.min(this.sy - 1, y1); y++) {
      const t = y1 > y0 ? (y - y0) / (y1 - y0) : 0
      const r = r0 + (r1 - r0) * t
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
          const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz)
          if (d <= r && this.inside(x, y, z)) this._put(x, y, z, color, [t, d / Math.max(r, 0.01)])
        }
    }
    return this
  }

  /** Liegender Zylinder entlang einer Achse ('x' | 'z'). Mittelpunkt (cy, cq) im Querschnitt. */
  cylinderAxis(axis, a0, a1, cy, cq, r, color) {
    for (let a = a0; a <= a1; a++)
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let q = Math.floor(cq - r); q <= Math.ceil(cq + r); q++) {
          const d = Math.hypot(y + 0.5 - cy, q + 0.5 - cq)
          if (d > r) continue
          const [x, z] = axis === 'x' ? [a, q] : [q, a]
          if (this.inside(x, y, z))
            this._put(x, y, z, color, [(a - a0) / Math.max(1, a1 - a0), d / r])
        }
    return this
  }

  /** Verjüngte Kapsel von a nach b (Äste, Stiele, Beine). color(x, y, z, t) mit t = 0…1 entlang der Strecke */
  capsule(a, b, r0, r1, color) {
    const [ax, ay, az] = a
    const [bx, by, bz] = b
    const r = Math.max(r0, r1)
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const len2 = dx * dx + dy * dy + dz * dz || 1
    for (let x = Math.floor(Math.min(ax, bx) - r); x <= Math.ceil(Math.max(ax, bx) + r); x++)
      for (let y = Math.floor(Math.min(ay, by) - r); y <= Math.ceil(Math.max(ay, by) + r); y++)
        for (let z = Math.floor(Math.min(az, bz) - r); z <= Math.ceil(Math.max(az, bz) + r); z++) {
          if (!this.inside(x, y, z)) continue
          const px = x + 0.5 - ax
          const py = y + 0.5 - ay
          const pz = z + 0.5 - az
          const t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / len2))
          const qx = px - dx * t
          const qy = py - dy * t
          const qz = pz - dz * t
          const rr = r0 + (r1 - r0) * t
          if (qx * qx + qy * qy + qz * qz <= rr * rr) this._put(x, y, z, color, [t])
        }
    return this
  }

  /** Dünne Linie (1 Voxel) von a nach b – Halme, Stängel, Fäden */
  line(a, b, color) {
    const steps =
      Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]))) || 1
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      const x = Math.round(a[0] + (b[0] - a[0]) * t)
      const y = Math.round(a[1] + (b[1] - a[1]) * t)
      const z = Math.round(a[2] + (b[2] - a[2]) * t)
      this._put(x, y, z, color, [t])
    }
    return this
  }

  /**
   * Organischer, verrauschter Klumpen (Laubkronen, Büsche, Steine, Wolle).
   * amp: Stärke der Verformung, freq: Größe der Beulen (in Voxeln⁻¹), clump/cell: Stärke und Größe (Voxel) kleiner Blattbüschel.
   * color(x, y, z, nx, ny, nz, d) wie bei ellipsoid.
   */
  blob(
    cx,
    cy,
    cz,
    rx,
    ry,
    rz,
    { amp = 0.22, freq = 0.12, clump = 0.08, cell = 3, seed = 1 } = {},
    color,
  ) {
    const m = 1 + amp + clump
    for (let x = Math.floor(cx - rx * m); x <= Math.ceil(cx + rx * m); x++)
      for (let y = Math.floor(cy - ry * m); y <= Math.ceil(cy + ry * m); y++)
        for (let z = Math.floor(cz - rz * m); z <= Math.ceil(cz + rz * m); z++) {
          if (!this.inside(x, y, z)) continue
          const nx = (x + 0.5 - cx) / rx
          const ny = (y + 0.5 - cy) / ry
          const nz = (z + 0.5 - cz) / rz
          const d = Math.sqrt(nx * nx + ny * ny + nz * nz)
          if (d > m) continue
          let limit = 1
          if (d > 1 - amp - clump) {
            limit += (noise3(x * freq, y * freq, z * freq, seed) - 0.5) * 2 * amp
            if (clump)
              limit +=
                (hash3(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell), seed + 3) -
                  0.5) *
                2 *
                clump
          }
          if (d <= limit) this._put(x, y, z, color, [nx, ny, nz, d / limit])
        }
    return this
  }

  /** Jedes gefüllte Voxel umfärben/löschen: fn(x, y, z, index) → neuer Index | null (unverändert) | 0 (löschen) */
  recolor(fn) {
    const { sx, sy, sz, data } = this
    for (let z = 0; z < sz; z++)
      for (let y = 0; y < sy; y++)
        for (let x = 0; x < sx; x++) {
          const i = x + sx * (y + sy * z)
          if (!data[i]) continue
          const c = fn(x, y, z, data[i])
          if (c != null) data[i] = c
        }
    return this
  }

  /** Ist das Voxel an der Oberfläche (mindestens ein leerer Nachbar)? */
  exposed(x, y, z) {
    return (
      !this.get(x + 1, y, z) ||
      !this.get(x - 1, y, z) ||
      !this.get(x, y + 1, z) ||
      !this.get(x, y - 1, z) ||
      !this.get(x, y, z + 1) ||
      !this.get(x, y, z - 1)
    )
  }

  /** Höchstes gefülltes Voxel der Spalte (x, z) oder -1 */
  top(x, z) {
    for (let y = this.sy - 1; y >= 0; y--) if (this.get(x, y, z)) return y
    return -1
  }

  /** Vorderstes gefülltes Voxel (größtes z) der Zeile (x, y) oder -1 – zum Aufmalen von Gesichtern */
  front(x, y) {
    for (let z = this.sz - 1; z >= 0; z--) if (this.get(x, y, z)) return z
    return -1
  }

  /** Anderes Modell hineinkopieren (Palette wird übernommen). (ox, oy, oz) = Lage dessen Ursprungs-Ecke */
  stamp(other, ox, oy, oz) {
    const map = other.palette.map((p) => (p ? this.pal(p.hex, p.flags) : 0))
    for (let z = 0; z < other.sz; z++)
      for (let y = 0; y < other.sy; y++)
        for (let x = 0; x < other.sx; x++) {
          const c = other.data[other.idx(x, y, z)]
          if (c) this.set(x + ox, y + oy, z + oz, map[c])
        }
    return this
  }
}
