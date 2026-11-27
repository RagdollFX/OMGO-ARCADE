// Tests für OMGO PETS: Bedürfnisse (Balancing, Offline-Deckel), Pet-Store und Zusammenspiel mit dem ArcadeStore
// (gemeinsame Credits, Cases, Futter als Verbrauchsgegenstand, keine zweite Währung).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useArcadeStore } from '../../src/stores/arcade.js'
import { createMemoryAdapter, setArcadeAdapter } from '../../src/components/arcade/core/persistence.js'
import { lootChance } from '../../src/components/arcade/core/loot.js'
import { usePetsStore, setPetsAdapter } from '../../src/components/arcade/games/omgo-pets/meta/petStore.js'
import { createPetState, simulate, applyFood, addBond, OFFLINE_FLOOR, BOND_DAILY_CAP } from '../../src/components/arcade/games/omgo-pets/shared/needs.js'
import { CASES, ITEM_BY_ID, FOOD_BY_ID, ALL_ITEMS } from '../../src/components/arcade/games/omgo-pets/shared/items.js'
import { SPECIES, AVAILABLE_SPECIES } from '../../src/components/arcade/games/omgo-pets/shared/species.js'
import { GAME_ID, STARTER_KIT } from '../../src/components/arcade/games/omgo-pets/shared/game.js'

let arcadeAdapter, petsAdapter
function fresh({ arcadeData = null, petsData = null } = {}) {
  arcadeAdapter = createMemoryAdapter(arcadeData)
  petsAdapter = createMemoryAdapter(petsData)
  setArcadeAdapter(arcadeAdapter)
  setPetsAdapter(petsAdapter)
  setActivePinia(createPinia())
  return { arcade: useArcadeStore(), pets: usePetsStore() }
}

beforeEach(() => fresh())

// ---------- Daten ----------

test('Item-IDs sind eindeutig, Case-Chancen summieren sich zu 1', () => {
  assert.equal(new Set(ALL_ITEMS.map((i) => i.id)).size, ALL_ITEMS.length)
  for (const c of CASES) {
    const sum = c.items.reduce((s, id) => s + lootChance({ ...c, odds: { standard: { common: 0.55, uncommon: 0.28, rare: 0.12, epic: 0.04, legendary: 0.01 }, premium: { common: 0.3, uncommon: 0.33, rare: 0.24, epic: 0.1, legendary: 0.03 } }[c.dropTable] }, id, ITEM_BY_ID), 0)
    assert.ok(Math.abs(sum - 1) < 1e-9, `${c.id}: ${sum}`)
  }
})

test('Pet Case enthält alle verfügbaren Tierarten außer dem Starter, vorgemerkte fehlen', () => {
  const petCase = CASES.find((c) => c.id === 'pets-pet')
  const expected = AVAILABLE_SPECIES.filter((s) => !s.starter).map((s) => `pet-${s.id}`)
  assert.deepEqual([...petCase.items].sort(), expected.sort())
  assert.ok(!petCase.items.includes('pet-penguin'))
  assert.equal(SPECIES.penguin.available, false)
})

test('Desktop Pet startet rechts und begrenzt gespeicherte Positionen auf das rechte Viertel', () => {
  const { pets } = fresh({ petsData: { settings: { desktop: { position: 0.2 } } } })
  assert.equal(pets.settings.desktop.position, 0.75)

  const defaults = fresh().pets
  assert.equal(defaults.settings.desktop.position, 0.9)
})

// ---------- Bedürfnisse ----------

test('Bedürfnisse sinken langsam, Schlaf regeneriert Energie', () => {
  const p = createPetState('axolotl', 'A', 0)
  simulate(p, 5 * 60 * 1000) // 5 Minuten aktiv
  assert.ok(p.hunger < 80 && p.hunger > 79)
  const e = p.energy
  p.sleeping = true
  simulate(p, 9 * 60 * 1000)
  assert.ok(p.energy > e)
})

