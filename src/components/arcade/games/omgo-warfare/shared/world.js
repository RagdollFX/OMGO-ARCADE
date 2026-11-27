// Voxel-Welt: ein dichtes Raster aus Würfeln mit kartenspezifischer Kantenlänge.
// Jede Zelle hat ein Material (0 = Luft) und eine Form (0 = voller Würfel, sonst Rampe aus world.shapes).
//
// Rampen-Voxel ("slope") füllen die Zelle vom Boden bis zu einer schrägen Oberfläche:
//   Höhe h(f) = lo + (hi - lo) · f   (Anteile der Voxelhöhe), f läuft entlang axis (0 = x, 2 = z)
//   in Richtung dir (+1 / -1) von 0 bis 1.
// Für die Bewegung sind Rampen nur "Boden" (sie sind nie höher als eine Stufe), Schüsse treffen die Schräge.
//
// Weltkoordinaten in Metern: Die Zelle x reicht von x·voxelSize bis (x+1)·voxelSize.

export const VOXEL = 0.5
const EPS = 1e-4

export function createWorld(sx, sy, sz, voxelSize = VOXEL) {
  const mat = new Uint8Array(sx * sy * sz)
  const shape = new Uint8Array(sx * sy * sz)
  const shapes = [null]
  const shapeKeys = new Map()

  const index = (x, y, z) => (y * sz + z) * sx + x
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz

  /** Material an einer Zelle. Außerhalb: seitlich und unten massiv, oben Luft. */
  function get(x, y, z) {
    if (y >= sy) return 0
    if (x < 0 || z < 0 || x >= sx || z >= sz || y < 0) return 255
    return mat[index(x, y, z)]
  }

  function shapeAt(x, y, z) {
    if (!inside(x, y, z)) return 0
    return shape[index(x, y, z)]
  }

  function set(x, y, z, m, s = 0) {
    if (!inside(x, y, z)) return
    const i = index(x, y, z)
    mat[i] = m
    shape[i] = m ? s : 0
  }

  function addShape(axis, dir, lo, hi) {
    const key = `${axis}|${dir}|${lo.toFixed(4)}|${hi.toFixed(4)}`
    if (shapeKeys.has(key)) return shapeKeys.get(key)
    const id = shapes.length
    if (id > 255) throw new Error('Zu viele Rampenformen')
    shapes.push({ axis, dir, lo, hi })
    shapeKeys.set(key, id)
    return id
  }

  /** Höhe der Oberfläche einer Rampen-Zelle (Anteil 0..1) an Position (px, pz) in Metern. */
  function slopeFrac(sh, cx, cz, px, pz) {
    const coord = sh.axis === 0 ? px / voxelSize - cx : pz / voxelSize - cz
    let f = Math.min(1, Math.max(0, coord))
    if (sh.dir < 0) f = 1 - f
    return sh.lo + (sh.hi - sh.lo) * f
  }

  /** Größte Rampenhöhe (Anteil) über einem Bereich [ax0,ax1]×[az0,az1] innerhalb der Zelle. */
  function slopeMaxFrac(sh, cx, cz, ax0, az0, ax1, az1) {
    return Math.max(slopeFrac(sh, cx, cz, ax0, az0), slopeFrac(sh, cx, cz, ax1, az1))
  }

  /** Ist ein Würfel-Voxel (keine Rampe) massiv? */
  function isFull(x, y, z) {
    const m = get(x, y, z)
    return m !== 0 && (m === 255 || shapeAt(x, y, z) === 0)
  }

  /** Überschneidet die Box einen vollen Voxel? Rampen zählen hier nicht (siehe floorHeight). */
  function boxBlocked(minX, minY, minZ, maxX, maxY, maxZ) {
    const x0 = Math.floor((minX + EPS) / voxelSize)
    const x1 = Math.floor((maxX - EPS) / voxelSize)
    const y0 = Math.floor((minY + EPS) / voxelSize)
    const y1 = Math.floor((maxY - EPS) / voxelSize)
    const z0 = Math.floor((minZ + EPS) / voxelSize)
    const z1 = Math.floor((maxZ - EPS) / voxelSize)
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (isFull(x, y, z)) return true
        }
      }
    }
    return false
  }

  /**
   * Höchste begehbare Oberfläche unter der Grundfläche [minX,maxX]×[minZ,maxZ], die nicht höher als
   * maxY liegt. Gesucht wird bis minY hinunter. Gibt -Infinity zurück, wenn dort nichts ist.
   * Liefert zusätzlich das Gefälle der Rampe darunter (für schnelleres Sliden bergab).
   */
  const floorResult = { y: -Infinity, slopeX: 0, slopeZ: 0 }
  function floorHeight(minX, minZ, maxX, maxZ, maxY, minY) {
    const x0 = Math.floor((minX + EPS) / voxelSize)
    const x1 = Math.floor((maxX - EPS) / voxelSize)
    const z0 = Math.floor((minZ + EPS) / voxelSize)
    const z1 = Math.floor((maxZ - EPS) / voxelSize)
    const yTop = Math.floor((maxY - EPS) / voxelSize)
    const yBottom = Math.max(-1, Math.floor(minY / voxelSize) - 1)
    let best = -Infinity
    let slopeX = 0
    let slopeZ = 0
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        for (let y = yTop; y >= yBottom; y--) {
          const m = get(x, y, z)
          if (m === 0) continue
          const s = m === 255 ? 0 : shapeAt(x, y, z)
          let top
          let sh = null
          if (s === 0) top = (y + 1) * voxelSize
          else {
            sh = shapes[s]
            const ax0 = Math.max(minX, x * voxelSize)
            const ax1 = Math.min(maxX, (x + 1) * voxelSize)
            const az0 = Math.max(minZ, z * voxelSize)
            const az1 = Math.min(maxZ, (z + 1) * voxelSize)
            top = (y + slopeMaxFrac(sh, x, z, ax0, az0, ax1, az1)) * voxelSize
          }
          if (top <= maxY + EPS) {
            if (top > best) {
              best = top
              if (sh) {
                // Gefälle: Höhenänderung pro Meter in Richtung +axis
                const g = ((sh.hi - sh.lo) * sh.dir)
                slopeX = sh.axis === 0 ? g : 0
                slopeZ = sh.axis === 2 ? g : 0
              } else {
                slopeX = 0
                slopeZ = 0
              }
            }
          }
          break
        }
      }
    }
    floorResult.y = best
    floorResult.slopeX = slopeX
    floorResult.slopeZ = slopeZ
    return floorResult
  }

  /**
   * Strahl durch das Raster (Amanatides-Woo). Gibt { dist, x, y, z, nx, ny, nz, mat } oder null zurück.
   * Rampen werden exakt an ihrer schrägen Fläche getroffen.
   */
  function raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    let x = Math.floor(ox / voxelSize)
    let y = Math.floor(oy / voxelSize)
    let z = Math.floor(oz / voxelSize)
    const stepX = dx > 0 ? 1 : -1
    const stepY = dy > 0 ? 1 : -1
    const stepZ = dz > 0 ? 1 : -1
    const tDeltaX = Math.abs(voxelSize / (dx || 1e-12))
    const tDeltaY = Math.abs(voxelSize / (dy || 1e-12))
    const tDeltaZ = Math.abs(voxelSize / (dz || 1e-12))
    const frac = (o, c, step) => (step > 0 ? (c + 1) * voxelSize - o : o - c * voxelSize)
    let tMaxX = dx === 0 ? Infinity : frac(ox, x, stepX) / Math.abs(dx)
    let tMaxY = dy === 0 ? Infinity : frac(oy, y, stepY) / Math.abs(dy)
    let tMaxZ = dz === 0 ? Infinity : frac(oz, z, stepZ) / Math.abs(dz)
    let t = 0
    let nx = 0
    let ny = 0
    let nz = 0
    for (let guard = 0; guard < 2000 && t <= maxDist; guard++) {
      const m = get(x, y, z)
      if (m !== 0 && !(y >= sy)) {
        // Strahl startet über dem Gitter oder außerhalb: außerhalb seitlich zählt nicht als Treffer
        const outside = x < 0 || z < 0 || x >= sx || z >= sz
        if (outside) return null
        const s = shapeAt(x, y, z)
        if (s === 0) {
          return { dist: t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx, ny, nz, mat: m }
        }
        // Rampe: g(t) = Höhe des Strahls − Höhe der Fläche, linear in t
        const sh = shapes[s]
        const tExit = Math.min(tMaxX, tMaxY, tMaxZ, maxDist)
        const gAt = (tt) => {
          const px = ox + dx * tt
          const py = oy + dy * tt
          const pz = oz + dz * tt
          return py - (y + slopeFrac(sh, x, z, px, pz)) * voxelSize
        }
        const g0 = gAt(t)
        if (g0 <= 0) {
          return { dist: t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx, ny, nz, mat: m }
        }
        const g1 = gAt(tExit)
        if (g1 <= 0) {
          const th = t + (tExit - t) * (g0 / (g0 - g1))
          const rise = (sh.hi - sh.lo) * sh.dir
          let px = sh.axis === 0 ? -rise : 0
          let pz = sh.axis === 2 ? -rise : 0
          const l = Math.hypot(px, 1, pz)
          return {
            dist: th, x: ox + dx * th, y: oy + dy * th, z: oz + dz * th,
            nx: px / l, ny: 1 / l, nz: pz / l, mat: m,
          }
        }
      }
      if (y >= sy && dy >= 0) return null
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX
        t = tMaxX
        tMaxX += tDeltaX
        nx = -stepX; ny = 0; nz = 0
      } else if (tMaxY < tMaxZ) {
        y += stepY
        t = tMaxY
        tMaxY += tDeltaY
        nx = 0; ny = -stepY; nz = 0
      } else {
        z += stepZ
        t = tMaxZ
        tMaxZ += tDeltaZ
        nx = 0; ny = 0; nz = -stepZ
      }
    }
    return null
  }

  /** Freie Sicht zwischen zwei Punkten? */
  function lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax
    const dy = by - ay
    const dz = bz - az
    const d = Math.hypot(dx, dy, dz)
    if (d < 1e-6) return true
    return raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.05) === null
  }

  return {
    sx, sy, sz, voxelSize,
    width: sx * voxelSize,
    height: sy * voxelSize,
    depth: sz * voxelSize,
    mat, shape, shapes,
    index, inside, get, shapeAt, set, addShape, isFull,
    slopeFrac,
    boxBlocked, floorHeight, raycast, lineOfSight,
  }
}
