// Tests für OMGO FARM: Felder, Wachstum, Inventar, Wirtschaft, Tiere, Spielstand und die Anbindung an den
// gemeinsamen ArcadeStore (Credits nur über Meilensteine/Tagesaufgaben, Tageslimit, keine Doppelauszahlung).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useArcadeStore } from '../../src/stores/arcade.js'
import {
  createMemoryAdapter,
  setArcadeAdapter,
} from '../../src/components/arcade/core/persistence.js'
import {
  useFarmStore,
  setFarmAdapter,
} from '../../src/components/arcade/games/omgo-farm/meta/farmStore.js'
import {
  CROPS,
  CROP_LIST,
  stageOf,
  isRipe,
} from '../../src/components/arcade/games/omgo-farm/shared/crops.js'
import { ITEMS } from '../../src/components/arcade/games/omgo-farm/shared/items.js'
import { OBJECTS } from '../../src/components/arcade/games/omgo-farm/shared/objects.js'
import {
  createFarmState,
  createRuntime,
  rebuildRuntime,
  resolveAction,
  performAction,
  advanceDay,
  tickTime,
  weatherAt,
  canPlace,
  placeBuilding,
  soilAt,
  objectAt,
} from '../../src/components/arcade/games/omgo-farm/shared/farm.js'
import {
  createInventory,
  addItem,
  removeItem,
  moveSlot,
  quickMove,
  countItem,
} from '../../src/components/arcade/games/omgo-farm/shared/inventory.js'
import {
  buyItem,
  sellSlot,
  upgradeTool,
  buyExpansion,
  buyAnimal,
  buildingStatus,
  BUILDINGS,
  pay,
} from '../../src/components/arcade/games/omgo-farm/shared/economy.js'
import {
  feedAnimal,
  collectProduct,
  petAnimal,
} from '../../src/components/arcade/games/omgo-farm/shared/animals.js'
import { serialize, loadSave } from '../../src/components/arcade/games/omgo-farm/shared/save.js'
import {
  creditsAllowed,
  dateKey,
  trackProgress,
} from '../../src/components/arcade/games/omgo-farm/shared/goals.js'
import {
  CREDITS,
  TIME,
  GAME_ID,
} from '../../src/components/arcade/games/omgo-farm/shared/config.js'
import { createRng } from '../../src/components/arcade/games/omgo-farm/shared/rng.js'
import { xpForLevel } from '../../src/components/arcade/games/omgo-farm/shared/levels.js'
import {
  startupKeys,
  objectModelKey,
} from '../../src/components/arcade/games/omgo-farm/assets/index.js'

const fixedRng = () => 0.5
function farm(seed = 42) {
  const s = createFarmState(seed)
  return { s, rt: createRuntime(s) }
}
/** Feld frei machen (für Tests mit fester Lage) */
function clear(s, rt, i, j) {
  const o = objectAt(rt, i, j)
  if (o) {
    s.objects.splice(s.objects.indexOf(o), 1)
    rebuildRuntime(s, rt)
  }
}
const act = (s, rt, item, i, j, extra = {}) => {
  const a = resolveAction(s, rt, { item, i, j, facing: [0, 1] })
  return { a, res: performAction(s, rt, a, { i, j, slot: s.selected, rng: fixedRng, ...extra }) }
}

// ---------- Daten ----------

test('Kataloge: eindeutige IDs, Saatgut + Ernte je Pflanze, Modelle für alle Objekte', () => {
  for (const c of CROP_LIST) {
    assert.ok(ITEMS[`seed-${c.id}`], `Saatgut für ${c.id}`)
    assert.ok(ITEMS[c.id], `Ernte für ${c.id}`)
  }
  const keys = new Set(startupKeys())
  for (const [type, def] of Object.entries(OBJECTS))
    for (let v = 0; v < (def.variants ?? 1); v++)
      assert.ok(keys.has(objectModelKey(type, v)), `${type}:${v}`)
  for (const it of Object.values(ITEMS)) assert.ok(keys.has(it.icon), `Icon ${it.icon}`)
})

