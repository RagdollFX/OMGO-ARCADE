// Tests für Milestone 2 von OMGO UNDERWORLD: Straßennetz und Ampeln, Verkehr, Fußgänger, Wetter, Innenräume.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getCity } from '../../src/components/arcade/games/omgo-underworld/shared/cityGen.js'
import { buildCollision } from '../../src/components/arcade/games/omgo-underworld/shared/collision.js'
import { createGameState } from '../../src/components/arcade/games/omgo-underworld/shared/state.js'
import {
  DIRS,
  LANE,
  HR,
  lanePoint,
  turnPath,
  signalState,
  walkAllowed,
  isRuralNode,
} from '../../src/components/arcade/games/omgo-underworld/shared/roads.js'
import {
  createTraffic,
  timeFactor,
} from '../../src/components/arcade/games/omgo-underworld/shared/traffic.js'
import {
  createCrowd,
  ringPoint,
  ringNearest,
  CROWD,
} from '../../src/components/arcade/games/omgo-underworld/shared/crowd.js'
import {
  weatherPlan,
  weatherAt,
  WEATHER,
} from '../../src/components/arcade/games/omgo-underworld/shared/weather.js'
import {
  buyItem,
  sleepMinutes,
  hospitalBill,
  carHitDamage,
  INTERIORS,
} from '../../src/components/arcade/games/omgo-underworld/shared/interiors.js'
import { buildInterior } from '../../src/components/arcade/games/omgo-underworld/voxel/interiors.js'

const city = getCity()
const collision = buildCollision(city)

test('Straßen: Rechtsverkehr, Abbiegebögen verbinden Spurenden, Ampeln schalten gegenläufig', () => {
  // ostwärts fährt auf der Südhälfte (+z), südwärts auf der Westhälfte (−x)
  assert.equal(lanePoint(2, 2, 0, 20).z, 2 * 64 + LANE)
  assert.equal(lanePoint(2, 2, 1, 20).x, 2 * 64 - LANE)
  for (let d = 0; d < 4; d++)
    for (const d2 of [d, (d + 1) % 4, (d + 3) % 4]) {
      const t = turnPath(3, 3, d, d2)
      const into = lanePoint(3 - DIRS[d][0], 3 - DIRS[d][1], d, 64 - HR)
      const out = lanePoint(3, 3, d2, HR)
      assert.ok(Math.hypot(t.p0[0] - into.x, t.p0[1] - into.z) < 1e-9)
      assert.ok(Math.hypot(t.p2[0] - out.x, t.p2[1] - out.z) < 1e-9)
      assert.ok(t.len > 3 && t.len < 25)
    }
  // nie beide Achsen gleichzeitig grün
  let both = 0
  for (let t = 0; t < 60; t += 0.25)
    if (signalState(4, 4, 'ns', t) !== 'red' && signalState(4, 4, 'ew', t) !== 'red') both++
  assert.equal(both, 0)
  assert.ok(isRuralNode(9, 0))
  assert.equal(signalState(9, 0, 'ns', 3), 'green')
  // Fußgänger queren nur, wenn die Autos dieser Straße Rot haben
  for (let t = 0; t < 60; t += 0.5)
    if (walkAllowed(4, 4, 'ns', t)) assert.equal(signalState(4, 4, 'ns', t), 'red')
})

test('Verkehr: Autos fahren, halten an roten Ampeln, fahren nicht in Gebäude, bremsen für den Spieler', () => {
  const tr = createTraffic()
  const focus = { x: 300, z: 300 }
  // Rotlichtverstoß = Front überfährt die Haltelinie, während die Ampel Rot zeigt
  let redRunners = 0
  let crossings = 0
  const front = new Map()
  const STOPLINE = 64 - HR - 4.6
  for (let k = 0; k < 60 * 60; k++) {
    tr.step(1 / 60, { time: k / 60, hour: 12, focus, obstacles: [], player: null, density: 1 })
    for (const a of tr.agents) {
      assert.ok(!collision.blocked(a.x, a.z, 0.1), 'Auto in einem Hindernis')
      const f = a.mode === 'lane' ? a.s + a.len / 2 : null
      const before = front.get(a.id)
      if (
        f !== null &&
        before !== undefined &&
        before !== null &&
        before <= STOPLINE &&
        f > STOPLINE
      ) {
        crossings++
        const ngx = a.gx + DIRS[a.d][0]
        const ngz = a.gz + DIRS[a.d][1]
        // Räumen nach Gelb ist erlaubt: Verstoß nur, wenn es schon seit 1,5 s Rot ist
        const ax = a.d % 2 === 0 ? 'ew' : 'ns'
        if (
          signalState(ngx, ngz, ax, k / 60) === 'red' &&
          signalState(ngx, ngz, ax, k / 60 - 1.5) === 'red'
        )
          redRunners++
      }
      front.set(a.id, f)
    }
  }
  assert.ok(crossings > 10, 'kaum Kreuzungsverkehr')
  assert.ok(tr.agents.length > 15, `zu wenig Verkehr: ${tr.agents.length}`)
  assert.ok(
    tr.agents.some((a) => a.v > 5),
    'niemand fährt',
  )
  assert.equal(redRunners, 0, `Rotlichtverstöße: ${redRunners} von ${crossings}`)
  // Spieler steht vor einem fahrenden Auto → es bremst
  const a = tr.agents.find((x) => x.mode === 'lane' && x.v > 8 && x.s < 30)
  if (a) {
    const p = { x: a.x + Math.sin(a.yaw) * 14, z: a.z + Math.cos(a.yaw) * 14 }
    for (let k = 0; k < 60 * 4; k++)
      tr.step(1 / 60, {
        time: 0,
        hour: 12,
        focus,
        obstacles: [{ ...p, r: 0.4, kind: 'player' }],
        player: null,
        density: 1,
      })
    // steht vor dem Spieler, ohne ihn zu berühren
    const along = (p.x - a.x) * Math.sin(a.yaw) + (p.z - a.z) * Math.cos(a.yaw)
    assert.ok(a.v < 0.5, `fährt noch: ${a.v}`)
    assert.ok(along > a.len / 2 + 0.4, `zu nah: ${along}`)
  }
  assert.ok(timeFactor(3) < timeFactor(12))
})

