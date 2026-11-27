// OMGO SLICE: Saftspritzer als Flüssigkeit – Position Based Fluids (Macklin & Müller 2013, "Position Based
// Fluids").
//
// Jeder Tropfen besteht aus Partikeln. Pro Teilschritt:
//   1. Vorhersage: Schwerkraft, neue Lage p = x + v·dt.
//   2. Nachbarn über ein Hash-Gitter (Zellgröße = Kernradius h).
//   3. Einige Jacobi-Iterationen der Dichtebedingung C_i = ρ_i/ρ0 − 1:
//        λ_i = −C_i / (Σ|∇C_i|² + ε),   Δp_i = 1/ρ0 · Σ_j (λ_i + λ_j + s_corr) ∇W_spiky(p_i − p_j)
//      ρ mit dem Poly6-Kern, Gradienten mit dem Spiky-Kern. C darf leicht negativ werden (bis −cohesion):
//      Partikel mit zu wenigen Nachbarn ziehen sich an – so hält ein Strahl als Faden zusammen, schnürt sich ein
//      und zerfällt in runde Tropfen. s_corr (künstlicher Druck) verhindert, dass sie dabei verklumpen.
//   4. Geschwindigkeit = Weg / Zeit, XSPH-Viskosität glättet die Bewegung innerhalb eines Tropfens.
//   5. Kollision: Rückruf collide (Stoffbanner, Theke …) – getroffene Partikel werden zu Flecken.
//
// Ohne three.js, damit Tests die Simulation direkt prüfen können. Darstellung: fx.js (createFluidView).

const POLY6 = 315 / (64 * Math.PI)
const SPIKY = -45 / Math.PI

/**
 * Treffer-Arten für surfaceHit. CLOTH = Stoffbanner, COUNTER = Vorderseite der Theke, LEDGE = Thekenplatte
 * (der Boden), PROP = Palme oder Busch, GONE = in der Ferne verschwunden (kein Haften).
 */
export const HIT = { NONE: 0, CLOTH: 1, COUNTER: 2, GONE: 3, LEDGE: 4, PROP: 5 }

/** Wo ein Tropfen haftet (von surfaceHit gefüllt). */
export function createHitInfo() {
  return { group: -1, lx: 0, ly: 0, lz: 0, nx: 0, ny: 0, nz: 1, u: 0, v: 0 }
}

const NO_INFO = createHitInfo()

/** Werte pro Treffer: art x y z vx vy vz größe r g b gruppe lx ly lz nx ny nz u v */
export const HIT_REC = 20

/** Treffer in ein Array schreiben (auch vom Client im Hauptthread benutzt). */
export function writeHit(out, kind, x, y, z, vx, vy, vz, size, color, info) {
  out.push(kind, x, y, z, vx, vy, vz, size, color.r, color.g, color.b,
    info.group, info.lx, info.ly, info.lz, info.nx, info.ny, info.nz, info.u, info.v)
}

/**
 * Trifft ein Tropfen eine Fläche? Gemeinsam für Nebel (Hauptthread) und Flüssigkeit (Worker).
 * env: {
 *   bannerZ, wallZ, counterTop, ledgeFrontZ?, ledgeBackZ?,
 *   cloth: { px, py, pz, scale, width, height, segX, segY, pos } | null
 *     cloth.pos = Partikel des Stoffs (lokal, xyz) – die Höhe des Stoffs an (x, y) kommt aus dem Gitterpunkt
 *     der Ruhelage darunter,
 *   props: [{ inv, boxes, bound }]  Welt → Raum der Boxen (4×4 spaltenweise), Boxen je 6 Werte
 *     (Mitte, halbe Kanten), Hüllkugel [x, y, z, r] – Palmenstämme, Kronen, Büsche
 * }
 * info (optional) bekommt, wo der Tropfen haftet: Banner → Gitterkoordinaten u, v; Palme/Busch → Gruppe und
 * Lage im Raum der Boxen (auf die Würfelfläche gesetzt) samt Normale; Theke → Normale.
 * @returns {number} HIT.*
 */
