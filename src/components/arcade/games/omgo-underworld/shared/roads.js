// Straßennetz für Verkehr und Fußgänger: Kreuzungen, Fahrspuren, Abbiegebögen, Ampelphasen (reine Logik).
//
// Kreuzungen liegen auf dem Zellraster (Knoten gx, gz = 0 … GRID, Position gx·64, gz·64). Jede Kante zwischen
// zwei benachbarten Knoten ist eine Straße mit zwei Fahrspuren (Rechtsverkehr, Spurmitte 1,5 m rechts der
// Mittellinie; die äußere Spur ist Parkspur). Abbiegen = quadratischer Bézierbogen durch das Kreuzungsviereck.
// Ampeln: jede Kreuzung schaltet Nord-Süd und Ost-West abwechselnd (eigener Versatz je Kreuzung); Kreuzungen
// zwischen ländlichen Zellen haben keine Ampel (immer frei).
import { CITY } from './config.js'
import { cellDistrict } from './districts.js'
import { hash2 } from '../../omgo-farm/shared/rng.js'

export const NODES = CITY.grid // höchster Knotenindex
const C = CITY.cell
export const HR = CITY.halfRoad
export const LANE = 1.5 // Abstand Spurmitte – Mittellinie
export const STOP = HR + 4.6 // Haltelinie (Abstand der Fahrzeugfront zur Kreuzungsmitte)

/** Richtungen: 0 Ost (+x), 1 Süd (+z), 2 West (−x), 3 Nord (−z) */
export const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]
export const axisOf = (d) => (d % 2 === 0 ? 'ew' : 'ns')
/** rechts von Fahrtrichtung d */
export const rightOf = (d) => [-DIRS[d][1], DIRS[d][0]]
export const validNode = (gx, gz) => gx >= 0 && gz >= 0 && gx <= NODES && gz <= NODES

/** Weltposition auf einer Kante: von Knoten (gx, gz) in Richtung d, s Meter ab Kreuzungsmitte, Spur rechts */
export function lanePoint(gx, gz, d, s, out = {}) {
  const [dx, dz] = DIRS[d]
  const [rx, rz] = rightOf(d)
  out.x = gx * C + dx * s + rx * LANE
  out.z = gz * C + dz * s + rz * LANE
  out.yaw = Math.atan2(dx, dz)
  return out
}

/** Abbiegebogen an Knoten (gx, gz): Einfahrt aus Richtung d, Ausfahrt Richtung d2 */
export function turnPath(gx, gz, d, d2) {
  const [dx, dz] = DIRS[d]
  const [ex, ez] = DIRS[d2]
  const [rx, rz] = rightOf(d)
  const [r2x, r2z] = rightOf(d2)
  const cx = gx * C
  const cz = gz * C
  const p0 = [cx - dx * HR + rx * LANE, cz - dz * HR + rz * LANE]
  const p2 = [cx + ex * HR + r2x * LANE, cz + ez * HR + r2z * LANE]
  const p1 =
    d === d2
      ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2]
      : [cx + rx * LANE + r2x * LANE, cz + rz * LANE + r2z * LANE]
  // Länge durch Abtasten
  let len = 0
  let px = p0[0]
  let pz = p0[1]
  for (let k = 1; k <= 12; k++) {
    const q = bezier(p0, p1, p2, k / 12)
    len += Math.hypot(q.x - px, q.z - pz)
    px = q.x
    pz = q.z
  }
  return { p0, p1, p2, len, d, d2 }
}

export function bezier(p0, p1, p2, t, out = {}) {
  const u = 1 - t
  out.x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0]
  out.z = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
  const tx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])
  const tz = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])
  out.yaw = Math.atan2(tx, tz)
  return out
}

/** Ländliche Kreuzung (alle vier Nachbarzellen Außenbezirk/Kulisse): keine Ampel */
export function isRuralNode(gx, gz) {
  for (const [i, j] of [
    [gx - 1, gz - 1],
    [gx, gz - 1],
    [gx - 1, gz],
    [gx, gz],
  ]) {
    const d = cellDistrict(i, j)
    if (d !== 'edge' && d !== 'outskirts') return false
  }
  return true
}

export const SIGNAL = { green: 10, yellow: 2.5, clear: 1.5 }
const CYCLE = 2 * (SIGNAL.green + SIGNAL.yellow + SIGNAL.clear)

/** Ampel einer Achse ('ns' | 'ew') an Knoten (gx, gz) zur Zeit t (Sekunden): 'green' | 'yellow' | 'red' */
export function signalState(gx, gz, axis, t, seed = CITY.seed) {
  if (isRuralNode(gx, gz)) return 'green'
  const ph = (((t + hash2(gx, gz, seed + 11) * CYCLE) % CYCLE) + CYCLE) % CYCLE
  const half = SIGNAL.green + SIGNAL.yellow + SIGNAL.clear
  const mine = axis === 'ns' ? ph : (ph + half) % CYCLE
  if (mine < SIGNAL.green) return 'green'
  if (mine < SIGNAL.green + SIGNAL.yellow) return 'yellow'
  return 'red'
}

/** Dürfen Fußgänger eine Straße der Achse axis queren? (wenn deren Autoverkehr Rot hat) */
export const walkAllowed = (gx, gz, roadAxis, t, seed) =>
  signalState(gx, gz, roadAxis, t, seed) === 'red' && !isRuralNode(gx, gz)

/** Tempolimit einer Kante (m/s): Stadt ≈ 50 km/h, Land ≈ 80 km/h */
export function speedLimit(gx, gz, d) {
  const [dx, dz] = DIRS[d]
  const mx = (gx + dx / 2) * C
  const mz = (gz + dz / 2) * C
  const near = [
    cellDistrict(Math.floor((mx - 1) / C), Math.floor((mz - 1) / C)),
    cellDistrict(Math.floor((mx + 1) / C), Math.floor((mz + 1) / C)),
  ]
  return near.every((x) => x === 'outskirts' || x === 'edge') ? 21 : 13.5
}
