import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useArcadeStore } from '../../src/stores/arcade.js'
import { createMemoryAdapter, setArcadeAdapter } from '../../src/components/arcade/core/persistence.js'
import { DROP_TABLES, isValidOdds } from '../../src/components/arcade/core/rarities.js'
import { lootChance, rollLoot } from '../../src/components/arcade/core/loot.js'
import { CASES, SKINS, SKIN_BY_ID } from '../../src/components/arcade/games/omgo-warfare/shared/skins.js'
import { WEAPON_ORDER } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'

const WARFARE = { id: 'omgo-warfare', items: SKINS, slotOf: (s) => s.weapon, slots: WEAPON_ORDER, cases: CASES, stats: { kills: 0, bestKills: 0 } }
const KART = {
  id: 'omgo-kart',
  items: [
    { id: 'kart-red', rarity: 'common', slot: 'body' },
    { id: 'kart-gold', rarity: 'legendary', slot: 'body' },
    { id: 'wheel-neon', rarity: 'rare', slot: 'wheels' },
  ],
  slots: ['body', 'wheels'],
  cases: [{ id: 'garage', name: 'Garage', price: 100, dropTable: 'standard', items: ['kart-red', 'kart-gold', 'wheel-neon'] }],
}

let adapter
function freshStore(initial = null, legacy = {}) {
  adapter = createMemoryAdapter(initial, legacy)
  setArcadeAdapter(adapter)
  setActivePinia(createPinia())
  return useArcadeStore()
}

beforeEach(() => freshStore())

test('Drop-Tabellen sind gültig, Chancen der Cases summieren sich zu 1', () => {
  for (const odds of Object.values(DROP_TABLES)) assert.ok(isValidOdds(odds))
  for (const c of CASES) {
    const sum = c.items.reduce((s, id) => s + lootChance(c, id, SKIN_BY_ID), 0)
    assert.ok(Math.abs(sum - 1) < 1e-9, `${c.id}: ${sum}`)
  }
})

test('Ziehung folgt den Wahrscheinlichkeiten (Grenzwerte von random)', () => {
  const c = CASES.find((x) => x.id === 'prestige')
  assert.equal(rollLoot(c, SKIN_BY_ID, () => 0).rarity, 'rare')
  assert.equal(rollLoot(c, SKIN_BY_ID, () => 0.999999).rarity, 'legendary')
})

test('Credits: verdienen, ausgeben, keine negativen Stände, ungültige Beträge abgelehnt', () => {
  const s = freshStore()
  assert.equal(s.earnCredits(100, { gameId: 'omgo-dash' }).ok, true)
  assert.equal(s.spendCredits(150).ok, false)
  assert.equal(s.credits, 100)
  for (const bad of [-5, 1.5, NaN, Infinity, '10']) {
    assert.equal(s.earnCredits(bad).ok, false)
    assert.equal(s.spendCredits(bad).ok, false)
  }
  assert.equal(s.spendCredits(100).ok, true)
  assert.equal(s.credits, 0)
  assert.equal(s.stats.creditsEarned, 100)
  assert.equal(s.stats.creditsSpent, 100)
  assert.equal(s.transactions.length, 2)
})

test('Ein Konto für alle Spiele: in Warfare verdient, in Kart ausgegeben', () => {
  const s = freshStore()
  s.registerGame(WARFARE)
  s.registerGame(KART)
  s.earnCredits(150, { gameId: 'omgo-warfare' })
  const res = s.openCase('omgo-kart', 'garage', { random: () => 0 })
  assert.equal(res.ok, true)
  assert.equal(res.item.id, 'kart-red')
  assert.equal(s.credits, 50)
  assert.ok(s.owns('omgo-kart', 'kart-red'))
  assert.equal(s.owns('omgo-warfare', 'kart-red'), false)
  assert.equal(s.gameStats('omgo-warfare').creditsEarned, 150)
  assert.equal(s.gameStats('omgo-kart').creditsSpent, 100)
})

test('Case: zu wenig Credits ändert nichts; Duplikat wird vergütet', () => {
  const s = freshStore()
  s.registerGame(KART)
  assert.deepEqual(s.openCase('omgo-kart', 'garage'), { ok: false, error: 'Nicht genug Credits' })
  assert.equal(s.casesOf('omgo-kart').length, 1)
  s.earnCredits(200)
  s.openCase('omgo-kart', 'garage', { random: () => 0 })
  const dupe = s.openCase('omgo-kart', 'garage', { random: () => 0 })
  assert.equal(dupe.duplicate, true)
  assert.equal(dupe.refund, 30)
  assert.equal(s.credits, 30)
  assert.equal(s.itemCount('omgo-kart', 'kart-red'), 2)
  assert.equal(s.stats.creditsEarned, 200) // Vergütung zählt nicht als verdient
})

