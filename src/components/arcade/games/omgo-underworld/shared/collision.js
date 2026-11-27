// Kollisionswelt: statische Rechtecke (Gebäude, Zäune, Autos) und Kreise (Masten, Bäume) in einem Raumraster.
//
// Kreise (Figuren, Fahrzeug-Stützkreise) werden aus allen Hindernissen herausgeschoben. Einzelne Einträge mit id
// (z. B. geparkte Autos) lassen sich entfernen, wenn das Objekt beweglich wird. Reine Logik – läuft in Node-Tests.
import { CITY } from './config.js'

export function createCollisionWorld(cellSize = 8) {
  const grid = new Map()
  const byId = new Map()
  let stamp = 0

  const keyOf = (gx, gz) => gx * 73856093 + gz * 19349663

  function cellsOf(c, fn) {
    const x0 = c.r ? c.x - c.r : c.x0
    const z0 = c.r ? c.z - c.r : c.z0
    const x1 = c.r ? c.x + c.r : c.x1
    const z1 = c.r ? c.z + c.r : c.z1
    for (let gx = Math.floor(x0 / cellSize); gx <= Math.floor(x1 / cellSize); gx++)
      for (let gz = Math.floor(z0 / cellSize); gz <= Math.floor(z1 / cellSize); gz++)
        fn(keyOf(gx, gz))
  }

  function add(c) {
    c._s = 0
    cellsOf(c, (k) => {
      let list = grid.get(k)
      if (!list) grid.set(k, (list = []))
      list.push(c)
    })
    if (c.id) byId.set(c.id, c)
    return c
  }

  function remove(id) {
    const c = byId.get(id)
    if (!c) return false
    cellsOf(c, (k) => {
      const list = grid.get(k)
      const n = list?.indexOf(c) ?? -1
      if (n >= 0) list.splice(n, 1)
    })
    byId.delete(id)
    return true
  }

  /** Alle Hindernisse, die das Rechteck berühren (jedes nur einmal) */
  function query(x0, z0, x1, z1, fn) {
    stamp++
    for (let gx = Math.floor(x0 / cellSize); gx <= Math.floor(x1 / cellSize); gx++)
      for (let gz = Math.floor(z0 / cellSize); gz <= Math.floor(z1 / cellSize); gz++) {
        const list = grid.get(keyOf(gx, gz))
        if (!list) continue
        for (const c of list) {
          if (c._s === stamp) continue
          c._s = stamp
          fn(c)
        }
      }
  }

  /**
   * Kreis aus allen Hindernissen schieben. out: { x, z, hit, nx, nz, depth } – Normale/Tiefe des stärksten Kontakts.
   * maxH: Hindernisse unterhalb dieser Höhe ignorieren (z. B. niedrige Hecken für Fahrzeuge nicht).
   */
  function resolveCircle(x, z, r, out = {}, skip = null) {
    out.hit = false
    out.depth = 0
    out.nx = 0
    out.nz = 0
    for (let pass = 0; pass < 3; pass++) {
      let moved = false
      query(x - r, z - r, x + r, z + r, (c) => {
        if (skip && skip(c)) return
        let px
        let pz
        let dist
        let nx
        let nz
        let depth
        if (c.r) {
          const dx = x - c.x
          const dz = z - c.z
          dist = Math.hypot(dx, dz)
          const rr = r + c.r
          if (dist >= rr) return
          nx = dist > 1e-6 ? dx / dist : 1
          nz = dist > 1e-6 ? dz / dist : 0
          depth = rr - dist
        } else {
          px = x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x
          pz = z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z
          const dx = x - px
          const dz = z - pz
          dist = Math.hypot(dx, dz)
          if (dist >= r) return
          if (dist > 1e-6) {
            nx = dx / dist
            nz = dz / dist
            depth = r - dist
          } else {
            // Mittelpunkt im Rechteck: zur nächsten Kante hinaus
            const l = x - c.x0
            const rt = c.x1 - x
            const t = z - c.z0
            const b = c.z1 - z
            const m = Math.min(l, rt, t, b)
            if (m === l) [nx, nz, depth] = [-1, 0, l + r]
            else if (m === rt) [nx, nz, depth] = [1, 0, rt + r]
            else if (m === t) [nx, nz, depth] = [0, -1, t + r]
            else [nx, nz, depth] = [0, 1, b + r]
          }
        }
        x += nx * depth
        z += nz * depth
        moved = true
        out.hit = true
        if (depth > out.depth) {
          out.depth = depth
          out.nx = nx
          out.nz = nz
          out.tag = c.tag
          out.id = c.id
        }
      })
      if (!moved) break
    }
    out.x = x
    out.z = z
    return out
  }

  /** Liegt ein Punkt in einem Hindernis (mit Rand)? */
  function blocked(x, z, r = 0.1) {
    let hit = false
    query(x - r, z - r, x + r, z + r, (c) => {
      if (hit) return
      if (c.r) hit = Math.hypot(x - c.x, z - c.z) < r + c.r
      else hit = x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r
    })
    return hit
  }

  /**
   * Strecke (x0, z0) → (x1, z1): Abstand bis zum ersten Hindernis (Infinity = frei). Niedrige Hindernisse
   * (Hecken, Bänke, h < minH) blockieren nicht. Für Sichtlinien und Schüsse.
   */
  function raycast(x0, z0, x1, z1, minH = 1.1, skip = null) {
    const dx = x1 - x0
    const dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 1e-6) return Infinity
    let best = Infinity
    query(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), (c) => {
      if (skip && skip(c)) return
      let t
      if (c.r) {
        // Strahl gegen Kreis
        const fx = x0 - c.x
        const fz = z0 - c.z
        const b = (fx * dx + fz * dz) / len
        const cc = fx * fx + fz * fz - c.r * c.r
        const disc = b * b - cc
        if (disc < 0) return
        t = -b - Math.sqrt(disc)
        if (t < 0) t = cc < 0 ? 0 : Infinity
      } else {
        if ((c.h ?? 10) < minH) return
        // Slab-Test gegen das Rechteck
        let t0 = 0
        let t1 = len
        for (const [o, d, lo, hi] of [
          [x0, dx / len, c.x0, c.x1],
          [z0, dz / len, c.z0, c.z1],
        ]) {
          if (Math.abs(d) < 1e-9) {
            if (o < lo || o > hi) return
          } else {
            let a = (lo - o) / d
            let b2 = (hi - o) / d
            if (a > b2) [a, b2] = [b2, a]
            t0 = Math.max(t0, a)
            t1 = Math.min(t1, b2)
            if (t0 > t1) return
          }
        }
        t = t0
      }
      if (t <= len && t < best) best = t
    })
    return best
  }

  return {
    add,
    remove,
    query,
    raycast,
    resolveCircle,
    blocked,
    has: (id) => byId.has(id),
    get size() {
      return byId.size
    },
  }
}

/** Kollisionswelt der ganzen Stadt (alle Zellen + Spielfeldrand) */
export function buildCollision(city) {
  const world = createCollisionWorld()
  for (const cell of city.cells.values()) for (const c of cell.colliders) world.add({ ...c })
  const { min, max } = CITY.bounds
  const T = 20
  for (const r of [
    { x0: min - T, z0: min - T, x1: max + T, z1: min },
    { x0: min - T, z0: max, x1: max + T, z1: max + T },
    { x0: min - T, z0: min, x1: min, z1: max },
    { x0: max, z0: min, x1: max + T, z1: max },
  ])
    world.add({ ...r, h: 50, tag: 'bounds' })
  return world
}
