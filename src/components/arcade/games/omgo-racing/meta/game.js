// Anmeldung von OMGO RACING beim gemeinsamen ArcadeStore (reine Daten, ohne Vue – auch für Tests).
import { COSMETICS, CASES, SLOTS } from '../shared/cosmetics.js'

export const GAME_ID = 'omgo-racing'

export const RACING_GAME = {
  id: GAME_ID,
  name: 'OMGO RACING',
  items: COSMETICS,
  slotOf: (item) => item.slot,
  slots: SLOTS,
  defaultItem: 'default',
  cases: CASES,
  // Zähler je Spiel; Bestzeiten liegen als 'best:<strecke>' / 'lap:<strecke>' daneben (recordSession min)
  stats: { races: 0, wins: 0, podiums: 0, grandPrixWins: 0, timeTrials: 0, itemHits: 0, miniTurbos: 0 },
  historyLimit: 15,
}
