// Tests für Farm-Level und Auftragsbrett von OMGO FARM: XP-Kurve, Level-Bonus, Freischaltungen,
// Aufträge (nur lieferbare Waren, Belohnung, Nachschub, Ablehnen), Spielstand und Credits mit Tageslimit.
import { test } from 'node:test'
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
  LEVEL_MAX,
  xpForLevel,
  levelOf,
  levelProgress,
  levelCoins,
  gainXp,
  estimateXp,
} from '../../src/components/arcade/games/omgo-farm/shared/levels.js'
import {
  ORDERS,
  CUSTOMERS,
  orderSlots,
  orderablePool,
  generateOrder,
  refreshOrders,
  deliverOrder,
  discardOrder,
  canDeliver,
  sanitizeOrders,
} from '../../src/components/arcade/games/omgo-farm/shared/orders.js'
import {
  unlocksAt,
  nextUnlock,
} from '../../src/components/arcade/games/omgo-farm/shared/unlocks.js'
import {
  createFarmState,
  createRuntime,
  resolveAction,
  performAction,
  advanceDay,
  tickTime,
  soilAt,
} from '../../src/components/arcade/games/omgo-farm/shared/farm.js'
import { CROPS } from '../../src/components/arcade/games/omgo-farm/shared/crops.js'
import { ITEMS } from '../../src/components/arcade/games/omgo-farm/shared/items.js'
import { addItem, countItem } from '../../src/components/arcade/games/omgo-farm/shared/inventory.js'
import {
  isAvailable,
  SHOP_ITEMS,
} from '../../src/components/arcade/games/omgo-farm/shared/economy.js'
import { serialize, loadSave } from '../../src/components/arcade/games/omgo-farm/shared/save.js'
import { createRng } from '../../src/components/arcade/games/omgo-farm/shared/rng.js'
import { CREDITS, GAME_ID } from '../../src/components/arcade/games/omgo-farm/shared/config.js'

function stores(farmData = null) {
  setArcadeAdapter(createMemoryAdapter())
  setFarmAdapter(createMemoryAdapter(farmData))
  setActivePinia(createPinia())
  const arcade = useArcadeStore()
  const store = useFarmStore()
  store.load()
  return { arcade, store }
}

/** Alle Waren eines Auftrags ins Inventar legen */
const fill = (s, order) => order.items.forEach(([id, n]) => addItem(s.inventory, id, n))
const L1_CROPS = Object.values(CROPS)
  .filter((c) => c.minLevel === 1)
  .map((c) => c.id)

// ---------- Level ----------

test('Level: XP-Kurve steigt, Fortschritt und Obergrenze stimmen', () => {
  assert.equal(xpForLevel(1), 0)
  assert.equal(xpForLevel(2), 40)
  assert.equal(xpForLevel(3), 100)
  for (let n = 2; n < LEVEL_MAX; n++)
    assert.ok(xpForLevel(n + 1) - xpForLevel(n) > xpForLevel(n) - xpForLevel(n - 1))
  assert.equal(levelOf(0), 1)
  assert.equal(levelOf(39), 1)
  assert.equal(levelOf(40), 2)
  assert.equal(levelOf(1e9), LEVEL_MAX)
  const p = levelProgress(70)
  assert.deepEqual([p.level, p.cur, p.need], [2, 30, 60])
  assert.equal(levelProgress(1e9).frac, 1)
})

test('Level: Aufstieg zahlt Taler-Bonus und meldet jedes Level einzeln', () => {
  const s = createFarmState(1)
  const coins = s.coins
  const events = gainXp(s, xpForLevel(4))
  assert.deepEqual(
    events.filter((e) => e.type === 'levelUp').map((e) => e.level),
    [2, 3, 4],
  )
  assert.equal(s.coins, coins + levelCoins(2) + levelCoins(3) + levelCoins(4))
  assert.deepEqual(gainXp(s, 0), [], 'ohne XP kein Event')
})

