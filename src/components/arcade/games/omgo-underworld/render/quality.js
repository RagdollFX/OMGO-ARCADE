// Grafik-Presets und automatische Anpassung.
//   ratio      höchstes Pixelverhältnis (begrenzt, sonst kostet ein 4K-Monitor das Vierfache)
//   shadows    Sonnen-/Mondschatten, shadowSize = Auflösung der Schattenkarte, soft = weiche Kanten (PCF Soft)
//   post       Nachbearbeitung: samples (MSAA), bloom, steps (Nebel-Raymarching), ao (Verdeckungs-Samples)
//   lights     echte Punktlichter für die nächsten Laternen/Leuchtreklamen
//   detail     Voxel-Fasen im Shader, decals = Lichtkegel am Boden, near = Chunk-Radius mit allen Details
export const QUALITY = {
  low: {
    ratio: 1,
    shadows: true,
    shadowSize: 1024,
    soft: false,
    post: false,
    samples: 0,
    bloom: false,
    steps: 0,
    ao: 0,
    lights: 0,
    detail: 0,
    near: 1,
  },
  medium: {
    ratio: 1.25,
    shadows: true,
    shadowSize: 2048,
    soft: true,
    post: true,
    samples: 4,
    bloom: true,
    steps: 0,
    ao: 0,
    lights: 4,
    detail: 1,
    near: 1.25,
  },
  high: {
    ratio: 1.5,
    shadows: true,
    shadowSize: 2048,
    soft: true,
    post: true,
    samples: 4,
    bloom: true,
    steps: 14,
    ao: 6,
    lights: 8,
    detail: 1,
    near: 1.5,
  },
  ultra: {
    ratio: 2,
    shadows: true,
    shadowSize: 4096,
    soft: true,
    post: true,
    samples: 4,
    bloom: true,
    steps: 24,
    ao: 10,
    lights: 12,
    detail: 1,
    near: 1.75,
  },
}
export const QUALITY_NAMES = { low: 'Niedrig', medium: 'Mittel', high: 'Hoch', ultra: 'Ultra' }

/** Sichtweite: maximale Kameradistanz und Fern-Chunk-Radius (Chunks) */
export const VIEW = {
  near: { maxZoom: 70, far: 2 },
  mid: { maxZoom: 95, far: 3 },
  far: { maxZoom: 130, far: 4 },
}
export const VIEW_NAMES = { near: 'Nah', mid: 'Mittel', far: 'Weit' }

/**
 * Automatische Qualität: läuft das Spiel dauerhaft zu langsam, wird einmal je Stufe heruntergeschaltet.
 * Rückgabe: neue Stufe oder null.
 */
export function createAutoQuality() {
  const s = { warm: 8, slow: 0, done: new Set() }
  return function check(fps, current) {
    if (s.warm > 0) {
      s.warm--
      return null
    }
    s.slow = fps < 40 ? s.slow + 1 : 0
    if (s.slow < 5) return null
    s.slow = 0
    s.warm = 5
    const next = { ultra: 'high', high: 'medium', medium: 'low' }[current]
    if (!next || s.done.has(next)) return null
    s.done.add(next)
    return next
  }
}
