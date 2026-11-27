// OMGO SLICE: Früchte aus Mikro-Voxeln.
//
// Jede Fruchtsorte ist ein festes Würfelgitter (Ruhelage im Raum der ganzen Frucht). Ein Voxel gehört zur
// Frucht, wenn sein Mittelpunkt in der Fruchtform liegt (fruits.js); Stiel und Blätter kommen als kleine
// Voxel-Vorlagen dazu. Die Frucht ist durchgehend gefüllt – ein Schnitt legt das Innere frei.
//
// Ein Stück ist eine Maske über diesem Gitter (Uint8Array, 1 = Voxel gehört zum Stück). Daraus entsteht das
// Netz: nur Würfelflächen, hinter denen kein Voxel des Stücks liegt. Jede Fläche weiß, was sie zeigt:
//   inner 0 = Schale (dahinter ist nichts mehr von der Frucht), 1 = Fruchtfleisch (dahinter lag Frucht, die
//   jetzt zum anderen Stück gehört), 2 = Stiel, 3 = Blatt.
// Für die Farbe bekommt jede Fläche den Mittelpunkt ihres Voxels (rest) und dessen Tiefe unter der
// ursprünglichen Schale (depth: 0 = äußerste Lage). So zeigt ein Schnitt Schale, Rand und Fruchtfleisch als
// klare Voxel-Ringe.
//
// Schnitt: Jeder Voxel kommt nach dem Vorzeichen seines Mittelpunkts zur Schnittebene auf eine Seite – die
// Schnittfläche wird treppig wie im Icon und folgt der Klinge auf einen Voxel genau.

const DIRS = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
]

export const KIND = { FRUIT: 0, STEM: 1, LEAF: 2 }

/**
 * Stiele und Blätter als Voxel relativ zum obersten Voxel der Fruchtachse (x, y, z in Voxeln, y nach oben).
 * Die Fruchtachse ist bei Zitrone und Kiwi die x-Achse – dort sitzt der Stiel an der Spitze.
 */
const DECOR = {
  apple: {
    axis: 'y',
    stem: [[0, 1, 0], [0, 2, 0], [0, 3, 0]],
    leaf: [[1, 3, 0], [2, 3, 0], [2, 4, 0], [3, 4, 0], [1, 4, 0], [2, 3, 1]],
  },
  peach: {
    axis: 'y',
    stem: [[0, 1, 0]],
    leaf: [[1, 1, 0], [2, 1, 0], [2, 2, 0], [3, 2, 0], [1, 1, 1]],
  },
  orange: { axis: 'y', stem: [], leaf: [[0, 1, 0], [1, 1, 0], [1, 2, 0]] },
  // Vorlagen immer mit „oben“ = +y geschrieben; bei Achse x wird oben zu +x gedreht
  lemon: { axis: 'x', stem: [[0, 1, 0]], leaf: [] },
  melon: { axis: 'x', stem: [[0, 1, 0]], leaf: [] },
  kiwi: { axis: 'x', stem: [], leaf: [] },
}

/**
 * Voxelmodell einer Fruchtsorte.
 * @param {string} id
 * @param {{ radii: number[], voxel: number }} def  Halbachsen und Kantenlänge eines Voxels
 * @param {(x:number, y:number, z:number) => boolean} inside
 */
export function buildVoxelModel(id, def, inside) {
  const size = def.voxel
  const pad = 5 // Platz für Stiel und Blätter
  const half = def.radii.map((r) => Math.ceil((r * 1.4) / size))
  const dims = half.map((h) => 2 * (h + pad))
  const origin = dims.map((d) => (-d / 2) * size)
  const [nx, ny, nz] = dims
  const total = nx * ny * nz
  const base = new Uint8Array(total)
  const kind = new Uint8Array(total)
  const center = (i, a) => origin[a] + (i + 0.5) * size
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (inside(center(i, 0), center(j, 1), center(k, 2))) base[i + nx * (j + ny * k)] = 1
      }

  // Stiel und Blätter am obersten Voxel der Achse
  const decor = DECOR[id]
  if (decor) {
    const mid = [Math.floor(nx / 2), Math.floor(ny / 2), Math.floor(nz / 2)]
    const axis = decor.axis === 'x' ? 0 : 1
    const top = mid.slice()
    while (top[axis] + 1 < dims[axis] && base[index(dims, ...withAxis(top, axis, top[axis] + 1))]) top[axis]++
    const place = (list, kindValue) => {
      for (const [dx, dy, dz] of list) {
        // Vorlage ist für die y-Achse geschrieben; bei x-Achse wird y → x gedreht
        const off = axis === 0 ? [dy, -dx, dz] : [dx, dy, dz]
        const p = [top[0] + off[0], top[1] + off[1], top[2] + off[2]]
        if (p.some((v, a) => v < 0 || v >= dims[a])) continue
        const idx = index(dims, ...p)
        base[idx] = 1
        kind[idx] = kindValue
      }
    }
    place(decor.stem, KIND.STEM)
    place(decor.leaf, KIND.LEAF)
  }

  // Tiefe unter der Schale (Breitensuche von außen; Stiel und Blätter zählen als Schale)
  const depth = new Uint8Array(total).fill(255)
  const queue = []
  for (let idx = 0; idx < total; idx++) {
    if (!base[idx]) continue
    const [i, j, k] = coords(dims, idx)
    let surface = kind[idx] !== KIND.FRUIT
    for (const [dx, dy, dz] of DIRS) {
      const a = i + dx, b = j + dy, c = k + dz
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz || !base[index(dims, a, b, c)]) surface = true
    }
    if (surface) {
      depth[idx] = 0
      queue.push(idx)
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const idx = queue[q]
    const [i, j, k] = coords(dims, idx)
    for (const [dx, dy, dz] of DIRS) {
      const a = i + dx, b = j + dy, c = k + dz
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue
      const n = index(dims, a, b, c)
      if (base[n] && depth[n] === 255) {
        depth[n] = depth[idx] + 1
        queue.push(n)
      }
    }
  }
  return { id, size, origin, dims, base, kind, depth }
}