test('Ausrüsten nur mit eigenem Gegenstand im passenden Slot', () => {
  const s = freshStore()
  s.registerGame(KART)
  s.grantItem('omgo-kart', 'wheel-neon')
  assert.equal(s.equip('omgo-kart', 'body', 'wheel-neon'), false)
  assert.equal(s.equip('omgo-kart', 'body', 'kart-gold'), false)
  assert.equal(s.equip('omgo-kart', 'wheels', 'wheel-neon'), true)
  assert.deepEqual(s.equippedItems('omgo-kart'), { wheels: 'wheel-neon' })
})

test('Zufälliger Drop und Statistiken', () => {
  const s = freshStore()
  s.registerGame(KART)
  assert.equal(s.rollDrop('omgo-kart', { chance: 0.5, random: () => 0.9 }).item, null)
  assert.equal(s.rollDrop('omgo-kart', { random: () => 0 }).item.id, 'kart-red')
  s.recordSession('omgo-kart', { add: { races: 1 }, max: { bestLap: 42 }, history: { place: 1 } })
  s.recordSession('omgo-kart', { add: { races: 1 }, max: { bestLap: 30 } })
  assert.equal(s.gameStats('omgo-kart').races, 2)
  assert.equal(s.gameStats('omgo-kart').bestLap, 42)
  assert.equal(s.gameHistory('omgo-kart').length, 1)
  assert.equal(s.stats.sessionsPlayed, 2)
  assert.equal(s.stats.drops, 1)
})

test('Ungültige Case-Konfiguration wird beim Registrieren erkannt', () => {
  const s = freshStore()
  assert.throws(() => s.registerGame({ ...KART, cases: [{ ...KART.cases[0], odds: { common: 0.5 } }] }))
  assert.throws(() => s.registerGame({ ...KART, cases: [{ ...KART.cases[0], items: ['gibt-es-nicht'] }] }))
})

test('Speichern und Laden über den Adapter', async () => {
  const s = freshStore()
  s.registerGame(KART)
  s.earnCredits(500)
  s.grantItem('omgo-kart', 'kart-gold')
  s.equip('omgo-kart', 'body', 'kart-gold')
  await nextTick()
  const saved = adapter.data
  assert.equal(saved.credits, 500)

  const s2 = freshStore(saved)
  assert.equal(s2.credits, 500)
  assert.ok(s2.owns('omgo-kart', 'kart-gold'))
  s2.registerGame(KART)
  assert.equal(s2.equippedOf('omgo-kart').body, 'kart-gold')
})

test('Manipulierter Spielstand wird bereinigt', () => {
  const s = freshStore({ credits: -500, inventory: { 'omgo-kart': { 'kart-gold': { count: 'x' } } }, equipped: { 'omgo-kart': { body: 'wheel-neon' } } })
  assert.equal(s.credits, 0)
  s.registerGame(KART)
  assert.equal(s.itemCount('omgo-kart', 'kart-gold'), 1)
  assert.equal(s.equippedOf('omgo-kart').body, 'default') // nicht besessen / falscher Slot
})

test('Alter Warfare-Spielstand wird verlustfrei übernommen (genau einmal)', async () => {
  const legacy = {
    'omg-warfare-profile': {
      version: 1,
      credits: 1234,
      inventory: { 'ar-midas': { count: 2, firstAt: 1 }, 'smg-mint': { count: 1, firstAt: 2 } },
      equipped: { ar: 'ar-midas', smg: 'default', sniper: 'default', shotgun: 'default', pistol: 'default' },
      stats: { matches: 7, wins: 2, kills: 40, deaths: 20, bestKills: 15, creditsEarned: 2000, casesOpened: 3 },
      history: [{ at: 1, place: 1, kills: 15 }],
    },
  }
  const s = freshStore(null, legacy)
  assert.equal(s.credits, 1234)
  s.registerGame(WARFARE)
  assert.equal(s.itemCount('omgo-warfare', 'ar-midas'), 2)
  assert.equal(s.equippedOf('omgo-warfare').ar, 'ar-midas')
  assert.equal(s.gameStats('omgo-warfare').bestKills, 15)
  assert.equal(s.gameStats('omgo-warfare').matches, 7)
  assert.equal(s.stats.casesOpened, 3)
  assert.equal(s.gameHistory('omgo-warfare').length, 1)

  await nextTick()
  const s2 = freshStore(adapter.data, legacy)
  assert.equal(s2.credits, 1234) // nicht doppelt
})
