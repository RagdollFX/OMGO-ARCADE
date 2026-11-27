// Softbody-Physik (Lattice Shape Matching, nach Rivers & James "FastLSM"). Ursprünglich für die Früchte in OMGO SLICE,
// genutzt auch vom OMG-Blob im leeren Zustand der Creative-Liste.
//
// Jede Frucht steckt in einem regelmäßigen Würfelgitter (Ruhelage im lokalen Raum der ganzen Frucht).
// Behalten werden nur Würfel, die ein Stück der Frucht enthalten. Die Ecken der Würfel sind Partikel.
//
// Pro Teilschritt:
//   1. Partikel fliegen frei (Schwerkraft, Geschwindigkeit).
//   2. Jeder Würfel sucht die Drehung, mit der seine Ruheform am besten zu den 8 aktuellen Ecken passt
//      (Polarzerlegung, warmgestartet per Quaternion) und schlägt Zielpositionen vor. Jedes Partikel geht
//      anteilig zum Mittel der Ziele aller angrenzenden Würfel. Kleine Würfel = lokale Beulen und Wackeln,
//      Überlappung = zusammenhängender Körper.
//   3. Ein schwacher Zug zur Gesamtform (globales Shape Matching) verhindert, dass große Früchte wie Gelee
//      durchhängen.
//   4. Geschwindigkeit = Weg / Zeit (Position Based Dynamics). Gedämpft wird nur die Verformung,
//      nicht Flug und Drehung.
//
// Das sichtbare Netz wird trilinear in die Würfel eingebettet (embed). Die Verformung selbst rechnet der
// Vertex-Shader aus einer Textur mit den Partikelpositionen (fruits.js).
//
// Schnitt: Würfel, die die Schnittebene berühren, gehören zu beiden Hälften. Beide Hälften übernehmen den
// aktuellen Zustand ihrer Partikel – Bewegung und Verformung laufen nahtlos weiter.

export const CORNER_OFFSETS = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
]
const CORNERS = CORNER_OFFSETS

// ---------------------------------------------------------------------------------------------------
// Kleine Vektor-/Quaternion-Helfer (ohne three.js, damit Worker und Tests sie nutzen können)
// ---------------------------------------------------------------------------------------------------

/** Rotationsmatrix-Spalten aus Quaternion q = [x, y, z, w] → out[0..8] spaltenweise */
export function quatToMat(q, out) {
  const [x, y, z, w] = q
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2
  const yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  out[0] = 1 - (yy + zz); out[1] = xy + wz; out[2] = xz - wy
  out[3] = xy - wz; out[4] = 1 - (xx + zz); out[5] = yz + wx
  out[6] = xz + wy; out[7] = yz - wx; out[8] = 1 - (xx + yy)
  return out
}

const R = new Float64Array(9)
const WEIGHTS = new Float64Array(8)
const SCRATCH_POS = [0, 0, 0]
const SCRATCH_R = [0, 0, 0]
const SCRATCH_J = new Float64Array(9)

/**
 * Drehanteil einer 3×3-Matrix A (spaltenweise) – Müller et al. 2016, "A Robust Method to Extract the
 * Rotational Part of Deformations". q wird als Startwert benutzt und überschrieben.
 */
export function extractRotation(A, q, iterations = 8) {
  for (let it = 0; it < iterations; it++) {
    quatToMat(q, R)
    // omega = Σ r_i × a_i / |Σ r_i · a_i|
    let ox = 0, oy = 0, oz = 0, dot = 0
    for (let c = 0; c < 3; c++) {
      const rx = R[c * 3], ry = R[c * 3 + 1], rz = R[c * 3 + 2]
      const ax = A[c * 3], ay = A[c * 3 + 1], az = A[c * 3 + 2]
      ox += ry * az - rz * ay
      oy += rz * ax - rx * az
      oz += rx * ay - ry * ax
      dot += rx * ax + ry * ay + rz * az
    }
    const inv = 1 / (Math.abs(dot) + 1e-9)
    ox *= inv; oy *= inv; oz *= inv
    const w = Math.hypot(ox, oy, oz)
    if (w < 1e-6) break
    const s = Math.sin(w / 2) / w
    const dx = ox * s, dy = oy * s, dz = oz * s, dw = Math.cos(w / 2)
    // q = dq * q
    const [qx, qy, qz, qw] = q
    q[0] = dw * qx + dx * qw + dy * qz - dz * qy
    q[1] = dw * qy - dx * qz + dy * qw + dz * qx
    q[2] = dw * qz + dx * qy - dy * qx + dz * qw
    q[3] = dw * qw - dx * qx - dy * qy - dz * qz
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1
    q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l
  }
  return q
}

// ---------------------------------------------------------------------------------------------------
// Gitter
// ---------------------------------------------------------------------------------------------------

/**
 * Würfelgitter um ein Netz bauen.
 * @param {Float32Array} positions  Ecken des Netzes (Ruhelage)
 * @param {(x:number, y:number, z:number) => boolean} inside  liegt ein Punkt im Inneren?
 * @param {number} cellsAcross  ungefähr so viele Würfel über die längste Achse
 * @returns {{ origin: number[], h: number, dims: number[], cellKeys: Int32Array, corners: Int32Array, rest: Float32Array }}
 */
