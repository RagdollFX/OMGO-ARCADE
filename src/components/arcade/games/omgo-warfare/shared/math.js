// Kleine Mathe-Helfer ohne three.js (laufen auch auf dem Node-Server).

export const DEG = Math.PI / 180
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
export const angleDiff = (from, to) => wrapAngle(to - from)
export const hypot2 = (x, z) => Math.sqrt(x * x + z * z)

/** Blickrichtung aus Yaw/Pitch (Radiant). Yaw 0 schaut nach -Z, positiver Yaw dreht nach links. */
export function viewDir(yaw, pitch, out = { x: 0, y: 0, z: 0 }) {
  const cp = Math.cos(pitch)
  out.x = -Math.sin(yaw) * cp
  out.y = Math.sin(pitch)
  out.z = -Math.cos(yaw) * cp
  return out
}

/** Yaw/Pitch, die von a nach b schauen. */
export function lookAngles(ax, ay, az, bx, by, bz) {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)) }
}

/** Deterministischer Zufall (mulberry32). Gleicher Seed → gleiche Folge auf Client und Server. */
export function createRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Mischt Zahlen zu einem Seed (für Schuss-Streuung: Spieler-ID + Schusszähler). */
export function hashSeed(...values) {
  let h = 2166136261
  for (const v of values) {
    h ^= v | 0
    h = Math.imul(h, 16777619)
    h ^= h >>> 13
  }
  return h >>> 0
}

/** Richtung innerhalb eines Kegels um dir (halber Öffnungswinkel in Radiant). */
export function spreadDir(dir, angle, rng, out = { x: 0, y: 0, z: 0 }) {
  if (angle <= 0) {
    out.x = dir.x
    out.y = dir.y
    out.z = dir.z
    return out
  }
  // Orthonormalbasis um dir
  let ux = 0
  let uy = 1
  let uz = 0
  if (Math.abs(dir.y) > 0.95) {
    ux = 1
    uy = 0
  }
  // r = normalize(cross(dir, up))
  let rx = dir.y * uz - dir.z * uy
  let ry = dir.z * ux - dir.x * uz
  let rz = dir.x * uy - dir.y * ux
  const rl = Math.hypot(rx, ry, rz) || 1
  rx /= rl
  ry /= rl
  rz /= rl
  // u = cross(r, dir)
  const vx = ry * dir.z - rz * dir.y
  const vy = rz * dir.x - rx * dir.z
  const vz = rx * dir.y - ry * dir.x
  // gleichmäßig auf der Kreisscheibe verteilt
  const a = rng() * Math.PI * 2
  const r = Math.sqrt(rng()) * Math.tan(angle)
  const ox = Math.cos(a) * r
  const oy = Math.sin(a) * r
  let x = dir.x + rx * ox + vx * oy
  let y = dir.y + ry * ox + vy * oy
  let z = dir.z + rz * ox + vz * oy
  const l = Math.hypot(x, y, z)
  out.x = x / l
  out.y = y / l
  out.z = z / l
  return out
}

/** Strahl gegen achsenparallele Box. Gibt die Eintrittsdistanz zurück oder -1. */
export function rayBox(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  let tmin = 0
  let tmax = maxDist
  const o = [ox, oy, oz]
  const d = [dx, dy, dz]
  const mn = [minX, minY, minZ]
  const mx = [maxX, maxY, maxZ]
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < mn[i] || o[i] > mx[i]) return -1
    } else {
      const inv = 1 / d[i]
      let t1 = (mn[i] - o[i]) * inv
      let t2 = (mx[i] - o[i]) * inv
      if (t1 > t2) {
        const s = t1
        t1 = t2
        t2 = s
      }
      if (t1 > tmin) tmin = t1
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return -1
    }
  }
  return tmin
}
