// Anmeldung von OMGO PETS beim gemeinsamen ArcadeStore (reine Daten, ohne Vue – auch für Tests).
import { ALL_ITEMS, CASES } from './items.js'

export const GAME_ID = 'omgo-pets'

export const PETS_GAME = {
  id: GAME_ID,
  name: 'OMGO PETS',
  items: ALL_ITEMS,
  // Ausrüstung liegt je Haustier im Pet-State (meta/petStore.js), daher keine Store-Slots
  slots: [],
  slotOf: (item) => item.slot ?? null,
  cases: CASES,
  stats: { feeds: 0, pets: 0, plays: 0, tricks: 0, treatsCaught: 0, bestCatch: 0, petsUnlocked: 0 },
  historyLimit: 10,
}

// Tricks: werden mit steigender Bindung freigeschaltet (bond-Wert 0…100)
export const TRICKS = [
  { id: 'wag', name: 'Schwanzwedeln', icon: 'mdi-waves', bond: 0 },
  { id: 'spin', name: 'Drehen', icon: 'mdi-rotate-360', bond: 0 },
  { id: 'jump', name: 'Springen', icon: 'mdi-arrow-up-bold', bond: 8 },
  { id: 'wave', name: 'Winken', icon: 'mdi-hand-wave', bond: 20 },
  { id: 'roll', name: 'Auf den Rücken', icon: 'mdi-rotate-orbit', bond: 35 },
]

// Kleine Credit-Belohnung für das Minispiel "Leckerli fangen" (gedeckelt, damit PETS keine Credit-Farm wird)
export const CATCH_GAME = { duration: 40, creditsPerTreat: 1, dailyCreditCap: 80 }

// Kostenloser Snack-Nachschub, damit niemand ohne Credits sein Tier nicht füttern kann
export const FREE_SNACK = { food: 'fish-snack', amount: 3, cooldownMs: 4 * 60 * 60 * 1000, maxStock: 6 }

// Startausstattung bei der Adoption
export const STARTER_KIT = [
  { item: 'fish-snack', amount: 5 },
  { item: 'voxel-worm', amount: 3 },
  { item: 'bubble-treat', amount: 1 },
]
