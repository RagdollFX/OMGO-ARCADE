// Kurvige Strecke der Spielauswahl.
//
// Alles wird zuerst "gerade" gebaut (Pfadraum: x = seitlich, z = -s mit s = Weg entlang der Strecke) und dann auf die
// Kurve gebogen: Mittellinie C(s) = (X(s), -s), seitlich entlang der Normalen. Dieselbe Rechnung gibt es als GLSL
// (Berge, Boden) und in JavaScript (Autos, Kamera, Maus, Partikel), damit alles exakt zusammenpasst.
//
// Die Kurve wiederholt sich nach PERIOD (Vielfaches der Bergstück-Länge): Kamera, Autos und Berge werden dann
// gemeinsam um PERIOD zurückgesetzt, damit die Zahlen klein bleiben.

export const PIECE = 162 // Länge eines Bergstücks (54 Reihen × 3)
export const PERIOD = PIECE * 9

const W1 = (2 * Math.PI * 3) / PERIOD
const W2 = (2 * Math.PI * 7) / PERIOD
const A1 = 36 // große, weite Kurven …
const A2 = 6 // … mit kleineren Wechseln dazwischen
const P2 = 1.3

/** Seitliche Lage der Mittellinie */
export const pathX = (s) => A1 * Math.sin(W1 * s) + A2 * Math.sin(W2 * s + P2)
/** Ableitung dX/ds */
export const pathSlope = (s) => A1 * W1 * Math.cos(W1 * s) + A2 * W2 * Math.cos(W2 * s + P2)
/** Krümmung (Vorzeichen: + = Linkskurve in Fahrtrichtung) */
export function pathCurvature(s) {
  const d1 = pathSlope(s)
  const d2 = -A1 * W1 * W1 * Math.sin(W1 * s) - A2 * W2 * W2 * Math.sin(W2 * s + P2)
  return d2 / Math.pow(1 + d1 * d1, 1.5)
}

/** Pfadraum (u seitlich, y, s) → Welt. out: { x, y, z } */
export function bend(u, y, s, out = {}) {
  const d = pathSlope(s)
  const L = Math.sqrt(1 + d * d)
  out.x = pathX(s) + u / L
  out.y = y
  out.z = -s + (u * d) / L
  return out
}

/** Fahrtrichtung der Strecke bei s als Gierwinkel (Konvention OMGO RACING: vorn = (sin yaw, cos yaw)) */
export const pathYaw = (s) => Math.atan2(pathSlope(s), -1)

/** Welt (x, z) → Pfadraum { s, u }; s0 = Startwert (letzte bekannte Lage) */
export function project(x, z, s0, out = {}) {
  let s = s0
  for (let i = 0; i < 4; i++) {
    const d = pathSlope(s)
    const dx = x - pathX(s)
    const dz = z + s
    // Newton auf (P - C(s)) · C'(s) = 0, C'(s) = (d, -1)
    s += (dx * d - dz) / (1 + d * d)
  }
  const d = pathSlope(s)
  const L = Math.sqrt(1 + d * d)
  out.s = s
  out.u = (x - pathX(s) + (z + s) * d) / L
  return out
}

/** GLSL: gleiche Kurve. bendPath(vec3 p) nimmt Pfadraum-Koordinaten (x = u, z = -s). */
export const BEND_GLSL = /* glsl */ `
  float pathX(float s) { return ${A1.toFixed(3)} * sin(${W1.toFixed(8)} * s) + ${A2.toFixed(3)} * sin(${W2.toFixed(8)} * s + ${P2.toFixed(3)}); }
  float pathSlope(float s) {
    return ${(A1 * W1).toFixed(8)} * cos(${W1.toFixed(8)} * s) + ${(A2 * W2).toFixed(8)} * cos(${W2.toFixed(8)} * s + ${P2.toFixed(3)});
  }
  vec3 bendPath(vec3 p) {
    float s = -p.z;
    float d = pathSlope(s);
    float L = sqrt(1.0 + d * d);
    return vec3(pathX(s) + p.x / L, p.y, -s + p.x * d / L);
  }
`
