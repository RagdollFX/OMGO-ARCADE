// OMGO SLICE: Kollisionen zwischen Fruchtstücken (Softbodies) und mit Bomben.
//
// Jedes Stück kennt seine Form exakt als Distanzfunktion in der Ruhelage:
//   Abstand zur ganzen Frucht (radial gemessen, Form wie in fruits.js) geschnitten (max) mit den Halbräumen
//   aller Schnittebenen, die zu diesem Stück geführt haben.
// Dazu gleichmäßig verteilte Punkte auf seiner Oberfläche – Schale und Schnittflächen –, die wie das Netz
// trilinear im Softbody-Gitter stecken und sich mit ihm verformen.
//
// Pro Teilschritt und Paar (in beide Richtungen):
//   Punkt von A (Welt) → Ruhelage von B, und zwar durch B's *verformtes* Gitter (Newton, softbody.js).
//   Liegt er in B (Distanz < Haut), werden beide auseinandergeschoben, entlang der Normalen der verformten
//   Oberfläche von B; schwere Stücke bewegen sich weniger. Die Verschiebung wird auf die Gitterpartikel
//   verteilt – deshalb dellen sich weiche Stücke beim Aufprall ein statt ineinanderzurutschen.
//   Den Geschwindigkeitsgewinn aus Kontakten begrenzt die Engine (MAX_CONTACT_DV,
//   Softbody.limitImpulse) – tiefe Überlappungen schießen Stücke deshalb nicht weg.
import { FRUITS } from './fruits.js'
import { CORNER_OFFSETS } from '../../../../shared/softbody/softbody.js'

const SKIN = 0.004 // Mindestabstand zwischen Oberflächen
const MAX_PUSH = 0.25 // größte Korrektur pro Punkt und Teilschritt (verhindert Explosionen bei tiefer Überlappung)
/** so viel schneller (m/s) als vor der Berührung darf ein Kontakt einen Körper höchstens machen */
export const MAX_CONTACT_DV = 3
const FRICTION = 0.25 // Anteil der tangentialen Relativbewegung, der pro Kontakt aufgehoben wird
// Anteil eines Kontaktschubs, der den ganzen Körper verschiebt (fester Kern). Der Rest dellt die Oberfläche
// an der Kontaktstelle ein. Ohne diesen Anteil würde ein weicher Körper beim Aufprall zerquetscht, weil nur
// die vordersten Partikel gebremst werden und der Rest weiterfliegt.
const CORE = 0.6

// Ganzkörper-Anteil sammeln (Mittel über alle Kontakte eines Körpers in diesem Durchgang)
function addCore(e, dx, dy, dz) {
  if (!e.core) e.core = [0, 0, 0, 0]
  e.core[0] += dx
  e.core[1] += dy
  e.core[2] += dz
  e.core[3]++
}

const dirTmp = { x: 0, y: 0, z: 0 }

/** Abstand eines Ruhepunkts zur Oberfläche der ganzen Frucht (negativ = innen), radial gemessen. */
export function fruitDistance(def, x, y, z) {
  const [a, b, c] = def.radii
  const len = Math.hypot(x, y, z)
  if (len < 1e-9) return -Math.min(a, b, c)
  let dx = x / a
  let dy = y / b
  let dz = z / c
  const q = Math.hypot(dx, dy, dz)
  dx /= q
  dy /= q
  dz /= q
  dirTmp.x = dx
  dirTmp.y = dy
  dirTmp.z = dz
  const s = def.shape ? def.shape(dirTmp) : 1
  return len - s * Math.hypot(dx * a, dy * b, dz * c)
}

/** Abstand zur Oberfläche eines Stücks: Frucht ∩ Halbräume der Schnittebenen. */
export function pieceDistance(collider, x, y, z) {
  let d = fruitDistance(collider.def, x, y, z)
  for (const pl of collider.planes) {
    const s = -pl.sign * (pl.n[0] * x + pl.n[1] * y + pl.n[2] * z + pl.d)
    if (s > d) d = s
  }
  return d
}