test('Level: Ernte gibt XP, Freischaltungen hängen am Level', () => {
  const s = createFarmState(5)
  const rt = createRuntime(s)
  // Startbeet mit reifer Karotte
  const k = Object.keys(s.soil).find((key) => s.soil[key].crop?.id === 'carrot')
  const i = Number(k) % 36
  const j = Math.floor(Number(k) / 36)
  soilAt(s, i, j).crop.g = CROPS.carrot.days
  const a = resolveAction(s, rt, { item: null, i, j, facing: [0, 1] })
  assert.equal(a.kind, 'harvest')
  assert.ok(performAction(s, rt, a, { i, j, rng: () => 0.5 }).ok)
  assert.equal(s.xp, CROPS.carrot.xp)

  const pumpkin = SHOP_ITEMS.seeds.find((e) => e.id === 'seed-pumpkin')
  assert.ok(!isAvailable(s, pumpkin), 'Kürbis nicht auf Level 1')
  s.xp = xpForLevel(CROPS.pumpkin.minLevel)
  assert.ok(isAvailable(s, pumpkin))

  // Jedes Level bis 10 schaltet etwas frei; Vorschau zeigt das nächste
  for (let l = 2; l <= 10; l++) assert.ok(unlocksAt(l).length, `Level ${l} schaltet etwas frei`)
  assert.ok(unlocksAt(5).some((u) => u.name === CROPS.pumpkin.name))
  assert.equal(nextUnlock(1).level, 2)
})

test('Level: alte Spielstände ohne XP bekommen eine Schätzung', () => {
  assert.equal(estimateXp({}), 0)
  const s = createFarmState(9)
  s.stats.harvested = 100
  s.stats.coinsEarned = 2000
  const raw = serialize(s, {})
  delete raw.xp
  delete raw.orders
  const back = loadSave(raw).state
  assert.equal(back.xp, estimateXp(s.stats))
  assert.ok(levelOf(back.xp) > 1)
  assert.equal(back.orders.slots.length, orderSlots(levelOf(back.xp)))
  assert.ok(back.orders.slots.every((o) => o.items))
})

// ---------- Aufträge ----------

test('Aufträge: neuer Hof hat volle Tafel mit lieferbaren Waren und lohnender Belohnung', () => {
  const s = createFarmState(3)
  assert.equal(s.orders.slots.length, ORDERS.minSlots)
  const who = new Set()
  for (const o of s.orders.slots) {
    assert.ok(o.items.length >= 1 && o.items.length <= 2)
    for (const [id, n] of o.items) {
      assert.ok(L1_CROPS.includes(id), `${id} ist auf Level 1 lieferbar`)
      assert.ok(n >= 1)
    }
    const value = o.items.reduce((sum, [id, n]) => sum + ITEMS[id].sell * n, 0)
    assert.ok(o.coins > value, 'Auftrag zahlt mehr als der Direktverkauf')
    assert.ok(o.xp > 0)
    assert.ok(o.credits >= CREDITS.orderMin && o.credits <= CREDITS.orderMax)
    assert.ok(CUSTOMERS.some((c) => c.id === o.who))
    who.add(o.who)
  }
  assert.equal(who.size, s.orders.slots.length, 'verschiedene Kunden am Brett')
})

test('Aufträge: Tierprodukte und Hofprodukte erst, wenn der Hof sie herstellen kann', () => {
  const s = createFarmState(4)
  assert.deepEqual(orderablePool(s).sort(), [...L1_CROPS].sort())
  s.xp = xpForLevel(10)
  s.animals.push({ id: 999, kind: 'chicken', home: 0 })
  let pool = orderablePool(s)
  assert.ok(pool.includes('egg') && !pool.includes('milk'))
  assert.ok(!pool.includes('bread'), 'Brot braucht Mühle und Ofen')
  s.objects.push({ uid: 900, type: 'mill', i: 0, j: 0 }, { uid: 901, type: 'oven', i: 1, j: 0 })
  pool = orderablePool(s)
  assert.ok(pool.includes('flour') && pool.includes('bread'))
  assert.ok(!pool.includes('pie') || pool.includes('pumpkin'))
  // Viele Aufträge würfeln: nie etwas außerhalb des Pools, Mengen gedeckelt
  const rng = createRng(77)
  for (let k = 0; k < 200; k++) {
    const o = generateOrder(s, rng)
    assert.ok(o.items.length <= 3)
    assert.equal(new Set(o.items.map(([id]) => id)).size, o.items.length, 'keine Doppelten')
    for (const [id, n] of o.items) {
      assert.ok(pool.includes(id), id)
      assert.ok(n <= (ITEMS[id].cat === 'artisan' ? 3 : 10))
    }
  }
})

