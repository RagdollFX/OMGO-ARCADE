// Tests für die Hofhelfer von OMGO FARM: Sprinkler (3 Stufen), Futtertrog, Sammelkiste, Erntehelfer –
// Kaufen (Level + Kosten), Aufstellen, Wirkung über Nacht, Leeren, Aufheben und Spielstand.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createFarmState,
  createRuntime,
  rebuildRuntime,
  resolveAction,
  resolveInteract,
  performAction,
  advanceDay,
  objectAt,
  soilAt,
} from '../../src/components/arcade/games/omgo-farm/shared/farm.js'
import {
  HELPERS,
  helperTiles,
  sprinklersWater,
  troughsFeed,
} from '../../src/components/arcade/games/omgo-farm/shared/helpers.js'
import { buyHelper } from '../../src/components/arcade/games/omgo-farm/shared/economy.js'
import { xpForLevel } from '../../src/components/arcade/games/omgo-farm/shared/levels.js'
import { addItem, countItem } from '../../src/components/arcade/games/omgo-farm/shared/inventory.js'
import { CROPS } from '../../src/components/arcade/games/omgo-farm/shared/crops.js'
import { ITEMS } from '../../src/components/arcade/games/omgo-farm/shared/items.js'
import { OBJECTS } from '../../src/components/arcade/games/omgo-farm/shared/objects.js'
import { tileIndex } from '../../src/components/arcade/games/omgo-farm/shared/world.js'
import { serialize, loadSave } from '../../src/components/arcade/games/omgo-farm/shared/save.js'
import { createRng } from '../../src/components/arcade/games/omgo-farm/shared/rng.js'
import { unlocksAt } from '../../src/components/arcade/games/omgo-farm/shared/unlocks.js'
import {
  startupKeys,
  objectModelKey,
} from '../../src/components/arcade/games/omgo-farm/assets/index.js'

const rng = () => 0.5

/** Hof auf hohem Level mit freier Fläche um (20, 15) (östlich vom Teich) */
function farm() {
  const s = createFarmState(21)
  s.xp = xpForLevel(12)
  s.coins = 100000
  addItem(s.inventory, 'wood', 99)
  addItem(s.inventory, 'stone', 99)
  addItem(s.inventory, 'stone', 99)
  const rt = createRuntime(s)
  // Fläche räumen, Beete entfernen
  s.objects = s.objects.filter(
    (o) => OBJECTS[o.type].fixed || o.i < 17 || o.i > 23 || o.j < 12 || o.j > 18,
  )
  for (let i = 17; i <= 23; i++) for (let j = 12; j <= 18; j++) delete s.soil[tileIndex(i, j)]
  rebuildRuntime(s, rt)
  return { s, rt }
}
/** Helfer kaufen und auf (i, j) aufstellen */
function place(s, rt, type, i, j) {
  assert.ok(buyHelper(s, type).ok, `${type} kaufen`)
  s.selected = s.inventory.slots.findIndex((x) => x?.id === type)
  const a = resolveAction(s, rt, { item: type, i, j, facing: [0, 1] })
  assert.equal(a.kind, 'place', `${type} platzieren`)
  const res = performAction(s, rt, a, { i, j, slot: s.selected, rng })
  assert.ok(res.ok)
  return { o: objectAt(rt, i, j), res }
}
const bed = (s, i, j, crop = null) => {
  s.soil[tileIndex(i, j)] = { w: 0, crop }
}

test('Hofhelfer: Katalog, Gegenstände, Modelle und Freischaltungen', () => {
  const keys = new Set(startupKeys())
  for (const [type, h] of Object.entries(HELPERS)) {
    assert.equal(OBJECTS[type]?.kind, 'helper', type)
    assert.equal(ITEMS[type]?.cat, 'helper')
    assert.equal(ITEMS[type].object, type)
    assert.ok(keys.has(objectModelKey(type)), `Modell ${type}`)
    assert.ok(unlocksAt(h.minLevel).some((u) => u.name === OBJECTS[type].name))
  }
  for (let l = 2; l <= 10; l++) assert.ok(unlocksAt(l).length, `Level ${l}`)
})

test('Hofhelfer: Kauf braucht Level, Taler und Material', () => {
  const s = createFarmState(3)
  assert.equal(buyHelper(s, 'sprinkler').ok, false, 'Level 1 reicht nicht')
  s.xp = xpForLevel(HELPERS.sprinkler.minLevel)
  assert.equal(buyHelper(s, 'sprinkler').ok, false, 'ohne Stein nicht kaufbar')
  addItem(s.inventory, 'wood', 20)
  addItem(s.inventory, 'stone', 20)
  const coins = s.coins
  assert.ok(buyHelper(s, 'sprinkler').ok)
  assert.equal(s.coins, coins - HELPERS.sprinkler.cost.coins)
  assert.equal(countItem(s.inventory, 'sprinkler'), 1)
  assert.equal(buyHelper(s, 'harvester').ok, false, 'Erntehelfer erst später')
})

