// Zentrale Konfiguration für Seltenheiten und Drop-Wahrscheinlichkeiten – gilt für alle Arcade-Spiele.
// Reine Daten ohne Vue, damit Browser, Arena-Server und Tests denselben Stand verwenden.
//
// Ein Spiel verwendet für seine Cases eine der DROP_TABLES (oder bei Bedarf eigene odds mit denselben
// Seltenheits-IDs). Innerhalb einer Seltenheit ist jeder Gegenstand gleich wahrscheinlich (core/loot.js).

export const RARITIES = {
  common: { id: 'common', name: 'Common', color: '#b4bccb', order: 0 },
  uncommon: { id: 'uncommon', name: 'Uncommon', color: '#5fd37f', order: 1 },
  rare: { id: 'rare', name: 'Rare', color: '#4f8dff', order: 2 },
  epic: { id: 'epic', name: 'Epic', color: '#b65cff', order: 3 },
  legendary: { id: 'legendary', name: 'Legendary', color: '#ffc547', order: 4 },
}
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary']

/** Wahrscheinlichkeit je Seltenheit (Summe jeweils 1). */
export const DROP_TABLES = {
  // Einsteiger-Case: überwiegend Common
  standard: { common: 0.55, uncommon: 0.28, rare: 0.12, epic: 0.04, legendary: 0.01 },
  // Mittlere Preisklasse: deutlich bessere Chancen
  premium: { common: 0.3, uncommon: 0.33, rare: 0.24, epic: 0.1, legendary: 0.03 },
  // Nur Rare und besser
  prestige: { common: 0, uncommon: 0, rare: 0.6, epic: 0.3, legendary: 0.1 },
  // Zufällige Drops nach einer Runde (store.rollDrop)
  reward: { common: 0.7, uncommon: 0.22, rare: 0.06, epic: 0.018, legendary: 0.002 },
}

/** Anteil des Case-Preises, der bei einem Duplikat aus einer Case gutgeschrieben wird. */
export const DUPLICATE_REFUND = 0.3

/** true, wenn odds nur bekannte Seltenheiten enthält, keine negativen Werte hat und sich zu 1 summiert. */
export function isValidOdds(odds) {
  if (!odds || typeof odds !== 'object') return false
  let sum = 0
  for (const [rarity, p] of Object.entries(odds)) {
    if (!RARITIES[rarity] || typeof p !== 'number' || !(p >= 0)) return false
    sum += p
  }
  return Math.abs(sum - 1) < 1e-9
}

for (const [name, odds] of Object.entries(DROP_TABLES)) {
  if (!isValidOdds(odds)) throw new Error(`DROP_TABLES.${name}: Wahrscheinlichkeiten ungültig`)
}