test('Wachstumsstadien: Keimling → reif, Tag vor der Reife ist "fast reif"', () => {
  assert.equal(stageOf('carrot', 0), 0)
  assert.equal(stageOf('carrot', 2), 3)
  assert.equal(stageOf('carrot', 3), 4)
  for (const c of CROP_LIST.filter((c) => c.days >= 5)) {
    const seen = new Set()
    for (let g = 0; g <= c.days; g++) seen.add(stageOf(c.id, g))
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4], c.id)
  }
})

// ---------- Feld-Kreislauf ----------

test('Hacken → Pflanzen → Gießen → Schlafen → Ernten', () => {
  const { s, rt } = farm()
  clear(s, rt, 15, 13)
  s.selected = s.inventory.slots.findIndex((x) => x?.id === 'hoe')
  let { a, res } = act(s, rt, 'hoe', 15, 13)
  assert.equal(a.kind, 'till')
  assert.ok(res.ok && soilAt(s, 15, 13))
  s.selected = s.inventory.slots.findIndex((x) => x?.id === 'seed-carrot')
  const seeds = countItem(s.inventory, 'seed-carrot')
  ;({ res } = act(s, rt, 'seed-carrot', 15, 13))
  assert.ok(res.ok)
  assert.equal(countItem(s.inventory, 'seed-carrot'), seeds - 1)
  // ohne Wasser kein Wachstum
  s.weatherPlan = [[0, 'sunny']]
  advanceDay(s, rt, createRng(1))
  s.weatherPlan = [[0, 'sunny']]
  for (const x of Object.values(s.soil)) x.w = 0
  assert.equal(soilAt(s, 15, 13).crop.g, 0)
  for (let d = 0; d < CROPS.carrot.days; d++) {
    ;({ res } = act(s, rt, 'can', 15, 13))
    assert.ok(res.ok, 'gießen')
    advanceDay(s, rt, createRng(d + 5))
  }
  assert.ok(isRipe('carrot', soilAt(s, 15, 13).crop.g))
  ;({ a, res } = act(s, rt, 'axe', 15, 13))
  assert.equal(a.kind, 'harvest', 'reife Pflanzen werden mit jedem Gegenstand geerntet')
  assert.ok(res.ok)
  assert.ok(countItem(s.inventory, 'carrot') >= 1)
  assert.equal(soilAt(s, 15, 13).crop, null)
  assert.ok(s.stats.harvested >= 1)
})

test('Mehrfach erntbar: Erdbeeren wachsen nach der Ernte nach', () => {
  const { s, rt } = farm()
  s.soil[9 * 36 + 13].crop = { id: 'strawberry', g: CROPS.strawberry.days, h: 0 }
  const { res } = act(s, rt, null, 13, 9)
  assert.ok(res.ok)
  const crop = soilAt(s, 13, 9).crop
  assert.equal(crop.g, CROPS.strawberry.days - CROPS.strawberry.regrow)
  assert.equal(crop.h, 1)
})

test('Gießkanne: leer → auffüllen am Teich; Regen bewässert alle Beete', () => {
  const { s, rt } = farm()
  s.tools.water = 0
  let r = act(s, rt, 'can', 13, 10)
  assert.equal(r.a.kind, 'empty')
  r = act(s, rt, 'can', 8, 15) // Teichmitte
  assert.equal(r.a.kind, 'refill')
  assert.equal(s.tools.water, 24)
  s.time = TIME.dayStart
  s.weatherPlan = [
    [0, 'sunny'],
    [TIME.dayStart + 30, 'rain'],
  ]
  for (const x of Object.values(s.soil)) x.w = 0
  const out = tickTime(s, 40)
  assert.ok(out.rainStarted)
  assert.equal(weatherAt(s), 'rain')
  assert.ok(Object.values(s.soil).every((x) => x.w === 1))
})