export function buildLattice(positions, inside, cellsAcross = 6.5) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let o = 0; o < positions.length; o += 3) {
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], positions[o + a])
      max[a] = Math.max(max[a], positions[o + a])
    }
  }
  const h = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / cellsAcross
  // Gitter mittig um das Netz legen
  const dims = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / h + 1e-6))
  const origin = [0, 1, 2].map((a) => (min[a] + max[a]) / 2 - (dims[a] * h) / 2)
  const [nx, ny, nz] = dims

  const keep = new Uint8Array(nx * ny * nz)
  for (let o = 0; o < positions.length; o += 3) {
    const i = Math.min(nx - 1, Math.floor((positions[o] - origin[0]) / h))
    const j = Math.min(ny - 1, Math.floor((positions[o + 1] - origin[1]) / h))
    const k = Math.min(nz - 1, Math.floor((positions[o + 2] - origin[2]) / h))
    keep[i + nx * (j + ny * k)] = 1
  }
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const cx = origin[0] + (i + 0.5) * h
        const cy = origin[1] + (j + 0.5) * h
        const cz = origin[2] + (k + 0.5) * h
        if (inside(cx, cy, cz)) keep[i + nx * (j + ny * k)] = 1
      }

  const nodeIndex = new Map()
  const rest = []
  const cellKeys = []
  const corners = []
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const key = i + nx * (j + ny * k)
        if (!keep[key]) continue
        cellKeys.push(key)
        for (const [dx, dy, dz] of CORNERS) {
          const node = i + dx + (nx + 1) * (j + dy + (ny + 1) * (k + dz))
          let idx = nodeIndex.get(node)
          if (idx === undefined) {
            idx = rest.length / 3
            nodeIndex.set(node, idx)
            rest.push(origin[0] + (i + dx) * h, origin[1] + (j + dy) * h, origin[2] + (k + dz) * h)
          }
          corners.push(idx)
        }
      }
  return {
    origin,
    h,
    dims,
    cellKeys: new Int32Array(cellKeys),
    corners: new Int32Array(corners),
    rest: new Float32Array(rest),
  }
}

/**
 * Netz trilinear in das Gitter einbetten. Pro Ecke: 8 Partikelindizes (cellA = Ecken 0–3, cellB = 4–7)
 * und lokale Koordinaten im Würfel. Ecken außerhalb aller Würfel nehmen den nächstgelegenen Würfel
 * (lineare Fortsetzung).
 */
export function embed(positions, lattice) {
  const { origin, h, dims, cellKeys, corners } = lattice
  const [nx, ny, nz] = dims
  const cellOf = new Map()
  for (let c = 0; c < cellKeys.length; c++) cellOf.set(cellKeys[c], c)
  const count = positions.length / 3
  const cellA = new Float32Array(count * 4)
  const cellB = new Float32Array(count * 4)
  const local = new Float32Array(count * 3)

  for (let v = 0; v < count; v++) {
    const px = positions[v * 3], py = positions[v * 3 + 1], pz = positions[v * 3 + 2]
    const fi = (px - origin[0]) / h
    const fj = (py - origin[1]) / h
    const fk = (pz - origin[2]) / h
    let i = Math.floor(fi), j = Math.floor(fj), k = Math.floor(fk)
    let cell = i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz ? cellOf.get(i + nx * (j + ny * k)) : undefined
    if (cell === undefined) {
      // nächster vorhandener Würfel in der Umgebung
      let best = Infinity
      for (let r = 1; r <= 3 && cell === undefined; r++) {
        for (let dk = -r; dk <= r; dk++)
          for (let dj = -r; dj <= r; dj++)
            for (let di = -r; di <= r; di++) {
              const a = i + di, b = j + dj, c = k + dk
              if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) continue
              const idx = cellOf.get(a + nx * (b + ny * c))
              if (idx === undefined) continue
              const d = (a + 0.5 - fi) ** 2 + (b + 0.5 - fj) ** 2 + (c + 0.5 - fk) ** 2
              if (d < best) {
                best = d
                cell = idx
              }
            }
      }
      if (cell === undefined) cell = 0
      const key = cellKeys[cell]
      i = key % nx
      j = Math.floor(key / nx) % ny
      k = Math.floor(key / (nx * ny))
    }
    for (let c = 0; c < 4; c++) {
      cellA[v * 4 + c] = corners[cell * 8 + c]
      cellB[v * 4 + c] = corners[cell * 8 + 4 + c]
    }
    local[v * 3] = fi - i
    local[v * 3 + 1] = fj - j
    local[v * 3 + 2] = fk - k
  }
  return { cellA, cellB, local }
}

/** Trilineare Interpolation einer eingebetteten Ecke aus Partikelpositionen (Test und CPU-Abfragen). */
export function interpolate(points, emb, v, out = [0, 0, 0]) {
  const u = emb.local[v * 3], w1 = emb.local[v * 3 + 1], w2 = emb.local[v * 3 + 2]
  const idx = [
    emb.cellA[v * 4], emb.cellA[v * 4 + 1], emb.cellA[v * 4 + 2], emb.cellA[v * 4 + 3],
    emb.cellB[v * 4], emb.cellB[v * 4 + 1], emb.cellB[v * 4 + 2], emb.cellB[v * 4 + 3],
  ]
  out[0] = out[1] = out[2] = 0
  for (let c = 0; c < 8; c++) {
    const [dx, dy, dz] = CORNERS[c]
    const wgt = (dx ? u : 1 - u) * (dy ? w1 : 1 - w1) * (dz ? w2 : 1 - w2)
    const p = idx[c] * 3
    out[0] += points[p] * wgt
    out[1] += points[p + 1] * wgt
    out[2] += points[p + 2] * wgt
  }
  return out
}

// ---------------------------------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------------------------------

