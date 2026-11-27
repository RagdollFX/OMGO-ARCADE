// Minispiel "INPUT TEST" im Arcade-Menü: Zustand, den das Menü (HUD, Buttons) und der Hintergrund (Physik,
// Kamera) gemeinsam nutzen.
//
// Ablauf: menu → intro (Menü blendet aus, Kamera fliegt hinter den Gangster) → countdown (3 s, die Autos fahren
// automatisch weiter) → play (Spieler steuert, Polizei rammt) → over (Auto zerstört) → menu.
// Münzen werden am Ende eines Laufs als Credits gutgeschrieben (eine Buchung statt einer je Münze).
import { reactive } from 'vue'
import { useArcadeStore } from '../../../stores/arcade.js'

const BEST_KEY = 'omg-arcade:chase-best'

function loadBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}

export const chaseGame = reactive({
  mode: 'menu', // menu | intro | countdown | play | over
  countdown: 0, // verbleibende Sekunden im Countdown
  time: 0, // überlebte Zeit (s)
  coins: 0, // Münzen in diesem Lauf
  hp: 100,
  hpMax: 100,
  wrecked: 0, // zerstörte Streifenwagen
  best: loadBest(),
  newBest: false,
  device: null, // 'keyboard' | 'gamepad' – für die Steuerungshinweise
  hit: 0, // Zähler für Treffer (HUD wackelt kurz)
  runCoins: 0, // Münzen des letzten Laufs (Ergebnisanzeige)
  police: 2, // Streifenwagen im Einsatz
  power: 50, // Dash/Nitro-Anzeige 0–100, lädt durch Drifts
  nitro: false,
  drifting: false,
  dash: 0, // Zähler für Dash-Effekte
  powerFail: 0, // Zähler: Dash ohne genug Power
})

export const isChaseActive = () => chaseGame.mode !== 'menu'

export function startChaseGame() {
  if (chaseGame.mode === 'intro' || chaseGame.mode === 'countdown' || chaseGame.mode === 'play') return
  Object.assign(chaseGame, { mode: 'intro', countdown: 3, time: 0, coins: 0, hp: 100, hpMax: 100, wrecked: 0, newBest: false })
}

/** Münzen des Laufs gutschreiben (einmal) */
function payout() {
  const n = chaseGame.coins
  if (n <= 0) return
  chaseGame.coins = 0
  chaseGame.paid = n
  try {
    useArcadeStore().earnCredits(n, { reason: `Verfolgungsjagd: ${n} ${n === 1 ? 'Münze' : 'Münzen'}` })
  } catch {
    // Store nicht verfügbar (z. B. Test): nichts gutschreiben
  }
}

export function finishChaseGame() {
  if (chaseGame.mode !== 'play') return
  chaseGame.mode = 'over'
  if (chaseGame.time > chaseGame.best) {
    chaseGame.best = chaseGame.time
    chaseGame.newBest = true
    try {
      localStorage.setItem(BEST_KEY, String(chaseGame.best))
    } catch {
      // nur für diese Sitzung
    }
  }
  chaseGame.runCoins = chaseGame.coins
  payout()
}

export function exitChaseGame() {
  if (chaseGame.mode === 'play') chaseGame.runCoins = chaseGame.coins
  payout()
  chaseGame.mode = 'menu'
}
