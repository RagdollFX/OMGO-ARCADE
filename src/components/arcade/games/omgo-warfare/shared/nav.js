// Navigation für Bots: ein Wegpunkt-Graph, der automatisch aus der Voxelwelt erzeugt wird.
//
// - Knoten: begehbare Flächen auf einem 1-m-Raster, mehrere Ebenen übereinander möglich.
// - Kanten: gehen (Höhenunterschied ≤ Stufenhöhe), springen (bis 1,1 m hoch) oder fallen (bis 5 m tief).
// - Deckungspunkte: Knoten mit hohen Wänden direkt daneben.
// Neue Maps brauchen deshalb keine handgesetzten Wegpunkte.
import { MOVEMENT as M } from './config.js'

const CELL = 1
const JUMP_UP = 1.1
const DROP_MAX = 5
const R = M.radius

export function buildNav(world) {
  const cols = Math.floor(world.width / CELL)
  const rows = Math.floor(world.depth / CELL)
  const nodes = []
  const buckets = new Array(cols * rows)

  const clear = (x, y, z, h = M.standHeight) => !world.boxBlocked(x - R, y + 0.02, z - R, x + R, y + h, z + R)

  // ---------- Knoten ----------
  for (let cz = 0; cz < rows; cz++) {
    for (let cx = 0; cx < cols; cx++) {
      const x = (cx + 0.5) * CELL
      const z = (cz + 0.5) * CELL
      const list = []
      let maxY = world.height
      for (let guard = 0; guard < 64; guard++) {
        if (maxY < 0) break
        const f = world.floorHeight(x - R, z - R, x + R, z + R, maxY, -1)
        if (f.y === -Infinity) {
          // maxY liegt in einem massiven Block (z. B. unter einer Brücke): tiefer weitersuchen
          maxY -= 0.5
          continue
        }
        if (f.y < 0) break
        if (clear(x, f.y, z)) {
          const node = { id: nodes.length, x, y: f.y, z, cx, cz, edges: [], cover: false }
          nodes.push(node)
          list.push(node)
        }
        maxY = f.y - 0.6
      }
      buckets[cz * cols + cx] = list
    }
  }

  // ---------- Kanten ----------
  const samples = [0.25, 0.5, 0.75]
  function walkable(a, b) {
    const lo = Math.min(a.y, b.y)
    const hi = Math.max(a.y, b.y)
    for (const t of samples) {
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      const f = world.floorHeight(x - R, z - R, x + R, z + R, hi + M.stepHeight, lo - 1)
      if (f.y < lo - 0.6) return false // Loch
      if (!clear(x, Math.max(f.y, lo), z)) return false
    }
    return true
  }

  function droppable(a, b) {
    // Über der Kante muss Platz sein, um auf b hinunterzufallen
    for (const t of samples) {
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      if (!clear(x, a.y, z)) return false
    }
    return !world.boxBlocked(b.x - R, b.y + 0.02, b.z - R, b.x + R, a.y + M.standHeight, b.z + R)
  }

  function jumpable(a, b) {
    if (!clear(a.x, a.y, a.z, JUMP_UP + M.standHeight)) return false
    for (const t of samples) {
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      if (!clear(x, b.y, z)) return false
    }
    return true
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  for (const a of nodes) {
    for (const [dx, dz] of dirs) {
      const nx = a.cx + dx
      const nz = a.cz + dz
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue
      if (dx && dz) {
        // Diagonal nur, wenn beide Nachbarn in gerader Richtung auf ähnlicher Höhe begehbar sind
        const ok = (cx, cz) => buckets[cz * cols + cx].some((n) => Math.abs(n.y - a.y) <= M.stepHeight)
        if (!ok(a.cx + dx, a.cz) || !ok(a.cx, a.cz + dz)) continue
      }
      const dist = Math.hypot(dx, dz) * CELL
      for (const b of buckets[nz * cols + nx]) {
        const dy = b.y - a.y
        if (dy <= M.stepHeight && dy >= -M.stepHeight) {
          if (walkable(a, b)) a.edges.push({ to: b.id, cost: dist, type: 0 })
        } else if (dy > M.stepHeight && dy <= JUMP_UP) {
          if (!dz || !dx) if (jumpable(a, b)) a.edges.push({ to: b.id, cost: dist + 1.5, type: 1 })
        } else if (dy < -M.stepHeight && dy >= -DROP_MAX) {
          if (droppable(a, b)) a.edges.push({ to: b.id, cost: dist + 0.5, type: 2 })
        }
      }
    }
  }

  // ---------- Deckung ----------
  for (const n of nodes) {
    let walls = 0
    for (const [dx, dz] of dirs.slice(0, 4)) {
      const x = n.x + dx * 0.9
      const z = n.z + dz * 0.9
      if (world.boxBlocked(x - 0.2, n.y + 0.7, z - 0.2, x + 0.2, n.y + 1.5, z + 0.2)) walls++
    }
    n.cover = walls >= 1
  }

  // ---------- Abfragen ----------
  function nearest(x, y, z) {
    const cx = Math.min(cols - 1, Math.max(0, Math.floor(x / CELL)))
    const cz = Math.min(rows - 1, Math.max(0, Math.floor(z / CELL)))
    let best = null
    let bestD = Infinity
    for (let r = 0; r <= 2 && !best; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const bx = cx + dx
          const bz = cz + dz
          if (bx < 0 || bz < 0 || bx >= cols || bz >= rows) continue
          for (const n of buckets[bz * cols + bx]) {
            // Knoten über den Füßen sind schlechter erreichbar als solche darunter
            const dy = n.y - y
            const d = Math.hypot(n.x - x, n.z - z) + (dy > 0.6 ? dy * 4 : Math.abs(dy) * 1.5)
            if (d < bestD) {
              bestD = d
              best = n
            }
          }
        }
      }
    }
    return best
  }

  // A* mit binärem Heap
  const gScore = new Float64Array(nodes.length)
  const came = new Int32Array(nodes.length)
  const closed = new Uint32Array(nodes.length)
  let searchId = 0

  function findPath(from, to, maxIter = 6000) {
    if (!from || !to) return null
    if (from === to) return [to]
    searchId++
    const open = [] // [f, id]
    const push = (f, id) => {
      open.push([f, id])
      let i = open.length - 1
      while (i > 0) {
        const p = (i - 1) >> 1
        if (open[p][0] <= open[i][0]) break
        ;[open[p], open[i]] = [open[i], open[p]]
        i = p
      }
    }
    const pop = () => {
      const top = open[0]
      const last = open.pop()
      if (open.length) {
        open[0] = last
        let i = 0
        for (;;) {
          const l = i * 2 + 1
          const r = l + 1
          let m = i
          if (l < open.length && open[l][0] < open[m][0]) m = l
          if (r < open.length && open[r][0] < open[m][0]) m = r
          if (m === i) break
          ;[open[m], open[i]] = [open[i], open[m]]
          i = m
        }
      }
      return top
    }
    const h = (n) => Math.hypot(n.x - to.x, (n.y - to.y) * 0.5, n.z - to.z)
    const seen = new Map()
    seen.set(from.id, 0)
    came[from.id] = -1
    push(h(from), from.id)
    let iter = 0
    while (open.length && iter++ < maxIter) {
      const [, id] = pop()
      if (closed[id] === searchId) continue
      closed[id] = searchId
      if (id === to.id) {
        const path = []
        for (let c = id; c !== -1; c = came[c]) path.push(nodes[c])
        return path.reverse()
      }
      const g = seen.get(id)
      for (const e of nodes[id].edges) {
        if (closed[e.to] === searchId) continue
        const ng = g + e.cost
        const old = seen.get(e.to)
        if (old === undefined || ng < old) {
          seen.set(e.to, ng)
          gScore[e.to] = ng
          came[e.to] = id
          push(ng + h(nodes[e.to]), e.to)
        }
      }
    }
    return null
  }

  /** Kante zwischen zwei Knoten (für Sprung-Erkennung beim Folgen eines Pfads). */
  function edgeType(a, b) {
    const e = a.edges.find((x) => x.to === b.id)
    return e ? e.type : -1
  }

  // Größte zusammenhängende Komponente: dort liegen alle sinnvollen Ziele
  const comp = new Int32Array(nodes.length).fill(-1)
  let bestComp = 0
  let bestSize = 0
  {
    // Rückwärtskanten für Erreichbarkeit in beide Richtungen
    const back = nodes.map(() => [])
    for (const n of nodes) for (const e of n.edges) back[e.to].push(n.id)
    let c = 0
    for (const start of nodes) {
      if (comp[start.id] !== -1) continue
      const stack = [start.id]
      comp[start.id] = c
      let size = 0
      while (stack.length) {
        const id = stack.pop()
        size++
        for (const e of nodes[id].edges) if (comp[e.to] === -1) (comp[e.to] = c), stack.push(e.to)
        for (const b of back[id]) if (comp[b] === -1) (comp[b] = c), stack.push(b)
      }
      if (size > bestSize) {
        bestSize = size
        bestComp = c
      }
      c++
    }
  }
  const mainNodes = nodes.filter((n) => comp[n.id] === bestComp)
  const coverNodes = mainNodes.filter((n) => n.cover)

  return { nodes, mainNodes, coverNodes, nearest, findPath, edgeType, cell: CELL }
}

const navCache = new WeakMap()

/** Navigationsgraph einer Map (einmal pro Map erzeugt). */
export function getNav(map) {
  if (!navCache.has(map)) navCache.set(map, buildNav(map.world))
  return navCache.get(map)
}
