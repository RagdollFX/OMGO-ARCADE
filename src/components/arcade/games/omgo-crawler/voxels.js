// OMGO CRAWLER: Voxel-Werkzeuge auf Basis des Voxel-Modells und Greedy-Meshers von OMGO FARM.
//
//   layerFill   färbt gefüllte Volumen nach Tiefe unter der Oberfläche (Haut → Fett → Muskel, Knochen per Form)
//   split       teilt ein Modell an einer Ebene (Axthieb) – beide Teile behalten das Innere, Schnittflächen zeigen
//               echte Querschnitte (Haut, Fett, Muskel, Knochen, Mark)
//   carve*      Löcher und Schlitze (Schüsse, Axtwunden) mit blutigen Rändern
//   merge       anderes Modell (z. B. Unterarm am abgetrennten Oberarm) mit Transformation in ein Modell rastern
//   meshVoxels  Greedy Meshing → THREE.BufferGeometry (Farbe, Normalen, aVox-Gitter, aSurf Rauheit/Metall)
// Ohne three.js laufen die reinen Modell-Funktionen auch in Node-Tests (meshVoxels braucht three).
import * as THREE from 'three'
import { VoxelModel, GLOSS, GLOW, METAL, FLAME, SWAY } from '../omgo-farm/voxel/model.js'
import { meshModel } from '../omgo-farm/voxel/mesher.js'

export { VoxelModel, GLOSS, GLOW, METAL, FLAME, SWAY }

// ---------- Tiefe unter der Oberfläche ----------
/** Abstand jedes gefüllten Voxels zur nächsten leeren Zelle (6er-Nachbarschaft, Rand zählt als leer). 1 = Oberfläche */
export function depthField(model) {
  const { sx, sy, sz, data } = model
  const n = sx * sy * sz
  const depth = new Uint8Array(n)
  const queue = new Int32Array(n)
  let head = 0
  let tail = 0
  for (let z = 0; z < sz; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        const i = x + sx * (y + sy * z)
        if (!data[i]) continue
        if (
          x === 0 || y === 0 || z === 0 || x === sx - 1 || y === sy - 1 || z === sz - 1 ||
          !data[i - 1] || !data[i + 1] || !data[i - sx] || !data[i + sx] || !data[i - sx * sy] || !data[i + sx * sy]
        ) {
          depth[i] = 1
          queue[tail++] = i
        }
      }
  const sxy = sx * sy
  while (head < tail) {
    const i = queue[head++]
    const d = depth[i] + 1
    const x = i % sx
    const y = ((i - x) / sx) % sy
    const z = Math.floor(i / sxy)
    const visit = (j) => {
      if (data[j] && !depth[j]) {
        depth[j] = Math.min(255, d)
        queue[tail++] = j
      }
    }
    if (x > 0) visit(i - 1)
    if (x < sx - 1) visit(i + 1)
    if (y > 0) visit(i - sx)
    if (y < sy - 1) visit(i + sx)
    if (z > 0) visit(i - sxy)
    if (z < sz - 1) visit(i + sxy)
  }
  return depth
}

/** Jedes gefüllte Voxel neu färben: paint(x, y, z, depth, current) → Index | null (bleibt) | 0 (löschen) */
export function layerFill(model, paint) {
  const depth = depthField(model)
  const { sx, sy, sz, data } = model
  for (let z = 0; z < sz; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        const i = x + sx * (y + sy * z)
        if (!data[i]) continue
        const c = paint(x, y, z, depth[i], data[i])
        if (c != null) data[i] = c
      }
  return model
}

export function countVoxels(model) {
  let n = 0
  for (let i = 0; i < model.data.length; i++) if (model.data[i]) n++
  return n
}

/** Leere Kopie mit derselben Palette und denselben Maßen */
export function emptyLike(model) {
  const m = new VoxelModel(model.sx, model.sy, model.sz, { origin: [...model.origin] })
  m.palette = model.palette.slice()
  m.paletteKey = new Map(model.paletteKey)
  m.meta = model.meta
  return m
}

export function cloneModel(model) {
  const m = emptyLike(model)
  m.data.set(model.data)
  return m
}

// Blutige Varianten für frisch freigelegte Ränder
const BLOOD_EDGE = ['#5c060c', '#7a0a12', '#8e1018']

/**
 * Modell an der Ebene (Punkt p, Normale n – beides in Voxel-Koordinaten) teilen.
 * Rückgabe: { near, far } – near enthält die Seite mit keepPoint (z. B. Gelenk), far die andere.
 * Voxel am Schnitt werden teils blutig nachgefärbt.
 */