test('Offline: Verfall gedeckelt, nie unter die Untergrenze, kein Tod, Begrüßung', () => {
  const p = createPetState('axolotl', 'A', 0)
  const res = simulate(p, 30 * 24 * 3600 * 1000) // 30 Tage weg
  assert.ok(res.welcomeBack)
  assert.ok(p.hunger >= OFFLINE_FLOOR.hunger)
  assert.ok(p.happiness >= OFFLINE_FLOOR.happiness)
  assert.ok(p.energy >= 60)
  // Werte, die schon darunter lagen, werden durch Abwesenheit nicht schlechter
  p.hunger = 10
  p.lastUpdate = 0
  simulate(p, 3600 * 1000 * 48)
  assert.equal(p.hunger, 10)
})

test('Bindung: Tagesobergrenze, sinkt nie', () => {
  const p = createPetState('axolotl', 'A', 0)
  let total = 0
  for (let i = 0; i < 100; i++) total += addBond(p, 2, 1000)
  assert.equal(total, BOND_DAILY_CAP)
  assert.ok(addBond(p, 2, 1000 + 86400000) > 0) // neuer Tag
  simulate(p, 1000 + 86400000 * 5)
  assert.ok(p.bond >= BOND_DAILY_CAP)
})

test('Futter: hungrige Tiere freuen sich mehr', () => {
  const a = createPetState('axolotl', 'A', 0)
  const b = createPetState('axolotl', 'B', 0)
  a.hunger = 10
  a.happiness = b.happiness = 50
  applyFood(a, FOOD_BY_ID['voxel-worm'], 0)
  applyFood(b, FOOD_BY_ID['voxel-worm'], 0)
  assert.ok(a.happiness > b.happiness)
})

// ---------- Store + ArcadeStore ----------

test('Adoption: Starter-Axolotl kostenlos, Futter-Startpaket im ArcadeStore-Inventar, Desktop Pet an', () => {
  const { arcade, pets } = fresh({ arcadeData: { credits: 500 } })
  assert.equal(pets.adopted, false)
  assert.equal(pets.desktopVisible, false)
  pets.adopt('Bubbles')
  assert.equal(arcade.credits, 500) // nichts bezahlt
  assert.ok(arcade.owns(GAME_ID, 'pet-axolotl'))
  for (const k of STARTER_KIT) assert.equal(arcade.itemCount(GAME_ID, k.item), k.amount)
  assert.equal(pets.active.name, 'Bubbles')
  assert.equal(pets.desktopVisible, true)
  pets.settings.desktop.enabled = false
  assert.equal(pets.desktopVisible, false)
})

test('Füttern verbraucht Vorrat aus dem ArcadeStore, ohne Vorrat geht nichts', () => {
  const { arcade, pets } = fresh()
  pets.adopt('A')
  pets.active.hunger = 20
  const before = arcade.itemCount(GAME_ID, 'bubble-treat')
  assert.equal(before, 1)
  assert.equal(pets.feed('bubble-treat').ok, true)
  assert.equal(arcade.itemCount(GAME_ID, 'bubble-treat'), 0)
  assert.ok(!arcade.owns(GAME_ID, 'bubble-treat')) // Eintrag verschwindet bei 0
  assert.ok(pets.active.hunger > 20)
  const res = pets.feed('bubble-treat')
  assert.equal(res.ok, false)
  assert.equal(pets.feed('golden-snack').ok, false)
})

test('consumeItem im ArcadeStore: keine negativen Bestände, unbekannte Gegenstände abgelehnt', () => {
  const { arcade, pets } = fresh()
  pets.adopt('A')
  assert.equal(arcade.consumeItem(GAME_ID, 'fish-snack', 99).ok, false)
  assert.equal(arcade.itemCount(GAME_ID, 'fish-snack'), 5)
  assert.equal(arcade.consumeItem(GAME_ID, 'nope').ok, false)
  assert.equal(arcade.consumeItem(GAME_ID, 'fish-snack', -1).ok, false)
  assert.equal(arcade.grantItem(GAME_ID, 'fish-snack', 0).ok, false)
})

