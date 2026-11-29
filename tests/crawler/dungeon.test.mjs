// Tests für den Dungeon-Generator und die Raster-Geometrie von OMGO CRAWLER (ohne three.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bfs, castRay, circleBlocked, FLOOR, generateDungeon, isWall, lineOfSight, moveCircle } from '../../src/components/arcade/games/omgo-crawler/dungeon.js'
import { ENEMIES, runCredits, TILE } from '../../src/components/arcade/games/omgo-crawler/config.js'

const inRoom = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h

test('gleicher Seed und gleiche Ebene ergeben denselben Dungeon', () => {
  const a = generateDungeon(42, 3)
  const b = generateDungeon(42, 3)
  assert.deepEqual([...a.grid], [...b.grid])
  assert.deepEqual(a.enemies, b.enemies)
  assert.notDeepEqual([...a.grid], [...generateDungeon(43, 3).grid])
})

for (let floor = 1; floor <= 12; floor++) {
  test(`Ebene ${floor}: alles erreichbar, Gegner und Gegenstände auf Boden, Ausgang weit weg`, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const d = generateDungeon(seed * 977, floor)
      assert.ok(d.rooms.length >= 4, 'genug Räume')
      const dist = bfs(d, d.start.x, d.start.y)
      for (let i = 0; i < d.grid.length; i++) if (d.grid[i] === FLOOR) assert.ok(dist[i] >= 0, `Zelle ${i} unerreichbar (Seed ${seed})`)
      // Rand ist immer Wand
      for (let x = 0; x < d.w; x++) assert.ok(isWall(d, x, 0) && isWall(d, x, d.h - 1))
      for (const e of d.enemies) {
        assert.equal(d.grid[e.y * d.w + e.x], FLOOR)
        assert.ok(ENEMIES[e.type], e.type)
        assert.ok(!inRoom(d.rooms[0], e.x, e.y), 'kein Gegner im Startraum')
      }
      for (const p of d.pickups) assert.equal(d.grid[p.y * d.w + p.x], FLOOR)
      for (const t of d.torches) {
        assert.equal(d.grid[t.y * d.w + t.x], FLOOR)
        assert.ok(isWall(d, t.x + t.dx, t.y + t.dy), 'Fackel hängt an einer Wand')
      }
      assert.ok(dist[d.exit.y * d.w + d.exit.x] >= 8, 'Ausgang nicht direkt am Start')
      assert.ok(d.enemies.length >= 3, 'weniger, aber genug Gegner')
      assert.equal(d.enemies.some((e) => e.type === 'butcher'), floor % 5 === 0)
    }
  })
}

test('tiefere Ebenen sind größer und voller', () => {
  const count = (floor) => [1, 2, 3, 4, 5].reduce((s, seed) => s + generateDungeon(seed, floor).enemies.length, 0)
  assert.ok(count(8) > count(1) * 1.5)
  assert.ok(!generateDungeon(7, 1).enemies.some((e) => e.type === 'brute' || e.type === 'spitter'), 'Ebene 1 nur Ghule')
})

// kleiner Hand-Dungeon: 5x5 Zellen, Mitte (2,2) ist Wand
function tiny() {
  const w = 5
  const h = 5
  const grid = new Uint8Array(w * h)
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) grid[y * w + x] = FLOOR
  grid[2 * w + 2] = 0
  return { w, h, grid }
}

test('Strahl endet an der ersten Wand', () => {
  const d = tiny()
  const y = 1.5 * TILE
  assert.ok(Math.abs(castRay(d, 1.5 * TILE, y, 1, 0, 100) - 2.5 * TILE) < 1e-6)
  // durch die Mittelsäule
  assert.ok(Math.abs(castRay(d, 1.5 * TILE, 2.5 * TILE, 1, 0, 100) - 0.5 * TILE) < 1e-6)
  assert.equal(castRay(d, 1.5 * TILE, y, 1, 0, 1), 1)
  assert.ok(!lineOfSight(d, 1.5 * TILE, 2.5 * TILE, 3.5 * TILE, 2.5 * TILE))
  assert.ok(lineOfSight(d, 1.5 * TILE, 1.5 * TILE, 3.5 * TILE, 1.5 * TILE))
})

test('Kreisbewegung gleitet an Wänden entlang und dringt nie ein', () => {
  const d = tiny()
  let x = 1.5 * TILE
  let z = 1.5 * TILE
  for (let i = 0; i < 200; i++) {
    ;[x, z] = moveCircle(d, x, z, x - 0.2, z + 0.13, 0.34)
    assert.ok(!circleBlocked(d, x, z, 0.34))
  }
  // an der linken Wand angekommen, aber nach unten weitergerutscht
  assert.ok(x < 1 * TILE + 0.4)
  assert.ok(z > 1.5 * TILE)
})

test('Credits je Run sind gedeckelt', () => {
  assert.equal(runCredits({ floor: 1, kills: 0 }), 0)
  // ein ordentlicher Run (Ebene 4, 40 Kills) bringt genug für einen guten Teil einer Case
  assert.ok(runCredits({ floor: 4, kills: 40 }) >= 60)
  assert.equal(runCredits({ floor: 100, kills: 9999 }), 400)
})