/** Normierter Gradient der Distanz (numerisch). */
export function pieceNormal(collider, x, y, z, out = [0, 0, 0]) {
  const e = 1e-3
  out[0] = pieceDistance(collider, x + e, y, z) - pieceDistance(collider, x - e, y, z)
  out[1] = pieceDistance(collider, x, y + e, z) - pieceDistance(collider, x, y - e, z)
  out[2] = pieceDistance(collider, x, y, z + e) - pieceDistance(collider, x, y, z - e)
  const l = Math.hypot(out[0], out[1], out[2]) || 1
  out[0] /= l
  out[1] /= l
  out[2] /= l
  return out
}

/** Punktabstand der Oberflächenpunkte einer Sorte (≈ 300 Punkte für eine ganze Frucht). */
export function sampleSpacing(fruitId) {
  const [a, b, c] = FRUITS[fruitId].radii
  return Math.cbrt(a * b * c) * 0.24
}

/**
 * Kollisionsform eines Stücks.
 * @param {string} fruitId
 * @param {{ n: number[], d: number, sign: number }[]} planes  Schnittebenen (Ruhelage), innen: sign·(n·p + d) ≥ 0
 * @param {Float32Array} positions  Netz des Stücks (für den Hüllquader)
 */
export function createCollider(fruitId, planes, positions) {
  const def = FRUITS[fruitId]
  const collider = { fruitId, def, planes, samples: null }
  const s = sampleSpacing(fruitId)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let o = 0; o < positions.length; o += 3) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], positions[o + a])
      max[a] = Math.max(max[a], positions[o + a])
    }
  }
  // Gitterpunkte in einer Schale um die Oberfläche auf die Oberfläche ziehen, dann ausdünnen
  const keep = new Map()
  const g = [0, 0, 0]
  const cell = s * 0.7
  for (let x = min[0] - s; x <= max[0] + s; x += s)
    for (let y = min[1] - s; y <= max[1] + s; y += s)
      for (let z = min[2] - s; z <= max[2] + s; z += s) {
        let px = x, py = y, pz = z
        let d = pieceDistance(collider, px, py, pz)
        if (Math.abs(d) > s * 0.8) continue
        for (let it = 0; it < 3 && Math.abs(d) > 1e-5; it++) {
          pieceNormal(collider, px, py, pz, g)
          px -= g[0] * d
          py -= g[1] * d
          pz -= g[2] * d
          d = pieceDistance(collider, px, py, pz)
        }
        if (Math.abs(d) > 2e-3) continue
        const key = `${Math.round(px / cell)},${Math.round(py / cell)},${Math.round(pz / cell)}`
        if (!keep.has(key)) keep.set(key, [px, py, pz])
      }
  collider.samples = new Float32Array([...keep.values()].flat())
  return collider
}

// ---------------------------------------------------------------------------------------------------
// Löser
// ---------------------------------------------------------------------------------------------------

const wpt = [0, 0, 0]
const wprev = [0, 0, 0]
const guess = [0, 0, 0]
const nrm = [0, 0, 0]
const jac = new Float64Array(9)
const cpos = [0, 0, 0]
const cprev = [0, 0, 0]
const located = { p: [0, 0, 0], cell: -1, u: 0, v: 0, w: 0, ok: false }
const wts = new Float64Array(8)

// Weltlage (aus x bzw. prev) eines eingebetteten Oberflächenpunkts
function samplePoint(arr, emb, s, out) {
  const u = emb.local[s * 3], v = emb.local[s * 3 + 1], w = emb.local[s * 3 + 2]
  out[0] = out[1] = out[2] = 0
  for (let k = 0; k < 8; k++) {
    const [ex, ey, ez] = CORNER_OFFSETS[k]
    const wt = (ex ? u : 1 - u) * (ey ? v : 1 - v) * (ez ? w : 1 - w)
    wts[k] = wt
    const o = (k < 4 ? emb.cellA[s * 4 + k] : emb.cellB[s * 4 + k - 4]) * 3
    out[0] += arr[o] * wt
    out[1] += arr[o + 1] * wt
    out[2] += arr[o + 2] * wt
  }
  return out
}

