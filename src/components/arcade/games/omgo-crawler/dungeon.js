// OMGO CRAWLER: Dungeon-Generator, Raster-Kollision, Sichtlinien und Wegfindung (ohne three.js, in Node testbar).
// Raster: 0 = Wand, 1 = Boden. Zelle (x, y) liegt in der Welt bei x..x+1 und z..z+1 (mal TILE).
import { TILE, NAILGUN_FLOOR, AMMO_ROOM_CHANCE } from './config.js'

export const WALL = 0
export const FLOOR = 1

export function createRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h

export function generateDungeon(seed, floor = 1) {
  const rng = createRng((seed * 7919 + floor * 104729) >>> 0)
  const int = (a, b) => a + Math.floor(rng() * (b - a + 1))
  const size = Math.min(64, 34 + floor * 3)
  const w = size
  const h = size
  const grid = new Uint8Array(w * h)
  const set = (x, y) => {
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1) grid[y * w + x] = FLOOR
  }

  // Räume ohne Überlappung (mit Abstand)
  const rooms = []
  const target = Math.min(14, 6 + floor)
  for (let tries = 0; rooms.length < target && tries < 600; tries++) {
    const rw = int(4, 9)
    const rh = int(4, 9)
    const x = int(1, w - rw - 2)
    const y = int(1, h - rh - 2)
    if (rooms.some((r) => x < r.x + r.w + 2 && x + rw + 2 > r.x && y < r.y + r.h + 2 && y + rh + 2 > r.y)) continue
    rooms.push({ x, y, w: rw, h: rh, cx: x + (rw >> 1), cy: y + (rh >> 1) })
  }
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) set(x, y)

  // Gänge: jeder Raum an den nächsten bereits verbundenen, dazu ein paar Schleifen
  const corridor = (a, b) => {
    const wide = rng() < 0.4
    const horizontalFirst = rng() < 0.5
    const line = (x0, y0, x1, y1) => {
      const dx = Math.sign(x1 - x0)
      const dy = Math.sign(y1 - y0)
      let x = x0
      let y = y0
      for (;;) {
        set(x, y)
        if (wide) set(x + (dy ? 1 : 0), y + (dx ? 1 : 0))
        if (x === x1 && y === y1) break
        x += dx
        y += dy
      }
    }
    if (horizontalFirst) {
      line(a.cx, a.cy, b.cx, a.cy)
      line(b.cx, a.cy, b.cx, b.cy)
    } else {
      line(a.cx, a.cy, a.cx, b.cy)
      line(a.cx, b.cy, b.cx, b.cy)
    }
  }
  const dist2 = (a, b) => (a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2
  for (let i = 1; i < rooms.length; i++) {
    let best = 0
    for (let j = 1; j < i; j++) if (dist2(rooms[i], rooms[j]) < dist2(rooms[i], rooms[best])) best = j
    corridor(rooms[i], rooms[best])
  }
  for (let k = 0; k < 2 && rooms.length > 3; k++) corridor(rooms[int(0, rooms.length - 1)], rooms[int(0, rooms.length - 1)])

  const start = rooms[0]
  const startDist = bfs({ grid, w, h }, start.cx, start.cy)
  let exitRoom = rooms[rooms.length - 1]
  for (const r of rooms) if (startDist[r.cy * w + r.cx] > startDist[exitRoom.cy * w + exitRoom.cx]) exitRoom = r
  const exit = { x: exitRoom.cx, y: exitRoom.cy }

  // Säulen in großen Räumen (einzeln stehend, blockieren nie den Durchgang)
  const pillars = []
  for (const r of rooms) {
    if (r === start || r.w < 7 || r.h < 7) continue
    for (const [px, py] of [
      [r.x + 2, r.y + 2],
      [r.x + r.w - 3, r.y + 2],
      [r.x + 2, r.y + r.h - 3],
      [r.x + r.w - 3, r.y + r.h - 3],
    ]) {
      if ((px === exit.x && py === exit.y) || (px === r.cx && py === r.cy)) continue
      grid[py * w + px] = WALL
      pillars.push({ x: px, y: py })
    }
  }

  const taken = new Set([`${exit.x},${exit.y}`, `${start.cx},${start.cy}`])
  const freeTile = (r) => {
    for (let n = 0; n < 40; n++) {
      const x = int(r.x, r.x + r.w - 1)
      const y = int(r.y, r.y + r.h - 1)
      const key = `${x},${y}`
      if (grid[y * w + x] === FLOOR && !taken.has(key)) {
        taken.add(key)
        return { x, y }
      }
    }
    return null
  }

  // Gegner: mehr und härtere je Ebene
  const enemies = []
  const pickType = () => {
    const r = rng()
    if (floor >= 3 && r < Math.min(0.25, 0.06 + floor * 0.025)) return 'brute'
    if (floor >= 2 && r < 0.42) return 'spitter'
    return 'ghoul'
  }
  for (const r of rooms) {
    if (r === start) continue
    const count = Math.max(1, Math.round(((r.w * r.h) / 13) * (0.8 + floor * 0.14) * (0.75 + rng() * 0.5)))
    for (let i = 0; i < count; i++) {
      const t = freeTile(r)
      if (t) enemies.push({ type: pickType(), ...t })
    }
  }
  if (floor % 5 === 0) {
    const t = freeTile(exitRoom)
    if (t) enemies.push({ type: 'butcher', ...t })
  }

  // Gegenstände
  const pickups = []
  for (const r of rooms) {
    if (rng() < 0.45) {
      const t = freeTile(r)
      if (t) pickups.push({ type: 'health', ...t })
    }
    // Munition ist selten – das Spiel lebt vom Nahkampf
    if (rng() < AMMO_ROOM_CHANCE) {
      const t = freeTile(r)
      if (t) pickups.push({ type: floor >= NAILGUN_FLOOR && rng() < 0.4 ? 'nails' : 'shells', ...t })
    }
  }

  // Fackeln an Raumwänden: Bodenzelle am Rand, dahinter Wand
  const torches = []
  for (const r of rooms) {
    const candidates = []
    for (let x = r.x; x < r.x + r.w; x++) {
      candidates.push({ x, y: r.y, dx: 0, dy: -1 }, { x, y: r.y + r.h - 1, dx: 0, dy: 1 })
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      candidates.push({ x: r.x, y, dx: -1, dy: 0 }, { x: r.x + r.w - 1, y, dx: 1, dy: 0 })
    }
    const wanted = 1 + Math.floor((r.w + r.h) / 8)
    for (let n = 0, placed = 0; n < 30 && placed < wanted; n++) {
      const c = candidates[int(0, candidates.length - 1)]
      if (grid[c.y * w + c.x] !== FLOOR || grid[(c.y + c.dy) * w + c.x + c.dx] !== WALL) continue
      if (torches.some((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y) < 3)) continue
      torches.push(c)
      placed++
    }
  }

  // Ab NAILGUN_FLOOR liegt manchmal ein Nagler in einem Raum
  if (floor >= NAILGUN_FLOOR && rng() < 0.35 && rooms.length > 2) {
    const t = freeTile(rooms[1 + Math.floor(rng() * (rooms.length - 1))])
    if (t) pickups.push({ type: 'nailgun', ...t })
  }

  return { seed, floor, w, h, grid, rooms, start: { x: start.cx, y: start.cy }, exit, enemies, pickups, torches, pillars }
}