test('Axt fällt Bäume in mehreren Schlägen, Stumpf bleibt, Holz landet im Inventar', () => {
  const { s, rt } = farm()
  const tree = s.objects.find((o) => o.type === 'tree-oak')
  let hits = 0
  let res
  do {
    res = act(s, rt, 'axe', tree.i, tree.j).res
    hits++
  } while (rt.byUid.get(tree.uid) && hits < 20)
  assert.equal(hits, OBJECTS['tree-oak'].hp)
  assert.equal(objectAt(rt, tree.i, tree.j)?.type, 'stump')
  assert.ok(countItem(s.inventory, 'wood') >= 4)
  assert.equal(s.stats.felled, 1)
  assert.ok(res.events.some((e) => e.type === 'fell'))
})

test('Zeit: bei 2:00 ist der Tag zu Ende, Schlafen startet um 6:00 und würfelt Wetter', () => {
  const { s, rt } = farm()
  s.time = TIME.dayEnd - 5
  assert.ok(tickTime(s, 10).exhausted)
  const day = s.day
  advanceDay(s, rt)
  assert.equal(s.day, day + 1)
  assert.equal(s.time, TIME.dayStart)
  assert.ok(['sunny', 'cloudy', 'rain'].includes(weatherAt(s)))
  assert.equal(s.goals.daily.day, s.day)
})

// ---------- Inventar ----------

test('Inventar: stapeln, entfernen, ziehen, teilen, schnell verschieben', () => {
  const inv = createInventory(12)
  assert.equal(addItem(inv, 'carrot', 150), 0)
  assert.equal(inv.slots[0].n, 99)
  assert.equal(inv.slots[1].n, 51)
  assert.equal(addItem(inv, 'hoe', 1), 0)
  assert.ok(removeItem(inv, 'carrot', 60))
  assert.equal(countItem(inv, 'carrot'), 90)
  assert.ok(!removeItem(inv, 'carrot', 500))
  const hoeAt = inv.slots.findIndex((x) => x?.id === 'hoe')
  assert.ok(moveSlot(inv, hoeAt, 11))
  assert.equal(inv.slots[11].id, 'hoe')
  const cAt = inv.slots.findIndex((x) => x?.id === 'carrot')
  assert.ok(moveSlot(inv, cAt, 10, 5)) // Teilstapel
  assert.equal(inv.slots[10].n, 5)
  assert.ok(quickMove(inv, 11)) // Rucksack → Hotbar
  assert.ok(inv.slots.slice(0, 9).some((x) => x?.id === 'hoe'))
})

// ---------- Wirtschaft ----------

test('Shop: kaufen, verkaufen, Upgrades, Grundstück, Gebäude', () => {
  const { s, rt } = farm()
  s.coins = 10000
  assert.ok(buyItem(s, 'seed-pumpkin', 3).ok)
  assert.equal(s.coins, 10000 - 3 * CROPS.pumpkin.seed)
  addItem(s.inventory, 'pumpkin', 2)
  const at = s.inventory.slots.findIndex((x) => x?.id === 'pumpkin')
  const before = s.coins
  const r = sellSlot(s, at)
  assert.ok(r.ok)
  assert.equal(s.coins, before + 2 * CROPS.pumpkin.sell)
  assert.equal(s.stats.coinsEarned, 2 * CROPS.pumpkin.sell)
  assert.ok(
    !sellSlot(
      s,
      s.inventory.slots.findIndex((x) => x?.id === 'hoe'),
    ).ok,
    'Werkzeuge sind unverkäuflich',
  )
  addItem(s.inventory, 'stone', 50)
  assert.ok(upgradeTool(s, 'can').ok)
  assert.equal(s.tools.can, 2)
  assert.equal(s.tools.water, 45)
  // Grundstücke und Gebäude sind an das Farm-Level gebunden
  addItem(s.inventory, 'wood', 99)
  assert.ok(!buyExpansion(s, 'east').ok, 'Ostwiese erst ab Level 4')
  assert.equal(buildingStatus(s, 'coop').locked, true, 'Hühnerstall erst ab Level 3')
  s.xp = xpForLevel(10)
  assert.ok(buyExpansion(s, 'east').ok)
  assert.ok(!buyExpansion(s, 'east').ok)
  // Gebäude
  assert.ok(buildingStatus(s, 'coop').ok)
  assert.ok(pay(s, BUILDINGS.coop.cost))
  let spot = null
  for (let j = 3; j < 19 && !spot; j++)
    for (let i = 3; i < 20 && !spot; i++) if (canPlace(s, rt, 'coop', i, j)) spot = [i, j]
  assert.ok(spot, 'freier Bauplatz')
  assert.ok(placeBuilding(s, rt, 'coop', ...spot))
  assert.equal(buildingStatus(s, 'coop').built, true)
  assert.ok(!canPlace(s, rt, 'well', spot[0], spot[1]), 'kein Bauen auf Gebäuden')
})

