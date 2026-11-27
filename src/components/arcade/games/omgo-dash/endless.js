// Endlos-Modus: erzeugt die Strecke Stück für Stück aus Mustern, die einzeln schaffbar sind.
// Je weiter man kommt (difficulty 0 → 1 bis Block 1500), desto schwerer die Muster und desto
// kürzer die Pausen dazwischen. Einheiten wie in level.js: Blöcke, x = linke Kante, y = Unterkante.

export const MAX_DIFFICULTY_AT = 1500

function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Muster: min = ab welcher Schwierigkeit es vorkommt, build gibt die belegte Breite zurück.
// Die Abstände sind auf die Physik in engine.js abgestimmt (Sprung ≈ 2,2 hoch, ≈ 4,6 weit).
const PATTERNS = [
  {
    name: 'spikes',
    min: 0,
    build: (x, t, random, d) => {
      const count = 1 + Math.floor(random() * (d < 0.25 ? 2 : 3))
      t.spike(x, 0, count)
      return count
    },
  },
  {
    name: 'padWall',
    min: 0.1,
    build: (x, t) => {
      t.pad(x)
      t.block(x + 2, 0, 1, 2)
      return 8 // Platz für die Landung nach dem hohen Sprung
    },
  },
  {
    name: 'stairs',
    min: 0.15,
    build: (x, t, random, d) => {
      const steps = d < 0.4 ? 2 : 3
      for (let i = 0; i < steps; i++) t.block(x + i * 5, 0, 3, i + 1)
      if (steps === 3 && random() < 0.7) {
        t.spike(x + 13, 0, 3)
        return 16
      }
      return steps * 5 - 2
    },
  },
  {
    name: 'hops',
    min: 0.2,
    build: (x, t, random, d) => {
      const hops = 2 + Math.floor(random() * (1 + d * 3))
      const gap = d < 0.5 ? 2 : 3
      t.block(x, 0, 4, 1)
      let cx = x + 4
      for (let i = 0; i < hops; i++) {
        t.spike(cx, 0, gap)
        cx += gap
        t.block(cx, 0, 3, 1)
        cx += 3
      }
      return cx - x
    },
  },
  {
    name: 'orbPit',
    min: 0.3,
    build: (x, t) => {
      t.spike(x, 0, 5)
      t.orb(x + 1.5, 2.2)
      return 5
    },
  },
  {
    name: 'platformSpike',
    min: 0.35,
    build: (x, t) => {
      t.block(x, 0, 8, 1)
      t.spike(x + 3, 1)
      t.spike(x + 9, 0, 2)
      return 11
    },
  },
  {
    name: 'doubleOrb',
    min: 0.6,
    build: (x, t) => {
      t.spike(x, 0, 10)
      t.orb(x + 1.5, 2.2)
      t.orb(x + 6.5, 2.5)
      return 10
    },
  },
]

export function createEndless(seed = Date.now()) {
  const random = seededRandom(seed)
  let cursor = 0
  let lastPattern = null

  return {
    // Nächster Abschnitt: ein Muster plus Pause dahinter. Der erste Abschnitt ist nur Anlauf.
    next() {
      const chunk = { spikes: [], blocks: [], pads: [], orbs: [], end: 0 }
      if (cursor === 0) {
        cursor = 24
        chunk.end = cursor
        return chunk
      }

      const tools = {
        spike: (x, y = 0, count = 1) => {
          for (let i = 0; i < count; i++) chunk.spikes.push({ x: x + i, y })
        },
        block: (x, y, w, h) => chunk.blocks.push({ x, y, w, h }),
        pad: (x, y = 0) => chunk.pads.push({ x, y }),
        orb: (x, y) => chunk.orbs.push({ x, y }),
      }

      const difficulty = Math.min(1, cursor / MAX_DIFFICULTY_AT)
      // Dasselbe Muster nicht zweimal hintereinander (außer einfachen Spikes)
      const options = PATTERNS.filter(
        (p) => p.min <= difficulty && (p.name === 'spikes' || p.name !== lastPattern),
      )
      const pattern = options[Math.floor(random() * options.length)]
      lastPattern = pattern.name

      const width = pattern.build(cursor, tools, random, difficulty)
      const pause = 8 - 3 * difficulty + random() * (4 - 2 * difficulty) // 8–12 → 5–7 Blöcke
      cursor += width + Math.round(pause)
      chunk.end = cursor
      return chunk
    },
  }
}
