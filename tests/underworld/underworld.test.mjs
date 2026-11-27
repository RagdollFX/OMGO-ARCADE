// Tests für OMGO UNDERWORLD: Stadtgenerierung (Determinismus, feste Orte, Plausibilität), Chunk-Meshes (LOD),
// Kollision, Fußgänger-Bewegung, Fahrzeug-Adapter auf dem Rig von OMGO RACING, Spielstand (Reparatur, Versionen),
// Store mit IndexedDB-Ersatz (Sicherung bei beschädigtem Stand) und Arcade-Credits (Meilensteine nur einmal).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useArcadeStore } from '../../src/stores/arcade.js'
import {
  createMemoryAdapter,
  setArcadeAdapter,
} from '../../src/components/arcade/core/persistence.js'
import {
  CITY,
  PLAYER,
  SAVE_VERSION,
} from '../../src/components/arcade/games/omgo-underworld/shared/config.js'
import {
  generateCity,
  generateCell,
  getCity,
  groundHeight,
} from '../../src/components/arcade/games/omgo-underworld/shared/cityGen.js'
import {
  LANDMARKS,
  cellDistrict,
} from '../../src/components/arcade/games/omgo-underworld/shared/districts.js'
import {
  createCollisionWorld,
  buildCollision,
} from '../../src/components/arcade/games/omgo-underworld/shared/collision.js'
import {
  createPlayerSim,
  stepPlayer,
} from '../../src/components/arcade/games/omgo-underworld/shared/playerSim.js'
import {
  createVehicle,
  stepVehicle,
  vehicleSpeed,
  VEHICLE_TICK,
} from '../../src/components/arcade/games/omgo-underworld/shared/vehicleSim.js'
import { VEHICLE_TYPES } from '../../src/components/arcade/games/omgo-underworld/shared/vehicles.js'
import {
  createGameState,
  homeSpawn,
  advanceClock,
} from '../../src/components/arcade/games/omgo-underworld/shared/state.js'
import {
  serialize,
  loadSave,
} from '../../src/components/arcade/games/omgo-underworld/shared/save.js'
import { meshChunk } from '../../src/components/arcade/games/omgo-underworld/voxel/chunkMesh.js'
import {
  buildAsset,
  startupKeys,
} from '../../src/components/arcade/games/omgo-underworld/assets/index.js'
import { createMemoryStorage } from '../../src/components/arcade/games/omgo-underworld/meta/saveStorage.js'
import {
  useUnderworldStore,
  setUnderworldStorage,
} from '../../src/components/arcade/games/omgo-underworld/meta/store.js'

const city = getCity()

// ---------- Stadt ----------

test('Stadt: gleicher Seed → identische Stadt, anderer Seed → andere Bebauung', () => {
  const a = generateCity(CITY.seed)
  const b = generateCity(CITY.seed)
  assert.equal(JSON.stringify([...a.cells.values()]), JSON.stringify([...b.cells.values()]))
  const c = generateCity(CITY.seed + 1)
  assert.notEqual(JSON.stringify(c.get(4, 4).buildings), JSON.stringify(a.get(4, 4).buildings))
})

test('Stadt: feste Orte stehen unabhängig vom Seed in ihrer Zelle', () => {
  for (const seed of [CITY.seed, 7, 12345]) {
    const cty = generateCity(seed)
    for (const lm of LANDMARKS) {
      const cell = cty.get(lm.cell[0], lm.cell[1])
      const b = cell.buildings.find((x) => x.landmark === lm.id)
      assert.ok(b, `${lm.id} fehlt bei Seed ${seed}`)
      assert.equal(b.type, lm.kind === 'apartment' ? 'apartment' : lm.kind)
    }
  }
})

