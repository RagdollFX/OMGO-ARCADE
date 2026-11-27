// OMGO SLICE: Saftspritzer (Position Based Fluids, fluid.js) im Web Worker.
//
// Nachrichten vom Spiel:
//   { type: 'init', options }                   Simulation anlegen
//   { type: 'step', dt, emits, env }            neue Partikel (je 10 Werte: x y z vx vy vz r g b life),
//                                               einen Frame rechnen, Flächen aus env (surfaceHit)
//   { type: 'clear' }                           alle Partikel entfernen
// Antwort auf 'step': { count, x, v, color, hits } – hits je HIT_REC Werte (siehe writeHit in fluid.js)
import { createFluid, surfaceHit, createHitInfo, writeHit } from './fluid.js'

let fluid = null
const hits = []
const info = createHitInfo()

self.onmessage = (event) => {
  const m = event.data
  if (m.type === 'init') {
    fluid = createFluid(m.options)
    return
  }
  if (!fluid) return
  if (m.type === 'clear') {
    fluid.clear()
    return
  }
  if (m.type !== 'step') return
  const e = m.emits
  for (let i = 0; i + 9 < e.length; i += 10) fluid.emit(e[i], e[i + 1], e[i + 2], e[i + 3], e[i + 4], e[i + 5], e[i + 6], e[i + 7], e[i + 8], e[i + 9])
  hits.length = 0
  fluid.step(m.dt, (x, y, z, vx, vy, vz, size, color) => {
    const kind = surfaceHit(m.env, x, y, z, vz, size, info)
    if (kind) writeHit(hits, kind, x, y, z, vx, vy, vz, size, color, info)
    return kind !== 0
  })
  const n = fluid.count * 3
  const x = fluid.x.slice(0, n)
  const v = fluid.v.slice(0, n)
  const color = fluid.color.slice(0, n)
  const h = new Float32Array(hits)
  self.postMessage({ count: fluid.count, x, v, color, hits: h }, [x.buffer, v.buffer, color.buffer, h.buffer])
}
