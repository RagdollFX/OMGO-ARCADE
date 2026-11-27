// Kleine Geometrie-Helfer für Gebäudeseiten (reine Mathematik, von Generator und Mesher gemeinsam genutzt).
//
// Fassaden werden in Seitenkoordinaten beschrieben: u = von links nach rechts (von außen gesehen),
// v = Höhe, d = Abstand nach außen. Seiten: 'n' (−z), 's' (+z), 'w' (−x), 'e' (+x).

/** Länge einer Gebäudeseite (m) */
export const faceLen = (b, side) => (side === 'n' || side === 's' ? b.x1 - b.x0 : b.z1 - b.z0)

/** Seitenkoordinate (u, d) → Weltposition [x, z] */
export function facePoint(b, side, u, d = 0) {
  if (side === 's') return [b.x0 + u, b.z1 + d]
  if (side === 'n') return [b.x1 - u, b.z0 - d]
  if (side === 'e') return [b.x1 + d, b.z1 - u]
  return [b.x0 - d, b.z0 + u]
}

/** Blickrichtung nach außen als Gierwinkel (Modell-+z zeigt nach außen) */
export const FACE_YAW = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }

/** Außennormale */
export const FACE_NORMAL = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] }

export const SIDES = ['n', 's', 'w', 'e']
export const OPPOSITE = { n: 's', s: 'n', w: 'e', e: 'w' }

/** Auf das 1/4-m-Raster runden (Grundstücke, Gebäudekanten) */
export const snap = (v) => Math.round(v * 4) / 4