test('Sprinkler: Reichweite je Stufe, gießen beim Aufstellen und jeden Morgen', () => {
  const sizes = { sprinkler: 4, 'sprinkler-2': 8, 'sprinkler-3': 24 }
  for (const [type, n] of Object.entries(sizes))
    assert.equal(helperTiles({ type, i: 20, j: 10 }).length, n, type)

  const { s, rt } = farm()
  for (const [di, dj] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
  ])
    bed(s, 20 + di, 15 + dj, { id: 'carrot', g: 0, h: 0 })
  const { res } = place(s, rt, 'sprinkler', 20, 15)
  assert.ok(
    res.events.some((e) => e.type === 'sprinkle'),
    'gießt sofort',
  )
  assert.equal(soilAt(s, 21, 15).w, 1)
  assert.equal(soilAt(s, 21, 16).w, 0, 'Diagonale gehört nicht zur Plus-Form')

  // Über Nacht wächst die gegossene Karotte, am Morgen ist das Beet wieder nass
  advanceDay(s, rt, createRng(5))
  assert.equal(soilAt(s, 21, 15).crop.g, 1)
  assert.equal(soilAt(s, 21, 16).crop.g, 0)
  assert.equal(soilAt(s, 21, 15).w, 1, 'morgens gegossen')
  assert.equal(sprinklersWater(s), 0, 'schon nass – nichts doppelt')

  // Turbo-Sprinkler erreicht die Diagonale zwei Felder weiter
  place(s, rt, 'sprinkler-3', 18, 13)
  bed(s, 20, 11)
  for (const k of Object.keys(s.soil)) s.soil[k].w = 0
  assert.ok(sprinklersWater(s) >= 5)
  assert.equal(soilAt(s, 20, 11).w, 1)
})

test('Futtertrog: befüllen, füttert hungrige Tiere über Nacht, Futter geht beim Aufheben zurück', () => {
  const { s, rt } = farm()
  const coop = s.objects.length
  s.objects.push({ uid: 9000, type: 'coop', i: 12, j: 22, v: 0, rot: 0, hp: 0 })
  rebuildRuntime(s, rt)
  for (let k = 0; k < 3; k++)
    s.animals.push({
      id: 9100 + k,
      kind: 'chicken',
      name: `H${k}`,
      home: 9000,
      love: 10,
      fed: false,
      petted: false,
      product: false,
      wait: 0,
      v: 0,
    })
  assert.ok(coop > 0)
  const { o } = place(s, rt, 'trough', 19, 14)
  const empty = resolveInteract(s, rt, 19, 14)
  assert.equal(empty.kind, 'trough-fill')
  s.inventory.slots.forEach((x, k) => {
    if (x && (x.id === 'hay' || x.id === 'wheat')) s.inventory.slots[k] = null
  })
  assert.equal(performAction(s, rt, empty, { i: 19, j: 14, slot: 0, rng }).ok, false, 'ohne Futter')
  addItem(s.inventory, 'hay', 2)
  assert.ok(performAction(s, rt, empty, { i: 19, j: 14, slot: 0, rng }).ok)
  assert.equal(o.feed, 2)
  assert.equal(countItem(s.inventory, 'hay'), 0)

  s.animals[0].fed = true // selbst gefüttert – der Trog spart sein Futter
  assert.equal(troughsFeed(s), 2)
  assert.equal(o.feed, 0)
  assert.ok(s.animals.every((a) => a.fed))
  // Über Nacht → Eier am Morgen
  s.animals.forEach((a) => (a.fed = false))
  o.feed = 5
  advanceDay(s, rt, createRng(5))
  assert.equal(o.feed, 2)
  assert.ok(
    s.animals.every((a) => a.product),
    'alle Hühner legen',
  )

  // Aufheben: restliches Futter kommt als Heu zurück
  const pick = resolveAction(s, rt, { item: 'pickaxe', i: 19, j: 14, facing: [0, 1] })
  assert.equal(pick.kind, 'pickup')
  assert.ok(performAction(s, rt, pick, { i: 19, j: 14, slot: 0, rng }).ok)
  assert.equal(countItem(s.inventory, 'hay'), 2)
  assert.equal(countItem(s.inventory, 'trough'), 1)
})

