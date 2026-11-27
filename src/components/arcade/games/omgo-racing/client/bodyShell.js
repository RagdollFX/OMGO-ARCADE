import * as THREE from 'three'

// Six flat panels, twelve bevels and eight corners. Small bevels pick up the
// studio reflections while leaving the squared-off voxel silhouette intact.
export function panelGeometry(w, h, d) {
  const half = [w / 2, h / 2, d / 2]
  const bevel = Math.min(0.017, ...half.map(n => n * 0.30))
  const positions = [], normals = [], uv = []
  function face(vertices, normal) {
    const a = new THREE.Vector3().fromArray(vertices[0])
    const ab = new THREE.Vector3().fromArray(vertices[1]).sub(a)
    const ac = new THREE.Vector3().fromArray(vertices[2]).sub(a)
    const n = new THREE.Vector3(...normal).normalize()
    if (ab.cross(ac).dot(n) < 0) vertices.reverse()
    for (let i = 1; i < vertices.length - 1; i++) for (const j of [0, i, i + 1]) {
      positions.push(...vertices[j])
      normals.push(n.x, n.y, n.z)
      uv.push(j === 1 || j === 2 ? 1 : 0, j >= 2 ? 1 : 0)
    }
  }
  const signs = [-1, 1]
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]]
  function point(sign, axis) {
    return half.map((n, k) => sign[k] * (n - (axis === k ? 0 : bevel)))
  }
  for (let axis = 0; axis < 3; axis++) {
    const b = (axis + 1) % 3, c = (axis + 2) % 3
    for (const s of signs) {
      const normal = [0,0,0]
      normal[axis] = s
      face(corners.map(([sb,sc]) => {
        const p = [...normal]; p[b] = sb; p[c] = sc
        return point(p, axis)
      }), normal)
    }
    for (const sb of signs) for (const sc of signs) {
      const normal = [0,0,0]; normal[b] = sb; normal[c] = sc
      const a = [...normal], e = [...normal]; a[axis] = -1; e[axis] = 1
      face([point(a,b),point(e,b),point(e,c),point(a,c)], normal)
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) {
    const sign = [x,y,z]
    face([point(sign,0),point(sign,1),point(sign,2)], sign)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return geometry
}

// Height field in 5 cm bricks. Adjacent coplanar tops share a quad, and only
// exposed risers are emitted. Hood UVs span the entire panel, including steps.
export function noseGeometry(style, fine) {
  const pitch = fine ? 0.05 : 0.1
  const width = Math.round(1.8 / pitch)
  const length = Math.round(1.3 / pitch)
  const floor = 0.35
  const levels = new Uint8Array(width * length)
  for (let j = 0; j < length; j++) {
    const t = (j + 0.5) / length
    for (let i = 0; i < width; i++) {
      const x = Math.abs((i + 0.5) * pitch - 0.9)
      const shoulder = style === 'rally' ? 0.82 : style === 'prototype' ? 0.75 : 0.79
      if (x > shoulder - 0.17 * t ** 3) continue
      const arch = x > 0.61 && t > 0.22 && t < 0.81
      if (arch) continue
      const crown = Math.max(0, 1 - x * 1.75)
      const height = 0.18 + (1 - t) * (style === 'rally' ? 0.35 : 0.26) + crown * 0.07
      levels[j * width + i] = Math.round(height / pitch)
    }
  }
  const positions = [], normals = [], uvs = [], indices = []
  function face(points, n) {
    const start = positions.length / 3
    for (const [u, h, v] of points) {
      positions.push(u * pitch - 0.9, floor + h * pitch, 0.35 + v * pitch)
      normals.push(...n)
      uvs.push(u / width, v / length)
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  const level = (i, j) => i < 0 || j < 0 || i >= width || j >= length ? 0 : levels[j * width + i]
  for (let j = 0; j < length; j++) {
    for (let i = 0; i < width;) {
      const h = level(i, j)
      let end = i + 1
      while (end < width && level(end, j) === h) end++
      if (h) {
        face([[i,h,j],[i,h,j+1],[end,h,j+1],[end,h,j]], [0,1,0])
        for (const side of [-1, 1]) {
          const x = side < 0 ? i : end
          const low = level(side < 0 ? i - 1 : end, j)
          if (low < h) {
            const p = [[x,low,j],[x,h,j],[x,h,j+1],[x,low,j+1]]
            face(side > 0 ? p : p.reverse(), [side,0,0])
          }
          const z = side < 0 ? j : j + 1
          for (let k = i; k < end;) {
            const adjacent = level(k, j + side)
            let stop = k + 1
            while (stop < end && level(stop, j + side) === adjacent) stop++
            if (adjacent < h) {
              const p = [[k,adjacent,z],[stop,adjacent,z],[stop,h,z],[k,h,z]]
              face(side > 0 ? p : p.reverse(), [0,0,side])
            }
            k = stop
          }
        }
      }
      i = end
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}
