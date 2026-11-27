// Baut aus der Voxelwelt die three.js-Geometrie.
// - Nur sichtbare Flächen (Nachbar nicht massiv) → wenige Dreiecke
// - Vertex Ambient Occlusion: Ecken und Kanten zwischen Voxeln werden abgedunkelt
// - Leichte Farbvariation pro Voxel, damit große Flächen lebendig wirken
// - Rampen als exakte Schrägen
// - Eine Geometrie pro Material (= ein Draw Call pro Material)
import * as THREE from 'three'
import { MAT } from '../../shared/maps/builder.js'
import { getTextureSet, TEX_WORLD } from './textures.js'

const AO_CURVE = [0.42, 0.62, 0.82, 1]

const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
]

// Material-ID → Texturset und Zusatzwerte. glow = leuchtendes Material (Emissive).
const MATERIAL_DEFS = {
  [MAT.floor]: { tex: 'floor' },
  [MAT.wall]: { tex: 'wall' },
  [MAT.plate]: { tex: 'plate' },
  [MAT.containerGold]: { tex: 'containerGold' },
  [MAT.containerBlue]: { tex: 'containerBlue' },
  [MAT.containerRed]: { tex: 'containerRed' },
  [MAT.crate]: { tex: 'crate' },
  [MAT.hazard]: { tex: 'hazard' },
  [MAT.glowGold]: { glow: 0xffb84a },
  [MAT.glowCyan]: { glow: 0x3de6ff },
  [MAT.steel]: { tex: 'steel' },
  [MAT.tile]: { tex: 'tile' },
  [MAT.grass]: { tex: 'grass', particle: 0x5c8f3e },
  [MAT.asphalt]: { tex: 'asphalt', particle: 0x45474c },
  [MAT.sidewalk]: { tex: 'sidewalk', particle: 0xaaa89f },
  [MAT.roadLine]: { tex: 'roadLine', particle: 0xe8e6dc },
  [MAT.sidingMint]: { tex: 'sidingMint', particle: 0x9fd9c2 },
  [MAT.sidingSalmon]: { tex: 'sidingSalmon', particle: 0xf2a28c },
  [MAT.sidingCream]: { tex: 'sidingCream', particle: 0xf1e3bf },
  [MAT.sidingBlue]: { tex: 'sidingBlue', particle: 0x9cc0ea },
  [MAT.roofRed]: { tex: 'roofRed', particle: 0x8a4434 },
  [MAT.roofGrey]: { tex: 'roofGrey', particle: 0x5c6470 },
  [MAT.picket]: { tex: 'picket', particle: 0xeae6dc },
  [MAT.hedge]: { tex: 'hedge', particle: 0x4f8a3c },
  [MAT.trunk]: { tex: 'trunk', particle: 0x6c4c32 },
  [MAT.glass]: { tex: 'glass', particle: 0xbfe0ff, o: { envMapIntensity: 1.6 } },
  [MAT.carRed]: { tex: 'carRed', particle: 0xd8473f, o: { envMapIntensity: 1.3 } },
  [MAT.carBlue]: { tex: 'carBlue', particle: 0x3f7fd8, o: { envMapIntensity: 1.3 } },
  [MAT.carYellow]: { tex: 'carYellow', particle: 0xf2c443, o: { envMapIntensity: 1.3 } },
  [MAT.wood]: { tex: 'wood', particle: 0x9c6c42 },
  [MAT.water]: { tex: 'water', particle: 0x8fd0f0, o: { envMapIntensity: 1.5 } },
  [MAT.tire]: { tex: 'tire', particle: 0x2a2a2e },
  [MAT.lamp]: { glow: 0xffdca0 },
  [MAT.mapleGreen]: { tex: 'canopy', color: 0x627d43 },
  [MAT.mapleLime]: { tex: 'canopy', color: 0x91a64b },
  [MAT.mapleRust]: { tex: 'canopy', color: 0xae4d36 },
  [MAT.mapleCopper]: { tex: 'canopy', color: 0xdc7646 },
  [MAT.mapleGold]: { tex: 'canopy', color: 0xd6a34a },
  [MAT.soil]: { color: 0x564338 },
  [MAT.clay]: { color: 0xb36b4d },
  [MAT.enamel]: { color: 0x426a67 },
  [MAT.canvas]: { color: 0xe5ba66 },
  [MAT.stone]: { color: 0xb2aca0 },
}

