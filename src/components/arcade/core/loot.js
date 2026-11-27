// Gemeinsame Ziehungslogik für Cases und zufällige Drops aller Arcade-Spiele (reine Funktionen, ohne Vue).
//
// Eine Lootquelle (Case oder Drop-Pool) ist { items: [itemId, …], odds: { rarity: p } }.
// Ablauf einer Ziehung: erst die Seltenheit nach odds, dann ein Gegenstand dieser Seltenheit gleichverteilt.
// Seltenheiten ohne Gegenstände in der Quelle fallen weg; die übrigen Wahrscheinlichkeiten werden
// anteilig hochgerechnet, sodass Anzeige (lootChance) und Ziehung (rollLoot) immer übereinstimmen.
import { RARITY_ORDER } from './rarities.js'

/** Gegenstände einer Lootquelle, gruppiert nach Seltenheit ({ common: [item, …], … }). */
export function lootContents(source, itemById) {
  const out = Object.fromEntries(RARITY_ORDER.map((r) => [r, []]))
  for (const id of source.items) {
    const item = itemById[id]
    if (item && out[item.rarity]) out[item.rarity].push(item)
  }
  return out
}

/** Tatsächliche Wahrscheinlichkeit je Seltenheit (nur Seltenheiten mit Inhalt, Summe 1). */
export function effectiveOdds(source, itemById, contents = lootContents(source, itemById)) {
  const raw = RARITY_ORDER.map((r) => [r, contents[r].length ? (source.odds[r] ?? 0) : 0])
  const sum = raw.reduce((s, [, p]) => s + p, 0)
  return Object.fromEntries(raw.map(([r, p]) => [r, sum > 0 ? p / sum : 0]))
}

/** Wahrscheinlichkeit, genau diesen Gegenstand zu ziehen. */
export function lootChance(source, itemId, itemById) {
  const item = itemById[itemId]
  if (!item || !source.items.includes(itemId)) return 0
  const contents = lootContents(source, itemById)
  return effectiveOdds(source, itemById, contents)[item.rarity] / contents[item.rarity].length
}

/**
 * Zieht einen Gegenstand. random() muss gleichverteilt in [0, 1) sein – im Browser secureRandom(),
 * auf einem späteren Server dessen vertrauenswürdige Zufallsquelle. Gibt null zurück, wenn die Quelle leer ist.
 */
export function rollLoot(source, itemById, random) {
  const contents = lootContents(source, itemById)
  const odds = effectiveOdds(source, itemById, contents)
  const available = RARITY_ORDER.filter((r) => odds[r] > 0)
  if (!available.length) return null
  let r = random()
  let rarity = available[available.length - 1] // Rundungsreste landen in der letzten Stufe
  for (const k of available) {
    if (r < odds[k]) {
      rarity = k
      break
    }
    r -= odds[k]
  }
  const pool = contents[rarity]
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
}

/** Kryptografisch starker Zufall in [0, 1). */
export function secureRandom() {
  const a = new Uint32Array(1)
  globalThis.crypto.getRandomValues(a)
  return a[0] / 4294967296
}
