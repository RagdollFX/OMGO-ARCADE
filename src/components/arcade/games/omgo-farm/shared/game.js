// Anmeldung von OMGO FARM beim gemeinsamen ArcadeStore (reine Daten).
// OMGO FARM hat keine Cosmetics/Cases – der ArcadeStore führt nur Credits und Statistiken.
// Bereits ausgezahlte Meilensteine werden zusätzlich als Statistik "ms:<id>" vermerkt (überlebt eine neue Farm).
import { GAME_ID } from './config.js'

export const FARM_GAME = {
  id: GAME_ID,
  name: 'OMGO FARM',
  items: [],
  slots: [],
  stats: { bestDay: 0, harvested: 0, farmCoins: 0, creditsDay: 0, creditsToday: 0 },
  historyLimit: 10,
}
