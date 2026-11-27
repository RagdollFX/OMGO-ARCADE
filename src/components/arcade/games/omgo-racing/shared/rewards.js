// Credit-Belohnungen für OMGO RACING (reine Funktionen – Browser und Server rechnen identisch).
// Gebucht wird ausschließlich über den gemeinsamen ArcadeStore (meta/profile.js → earnCredits).

const PLACE_BONUS = [140, 95, 65, 42, 26, 15, 8, 4]
const DIFF_MULT = { easy: 0.7, normal: 1, hard: 1.3, insane: 1.6 }

/**
 * Belohnung für ein Rennen.
 * @param r        eigene Ergebniszeile (place, finished)
 * @param ctx      { mode, participants, laps, difficulty, humans, playedRatio, personalBest, trackRecord, gp }
 * @returns        { total, items: [{ label, amount }] }
 */
export function computeRaceRewards(r, ctx = {}) {
  const items = []
  const add = (label, amount) => {
    amount = Math.round(amount)
    if (amount > 0) items.push({ label, amount })
  }
  const laps = Math.max(1, ctx.laps ?? 3)
  const played = Math.min(1, Math.max(0, ctx.playedRatio ?? 1))

  if (ctx.mode === 'timetrial') {
    if (r.finished) add('Zeitfahren beendet', 15 + laps * 8)
    if (ctx.personalBest) add('Persönliche Bestzeit', 80)
    if (ctx.bestLapRecord) add('Rundenrekord', 40)
  } else {
    const n = Math.max(1, ctx.participants ?? 1)
    const mult = ctx.humans > 1 ? 1.25 : DIFF_MULT[ctx.difficulty] ?? 1
    // Feldgröße: weniger Gegner → weniger Platzierungsbonus
    const field = Math.min(1, (n - 1) / 7)
    if (r.finished) add('Rennen beendet', (20 + laps * 10) * played)
    const placeBonus = (PLACE_BONUS[r.place - 1] ?? 0) * field * mult * played
    add(r.place === 1 ? 'Sieg' : `Platz ${r.place}`, placeBonus)
    if (ctx.personalBest) add('Persönliche Bestzeit', 50)
    if (r.stats?.maxTier >= 3) add('Ultra-Turbo gezündet', 15)
    if ((r.stats?.hitsDealt ?? 0) >= 3) add('Scharfschütze', 15)
  }
  return { total: items.reduce((s, i) => s + i.amount, 0), items }
}

/** Bonus am Ende eines Grand Prix (nach Gesamtplatz). */
export function computeGrandPrixBonus(place, difficulty, participants) {
  const base = [400, 220, 120][place - 1] ?? 0
  const field = Math.min(1, (participants - 1) / 7)
  const total = Math.round(base * (DIFF_MULT[difficulty] ?? 1) * field)
  return { total, items: total ? [{ label: place === 1 ? 'Grand-Prix-Sieg' : `Grand Prix Platz ${place}`, amount: total }] : [] }
}
