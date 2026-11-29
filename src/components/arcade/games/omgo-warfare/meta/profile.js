// Spielerprofil von OMGO WARFARE – Anbindung an den gemeinsamen ArcadeStore (stores/arcade.js).
//
// Credits, Inventar, Ausrüstung, Case-Käufe und Statistiken liegen nicht mehr hier, sondern im Store, den alle
// Arcade-Spiele teilen: Credits aus Warfare können in jedem anderen Arcade-Spiel ausgegeben werden und umgekehrt.
// Alte Warfare-Spielstände (localStorage 'omg-warfare-profile') übernimmt der Store beim ersten Start
// automatisch (core/migrations.js).
//
// Dieses Modul meldet Warfare mit seinen Skins und Cases beim Store an und bietet der Oberfläche die
// bisherige Schnittstelle (state.credits/inventory/equipped/stats, openCase, equip, …).
//
// ⚠ Lokaler Prototyp: siehe core/persistence.js. Im Multiplayer berechnet der Arena-Server die Belohnung
// bereits selbst (shared/rewards.js); eine spätere Server-API würfelt auch Cases serverseitig aus.
import { useArcadeStore } from '../../../../../stores/arcade.js'
import { WEAPON_ORDER } from '../shared/config.js'
import { CASES, SKINS } from '../shared/skins.js'

export const GAME_ID = 'omgo-warfare'

export const WARFARE_GAME = {
  id: GAME_ID,
  name: 'OMGO WARFARE',
  items: SKINS,
  slotOf: (skin) => skin.weapon,
  slots: WEAPON_ORDER,
  defaultItem: 'default',
  cases: CASES,
  stats: { matches: 0, wins: 0, kills: 0, deaths: 0, bestKills: 0 },
  historyLimit: 10,
}

export function useProfile() {
  const arcade = useArcadeStore()
  arcade.registerGame(WARFARE_GAME)

  // Lesesicht für die Oberfläche – alle Werte kommen reaktiv aus dem Store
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

  return {
    state,

    /** Ausgerüstete Skins für Spiel und Server ({ ar: 'ar-midas', … }, Werkslack wird weggelassen). */
    equippedSkins: () => arcade.equippedItems(GAME_ID),

    /**
     * Matchergebnis verbuchen.
     * @param r       eigene Ergebniszeile
     * @param reward  { total, items } – im Multiplayer vom Server, im Solo-Modus lokal berechnet
     */
    awardMatch(r, reward, meta = {}) {
      arcade.earnCredits(reward.total, { gameId: GAME_ID, reason: `match:${meta.mode ?? 'solo'}` })
      arcade.recordSession(GAME_ID, {
        add: { matches: 1, kills: r.kills, deaths: r.deaths, wins: r.place === 1 ? 1 : 0 },
        max: { bestKills: r.kills },
        history: { place: r.place, kills: r.kills, deaths: r.deaths, credits: reward.total, mode: meta.mode ?? 'solo' },
      })
    },

    /** Case kaufen und öffnen – das Ergebnis steht fest, BEVOR die Animation startet. */
    openCase(caseId) {
      const res = arcade.openCase(GAME_ID, caseId)
      return res.ok ? { ok: true, skin: res.item, duplicate: res.duplicate, refund: res.refund } : res
    },

    equip: (weapon, skinId) => arcade.equip(GAME_ID, weapon, skinId),
  }
}
