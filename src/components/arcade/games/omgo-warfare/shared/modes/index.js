// Spielmodi. Ein Modus legt fest, wie gepunktet wird, wann eine Runde endet und wie die Rangliste
// sortiert wird. Weitere Modi (Team Deathmatch, Gun Game) bekommen eine eigene Datei mit derselben
// Schnittstelle und einen Eintrag in GAME_MODES sowie in MODES (config.js).
import { ffa } from './ffa.js'

export const GAME_MODES = { ffa }

export const getMode = (id) => GAME_MODES[id] ?? ffa
