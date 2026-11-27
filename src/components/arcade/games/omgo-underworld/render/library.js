// Bibliothek: Web-Worker-Pool für Voxel-Assets und Stadt-Chunks, Umwandlung in BufferGeometries, Cache.
//
// Assets (Figuren, Autos, Props) werden einmal gebaut und von allen Instanzen geteilt (Geometry Reuse).
// Chunks werden nach Priorität (Nähe zur Kamera) gebaut; veraltete Aufträge lassen sich verwerfen.
// Fällt ein Worker aus (z. B. Sicherheitsrichtlinie), baut der Haupt-Thread selbst.
import * as THREE from 'three'
import { buildAssetData, buildChunkData } from './build.js'

/** Mesh-Gruppe (Typed Arrays) → BufferGeometry mit den Attributen der Voxel-Materialien */
export function toGeometry(g, { lit = null } = {}) {
  if (!g) return null
  const geo = new THREE.BufferGeometry()
  const n = g.position.length / 3
  geo.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3, g.normal instanceof Int8Array))
  geo.setAttribute('color', new THREE.BufferAttribute(g.color, 3))
  geo.setAttribute('aSurf', new THREE.BufferAttribute(g.surf, 2, true))
  geo.setAttribute('aVox', new THREE.BufferAttribute(g.vox, 3, false))
  // Leuchtwert: Brush liefert ihn je Ecke (Fenster, Neon); Farm-Mesher-Modelle bekommen einen festen Wert
  if (g.lit) geo.setAttribute('aLit', new THREE.BufferAttribute(g.lit, 1))
  else if (lit != null)
    geo.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n).fill(lit), 1))
  if (g.sway) geo.setAttribute('aSway', new THREE.BufferAttribute(g.sway, 1))
  geo.setIndex(new THREE.BufferAttribute(g.index, 1))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/** Asset-Daten → { parts: [{ name, pos, parent, geometries: { solid, glass, emissive } }], meta } */
function toAsset(data) {
  const lit = data.meta?.alwaysOn ? 1 : 0
  const parts = data.parts.map((p) => ({
    name: p.name,
    pos: new THREE.Vector3(...p.pos),
    parent: p.parent,
    geometries: {
      solid: toGeometry(p.mesh.solid),
      glass: toGeometry(p.mesh.glow, { lit: 0 }),
      emissive: toGeometry(p.mesh.flame, { lit }),
    },
  }))
  const box = new THREE.Box3()
  for (const p of parts)
    for (const g of Object.values(p.geometries))
      if (g) box.union(g.boundingBox.clone().translate(p.pos))
  return {
    key: data.key,
    parts,
    part: Object.fromEntries(parts.map((p) => [p.name, p])),
    meta: data.meta,
    box,
  }
}

export function createLibrary() {
  const assets = new Map()
  const inflight = new Map()
  const pending = new Map()
  const workers = []
  let nextId = 1
  let disposed = false
  const stats = { assetsBuilt: 0, chunksBuilt: 0, workerMs: 0 }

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
        stats.workerMs += performance.now() - job.t
        if (e.data.error) job.reject(new Error(e.data.error))
        else job.resolve(e.data.data)
        pump()
      }
      w.onerror = (e) => {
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

  // Warteschlange mit Priorität (kleiner = dringender)
  const queue = []
  function local(msg) {
    return new Promise((resolve, reject) =>
      setTimeout(() => {
        try {
          resolve(
            msg.kind === 'chunk'
              ? buildChunkData(msg.i, msg.j, msg.seed, msg.lod)
              : buildAssetData(msg.key),
          )
        } catch (err) {
          reject(err)
        }
      }, 0),
    )
  }
  function pump() {
    const ok = workers.filter((w) => !w.broken)
    while (queue.length) {
      queue.sort((a, b) => a.prio() - b.prio())
      if (!ok.length) {
        const job = queue.shift()
        if (job.cancelled?.()) {
          job.reject(new Error('cancelled'))
          continue
        }
        local(job.msg).then(job.resolve, job.reject)
        continue
      }
      const w = ok.reduce((a, b) => (b.jobs < a.jobs ? b : a))
      if (w.jobs >= 2) break
      const job = queue.shift()
      if (job.cancelled?.()) {
        job.reject(new Error('cancelled'))
        continue
      }
      const id = nextId++
      pending.set(id, {
        ...job,
        worker: w,
        t: performance.now(),
        fallback: () => local(job.msg).then(job.resolve, job.reject),
      })
      w.jobs++
      w.postMessage({ id, ...job.msg })
    }
  }
  function request(msg, prio = () => 0, cancelled = null) {
    return new Promise((resolve, reject) => {
      queue.push({ msg, prio, cancelled, resolve, reject })
      pump()
    })
  }

  function loadAsset(key) {
    if (assets.has(key)) return Promise.resolve(assets.get(key))
    if (inflight.has(key)) return inflight.get(key)
    const p = request({ kind: 'asset', key }, () => -1).then((data) => {
      inflight.delete(key)
      if (disposed) return null
      const a = toAsset(data)
      assets.set(key, a)
      stats.assetsBuilt++
      return a
    })
    inflight.set(key, p)
    return p
  }

  async function loadAssets(keys, onProgress = () => {}) {
    let done = 0
    onProgress(0, keys.length)
    await Promise.all(
      keys.map((k) =>
        loadAsset(k).then(
          () => onProgress(++done, keys.length),
          (err) => {
            console.error(`OMGO UNDERWORLD: Modell ${k} konnte nicht gebaut werden`, err)
            onProgress(++done, keys.length)
          },
        ),
      ),
    )
  }

  /** Chunk bauen lassen. prio(): Abstand zur Kamera; cancelled(): Auftrag inzwischen überflüssig */
  function loadChunk(i, j, seed, lod, prio, cancelled) {
    return request({ kind: 'chunk', i, j, seed, lod }, prio, cancelled).then((data) => {
      if (disposed) return null
      stats.chunksBuilt++
      const m = data.mesh
      return {
        key: data.key,
        quads: m.quads,
        geometries: {
          solid: toGeometry(m.solid),
          glass: toGeometry(m.glass),
          emissive: toGeometry(m.emissive),
          water: toGeometry(m.water),
        },
      }
    })
  }

  function dispose() {
    disposed = true
    for (const w of workers) w.terminate()
    workers.length = 0
    for (const a of assets.values())
      for (const p of a.parts) for (const g of Object.values(p.geometries)) g?.dispose()
    assets.clear()
    pending.clear()
    for (const job of queue) job.reject(new Error('disposed'))
    queue.length = 0
  }

  return {
    loadAsset,
    loadAssets,
    loadChunk,
    get: (key) => assets.get(key) ?? null,
    dispose,
    stats,
    get queued() {
      return queue.length + pending.size
    },
  }
}