test('Aufträge: liefern zahlt aus, Platz wartet kurz, dann kommt ein neuer Kunde', () => {
  const s = createFarmState(6)
  const order = s.orders.slots[0]
  assert.ok(!canDeliver(s, order))
  assert.equal(deliverOrder(s, 0).ok, false, 'ohne Waren nicht lieferbar')
  fill(s, order)
  const coins = s.coins
  s.goals.daily = { day: s.day, tasks: [{ type: 'order', n: 1, p: 0, done: false }] }
  const res = deliverOrder(s, 0)
  assert.ok(res.ok)
  assert.ok(s.coins >= coins + order.coins)
  assert.equal(s.xp, order.xp)
  assert.equal(s.stats.orders, 1)
  assert.equal(s.stats.coinsEarned, order.coins)
  for (const [id] of order.items) assert.equal(countItem(s.inventory, id), 0)
  assert.ok(
    res.events.some((e) => e.type === 'task'),
    'Tagesaufgabe "Aufträge" zählt',
  )
  assert.ok(s.orders.slots[0].wait > 0 && !s.orders.slots[0].items)

  // Nachschub nach der Wartezeit
  assert.equal(tickTime(s, ORDERS.deliverWait - 1).ordersChanged, false)
  assert.equal(tickTime(s, 2).ordersChanged, true)
  assert.ok(s.orders.slots[0].items)
  assert.notEqual(s.orders.slots[0].id, order.id)
})

test('Aufträge: ablehnen, neuer Morgen füllt alle Plätze, mehr Plätze mit höherem Level', () => {
  const s = createFarmState(8)
  const rt = createRuntime(s)
  assert.ok(discardOrder(s, 1).ok)
  assert.ok(!s.orders.slots[1].items)
  assert.equal(discardOrder(s, 1).ok, false)
  tickTime(s, ORDERS.discardWait - 5)
  assert.ok(!s.orders.slots[1].items, 'nach Ablehnung dauert es länger')
  advanceDay(s, rt)
  assert.ok(s.orders.slots.every((o) => o.items))

  assert.equal(orderSlots(1), 3)
  assert.equal(orderSlots(30), ORDERS.maxSlots)
  s.xp = xpForLevel(7)
  refreshOrders(s)
  assert.equal(s.orders.slots.length, orderSlots(7))
  assert.ok(s.orders.slots.every((o) => o.items))
})

test('Aufträge: Spielstand verlustfrei, kaputte Einträge werden repariert', () => {
  const s = createFarmState(11)
  s.xp = 123
  const back = loadSave(serialize(s, {})).state
  assert.equal(back.xp, 123)
  assert.deepEqual(back.orders, s.orders)

  const raw = serialize(s, {})
  raw.orders.slots[0] = { who: 'niemand', items: [['gold', 5]] }
  raw.orders.slots[1].credits = 9999
  raw.orders.slots[2].items = [['carrot', -3]]
  const fixed = loadSave(raw).state
  assert.ok(fixed.orders.slots[0].items, 'kaputter Platz wird neu besetzt')
  assert.equal(fixed.orders.slots[1].credits, CREDITS.orderMax)
  assert.ok(fixed.orders.slots[2].items.every(([id, n]) => ITEMS[id] && n >= 1))
  assert.equal(sanitizeOrders(null), null)
})

// ---------- Store & Credits ----------