test('Fußgänger: bleiben auf Gehwegen, queren an Ecken, fliehen und stehen nach Unfall wieder auf', () => {
  const cr = createCrowd()
  const world = { collide: (x, z, r, out) => collision.resolveCircle(x, z, r, out) }
  const focus = { x: 300, z: 300 }
  let crossed = 0
  for (let k = 0; k < 60 * 60; k++) {
    cr.step(1 / 60, { time: k / 60, hour: 13, rain: 0, focus, player: null, density: 1, world })
    for (const p of cr.peds) if (p.mode === 'cross') crossed++
  }
  assert.ok(cr.peds.length > 20)
  assert.ok(crossed > 0, 'niemand quert')
  // keiner steht in einem Gebäude
  for (const p of cr.peds)
    assert.ok(!collision.blocked(p.x, p.z, 0.05), `Passant im Hindernis bei ${p.x}, ${p.z}`)
  // Ringpunkt und nächster Punkt passen zusammen
  const pt = ringPoint(3, 4, 70, CROWD.inset)
  assert.ok(Math.abs(ringNearest(3, 4, pt.x, pt.z, CROWD.inset) - 70) < 1e-6)
  const p = cr.peds[0]
  cr.knock(p, 1, 0, 12)
  assert.equal(p.mode, 'down')
  for (let k = 0; k < 60 * 6; k++)
    cr.step(1 / 60, { time: 0, hour: 13, rain: 0, focus, player: null, density: 1, world })
  assert.notEqual(p.mode, 'down')
})

test('Wetter: Tagesplan deterministisch, beginnt um Mitternacht, nur bekannte Lagen', () => {
  assert.deepEqual(weatherPlan(5), weatherPlan(5))
  const kinds = new Set()
  for (let d = 1; d < 60; d++) {
    const plan = weatherPlan(d)
    assert.equal(plan[0][0], 0)
    for (let k = 1; k < plan.length; k++) assert.ok(plan[k][0] > plan[k - 1][0])
    for (const [, w] of plan) {
      assert.ok(WEATHER[w])
      kinds.add(w)
    }
  }
  for (const w of ['clear', 'cloudy', 'rain', 'storm', 'fog']) assert.ok(kinds.has(w), w)
  assert.equal(
    weatherAt(
      [
        [0, 'fog'],
        [600, 'rain'],
      ],
      599,
    ),
    'fog',
  )
  assert.equal(
    weatherAt(
      [
        [0, 'fog'],
        [600, 'rain'],
      ],
      600,
    ),
    'rain',
  )
})

test('Innenräume: Kaufen, Schlafen, Krankenhaus, Unfallschaden; begehbare Gebäude vorhanden', () => {
  const s = createGameState(city)
  s.player.health = 40
  assert.equal(buyItem(s, 'meal').ok, true)
  assert.equal(s.player.health, 95)
  assert.equal(s.player.cash, 470)
  s.player.cash = 3
  assert.equal(buyItem(s, 'sandwich').ok, false)
  s.player.cash = 100
  assert.equal(buyItem(s, 'energy').ok, true)
  assert.ok(s.player.boost >= 90)
  assert.equal(sleepMinutes(22 * 60), 10 * 60)
  assert.equal(sleepMinutes(3 * 60), 5 * 60)
  assert.equal(hospitalBill(40), 40)
  assert.equal(hospitalBill(2000), 250)
  assert.ok(carHitDamage(14) > carHitDamage(5))
  let food = 0
  let home = 0
  for (const c of city.cells.values())
    for (const b of c.buildings) {
      if (b.enter === 'food') food++
      if (b.enter === 'home') home++
    }
  assert.equal(home, 1)
  assert.ok(food > 10, `nur ${food} Läden`)
  for (const kind of Object.keys(INTERIORS)) {
    const r = buildInterior(kind, [0, 0, 0])
    assert.ok(r.room.quads > 50 && Object.keys(r.walls).length === 4 && r.lights.length > 0)
  }
})

test('Fußgänger: Umfangsposition bleibt auch an der Nordwestecke im Ring (keine fünfte Ecke)', () => {
  const L = 64 - 2 * CROWD.inset // Blockgröße 64 m
  for (const [x, z] of [
    [CROWD.inset, CROWD.inset],
    [CROWD.inset, CROWD.inset + 0.0001],
    [CROWD.inset - 0.5, CROWD.inset],
  ]) {
    const t = ringNearest(0, 0, x, z, CROWD.inset)
    assert.ok(t >= 0 && t < 4 * L, `t = ${t}`)
  }
})
