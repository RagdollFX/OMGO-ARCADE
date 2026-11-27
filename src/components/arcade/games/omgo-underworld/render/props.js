// Instanzierte Props und geparkte Autos der nahen Blöcke.
//
// Ein InstancedMesh je Modell und Materialgruppe für alle geladenen Detail-Blöcke: 400 Laternen, Bäume und Autos
// kosten so nur eine Handvoll Draw Calls. Positionen liegen auf dem Raster des jeweiligen Modells, Drehungen in
// Vierteln – Props sitzen damit exakt im Voxelgitter der Stadt. Autos, die der Spieler bewegt hat, fehlen hier
// (sie werden als eigene Fahrzeuge gezeichnet).
import * as THREE from 'three'
import { vehicleKey } from '../shared/vehicles.js'
import { VOXEL, FINE } from '../shared/config.js'
import { PROP_SCALE } from '../assets/props.js'

const GRID = { base: VOXEL, fine: FINE, coarse: VOXEL * 2 }
const snapTo = (v, g) => Math.round(v / g) * g
const quarter = (r) => Math.round(r / (Math.PI / 2)) * (Math.PI / 2)

export function createPropLayer({ scene, library, materials }) {
  const root = new THREE.Group()
  root.name = 'props'
  scene.add(root)
  const layers = new Map() // key → { meshes, capacity }
  let shadows = true
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pos = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)
  const stats = { instances: 0, keys: 0 }

  function layer(key, need) {
    let L = layers.get(key)
    if (L && L.capacity >= need) return L
    const asset = library.get(key)
    if (!asset) return null
    if (L) for (const m of L.meshes) (root.remove(m), m.dispose())
    const capacity = Math.max(8, 2 ** Math.ceil(Math.log2(need)))
    const parked = key.startsWith('car:')
    const meshes = []
    for (const [group, geo] of Object.entries(asset.parts[0].geometries)) {
      if (!geo) continue
      const mat =
        group === 'emissive' && parked ? materials.parkedLights : materials.forGroup(group)
      const mesh = new THREE.InstancedMesh(geo, mat, capacity)
      mesh.count = 0
      mesh.castShadow = shadows && group !== 'emissive'
      mesh.receiveShadow = true
      mesh.userData.group = group
      meshes.push(mesh)
      root.add(mesh)
    }
    L = { meshes, capacity }
    layers.set(key, L)
    return L
  }

  /** Belegung aus den Detail-Blöcken neu aufbauen. taken: Set der bewegten Park-ids */
  function rebuild(cells, taken) {
    const lists = new Map()
    const push = (key, x, y, z, rot) => {
      let l = lists.get(key)
      if (!l) lists.set(key, (l = []))
      l.push(x, y, z, rot)
    }
    for (const d of cells) {
      for (const p of d.props) {
        const g = GRID[PROP_SCALE[p.type] ?? 'fine']
        push(`prop:${p.type}:${p.v}`, snapTo(p.x, g), p.y, snapTo(p.z, g), quarter(p.rot))
      }
      for (const c of d.parked)
        if (!taken.has(c.id))
          push(
            vehicleKey(c.type, c.paint, true),
            snapTo(c.x, FINE),
            d.base && isOnLot(d, c) ? d.base : 0,
            snapTo(c.z, FINE),
            quarter(c.yaw),
          )
    }
    let total = 0
    for (const [key, L] of layers) if (!lists.has(key)) for (const m of L.meshes) m.count = 0
    for (const [key, arr] of lists) {
      const n = arr.length / 4
      const L = layer(key, n)
      if (!L) continue
      for (const mesh of L.meshes) {
        for (let k = 0; k < n; k++) {
          pos.set(arr[k * 4], arr[k * 4 + 1], arr[k * 4 + 2])
          q.setFromAxisAngle(up, arr[k * 4 + 3])
          m4.compose(pos, q, one)
          mesh.setMatrixAt(k, m4)
        }
        mesh.count = n
        mesh.instanceMatrix.needsUpdate = true
        mesh.computeBoundingSphere()
      }
      total += n
    }
    stats.instances = total
    stats.keys = lists.size
  }

  function setShadows(on) {
    shadows = on
    for (const L of layers.values())
      for (const m of L.meshes) m.castShadow = on && m.userData.group !== 'emissive'
  }

  function dispose() {
    for (const L of layers.values()) for (const m of L.meshes) m.dispose()
    layers.clear()
    scene.remove(root)
  }

  return { rebuild, setShadows, dispose, stats }
}