// ---------- Tiere ----------

test('Tiere: nur mit Stall, füttern → Produkt am nächsten Morgen, Schafe alle 2 Tage', () => {
  const { s, rt } = farm()
  s.coins = 99999
  assert.ok(!buyAnimal(s, 'chicken').ok)
  addItem(s.inventory, 'wood', 99)
  addItem(s.inventory, 'stone', 99)
  let spot = null
  for (let j = 3; j < 19 && !spot; j++)
    for (let i = 3; i < 20 && !spot; i++) if (canPlace(s, rt, 'barn', i, j)) spot = [i, j]
  placeBuilding(s, rt, 'barn', ...spot)
  for (let j = 3; j < 19 && !spot?.coop; j++)
    for (let i = 3; i < 20; i++)
      if (canPlace(s, rt, 'coop', i, j)) {
        placeBuilding(s, rt, 'coop', i, j)
        spot.coop = true
        break
      }
  const hen = buyAnimal(s, 'chicken', 'Henni').animal
  const sheep = buyAnimal(s, 'sheep', 'Wolke').animal
  assert.ok(hen && sheep)
  addItem(s.inventory, 'hay', 10)
  assert.ok(feedAnimal(s, hen).ok)
  assert.ok(!feedAnimal(s, hen).ok, 'nur einmal pro Tag')
  feedAnimal(s, sheep)
  assert.ok(petAnimal(s, hen).ok)
  advanceDay(s, rt)
  assert.ok(hen.product)
  assert.ok(!sheep.product)
  const r = collectProduct(s, hen, () => 0.9)
  assert.ok(r.ok && countItem(s.inventory, 'egg') === 1)
  feedAnimal(s, sheep)
  advanceDay(s, rt)
  assert.ok(sheep.product)
})

// ---------- Spielstand ----------

test('Spielstand: speichern/laden verlustfrei, kaputte Daten werden repariert', () => {
  const { s, rt } = farm(7)
  act(s, rt, 'can', 13, 9)
  s.coins = 1234
  s.regions.east = true
  advanceDay(s, rt)
  const json = JSON.parse(JSON.stringify(serialize(s, { quality: 'low' })))
  const back = loadSave(json)
  assert.equal(back.state.coins, 1234)
  assert.equal(back.state.day, s.day)
  assert.deepEqual(back.state.soil, s.soil)
  assert.equal(back.state.objects.length, s.objects.length)
  assert.ok(back.state.regions.east)
  assert.equal(back.settings.quality, 'low')
  // kaputt
  const broken = {
    ...json,
    coins: -50,
    day: 'x',
    inventory: {
      slots: [
        { id: 'nope', n: 3 },
        { id: 'carrot', n: 999 },
      ],
    },
    objects: [{ uid: 1, type: 'unknown', i: 2, j: 2 }],
    animals: [{ kind: 'dragon' }],
  }
  const fixed = loadSave(broken)
  assert.equal(fixed.state.coins, 0)
  assert.equal(fixed.state.day, 1)
  assert.equal(fixed.state.inventory.slots[0], null)
  assert.equal(fixed.state.inventory.slots[1].n, 99)
  assert.ok(
    fixed.state.objects.some((o) => o.type === 'house'),
    'Farmhaus wird ergänzt',
  )
  assert.equal(fixed.state.animals.length, 0)
  assert.equal(loadSave(null), null)
  assert.equal(loadSave({ version: 999 }), null)
})