/** Darstellung je Material-ID – nur für Materialien, die in der Welt vorkommen (Texturen werden lazy gemalt). */
export function createWorldMaterials(quality, world) {
  const used = new Set(world.mat)
  used.delete(0)
  const std = (set, o = {}) =>
    new THREE.MeshStandardMaterial({
      map: set.map,
      normalMap: set.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: set.roughnessMap,
      metalnessMap: set.roughnessMap,
      roughness: 1,
      metalness: 1,
      vertexColors: true,
      envMapIntensity: 0.9,
      ...o,
    })
  const mats = {}
  for (const id of used) {
    const def = MATERIAL_DEFS[id] ?? MATERIAL_DEFS[MAT.wall]
    if (def.glow) {
      mats[id] = std(getTextureSet('glow'), {
        color: new THREE.Color(def.glow).multiplyScalar(0.25),
        emissive: def.glow,
        emissiveIntensity: quality.bloom ? 1.15 : 1,
        roughness: 0.4,
        metalness: 0,
        metalnessMap: null,
      })
    } else if (!def.tex) {
      mats[id] = new THREE.MeshStandardMaterial({ color: def.color, vertexColors: true, roughness: 0.9 })
    } else {
      mats[id] = std(getTextureSet(def.tex), { color: def.color ?? 0xffffff, ...def.o })
    }
  }
  return mats
}

