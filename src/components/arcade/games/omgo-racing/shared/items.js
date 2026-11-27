// Items und Power-ups – zentrale Konfiguration und Ziehung nach Rennposition.
//
// weights: Gewicht vorn / Mitte / hinten (Positionsanteil 0 … 1 wird dazwischen interpoliert).
// Starke Aufhol-Items sind selten und nur weiter hinten erhältlich (minPos). Alle Effekte sind zeitlich
// begrenzt; Treffer lösen danach eine kurze Unverwundbarkeit aus (config.HITS), damit kein Stunlock entsteht.

export const ITEMS = {
  turbo: {
    name: 'Turbo Canister', icon: 'mdi-fire', color: '#ffb21e',
    description: 'Sofortiger Geschwindigkeitsschub.',
    weights: [8, 20, 22], boost: { power: 0.5, time: 1.25 },
  },
  rocket: {
    name: 'Homing Rocket', icon: 'mdi-rocket-launch', color: '#ff4f5e',
    description: 'Verfolgt den nächsten Gegner vor dir und bringt ihn ins Schleudern.',
    weights: [5, 15, 13], speed: 100, life: 7, turn: 3.2, hit: 'medium',
  },
  mine: {
    name: 'Voxel Mine', icon: 'mdi-mine', color: '#ff7a3a',
    description: 'Wird hinter dir abgelegt und explodiert bei Kontakt.',
    weights: [22, 11, 4], arm: 0.5, life: 50, radius: 3, hit: 'heavy',
  },
  shield: {
    name: 'Energy Shield', icon: 'mdi-shield-half-full', color: '#3ef0ff',
    description: 'Schützt einige Sekunden vor einem gegnerischen Item.',
    weights: [20, 12, 6], time: 9,
  },
  emp: {
    name: 'EMP Blast', icon: 'mdi-flash', color: '#a07bff',
    description: 'Verlangsamt Gegner im Umkreis.',
    weights: [0, 6, 9], radius: 42, slow: 2.4,
  },
  triple: {
    name: 'Triple Rocket', icon: 'mdi-dots-triangle', color: '#ff4fd8',
    description: 'Drei Raketen, einzeln nacheinander geradeaus abfeuern. Prallen an Wänden ab.',
    weights: [3, 11, 11], count: 3, speed: 110, life: 3, bounces: 3, hit: 'medium',
  },
  oil: {
    name: 'Oil Spill', icon: 'mdi-water', color: '#6d5cff',
    description: 'Ölpfütze hinter dir – wer drüberfährt, rutscht weg.',
    weights: [22, 10, 3], life: 35, radius: 4.4, hit: 'light',
  },
  mega: {
    name: 'Mega Boost', icon: 'mdi-rocket', color: '#7dff5a',
    description: 'Besonders starker, langer Boost für zurückliegende Fahrer.',
    weights: [0, 0, 7], minPos: 0.55, boost: { power: 0.75, time: 2.8 },
  },
  shockwave: {
    name: 'Shockwave', icon: 'mdi-radar', color: '#ffe14d',
    description: 'Druckwelle, die Gegner in der Nähe zurückstößt.',
    weights: [8, 8, 6], radius: 17, force: 26, hit: 'light',
  },
  chaos: {
    name: 'Chaos Pulse', icon: 'mdi-creation', color: '#ff3dd8',
    description: 'Seltenes Aufhol-Item: trifft bis zu drei Fahrer direkt vor dir.',
    weights: [0, 0, 2.5], minPos: 0.7, targets: 3, hit: 'medium',
  },
}
export const ITEM_ORDER = Object.keys(ITEMS)

/** Gewichte für einen Positionsanteil p (0 = Führung, 1 = Letzter). */
export function itemWeights(p, allowed = ITEM_ORDER) {
  const out = {}
  for (const id of allowed) {
    const it = ITEMS[id]
    if (it.minPos && p < it.minPos) {
      out[id] = 0
      continue
    }
    const [a, b, c] = it.weights
    out[id] = p <= 0.5 ? a + (b - a) * (p / 0.5) : b + (c - b) * ((p - 0.5) / 0.5)
  }
  return out
}

/** Item nach Rennposition ziehen. random(): gleichverteilt [0, 1). */
export function rollItem(position, racers, random, allowed) {
  const p = racers <= 1 ? 0.5 : (position - 1) / (racers - 1)
  const w = itemWeights(p, allowed)
  const total = Object.values(w).reduce((s, v) => s + v, 0)
  let r = random() * total
  for (const [id, v] of Object.entries(w)) {
    if (r < v) return id
    r -= v
  }
  return 'turbo'
}

/** Dauer der Roulette-Animation, bevor das Item nutzbar ist. */
export const ROULETTE_TIME = 1.25
