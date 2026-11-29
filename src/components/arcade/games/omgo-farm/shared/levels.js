// Farm-Level: Erfahrung (XP) gibt es für Ernte, Tierprodukte, Hofprodukte und vor allem für Aufträge.
// Jedes Level zahlt einen Taler-Bonus aus und schaltet Pflanzen, Gebäude, Geräte oder Land frei
// (minLevel in crops.js, economy.js, processing.js, world.js – Übersicht in unlocks.js).
// Außerdem wächst mit dem Level die Zahl erlaubter Beete (bedLimit).
//
// Bewusst ohne Abhängigkeiten zu anderen Spielmodulen (nur die Config), damit Ernte, Geräte und Aufträge
// XP vergeben können, ohne Import-Zyklen zu erzeugen.
import { BEDS } from './config.js'

export const LEVEL_MAX = 30

/** Gesamt-XP, die für Level n nötig sind: Abstand wächst um 20 je Level (40, 60, 80 …). */
export const xpForLevel = (n) => (n <= 1 ? 0 : 10 * (n - 1) * (n + 2))

export function levelOf(xp = 0) {
  let n = 1
  while (n < LEVEL_MAX && xp >= xpForLevel(n + 1)) n++
  return n
}
export const levelOfState = (state) => levelOf(state?.xp ?? 0)

/** Fortschritt im aktuellen Level (für Balken und Anzeige). */
export function levelProgress(xp = 0) {
  const level = levelOf(xp)
  if (level >= LEVEL_MAX) return { level, cur: 0, need: 0, frac: 1 }
  const a = xpForLevel(level)
  const b = xpForLevel(level + 1)
  return { level, cur: xp - a, need: b - a, frac: (xp - a) / (b - a) }
}

/** Höchstzahl an Beeten auf diesem Level */
export const bedLimit = (level) => Math.min(BEDS.max, BEDS.start + BEDS.perLevel * (level - 1))
export const bedCount = (state) => Object.keys(state.soil ?? {}).length
/** Wie viele Beete dürfen noch gehackt werden? */
export const bedsFree = (state) => Math.max(0, bedLimit(levelOf(state.xp ?? 0)) - bedCount(state))

/** Taler-Bonus beim Erreichen eines Levels */
export const levelCoins = (level) => 50 * level

/** XP gutschreiben. Jeder Levelaufstieg zahlt den Bonus aus und wird als Event gemeldet. */
export function gainXp(state, amount, events = []) {
  amount = Math.round(amount)
  if (!(amount > 0)) return events
  const before = levelOf(state.xp ?? 0)
  state.xp = (state.xp ?? 0) + amount
  const after = levelOf(state.xp)
  for (let l = before + 1; l <= after; l++) {
    const coins = levelCoins(l)
    state.coins += coins
    events.push({ type: 'levelUp', level: l, coins })
  }
  return events
}

/** Ältere Spielstände ohne XP: aus den Statistiken schätzen, damit niemand bei Level 1 neu anfängt. */
export function estimateXp(stats = {}) {
  return Math.max(
    0,
    Math.round(
      (stats.harvested ?? 0) * 2 +
        (stats.products ?? 0) * 3 +
        (stats.crafted ?? 0) * 4 +
        (stats.coinsEarned ?? 0) / 20,
    ),
  )
}