test('Stadt: alle acht Bezirke + Park kommen vor', () => {
  const seen = new Set()
  for (let j = 0; j < CITY.grid; j++)
    for (let i = 0; i < CITY.grid; i++) seen.add(cellDistrict(i, j))
  for (const d of [
    'downtown',
    'entertainment',
    'projects',
    'industrial',
    'suburbs',
    'harbor',
    'hills',
    'outskirts',
    'park',
  ])
    assert.ok(seen.has(d), d)
})

test('Stadt: Gebäude liegen auf ihrem Grundstück und überlappen sich nicht', () => {
  for (const cell of city.cells.values()) {
    const lx0 = cell.ox + CITY.lot0
    const lz0 = cell.oz + CITY.lot0
    const lx1 = cell.ox + CITY.cell - CITY.lot0
    const lz1 = cell.oz + CITY.cell - CITY.lot0
    for (const b of cell.buildings) {
      assert.ok(
        b.x0 >= lx0 - 1e-6 && b.z0 >= lz0 - 1e-6 && b.x1 <= lx1 + 1e-6 && b.z1 <= lz1 + 1e-6,
        `${b.id} ragt aus dem Grundstück`,
      )
      assert.ok(b.x1 > b.x0 && b.z1 > b.z0 && b.h > 2, `${b.id} hat ungültige Maße`)
      // Kanten auf dem 1/4-m-Raster
      for (const v of [b.x0, b.z0, b.x1, b.z1]) assert.equal(Math.round(v * 4), v * 4)
    }
    for (let a = 0; a < cell.buildings.length; a++)
      for (let c = a + 1; c < cell.buildings.length; c++) {
        const p = cell.buildings[a]
        const q = cell.buildings[c]
        const overlap =
          Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 0.01 &&
          Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) > 0.01
        assert.ok(!overlap, `${p.id} überlappt ${q.id}`)
      }
  }
})

test('Stadt: Park-ids eindeutig, Startpunkt vor der Haustür ist frei', () => {
  const ids = new Set()
  for (const cell of city.cells.values())
    for (const p of cell.parked) {
      assert.ok(!ids.has(p.id), p.id)
      ids.add(p.id)
      assert.ok(VEHICLE_TYPES[p.type])
    }
  assert.ok(ids.size > 200)
  const spawn = homeSpawn(city)
  const world = buildCollision(city)
  assert.equal(world.blocked(spawn.x, spawn.z, PLAYER.radius), false)
  assert.equal(groundHeight(city, spawn.x, spawn.z), CITY.curb)
})

// ---------- Meshes ----------

test('Chunks: gültige Puffer, LOD 1 deutlich günstiger als LOD 0', () => {
  for (const [i, j] of [
    [4, 4],
    [5, 5],
    [1, 5],
    [7, 7],
    [2, 2],
    [8, 9],
    [-1, 3],
    [10, 9],
  ]) {
    const near = meshChunk(i, j, CITY.seed, 0)
    const far = meshChunk(i, j, CITY.seed, 1)
    assert.ok(near.quads > 0)
    assert.ok(far.quads <= near.quads, `${i},${j}: LOD 1 nicht günstiger`)
    for (const g of ['solid', 'glass', 'emissive', 'water']) {
      const m = near[g]
      if (!m) continue
      const nv = m.position.length / 3
      assert.equal(m.normal.length, nv * 3)
      assert.equal(m.color.length, nv * 3)
      assert.equal(m.vox.length, nv * 3)
      assert.equal(m.index.length % 3, 0)
      for (let k = 0; k < m.index.length; k++) assert.ok(m.index[k] < nv)
      for (let k = 0; k < m.position.length; k++) assert.ok(Number.isFinite(m.position[k]))
    }
  }
  // Ein dichter Block bleibt im Budget (Vierecke)
  assert.ok(meshChunk(5, 5, CITY.seed, 0).quads < 60000)
})

