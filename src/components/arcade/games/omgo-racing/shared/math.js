// Kleine Mathe-Helfer ohne Abhängigkeiten (Browser + Node).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (t) => t * t * (3 - 2 * t)
export const TAU = Math.PI * 2

/** Winkel auf (-π, π] normieren. */
export function wrapAngle(a) {
  a %= TAU
  if (a > Math.PI) a -= TAU
  else if (a <= -Math.PI) a += TAU
  return a
}

/** Exponentielles Annähern, framerate-unabhängig. */
export const damp = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt)

/** Deterministischer Zufall (mulberry32) – für Item-Ziehungen, Bots und Streckendeko. */
export function createRng(seed = 1) {
  let s = seed >>> 0 || 1
  const rng = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  rng.range = (a, b) => a + (b - a) * rng()
  rng.int = (n) => Math.floor(rng() * n)
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)]
  return rng
}

/** Zeit als m:ss.mmm */
export function formatTime(t, short = false) {
  if (!Number.isFinite(t) || t < 0) return '–:––.–––'
  const m = Math.floor(t / 60)
  const s = t - m * 60
  const str = `${m}:${s.toFixed(short ? 1 : 3).padStart(short ? 4 : 6, '0')}`
  return str
}