export function isWall(d, x, y) {
  return x < 0 || y < 0 || x >= d.w || y >= d.h || d.grid[y * d.w + x] === WALL
}

// Breitensuche (4er-Nachbarschaft) von einer Zelle: Schritte bis jede Zelle, -1 = unerreichbar
export function bfs(d, sx, sy, out) {
  const { w, h, grid } = d
  const dist = out ?? new Int16Array(w * h)
  dist.fill(-1)
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || grid[sy * w + sx] === WALL) return dist
  const queue = new Int32Array(w * h)
  let head = 0
  let tail = 0
  dist[sy * w + sx] = 0
  queue[tail++] = sy * w + sx
  while (head < tail) {
    const i = queue[head++]
    const x = i % w
    const y = (i - x) / w
    const next = dist[i] + 1
    if (x > 0 && grid[i - 1] && dist[i - 1] < 0) (dist[i - 1] = next), (queue[tail++] = i - 1)
    if (x < w - 1 && grid[i + 1] && dist[i + 1] < 0) (dist[i + 1] = next), (queue[tail++] = i + 1)
    if (y > 0 && grid[i - w] && dist[i - w] < 0) (dist[i - w] = next), (queue[tail++] = i - w)
    if (y < h - 1 && grid[i + w] && dist[i + w] < 0) (dist[i + w] = next), (queue[tail++] = i + w)
  }
  return dist
}

