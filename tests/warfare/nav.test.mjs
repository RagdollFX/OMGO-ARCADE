import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMap } from '../../src/components/arcade/games/omgo-warfare/shared/maps/index.js'
import { getNav } from '../../src/components/arcade/games/omgo-warfare/shared/nav.js'

const map = loadMap('foundry')
const t0 = performance.now()
const nav = getNav(map)
const buildMs = performance.now() - t0

test('Navigationsgraph wird schnell erzeugt und deckt die Map ab', () => {
  assert.ok(buildMs < 2000, `Aufbau ${buildMs.toFixed(0)} ms`)
  assert.ok(nav.mainNodes.length > 1200, `Knoten: ${nav.mainNodes.length} von ${nav.nodes.length}`)
  assert.ok(nav.coverNodes.length > 50)
})

test('jeder Spawnpunkt liegt im zusammenhängenden Hauptgraphen', () => {
  const main = new Set(nav.mainNodes)
  for (const s of map.spawns) {
    const n = nav.nearest(s.x, s.y, s.z)
    assert.ok(n && main.has(n), `Spawn ${s.x},${s.y},${s.z}`)
  }
})

test('Pfade zwischen allen Spawnpunkten existieren (inkl. Ebenenwechsel)', () => {
  for (const a of map.spawns) {
    for (const b of map.spawns) {
      const p = nav.findPath(nav.nearest(a.x, a.y, a.z), nav.nearest(b.x, b.y, b.z))
      assert.ok(p && p.length > 0, `kein Pfad ${a.x},${a.z} → ${b.x},${b.z}`)
    }
  }
})

test('Der Core (2 m), das Gebäude-Deck (3 m) und das Scharfschützennest (4,5 m) sind erreichbar', () => {
  const g = map.ground
  const from = nav.nearest(24, g, 6)
  for (const [x, y, z] of [[24, g + 2, 21], [8, g + 3, 6], [44, g + 4.5, 3.5]]) {
    const n = nav.nearest(x, y, z)
    assert.ok(Math.abs(n.y - y) < 0.1, `Knoten bei ${x},${y},${z} fehlt (gefunden y=${n.y})`)
    assert.ok(nav.findPath(from, n), `Ziel ${x},${y},${z} unerreichbar`)
  }
})
