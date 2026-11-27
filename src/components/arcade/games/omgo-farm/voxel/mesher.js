// Greedy Mesher mit Ambient Occlusion.
//
// Aus einem VoxelModel entstehen wenige große Vierecke statt tausender Würfel:
//   • Hidden-Face-Culling: nur Flächen zwischen gefülltem und leerem Voxel
//   • Greedy Meshing: benachbarte Flächen mit gleicher Farbe und gleicher AO werden zu Rechtecken verschmolzen
//   • Voxel-AO: jede Ecke wird je nach Nachbarvoxeln abgedunkelt (weiche Tiefe zwischen den Voxeln)
// Ergebnis sind reine Typed Arrays (position, normal, color, sway, surf = PBR-Rauheit/Metall, vox = Voxel-Gitter, index) – getrennt nach Materialgruppe
// (solid / glow / flame), damit der Haupt-Thread daraus direkt BufferGeometries bauen kann (auch aus dem Worker).
import { SWAY, GLOW, FLAME, METAL, GLOSS } from './model.js'
import { hexToLinear } from './colors.js'

const AO_CURVE = [0.52, 0.7, 0.86, 1]

class Builder {
  constructor() {
    this.pos = []
    this.nor = []
    this.col = []
    this.sway = []
    this.surf = []
    this.vox = []
    this.idx = []
    this.count = 0
  }

  finish() {
    if (!this.count) return null
    const n = this.count
    return {
      position: new Float32Array(this.pos),
      normal: new Float32Array(this.nor),
      color: new Float32Array(this.col),
      sway: new Float32Array(this.sway),
      surf: new Uint8Array(this.surf),
      vox: new Int16Array(this.vox),
      index: n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    }
  }
}

/**
 * Modell in Geometrie-Daten umwandeln.
 * @param model  VoxelModel
 * @param scale  Kantenlänge eines Voxels in Welteinheiten
 * @param cull   true: Flächen weglassen, die die feste Iso-Kamera (von +x/+z/oben) nie sieht (-x, -z, -y).
 *               Nur für unbewegte, nicht gedrehte Objekte; deren Material wirft Schatten beidseitig.
 * @returns { solid, glow, flame, bounds: { min, max } } – Gruppen ohne Flächen sind null
 */