function withAxis(p, axis, value) {
  const q = p.slice()
  q[axis] = value
  return q
}

export function index(dims, i, j, k) {
  return i + dims[0] * (j + dims[1] * k)
}

export function coords(dims, idx) {
  const i = idx % dims[0]
  const j = Math.floor(idx / dims[0]) % dims[1]
  const k = Math.floor(idx / (dims[0] * dims[1]))
  return [i, j, k]
}

/** Mittelpunkt eines Voxels (Ruhelage). */
export function voxelCenter(model, idx, out = [0, 0, 0]) {
  const [i, j, k] = coords(model.dims, idx)
  out[0] = model.origin[0] + (i + 0.5) * model.size
  out[1] = model.origin[1] + (j + 0.5) * model.size
  out[2] = model.origin[2] + (k + 0.5) * model.size
  return out
}

// Eckpunkte der sechs Würfelflächen (Reihenfolge so, dass die Fläche nach außen zeigt) und ihre UVs
const FACES = [
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]],
  [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]],
  [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]],
  [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
]
const UV = [[0, 0], [0, 1], [1, 1], [1, 0]]
const TRI = [0, 1, 2, 0, 2, 3]

/**
 * Netz eines Stücks (nicht indiziert, zwei Dreiecke pro sichtbarer Fläche).
 * @returns {{ position, normal, rest, inner, face, depth }}  Float32Arrays
 */
export function voxelMesh(model, mask) {
  const { dims, size, origin, base, kind, depth } = model
  const [nx, ny, nz] = dims
  const pos = []
  const nrm = []
  const rest = []
  const inner = []
  const face = []
  const dep = []
  const c = [0, 0, 0]
  for (let idx = 0; idx < mask.length; idx++) {
    if (!mask[idx]) continue
    const [i, j, k] = coords(dims, idx)
    voxelCenter(model, idx, c)
    for (let f = 0; f < 6; f++) {
      const [dx, dy, dz] = DIRS[f]
      const a = i + dx, b = j + dy, cc = k + dz
      const inGrid = a >= 0 && b >= 0 && cc >= 0 && a < nx && b < ny && cc < nz
      const n = inGrid ? index(dims, a, b, cc) : -1
      if (n >= 0 && mask[n]) continue
      let type
      if (kind[idx] === KIND.STEM) type = 2
      else if (kind[idx] === KIND.LEAF) type = 3
      else type = n >= 0 && base[n] && kind[n] === KIND.FRUIT ? 1 : 0
      for (const t of TRI) {
        const corner = FACES[f][t]
        pos.push(origin[0] + (i + corner[0]) * size, origin[1] + (j + corner[1]) * size, origin[2] + (k + corner[2]) * size)
        nrm.push(dx, dy, dz)
        rest.push(c[0], c[1], c[2])
        inner.push(type)
        face.push(UV[t][0], UV[t][1])
        dep.push(depth[idx])
      }
    }
  }
  return {
    position: new Float32Array(pos),
    normal: new Float32Array(nrm),
    rest: new Float32Array(rest),
    inner: new Float32Array(inner),
    face: new Float32Array(face),
    depth: new Float32Array(dep),
  }
}

/**
 * Maske an der Ebene n·p + d = 0 (Ruhelage) teilen. Gibt null zurück, wenn eine Seite leer bliebe.
 * points: Mittelpunkte der Voxel direkt an der Schnittfläche (für Saft und Tropfen).
 */
export function splitMask(model, mask, n, d) {
  const front = new Uint8Array(mask.length)
  const back = new Uint8Array(mask.length)
  const points = []
  const c = [0, 0, 0]
  let nf = 0
  let nb = 0
  const near = model.size * 0.9
  for (let idx = 0; idx < mask.length; idx++) {
    if (!mask[idx]) continue
    voxelCenter(model, idx, c)
    const s = n[0] * c[0] + n[1] * c[1] + n[2] * c[2] + d
    if (s >= 0) {
      front[idx] = 1
      nf++
    } else {
      back[idx] = 1
      nb++
    }
    if (Math.abs(s) < near && model.kind[idx] === KIND.FRUIT) points.push([c[0], c[1], c[2]])
  }
  if (!nf || !nb) return null
  return { front, back, points }
}

/** Volumen, Schwerpunkt und Hüllradius (um den Schwerpunkt) eines Stücks. */
export function maskStats(model, mask) {
  const c = [0, 0, 0]
  const sum = [0, 0, 0]
  let count = 0
  for (let idx = 0; idx < mask.length; idx++) {
    if (!mask[idx]) continue
    voxelCenter(model, idx, c)
    sum[0] += c[0]
    sum[1] += c[1]
    sum[2] += c[2]
    count++
  }
  const center = count ? sum.map((v) => v / count) : [0, 0, 0]
  let r = 0
  for (let idx = 0; idx < mask.length; idx++) {
    if (!mask[idx]) continue
    voxelCenter(model, idx, c)
    r = Math.max(r, Math.hypot(c[0] - center[0], c[1] - center[1], c[2] - center[2]))
  }
  return { volume: count * model.size ** 3, center, radius: r + model.size * 0.87, count }
}
