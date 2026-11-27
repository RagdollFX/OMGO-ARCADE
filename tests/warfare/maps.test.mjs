// Tests, die für jede Map gelten: freie Spawns, zusammenhängende Navigation.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAPS, loadMap } from '../../src/components/arcade/games/omgo-warfare/shared/maps/index.js'
import { getNav } from '../../src/components/arcade/games/omgo-warfare/shared/nav.js'
import { MOVEMENT } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'

const R = MOVEMENT.radius

for (const id of Object.keys(MAPS)) {
  test(`Map ${id}: Spawns sind frei, stehen auf Boden und sind untereinander per Navigation erreichbar`, () => {
    const map = loadMap(id)
    const w = map.world
    const nav = getNav(map)
    assert.ok(map.spawns.length >= 10)
    const main = new Set(nav.mainNodes)
    for (const s of map.spawns) {
      assert.equal(w.boxBlocked(s.x - R, s.y + 0.01, s.z - R, s.x + R, s.y + MOVEMENT.standHeight, s.z + R), false, `Spawn ${s.x},${s.y},${s.z} blockiert`)
      const f = w.floorHeight(s.x - R, s.z - R, s.x + R, s.z + R, s.y + 0.01, s.y - 1)
      assert.ok(Math.abs(f.y - s.y) < 0.01, `Spawn ${s.x},${s.y},${s.z} schwebt`)
      assert.ok(main.has(nav.nearest(s.x, s.y, s.z)), `Spawn ${s.x},${s.z} nicht im Hauptgraphen`)
    }
    for (const a of map.spawns) for (const b of map.spawns) {
      assert.ok(nav.findPath(nav.nearest(a.x, a.y, a.z), nav.nearest(b.x, b.y, b.z), 20000), `kein Pfad ${a.x},${a.z} → ${b.x},${b.z}`)
    }
  })
}

test('Outpost: alle Ebenen sind erreichbar (Bunkerdach, HQ-Deck, Wachturm, Containerstapel, Gangdach)', () => {
  const map = loadMap('outpost')
  const nav = getNav(map)
  const g = map.ground
  const from = nav.nearest(36, g, 20)
  const spots = [
    ['Bunkerdach', 34, 2.5, 34], ['HQ-Deck', 12, 3.5, 8], ['Wachturm', 28, 6, 6],
    ['Containerstapel', 4.5, 5, 31], ['Gangdach', 40, 3, 3], ['Plattform', 4, 2, 42], ['Bunker innen', 33, 0, 33],
  ]
  for (const [name, x, y, z] of spots) {
    const n = nav.nearest(x, g + y, z)
    assert.ok(n && Math.abs(n.y - (g + y)) < 0.1, `${name}: kein Knoten (y=${n?.y})`)
    assert.ok(nav.findPath(from, n, 20000), `${name} unerreichbar`)
  }
})

test('Maple Street: Obergeschoss, Bungalowdach, Garagendach, Schuppen und Pool sind erreichbar', () => {
  const map = loadMap('maple')
  const nav = getNav(map)
  const g = map.ground
  const from = nav.nearest(30, g, 22)
  const spots = [
    ['Obergeschoss', 14, 3.5, 12], ['Bungalowdach', 8, 3, 45], ['Garagendach', 18, 2, 45],
    ['Schuppendach', 20, 2, 4], ['Erdgeschoss', 9, 0, 11], ['Pool', 9, -0.5 + 0.5, 54.5], ['Park', 28.5, 0.5, 28.5],
  ]
  for (const [name, x, y, z] of spots) {
    const n = nav.nearest(x, g + y, z)
    assert.ok(n && Math.abs(n.y - (g + y)) < 0.1, `${name}: kein Knoten (y=${n?.y}, erwartet ${g + y})`)
    assert.ok(nav.findPath(from, n, 20000), `${name} unerreichbar`)
  }
})