// ---------- Credits ----------

test('Credit-Limit pro Kalendertag', () => {
  const today = dateKey()
  assert.equal(creditsAllowed({ day: today, amount: 0 }, 5), 5)
  assert.equal(creditsAllowed({ day: today, amount: CREDITS.dailyCap - 2 }, 5), 2)
  assert.equal(creditsAllowed({ day: today, amount: CREDITS.dailyCap }, 5), 0)
  assert.equal(creditsAllowed({ day: 19990101, amount: 999 }, 5), 5, 'neuer Tag = neues Limit')
})

let arcadeAdapter
let farmAdapter
function stores(farmData = null) {
  arcadeAdapter = createMemoryAdapter()
  farmAdapter = createMemoryAdapter(farmData)
  setArcadeAdapter(arcadeAdapter)
  setFarmAdapter(farmAdapter)
  setActivePinia(createPinia())
  const arcade = useArcadeStore()
  const store = useFarmStore()
  store.load()
  return { arcade, store }
}
beforeEach(() => stores())

test('Store: neuer Hof wird angelegt und gespeichert, Laden stellt ihn wieder her', () => {
  const { store } = stores()
  assert.ok(store.isNew)
  store.state.coins = 777
  store.save()
  const saved = farmAdapter.data
  const { store: again } = stores(saved)
  assert.ok(!again.isNew)
  assert.equal(again.state.coins, 777)
})

test('Store: Meilensteine zahlen globale Credits genau einmal (auch nach neuer Farm)', () => {
  const { arcade, store } = stores()
  const c0 = arcade.credits
  store.state.stats.harvested = 1
  store.checkMilestones()
  const c1 = arcade.credits
  assert.equal(c1 - c0, 10)
  store.checkMilestones()
  assert.equal(arcade.credits, c1, 'kein zweites Mal')
  store.resetFarm()
  store.state.stats.harvested = 1
  store.checkMilestones()
  assert.equal(arcade.credits, c1, 'neue Farm zahlt bereits ausgezahlte Meilensteine nicht erneut')
  assert.ok(arcade.transactions.every((t) => t.gameId === GAME_ID))
})

test('Store: Tagesaufgaben geben Credits bis zum Tageslimit, danach nur Taler', () => {
  const { arcade, store } = stores()
  const per = CREDITS.taskReward
  let paid = 0
  for (let k = 0; k < 20; k++) {
    const coins = store.state.coins
    const before = arcade.credits
    store.completeTask({ type: 'water', n: 5, p: 5, done: true })
    paid += arcade.credits - before
    assert.ok(store.state.coins > coins, 'Taler gibt es immer')
  }
  assert.equal(paid, Math.floor(CREDITS.dailyCap / per) * per)
  assert.equal(arcade.gameStats(GAME_ID).creditsToday, paid)
})

test('Tagesaufgaben zählen echten Fortschritt', () => {
  const { s } = farm()
  s.goals.daily = { day: s.day, tasks: [{ type: 'harvest', n: 3, p: 0, done: false }] }
  const ev = []
  trackProgress(s, 'harvest', 2, ev)
  assert.equal(ev.length, 0)
  trackProgress(s, 'harvest', 2, ev)
  assert.equal(ev[0].type, 'task')
  assert.ok(s.goals.daily.tasks[0].done)
})

// ---------- Weiterverarbeitung ----------