// Verschiebung eines eingebetteten Oberflächenpunkts auf seine 8 Partikel verteilen (Gewichte aus samplePoint)
function pushSample(x, emb, s, dx, dy, dz) {
  let sum = 0
  for (let k = 0; k < 8; k++) sum += wts[k] * wts[k]
  if (sum < 1e-9) return
  for (let k = 0; k < 8; k++) {
    const f = wts[k] / sum
    const o = (k < 4 ? emb.cellA[s * 4 + k] : emb.cellB[s * 4 + k - 4]) * 3
    x[o] += dx * f
    x[o + 1] += dy * f
    x[o + 2] += dz * f
  }
}

// Punkte von A gegen die Form von B (nur die Kandidaten, die zu Beginn des Frames in Reichweite lagen)
function resolve(A, B, candidates) {
  const body = A.body
  const emb = A.emb
  const samples = A.collider.samples
  const reach = B.radius + 0.05
  const reach2 = reach * reach
  const wa = B.mass / (A.mass + B.mass)
  const wb = 1 - wa
  const deepLimit = 0.25 * Math.min(A.radius, B.radius)
  let contacts = 0
  for (let ci = 0; ci < candidates.length; ci++) {
    const s = candidates[ci]
    samplePoint(body.x, emb, s, wpt)
    const ex = wpt[0] - B.center[0], ey = wpt[1] - B.center[1], ez = wpt[2] - B.center[2]
    if (ex * ex + ey * ey + ez * ez > reach2) continue
    if (B.bomb) {
      // Bombe: starre Kugel. Aufteilung nach Kollisionsmasse – die Bombe weicht als Ganzes aus (B.shift,
      // übernimmt die Engine), die Frucht wird eingedellt und geschoben
      const dist = Math.hypot(ex, ey, ez)
      const pen = B.radius + SKIN - dist
      if (pen <= 0 || dist < 1e-6) continue
      const push = Math.min(pen, MAX_PUSH) / dist
      const fa = wa
      const fb = 1 - wa
      samplePoint(body.x, emb, s, wpt)
      pushSample(body.x, emb, s, ex * push * fa * (1 - CORE), ey * push * fa * (1 - CORE), ez * push * fa * (1 - CORE))
      addCore(A, ex * push * fa * CORE, ey * push * fa * CORE, ez * push * fa * CORE)
      if (fb > 0) {
        if (!B.shift) B.shift = [0, 0, 0]
        B.shift[0] -= ex * push * fb
        B.shift[1] -= ey * push * fb
        B.shift[2] -= ez * push * fb
        B.center[0] -= ex * push * fb
        B.center[1] -= ey * push * fb
        B.center[2] -= ez * push * fb
      }
      contacts++
      continue
    }
    B.body.pointToRest(wpt, guess)
    if (pieceDistance(B.collider, guess[0], guess[1], guess[2]) > B.radius * 0.5) continue
    const loc = B.body.worldToRest(wpt, guess, located)
    const p = loc.ok ? loc.p : guess
    const d = pieceDistance(B.collider, p[0], p[1], p[2])
    if (d >= SKIN) continue
    // Normale der verformten Oberfläche: Kofaktor der Gitterableitung angewandt auf die Ruhenormale
    pieceNormal(B.collider, p[0], p[1], p[2], nrm)
    let nx, ny, nz
    if (loc.ok) {
      B.body.evalCell(loc.cell, loc.u, loc.v, loc.w, cpos, jac)
      const a0 = jac[0], a1 = jac[1], a2 = jac[2]
      const b0 = jac[3], b1 = jac[4], b2 = jac[5]
      const c0 = jac[6], c1 = jac[7], c2 = jac[8]
      nx = nrm[0] * (b1 * c2 - b2 * c1) + nrm[1] * (c1 * a2 - c2 * a1) + nrm[2] * (a1 * b2 - a2 * b1)
      ny = nrm[0] * (b2 * c0 - b0 * c2) + nrm[1] * (c2 * a0 - c0 * a2) + nrm[2] * (a2 * b0 - a0 * b2)
      nz = nrm[0] * (b0 * c1 - b1 * c0) + nrm[1] * (c0 * a1 - c1 * a0) + nrm[2] * (a0 * b1 - a1 * b0)
    } else {
      const m = B.body.rot
      nx = m[0] * nrm[0] + m[3] * nrm[1] + m[6] * nrm[2]
      ny = m[1] * nrm[0] + m[4] * nrm[1] + m[7] * nrm[2]
      nz = m[2] * nrm[0] + m[5] * nrm[1] + m[8] * nrm[2]
    }
    let nl = Math.hypot(nx, ny, nz)
    if (nl < 1e-9) continue
    nx /= nl
    ny /= nl
    nz /= nl
    // Tief ineinander (z. B. nach einem Gedränge mehrerer Stücke): die Oberflächennormale zeigt für Punkte jenseits
    // der Mitte von B zur falschen Seite hinaus, die Schübe heben sich auf. Dann entlang der Verbindungslinie
    // der Mittelpunkte trennen – das löst jede Verhakung.
    if (-d > deepLimit) {
      const cx = A.center[0] - B.center[0], cy = A.center[1] - B.center[1], cz = A.center[2] - B.center[2]
      nl = Math.hypot(cx, cy, cz)
      if (nl > 1e-6) {
        const t = Math.min(1, (-d - deepLimit) / deepLimit)
        nx = nx * (1 - t) + (cx / nl) * t
        ny = ny * (1 - t) + (cy / nl) * t
        nz = nz * (1 - t) + (cz / nl) * t
        nl = Math.hypot(nx, ny, nz) || 1
        nx /= nl
        ny /= nl
        nz /= nl
      }
    }
    const pen = Math.min(SKIN - d, MAX_PUSH)
    // Reibung: tangentiale Relativbewegung in diesem Teilschritt teilweise aufheben
    samplePoint(body.prev, emb, s, wprev)
    let tx = 0, ty = 0, tz = 0
    if (loc.ok) {
      B.body.evalCell(loc.cell, loc.u, loc.v, loc.w, cpos)
      const xb = B.body.x
      B.body.x = B.body.prev
      B.body.evalCell(loc.cell, loc.u, loc.v, loc.w, cprev)
      B.body.x = xb
      const rx = (wpt[0] - wprev[0]) - (cpos[0] - cprev[0])
      const ry = (wpt[1] - wprev[1]) - (cpos[1] - cprev[1])
      const rz = (wpt[2] - wprev[2]) - (cpos[2] - cprev[2])
      const rn = rx * nx + ry * ny + rz * nz
      tx = (rx - rn * nx) * FRICTION
      ty = (ry - rn * ny) * FRICTION
      tz = (rz - rn * nz) * FRICTION
    }
    samplePoint(body.x, emb, s, wpt) // Gewichte für pushSample
    if (loc.ok) {
      const ax = (nx * pen - tx) * wa, ay = (ny * pen - ty) * wa, az = (nz * pen - tz) * wa
      const bx = (-nx * pen + tx) * wb, by = (-ny * pen + ty) * wb, bz = (-nz * pen + tz) * wb
      pushSample(body.x, emb, s, ax * (1 - CORE), ay * (1 - CORE), az * (1 - CORE))
      B.body.applyAt(loc.cell, loc.u, loc.v, loc.w, bx * (1 - CORE), by * (1 - CORE), bz * (1 - CORE))
      addCore(A, ax * CORE, ay * CORE, az * CORE)
      addCore(B, bx * CORE, by * CORE, bz * CORE)
    } else {
      // Punkt ließ sich nicht im verformten Gitter von B finden: trotzdem nach Masse aufteilen – A wird
      // eingedellt und geschoben, B weicht als Ganzes aus (sonst bekäme das schwere Stück den vollen Stoß)
      pushSample(body.x, emb, s, nx * pen * wa * (1 - CORE), ny * pen * wa * (1 - CORE), nz * pen * wa * (1 - CORE))
      addCore(A, nx * pen * wa * CORE, ny * pen * wa * CORE, nz * pen * wa * CORE)
      addCore(B, -nx * pen * wb, -ny * pen * wb, -nz * pen * wb)
    }
    contacts++
  }
  return contacts
}