/** Farben für Partikel, wenn ein Schuss ein Material trifft. */
export const MAT_PARTICLE_COLOR = {
  [MAT.floor]: 0x77736d, [MAT.wall]: 0x5d6372, [MAT.plate]: 0x8a909a, [MAT.containerGold]: 0xd99a32,
  [MAT.containerBlue]: 0x2f5fa8, [MAT.containerRed]: 0xa8382f, [MAT.crate]: 0xa87844, [MAT.hazard]: 0xeeb828,
  [MAT.glowGold]: 0xffd27a, [MAT.glowCyan]: 0x8ff3ff, [MAT.steel]: 0x4a505c, [MAT.tile]: 0xb2b6bc,
  ...Object.fromEntries(Object.entries(MATERIAL_DEFS).filter(([, d]) => d.particle).map(([id, d]) => [id, d.particle])),
  ...Object.fromEntries(Object.entries(MATERIAL_DEFS).filter(([, d]) => d.color !== undefined).map(([id, d]) => [id, d.color])),
}

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function buildWorldMesh(world, materials) {
  const buckets = new Map() // mat → { pos, nor, uv, col, idx }
  const bucket = (m) => {
    if (!buckets.has(m)) buckets.set(m, { pos: [], nor: [], uv: [], col: [], idx: [] })
    return buckets.get(m)
  }
  const solid = (x, y, z) => (world.get(x, y, z) !== 0 && y >= 0 ? 1 : 0)
  const occludes = (x, y, z) => world.isFull(x, y, z)

  function uvFor(n, wx, wy, wz) {
    if (n[0]) return [(n[0] > 0 ? -wz : wz) / TEX_WORLD, wy / TEX_WORLD]
    if (n[1]) return [wx / TEX_WORLD, wz / TEX_WORLD]
    return [(n[2] > 0 ? wx : -wx) / TEX_WORLD, wy / TEX_WORLD]
  }

  function pushQuad(b, verts, normal, ao, tint) {
    const base = b.pos.length / 3
    for (let i = 0; i < 4; i++) {
      const [wx, wy, wz] = verts[i]
      b.pos.push(wx, wy, wz)
      b.nor.push(normal[0], normal[1], normal[2])
      const [u, v] = uvFor(normal[1] && Math.abs(normal[1]) < 0.99 ? [0, 1, 0] : normal, wx, wy, wz)
      b.uv.push(u, v)
      const c = AO_CURVE[ao[i]] * tint
      b.col.push(c, c, c)
    }
    // Diagonale so legen, dass die AO-Verläufe nicht verzerren
    if (ao[0] + ao[2] < ao[1] + ao[3]) b.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base)
    else b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  const { sx, sy, sz, voxelSize } = world
  // A fine-grid lawn or roof would otherwise submit four times as many
  // triangles. Tile only homogeneous, fully exposed faces. Borders, slopes
  // and any face with a neighbour casting vertex AO retain their own corners.
  const tiledFaces = voxelSize < .5 ? new Uint8Array(world.mat.length) : null
  const strides = [1, sx * sz, sx]
  const limits = [sx, sy, sz]
  function flatTile(x, y, z, cell, face, u, v, material) {
    const origin = [x, y, z]
    const outside = [x + face.n[0], y + face.n[1], z + face.n[2]]
    for (const size of [4, 2]) {
      if (origin[u] % size || origin[v] % size ||
          origin[u] + size > limits[u] || origin[v] + size > limits[v]) continue
      let clear = true
      const probe = [...outside]
      for (let j = -1; clear && j <= size; j++) {
        probe[v] = outside[v] + j
        for (let i = -1; i <= size; i++) {
          probe[u] = outside[u] + i
          if (world.get(probe[0], probe[1], probe[2])) { clear = false; break }
          if (i < 0 || j < 0 || i === size || j === size) continue
          const index = cell + i * strides[u] + j * strides[v]
          if (world.mat[index] !== material || world.shape[index]) { clear = false; break }
        }
      }
      if (clear) return size
    }
    return 1
  }
  for (let y = 0; y < sy; y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const m = world.get(x, y, z)
        if (!m) continue
        const shapeId = world.shapeAt(x, y, z)
        const b = bucket(m)
        const tint = 0.93 + hash3(x, y, z) * 0.12
        if (shapeId === 0) {
          const cell = world.index(x, y, z)
          for (let face = 0; face < FACES.length; face++) {
            const f = FACES[face]
            if (tiledFaces && (tiledFaces[cell] & (1 << face))) continue
            const nx = x + f.n[0]
            const ny = y + f.n[1]
            const nz = z + f.n[2]
            if (ny < 0) continue
            if (occludes(nx, ny, nz)) continue
            if (f.n[1] === 1 && world.get(nx, ny, nz) !== 0) continue // Rampe darüber deckt ab
            // Außenseiten der Map (außerhalb des Rasters) werden nicht gezeichnet
            if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue
            const verts = []
            const ao = []
            const axis = f.n[0] ? 0 : f.n[1] ? 1 : 2
            const t1 = axis === 0 ? 1 : 0
            const t2 = axis === 2 ? 1 : 2
            const size = tiledFaces ? flatTile(x, y, z, cell, f, t1, t2, m) : 1
            if (size > 1) {
              for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
                tiledFaces[cell + i * strides[t1] + j * strides[t2]] |= 1 << face
              }
              for (const c of f.c) {
                verts.push([(x + c[0] * (axis === 0 ? 1 : size)) * voxelSize,
                  (y + c[1] * (axis === 1 ? 1 : size)) * voxelSize, (z + c[2] * (axis === 2 ? 1 : size)) * voxelSize])
              }
              pushQuad(b, verts, f.n, [3, 3, 3, 3], tint)
              continue
            }
            for (const c of f.c) {
              verts.push([(x + c[0]) * voxelSize, (y + c[1]) * voxelSize, (z + c[2]) * voxelSize])
              const p = [nx, ny, nz]
              const d1 = c[t1] ? 1 : -1
              const d2 = c[t2] ? 1 : -1
              const s1 = [...p]
              s1[t1] += d1
              const s2 = [...p]
              s2[t2] += d2
              const cc = [...p]
              cc[t1] += d1
              cc[t2] += d2
              const a = solid(...s1)
              const bb = solid(...s2)
              const k = solid(...cc)
              ao.push(a && bb ? 0 : 3 - (a + bb + k))
            }
            pushQuad(b, verts, f.n, ao, tint)
          }
        } else {
          emitSlope(b, world.shapes[shapeId], x, y, z, tint)
        }
      }
    }
  }

  function emitSlope(b, sh, x, y, z, tint) {
    const hAt = (cx, cz) => {
      let f = sh.axis === 0 ? cx : cz
      if (sh.dir < 0) f = 1 - f
      return sh.lo + (sh.hi - sh.lo) * f
    }
    const V = (cx, h, cz) => [(x + cx) * voxelSize, (y + h) * voxelSize, (z + cz) * voxelSize]
    // Schräge Oberseite
    const top = [V(0, hAt(0, 0), 0), V(0, hAt(0, 1), 1), V(1, hAt(1, 1), 1), V(1, hAt(1, 0), 0)]
    const e1 = top[1].map((v, i) => v - top[0][i])
    const e2 = top[2].map((v, i) => v - top[0][i])
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const l = Math.hypot(...n)
    pushQuad(b, top, n.map((v) => v / l), [3, 3, 3, 3], tint)
    // Seiten (Trapeze bis zur Schräge)
    const sides = [
      { n: [1, 0, 0], c: [[1, 0], [1, 0], [1, 1], [1, 1]], nb: [x + 1, y, z] },
      { n: [-1, 0, 0], c: [[0, 1], [0, 1], [0, 0], [0, 0]], nb: [x - 1, y, z] },
      { n: [0, 0, 1], c: [[1, 1], [1, 1], [0, 1], [0, 1]], nb: [x, y, z + 1] },
      { n: [0, 0, -1], c: [[0, 0], [0, 0], [1, 0], [1, 0]], nb: [x, y, z - 1] },
    ]
    for (const s of sides) {
      if (occludes(...s.nb)) continue
      const [c0, , c2] = s.c
      const h0 = hAt(c0[0], c0[1])
      const h1 = hAt(c2[0], c2[1])
      if (h0 <= 0.001 && h1 <= 0.001) continue
      pushQuad(b, [V(c0[0], 0, c0[1]), V(c0[0], h0, c0[1]), V(c2[0], h1, c2[1]), V(c2[0], 0, c2[1])], s.n, [3, 3, 3, 3], tint)
    }
    if (!occludes(x, y - 1, z) && y > 0) {
      pushQuad(b, [V(0, 0, 0), V(1, 0, 0), V(1, 0, 1), V(0, 0, 1)], [0, -1, 0], [3, 3, 3, 3], tint)
    }
  }

  const group = new THREE.Group()
  group.name = 'world'
  for (const [m, b] of buckets) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
    geo.setIndex(b.idx)
    geo.computeBoundingSphere()
    const mesh = new THREE.Mesh(geo, materials[m] ?? materials[MAT.wall])
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    group.add(mesh)
  }
  return group
}
