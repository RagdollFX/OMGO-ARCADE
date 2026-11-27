// OMGO SLICE: Anbindung der Saftspritzer-Simulation (fluid.js) an das Spiel.
//
// Normalfall: Die Simulation läuft im Web Worker (fluid.worker.js), der Hauptthread bleibt frei für
// Softbodies, Stoff und Darstellung. Pro Frame gehen neue Partikel und die Lage der Flächen (Stoffbanner,
// Theke) an den Worker; zurück kommen Positionen (für die Darstellung, ein Frame Verzug) und Treffer (für
// Flecken). Ist der Worker noch beschäftigt, sammelt der Client Zeit und neue Partikel für den nächsten Schritt.
// Ohne Worker (oder wenn er ausfällt) rechnet dieselbe Simulation im Hauptthread.
import { createFluid, surfaceHit, createHitInfo, writeHit, HIT_REC } from './fluid.js'

const REC = 10 // Werte pro neuem Partikel
const MAX_STEP = 1 / 20 // so viel Zeit holt ein einzelner Schritt höchstens auf

/**
 * @param {object} options  für createFluid
 * @param {(kind:number, x:number, y:number, z:number, vx:number, vy:number, vz:number, size:number, color:{r,g,b}, info:object) => void} onHit
 *   info: wo der Tropfen haftet (createHitInfo in fluid.js)
 */
export function createFluidClient(options, onHit) {
  const max = options.max ?? 2600
  const probe = createFluid({ ...options, max: 1 })
  let local = null
  let worker = null
  let busy = false
  let pendingDt = 0
  let emits = []
  let state = { count: 0, x: new Float32Array(0), v: new Float32Array(0), color: new Float32Array(0) }
  const hitColor = { r: 0, g: 0, b: 0 }
  const hitInfo = createHitInfo()
  const localHits = []

  // Treffer-Datensätze (HIT_REC Werte, writeHit) an onHit weitergeben
  function deliver(h) {
    for (let i = 0; i + HIT_REC - 1 < h.length; i += HIT_REC) {
      hitColor.r = h[i + 8]; hitColor.g = h[i + 9]; hitColor.b = h[i + 10]
      hitInfo.group = h[i + 11]
      hitInfo.lx = h[i + 12]; hitInfo.ly = h[i + 13]; hitInfo.lz = h[i + 14]
      hitInfo.nx = h[i + 15]; hitInfo.ny = h[i + 16]; hitInfo.nz = h[i + 17]
      hitInfo.u = h[i + 18]; hitInfo.v = h[i + 19]
      onHit(h[i], h[i + 1], h[i + 2], h[i + 3], h[i + 4], h[i + 5], h[i + 6], h[i + 7], hitColor, hitInfo)
    }
  }

  function useLocal() {
    worker?.terminate()
    worker = null
    if (!local) local = createFluid(options)
    emits = []
  }

  try {
    worker = new Worker(new URL('./fluid.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => {
      state = event.data
      busy = false
      deliver(state.hits)
    }
    worker.onerror = useLocal
    worker.postMessage({ type: 'init', options })
  } catch {
    useLocal()
  }

  return {
    spacing: probe.spacing,
    h: probe.h,
    get local() {
      return !!local
    },
    /** Neues Partikel. false, wenn das Budget voll ist. */
    emit(x, y, z, vx, vy, vz, r, g, b, life = 4) {
      if (local) return local.emit(x, y, z, vx, vy, vz, r, g, b, life)
      if (state.count + emits.length / REC >= max) return false
      emits.push(x, y, z, vx, vy, vz, r, g, b, life)
      return true
    },
    /** Einen Frame weiterrechnen. env: Flächen für surfaceHit (fluid.js). */
    update(dt, env) {
      if (local) {
        localHits.length = 0
        local.step(dt, (x, y, z, vx, vy, vz, size, color) => {
          const kind = surfaceHit(env, x, y, z, vz, size, hitInfo)
          if (kind) writeHit(localHits, kind, x, y, z, vx, vy, vz, size, color, hitInfo)
          return kind !== 0
        })
        deliver(localHits)
        return
      }
      pendingDt += dt
      if (busy) return
      const e = new Float32Array(emits)
      emits = []
      // Stoff-Partikel kopieren (der Stoff rechnet im Hauptthread weiter); Palmen/Büsche: Matrizen und Boxen
      const cloth = env.cloth ? { ...env.cloth, pos: env.cloth.pos.slice() } : null
      const props = env.props?.map((p) => ({ inv: p.inv.slice(), boxes: p.boxes, bound: p.bound }))
      worker.postMessage({ type: 'step', dt: Math.min(pendingDt, MAX_STEP), emits: e, env: { ...env, cloth, props } }, [e.buffer])
      pendingDt = 0
      busy = true
    },
    get count() {
      return local ? local.count : state.count
    },
    get x() {
      return local ? local.x : state.x
    },
    get v() {
      return local ? local.v : state.v
    },
    get color() {
      return local ? local.color : state.color
    },
    clear() {
      emits = []
      if (local) local.clear()
      else {
        worker.postMessage({ type: 'clear' })
        state = { ...state, count: 0 }
      }
    },
    dispose() {
      worker?.terminate()
      worker = null
    },
  }
}
