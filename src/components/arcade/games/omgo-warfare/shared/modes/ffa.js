// Free-for-All Deathmatch: jeder gegen jeden, ein Kill = ein Punkt.
// Ende bei Ablauf der Zeit oder wenn jemand das Kill-Limit erreicht.
import { COMBAT } from '../config.js'

export const ffa = {
  id: 'ffa',
  name: 'Free-for-All',
  respawnDelay: COMBAT.respawnDelay,

  /** Sind a und b Gegner? (Im FFA immer, außer man selbst.) */
  isEnemy: (a, b) => a.id !== b.id,

  onKill(match, killer, victim) {
    if (killer && killer !== victim) killer.stats.score += 1
  },

  /** Grund für das Rundenende oder null. */
  checkEnd(match) {
    for (const p of match.players.values()) {
      if (p.stats.score >= match.settings.killLimit) return 'killLimit'
    }
    if (match.timeLeft <= 0) return 'time'
    return null
  },

  /** Rangliste: Punkte, dann weniger Tode, dann mehr Schaden. */
  rank(players) {
    return [...players].sort(
      (a, b) => b.stats.score - a.stats.score || a.stats.deaths - b.stats.deaths || b.stats.damage - a.stats.damage,
    )
  },
}
