// Voxel-Modellierung für OMGO PETS.
//
// Ein VoxelShape ist ein dünn besetztes Gitter (x, y, z → Farbrolle oder Hex-Farbe). build() erzeugt daraus
// eine einzige BufferGeometry: nur sichtbare Außenflächen, Vertex-Farben und eingebackene Ambient Occlusion
// je Ecke (klassisches Voxel-AO). Dadurch wirken die Tiere plastisch und weich schattiert, ohne teures
// Postprocessing – wichtig für das Desktop Pet in einer Produktivitäts-App.
//
// Farben: Rollen ('body', 'belly', …) werden beim Bauen über eine Palette aufgelöst, damit Skins nur die
// Palette tauschen. Eine leichte, deterministische Farbvariation je Voxel gibt der Oberfläche Struktur.
import * as THREE from 'three'

const DIRS = [
  // Normale, dann die vier Ecken der Fläche (gegen den Uhrzeigersinn von außen gesehen)
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
]
const AO_CURVE = [0.5, 0.68, 0.84, 1]

const key = (x, y, z) => `${x},${y},${z}`

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export class VoxelShape {
  constructor() {
    this.map = new Map()
  }

  set(x, y, z, color) {
    if (color == null) this.map.delete(key(x, y, z))
    else this.map.set(key(x, y, z), color)
    return this
  }

  get(x, y, z) {
    return this.map.get(key(x, y, z))
  }

  has(x, y, z) {
    return this.map.has(key(x, y, z))
  }

  /** Quader (inklusive Grenzen). color: Rolle/Hex oder (x, y, z) → Farbe|null */
  box(x0, y0, z0, x1, y1, z1, color) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
          const c = typeof color === 'function' ? color(x, y, z) : color
          if (c != null) this.set(x, y, z, c)
        }
    return this
  }

  /**
   * Ellipsoid um (cx, cy, cz) mit Radien – Voxelmittelpunkte innerhalb werden gefüllt.
   * color(x, y, z, nx, ny, nz) erhält zusätzlich die normierte Lage im Ellipsoid (-1…1).
   */
  ellipsoid(cx, cy, cz, rx, ry, rz, color, clip = null) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
          const nx = (x + 0.5 - cx) / rx
          const ny = (y + 0.5 - cy) / ry
          const nz = (z + 0.5 - cz) / rz
          if (nx * nx + ny * ny + nz * nz > 1) continue
          if (clip && !clip(x, y, z, nx, ny, nz)) continue
          const c = typeof color === 'function' ? color(x, y, z, nx, ny, nz) : color
          if (c != null) this.set(x, y, z, c)
        }
    return this
  }

  /** Vorderstes Voxel (größtes z) in Spalte (x, y) – zum Aufmalen von Gesichtern. */
  frontZ(x, y) {
    let best = null
    for (const k of this.map.keys()) {
      const [kx, ky, kz] = k.split(',').map(Number)
      if (kx === x && ky === y && (best === null || kz > best)) best = kz
    }
    return best
  }

  paintFront(x, y, color, depth = 1) {
    const z = this.frontZ(x, y)
    if (z === null) return
    for (let d = 0; d < depth; d++) if (this.has(x, y, z - d)) this.set(x, y, z - d, color)
  }

  /** Spiegelt alle Voxel mit x >= 0 auf die linke Seite (symmetrische Modelle). x-Achse: -x-1 ↔ x */
  mirrorX() {
    for (const [k, c] of [...this.map]) {
      const [x, y, z] = k.split(',').map(Number)
      if (x >= 0) this.set(-x - 1, y, z, c)
    }
    return this
  }

  forEach(fn) {
    for (const [k, c] of this.map) {
      const [x, y, z] = k.split(',').map(Number)
      fn(x, y, z, c)
    }
  }

  /**
   * Geometrie erzeugen.
   * @param palette   Rolle → Hex
   * @param size      Kantenlänge eines Voxels
   * @param origin    Voxel-Koordinate, die im Ursprung liegt (Pivot)
   * @param jitter    Helligkeitsvariation je Voxel (0 = keine)
   * @param shade     (x, y, z, role) → Helligkeitsfaktor (z. B. Verläufe)
   */
  build({ palette = {}, size = 1, origin = [0, 0, 0], jitter = 0.035, shade = null, include = null } = {}) {
    const pos = []
    const nor = []
    const col = []
    const idx = []
    const tmp = new THREE.Color()
    const solid = (x, y, z) => this.map.has(key(x, y, z))
    const resolved = new Map()
    const colorOf = (c) => {
      if (resolved.has(c)) return resolved.get(c)
      const hex = palette[c] ?? (typeof c === 'string' && c.startsWith('#') ? c : '#ff00ff')
      const v = new THREE.Color(hex)
      resolved.set(c, v)
      return v
    }

    for (const [k, c] of this.map) {
      if (include && !include(c)) continue
      const [x, y, z] = k.split(',').map(Number)
      const base = colorOf(c)
      const j = jitter ? 1 + (hash3(x, y, z) - 0.5) * 2 * jitter : 1
      const s = shade ? shade(x, y, z, c) : 1
      for (const d of DIRS) {
        const [nx, ny, nz] = d.n
        if (solid(x + nx, y + ny, z + nz)) continue
        const start = pos.length / 3
        const aos = []
        for (const [cx, cy, cz] of d.c) {
          pos.push((x + cx - origin[0]) * size, (y + cy - origin[1]) * size, (z + cz - origin[2]) * size)
          nor.push(nx, ny, nz)
          // AO: Nachbarn in der Ebene vor der Fläche, in Richtung dieser Ecke
          const ox = cx * 2 - 1
          const oy = cy * 2 - 1
          const oz = cz * 2 - 1
          let s1, s2, corner
          if (nx) {
            s1 = solid(x + nx, y + oy, z)
            s2 = solid(x + nx, y, z + oz)
            corner = solid(x + nx, y + oy, z + oz)
          } else if (ny) {
            s1 = solid(x + ox, y + ny, z)
            s2 = solid(x, y + ny, z + oz)
            corner = solid(x + ox, y + ny, z + oz)
          } else {
            s1 = solid(x + ox, y, z + nz)
            s2 = solid(x, y + oy, z + nz)
            corner = solid(x + ox, y + oy, z + nz)
          }
          const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + corner)
          aos.push(ao)
          // Unterseiten leicht abdunkeln (weiches "Bodenlicht")
          const under = ny < 0 ? 0.82 : 1
          const f = AO_CURVE[ao] * j * s * under
          tmp.copy(base).multiplyScalar(f)
          col.push(tmp.r, tmp.g, tmp.b)
        }
        // Diagonale so wählen, dass die AO-Interpolation nicht "knickt"
        if (aos[0] + aos[2] > aos[1] + aos[3]) idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
        else idx.push(start + 1, start + 2, start + 3, start + 1, start + 3, start)
      }
    }

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

/** Kleiner Helfer: Shape per Callback bauen und direkt als Geometrie zurückgeben. */
export function voxelGeometry(fill, opts) {
  const s = new VoxelShape()
  fill(s)
  return s.build(opts)
}