/** Steht ein geparktes Auto auf einem Grundstück (Einfahrt, Parkplatz) statt auf der Fahrbahn? */
export function isOnLot(d, c) {
  const lx = c.x - d.ox
  const lz = c.z - d.oz
  return lx > 10 && lx < 54 && lz > 10 && lz < 54
}

// ---------- Lichtkegel am Boden ----------

const DECAL_VERT = /* glsl */ `
attribute vec3 instanceTint;
varying vec2 vUv;
varying vec3 vTint;
void main() {
  vUv = uv;
  vTint = instanceTint;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`
const DECAL_FRAG = /* glsl */ `
uniform float uNight;
uniform float uWet;
varying vec2 vUv;
varying vec3 vTint;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = pow(max(0.0, 1.0 - r), 2.2) * uNight;
  gl_FragColor = vec4(vTint * a * (0.55 + uWet * 0.6), 1.0);
}`

/**
 * Additive Lichtflecken unter Laternen und Leuchtreklamen (kostet fast nichts, wirkt wie viele Lichtquellen).
 */
export function createLightPools(scene, materials) {
  const max = 600
  const geo = new THREE.PlaneGeometry(1, 1)
  geo.rotateX(-Math.PI / 2)
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3)
  geo.setAttribute('instanceTint', tint)
  const mat = new THREE.ShaderMaterial({
    vertexShader: DECAL_VERT,
    fragmentShader: DECAL_FRAG,
    uniforms: { uNight: materials.uniforms.uNight, uWet: materials.uniforms.uWet },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const mesh = new THREE.InstancedMesh(geo, mat, max)
  mesh.count = 0
  mesh.renderOrder = 2
  mesh.frustumCulled = false
  scene.add(mesh)
  const m4 = new THREE.Matrix4()
  const c = new THREE.Color()

  function rebuild(cells) {
    let n = 0
    for (const d of cells)
      for (const l of d.lights) {
        if (n >= max) break
        const s = l.range * (l.kind === 'neon' ? 1.1 : 1.35)
        const y = (l.kind === 'neon' ? d.base : 0) + 0.02
        m4.makeScale(s, 1, s).setPosition(l.x, y, l.z)
        mesh.setMatrixAt(n, m4)
        c.set(l.color).multiplyScalar(l.i * (l.kind === 'neon' ? 0.55 : 0.7))
        tint.setXYZ(n, c.r, c.g, c.b)
        n++
      }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    tint.needsUpdate = true
  }

  return {
    rebuild,
    dispose() {
      scene.remove(mesh)
      geo.dispose()
      mat.dispose()
      mesh.dispose()
    },
  }
}

// ---------- Meer und Umland ----------

/** Meer (unter allem, sichtbar hinter den Kais) und dunkles Umland jenseits des Waldgürtels */
export function createSurroundings(scene, materials) {
  const make = (x0, z0, x1, z1, y, hex, mat) => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1)
    geo.rotateX(-Math.PI / 2)
    const n = geo.attributes.position.count
    const col = new Float32Array(n * 3)
    const cc = new THREE.Color(hex)
    for (let k = 0; k < n; k++) col.set([cc.r, cc.g, cc.b], k * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geo.setAttribute('aSurf', new THREE.BufferAttribute(new Uint8Array(n * 2).fill(240), 2, true))
    const m = new THREE.Mesh(geo, mat)
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
    m.receiveShadow = true
    scene.add(m)
    return m
  }
  // Umland ohne Voxelgitter → eigenes schlichtes Material (keine Fasen)
  const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  const sea = make(-600, -600, 1300, 1300, -0.85, '#163f4d', materials.water)
  const land = make(-600, -600, 646, 646, -0.04, '#2f4228', landMat)
  return {
    dispose() {
      for (const m of [sea, land]) {
        scene.remove(m)
        m.geometry.dispose()
      }
      landMat.dispose()
    },
  }
}
