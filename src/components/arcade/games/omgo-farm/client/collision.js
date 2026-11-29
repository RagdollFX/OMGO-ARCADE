// Kollisionen in der Ebene: Kreise (Bäume, Steine, Laternen), Rechtecke (Gebäude, Zäune, Bänke),
// gesperrte Grundstücke, Inselrand und Teich. Bewegungen werden achsweise aufgelöst, damit man an
// Hindernissen entlanggleitet statt hängen zu bleiben.
import { OBJECTS, treeRadius } from '../shared/objects.js'
import { isUnlocked, isWaterAt, tileIndex, W, H } from '../shared/world.js'

export function createCollision(getState, rt) {
  let circles = []
  let boxes = []
  // grobes Raster für schnelle Abfragen: Feld → Hindernis-Indizes
  let grid = new Map()

  function rebuild() {
    const state = getState()
    circles = []
    boxes = []
    grid = new Map()
    const fences = new Set(
      state.objects.filter((o) => o.type === 'fence').map((o) => tileIndex(o.i, o.j)),
    )
    const put = (i, j, ref) => {
      const k = tileIndex(i, j)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(ref)
    }
    for (const o of state.objects) {
      const def = OBJECTS[o.type]
      if (!def.block || (def.kind === 'tree' && o.g === 0)) continue // Setzlinge sind begehbar
      const [w, d] = def.size
      if (def.block === 'circle') {
        const c = {
          x: o.i + 0.5,
          z: o.j + 0.5,
          r: def.r * (def.kind === 'tree' ? treeRadius(o.g) : 1),
        }
        circles.push(c)
        put(o.i, o.j, c)
      } else if (def.block === 'box') {
        const b = {
          x0: o.i + def.inset,
          z0: o.j + def.inset,
          x1: o.i + w - def.inset,
          z1: o.j + d - def.inset,
        }
        boxes.push(b)
        for (let i = o.i; i < o.i + w; i++) for (let j = o.j; j < o.j + d; j++) put(i, j, b)
      } else if (def.block === 'fence') {
        const cx = o.i + 0.5
        const cz = o.j + 0.5
        const list = [{ x0: cx - 0.08, z0: cz - 0.08, x1: cx + 0.08, z1: cz + 0.08 }]
        if (fences.has(tileIndex(o.i + 1, o.j)))
          list.push({ x0: cx, z0: cz - 0.06, x1: cx + 1, z1: cz + 0.06 })
        if (fences.has(tileIndex(o.i, o.j + 1)))
          list.push({ x0: cx - 0.06, z0: cz, x1: cx + 0.06, z1: cz + 1 })
        for (const b of list) {
          boxes.push(b)
          put(o.i, o.j, b)
          if (b.x1 > o.i + 1) put(o.i + 1, o.j, b)
          if (b.z1 > o.j + 1) put(o.i, o.j + 1, b)
        }
      }
    }
  }

  /** Begehbar? (Grundstück frei, kein Wasser) – Kreisrand des Spielers mitgeprüft */
  function walkable(x, z, r) {
    const state = getState()
    for (const [dx, dz] of [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ]) {
      const px = x + dx
      const pz = z + dz
      const i = Math.floor(px)
      const j = Math.floor(pz)
      if (i < 0 || j < 0 || i >= W || j >= H || !isUnlocked(state, i, j)) return false
      if (isWaterAt(px, pz)) return false
    }
    return true
  }

  function overlaps(x, z, r) {
    const i0 = Math.floor(x - r - 0.5)
    const j0 = Math.floor(z - r - 0.5)
    for (let i = i0; i <= i0 + 2; i++)
      for (let j = j0; j <= j0 + 2; j++) {
        const list = grid.get(tileIndex(i, j))
        if (!list) continue
        for (const c of list) {
          if (c.r !== undefined) {
            if (Math.hypot(x - c.x, z - c.z) < r + c.r) return true
          } else {
            const nx = Math.max(c.x0, Math.min(x, c.x1))
            const nz = Math.max(c.z0, Math.min(z, c.z1))
            if (Math.hypot(x - nx, z - nz) < r) return true
          }
        }
      }
    return false
  }

  const free = (x, z, r) => walkable(x, z, r) && !overlaps(x, z, r)

  /** Bewegung von (x, z) um (dx, dz) mit Gleiten. Gibt die neue Position zurück. */
  function move(x, z, dx, dz, r) {
    if (free(x + dx, z + dz, r)) return { x: x + dx, z: z + dz, blocked: false }
    let nx = x
    let nz = z
    let moved = false
    if (dx && free(x + dx, z, r)) {
      nx = x + dx
      moved = true
    }
    if (dz && free(nx, z + dz, r)) {
      nz = z + dz
      moved = true
    }
    return { x: nx, z: nz, blocked: !moved }
  }

  /** Falls man (z. B. nach dem Bauen) in einem Hindernis steht: zum nächsten freien Punkt schieben */
  function unstuck(x, z, r) {
    if (free(x, z, r)) return { x, z }
    for (let rad = 0.2; rad < 4; rad += 0.2)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const px = x + Math.cos(a) * rad
        const pz = z + Math.sin(a) * rad
        if (free(px, pz, r)) return { x: px, z: pz }
      }
    return { x, z }
  }

  rebuild()
  return { rebuild, move, free, walkable, unstuck }
}
