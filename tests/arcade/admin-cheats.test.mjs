// Admin-Cheats (src/components/arcade/core/admin.js) gegen die echten Stores der Spiele.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'

// Gast-Fortschritt landet im localStorage – hier ein Ersatz im Arbeitsspeicher (keine Server-Synchronisation)
const mem = new Map()
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
}

const { account, progressStorage } = await import('../../src/components/arcade/core/account.js')
const { createMemoryAdapter, setArcadeAdapter } = await import('../../src/components/arcade/core/persistence.js')
const { setFarmAdapter, useFarmStore } = await import('../../src/components/arcade/games/omgo-farm/meta/farmStore.js')
const { setPetsAdapter } = await import('../../src/components/arcade/games/omgo-pets/meta/petStore.js')
const { useArcadeStore } = await import('../../src/stores/arcade.js')
const { isAdmin, GLOBAL_ACTIONS, GAME_ACTIONS } = await import('../../src/components/arcade/core/admin.js')
const { games } = await import('../../src/components/arcade/games.js').catch(() => ({ games: null }))

const action = (list, id) => list.find((a) => a.id === id)
const game = (gameId, id) => action(GAME_ACTIONS[gameId], id)

beforeEach(() => {
  mem.clear()
  account.user = { id: null, username: 'Gast', guest: true }
  setArcadeAdapter(createMemoryAdapter())
  setFarmAdapter(createMemoryAdapter())
  setPetsAdapter(createMemoryAdapter())
  setActivePinia(createPinia())
})

test('isAdmin: nur angemeldete Accounts mit admin-Flag', () => {
  account.user = { id: 1, username: 'Ragdoll', admin: true }
  assert.equal(isAdmin(), true)
  account.user = { id: 2, username: 'Paddy' }
  assert.equal(isAdmin(), false)
  account.user = { id: null, username: 'Gast', guest: true, admin: true }
  assert.equal(isAdmin(), false)
  account.user = null
  assert.equal(isAdmin(), false)
})

test('Credits hinzufügen und setzen', async () => {
  const arcade = useArcadeStore()
  await action(GLOBAL_ACTIONS, 'credits-100k').run()
  assert.equal(arcade.credits, 100_000)
  await action(GLOBAL_ACTIONS, 'credits-set').run('2.500')
  assert.equal(arcade.credits, 2500)
  await action(GLOBAL_ACTIONS, 'credits-set').run('0')
  assert.equal(arcade.credits, 0)
  await action(GLOBAL_ACTIONS, 'credits-set').run('99999999999999')
  assert.equal(arcade.credits, 1_000_000_000, 'gedeckelt')
})

test('Alle Items in allen Spielen, zweiter Klick ändert nichts', async () => {
  const arcade = useArcadeStore()
  const msg = await action(GLOBAL_ACTIONS, 'all-items').run()
  assert.match(msg, /freigeschaltet/)
  for (const id of ['omgo-warfare', 'omgo-racing', 'omgo-crawler', 'omgo-pets']) {
    const def = arcade.getGame(id)
    assert.ok(def, id)
    const missing = def.items.filter((i) => i.category !== 'pack' && !arcade.owns(id, i.id))
    assert.deepEqual(missing.map((i) => i.id), [], id)
  }
  const before = JSON.stringify(arcade.inventory.racing)
  await action(GLOBAL_ACTIONS, 'all-items').run()
  assert.equal(JSON.stringify(arcade.inventory.racing), before)
})

test('Farm: Taler, Max-Level, Werkzeuge, Inventar auffüllen', async () => {
  const farm = useFarmStore()
  await game('omgo-farm', 'coins').run('5000')
  const coins = farm.state.coins
  assert.ok(coins >= 5000)
  await game('omgo-farm', 'level').run()
  const { levelOf, LEVEL_MAX } = await import('../../src/components/arcade/games/omgo-farm/shared/levels.js')
  assert.equal(levelOf(farm.state.xp), LEVEL_MAX)
  assert.ok(farm.state.coins > coins, 'Level-Boni ausgezahlt')
  await game('omgo-farm', 'tools').run()
  assert.equal(farm.state.tools.can, 3)
  assert.equal(farm.state.tools.water, 80)
  await game('omgo-farm', 'items').run()
  const filled = JSON.stringify(farm.state.inventory)
  await game('omgo-farm', 'items').run()
  assert.equal(JSON.stringify(farm.state.inventory), filled, 'auffüllen stapelt nicht immer weiter')
})