export function split(model, p, n, keepPoint = model.origin) {
  const near = emptyLike(model)
  const far = emptyLike(model)
  const side = (x, y, z) => (x + 0.5 - p[0]) * n[0] + (y + 0.5 - p[1]) * n[1] + (z + 0.5 - p[2]) * n[2]
  const keepSign = (keepPoint[0] - p[0]) * n[0] + (keepPoint[1] - p[1]) * n[1] + (keepPoint[2] - p[2]) * n[2] >= 0 ? 1 : -1
  const blood = BLOOD_EDGE.map((h) => near.pal(h, GLOSS))
  far.palette = near.palette.slice()
  far.paletteKey = new Map(near.paletteKey)
  const { sx, sy, sz, data } = model
  for (let z = 0; z < sz; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        const i = x + sx * (y + sy * z)
        let c = data[i]
        if (!c) continue
        const s = side(x, y, z)
        // dünner Saum am Schnitt: gelegentlich Blut statt Gewebe
        if (Math.abs(s) < 0.9 && hashi(x, y, z) < 0.22) c = blood[hashi(z, x, y) * 3 | 0]
        if (s * keepSign >= 0) near.data[i] = c
        else far.data[i] = c
      }
  return { near, far }
}

function hashi(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Kugelförmiges Loch (Schuss) mit blutigem Rand; liefert die Zahl entfernter Voxel */
export function carveSphere(model, cx, cy, cz, r) {
  const blood = BLOOD_EDGE.map((h) => model.pal(h, GLOSS))
  let removed = 0
  const R = r + 1.6
  for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++)
    for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++)
      for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++) {
        if (!model.get(x, y, z)) continue
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz)
        if (d <= r) {
          model.data[model.idx(x, y, z)] = 0
          removed++
        } else if (d <= R && hashi(x, y, z) < 0.75) model.data[model.idx(x, y, z)] = blood[(hashi(y, z, x) * 3) | 0]
      }
  return removed
}

/**
 * Schlitz (Axtwunde): Voxel nahe der Ebene (|Abstand| < width/2) im Umkreis radius um c entfernen –
 * die Wunde klafft bis tief ins Gewebe, die Ränder werden blutig.
 */
export function carveSlit(model, c, n, radius, width = 1.4) {
  const blood = BLOOD_EDGE.map((h) => model.pal(h, GLOSS))
  let removed = 0
  const R = radius + 1
  for (let x = Math.floor(c[0] - R); x <= Math.ceil(c[0] + R); x++)
    for (let y = Math.floor(c[1] - R); y <= Math.ceil(c[1] + R); y++)
      for (let z = Math.floor(c[2] - R); z <= Math.ceil(c[2] + R); z++) {
        if (!model.get(x, y, z)) continue
        const dx = x + 0.5 - c[0]
        const dy = y + 0.5 - c[1]
        const dz = z + 0.5 - c[2]
        const s = dx * n[0] + dy * n[1] + dz * n[2]
        const along = Math.hypot(dx - s * n[0], dy - s * n[1], dz - s * n[2])
        if (along > R) continue
        if (Math.abs(s) < width / 2 && along < radius * (0.75 + hashi(x, y, z) * 0.35)) {
          model.data[model.idx(x, y, z)] = 0
          removed++
        } else if (Math.abs(s) < width / 2 + 1.3 && hashi(x, z, y) < 0.7) model.data[model.idx(x, y, z)] = blood[(hashi(y, x, z) * 3) | 0]
      }
  return removed
}

/** Voxel rund um einen Punkt blutig färben (Spritzer auf der Haut) */
export function stain(model, cx, cy, cz, r, amount = 0.5) {
  const blood = BLOOD_EDGE.map((h) => model.pal(h, GLOSS))
  for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        if (!model.get(x, y, z) || !model.exposed(x, y, z)) continue
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz) / r
        if (d < 1 && hashi(x, y, z) < amount * (1 - d * 0.6)) model.data[model.idx(x, y, z)] = blood[(hashi(z, y, x) * 3) | 0]
      }
}

/** Grenzen der gefüllten Voxel (inklusive) oder null */
export function bounds(model) {
  const { sx, sy, sz, data } = model
  const min = [Infinity, Infinity, Infinity]
  const max = [-1, -1, -1]
  for (let z = 0; z < sz; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        if (!data[x + sx * (y + sy * z)]) continue
        if (x < min[0]) min[0] = x
        if (y < min[1]) min[1] = y
        if (z < min[2]) min[2] = z
        if (x > max[0]) max[0] = x
        if (y > max[1]) max[1] = y
        if (z > max[2]) max[2] = z
      }
  return max[0] < 0 ? null : { min, max }
}

