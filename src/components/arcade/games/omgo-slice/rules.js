// OMGO SLICE: Regeln, Wellen und Punkte an einer Stelle (ohne three.js, damit testbar).
//
// Klassik-Modus:
//   - Früchte werden in Wellen von unten hochgeworfen. Jede ganze Frucht, die ungeschnitten unten
//     aus dem Bild fällt, ist ein Fehler. Nach STRIKES.max Fehlern ist Schluss.
//   - Bomben nicht schneiden: eine geschnittene Bombe beendet das Spiel sofort.
//   - Punkte: jede Frucht SCORE.fruit. Mehrere Früchte in einem Zug (Maustaste gedrückt, kurzes
//     Zeitfenster) geben einen Kombo-Bonus. Teilstücke, die nochmal geschnitten werden, zählen extra.
//   - Die Schwierigkeit hängt an der Zahl der Wellen: mehr Früchte pro Welle, kürzere Pausen,
//     häufiger Bomben.

export const BEST_KEY = 'omg-slice-best'
export const BEST_COMBO_KEY = 'omg-slice-best-combo'

export const STRIKES = { max: 3 }

export const SCORE = {
  fruit: 10,
  piece: 2, // jedes weitere Zerteilen eines Stücks
  comboMin: 3, // ab so vielen Früchten in einem Zug gibt es Bonus
  comboPerFruit: 5, // Bonus pro Frucht der Kombo
}

// Mindestabstand der Startpunkte einer Salve (Welteinheiten; die Engine schiebt im Notfall zusätzlich auseinander)
export const MIN_LAUNCH_GAP = 1.3

// Zeitfenster, in dem Schnitte eines Zugs zu einer Kombo zusammengezählt werden (Sekunden)
export const COMBO_WINDOW = 0.35

// Fruchtsorten: Größe (Radius in Welteinheiten) und Gewicht bei der Auswahl
export const FRUIT_TYPES = [
  { id: 'melon', weight: 0.7 },
  { id: 'orange', weight: 1 },
  { id: 'apple', weight: 1.1 },
  { id: 'kiwi', weight: 0.9 },
  { id: 'lemon', weight: 0.9 },
  { id: 'peach', weight: 0.9 },
]

export function comboBonus(count) {
  return count >= SCORE.comboMin ? count * SCORE.comboPerFruit : 0
}

/** Kleiner deterministischer Zufallsgenerator (mulberry32) für reproduzierbare Wellen in Tests. */
export function createRng(seed = Date.now()) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeighted(list, rng) {
  const total = list.reduce((s, x) => s + x.weight, 0)
  let r = rng() * total
  for (const x of list) {
    r -= x.weight
    if (r <= 0) return x.id
  }
  return list[list.length - 1].id
}

/** Schwierigkeit 0…1 abhängig von der Welle (sättigt nach etwa 30 Wellen). */
export function difficulty(wave) {
  return 1 - Math.exp(-wave / 14)
}

/**
 * Wurf so berechnen, dass der Gipfel bei peakY liegt.
 * Start bei (x0, y0), Gipfel bei (x1, peakY), Schwerkraft g (positiv).
 */
export function launchFor(x0, y0, x1, peakY, g) {
  const rise = Math.max(0.1, peakY - y0)
  const vy = Math.sqrt(2 * g * rise)
  const tPeak = vy / g
  return { vx: (x1 - x0) / tPeak, vy, tPeak }
}

/**
 * Nächste Welle planen.
 * @param {number} wave        0-basierte Wellennummer
 * @param {{ halfW: number, halfH: number, g: number }} bounds  sichtbarer Bereich in der Spielebene
 * @param {() => number} rng
 * @returns {{ launches: object[], pause: number }}
 *   launches: { kind: 'fruit'|'bomb', type, delay, x, y, vx, vy, spin: [x,y,z] }
 *   pause: Sekunden nach dem letzten Wurf bis zur nächsten Welle
 */
export function planWave(wave, bounds, rng) {
  const d = difficulty(wave)
  const { halfW, halfH, g } = bounds
  const count = Math.max(1, Math.round(1 + d * 4 + rng() * (1 + d * 2)))
  const bombChance = wave < 2 ? 0 : 0.08 + d * 0.2
  // Salve: alle fast gleichzeitig. Kette: nacheinander von links nach rechts (oder umgekehrt).
  const style = count >= 3 && rng() < 0.35 ? 'chain' : 'volley'
  const fromLeft = rng() < 0.5
  const launches = []
  let bombs = 0
  for (let i = 0; i < count; i++) {
    const isBomb = i > 0 && bombs < 1 + Math.floor(d * 2) && rng() < bombChance
    if (isBomb) bombs++
    const spread = halfW * 0.75
    let x0
    if (style === 'chain') {
      const k = count === 1 ? 0.5 : i / (count - 1)
      x0 = (fromLeft ? -1 : 1) * spread * (1 - 2 * k)
    } else {
      // Startpunkte mit Mindestabstand, damit Früchte nicht schon ineinander starten
      x0 = (rng() * 2 - 1) * spread
      for (let tries = 0; tries < 12 && launches.some((l) => Math.abs(l.x - x0) < MIN_LAUNCH_GAP); tries++) {
        x0 = (rng() * 2 - 1) * spread
      }
    }
    const y0 = -halfH - 1.2
    // Gipfel im oberen Bildbereich, Ziel eher zur Mitte hin
    const peakY = halfH * (0.15 + rng() * 0.65)
    const x1 = x0 * (0.25 + rng() * 0.45) + (rng() * 2 - 1) * halfW * 0.15
    const { vx, vy } = launchFor(x0, y0, x1, peakY, g)
    launches.push({
      kind: isBomb ? 'bomb' : 'fruit',
      type: isBomb ? 'bomb' : pickWeighted(FRUIT_TYPES, rng),
      delay: style === 'chain' ? i * (0.32 - d * 0.12) : rng() * 0.25,
      x: x0,
      y: y0,
      vx,
      vy,
      spin: [(rng() * 2 - 1) * 2.5, (rng() * 2 - 1) * 2.5, (rng() * 2 - 1) * 3],
    })
  }
  // Die erste Welle nie nur aus Bomben
  if (launches.every((l) => l.kind === 'bomb')) {
    launches[0].kind = 'fruit'
    launches[0].type = 'orange'
  }
  return { launches, pause: 1.7 - d * 0.9 + rng() * 0.4 }
}
