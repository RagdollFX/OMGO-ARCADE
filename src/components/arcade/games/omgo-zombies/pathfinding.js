// OMGO ZOMBIES: Wegfindung als Flussfeld. Vom Spieler aus wird für jede Zelle die Entfernung
// berechnet (Dijkstra), Gegner laufen immer zur Nachbarzelle mit der kleinsten Entfernung.
// Barrikaden und Fässer des Spielers sind passierbar, kosten aber viel: Gibt es einen Umweg,
// nehmen die Zombies ihn, sonst laufen sie dagegen und schlagen sich durch.
import { COLS, ROWS, cellIndex } from './arena'

const BLOCKED_COST = 14
const DIAGONAL = Math.SQRT2
const NEIGHBORS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, DIAGONAL],
  [1, -1, DIAGONAL],
  [-1, 1, DIAGONAL],
  [-1, -1, DIAGONAL],
]

export function createFlowField(solid) {
  const size = COLS * ROWS
  const dist = new Float32Array(size)
  // Binärer Heap über Zellindizes, sortiert nach dist
  const heap = new Int32Array(size * 8)
  const heapKey = new Float32Array(size * 8)
  let heapSize = 0

  function push(index, key) {
    let i = heapSize++
    heap[i] = index
    heapKey[i] = key
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heapKey[parent] <= heapKey[i]) break
      ;[heap[i], heap[parent]] = [heap[parent], heap[i]]
      ;[heapKey[i], heapKey[parent]] = [heapKey[parent], heapKey[i]]
      i = parent
    }
  }

  function pop() {
    const top = heap[0]
    const key = heapKey[0]
    heapSize--
    heap[0] = heap[heapSize]
    heapKey[0] = heapKey[heapSize]
    let i = 0
    for (;;) {
      const l = i * 2 + 1
      const r = l + 1
      let smallest = i
      if (l < heapSize && heapKey[l] < heapKey[smallest]) smallest = l
      if (r < heapSize && heapKey[r] < heapKey[smallest]) smallest = r
      if (smallest === i) break
      ;[heap[i], heap[smallest]] = [heap[smallest], heap[i]]
      ;[heapKey[i], heapKey[smallest]] = [heapKey[smallest], heapKey[i]]
      i = smallest
    }
    return [top, key]
  }

  const passable = (ix, iz) => ix >= 0 && iz >= 0 && ix < COLS && iz < ROWS && !solid[cellIndex(ix, iz)]

  // blocked: Zellen mit Barrikaden/Fässern (Uint8Array, 1 = belegt)
  function compute(targetX, targetZ, blocked) {
    dist.fill(Infinity)
    heapSize = 0
    const start = cellIndex(targetX, targetZ)
    dist[start] = 0
    push(start, 0)
    while (heapSize > 0) {
      const [index, d] = pop()
      if (d > dist[index]) continue
      const ix = index % COLS
      const iz = (index - ix) / COLS
      for (const [dx, dz, cost] of NEIGHBORS) {
        const nx = ix + dx
        const nz = iz + dz
        if (!passable(nx, nz)) continue
        // Diagonal nur, wenn keine Ecke im Weg ist
        if (dx && dz && (!passable(ix + dx, iz) || !passable(ix, iz + dz))) continue
        const n = cellIndex(nx, nz)
        const nd = d + cost + (blocked[n] ? BLOCKED_COST : 0)
        if (nd < dist[n]) {
          dist[n] = nd
          push(n, nd)
        }
      }
    }
  }

  // Nächste Zelle auf dem Weg zum Spieler, oder null
  function next(ix, iz) {
    let best = null
    let bestDist = dist[cellIndex(ix, iz)] ?? Infinity
    for (const [dx, dz] of NEIGHBORS) {
      const nx = ix + dx
      const nz = iz + dz
      if (!passable(nx, nz)) continue
      if (dx && dz && (!passable(ix + dx, iz) || !passable(ix, iz + dz))) continue
      const d = dist[cellIndex(nx, nz)]
      if (d < bestDist) {
        bestDist = d
        best = [nx, nz]
      }
    }
    return best
  }

  return { compute, next, dist }
}