/**
 * Modelle zu einem neuen zusammenführen. items: [{ model, matrix }] – matrix (THREE.Matrix4) bildet Voxel-Koordinaten
 * des Teils auf Voxel-Koordinaten des Ziels ab (gleiche Voxelgröße). Das erste Teil bestimmt Palette und Ursprung.
 * Gerastert wird rückwärts (Zielvoxel → Quelle), damit gedrehte Teile keine Löcher bekommen.
 */
export function mergeModels(items) {
  const corners = []
  for (const { model, matrix } of items) {
    const b = bounds(model)
    if (!b) continue
    for (let k = 0; k < 8; k++) {
      const v = new THREE.Vector3(k & 1 ? b.max[0] + 1 : b.min[0], k & 2 ? b.max[1] + 1 : b.min[1], k & 4 ? b.max[2] + 1 : b.min[2]).applyMatrix4(matrix)
      corners.push(v)
    }
  }
  if (!corners.length) return null
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (const v of corners)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], Math.floor(v.getComponent(a)) - 1)
      hi[a] = Math.max(hi[a], Math.ceil(v.getComponent(a)) + 1)
    }
  const base = items[0].model
  const out = new VoxelModel(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], {
    origin: [base.origin[0] - lo[0], base.origin[1] - lo[1], base.origin[2] - lo[2]],
  })
  const inv = new THREE.Matrix4()
  const q = new THREE.Vector3()
  for (const { model, matrix } of items) {
    const b = bounds(model)
    if (!b) continue
    const map = model.palette.map((p) => (p ? out.pal(p.hex, p.flags) : 0))
    inv.copy(matrix).invert()
    // Zielbereich dieses Teils
    const tl = [Infinity, Infinity, Infinity]
    const th = [-Infinity, -Infinity, -Infinity]
    for (let k = 0; k < 8; k++) {
      q.set(k & 1 ? b.max[0] + 1 : b.min[0], k & 2 ? b.max[1] + 1 : b.min[1], k & 4 ? b.max[2] + 1 : b.min[2]).applyMatrix4(matrix)
      for (let a = 0; a < 3; a++) {
        tl[a] = Math.min(tl[a], Math.floor(q.getComponent(a)))
        th[a] = Math.max(th[a], Math.ceil(q.getComponent(a)))
      }
    }
    for (let z = tl[2]; z <= th[2]; z++)
      for (let y = tl[1]; y <= th[1]; y++)
        for (let x = tl[0]; x <= th[0]; x++) {
          q.set(x + 0.5, y + 0.5, z + 0.5).applyMatrix4(inv)
          const c = model.get(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z))
          if (c) out.set(x - lo[0], y - lo[1], z - lo[2], map[c])
        }
  }
  return out
}

/** Auf die gefüllten Voxel zuschneiden (weniger Arbeit beim Meshen und für die Physik) */
export function crop(model, pad = 1) {
  const b = bounds(model)
  if (!b) return null
  const lo = b.min.map((v) => Math.max(0, v - pad))
  const hi = [0, 1, 2].map((a) => Math.min([model.sx, model.sy, model.sz][a] - 1, b.max[a] + pad))
  const out = new VoxelModel(hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1, {
    origin: [model.origin[0] - lo[0], model.origin[1] - lo[1], model.origin[2] - lo[2]],
  })
  out.palette = model.palette.slice()
  out.paletteKey = new Map(model.paletteKey)
  for (let z = 0; z < out.sz; z++)
    for (let y = 0; y < out.sy; y++)
      for (let x = 0; x < out.sx; x++) out.data[out.idx(x, y, z)] = model.get(x + lo[0], y + lo[1], z + lo[2])
  return out
}

// ---------- Meshing ----------
function toGeometry(g) {
  if (!g) return null
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(g.color, 3))
  geo.setAttribute('aSurf', new THREE.BufferAttribute(g.surf, 2, true))
  geo.setAttribute('aVox', new THREE.BufferAttribute(new Float32Array(g.vox), 3))
  geo.setAttribute('aSway', new THREE.BufferAttribute(g.sway, 1))
  geo.setIndex(new THREE.BufferAttribute(g.index, 1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/** Modell → { solid, glow, flame } Geometrien (null, wenn leer) mit Voxelkante scale (m) */
export function meshVoxels(model, scale) {
  const r = meshModel(model, scale)
  return { solid: toGeometry(r.solid), glow: toGeometry(r.glow), flame: toGeometry(r.flame) }
}

export function disposeMeshSet(set) {
  if (!set) return
  for (const g of [set.solid, set.glow, set.flame]) g?.dispose()
}
