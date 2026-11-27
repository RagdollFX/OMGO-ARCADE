// Credits für ein abgeschlossenes Match.
// Die Berechnung ist bewusst hier (geteilter Code): Im Multiplayer rechnet der Server die Belohnung aus
// und schickt sie mit dem Ergebnis. Im Solo-Modus rechnet der Browser – das ist nur für den lokalen
// Prototyp akzeptabel (siehe meta/profile.js: lokale Speicherung ist nicht manipulationssicher).

export const REWARDS = {
  matchComplete: 40,
  perKill: 8,
  perHeadshotKill: 3,
  placement: [80, 50, 30], // Platz 1, 2, 3 (nur bei mindestens 3 Teilnehmern)
  winBonus: 40, // zusätzlich für Platz 1
  streak5: 20, // Killstreak von 5
  streak10: 50, // Killstreak von 10
  accuracyBonus: 20, // Trefferquote ≥ 40 % bei mindestens 25 Schüssen
  flawless: 60, // Sieg ohne Tod
  minPlayRatio: 0.5, // Anteil der Matchdauer, den man mindestens gespielt haben muss
  cap: 800, // Höchstbetrag pro Match
  // Solo-Modus gegen Bots: Faktor nach Schwierigkeit (leichte Bots = weniger Credits)
  soloFactor: { easy: 0.4, normal: 0.7, hard: 0.9, insane: 1.1 },
  multiplayerFactor: 1,
  // Im Multiplayer zählen Bot-Kills etwas weniger als Kills gegen Menschen
  botKillFactor: 0.6,
}

/**
 * @param r       Ergebniszeile des Spielers (match.results())
 * @param ctx     { solo, difficulty, participants, playedRatio, humanKills }
 * @returns { total, items: [{ label, amount }] }
 */
export function computeRewards(r, ctx) {
  const items = []
  const add = (label, amount) => amount > 0 && items.push({ label, amount: Math.round(amount) })
  if ((ctx.playedRatio ?? 1) < REWARDS.minPlayRatio) return { total: 0, items: [] }

  add('Match abgeschlossen', REWARDS.matchComplete)
  if (ctx.solo) {
    add(`Kills (${r.kills})`, r.kills * REWARDS.perKill)
  } else {
    const human = ctx.humanKills ?? r.kills
    const bot = r.kills - human
    add(`Kills (${r.kills})`, human * REWARDS.perKill + bot * REWARDS.perKill * REWARDS.botKillFactor)
  }
  add(`Headshot-Kills (${r.headshotKills})`, r.headshotKills * REWARDS.perHeadshotKill)
  if (ctx.participants >= 3 && r.place <= 3) add(`Platz ${r.place}`, REWARDS.placement[r.place - 1])
  if (r.place === 1 && ctx.participants >= 2) add('Matchsieg', REWARDS.winBonus)
  if (r.bestStreak >= 10) add('Killstreak 10', REWARDS.streak10)
  else if (r.bestStreak >= 5) add('Killstreak 5', REWARDS.streak5)
  if (r.shots >= 25 && r.accuracy >= 40) add('Präzision (≥ 40 %)', REWARDS.accuracyBonus)
  if (r.place === 1 && r.deaths === 0 && r.kills >= 5) add('Makellos', REWARDS.flawless)

  const factor = ctx.solo ? (REWARDS.soloFactor[ctx.difficulty] ?? 0.7) : REWARDS.multiplayerFactor
  let total = Math.round(items.reduce((s, i) => s + i.amount, 0) * factor)
  if (factor !== 1) items.push({ label: ctx.solo ? `Solo-Faktor ×${factor}` : `Faktor ×${factor}`, amount: 0, factor })
  if (total > REWARDS.cap) total = REWARDS.cap
  return { total, items }
}