export class Softbody {
  /**
   * @param {ReturnType<typeof buildLattice>} lattice
   * @param {{ stiffness?: number, global?: number, damping?: number }} params
   */
  /**
   * Festigkeit als Eigenfrequenz in Hertz (wie schnell ein Würfel zurückschwingt) – unabhängig von der Zahl
   * der Teilschritte: Steifigkeit pro Teilschritt k = (2π·f·h)². globalFrequency hält die Gesamtform,
   * damping dämpft nur die Verformung (pro Sekunde).
   */
  constructor(lattice, { frequency = 5, globalFrequency = 1.5, damping = 2, strainLimit = 0.32 } = {}) {
    this.lattice = lattice
    this.frequency = frequency
    this.globalFrequency = globalFrequency
    this.stiffness = 1
    this.globalStiffness = 0
    this.damping = damping
    const n = lattice.rest.length / 3
    const cells = lattice.cellKeys.length
    this.count = n
    this.x = new Float32Array(n * 3)
    this.v = new Float32Array(n * 3)
    this.prev = new Float32Array(n * 3)
    this.goal = new Float32Array(n * 3)
    this.cellQ = new Float32Array(cells * 4)
    for (let c = 0; c < cells; c++) this.cellQ[c * 4 + 3] = 1
    this.share = new Float32Array(n) // in wie vielen Würfeln steckt ein Partikel
    for (let i = 0; i < lattice.corners.length; i++) this.share[lattice.corners[i]]++
    // Ruheschwerpunkt
    this.restCenter = [0, 0, 0]
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) this.restCenter[a] += lattice.rest[i * 3 + a] / n
    // Größe (für die Dehnungsgrenze)
    this.restRadius = 0
    for (let i = 0; i < n; i++) {
      const dx = lattice.rest[i * 3] - this.restCenter[0]
      const dy = lattice.rest[i * 3 + 1] - this.restCenter[1]
      const dz = lattice.rest[i * 3 + 2] - this.restCenter[2]
      this.restRadius = Math.max(this.restRadius, Math.hypot(dx, dy, dz))
    }
    this.strainLimit = strainLimit // höchstens so viel (Anteil der Größe) darf ein Partikel von der Gesamtform abweichen
    // Lage der Gesamtform
    this.q = [0, 0, 0, 1]
    this.center = [0, 0, 0]
    this.rot = new Float64Array(9)
    quatToMat(this.q, this.rot)
  }

  /** Körper starr platzieren: Position des Ruheschwerpunkts, Drehung, Geschwindigkeit, Winkelgeschwindigkeit. */
  place(position, quaternion, velocity = [0, 0, 0], angular = [0, 0, 0]) {
    const m = quatToMat(quaternion, new Float64Array(9))
    const rest = this.lattice.rest
    const c0 = this.restCenter
    for (let i = 0; i < this.count; i++) {
      const rx = rest[i * 3] - c0[0], ry = rest[i * 3 + 1] - c0[1], rz = rest[i * 3 + 2] - c0[2]
      const wx = m[0] * rx + m[3] * ry + m[6] * rz
      const wy = m[1] * rx + m[4] * ry + m[7] * rz
      const wz = m[2] * rx + m[5] * ry + m[8] * rz
      this.x[i * 3] = position[0] + wx
      this.x[i * 3 + 1] = position[1] + wy
      this.x[i * 3 + 2] = position[2] + wz
      this.v[i * 3] = velocity[0] + angular[1] * wz - angular[2] * wy
      this.v[i * 3 + 1] = velocity[1] + angular[2] * wx - angular[0] * wz
      this.v[i * 3 + 2] = velocity[2] + angular[0] * wy - angular[1] * wx
    }
    this.q = [...quaternion]
    // Würfel starten in derselben Drehung (das Verfahren holt pro Iteration nur einen Teil des Winkels auf)
    for (let c = 0; c < this.cellQ.length / 4; c++) this.cellQ.set(quaternion, c * 4)
    this.updateFrame()
  }

  /** Lage der Gesamtform (Schwerpunkt + Drehung) aus den aktuellen Partikeln. */
  updateFrame(iterations = 8) {
    const n = this.count
    const x = this.x
    const rest = this.lattice.rest
    const c0 = this.restCenter
    const c = [0, 0, 0]
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) c[a] += x[i * 3 + a] / n
    const A = new Float64Array(9)
    for (let i = 0; i < n; i++) {
      const px = x[i * 3] - c[0], py = x[i * 3 + 1] - c[1], pz = x[i * 3 + 2] - c[2]
      const qx = rest[i * 3] - c0[0], qy = rest[i * 3 + 1] - c0[1], qz = rest[i * 3 + 2] - c0[2]
      A[0] += px * qx; A[1] += py * qx; A[2] += pz * qx
      A[3] += px * qy; A[4] += py * qy; A[5] += pz * qy
      A[6] += px * qz; A[7] += py * qz; A[8] += pz * qz
    }
    extractRotation(A, this.q, iterations)
    quatToMat(this.q, this.rot)
    this.center = c
  }

  /** Ruhepunkt (lokaler Raum der Frucht) → Welt, über die Lage der Gesamtform. */
  toWorld(p, out = [0, 0, 0]) {
    const m = this.rot
    const c0 = this.restCenter
    const rx = p[0] - c0[0], ry = p[1] - c0[1], rz = p[2] - c0[2]
    out[0] = this.center[0] + m[0] * rx + m[3] * ry + m[6] * rz
    out[1] = this.center[1] + m[1] * rx + m[4] * ry + m[7] * rz
    out[2] = this.center[2] + m[2] * rx + m[5] * ry + m[8] * rz
    return out
  }

  /** Weltrichtung → Ruherichtung (transponierte Drehung). */
  dirToRest(d, out = [0, 0, 0]) {
    const m = this.rot
    out[0] = m[0] * d[0] + m[1] * d[1] + m[2] * d[2]
    out[1] = m[3] * d[0] + m[4] * d[1] + m[5] * d[2]
    out[2] = m[6] * d[0] + m[7] * d[1] + m[8] * d[2]
    return out
  }

  /** Weltpunkt → Ruhelage (starre Näherung). */
  pointToRest(p, out = [0, 0, 0]) {
    const m = this.rot
    const dx = p[0] - this.center[0], dy = p[1] - this.center[1], dz = p[2] - this.center[2]
    out[0] = m[0] * dx + m[1] * dy + m[2] * dz + this.restCenter[0]
    out[1] = m[3] * dx + m[4] * dy + m[5] * dz + this.restCenter[1]
    out[2] = m[6] * dx + m[7] * dy + m[8] * dz + this.restCenter[2]
    return out
  }

  /** Nur den Schwerpunkt nachführen (billig, pro Teilschritt vor den Kollisionen). Drehung bleibt vom Frame. */
  updateCenter() {
    const { x } = this
    const n = this.count
    let cx = 0, cy = 0, cz = 0
    for (let i = 0; i < n; i++) {
      cx += x[i * 3]
      cy += x[i * 3 + 1]
      cz += x[i * 3 + 2]
    }
    this.center = [cx / n, cy / n, cz / n]
  }

  // ---------- Teilschritte ----------
  // Mehrere Körper werden gemeinsam simuliert (Kollisionen dazwischen), deshalb ist ein Teilschritt in drei
  // Teile zerlegt: predict → solveShape → (Kollisionen) → finish. step() fasst das für einen Körper zusammen.

  /** Teilschritt, Teil 1: frei fliegen (Schwerkraft), alte Lage merken. */
  predict(h, gravity) {
    const { x, v, prev } = this
    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      prev[o] = x[o]
      prev[o + 1] = x[o + 1]
      prev[o + 2] = x[o + 2]
      v[o + 1] -= gravity * h
      x[o] += v[o] * h
      x[o + 1] += v[o + 1] * h
      x[o + 2] += v[o + 2] * h
    }
  }

  /**
   * Teilschritt, Teil 2: Formerhaltung. PBD verliert bei Drehung in der Projektion etwas Drehimpuls (Sehne
   * statt Bogen); die Würfelkräfte sind innere Kräfte, also wird der Drehimpuls von vor der Projektion
   * wiederhergestellt. Kollisionen kommen danach – deren Drehmoment bleibt erhalten.
   */
  solveShape(h) {
    this.stiffness = Math.min(1, (2 * Math.PI * this.frequency * h) ** 2)
    this.globalStiffness = Math.min(1, (2 * Math.PI * this.globalFrequency * h) ** 2)
    const before = this.pseudoMomentum(h)
    this.matchCells()
    this.matchGlobal()
    const after = this.pseudoMomentum(h)
    const dw = solve3(after.I, [before.L[0] - after.L[0], before.L[1] - after.L[1], before.L[2] - after.L[2]])
    const { x } = this
    const c = after.c
    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      const rx = x[o] - c[0], ry = x[o + 1] - c[1], rz = x[o + 2] - c[2]
      x[o] += (dw[1] * rz - dw[2] * ry) * h
      x[o + 1] += (dw[2] * rx - dw[0] * rz) * h
      x[o + 2] += (dw[0] * ry - dw[1] * rx) * h
    }
  }

  /** Teilschritt, Teil 3: Geschwindigkeit aus dem zurückgelegten Weg. */
  finish(h) {
    const { x, v, prev } = this
    const inv = 1 / h
    for (let i = 0; i < this.count * 3; i++) v[i] = (x[i] - prev[i]) * inv
  }

  /** Vor den Teilschritten eines Frames: mittlere Geschwindigkeit merken (für limitImpulse). */
  beginFrame() {
    const { v } = this
    const n = this.count
    let x = 0, y = 0, z = 0
    for (let i = 0; i < n; i++) {
      x += v[i * 3]
      y += v[i * 3 + 1]
      z += v[i * 3 + 2]
    }
    this.frameV = [x / n, y / n, z / n]
  }

  /**
   * Nach den Teilschritten, vor endFrame: Die Formerhaltung ändert die mittlere Geschwindigkeit nicht – was
   * über die Schwerkraft hinaus dazukam, stammt aus Kollisionen. Kontakte dürfen einen Körper beliebig
   * bremsen und umlenken, ihn aber höchstens um gain (m/s) schneller machen als vor der Berührung
   * (refSpeed, gemerkt im letzten Frame ohne Kontakt). Ein Stück, das aus einer tiefen Überlappung oder von
   * einer schweren, hochfliegenden Frucht herausgedrückt wird, schießt so nicht mehr davon; normale
   * Aufpralle prallen weiter ab. Die Lage bleibt korrigiert, nur der Schwung wird gekappt.
   */
  limitImpulse(dt, gravity, gain) {
    if (!this.frameV) return
    const { v } = this
    const n = this.count
    let x = 0, y = 0, z = 0
    for (let i = 0; i < n; i++) {
      x += v[i * 3]
      y += v[i * 3 + 1]
      z += v[i * 3 + 2]
    }
    // ohne Kontakt erwartet: Geschwindigkeit vom Frameanfang plus Schwerkraft
    const ex = this.frameV[0], ey = this.frameV[1] - gravity * dt, ez = this.frameV[2]
    const dx = x / n - ex, dy = y / n - ey, dz = z / n - ez
    const speedNow = Math.hypot(x / n, y / n, z / n)
    const a = dx * dx + dy * dy + dz * dz
    if (a < 4e-4) {
      // kein (spürbarer) Kontakt in diesem Frame. Erst nach einigen kontaktfreien Frames gilt die aktuelle
      // Geschwindigkeit als neue Ausgangslage – ein ruhiger Frame mitten im Gedränge zählt nicht.
      this.freeFrames = (this.freeFrames ?? 0) + 1
      if (this.freeFrames >= 3 || this.refSpeed === undefined) this.refSpeed = speedNow
      return
    }
    this.freeFrames = 0
    const e2 = ex * ex + ey * ey + ez * ez
    // erste Berührung ohne gemerkte Geschwindigkeit: die erwartete (kontaktfreie) festhalten – sonst würde
    // die Grenze jeden Frame mitwachsen
    if (this.refSpeed === undefined) this.refSpeed = Math.sqrt(e2)
    const limit = Math.max(this.refSpeed + gain, Math.sqrt(e2))
    if (speedNow <= limit) return
    // Anteil t des Kontaktstoßes, bei dem die Geschwindigkeit genau die Grenze erreicht: |e + t·d| = limit
    const b = 2 * (ex * dx + ey * dy + ez * dz)
    const c = e2 - limit * limit
    const t = Math.max(0, Math.min(1, (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a)))
    const cx = dx * (1 - t), cy = dy * (1 - t), cz = dz * (1 - t)
    for (let i = 0; i < n; i++) {
      v[i * 3] -= cx
      v[i * 3 + 1] -= cy
      v[i * 3 + 2] -= cz
    }
  }

  /** Nach allen Teilschritten eines Frames: Verformung dämpfen, Lage der Gesamtform bestimmen. */
  endFrame(dt) {
    this.dampDeformation(dt)
    this.updateFrame(8)
  }

  step(dt, gravity, substeps = 4) {
    const h = dt / substeps
    for (let s = 0; s < substeps; s++) {
      this.predict(h, gravity)
      this.solveShape(h)
      this.finish(h)
    }
    this.endFrame(dt)
  }

  // Drehimpuls und Trägheit mit der Geschwindigkeit (x - prev) / h des laufenden Teilschritts
  pseudoMomentum(h) {
    const { x, prev } = this
    const n = this.count
    const inv = 1 / h
    const c = [0, 0, 0]
    for (let i = 0; i < n; i++) {
      c[0] += x[i * 3]
      c[1] += x[i * 3 + 1]
      c[2] += x[i * 3 + 2]
    }
    c[0] /= n; c[1] /= n; c[2] /= n
    const L = [0, 0, 0]
    const I = new Float64Array(9)
    for (let i = 0; i < n; i++) {
      const o = i * 3
      const rx = x[o] - c[0], ry = x[o + 1] - c[1], rz = x[o + 2] - c[2]
      const vx = (x[o] - prev[o]) * inv, vy = (x[o + 1] - prev[o + 1]) * inv, vz = (x[o + 2] - prev[o + 2]) * inv
      L[0] += ry * vz - rz * vy
      L[1] += rz * vx - rx * vz
      L[2] += rx * vy - ry * vx
      const r2 = rx * rx + ry * ry + rz * rz
      I[0] += r2 - rx * rx; I[4] += r2 - ry * ry; I[8] += r2 - rz * rz
      I[1] -= rx * ry; I[2] -= rx * rz; I[5] -= ry * rz
    }
    I[3] = I[1]; I[6] = I[2]; I[7] = I[5]
    return { c, L, I }
  }

  // ---------- Punkte im verformten Gitter (für Kollisionen) ----------

  /** Würfel eines Ruhepunkts: setzt res.cell (−1 = keiner) und lokale Koordinaten res.u/v/w. */
  locate(p, res) {
    const { origin, h, dims, cellKeys } = this.lattice
    if (!this.cellMap) {
      this.cellMap = new Map()
      for (let c = 0; c < cellKeys.length; c++) this.cellMap.set(cellKeys[c], c)
    }
    const fi = (p[0] - origin[0]) / h
    const fj = (p[1] - origin[1]) / h
    const fk = (p[2] - origin[2]) / h
    const i = Math.floor(fi), j = Math.floor(fj), k = Math.floor(fk)
    const [nx, ny, nz] = dims
    const cell = i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz ? this.cellMap.get(i + nx * (j + ny * k)) : undefined
    res.cell = cell === undefined ? -1 : cell
    res.u = fi - i
    res.v = fj - j
    res.w = fk - k
    return res
  }

  /**
   * Verformte Lage (Welt) eines Punkts in Würfel c mit lokalen Koordinaten (u, v, w). Optional J: Ableitung
   * nach den Ruhekoordinaten (spaltenweise, 9 Werte).
   */
  evalCell(c, u, v, w, out, J = null) {
    const x = this.x
    const cr = this.lattice.corners
    const b = c * 8
    const i0 = cr[b] * 3, i1 = cr[b + 1] * 3, i2 = cr[b + 2] * 3, i3 = cr[b + 3] * 3
    const i4 = cr[b + 4] * 3, i5 = cr[b + 5] * 3, i6 = cr[b + 6] * 3, i7 = cr[b + 7] * 3
    const ih = 1 / this.lattice.h
    for (let a = 0; a < 3; a++) {
      const p000 = x[i0 + a], p100 = x[i1 + a], p010 = x[i2 + a], p110 = x[i3 + a]
      const p001 = x[i4 + a], p101 = x[i5 + a], p011 = x[i6 + a], p111 = x[i7 + a]
      const a00 = p000 + (p100 - p000) * u
      const a10 = p010 + (p110 - p010) * u
      const a01 = p001 + (p101 - p001) * u
      const a11 = p011 + (p111 - p011) * u
      const b0 = a00 + (a10 - a00) * v
      const b1 = a01 + (a11 - a01) * v
      out[a] = b0 + (b1 - b0) * w
      if (J) {
        const du0 = (p100 - p000) + ((p110 - p010) - (p100 - p000)) * v
        const du1 = (p101 - p001) + ((p111 - p011) - (p101 - p001)) * v
        J[a] = (du0 + (du1 - du0) * w) * ih
        J[3 + a] = ((a10 - a00) + ((a11 - a01) - (a10 - a00)) * w) * ih
        J[6 + a] = (b1 - b0) * ih
      }
    }
    return out
  }

  /**
   * Weltpunkt → Ruhelage durch das verformte Gitter (Newton, Start bei guess). res.ok = false, wenn der Punkt
   * außerhalb aller Würfel landet (dann bleibt die starre Näherung in res.p).
   */
  worldToRest(wp, guess, res) {
    const p = res.p
    p[0] = guess[0]; p[1] = guess[1]; p[2] = guess[2]
    const pos = SCRATCH_POS
    const J = SCRATCH_J
    const r = SCRATCH_R
    const lim = this.lattice.h
    res.ok = false
    for (let it = 0; it < 5; it++) {
      this.locate(p, res)
      if (res.cell < 0) return res
      this.evalCell(res.cell, res.u, res.v, res.w, pos, J)
      r[0] = wp[0] - pos[0]; r[1] = wp[1] - pos[1]; r[2] = wp[2] - pos[2]
      if (r[0] * r[0] + r[1] * r[1] + r[2] * r[2] < 1e-10) break
      const d = solve3(J, r)
      const l = Math.hypot(d[0], d[1], d[2])
      const s = l > lim ? lim / l : 1
      p[0] += d[0] * s; p[1] += d[1] * s; p[2] += d[2] * s
    }
    this.locate(p, res)
    res.ok = res.cell >= 0
    return res
  }

  /** Verschiebung (dx, dy, dz) eines eingebetteten Punkts auf die 8 Würfelecken verteilen (PBD). */
  applyAt(c, u, v, w, dx, dy, dz) {
    const { x } = this
    const cr = this.lattice.corners
    let sum = 0
    const wts = WEIGHTS
    for (let k = 0; k < 8; k++) {
      const [ex, ey, ez] = CORNERS[k]
      const wt = (ex ? u : 1 - u) * (ey ? v : 1 - v) * (ez ? w : 1 - w)
      wts[k] = wt
      sum += wt * wt
    }
    if (sum < 1e-9) return
    for (let k = 0; k < 8; k++) {
      const s = wts[k] / sum
      const o = cr[c * 8 + k] * 3
      x[o] += dx * s
      x[o + 1] += dy * s
      x[o + 2] += dz * s
    }
  }

  // Jeder Würfel zieht seine 8 Ecken zur best passenden gedrehten Ruheform; Partikel mitteln die Ziele.
  // Optimiert: Die Ruheecken liegen symmetrisch bei ±h/2, deshalb ist die Kovarianzmatrix A eine Summe aus
  // Differenzen der Ecken (kein Schwerpunktabzug nötig) und die Ziele sind c ± Spalten von R·h/2.
  // Die Drehung wird warmgestartet mit wenigen Iterationen gesucht (pro Teilschritt dreht sich kaum etwas).
  matchCells() {
    const { x, goal, share, cellQ } = this
    const corners = this.lattice.corners
    const half = this.lattice.h / 2
    const cells = corners.length / 8
    goal.fill(0)
    for (let c = 0; c < cells; c++) {
      const b = c * 8
      const i0 = corners[b] * 3, i1 = corners[b + 1] * 3, i2 = corners[b + 2] * 3, i3 = corners[b + 3] * 3
      const i4 = corners[b + 4] * 3, i5 = corners[b + 5] * 3, i6 = corners[b + 6] * 3, i7 = corners[b + 7] * 3
      // Spalten von A (ohne den Faktor h/2, der die Drehung nicht ändert)
      let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, d0 = 0, d1 = 0, d2 = 0
      let cx = 0, cy = 0, cz = 0
      for (let a = 0; a < 3; a++) {
        const p0 = x[i0 + a], p1 = x[i1 + a], p2 = x[i2 + a], p3 = x[i3 + a]
        const p4 = x[i4 + a], p5 = x[i5 + a], p6 = x[i6 + a], p7 = x[i7 + a]
        const sx = p1 - p0 + p3 - p2 + p5 - p4 + p7 - p6
        const sy = p2 + p3 + p6 + p7 - p0 - p1 - p4 - p5
        const sz = p4 + p5 + p6 + p7 - p0 - p1 - p2 - p3
        const m = (p0 + p1 + p2 + p3 + p4 + p5 + p6 + p7) * 0.125
        if (a === 0) { a0 = sx; b0 = sy; d0 = sz; cx = m }
        else if (a === 1) { a1 = sx; b1 = sy; d1 = sz; cy = m }
        else { a2 = sx; b2 = sy; d2 = sz; cz = m }
      }
      // Drehung (Müller et al. 2016), warmgestartet
      const qo = c * 4
      let qx = cellQ[qo], qy = cellQ[qo + 1], qz = cellQ[qo + 2], qw = cellQ[qo + 3]
      let r0, r1, r2, r3, r4, r5, r6, r7, r8
      for (let it = 0; it <= 3; it++) {
        const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz
        const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2
        const wx = qw * x2, wy = qw * y2, wz = qw * z2
        r0 = 1 - (yy + zz); r1 = xy + wz; r2 = xz - wy
        r3 = xy - wz; r4 = 1 - (xx + zz); r5 = yz + wx
        r6 = xz + wy; r7 = yz - wx; r8 = 1 - (xx + yy)
        if (it === 3) break
        let ox = r1 * a2 - r2 * a1 + r4 * b2 - r5 * b1 + r7 * d2 - r8 * d1
        let oy = r2 * a0 - r0 * a2 + r5 * b0 - r3 * b2 + r8 * d0 - r6 * d2
        let oz = r0 * a1 - r1 * a0 + r3 * b1 - r4 * b0 + r6 * d1 - r7 * d0
        const dot = r0 * a0 + r1 * a1 + r2 * a2 + r3 * b0 + r4 * b1 + r5 * b2 + r6 * d0 + r7 * d1 + r8 * d2
        const inv = 1 / (Math.abs(dot) + 1e-12)
        ox *= inv; oy *= inv; oz *= inv
        const w2 = ox * ox + oy * oy + oz * oz
        if (w2 < 1e-12) {
          if (it === 0) continue
          // konvergiert: R aus aktuellem q steht schon
          break
        }
        let s, cw
        if (w2 < 0.01) {
          // kleiner Winkel: sin(w/2)/w ≈ 1/2 − w²/48, cos(w/2) ≈ 1 − w²/8
          s = 0.5 - w2 / 48
          cw = 1 - w2 / 8
        } else {
          const w = Math.sqrt(w2)
          s = Math.sin(w / 2) / w
          cw = Math.cos(w / 2)
        }
        const dx = ox * s, dy = oy * s, dz = oz * s
        const nx = cw * qx + dx * qw + dy * qz - dz * qy
        const ny = cw * qy - dx * qz + dy * qw + dz * qx
        const nz = cw * qz + dx * qy - dy * qx + dz * qw
        const nw = cw * qw - dx * qx - dy * qy - dz * qz
        const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw)
        qx = nx * l; qy = ny * l; qz = nz * l; qw = nw * l
      }
      cellQ[qo] = qx; cellQ[qo + 1] = qy; cellQ[qo + 2] = qz; cellQ[qo + 3] = qw
      // Ziele: c ± R·(±h/2)
      const ux = r0 * half, uy = r1 * half, uz = r2 * half
      const vx = r3 * half, vy = r4 * half, vz = r5 * half
      const tx = r6 * half, ty = r7 * half, tz = r8 * half
      const add = (i, sx, sy, sz) => {
        goal[i] += cx + sx * ux + sy * vx + sz * tx
        goal[i + 1] += cy + sx * uy + sy * vy + sz * ty
        goal[i + 2] += cz + sx * uz + sy * vz + sz * tz
      }
      add(i0, -1, -1, -1)
      add(i1, 1, -1, -1)
      add(i2, -1, 1, -1)
      add(i3, 1, 1, -1)
      add(i4, -1, -1, 1)
      add(i5, 1, -1, 1)
      add(i6, -1, 1, 1)
      add(i7, 1, 1, 1)
    }
    const k = this.stiffness
    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      const inv = 1 / share[i]
      x[o] += (goal[o] * inv - x[o]) * k
      x[o + 1] += (goal[o + 1] * inv - x[o + 1]) * k
      x[o + 2] += (goal[o + 2] * inv - x[o + 2]) * k
    }
  }

  matchGlobal() {
    this.updateFrame(3)
    const { x } = this
    const rest = this.lattice.rest
    const m = this.rot
    const c = this.center
    const c0 = this.restCenter
    const k = this.globalStiffness
    // Dehnungsgrenze: weich wabbeln ja, zerquetschen nein (sonst wird die Form unkenntlich und
    // Kollisionen mit stark verformten Gittern ungenau). Die Grenze korrigiert nur die Form: Sie setzt meist
    // nur eine Seite zurück (die tiefe Delle), das würde den Schwerpunkt verschieben und – positionsbasiert –
    // den Körper davonschießen. Deshalb wird die mittlere Verschiebung danach wieder abgezogen.
    const limit = this.restRadius * this.strainLimit
    let sx = 0, sy = 0, sz = 0
    let clamped = false
    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      const rx = rest[o] - c0[0], ry = rest[o + 1] - c0[1], rz = rest[o + 2] - c0[2]
      const gx = c[0] + m[0] * rx + m[3] * ry + m[6] * rz
      const gy = c[1] + m[1] * rx + m[4] * ry + m[7] * rz
      const gz = c[2] + m[2] * rx + m[5] * ry + m[8] * rz
      let dx = (x[o] - gx) * (1 - k)
      let dy = (x[o + 1] - gy) * (1 - k)
      let dz = (x[o + 2] - gz) * (1 - k)
      const d = Math.hypot(dx, dy, dz)
      if (d > limit) {
        const f = limit / d
        sx += dx * (f - 1)
        sy += dy * (f - 1)
        sz += dz * (f - 1)
        clamped = true
        dx *= f
        dy *= f
        dz *= f
      }
      x[o] = gx + dx
      x[o + 1] = gy + dy
      x[o + 2] = gz + dz
    }
    if (clamped) {
      const n = this.count
      sx /= n
      sy /= n
      sz /= n
      for (let i = 0; i < n; i++) {
        x[i * 3] -= sx
        x[i * 3 + 1] -= sy
        x[i * 3 + 2] -= sz
      }
    }
  }

  /** Schwerpunkt, mittlere Geschwindigkeit, Drehimpuls L und Trägheitstensor I (spaltenweise). */
  momentum() {
    const { x, v } = this
    const n = this.count
    const c = [0, 0, 0]
    const vc = [0, 0, 0]
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) {
      c[a] += x[i * 3 + a] / n
      vc[a] += v[i * 3 + a] / n
    }
    const L = [0, 0, 0]
    const I = new Float64Array(9)
    for (let i = 0; i < n; i++) {
      const rx = x[i * 3] - c[0], ry = x[i * 3 + 1] - c[1], rz = x[i * 3 + 2] - c[2]
      const vx = v[i * 3], vy = v[i * 3 + 1], vz = v[i * 3 + 2]
      L[0] += ry * vz - rz * vy
      L[1] += rz * vx - rx * vz
      L[2] += rx * vy - ry * vx
      const r2 = rx * rx + ry * ry + rz * rz
      I[0] += r2 - rx * rx; I[4] += r2 - ry * ry; I[8] += r2 - rz * rz
      I[1] -= rx * ry; I[2] -= rx * rz; I[5] -= ry * rz
    }
    I[3] = I[1]; I[6] = I[2]; I[7] = I[5]
    return { c, vc, L, I }
  }

  // PBD verliert bei Drehungen pro Teilschritt etwas Energie (Sehne statt Bogen). Ohne äußeres Drehmoment
  // (nur Schwerkraft) bleibt der Drehimpuls erhalten → starre Drehung auf L0 vom Beginn des Schritts setzen.
  // Danach die Verformung dämpfen; Flug und Drehung bleiben (Müller, PBD-Dämpfung).
  dampDeformation(dt, L0 = null) {
    const k = 1 - Math.exp(-this.damping * dt)
    const { x, v } = this
    const n = this.count
    const { c, vc, L, I } = this.momentum()
    const w = solve3(I, L)
    const wt = L0 ? solve3(I, L0) : w
    const fx = wt[0] - w[0], fy = wt[1] - w[1], fz = wt[2] - w[2]
    for (let i = 0; i < n; i++) {
      const rx = x[i * 3] - c[0], ry = x[i * 3 + 1] - c[1], rz = x[i * 3 + 2] - c[2]
      v[i * 3] += fy * rz - fz * ry
      v[i * 3 + 1] += fz * rx - fx * rz
      v[i * 3 + 2] += fx * ry - fy * rx
      if (k <= 0) continue
      const tx = vc[0] + wt[1] * rz - wt[2] * ry
      const ty = vc[1] + wt[2] * rx - wt[0] * rz
      const tz = vc[2] + wt[0] * ry - wt[1] * rx
      v[i * 3] += (tx - v[i * 3]) * k
      v[i * 3 + 1] += (ty - v[i * 3 + 1]) * k
      v[i * 3 + 2] += (tz - v[i * 3 + 2]) * k
    }
  }

  /** Würfel nach Seite der Ebene n·p + d = 0 (Ruhelage) aufteilen; Würfel auf der Ebene zählen zu beiden. */
  splitCells(n, d, margin = 0) {
    const { corners, rest } = this.lattice
    const cells = corners.length / 8
    const front = []
    const back = []
    for (let c = 0; c < cells; c++) {
      let lo = Infinity
      let hi = -Infinity
      for (let k = 0; k < 8; k++) {
        const o = corners[c * 8 + k] * 3
        const s = n[0] * rest[o] + n[1] * rest[o + 1] + n[2] * rest[o + 2] + d
        lo = Math.min(lo, s)
        hi = Math.max(hi, s)
      }
      if (hi >= -1e-9 - margin) front.push(c)
      if (lo <= 1e-9 + margin) back.push(c)
    }
    return { front, back }
  }

  /**
   * Teilkörper aus einer Auswahl von Würfeln. map[neu] = alter Partikelindex – damit lässt sich der Zustand
   * später (refresh) erneut vom Elternkörper übernehmen.
   */
  extract(cellList) {
    const { corners, cellKeys, rest, origin, h, dims } = this.lattice
    const oldToNew = new Map()
    const map = []
    const newCorners = new Int32Array(cellList.length * 8)
    const newKeys = new Int32Array(cellList.length)
    cellList.forEach((c, ci) => {
      newKeys[ci] = cellKeys[c]
      for (let k = 0; k < 8; k++) {
        const old = corners[c * 8 + k]
        let idx = oldToNew.get(old)
        if (idx === undefined) {
          idx = map.length
          oldToNew.set(old, idx)
          map.push(old)
        }
        newCorners[ci * 8 + k] = idx
      }
    })
    const newRest = new Float32Array(map.length * 3)
    map.forEach((old, i) => newRest.set(rest.subarray(old * 3, old * 3 + 3), i * 3))
    const body = new Softbody(
      { origin, h, dims, cellKeys: newKeys, corners: newCorners, rest: newRest },
      { frequency: this.frequency, globalFrequency: this.globalFrequency, damping: this.damping },
    )
    cellList.forEach((c, ci) => body.cellQ.set(this.cellQ.subarray(c * 4, c * 4 + 4), ci * 4))
    const mapArr = Int32Array.from(map)
    body.refreshFrom(this, mapArr)
    return { body, map: mapArr }
  }

  /** Zustand der Partikel vom Elternkörper übernehmen. */
  refreshFrom(parent, map) {
    for (let i = 0; i < map.length; i++) {
      const o = map[i] * 3
      this.x[i * 3] = parent.x[o]; this.x[i * 3 + 1] = parent.x[o + 1]; this.x[i * 3 + 2] = parent.x[o + 2]
      this.v[i * 3] = parent.v[o]; this.v[i * 3 + 1] = parent.v[o + 1]; this.v[i * 3 + 2] = parent.v[o + 2]
    }
    this.q = [...parent.q]
    this.updateFrame(3)
  }

  /** Gitterbeschreibung für den Schnitt-Worker (Einbettung der neuen Netze). */
  latticeInfo() {
    const { origin, h, dims, cellKeys, corners } = this.lattice
    return { origin, h, dims, cellKeys, corners }
  }
}

// Determinante aus drei Spalten
function det3(a, b, c) {
  return a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
}

// Lineares 3×3-System M·w = b (M spaltenweise, Cramer), fast singuläre Matrizen → keine Drehung
export function solve3(m, b) {
  const c0 = [m[0], m[1], m[2]]
  const c1 = [m[3], m[4], m[5]]
  const c2 = [m[6], m[7], m[8]]
  const det = det3(c0, c1, c2)
  if (Math.abs(det) < 1e-12) return [0, 0, 0]
  return [det3(b, c1, c2) / det, det3(c0, b, c2) / det, det3(c0, c1, b) / det]
}
