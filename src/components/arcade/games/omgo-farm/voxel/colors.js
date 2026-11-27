// Farbhelfer für Voxel-Modelle (ohne three.js). Farben sind '#rrggbb'.

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex(r, g, b) {
  const c = (v) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

/** Mischung zweier Farben (t = 0 → a, 1 → b) */
export function mix(a, b, t) {
  const A = hexToRgb(a)
  const B = hexToRgb(b)
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t)
}

/** Heller (f > 1) / dunkler (f < 1) */
export function shade(hex, f) {
  const [r, g, b] = hexToRgb(hex)
  if (f >= 1)
    return rgbToHex(r + (255 - r) * (f - 1), g + (255 - g) * (f - 1), b + (255 - b) * (f - 1))
  return rgbToHex(r * f, g * f, b * f)
}

/** Farbe aus einer Liste (Verlauf) – t wird auf die Stufen quantisiert, damit Flächen zusammengefasst werden können. */
export function ramp(list, t) {
  const k = Math.max(0, Math.min(list.length - 1, Math.floor(t * list.length)))
  return list[k]
}

const toLin = (c) => {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
/** sRGB-Hex → lineares RGB (0…1), wie three.js Vertex-Farben erwartet */
export function hexToLinear(hex) {
  const [r, g, b] = hexToRgb(hex)
  return [toLin(r), toLin(g), toLin(b)]
}
