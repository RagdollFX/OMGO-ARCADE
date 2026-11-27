import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Cross sections run from front to back along Z. Cut corners catch light on
// long edges while the broad faces stay flat, even on a tapered section.
export function outline(width, height, corner = 0.22) {
  const x = width / 2
  const y = height / 2
  const cut = Math.min(width, height) * corner
  return [[-x + cut, -y], [x - cut, -y], [x, -y + cut], [x, y - cut],
    [x - cut, y], [-x + cut, y], [-x, y - cut], [-x, -y + cut]]
}

export function loft(sections, corner) {
  const rings = sections.map(([z, w, h, y = 0, x = 0]) =>
    outline(w, h, corner).map(([dx, dy]) => [x + dx, y + dy, z]))
  const vertices = []
  const tri = (a, b, c) => vertices.push(...a, ...b, ...c)
  for (let k = 1; k < rings.length; k++) {
    const front = rings[k - 1]
    const back = rings[k]
    for (let i = 0; i < front.length; i++) {
      const j = (i + 1) % front.length
      tri(front[i], front[j], back[j])
      tri(front[i], back[j], back[i])
    }
  }
  const front = rings[0]
  const back = rings[rings.length - 1]
  for (let i = 1; i < front.length - 1; i++) {
    tri(front[0], front[i + 1], front[i])
    tri(back[0], back[i], back[i + 1])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  g.computeVertexNormals()
  return g
}

export function panel(w, h, d, corner) {
  const lip = Math.min(w, h, d) * 0.1
  return loft([
    [-d / 2, w - lip * 2, h - lip * 2],
    [-d / 2 + lip, w, h], [d / 2 - lip, w, h],
    [d / 2, w - lip * 2, h - lip * 2],
  ], corner)
}

// All source geometry is non-indexed. Project UVs after placement so a skin
// keeps its scale and direction across seams between model parts.
export function batch(parts) {
  for (const g of parts) {
    const pos = g.attributes.position
    const normal = g.attributes.normal
    const uv = new Float32Array(pos.count * 2)
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(normal.getX(i))
      const ny = Math.abs(normal.getY(i))
      const nz = Math.abs(normal.getZ(i))
      const side = nx >= ny && nx >= nz
      const top = !side && ny >= nz
      uv[i * 2] = (side || top ? pos.getZ(i) : pos.getX(i)) * 5
      uv[i * 2 + 1] = (top ? pos.getX(i) : pos.getY(i)) * 5
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  }
  const merged = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  return merged
}