test('Assets: Figur hat alle Gelenke, Autos haben vier Räder, alle Startmodelle lassen sich bauen', () => {
  const ch = buildAsset('char:player').rig
  for (const j of [
    'hips',
    'torso',
    'head',
    'armL',
    'armR',
    'foreL',
    'foreR',
    'thighL',
    'thighR',
    'shinL',
    'shinR',
  ])
    assert.ok(ch.parts[j], j)
  const car = buildAsset('car:sedan:3').rig
  assert.equal(Object.keys(car.parts).filter((k) => k.startsWith('wheel')).length, 4)
  const keys = startupKeys()
  assert.ok(keys.length > 50)
  for (const k of keys.filter((k) => k.startsWith('prop:')))
    assert.ok(
      buildAsset(k).model.data.some((v) => v),
      k,
    )
})

// ---------- Kollision und Bewegung ----------

test('Kollision: Kreis wird aus Rechteck und Kreis geschoben, Einträge lassen sich entfernen', () => {
  const w = createCollisionWorld()
  w.add({ x0: 0, z0: 0, x1: 10, z1: 10, tag: 'building', id: 'b' })
  w.add({ x: 20, z: 0, r: 1, tag: 'prop' })
  const r = w.resolveCircle(10.2, 5, 0.5)
  assert.ok(r.hit)
  assert.ok(Math.abs(r.x - 10.5) < 1e-9)
  const c = w.resolveCircle(20.5, 0, 0.5)
  assert.ok(c.hit && Math.abs(Math.hypot(c.x - 20, c.z) - 1.5) < 1e-9)
  assert.ok(w.remove('b'))
  assert.equal(w.resolveCircle(10.2, 5, 0.5).hit, false)
})

test('Spieler: läuft, sprintet mit Ausdauerverbrauch, weicht aus, läuft nicht durch Wände', () => {
  const w = createCollisionWorld()
  w.add({ x0: 5, z0: -50, x1: 6, z1: 50, tag: 'building' })
  const world = { collide: (x, z, r, out) => w.resolveCircle(x, z, r, out), ground: () => 0 }
  const s = createPlayerSim({ x: 0, z: 0 })
  for (let k = 0; k < 60; k++) stepPlayer(s, { mx: 0, mz: 1, sprint: false }, 1 / 60, world)
  assert.ok(s.z > 3 && s.z < PLAYER.run + 0.1, `Laufen: ${s.z}`)
  assert.equal(s.stamina, PLAYER.staminaMax)
  for (let k = 0; k < 60; k++) stepPlayer(s, { mx: 0, mz: 1, sprint: true }, 1 / 60, world)
  assert.equal(s.gait, 'sprint')
  assert.ok(s.stamina < PLAYER.staminaMax - 10)
  const before = s.stamina
  stepPlayer(s, { mx: 0, mz: 1, dodge: true }, 1 / 60, world)
  assert.ok(s.dodgeT > 0 && s.stamina <= before - PLAYER.dodgeCost + 0.5)
  // gegen die Wand bei x = 5
  for (let k = 0; k < 240; k++) stepPlayer(s, { mx: 1, mz: 0 }, 1 / 60, world)
  assert.ok(s.x <= 5 - PLAYER.radius + 1e-6, `durch die Wand: ${s.x}`)
})

// ---------- Fahrzeuge (Rig von OMGO RACING) ----------

function flatWorld(w = createCollisionWorld()) {
  return {
    collide: (x, z, r, out, skip) => w.resolveCircle(x, z, r, out, skip),
    ground: () => 0,
    surface: () => 'road',
  }
}