export function surfaceHit(env, x, y, z, vz, size, info = NO_INFO) {
  const c = env.cloth
  if (c && vz < 0 && z < env.bannerZ + 0.6) {
    const lx = (x - c.px) / c.scale
    const ly = (y - c.py) / c.scale
    const u = ((lx + c.width / 2) / c.width) * c.segX
    const v = ((c.height / 2 - ly) / c.height) * c.segY
    const ix = Math.round(u)
    const iy = Math.round(v)
    if (ix >= 0 && ix <= c.segX && iy >= 0 && iy <= c.segY) {
      const cz = c.pz + c.pos[(iy * (c.segX + 1) + ix) * 3 + 2] * c.scale
      if (z <= cz + size && z > cz - 0.5) {
        info.u = Math.min(c.segX, Math.max(0, u))
        info.v = Math.min(c.segY, Math.max(0, v))
        info.nx = 0; info.ny = 0; info.nz = 1
        return HIT.CLOTH
      }
    }
  }
  // Thekenplatte (Boden): von oben, zwischen Hinter- und Vorderkante
  if (env.ledgeFrontZ !== undefined && y <= env.counterTop + size && y > env.counterTop - 0.35 &&
    z <= env.ledgeFrontZ && z >= env.ledgeBackZ) {
    info.nx = 0; info.ny = 1; info.nz = 0
    return HIT.LEDGE
  }
  // Palmen und Büsche
  const props = env.props
  if (props) {
    for (let g = 0; g < props.length; g++) {
      const pr = props[g]
      const m = pr.inv
      const px = m[0] * x + m[4] * y + m[8] * z + m[12]
      const py = m[1] * x + m[5] * y + m[9] * z + m[13]
      const pz = m[2] * x + m[6] * y + m[10] * z + m[14]
      const b = pr.bound
      if ((px - b[0]) ** 2 + (py - b[1]) ** 2 + (pz - b[2]) ** 2 > (b[3] + size) ** 2) continue
      const bx = pr.boxes
      for (let k = 0; k < bx.length; k += 6) {
        const dx = px - bx[k], dy = py - bx[k + 1], dz = pz - bx[k + 2]
        const hx = bx[k + 3], hy = bx[k + 4], hz = bx[k + 5]
        if (Math.abs(dx) > hx + size || Math.abs(dy) > hy + size || Math.abs(dz) > hz + size) continue
        // Fläche: die Achse, auf der der Punkt am weitesten außen liegt (relativ zur Kante)
        const ax = Math.abs(dx) / hx, ay = Math.abs(dy) / hy, az = Math.abs(dz) / hz
        info.group = g
        info.lx = bx[k] + Math.max(-hx, Math.min(hx, dx))
        info.ly = bx[k + 1] + Math.max(-hy, Math.min(hy, dy))
        info.lz = bx[k + 2] + Math.max(-hz, Math.min(hz, dz))
        info.nx = 0; info.ny = 0; info.nz = 0
        if (ax >= ay && ax >= az) { info.nx = Math.sign(dx) || 1; info.lx = bx[k] + hx * info.nx }
        else if (ay >= az) { info.ny = Math.sign(dy) || 1; info.ly = bx[k + 1] + hy * info.ny }
        else { info.nz = Math.sign(dz) || 1; info.lz = bx[k + 2] + hz * info.nz }
        return HIT.PROP
      }
    }
  }
  if (z <= env.wallZ + size) {
    if (y < env.counterTop) {
      info.nx = 0; info.ny = 0; info.nz = 1
      return HIT.COUNTER
    }
    if (z < env.wallZ - 6) return HIT.GONE
  }
  return HIT.NONE
}

/**
 * @param {{ max?: number, h?: number, gravity?: number, substeps?: number, iterations?: number,
 *   viscosity?: number, cohesion?: number, maxNeighbors?: number, floorY?: number }} options
 */