test('Pets: Tiere, Futter, Bedürfnisse', async () => {
  const { usePetsStore } = await import('../../src/components/arcade/games/omgo-pets/meta/petStore.js')
  const pets = usePetsStore()
  pets.adopt('Axel', { desktop: false })
  await game('omgo-pets', 'all').run()
  assert.ok(pets.ownedSpecies.length > 1)
  await game('omgo-pets', 'food').run()
  assert.ok(pets.totalFood >= 50)
  await game('omgo-pets', 'needs').run()
  for (const p of Object.values(pets.pets)) assert.equal(p.bond, 100)
})

test('Crawler: Freischaltungen, Sammlung, Rekord nur erhöhen', async () => {
  const arcade = useArcadeStore()
  const { ITEMS, ITEM_IDS, unlockedItems } = await import('../../src/components/arcade/games/omgo-crawler/items.js')
  await game('omgo-crawler', 'unlocks').run()
  assert.equal(unlockedItems(arcade.gameStats('omgo-crawler')).size, Object.keys(ITEMS).length)
  await game('omgo-crawler', 'collection').run()
  assert.equal(JSON.parse(progressStorage.getItem('omg-crawler-discovered')).length, ITEM_IDS.length)
  await game('omgo-crawler', 'record').run('500')
  await game('omgo-crawler', 'record').run('100')
  assert.equal(progressStorage.getItem('omg-crawler-best'), '500')
})

test('Zombies: alle Skins', async () => {
  const { loadSkins } = await import('../../src/components/arcade/games/omgo-zombies/records.js')
  const { SKINS } = await import('../../src/components/arcade/games/omgo-zombies/config.js')
  await game('omgo-zombies', 'skins').run()
  assert.equal(loadSkins().size, SKINS.length)
})

test('Jedes Spiel der Arcade hat Admin-Aktionen', { skip: !games && 'games.js lädt Bilder (nur im Bundler)' }, () => {
  for (const g of games) assert.ok(GAME_ACTIONS[g.id]?.length, g.id)
})

test('Zurücksetzen: jedes Spiel hat die Aktion, sie ist gefährlich und im laufenden Spiel gesperrt', () => {
  for (const [id, list] of Object.entries(GAME_ACTIONS)) {
    const r = action(list, 'reset')
    assert.ok(r, id)
    assert.equal(r.danger, true)
    assert.equal(r.notWhileRunning, true)
  }
})

test('Zurücksetzen: Crawler löscht Waffen, Statistiken, Rekord und Sammlung – Credits bleiben', async () => {
  const arcade = useArcadeStore()
  await action(GLOBAL_ACTIONS, 'credits-1k').run()
  await game('omgo-crawler', 'weapons').run()
  await game('omgo-crawler', 'unlocks').run()
  await game('omgo-crawler', 'collection').run()
  await game('omgo-crawler', 'record').run('500')
  // anderes Spiel darf nicht betroffen sein
  await game('omgo-racing', 'cosmetics').run()
  const racing = Object.keys(arcade.inventory['omgo-racing']).length

  await game('omgo-crawler', 'reset').run()
  assert.deepEqual(arcade.inventory['omgo-crawler'], {})
  assert.equal(arcade.gameStats('omgo-crawler').bossKills, 0)
  assert.equal(progressStorage.getItem('omg-crawler-best'), null)
  assert.equal(progressStorage.getItem('omg-crawler-discovered'), null)
  assert.equal(arcade.credits, 1000)
  assert.equal(Object.keys(arcade.inventory['omgo-racing']).length, racing)
})

test('Zurücksetzen: Farm, Pets, Zombies, Rekorde-Spiele', async () => {
  const arcade = useArcadeStore()
  const farm = useFarmStore()
  await game('omgo-farm', 'coins').run('5000')
  await game('omgo-farm', 'level').run()
  await game('omgo-farm', 'reset').run()
  assert.equal(farm.state.xp, 0)
  assert.ok(farm.state.coins < 5000)

  const { usePetsStore } = await import('../../src/components/arcade/games/omgo-pets/meta/petStore.js')
  const pets = usePetsStore()
  pets.adopt('Axel', { desktop: false })
  await game('omgo-pets', 'all').run()
  await game('omgo-pets', 'reset').run()
  assert.equal(pets.adopted, false)
  assert.deepEqual(pets.pets, {})
  assert.equal(pets.ownedSpecies.length, 0)

  const { loadSkins } = await import('../../src/components/arcade/games/omgo-zombies/records.js')
  await game('omgo-zombies', 'skins').run()
  await game('omgo-zombies', 'reset').run()
  assert.equal(loadSkins().size, 1)

  await game('omgo-dash', 'record').run('1234')
  await game('omgo-dash', 'reset').run()
  assert.equal(progressStorage.getItem('omg-run-best-endless'), null)
  assert.equal(arcade.getGame('omgo-dash'), null, 'Spiele ohne Katalog werden nicht angemeldet')
})
