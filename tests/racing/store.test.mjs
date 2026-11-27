// OMGO RACING im gemeinsamen ArcadeStore: gemeinsame Credits, eigene Cosmetics, Cases über die zentrale Logik.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useArcadeStore } from '../../src/stores/arcade.js'
import { createMemoryAdapter, setArcadeAdapter } from '../../src/components/arcade/core/persistence.js'
import { lootChance } from '../../src/components/arcade/core/loot.js'
import { RACING_GAME, GAME_ID } from '../../src/components/arcade/games/omgo-racing/meta/game.js'
import { COSMETIC_BY_ID, CASES, resolveLook, cleanCosmetics } from '../../src/components/arcade/games/omgo-racing/shared/cosmetics.js'
import { CASES as WAR_CASES, SKINS } from '../../src/components/arcade/games/omgo-warfare/shared/skins.js'
import { WEAPON_ORDER } from '../../src/components/arcade/games/omgo-warfare/shared/config.js'
import { computeRaceRewards } from '../../src/components/arcade/games/omgo-racing/shared/rewards.js'

let store
beforeEach(() => {
  setArcadeAdapter(createMemoryAdapter({ credits: 5000, inventory: { 'omgo-warfare': { 'ar-midas': { count: 1, firstAt: 1 } } } }))
  setActivePinia(createPinia())
  store = useArcadeStore()
  store.registerGame({ id: 'omgo-warfare', items: SKINS, slotOf: (s) => s.weapon, slots: WEAPON_ORDER, cases: WAR_CASES })
  store.registerGame(RACING_GAME)
})

test('Racing-Cases sind gültig und nutzen die zentralen Drop-Tabellen', () => {
  assert.equal(store.casesOf(GAME_ID).length, 4)
  for (const c of CASES) {
    const sum = c.items.reduce((s, id) => s + lootChance(store.casesOf(GAME_ID).find((x) => x.id === c.id), id, COSMETIC_BY_ID), 0)
    assert.ok(Math.abs(sum - 1) < 1e-9)
  }
})

test('Credits sind spielübergreifend: in Racing verdient, in Warfare ausgegeben', () => {
  const before = store.credits
  store.earnCredits(500, { gameId: GAME_ID, reason: 'race' })
  assert.equal(store.credits, before + 500)
  const res = store.openCase('omgo-warfare', WAR_CASES[0].id)
  assert.ok(res.ok)
  assert.ok(store.gameStats(GAME_ID).creditsEarned >= 500)
})

test('Case öffnen landet im Racing-Inventar, Warfare-Inventar bleibt unberührt', () => {
  const res = store.openCase(GAME_ID, 'legendary')
  assert.ok(res.ok)
  assert.ok(['rare', 'epic', 'legendary'].includes(res.item.rarity))
  assert.ok(store.owns(GAME_ID, res.item.id))
  assert.ok(store.owns('omgo-warfare', 'ar-midas'))
  assert.ok(store.equip(GAME_ID, res.item.slot, res.item.id))
  assert.equal(store.equippedOf(GAME_ID)[res.item.slot], res.item.id)
  assert.equal(store.equip(GAME_ID, 'body', 'body-galaxy') && !store.owns(GAME_ID, 'body-galaxy'), false)
})

test('Zu wenig Credits: keine Abbuchung, kein Gegenstand', () => {
  store.spendCredits(store.credits)
  const res = store.openCase(GAME_ID, 'kart')
  assert.equal(res.ok, false)
  assert.equal(Object.keys(store.inventoryOf(GAME_ID)).length, 0)
})

test('Bestzeiten über recordSession min (nur fallend)', () => {
  store.recordSession(GAME_ID, { min: { 'best:valley': 95.2 } })
  store.recordSession(GAME_ID, { min: { 'best:valley': 99 } })
  store.recordSession(GAME_ID, { min: { 'best:valley': 91.5 } })
  assert.equal(store.gameStats(GAME_ID)['best:valley'], 91.5)
})

test('Cosmetics sind rein optisch und werden bereinigt', () => {
  const look = resolveLook({ body: 'body-gold', tires: 'nope' })
  assert.equal(look.body.paint, '#ffcf3a')
  assert.equal(look.tires.tread, 'block')
  assert.deepEqual(cleanCosmetics({ body: 'rims-gold', rims: 'rims-gold', x: 1 }), { rims: 'rims-gold' })
})

test('Belohnungen: Sieg > Platz 8, Einzelrennen ohne Gegner kaum Platzbonus', () => {
  const ctx = { mode: 'race', participants: 8, laps: 3, difficulty: 'normal' }
  const win = computeRaceRewards({ place: 1, finished: true }, ctx).total
  const last = computeRaceRewards({ place: 8, finished: true }, ctx).total
  assert.ok(win > last && last > 0)
  const solo = computeRaceRewards({ place: 1, finished: true }, { ...ctx, participants: 1 }).total
  assert.ok(solo < win)
})