test('Geräte: kaufen, platzieren, befüllen, über Nacht verarbeiten, abholen, speichern', async () => {
  const { RECIPES, MACHINES, startJob, cancelJob, maxBatches } =
    await import('../../src/components/arcade/games/omgo-farm/shared/processing.js')
  const { buyMachine, sellAllProduce } =
    await import('../../src/components/arcade/games/omgo-farm/shared/economy.js')
  // Jedes Rezept gehört zu einem Gerät und liefert ein verkäufliches Hofprodukt mit Modell
  const keys = new Set(startupKeys())
  for (const r of Object.values(RECIPES)) {
    assert.ok(MACHINES[r.machine], r.machine)
    assert.equal(ITEMS[r.out].cat, 'artisan')
    assert.ok(keys.has(ITEMS[r.out].icon))
    const inValue = r.in.reduce((sum, [id, k]) => sum + ITEMS[id].sell * k, 0)
    assert.ok(ITEMS[r.out].sell > inValue, `${r.out} lohnt sich`)
  }

  const { s, rt } = farm()
  s.xp = xpForLevel(10)
  assert.equal(buyMachine(s, 'kettle').ok, false, 'ohne Holz/Stein nicht kaufbar')
  s.coins = 5000
  addItem(s.inventory, 'wood', 50)
  addItem(s.inventory, 'stone', 50)
  assert.ok(buyMachine(s, 'kettle').ok)
  assert.equal(s.coins, 5000 - MACHINES.kettle.cost.coins)
  assert.equal(countItem(s.inventory, 'kettle'), 1)

  // Platzieren wie Deko
  s.selected = s.inventory.slots.findIndex((x) => x?.id === 'kettle')
  let spot = null
  for (let j = 4; j < 20 && !spot; j++)
    for (let i = 4; i < 22 && !spot; i++) if (canPlace(s, rt, 'kettle', i, j)) spot = [i, j]
  assert.ok(spot)
  const [i, j] = spot
  const placed = act(s, rt, 'kettle', i, j)
  assert.equal(placed.a.kind, 'place')
  assert.ok(placed.res.ok)
  const machine = objectAt(rt, i, j)
  assert.equal(machine.type, 'kettle')
  assert.equal(countItem(s.inventory, 'kettle'), 0)

  // Interagieren öffnet das Gerät
  const { resolveInteract } =
    await import('../../src/components/arcade/games/omgo-farm/shared/farm.js')
  assert.equal(resolveInteract(s, rt, i, j).kind, 'machine')

  // Befüllen: 2 Portionen Marmelade = 6 Erdbeeren
  assert.equal(startJob(s, machine.uid, 'jam', 1).ok, false, 'ohne Erdbeeren')
  addItem(s.inventory, 'strawberry', 7)
  assert.equal(maxBatches(s, 'jam'), 2)
  assert.equal(startJob(s, machine.uid, 'cheese', 1).ok, false, 'falsches Gerät')
  assert.ok(startJob(s, machine.uid, 'jam', 2).ok)
  assert.equal(countItem(s.inventory, 'strawberry'), 1)
  assert.equal(startJob(s, machine.uid, 'jam', 1).ok, false, 'arbeitet schon')
  // arbeitendes Gerät lässt sich nicht aufheben
  assert.equal(resolveAction(s, rt, { item: 'pickaxe', i, j, facing: [0, 1] }).kind, 'none')

  // Abbrechen gibt Zutaten zurück, erneut starten
  assert.ok(cancelJob(s, machine.uid).ok)
  assert.equal(countItem(s.inventory, 'strawberry'), 7)
  assert.ok(startJob(s, machine.uid, 'jam', 2).ok)

  // Spielstand behält den Auftrag
  const loaded = loadSave(serialize(s, {}))
  assert.deepEqual(loaded.state.objects.find((o) => o.uid === machine.uid).job, machine.job)

  // Über Nacht fertig → abholen
  advanceDay(s, rt, createRng(3))
  rebuildRuntime(s, rt)
  const collect = resolveInteract(s, rt, i, j)
  assert.equal(collect.kind, 'machine-collect')
  const res = performAction(s, rt, collect, { i, j, slot: s.selected, rng: fixedRng })
  assert.ok(res.ok)
  assert.equal(countItem(s.inventory, 'jam'), 2)
  assert.equal(s.stats.crafted, 2)
  assert.equal(objectAt(rt, i, j).job, null)

  // leeres Gerät kann wieder aufgehoben werden, Hofprodukte werden mit "Alles verkaufen" verkauft
  assert.equal(resolveAction(s, rt, { item: 'pickaxe', i, j, facing: [0, 1] }).kind, 'pickup')
  const before = s.coins
  assert.ok(sellAllProduce(s).ok)
  assert.ok(s.coins >= before + 2 * ITEMS.jam.sell)

  // Kuchen braucht zwei Nächte
  assert.equal(RECIPES.pie.nights, 2)
})

