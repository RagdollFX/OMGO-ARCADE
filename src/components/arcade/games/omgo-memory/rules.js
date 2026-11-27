// OMGO MEMORY: Regeln, Lebenssystem und Punkte an einer Stelle.
//
// Raster wächst pro Runde: 2×2 → 3×3 → 4×4 → 5×5 → 6×6, danach bleibt es bei 6×6 und es spukt.
// Ungerade Raster haben eine Karte übrig: den Bierkrug (Joker, +1 Leben).
//
// Lebenssystem ("Pech ist gratis, Vergessen kostet"):
//   - Ein Fehlversuch kostet nur dann ein Leben, wenn man es hätte wissen können:
//       a) die Partnerkarte der ersten Karte lag schon einmal offen, oder
//       b) die zweite Karte war schon bekannt (und passt nicht).
//     Zwei unbekannte Karten, die nicht passen, sind einfach Pech und kosten nichts.
//   - Wer sich alles merkt, verliert also nie ein Leben – schwer wird es durch die Masse an Karten.
//   - +1 Leben für jede geschaffte Runde und für den Bierkrug, höchstens LIVES.max.
//   - Spuk (ab Runde 6): nach jedem Fehlversuch tauschen verdeckte Karten sichtbar die Plätze.
//     Wer hinschaut, behält den Überblick; je weiter, desto mehr Tausche (bis 3).

export const BEST_KEY = 'omg-memory-best'
export const BEST_ROUND_KEY = 'omg-memory-best-round'

export const LIVES = { start: 3, max: 5 }
export const MAX_GRID = 6

export const SCORE = {
  match: 100, // pro Paar, mal Runde, mal Kombo
  comboStep: 0.5, // jede weitere Treffer-Serie +50 %
  comboMax: 3, // höchstens x3
  joker: 250,
  clear: 400, // Rundenbonus, mal Runde
  flawless: 600, // ohne Lebensverlust, mal Runde
}

export function roundConfig(round) {
  const size = Math.min(round + 1, MAX_GRID)
  const cards = size * size
  const joker = cards % 2 === 1
  const haunted = round > MAX_GRID - 1
  return {
    round,
    size,
    pairs: Math.floor(cards / 2),
    joker,
    // Anzahl Platztausche nach einem Fehlversuch
    swaps: haunted ? Math.min(3, 1 + Math.floor((round - MAX_GRID) / 2)) : 0,
  }
}

export const comboFactor = (combo) =>
  Math.min(SCORE.comboMax, 1 + Math.max(0, combo - 1) * SCORE.comboStep)

// Entscheidet, ob ein Fehlversuch ein Leben kostet. Gesehen-Status VOR diesem Zug.
export function isMemoryError({ partnerOfFirstSeen, secondSeenBefore }) {
  return partnerOfFirstSeen || secondSeenBefore
}