test('Sammelkiste: sammelt Tierprodukte morgens ein, Leeren gibt Waren, XP und Aufgaben', () => {
  const { s, rt } = farm()
  s.objects.push({ uid: 9000, type: 'coop', i: 12, j: 22, v: 0, rot: 0, hp: 0 })
  rebuildRuntime(s, rt)
  for (let k = 0; k < 4; k++)
    s.animals.push({
      id: 9100 + k,
      kind: 'chicken',
      name: `H${k}`,
      home: 9000,
      love: 10,
      fed: true,
      petted: false,
      product: false,
      wait: 0,
      v: 0,
    })
  const { o } = place(s, rt, 'collector', 20, 15)
  assert.equal(resolveInteract(s, rt, 20, 15).kind, 'none', 'leer: nur Info')
  const events = advanceDay(s, rt, createRng(5))
  assert.equal(events.find((e) => e.type === 'helpers')?.collected, 4)
  assert.equal(o.store.egg, 4)
  assert.ok(s.animals.every((a) => !a.product))
  assert.equal(
    resolveAction(s, rt, { item: 'pickaxe', i: 20, j: 15, facing: [0, 1] }).kind,
    'none',
    'gefüllt nicht aufhebbar',
  )

  s.goals.daily = { day: s.day, tasks: [{ type: 'collect', n: 4, p: 0, done: false }] }
  const xp = s.xp
  const a = resolveInteract(s, rt, 20, 15)
  assert.equal(a.kind, 'helper-empty')
  const res = performAction(s, rt, a, { i: 20, j: 15, slot: 0, rng })
  assert.ok(res.ok)
  assert.equal(countItem(s.inventory, 'egg'), 4)
  assert.ok(s.xp > xp)
  assert.ok(res.events.some((e) => e.type === 'task'))
  assert.equal(o.store?.egg ?? 0, 0)
})

test('Erntehelfer: erntet reife Pflanzen im 5×5-Umkreis, mehrfach erntbare wachsen nach', () => {
  const { s, rt } = farm()
  const { o } = place(s, rt, 'harvester', 20, 15)
  bed(s, 21, 15, { id: 'carrot', g: CROPS.carrot.days, h: 0 })
  bed(s, 22, 17, { id: 'strawberry', g: CROPS.strawberry.days, h: 0 })
  bed(s, 19, 14, { id: 'potato', g: 1, h: 0 }) // noch nicht reif
  bed(s, 23, 15, { id: 'carrot', g: CROPS.carrot.days, h: 0 }) // außer Reichweite
  const harvested = s.stats.harvested
  const events = advanceDay(s, rt, createRng(5))
  assert.ok(events.find((e) => e.type === 'helpers')?.harvested >= 2)
  assert.equal(soilAt(s, 21, 15).crop, null, 'Karotte geerntet')
  assert.equal(soilAt(s, 22, 17).crop.g, CROPS.strawberry.days - CROPS.strawberry.regrow)
  assert.ok(soilAt(s, 19, 14).crop, 'unreife Kartoffel bleibt')
  assert.ok(soilAt(s, 23, 15).crop, 'außer Reichweite bleibt')
  assert.ok(o.store.carrot >= 1 && o.store.strawberry >= 1)
  assert.ok(s.stats.harvested > harvested)

  // Leeren bei vollem Inventar: bleibt im Korb
  const full = s.inventory.slots.map(() => ({ id: 'fence', n: 99 }))
  const keep = s.inventory.slots
  s.inventory.slots = full
  const a = resolveInteract(s, rt, 20, 15)
  assert.equal(performAction(s, rt, a, { i: 20, j: 15, slot: 0, rng }).ok, false)
  s.inventory.slots = keep
  assert.ok(performAction(s, rt, a, { i: 20, j: 15, slot: 0, rng }).ok)
  assert.ok(countItem(s.inventory, 'strawberry') >= 1)
})

test('Hofhelfer: Spielstand speichert Futter und Inhalt, kaputte Werte werden repariert', () => {
  const { s, rt } = farm()
  const { o: t } = place(s, rt, 'trough', 19, 14)
  const { o: c } = place(s, rt, 'collector', 21, 14)
  t.feed = 12
  c.store = { egg: 3, milk: 1 }
  c.xp = 12
  const back = loadSave(serialize(s, {})).state
  assert.equal(back.objects.find((x) => x.uid === t.uid).feed, 12)
  assert.deepEqual(back.objects.find((x) => x.uid === c.uid).store, { egg: 3, milk: 1 })

  const raw = serialize(s, {})
  raw.objects.find((x) => x.uid === t.uid).feed = 99999
  raw.objects.find((x) => x.uid === c.uid).store = { egg: 9999, gold: 5 }
  const fixed = loadSave(raw).state
  assert.equal(fixed.objects.find((x) => x.uid === t.uid).feed, HELPERS.trough.capacity)
  assert.deepEqual(fixed.objects.find((x) => x.uid === c.uid).store, {
    egg: HELPERS.collector.capacity,
  })
})