/**
 * Mögliche Paare (Hüllkugeln überlappen, mit Reserve für die Bewegung in diesem Frame).
 * entries: { body?, collider?, emb?, mass, center: number[3], radius, bomb?: true, moving: number }
 */
/**
 * Kollisionsmasse: Wer gerade hochfliegt, setzt sich durch. Ganze Früchte im Steigflug sind schwer, alles was
 * fällt oder schon geschnitten ist, ist leicht. So kann ein herunterfallendes Stück eine hochfliegende Frucht
 * nie wieder nach unten drücken (sie würde sonst unten aus dem Bild fallen und als verfehlt zählen).
 * @param {number} volume  echtes Volumen (Ruhelage)
 * @param {boolean} whole   ganze Frucht/Bombe (noch nicht geschnitten)
 * @param {boolean} rising  steigt noch und hat ihren Scheitelpunkt nie erreicht. Wichtig: nicht die momentane
 *   Geschwindigkeit nehmen – eine fallende Frucht, die kurz hochgeschubst wird, würde sonst schlagartig
 *   schwer und die schiebende Frucht mit voller Wucht nach unten schleudern.
 */
export function collisionMass(volume, whole, rising) {
  // Steigend : fallend ≈ 1000 : 1 – ein Zusammenstoß ist inelastisch, jede steigende Frucht gibt ihren Anteil der
  // Aufprallgeschwindigkeit ab. Auch eine sechsmal größere fallende Melone darf eine Orange nicht spürbar bremsen.
  if (whole) return volume * (rising ? 1 : 0.001)
  return volume * (rising ? 0.002 : 0.0005)
}

