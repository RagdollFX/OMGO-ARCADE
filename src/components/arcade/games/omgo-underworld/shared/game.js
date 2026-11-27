// Anmeldung von OMGO UNDERWORLD beim gemeinsamen ArcadeStore (reine Daten).
// Keine Cosmetics/Cases – der ArcadeStore führt Credits (Meilensteine) und die Statistiken für den Highscore.
import { GAME_ID } from './config.js'

export const UNDERWORLD_GAME = {
  id: GAME_ID,
  name: 'OMGO UNDERWORLD',
  items: [],
  slots: [],
  stats: { bestCash: 0, bestDay: 0, driven: 0 },
  historyLimit: 10,
}