test('Fahrzeug: beschleunigt bis zum Höchsttempo seines Typs, lenkt nach rechts, bremst', () => {
  const v = createVehicle({ id: 't', type: 'compact', paint: 0, x: 0, z: 0, yaw: 0 })
  const world = flatWorld()
  for (let k = 0; k < 60 * 14; k++) stepVehicle(v, { throttle: 1, brake: 0, steer: 0 }, world)
  const top = vehicleSpeed(v)
  assert.ok(
    top > VEHICLE_TYPES.compact.maxSpeed * 0.9 && top < VEHICLE_TYPES.compact.maxSpeed * 1.05,
    `Tempo ${top}`,
  )
  assert.ok(v.k.z > 200 && Math.abs(v.k.x) < 1)
  const yaw0 = v.k.yaw
  for (let k = 0; k < 60; k++) stepVehicle(v, { throttle: 1, brake: 0, steer: 1 }, world)
  assert.ok(v.k.yaw < yaw0 - 0.1, 'rechts lenken verringert den Gierwinkel')
  // Bremse (S): erst verzögern, nach dem Stillstand rückwärts (wie in OMGO RACING)
  const v0 = v.k.v
  for (let k = 0; k < 60; k++) stepVehicle(v, { throttle: 0, brake: 1, steer: 0 }, world)
  assert.ok(v.k.v < v0 - 15, `Bremsen: ${v0} → ${v.k.v}`)
  for (let k = 0; k < 60 * 6; k++) stepVehicle(v, { throttle: 0, brake: 1, steer: 0 }, world)
  assert.ok(v.k.v < -1, 'rückwärts nach dem Stillstand')
  // Sportwagen ist schneller als Transporter
  const s = createVehicle({ id: 's', type: 'sports', paint: 0, x: 0, z: 0, yaw: 0 })
  const t = createVehicle({ id: 'v', type: 'van', paint: 2, x: 0, z: 0, yaw: 0 })
  for (let k = 0; k < 60 * 5; k++) {
    stepVehicle(s, { throttle: 1, brake: 0, steer: 0 }, world)
    stepVehicle(t, { throttle: 1, brake: 0, steer: 0 }, world)
  }
  assert.ok(vehicleSpeed(s) > vehicleSpeed(t) + 5)
  assert.equal(VEHICLE_TICK, 1 / 60)
})

test('Fahrzeug: prallt an Gebäuden ab statt hindurchzufahren', () => {
  const w = createCollisionWorld()
  w.add({ x0: -20, z0: 40, x1: 20, z1: 60, tag: 'building' })
  const v = createVehicle({ id: 't', type: 'sedan', paint: 3, x: 0, z: 0, yaw: 0 })
  const world = flatWorld(w)
  let maxImpact = 0
  for (let k = 0; k < 60 * 8; k++) {
    stepVehicle(v, { throttle: 1, brake: 0, steer: 0 }, world)
    maxImpact = Math.max(maxImpact, v.impact)
    // Mittelpunkt (und damit die Karosserie) nie im Gebäude – auch nicht beim Entlangschrammen
    const inside = v.k.x > -20 && v.k.x < 20 && v.k.z > 40 - 0.6 && v.k.z < 60
    assert.ok(!inside, `Auto im Gebäude bei Tick ${k}: ${v.k.x.toFixed(2)}, ${v.k.z.toFixed(2)}`)
  }
  assert.ok(maxImpact > 5, 'Aufprall wurde gemeldet')
})

// ---------- Spielstand ----------

test('Spielstand: Hin- und Rückweg, Reparatur ungültiger Werte, neuere Version wird abgelehnt', () => {
  const s = createGameState(city)
  s.player.cash = 1234
  s.vehicles.push({ id: 'pk:1:5:0', type: 'compact', paint: 0, x: 70, z: 349, yaw: 1 })
  s.takenParked.push('pk:1:5:0')
  s.driving = 'pk:1:5:0'
  advanceClock(s, 1500)
  const raw = serialize(s)
  const back = loadSave(JSON.parse(JSON.stringify(raw)), city)
  assert.equal(back.state.player.cash, 1234)
  assert.equal(back.state.clock.day, 2)
  assert.equal(back.state.vehicles.length, 1)
  assert.equal(back.state.driving, 'pk:1:5:0')
  assert.deepEqual(back.repaired, [])
  // kaputte Werte
  const bad = JSON.parse(JSON.stringify(raw))
  bad.player.x = 99999
  bad.player.cash = -50
  bad.vehicles.push({ id: 'x', type: 'ufo', x: 1, z: 1 })
  bad.driving = 'gibt-es-nicht'
  const fixed = loadSave(bad, city)
  assert.ok(fixed.repaired.includes('position'))
  assert.equal(fixed.state.player.cash, 0)
  assert.equal(fixed.state.vehicles.length, 1)
  assert.equal(fixed.state.driving, null)
  // unbrauchbar / zu neu
  assert.equal(loadSave(null, city), null)
  assert.equal(loadSave({ foo: 1 }, city), null)
  assert.equal(loadSave({ ...raw, version: SAVE_VERSION + 1 }, city), null)
})