test('Store: Auftrag liefern gibt Taler, XP und Credits – gemeinsames Tageslimit mit Aufgaben', () => {
  const { arcade, store } = stores()
  const s = store.state
  const ledger = () => arcade.gameStats(GAME_ID).creditsToday ?? 0
  s.goals.daily = null // nur Auftrags-Credits zählen (Lieferungen erledigen sonst auch Tagesaufgaben)
  for (let k = 0; k < 40; k++) {
    const slot = s.orders.slots.findIndex((o) => o.items)
    if (slot < 0) {
      tickTime(s, ORDERS.deliverWait + 1)
      continue
    }
    const order = s.orders.slots[slot]
    fill(s, order)
    const before = ledger()
    const coins = s.coins
    assert.ok(store.deliver(slot).ok)
    assert.ok(s.coins >= coins + order.coins, 'Taler gibt es immer')
    assert.ok(ledger() - before <= order.credits, 'höchstens die Credits des Auftrags')
    assert.ok(ledger() > before || ledger() === CREDITS.dailyCap, 'Credits bis zum Limit')
  }
  assert.equal(ledger(), CREDITS.dailyCap, 'Credits nur bis zum Tageslimit')
  // Tagesaufgaben bekommen danach keine Credits mehr (gemeinsames Limit)
  const before = arcade.credits
  store.completeTask({ type: 'water', n: 5, p: 5, done: true })
  assert.equal(arcade.credits, before)
  // Meilenstein "Erster Kunde" wurde ausgezahlt, Level-Up wird gefeiert
  assert.ok(s.goals.done.includes('first-order'))
  assert.ok(levelOf(s.xp) > 1)
  assert.ok(store.celebration?.level > 1)
  assert.ok(Array.isArray(store.celebration.unlocks))
})

test('Store: Ablehnen gibt keine Credits', () => {
  const { arcade, store } = stores()
  const before = arcade.credits
  assert.ok(store.discard(0).ok)
  assert.equal(arcade.credits, before)
  assert.equal(store.discard(0).ok, false)
})

// ---------- Beet-Limit ----------

test('Beete: Limit wächst mit dem Level, Unkraut lässt sich am Limit trotzdem jäten', async () => {
  const { bedLimit, bedCount } =
    await import('../../src/components/arcade/games/omgo-farm/shared/levels.js')
  const { BEDS } = await import('../../src/components/arcade/games/omgo-farm/shared/config.js')
  const { OBJECTS } = await import('../../src/components/arcade/games/omgo-farm/shared/objects.js')
  assert.equal(bedLimit(1), BEDS.start)
  assert.equal(bedLimit(2), BEDS.start + BEDS.perLevel)
  assert.equal(bedLimit(LEVEL_MAX), Math.min(BEDS.max, BEDS.start + BEDS.perLevel * 29))
  assert.ok(unlocksAt(2).some((u) => u.kind === 'beds'))

  const s = createFarmState(13)
  const rt = createRuntime(s)
  const start = bedCount(s)
  assert.ok(start < bedLimit(1), 'zum Start lassen sich noch Beete hacken')
  // Freie Wiesenfelder suchen und hacken, bis das Limit erreicht ist
  let tilled = 0
  let blocked = null
  for (let j = 12; j < 20 && !blocked; j++)
    for (let i = 14; i < 23 && !blocked; i++) {
      const a = resolveAction(s, rt, { item: 'hoe', i, j, facing: [0, 1] })
      if (a.kind === 'till') {
        assert.ok(performAction(s, rt, a, { i, j, rng: () => 0.5 }).ok)
        tilled++
      } else if (a.kind === 'none' && /Beet-Limit/.test(a.label)) blocked = a
    }
  assert.equal(bedCount(s), bedLimit(1))
  assert.equal(tilled, bedLimit(1) - start)
  assert.ok(blocked, 'am Limit gibt es einen Hinweis')
  assert.match(blocked.label, new RegExp(`ab Level 2 sind ${bedLimit(2)} Beete`))

  // Unkraut am Limit: wird gejätet statt zum Beet
  const weed = s.objects.find((o) => OBJECTS[o.type].kind === 'weed')
  if (weed) {
    const a = resolveAction(s, rt, { item: 'hoe', i: weed.i, j: weed.j, facing: [0, 1] })
    assert.equal(a.kind, 'clear')
  }
  // Nächstes Level: wieder Platz
  s.xp = xpForLevel(2)
  let more = false
  for (let j = 12; j < 20 && !more; j++)
    for (let i = 14; i < 23 && !more; i++)
      more = resolveAction(s, rt, { item: 'hoe', i, j, facing: [0, 1] }).kind === 'till'
  assert.ok(more)
})
