// Modell-Bibliothek: lässt Voxel-Modelle in Web Workern bauen und mesht sie dort (Greedy Meshing),
// erzeugt im Haupt-Thread daraus geteilte BufferGeometries und hält sie im Cache.
// Jede Geometrie existiert genau einmal und wird von allen Instanzen geteilt (Geometry Reuse).
import * as THREE from 'three'
import { buildMeshData } from '../voxel/build.js'

function toGeometry(g) {
  if (!g) return null
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(g.color, 3))
  geo.setAttribute('aSway', new THREE.BufferAttribute(g.sway, 1))
  // PBR-Oberfläche (Rauheit, Metall) und Voxel-Gitter für die Detail-Normalen (materials.js)
  const n = g.position.length / 3
  let surf = g.surf
  if (!surf) {
    surf = new Uint8Array(n * 2)
    for (let k = 0; k < n; k++) surf[k * 2] = 225
  }
  let vox = g.vox
  if (!vox) {
    vox = new Int16Array(n * 3)
    for (let k = 0; k < n * 3; k++) vox[k] = Math.round(g.position[k] * 32)
  }
  geo.setAttribute('aSurf', new THREE.BufferAttribute(surf, 2, true))
  geo.setAttribute('aVox', new THREE.BufferAttribute(vox, 3, false))
  geo.setIndex(new THREE.BufferAttribute(g.index, 1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

function toAsset(data) {
  const parts = data.parts.map((p) => {
    const geometries = {
      solid: toGeometry(p.mesh.solid),
      glow: toGeometry(p.mesh.glow),
      flame: toGeometry(p.mesh.flame),
    }
    const box = new THREE.Box3()
    for (const g of Object.values(geometries)) if (g) box.union(g.boundingBox)
    return { name: p.name, pos: new THREE.Vector3(...p.pos), geometries, box }
  })
  const box = new THREE.Box3()
  for (const p of parts) box.union(p.box.clone().translate(p.pos))
  return {
    key: data.key,
    parts,
    part: Object.fromEntries(parts.map((p) => [p.name, p])),
    meta: data.meta,
    box,
  }
}

export function createLibrary() {
  const cache = new Map()
  const inflight = new Map()
  const pending = new Map()
  const workers = []
  let nextId = 1
  let disposed = false

  const count = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 4) - 1))
  try {
    for (let i = 0; i < count; i++) {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
      w.jobs = 0
      w.onmessage = (e) => {
        w.jobs--
        const job = pending.get(e.data.id)
        if (!job) return
        pending.delete(e.data.id)
        if (e.data.error) job.reject(new Error(e.data.error))
        else job.resolve(e.data.data)
      }
      w.onerror = (e) => {
        // Worker nicht nutzbar (z. B. Sicherheitsrichtlinie): offene Aufträge im Haupt-Thread bauen
        e.preventDefault?.()
        w.broken = true
        for (const [id, job] of pending)
          if (job.worker === w) {
            pending.delete(id)
            job.fallback()
          }
      }
      workers.push(w)
    }
  } catch {
    workers.length = 0
  }

  function buildLocal(key) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(buildMeshData(key))
        } catch (err) {
          reject(err)
        }
      }, 0)
    })
  }

  function request(key) {
    const ok = workers.filter((w) => !w.broken)
    if (!ok.length) return buildLocal(key)
    const w = ok.reduce((a, b) => (b.jobs < a.jobs ? b : a))
    const id = nextId++
    return new Promise((resolve, reject) => {
      const job = {
        resolve,
        reject,
        worker: w,
        fallback: () => buildLocal(key).then(resolve, reject),
      }
      pending.set(id, job)
      w.jobs++
      w.postMessage({ id, key })
    })
  }

  function loadOne(key) {
    if (cache.has(key)) return Promise.resolve(cache.get(key))
    if (inflight.has(key)) return inflight.get(key)
    const p = request(key).then((data) => {
      inflight.delete(key)
      if (disposed) return null
      const asset = toAsset(data)
      cache.set(key, asset)
      return asset
    })
    inflight.set(key, p)
    return p
  }

  /** Mehrere Modelle laden; onProgress(fertig, gesamt) */
  async function load(keys, onProgress = () => {}) {
    let done = 0
    onProgress(0, keys.length)
    await Promise.all(
      keys.map((k) =>
        loadOne(k).then(
          (a) => {
            onProgress(++done, keys.length)
            return a
          },
          (err) => {
            console.error(`OMGO FARM: Modell ${k} konnte nicht gebaut werden`, err)
            onProgress(++done, keys.length)
          },
        ),
      ),
    )
  }

  const get = (key) => cache.get(key) ?? null

  function dispose() {
    disposed = true
    for (const w of workers) w.terminate()
    workers.length = 0
    for (const a of cache.values())
      for (const p of a.parts) for (const g of Object.values(p.geometries)) g?.dispose()
    cache.clear()
    pending.clear()
  }

  return { load, loadOne, get, dispose }
}