export function createFluid({
  max = 2600,
  h = 0.07,
  gravity = 9.5,
  substeps = 2,
  iterations = 3,
  viscosity = 0.12,
  cohesion = 0.3,
  maxNeighbors = 40,
  floorY = -12,
} = {}) {
  const h2 = h * h
  const poly = POLY6 / h ** 9
  const spiky = SPIKY / h ** 6
  const W = (r2) => (r2 >= h2 ? 0 : poly * (h2 - r2) ** 3)

  // Ruhedichte und Steifigkeitsmaß aus einem regelmäßigen Gitter mit Abstand spacing (≈ halber Kernradius)
  const spacing = h * 0.5
  let rho0 = 0
  let gradSum = 0
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++)
      for (let k = -3; k <= 3; k++) {
        const r2 = (i * i + j * j + k * k) * spacing * spacing
        rho0 += W(r2)
        const r = Math.sqrt(r2)
        if (r > 0 && r < h) gradSum += (spiky * (h - r) ** 2) ** 2
      }
  const S0 = gradSum / (rho0 * rho0)
  const eps = 0.3 * S0 // Relaxation (verhindert riesige λ bei wenigen Nachbarn)
  const Wdq = W((0.2 * h) ** 2)
  const scorrK = 0.05 / (S0 + eps) // künstlicher Druck in derselben Einheit wie λ
  const W0 = W(0)
  const spikyRho = spiky / rho0

  // ---------- Zustand ----------
  const x = new Float32Array(max * 3)
  const p = new Float32Array(max * 3)
  const v = new Float32Array(max * 3)
  const dp = new Float32Array(max * 3)
  const lam = new Float32Array(max)
  const color = new Float32Array(max * 3)
  const life = new Float32Array(max)
  const nbr = new Int32Array(max * maxNeighbors)
  const nbrCount = new Int32Array(max)
  // pro Nachbar zwischengespeichert (erster → zweiter Durchgang einer Iteration, Lagen ändern sich dazwischen
  // nicht): Gradient ∇W/ρ0 (xyz) und künstlicher Druck s_corr
  const nGrad = new Float32Array(max * maxNeighbors * 3)
  const nCorr = new Float32Array(max * maxNeighbors)
  let count = 0

  // Hash-Gitter (Zählsortierung)
  const TABLE = 1 << 13
  const cellStart = new Int32Array(TABLE + 1)
  const cellOf = new Int32Array(max)
  const sorted = new Int32Array(max)
  const visited = new Int32Array(27)
  const inv = 1 / h
  const hash = (ix, iy, iz) => (Math.imul(ix, 92837111) ^ Math.imul(iy, 689287499) ^ Math.imul(iz, 283923481)) & (TABLE - 1)

  function emit(px, py, pz, vx, vy, vz, r, g, b, lifetime = 4) {
    if (count >= max) return false
    const i = count++
    const o = i * 3
    x[o] = px; x[o + 1] = py; x[o + 2] = pz
    v[o] = vx; v[o + 1] = vy; v[o + 2] = vz
    color[o] = r; color[o + 1] = g; color[o + 2] = b
    life[i] = lifetime
    return true
  }

  function kill(i) {
    const last = --count
    if (i === last) return
    x.copyWithin(i * 3, last * 3, last * 3 + 3)
    v.copyWithin(i * 3, last * 3, last * 3 + 3)
    color.copyWithin(i * 3, last * 3, last * 3 + 3)
    life[i] = life[last]
  }

  function buildNeighbors() {
    cellStart.fill(0)
    for (let i = 0; i < count; i++) {
      const o = i * 3
      const c = hash(Math.floor(p[o] * inv), Math.floor(p[o + 1] * inv), Math.floor(p[o + 2] * inv))
      cellOf[i] = c
      cellStart[c + 1]++
    }
    for (let c = 0; c < TABLE; c++) cellStart[c + 1] += cellStart[c]
    // Einsortieren (cellStart[c] läuft dabei hoch und wird danach zurückgesetzt)
    for (let i = 0; i < count; i++) sorted[cellStart[cellOf[i]]++] = i
    for (let c = TABLE; c > 0; c--) cellStart[c] = cellStart[c - 1]
    cellStart[0] = 0
    for (let i = 0; i < count; i++) {
      const o = i * 3
      const px = p[o], py = p[o + 1], pz = p[o + 2]
      const cx = Math.floor(px * inv), cy = Math.floor(py * inv), cz = Math.floor(pz * inv)
      let n = 0
      let nv = 0
      const base = i * maxNeighbors
      for (let dx = -1; dx <= 1 && n < maxNeighbors; dx++)
        for (let dy = -1; dy <= 1 && n < maxNeighbors; dy++)
          for (let dz = -1; dz <= 1 && n < maxNeighbors; dz++) {
            const c = hash(cx + dx, cy + dy, cz + dz)
            // Hash-Kollision: zwei der 27 Zellen landen im selben Eintrag → nur einmal durchsuchen
            let seen = false
            for (let k = 0; k < nv; k++) if (visited[k] === c) { seen = true; break }
            if (seen) continue
            visited[nv++] = c
            for (let s = cellStart[c], e = cellStart[c + 1]; s < e; s++) {
              const j = sorted[s]
              if (j === i) continue
              const q = j * 3
              const rx = px - p[q], ry = py - p[q + 1], rz = pz - p[q + 2]
              if (rx * rx + ry * ry + rz * rz >= h2) continue
              nbr[base + n++] = j
              if (n >= maxNeighbors) break
            }
          }
      nbrCount[i] = n
    }
  }

  function solveDensity() {
    // λ pro Partikel
    for (let i = 0; i < count; i++) {
      const o = i * 3
      const px = p[o], py = p[o + 1], pz = p[o + 2]
      let rho = W0
      let sum2 = 0
      let gx = 0, gy = 0, gz = 0
      const base = i * maxNeighbors
      for (let k = 0, n = nbrCount[i]; k < n; k++) {
        const slot = base + k
        const q = nbr[slot] * 3
        const rx = px - p[q], ry = py - p[q + 1], rz = pz - p[q + 2]
        const r2 = rx * rx + ry * ry + rz * rz
        const g = slot * 3
        if (r2 >= h2 || r2 < 1e-18) {
          // außerhalb des Kerns (oder deckungsgleich): kein Beitrag
          nGrad[g] = nGrad[g + 1] = nGrad[g + 2] = 0
          nCorr[slot] = 0
          continue
        }
        const d2 = h2 - r2
        const wk = poly * d2 * d2 * d2
        rho += wk
        const r = Math.sqrt(r2)
        const hr = h - r
        const f = (spikyRho * hr * hr) / r
        const ax = rx * f, ay = ry * f, az = rz * f
        nGrad[g] = ax; nGrad[g + 1] = ay; nGrad[g + 2] = az
        const w = wk / Wdq
        const w2 = w * w
        nCorr[slot] = scorrK * w2 * w2
        sum2 += ax * ax + ay * ay + az * az
        gx += ax; gy += ay; gz += az
      }
      const C = Math.max(rho / rho0 - 1, -cohesion)
      lam[i] = -C / (sum2 + gx * gx + gy * gy + gz * gz + eps)
    }
    // Lagekorrektur (Jacobi) mit den zwischengespeicherten Gradienten
    const maxStep = 0.3 * h
    for (let i = 0; i < count; i++) {
      const o = i * 3
      let ax = 0, ay = 0, az = 0
      const li = lam[i]
      const base = i * maxNeighbors
      for (let k = 0, n = nbrCount[i]; k < n; k++) {
        const slot = base + k
        const s = li + lam[nbr[slot]] - nCorr[slot]
        const g = slot * 3
        ax += nGrad[g] * s; ay += nGrad[g + 1] * s; az += nGrad[g + 2] * s
      }
      const l = Math.sqrt(ax * ax + ay * ay + az * az)
      if (l > maxStep) {
        const k = maxStep / l
        ax *= k; ay *= k; az *= k
      }
      dp[o] = ax; dp[o + 1] = ay; dp[o + 2] = az
    }
    for (let i = 0; i < count * 3; i++) p[i] += dp[i]
  }

  // XSPH: jedes Partikel nähert sich der mittleren Geschwindigkeit seiner Nachbarn an
  function viscosityPass() {
    for (let i = 0; i < count; i++) {
      const o = i * 3
      let sw = 0, ax = 0, ay = 0, az = 0
      const base = i * maxNeighbors
      for (let k = 0, n = nbrCount[i]; k < n; k++) {
        const q = nbr[base + k] * 3
        const rx = p[o] - p[q], ry = p[o + 1] - p[q + 1], rz = p[o + 2] - p[q + 2]
        const w = W(rx * rx + ry * ry + rz * rz)
        sw += w
        ax += (v[q] - v[o]) * w
        ay += (v[q + 1] - v[o + 1]) * w
        az += (v[q + 2] - v[o + 2]) * w
      }
      if (sw > 0) {
        dp[o] = (ax / sw) * viscosity
        dp[o + 1] = (ay / sw) * viscosity
        dp[o + 2] = (az / sw) * viscosity
      } else {
        dp[o] = dp[o + 1] = dp[o + 2] = 0
      }
    }
    for (let i = 0; i < count * 3; i++) v[i] += dp[i]
  }

  const hitColor = { r: 0, g: 0, b: 0 }

  /**
   * @param {number} dt
   * @param {(x:number, y:number, z:number, vx:number, vy:number, vz:number, size:number, color:{r,g,b}) => boolean} [collide]
   *   true = Partikel hat eine Fläche getroffen (wird entfernt)
   * @param {number} [size]  Größe eines Partikels für Flecken
   */
  function step(dt, collide, size = h * 0.3) {
    if (!count || dt <= 0) return
    const sub = dt / substeps
    const invSub = 1 / sub
    for (let s = 0; s < substeps; s++) {
      for (let i = 0; i < count; i++) {
        const o = i * 3
        v[o + 1] -= gravity * sub
        p[o] = x[o] + v[o] * sub
        p[o + 1] = x[o + 1] + v[o + 1] * sub
        p[o + 2] = x[o + 2] + v[o + 2] * sub
      }
      buildNeighbors()
      for (let it = 0; it < iterations; it++) solveDensity()
      for (let i = 0; i < count * 3; i++) v[i] = (p[i] - x[i]) * invSub
      viscosityPass()
      for (let i = 0; i < count; i++) {
        const o = i * 3
        // Sicherheitsgrenze gegen numerische Ausreißer
        const sp = Math.hypot(v[o], v[o + 1], v[o + 2])
        if (sp > 30) {
          const k = 30 / sp
          v[o] *= k; v[o + 1] *= k; v[o + 2] *= k
        }
      }
      x.set(p.subarray(0, count * 3))
      for (let i = count - 1; i >= 0; i--) {
        const o = i * 3
        life[i] -= sub
        let hit = false
        if (collide) {
          hitColor.r = color[o]; hitColor.g = color[o + 1]; hitColor.b = color[o + 2]
          hit = collide(x[o], x[o + 1], x[o + 2], v[o], v[o + 1], v[o + 2], size, hitColor)
        }
        if (hit || life[i] <= 0 || x[o + 1] < floorY) kill(i)
      }
    }
  }

  /** Mittlere Dichte (relativ zu ρ0) und Nachbarzahl – für Tests. */
  function measure() {
    if (!count) return { density: 0, neighbors: 0 }
    p.set(x.subarray(0, count * 3))
    buildNeighbors()
    let d = 0
    let nb = 0
    for (let i = 0; i < count; i++) {
      const o = i * 3
      let rho = W(0)
      const base = i * maxNeighbors
      for (let k = 0; k < nbrCount[i]; k++) {
        const q = nbr[base + k] * 3
        rho += W((x[o] - x[q]) ** 2 + (x[o + 1] - x[q + 1]) ** 2 + (x[o + 2] - x[q + 2]) ** 2)
      }
      d += rho / rho0
      nb += nbrCount[i]
    }
    return { density: d / count, neighbors: nb / count }
  }

  return {
    emit,
    step,
    measure,
    clear() {
      count = 0
    },
    get count() {
      return count
    },
    x,
    v,
    color,
    h,
    spacing,
  }
}
