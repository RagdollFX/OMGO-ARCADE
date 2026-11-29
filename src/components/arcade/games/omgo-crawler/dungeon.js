// OMGO CRAWLER: Dungeon-Generator, Raster-Kollision, Sichtlinien und Wegfindung (ohne three.js, in Node testbar).
// Raster: 0 = Wand, 1 = Boden. Zelle (x, y) liegt in der Welt bei x..x+1 und z..z+1 (mal TILE).
import { TILE, NAILGUN_FLOOR, AMMO_ROOM_CHANCE } from './config.js'
import { ROOMS } from './items.js'
import { COMBAT } from './combat.js'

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

  // ---------- Sonderräume (Itemsystem) ----------
  // Kleine Sackgassen-Räume, über genau einen 1 Zelle breiten Gang ans Verlies angebunden. door = die Gangzelle am
  // Verlies: dort sitzt das Gitter (Schatzkammer), die brüchige Wand (Geheimkammer) oder die Dornenpforte.
  const special = []
  const specialCells = new Set()
  const sides = () => {
    const s = [[0, -1], [0, 1], [-1, 0], [1, 0]]
    for (let i = s.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[s[i], s[j]] = [s[j], s[i]]
    }
    return s
  }
  function carveSpecial(role, s) {
    for (let tries = 0; tries < 400; tries++) {
      const x = int(2, w - s - 3)
      const y = int(2, h - s - 3)
      let ok = true
      for (let yy = y - 1; yy <= y + s && ok; yy++) for (let xx = x - 1; xx <= x + s; xx++) if (grid[yy * w + xx] !== WALL) (ok = false)
      if (!ok) continue
      for (const [dx, dy] of sides()) {
        let cx = dx > 0 ? x + s : dx < 0 ? x - 1 : x + (s >> 1)
        let cy = dy > 0 ? y + s : dy < 0 ? y - 1 : y + (s >> 1)
        const path = []
        let found = false
        for (let k = 0; k < 9; k++) {
          if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1) break
          const i = cy * w + cx
          if (grid[i] === FLOOR) {
            found = k > 0 && !specialCells.has(i)
            break
          }
          const px = dy ? 1 : 0
          const py = dx ? 1 : 0
          if (grid[(cy + py) * w + cx + px] !== WALL || grid[(cy - py) * w + cx - px] !== WALL) break
          path.push([cx, cy])
          cx += dx
          cy += dy
        }
        if (!found) continue
        for (let yy = y; yy < y + s; yy++)
          for (let xx = x; xx < x + s; xx++) {
            grid[yy * w + xx] = FLOOR
            specialCells.add(yy * w + xx)
          }
        for (const [px, py] of path) {
          grid[py * w + px] = FLOOR
          specialCells.add(py * w + px)
        }
        const [doorX, doorY] = path[path.length - 1]
        const room = { role, x, y, w: s, h: s, cx: x + (s >> 1), cy: y + (s >> 1), door: { x: doorX, y: doorY, dx, dy }, corridor: path.map(([px, py]) => ({ x: px, y: py })) }
        special.push(room)
        return room
      }
    }
    return null
  }
  carveSpecial('treasure', 3) ?? carveSpecial('treasure', 2)
  const roll = (r) => floor >= r.from && rng() < r.chance
  if (roll(ROOMS.shop)) carveSpecial('shop', 4)
  if (roll(ROOMS.secret)) carveSpecial('secret', 3)
  if (roll(ROOMS.curse)) carveSpecial('curse', 3)
  if (roll(ROOMS.pit)) carveSpecial('pit', 5)
  // Sockel-/Angebotsplätze je Sonderraum (Zellen im Raum, nie auf der Gangachse vor der Tür)
  for (const r of special) {
    if (r.role === 'shop') r.slots = [[r.x, r.y + 1], [r.x + 1, r.y + 2], [r.x + 2, r.y + 2], [r.x + 3, r.y + 1]].map(([x, y]) => ({ x, y }))
    else if (r.role === 'treasure' && r.w >= 3) r.slots = [{ x: r.cx, y: r.cy }, { x: r.x, y: r.y }, { x: r.x + r.w - 1, y: r.y + r.h - 1 }]
    else r.slots = [{ x: r.cx, y: r.cy }]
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
  // Souls-Kampf: weniger, dafür gefährlichere Gegner (COMBAT.density ≈ 40 % von früher), schwere Gegner häufiger
  const pickType = () => {
    const r = rng()
    if (floor >= 2 && r < Math.min(0.4, 0.1 + floor * 0.04)) return 'brute'
    if (floor >= 2 && r < 0.55) return 'spitter'
    return 'ghoul'
  }
  for (const r of rooms) {
    if (r === start) continue
    const raw = ((r.w * r.h) / 13) * (0.8 + floor * 0.14) * (0.75 + rng() * 0.5) * COMBAT.density
    // etwa ein Drittel der Räume bleibt leer, große Räume haben höchstens 3 Gegner
    const count = Math.min(3, rng() < 0.33 ? 0 : Math.max(1, Math.round(raw)))
    for (let i = 0; i < count; i++) {
      const t = freeTile(r)
      if (t) enemies.push({ type: pickType(), ...t })
    }
  }
  // mindestens 3 Gegner je Ebene (leere Räume sind gewollt, eine leere Ebene nicht)
  for (let n = 0; enemies.length < 3 && n < 20 && rooms.length > 1; n++) {
    const t = freeTile(rooms[1 + Math.floor(rng() * (rooms.length - 1))])
    if (t) enemies.push({ type: pickType(), ...t })
  }
  if (floor % 5 === 0) {
    const t = freeTile(exitRoom)
    if (t) enemies.push({ type: 'butcher', ...t })
  } else if (enemies.length) {
    // Elite: auf Ebenen ohne Schlächter wird ein Gegner zur stärkeren Variante (lässt ein Boss-Item fallen)
    const brutes = enemies.filter((e) => e.type === 'brute')
    const pick = brutes.length ? brutes[int(0, brutes.length - 1)] : enemies[int(0, enemies.length - 1)]
    pick.elite = true
  }
  // Pakt-Nische: Plätze im Torraum für Blutaltar / Reliquienschrein
  const pactSpots = []
  for (let i = 0; i < 3; i++) {
    const t = freeTile(exitRoom)
    if (t) pactSpots.push(t)
  }
  for (const r of special) for (const s of r.slots) taken.add(`${s.x},${s.y}`)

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
    // ein verlorener Zahn hier und da
    if (r !== start && rng() < 0.1) {
      const t = freeTile(r)
      if (t) pickups.push({ type: 'tooth', ...t })
    }
  }
  const randomRoom = () => rooms[1 + Math.floor(rng() * (rooms.length - 1))]
  // Schlüssel für die Schatzkammer (ab Ebene 2 verschlossen)
  if (floor >= ROOMS.key.from && rng() < ROOMS.key.chance) {
    const t = freeTile(randomRoom())
    if (t) pickups.push({ type: 'key', ...t })
  }
  // eiserne Truhe (braucht einen Schlüssel)
  if (rng() < ROOMS.chest.chance) {
    const t = freeTile(randomRoom())
    if (t) pickups.push({ type: 'chest', ...t })
  }

  // Fackeln an Raumwänden: Bodenzelle am Rand, dahinter Wand
  const torches = []
  // Geheimkammern bleiben dunkel (Fackellicht würde durch die Mauer verraten, wo sie liegen)
  for (const r of [...rooms, ...special.filter((s) => s.role !== 'secret')]) {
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

  return { seed, floor, w, h, grid, rooms, start: { x: start.cx, y: start.cy }, exit, enemies, pickups, torches, pillars, special, pactSpots }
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
