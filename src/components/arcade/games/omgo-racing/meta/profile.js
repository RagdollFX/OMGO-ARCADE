// Spielerprofil von OMGO RACING – ausschließlich über den gemeinsamen ArcadeStore (stores/arcade.js).
//
// Credits sind spielübergreifend (in Racing verdient, in Warfare ausgegeben und umgekehrt); Cosmetics, Cases
// und Statistiken liegen im Store unter der Spiel-ID 'omgo-racing'. Kein eigener Credit- oder Inventarspeicher.
// Bestzeiten: stats['best:<strecke>'] (Gesamtzeit Zeitfahren) und stats['lap:<strecke>'] (schnellste Runde).
// Nur die Ghost-Fahrdaten (mehrere KB je Strecke) liegen separat (client/ghost.js), nicht im Store.
//
// ⚠ Lokaler Prototyp (siehe core/persistence.js): Im Multiplayer berechnet der Host-Server die Belohnung;
// eine spätere Server-API kann Rennergebnisse und Case-Ziehungen vollständig serverseitig validieren.
import { useArcadeStore } from '../../../../../stores/arcade.js'
import { RACING_GAME, GAME_ID } from './game.js'
import { resolveLook } from '../shared/cosmetics.js'

export { GAME_ID }

export function useProfile() {
  const arcade = useArcadeStore()
  arcade.registerGame(RACING_GAME)

  const state = {
    get credits() {
      return arcade.credits
    },
    get inventory() {
      return arcade.inventoryOf(GAME_ID)
    },
    get equipped() {
      return arcade.equippedOf(GAME_ID)
    },
    get stats() {
      return arcade.gameStats(GAME_ID)
    },
    get history() {
      return arcade.gameHistory(GAME_ID)
    },
  }

  const bestTime = (track) => state.stats[`best:${track}`] || null
  const bestLap = (track) => state.stats[`lap:${track}`] || null

  return {
    state,
    arcade,
    /** Ausgerüstete Cosmetics ({ slot: itemId }, Werksausstattung weggelassen). */
    equippedCosmetics: () => arcade.equippedItems(GAME_ID),
    look: () => resolveLook(arcade.equippedItems(GAME_ID)),
    equip: (slot, itemId) => arcade.equip(GAME_ID, slot, itemId),
    owns: (itemId) => arcade.owns(GAME_ID, itemId),
    bestTime,
    bestLap,

    /** Case kaufen und öffnen – Ergebnis steht vor der Animation fest (ArcadeStore.openCase). */
    openCase: (caseId) => arcade.openCase(GAME_ID, caseId),

    /**
     * Rennergebnis verbuchen. reward kommt im Multiplayer vom Server, offline aus shared/rewards.js.
     * @returns { personalBest, lapRecord } – vor dem Verbuchen ermittelt
     */
    awardRace(r, reward, meta = {}) {
      if (reward?.total > 0) arcade.earnCredits(reward.total, { gameId: GAME_ID, reason: `race:${meta.mode ?? 'race'}:${meta.track}` })
      const min = {}
      if (meta.mode === 'timetrial' && r.finished && r.time) min[`best:${meta.track}`] = r.time
      if (r.bestLap) min[`lap:${meta.track}`] = r.bestLap
      arcade.recordSession(GAME_ID, {
        add: {
          races: meta.mode === 'timetrial' ? 0 : 1,
          timeTrials: meta.mode === 'timetrial' ? 1 : 0,
          wins: meta.mode !== 'timetrial' && r.place === 1 && meta.participants > 1 ? 1 : 0,
          podiums: meta.mode !== 'timetrial' && r.place <= 3 && meta.participants > 1 ? 1 : 0,
          itemHits: r.stats?.hitsDealt ?? 0,
          miniTurbos: r.stats?.drifts ?? 0,
        },
        min,
        history: { track: meta.track, mode: meta.mode, place: r.place, of: meta.participants, time: r.time, credits: reward?.total ?? 0 },
      })
    },

    awardGrandPrix(place, bonus) {
      if (bonus.total > 0) arcade.earnCredits(bonus.total, { gameId: GAME_ID, reason: 'grandprix' })
      if (place === 1) arcade.recordSession(GAME_ID, { add: { grandPrixWins: 1 } })
    },
  }
}
