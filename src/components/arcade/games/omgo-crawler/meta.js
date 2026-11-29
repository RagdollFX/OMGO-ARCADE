// OMGO CRAWLER: Anbindung an den gemeinsamen ArcadeStore (Credits, Inventar, Cases, Ausrüstung).
// Gegenstände sind die Nahkampfwaffen (Slot 'melee'); die Holzfälleraxt hat jeder (defaultItem).
// Cases werden mit Arcade-Credits bezahlt; Ziehung, Duplikat-Erstattung und Buchung übernimmt der Store.
import { CASES, DEFAULT_MELEE, GAME_ID, MELEE } from './config.js'

export const MELEE_SLOT = 'melee'

export const ITEMS = Object.values(MELEE)
  .filter((m) => m.id !== DEFAULT_MELEE)
  .map((m) => ({ id: m.id, name: m.name, rarity: m.rarity, slot: MELEE_SLOT }))

export const CRAWLER_GAME = {
  id: GAME_ID,
  name: 'OMGO CRAWLER',
  items: ITEMS,
  slots: [MELEE_SLOT],
  defaultItem: DEFAULT_MELEE,
  // jede Case enthält alle Waffen; welche Seltenheiten fallen können, bestimmt ihre Drop-Tabelle
  cases: CASES.map((c) => ({ ...c, items: ITEMS.map((i) => i.id) })),
  // decaps … transforms schalten Items frei (items.js, unlock)
  stats: { runs: 0, kills: 0, severs: 0, bestScore: 0, bestFloor: 0, decaps: 0, explodes: 0, bossKills: 0, pacts: 0, secrets: 0, transforms: 0 },
  historyLimit: 10,
}

export const ITEM_BY_ID = Object.fromEntries(Object.values(MELEE).map((m) => [m.id, m]))

/** Ausgerüstete Nahkampfwaffe (fällt auf die Axt zurück, wenn sie nicht (mehr) im Inventar ist) */
export function equippedMelee(arcade) {
  const id = arcade.equippedOf(GAME_ID)[MELEE_SLOT]
  return id && (id === DEFAULT_MELEE || arcade.owns(GAME_ID, id)) && MELEE[id] ? id : DEFAULT_MELEE
}

export const ownsMelee = (arcade, id) => id === DEFAULT_MELEE || arcade.owns(GAME_ID, id)