// Abstand (Welt-m) entlang einer waagrechten Richtung (dx, dz normiert) bis zur ersten Wand, höchstens max
export function castRay(d, ox, oz, dx, dz, max) {
  let x = Math.floor(ox / TILE)
  let z = Math.floor(oz / TILE)
  if (isWall(d, x, z)) return 0
  const stepX = dx > 0 ? 1 : -1
  const stepZ = dz > 0 ? 1 : -1
  const tDeltaX = dx !== 0 ? Math.abs(TILE / dx) : Infinity
  const tDeltaZ = dz !== 0 ? Math.abs(TILE / dz) : Infinity
  let tMaxX = dx > 0 ? ((x + 1) * TILE - ox) / dx : dx < 0 ? (x * TILE - ox) / dx : Infinity
  let tMaxZ = dz > 0 ? ((z + 1) * TILE - oz) / dz : dz < 0 ? (z * TILE - oz) / dz : Infinity
  for (let guard = 0; guard < 512; guard++) {
    let t
    if (tMaxX < tMaxZ) {
      t = tMaxX
      tMaxX += tDeltaX
      x += stepX
    } else {
      t = tMaxZ
      tMaxZ += tDeltaZ
      z += stepZ
    }
    if (t >= max) return max
    if (isWall(d, x, z)) return t
  }
  return max
}

export function lineOfSight(d, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const len = Math.hypot(dx, dz)
  if (len < 1e-4) return true
  return castRay(d, ax, az, dx / len, dz / len, len) >= len - 1e-3
}

// Überlappt ein Kreis (Welt-Koordinaten) eine Wandzelle?
export function circleBlocked(d, x, z, r) {
  const x0 = Math.floor((x - r) / TILE)
  const x1 = Math.floor((x + r) / TILE)
  const z0 = Math.floor((z - r) / TILE)
  const z1 = Math.floor((z + r) / TILE)
  for (let ty = z0; ty <= z1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!isWall(d, tx, ty)) continue
      // nächster Punkt der Zelle zum Kreismittelpunkt
      const cx = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE))
      const cz = Math.max(ty * TILE, Math.min(z, (ty + 1) * TILE))
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true
    }
  }
  return false
}

// Bewegung mit Gleiten an Wänden (Achsen getrennt); liefert die neue Position
export function moveCircle(d, x, z, nx, nz, r) {
  // blockierte Achse: per Bisektion so nah wie möglich an die Wand heran
  const approach = (from, to, blocked) => {
    if (!blocked(to)) return to
    let lo = 0
    let hi = 1
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) / 2
      if (blocked(from + (to - from) * mid)) hi = mid
      else lo = mid
    }
    return from + (to - from) * lo
  }
  if (nx !== x) x = approach(x, nx, (v) => circleBlocked(d, v, z, r))
  if (nz !== z) z = approach(z, nz, (v) => circleBlocked(d, x, v, r))
  return [x, z]
}

export const tileCenter = (t) => (t + 0.5) * TILE
export const toTile = (v) => Math.floor(v / TILE)