// ---------- Store + Arcade-Credits ----------

beforeEach(() => {
  setActivePinia(createPinia())
  setArcadeAdapter(createMemoryAdapter())
})

test('Store: neues Spiel, speichern, wieder laden', async () => {
  const mem = createMemoryStorage()
  setUnderworldStorage(mem)
  const store = useUnderworldStore()
  await store.init()
  assert.equal(store.save.exists, false)
  assert.equal(store.state.player.cash, 500)
  store.state.player.cash = 777
  assert.ok(await store.persist())
  setActivePinia(createPinia())
  const again = useUnderworldStore()
  await again.init()
  assert.equal(again.save.exists, true)
  assert.equal(again.state.player.cash, 777)
})

test('Store: beschädigter Hauptstand → Sicherung wird geladen und gemeldet', async () => {
  const good = serialize(createGameState(city))
  good.player.cash = 4242
  const mem = createMemoryStorage({ main: { version: 'kaputt' }, backup: good })
  setUnderworldStorage(mem)
  const store = useUnderworldStore()
  await store.init()
  assert.equal(store.state.player.cash, 4242)
  assert.match(store.save.notice, /Sicherung/)
  // Speichern verschiebt den bisherigen Hauptstand in die Sicherung
  await store.persist()
  assert.equal(mem.data.backup.version, 'kaputt')
  assert.equal(mem.data.main.player.cash, 4242)
})

test('Credits: Meilenstein zahlt einmalig über den ArcadeStore aus – auch nicht erneut in einem neuen Spiel', async () => {
  setUnderworldStorage(createMemoryStorage())
  const store = useUnderworldStore()
  const arcade = useArcadeStore()
  await store.init()
  store.tickWorld()
  assert.equal(arcade.credits, 0, 'ohne erfüllte Bedingung keine Credits')
  store.state.gang = { name: 'Test' }
  store.tickWorld()
  const after = arcade.credits
  assert.ok(after > 0)
  assert.ok(store.state.milestones.includes('gang-founded'))
  store.tickWorld()
  assert.equal(arcade.credits, after, 'kein zweites Mal im selben Spiel')
  store.newGame()
  store.state.gang = { name: 'Neu' }
  store.tickWorld()
  assert.equal(arcade.credits, after, 'kein zweites Mal in einem neuen Spiel')
  // Ingame-Geld wird nie umgetauscht
  store.state.player.cash = 10 ** 9
  store.tickWorld()
  assert.equal(arcade.credits, after)
  assert.equal(arcade.gameStats('omgo-underworld').bestCash, 10 ** 9)
})

test('Zelle: Kulissenring hat Straßenhälften zur Stadt und Meer im Südosten', () => {
  const sea = generateCell(6, CITY.grid)
  assert.equal(sea.edge, 'sea')
  assert.ok(sea.ground.some((g) => g.kind === 'asphalt'))
  assert.ok(sea.features.some((f) => f.kind === 'sea'))
  const forest = generateCell(-1, 2)
  assert.equal(forest.edge, 'forest')
  assert.ok(forest.props.length > 10)
})