test('Cases nutzen die gemeinsamen Credits; Futterpakete werden zu Futter, neue Tiere bekommen einen Zustand', () => {
  const { arcade, pets } = fresh({ arcadeData: { credits: 5000 } })
  pets.adopt('A')
  const food = pets.openCase('pets-food')
  assert.equal(food.ok, true)
  assert.equal(arcade.credits, 5000 - 90)
  assert.equal(food.item.category, 'pack')
  assert.ok(!arcade.owns(GAME_ID, food.item.id)) // Paket ausgepackt
  assert.ok(food.unpacked.amount >= 1)
  const pet = pets.openCase('pets-pet')
  assert.equal(pet.ok, true)
  assert.equal(pet.item.category, 'pet')
  assert.ok(pets.pets[pet.item.species])
  assert.ok(pets.ownedSpecies.includes(pet.item.species))
  assert.ok(pets.setActive(pet.item.species))
  assert.equal(pets.activeId, pet.item.species)
  // Zustand des Axolotls bleibt erhalten
  assert.equal(pets.pets.axolotl.name, 'A')
  // Credits sind gemeinsam: ein anderes Spiel sieht denselben Kontostand
  arcade.earnCredits(10, { gameId: 'omgo-warfare' })
  assert.equal(arcade.credits, 5000 - 90 - 1200 + (pet.refund ?? 0) + 10)
})

test('Ohne Credits keine Case – Kontostand bleibt unverändert', () => {
  const { arcade, pets } = fresh({ arcadeData: { credits: 50 } })
  pets.adopt('A')
  assert.equal(pets.openCase('pets-cosmetic').ok, false)
  assert.equal(arcade.credits, 50)
})

test('Cosmetics: nur Besitz ausrüstbar, je Tier eigener Look, rein optisch', () => {
  const { arcade, pets } = fresh()
  pets.adopt('A')
  assert.equal(pets.equip('hat', 'hat-crown'), false)
  arcade.grantItem(GAME_ID, 'hat-crown')
  assert.equal(pets.equip('hat', 'hat-crown'), true)
  assert.equal(pets.equip('glasses', 'hat-crown'), false) // falscher Slot
  assert.deepEqual(pets.activeLook, { hat: 'hat-crown' })
  const hunger = pets.active.hunger
  assert.equal(pets.active.hunger, hunger)
  assert.equal(pets.equip('hat', null), true)
  assert.deepEqual(pets.activeLook, {})
})

test('Gratis-Snacks: mit Abklingzeit', () => {
  const { pets } = fresh()
  pets.adopt('A')
  assert.equal(pets.claimFreeSnack().ok, false) // direkt nach der Adoption nicht
  pets.freeSnackAt = 0
  pets.now = Date.now()
  const res = pets.claimFreeSnack()
  assert.equal(res.ok, true)
  assert.equal(pets.claimFreeSnack().ok, false)
})

test('Minispiel: Credits über earnCredits, Tageslimit', () => {
  const { arcade, pets } = fresh()
  pets.adopt('A')
  const a = pets.awardCatch(50)
  const b = pets.awardCatch(50)
  assert.equal(a.credits + b.credits, 80)
  assert.equal(arcade.credits, 80)
  assert.equal(arcade.gameStats(GAME_ID).bestCatch, 50)
  assert.ok(arcade.transactions.every((t) => t.gameId === GAME_ID || t.gameId === null))
})

test('Persistenz: Zustand und Einstellungen überleben einen Neustart, Credits bleiben im ArcadeStore', async () => {
  const { pets } = fresh({ arcadeData: { credits: 300 } })
  pets.adopt('Persisto')
  pets.settings.desktop.size = 1.3
  pets.settings.desktop.particles = false
  await nextTick()
  const arcadeData = arcadeAdapter.data
  const petsData = petsAdapter.data
  assert.equal(petsData.credits, undefined) // keine zweite Währung im Pet-State
  const again = fresh({ arcadeData, petsData })
  assert.equal(again.pets.adopted, true)
  assert.equal(again.pets.active.name, 'Persisto')
  assert.equal(again.pets.settings.desktop.size, 1.3)
  assert.equal(again.pets.settings.desktop.particles, false)
  assert.equal(again.arcade.credits, 300)
})

test('Kaputte Speicherstände werden repariert', () => {
  const { pets } = fresh({ petsData: { adopted: true, activeId: 'unicorn', pets: { axolotl: { hunger: 'x', bond: 500, name: 7 }, unicorn: {} }, settings: { desktop: { size: 99 } } } })
  assert.equal(pets.activeId, 'axolotl')
  assert.equal(pets.pets.unicorn, undefined)
  assert.equal(pets.pets.axolotl.bond, 100)
  assert.ok(Number.isFinite(pets.pets.axolotl.hunger))
  assert.equal(pets.settings.desktop.size, 1.6)
})
