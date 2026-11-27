// Instanzierte Darstellung wiederholter Modelle: ein InstancedMesh je Modell, Materialgruppe und Kachel
// (CHUNK × CHUNK Felder). 300 Bäume = eine Handvoll Draw Calls; Kacheln außerhalb des Bildes (oder des
// Schattenbereichs) überspringt three.js per Frustum Culling. sync() übernimmt eine komplette neue Belegung (Modell → Matrizen),
// Kapazitäten wachsen bei Bedarf (verdoppeln), nicht mehr benutzte Layer werden geleert.
import * as THREE from 'three'
import { assetInfo } from '../assets/index.js'

const CHUNK = 9

export class InstanceLayers {
  constructor(parent, library, materials, { castShadow = true, receiveShadow = true } = {}) {
    this.parent = parent
    this.library = library
    this.materials = materials
    this.castShadow = castShadow
    this.receiveShadow = receiveShadow
    this.layers = new Map() // key → { meshes: [InstancedMesh], capacity, count, refs: [] }
  }

  ensure(id, key, need) {
    let layer = this.layers.get(id)
    if (layer && layer.capacity >= need) return layer
    const asset = this.library.get(key)
    if (!asset) return null
    const capacity = Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(1, need))))
    if (layer)
      for (const m of layer.meshes) {
        this.parent.remove(m)
        m.dispose()
      }
    const cull = assetInfo(key).entry.cull
    const meshes = []
    const part = asset.parts[0]
    for (const [group, geo] of Object.entries(part.geometries)) {
      if (!geo) continue
      const mesh = new THREE.InstancedMesh(geo, this.materials.forGroup(group, cull), capacity)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = this.castShadow && group !== 'flame'
      mesh.receiveShadow = this.receiveShadow
      mesh.count = 0
      mesh.userData.layerKey = key
      meshes.push(mesh)
      this.parent.add(mesh)
    }
    layer = { meshes, capacity, count: 0, refs: [] }
    this.layers.set(id, layer)
    return layer
  }

  /**
   * Neue Belegung übernehmen. entries: Map(key → [{ matrix, ref }]) – ref (z. B. Objekt-uid) erlaubt
   * später gezielte Einzel-Updates (Wackeln beim Holzhacken).
   */
  sync(input) {
    // nach Kacheln aufteilen
    const entries = new Map()
    for (const [key, list] of input) {
      for (const e of list) {
        const el = e.matrix.elements
        const id = `${key}#${Math.floor(el[12] / CHUNK)},${Math.floor(el[14] / CHUNK)}`
        if (!entries.has(id)) entries.set(id, { key, list: [] })
        entries.get(id).list.push(e)
      }
    }
    for (const [id, layer] of this.layers) {
      if (entries.has(id)) continue
      layer.count = 0
      layer.refs = []
      for (const m of layer.meshes) m.count = 0
    }
    for (const [id, { key, list }] of entries) {
      const layer = this.ensure(id, key, list.length)
      if (!layer) continue
      layer.count = list.length
      layer.refs = list.map((e) => e.ref)
      for (const m of layer.meshes) {
        for (let i = 0; i < list.length; i++) m.setMatrixAt(i, list[i].matrix)
        m.count = list.length
        m.instanceMatrix.needsUpdate = true
        m.computeBoundingSphere()
      }
    }
  }

  /** Index einer Instanz über ihre ref finden */
  find(ref) {
    for (const [key, layer] of this.layers) {
      const i = layer.refs.indexOf(ref)
      if (i >= 0) return { key, layer, index: i }
    }
    return null
  }

  setMatrix(hit, matrix) {
    for (const m of hit.layer.meshes) {
      m.setMatrixAt(hit.index, matrix)
      m.instanceMatrix.needsUpdate = true
    }
  }

  setShadows(cast) {
    this.castShadow = cast
    for (const layer of this.layers.values())
      for (const m of layer.meshes) m.castShadow = cast && m.material !== this.materials.flame
  }

  dispose() {
    for (const layer of this.layers.values())
      for (const m of layer.meshes) {
        this.parent.remove(m)
        m.dispose()
      }
    this.layers.clear()
  }
}

const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _p = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

/** Matrix aus Position, Drehung um y und gleichmäßiger Skalierung */
export function placeMatrix(x, y, z, rotY = 0, scale = 1) {
  _q.setFromAxisAngle(_up, rotY)
  _s.set(scale, scale, scale)
  _p.set(x, y, z)
  return new THREE.Matrix4().compose(_p, _q, _s)
}