test('Spielstand: ungültige Geräte-Aufträge werden verworfen', () => {
  const { s } = farm()
  s.objects.push({
    uid: 9999,
    type: 'oven',
    i: 30,
    j: 3,
    v: 0,
    rot: 0,
    hp: 0,
    job: { r: 'jam', n: 3, d: 1 },
  })
  s.objects.push({
    uid: 9998,
    type: 'mill',
    i: 31,
    j: 3,
    v: 0,
    rot: 0,
    hp: 0,
    job: { r: 'flour', n: 99, d: 7 },
  })
  const { state } = loadSave(serialize(s, {}))
  assert.equal(state.objects.find((o) => o.uid === 9999).job, null)
  assert.deepEqual(state.objects.find((o) => o.uid === 9998).job, { r: 'flour', n: 5, d: 1 })
})

test('Steinbruch: kaufen (Level + Höchstzahl), aufstellen, liefern, voll, ausbauen, speichern', async () => {
  const { buyHelper } =
    await import('../../src/components/arcade/games/omgo-farm/shared/economy.js')
  const { HELPERS, quarryLimit } =
    await import('../../src/components/arcade/games/omgo-farm/shared/helperInfo.js')
  const { emptyHelper, upgradeQuarry, quarryInfo } =
    await import('../../src/components/arcade/games/omgo-farm/shared/helpers.js')
  const { resolveInteract } =
    await import('../../src/components/arcade/games/omgo-farm/shared/farm.js')
  const { s, rt } = farm()
  s.coins = 20000
  addItem(s.inventory, 'wood', 99)

  // Level 1: noch gesperrt; Kauf kostet keinen Stein; Ausbaustufen gibt es nicht im Shop
  assert.equal(buyHelper(s, 'quarry').ok, false)
  s.xp = xpForLevel(2)
  assert.equal(HELPERS.quarry.cost.stone, 0)
  assert.ok(buyHelper(s, 'quarry').ok)
  assert.equal(buyHelper(s, 'quarry').ok, false, 'Level 2: höchstens einer')
  assert.equal(buyHelper(s, 'quarry-2').ok, false)
  assert.equal(quarryLimit(5), 2)

  // Aufstellen auf 2×2 Feldern
  s.selected = s.inventory.slots.findIndex((x) => x?.id === 'quarry')
  let spot = null
  for (let j = 4; j < 19 && !spot; j++)
    for (let i = 4; i < 22 && !spot; i++) if (canPlace(s, rt, 'quarry', i, j)) spot = [i, j]
  assert.ok(spot)
  const [i, j] = spot
  assert.ok(act(s, rt, 'quarry', i, j).res.ok)
  const q = objectAt(rt, i + 1, j + 1)
  assert.equal(q?.type, 'quarry', 'belegt alle vier Felder')
  assert.equal(resolveInteract(s, rt, i, j).kind, 'quarry')

  // Stufe 1: nach 3 Nächten 10 Stein, dann wieder 3 Nächte
  const night = () => {
    const ev = advanceDay(s, rt, createRng(5))
    rebuildRuntime(s, rt)
    return ev.find((e) => e.type === 'helpers')?.quarried ?? 0
  }
  assert.equal(night() + night(), 0)
  assert.equal(night(), 10)
  assert.equal(quarryInfo(s, q).days, 3)
  // voller Vorrat (20) pausiert und lässt sich nicht aufheben
  ;(night(), night(), night())
  assert.equal(quarryInfo(s, q).stored, 20)
  assert.ok(quarryInfo(s, q).full)
  assert.equal(night() + night() + night(), 0, 'voll: keine Lieferung')
  assert.equal(resolveAction(s, rt, { item: 'pickaxe', i, j, facing: [0, 1] }).kind, 'none')

  // Leeren: Stein ins Inventar, zählt nicht als Ernte; danach liefert er in der nächsten Nacht
  const stoneBefore = countItem(s.inventory, 'stone')
  const harvested = s.stats.harvested
  const res = emptyHelper(s, q)
  assert.ok(res.ok)
  assert.equal(countItem(s.inventory, 'stone'), stoneBefore + 20)
  assert.equal(s.stats.harvested, harvested)
  assert.ok(!res.events.some((e) => e.type === 'task' && e.task.type === 'harvest'))
  assert.equal(night(), 10, 'wartete schon – liefert sofort wieder')

  // Ausbau: Level-Sperre, dann Stufe 2 (Vorrat bleibt, Countdown höchstens 2)
  assert.equal(upgradeQuarry(s, q).ok, false)
  s.xp = xpForLevel(5)
  const coins = s.coins
  assert.ok(upgradeQuarry(s, q).ok)
  assert.equal(q.type, 'quarry-2')
  assert.equal(s.coins, coins - HELPERS['quarry-2'].cost.coins)
  assert.equal(quarryInfo(s, q).stored, 10)
  assert.ok(q.d <= 2)
  // Stufe 3 braucht Level 9 und 20 Stein
  s.xp = xpForLevel(9)
  removeItem(s.inventory, 'stone', countItem(s.inventory, 'stone'))
  assert.equal(upgradeQuarry(s, q).ok, false, 'ohne Stein')
  addItem(s.inventory, 'stone', 20)
  addItem(s.inventory, 'wood', 60)
  assert.ok(upgradeQuarry(s, q).ok)
  assert.equal(q.type, 'quarry-3')
  assert.equal(quarryInfo(s, q).next, null)
  assert.equal(upgradeQuarry(s, q).ok, false)

  // Höheres Level: weitere Steinbrüche (aufgestellte Ausbaustufen zählen mit)
  addItem(s.inventory, 'wood', 60)
  assert.ok(buyHelper(s, 'quarry').ok)
  assert.ok(buyHelper(s, 'quarry').ok)
  assert.equal(buyHelper(s, 'quarry').ok, false, 'Level 9: höchstens drei')

  // Spielstand: Stufe, Vorrat und Countdown bleiben; kaputte Werte werden begrenzt
  const loaded = loadSave(serialize(s, {})).state.objects.find((o) => o.uid === q.uid)
  assert.equal(loaded.type, 'quarry-3')
  assert.deepEqual(loaded.store, q.store)
  assert.equal(loaded.d, q.d)
  q.d = 99
  q.store = { stone: 500 }
  const fixed = loadSave(serialize(s, {})).state.objects.find((o) => o.uid === q.uid)
  assert.equal(fixed.d, HELPERS['quarry-3'].quarry.every)
  assert.equal(fixed.store.stone, HELPERS['quarry-3'].capacity)

  // Aufgehobener Steinbruch behält seine Stufe als Gegenstand
  emptyHelper(s, q)
  q.store = {}
  rebuildRuntime(s, rt)
  const pick = act(s, rt, 'pickaxe', i, j)
  assert.equal(pick.a.kind, 'pickup')
  assert.ok(pick.res.ok)
  assert.equal(countItem(s.inventory, 'quarry-3'), 1)
  assert.ok(ITEMS['quarry-3'].sell > ITEMS.quarry.sell)
})
