// OMGO CRAWLER: Blut als Flüssigkeit (Position Based Fluids aus OMGO SLICE) abseits des Haupt-Threads.
// Nachrichten: { type: 'level', grid, w, h, tile, wallH } | { type: 'emit', data: Float32Array [x y z vx vy vz]* }
//              | { type: 'step', dt } | { type: 'clear' }
// Antwort auf step: { pos: Float32Array (count*3), hits: Float32Array [x y z nx ny nz speed]* }
import { createFluid } from '../omgo-slice/fluid.js'

const fluid = createFluid({ max: 2600, h: 0.06, gravity: 9.81, substeps: 2, iterations: 2, viscosity: 0.18, cohesion: 0.35, maxNeighbors: 32, floorY: -1 })
let level = null
let hits = []

function wall(x, z) {
  const tx = Math.floor(x / level.tile)
  const tz = Math.floor(z / level.tile)
  return tx < 0 || tz < 0 || tx >= level.w || tz >= level.h || level.grid[tz * level.w + tx] === 0
}

// true = Tropfen trifft eine Fläche und wird zum Fleck
function collide(x, y, z, vx, vy, vz) {
  if (y <= 0.004) {
    hits.push(x, 0, z, 0, 1, 0, Math.hypot(vx, vy, vz))
    return true
  }
  if (!level) return false
  if (y >= level.wallH) {
    hits.push(x, level.wallH, z, 0, -1, 0, Math.hypot(vx, vy, vz))
    return true
  }
  if (wall(x, z)) {
    // Wandseite aus der Bewegungsrichtung
    const px = x - vx * 0.02
    const pz = z - vz * 0.02
    const T = level.tile
    if (Math.floor(px / T) !== Math.floor(x / T)) {
      const nx = vx > 0 ? -1 : 1
      const wx = (vx > 0 ? Math.floor(x / T) : Math.floor(x / T) + 1) * T
      hits.push(wx, y, z, nx, 0, 0, Math.hypot(vx, vy, vz))
    } else {
      const nz = vz > 0 ? -1 : 1
      const wz = (vz > 0 ? Math.floor(z / T) : Math.floor(z / T) + 1) * T
      hits.push(x, y, wz, 0, 0, nz, Math.hypot(vx, vy, vz))
    }
    return true
  }
  return false
}

self.onmessage = (e) => {
  const msg = e.data
  if (msg.type === 'level') {
    level = msg
    fluid.clear()
  } else if (msg.type === 'clear') {
    fluid.clear()
  } else if (msg.type === 'emit') {
    const d = msg.data
    for (let i = 0; i < d.length; i += 6) {
      const k = Math.random()
      fluid.emit(d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], 0.35 + k * 0.2, 0.01, 0.02, 6)
    }
  } else if (msg.type === 'step') {
    hits = []
    fluid.step(Math.min(0.033, msg.dt), collide)
    const pos = fluid.x.slice(0, fluid.count * 3)
    const h = new Float32Array(hits)
    self.postMessage({ pos, hits: h }, [pos.buffer, h.buffer])
  }
}