export function findPairs(entries, margin = 0.1) {
  const pairs = []
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i]
      const b = entries[j]
      if (a.bomb && b.bomb) continue
      const r = a.radius + b.radius + margin + (a.moving || 0) + (b.moving || 0)
      const dx = a.center[0] - b.center[0], dy = a.center[1] - b.center[1], dz = a.center[2] - b.center[2]
      if (dx * dx + dy * dy + dz * dz < r * r) pairs.push(a.bomb ? [b, a] : [a, b])
    }
  }
  return pairs
}

// Oberflächenpunkte von A, die B in diesem Frame erreichen können (Hüllkugel + Bewegung)
function candidatesFor(A, B) {
  const count = A.collider.samples.length / 3
  const reach = B.radius + 0.08 + (A.moving || 0) + (B.moving || 0)
  const reach2 = reach * reach
  const list = []
  for (let s = 0; s < count; s++) {
    samplePoint(A.body.x, A.emb, s, wpt)
    const ex = wpt[0] - B.center[0], ey = wpt[1] - B.center[1], ez = wpt[2] - B.center[2]
    if (ex * ex + ey * ey + ez * ez <= reach2) list.push(s)
  }
  return list
}

/** Alle Paare eines Teilschritts auflösen. Gibt die Zahl der Kontakte zurück. */
export function solveContacts(pairs) {
  let contacts = 0
  // Schwerpunkte pro Teilschritt nachführen (die Drehung vom Frameanfang reicht als Startwert)
  const seen = new Set()
  for (const pair of pairs) {
    for (const e of pair) {
      if (e.bomb || seen.has(e)) continue
      seen.add(e)
      e.body.updateCenter()
      e.body.toWorld(e.restCenter, e.center)
    }
  }
  for (const pair of pairs) {
    const [a, b] = pair
    // Kandidaten einmal pro Frame (erster Teilschritt), danach nur noch diese Punkte prüfen
    if (!pair.ab) {
      pair.ab = candidatesFor(a, b)
      pair.ba = b.bomb ? [] : candidatesFor(b, a)
    }
    if (pair.ab.length) contacts += resolve(a, b, pair.ab)
    if (pair.ba.length) contacts += resolve(b, a, pair.ba)
  }
  // Ganzkörper-Anteil anwenden: jeder Körper wird um den mittleren Kernschub seiner Kontakte verschoben
  for (const e of seen) {
    if (!e.core || !e.core[3]) continue
    const k = 1 / e.core[3]
    const dx = e.core[0] * k, dy = e.core[1] * k, dz = e.core[2] * k
    const x = e.body.x
    for (let i = 0; i < x.length; i += 3) {
      x[i] += dx
      x[i + 1] += dy
      x[i + 2] += dz
    }
    e.core[0] = e.core[1] = e.core[2] = e.core[3] = 0
  }
  return contacts
}