export function meshModel(model, scale, { cull = false } = {}) {
  const { sx, sy, sz, data, palette, origin, swayBase } = model
  const dims = [sx, sy, sz]
  const strides = [1, sx, sx * sy]
  const solid = (x, y, z) =>
    x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz && data[x + sx * (y + sy * z)] !== 0

  const colors = palette.map((p) => (p ? hexToLinear(p.hex) : null))
  const flags = palette.map((p) => (p ? p.flags : 0))
  const builders = { solid: new Builder(), glow: new Builder(), flame: new Builder() }
  const swaySpan = Math.max(1, sy - swayBase)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]

  const p = [0, 0, 0]
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3
    const v = (d + 2) % 3
    const du = dims[u]
    const dv = dims[v]
    const sd = strides[d]
    const su = strides[u]
    const sv = strides[v]
    const mask = new Int32Array(du * dv)

    // AO einer Fläche: Voxel in der Ebene vor der Fläche (plane), Ecken in Richtung (±u, ±v)
    const aoAt = (plane, iu, iv) => {
      let packed = 0
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
      for (let k = 0; k < 4; k++) {
        const [cu, cv] = corners[k]
        p[d] = plane
        p[u] = iu + cu
        p[v] = iv
        const s1 = solid(p[0], p[1], p[2])
        p[u] = iu
        p[v] = iv + cv
        const s2 = solid(p[0], p[1], p[2])
        p[u] = iu + cu
        p[v] = iv + cv
        const c = solid(p[0], p[1], p[2])
        const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + c)
        packed |= ao << (k * 2)
      }
      return packed
    }

    for (let s = -1; s < dims[d]; s++) {
      // Maske: Fläche zwischen Schicht s und s + 1
      let n = 0
      for (let j = 0; j < dv; j++) {
        for (let i = 0; i < du; i++, n++) {
          const base = i * su + j * sv
          const a = s >= 0 ? data[base + s * sd] : 0
          const b = s < dims[d] - 1 ? data[base + (s + 1) * sd] : 0
          if ((a !== 0) === (b !== 0)) {
            mask[n] = 0
          } else if (a) {
            mask[n] = ((a << 8) | aoAt(s + 1, i, j)) + 1
          } else if (cull) {
            mask[n] = 0
          } else {
            mask[n] = -(((b << 8) | aoAt(s, i, j)) + 1)
          }
        }
      }
      // Rechtecke zusammenfassen
      const plane = s + 1
      n = 0
      for (let j = 0; j < dv; j++) {
        for (let i = 0; i < du;) {
          const c = mask[n]
          if (!c) {
            i++
            n++
            continue
          }
          let w = 1
          while (i + w < du && mask[n + w] === c) w++
          let h = 1
          outer: while (j + h < dv) {
            for (let k = 0; k < w; k++) if (mask[n + k + h * du] !== c) break outer
            h++
          }
          emitQuad(d, u, v, plane, i, j, w, h, c)
          for (let l = 0; l < h; l++) for (let k = 0; k < w; k++) mask[n + k + l * du] = 0
          i += w
          n += w
        }
      }
    }
  }

  function emitQuad(d, u, v, plane, i, j, w, h, c) {
    const back = c < 0
    const key = (back ? -c : c) - 1
    const ci = key >> 8
    const ao = key & 255
    const fl = flags[ci]
    const group = fl & FLAME ? 'flame' : fl & GLOW ? 'glow' : 'solid'
    const B = builders[group]
    const base = colors[ci]
    // PBR-Oberfläche je Palettenfarbe: Rauheit / Metall (0…255)
    const rough = fl & METAL ? 92 : fl & GLOSS ? 38 : fl & SWAY ? 150 : 215
    const metal = fl & METAL ? 235 : 0
    const nrm = [0, 0, 0]
    nrm[d] = back ? -1 : 1
    const under = d === 1 && back ? 0.8 : 1
    const corners = [
      [i, j],
      [i + w, j],
      [i + w, j + h],
      [i, j + h],
    ]
    const aos = [ao & 3, (ao >> 2) & 3, (ao >> 4) & 3, (ao >> 6) & 3]
    const start = B.count
    const q = [0, 0, 0]
    for (let k = 0; k < 4; k++) {
      q[d] = plane
      q[u] = corners[k][0]
      q[v] = corners[k][1]
      const x = (q[0] - origin[0]) * scale
      const y = (q[1] - origin[1]) * scale
      const z = (q[2] - origin[2]) * scale
      B.pos.push(x, y, z)
      if (x < min[0]) min[0] = x
      if (y < min[1]) min[1] = y
      if (z < min[2]) min[2] = z
      if (x > max[0]) max[0] = x
      if (y > max[1]) max[1] = y
      if (z > max[2]) max[2] = z
      B.nor.push(nrm[0], nrm[1], nrm[2])
      const f = (group === 'solid' ? AO_CURVE[aos[k]] : 0.75 + 0.25 * (aos[k] / 3)) * under
      B.col.push(base[0] * f, base[1] * f, base[2] * f)
      B.surf.push(rough, metal)
      B.vox.push(q[0], q[1], q[2])
      B.sway.push(fl & SWAY ? Math.min(1, Math.max(0, (q[1] - swayBase) / swaySpan)) : 0)
    }
    B.count += 4
    const flip = aos[0] + aos[2] > aos[1] + aos[3]
    const t = flip ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0]
    if (back)
      for (let k = 0; k < 6; k += 3) B.idx.push(start + t[k], start + t[k + 2], start + t[k + 1])
    else for (let k = 0; k < 6; k++) B.idx.push(start + t[k])
  }

  return {
    solid: builders.solid.finish(),
    glow: builders.glow.finish(),
    flame: builders.flame.finish(),
    bounds: { min, max },
  }
}

/** Alle ArrayBuffer eines Mesh-Ergebnisses (für postMessage-Transfer) */
export function transferables(result) {
  const out = []
  for (const g of [result.solid, result.glow, result.flame])
    if (g) for (const a of Object.values(g)) out.push(a.buffer)
  return out
}
