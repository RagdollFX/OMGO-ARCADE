// Bewegung der Spielfigur zu Fuß (fester Zeitschritt, reine Logik).
//
// Modi: laufen (Standard), gehen, sprinten (kostet Ausdauer), schleichen, ausweichen (kurzer Satz mit Ausdauerkosten).
// Die Figur beschleunigt weich auf die Zielgeschwindigkeit, dreht sich in Laufrichtung und wird aus Hindernissen
// geschoben. Der Boden folgt Bordsteinen (Fahrbahn → Gehweg).
import { PLAYER } from './config.js'

export function createPlayerSim(p) {
  return {
    x: p.x,
    z: p.z,
    y: p.y ?? 0,
    yaw: p.yaw ?? 0,
    vx: 0,
    vz: 0,
    speed: 0,
    stamina: p.stamina ?? PLAYER.staminaMax,
    restT: 0, // Zeit seit der letzten Anstrengung
    crouch: false,
    dodgeT: 0,
    dodgeCd: 0,
    dodgeX: 0,
    dodgeZ: 0,
    gait: 'idle', // idle | walk | run | sprint | crouch | dodge | down
    downT: 0, // angefahren: liegt am Boden
    boostT: 0, // Energydrink: doppelte Erholung
    distance: 0,
    bump: 0, // Stärke des letzten Aufpralls
  }
}

const wrap = (a) => {
  a %= Math.PI * 2
  if (a > Math.PI) a -= Math.PI * 2
  else if (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Ein Schritt. input: { mx, mz } Bewegungsrichtung in Weltkoordinaten (Länge 0 … 1),
 * sprint, walk, dodge (gerade gedrückt). world: { collide(x, z, r, out), ground(x, z) }
 */
export function stepPlayer(s, input, dt, world, scratch = {}) {
  const P = PLAYER
  const len = Math.hypot(input.mx, input.mz)
  const mx = len > 1 ? input.mx / len : input.mx
  const mz = len > 1 ? input.mz / len : input.mz
  const moving = len > 0.08
  // Am Boden (angefahren): keine Steuerung, gleitet aus
  if (s.downT > 0) {
    s.downT -= dt
    s.gait = 'down'
    s.vx *= Math.exp(-5 * dt)
    s.vz *= Math.exp(-5 * dt)
    const res = world.collide(s.x + s.vx * dt, s.z + s.vz * dt, P.radius, scratch)
    s.x = res.x
    s.z = res.z
    s.speed = 0
    return s
  }
  s.dodgeCd = Math.max(0, s.dodgeCd - dt)
  s.restT += dt

  // Ausweichen
  if (input.dodge && s.dodgeT <= 0 && s.dodgeCd <= 0 && s.stamina >= P.dodgeCost) {
    const dx = moving ? mx / Math.max(len, 1e-6) : Math.sin(s.yaw)
    const dz = moving ? mz / Math.max(len, 1e-6) : Math.cos(s.yaw)
    s.dodgeT = P.dodgeTime
    s.dodgeX = dx
    s.dodgeZ = dz
    s.stamina -= P.dodgeCost
    s.restT = 0
    s.crouch = false
  }

  let tvx = 0
  let tvz = 0
  if (s.dodgeT > 0) {
    s.dodgeT -= dt
    const t = 1 - s.dodgeT / P.dodgeTime
    const k = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3
    s.vx = s.dodgeX * P.dodgeSpeed * Math.max(0.25, k)
    s.vz = s.dodgeZ * P.dodgeSpeed * Math.max(0.25, k)
    s.yaw = Math.atan2(s.dodgeX, s.dodgeZ)
    s.gait = 'dodge'
    if (s.dodgeT <= 0) s.dodgeCd = P.dodgeCooldown
  } else {
    const sprinting = moving && input.sprint && !s.crouch && s.stamina > 0
    const speed = s.crouch ? P.crouch : input.walk ? P.walk : sprinting ? P.sprint : P.run
    tvx = mx * speed
    tvz = mz * speed
    const dvx = tvx - s.vx
    const dvz = tvz - s.vz
    const dv = Math.hypot(dvx, dvz)
    const step = P.accel * dt * (moving ? 1 : 1.4)
    if (dv <= step) {
      s.vx = tvx
      s.vz = tvz
    } else {
      s.vx += (dvx / dv) * step
      s.vz += (dvz / dv) * step
    }
    if (sprinting) {
      s.stamina = Math.max(0, s.stamina - P.sprintDrain * dt)
      s.restT = 0
    }
    if (moving) {
      const target = Math.atan2(mx, mz)
      s.yaw = wrap(s.yaw + wrap(target - s.yaw) * Math.min(1, dt * P.turnRate))
    }
    const sp = Math.hypot(s.vx, s.vz)
    s.gait =
      sp < 0.25
        ? s.crouch
          ? 'crouch-idle'
          : 'idle'
        : s.crouch
          ? 'crouch'
          : sp > P.run + 0.6
            ? 'sprint'
            : sp > P.walk + 0.6
              ? 'run'
              : 'walk'
  }
  if (s.boostT > 0) s.boostT -= dt
  if (s.restT > P.regenDelay)
    s.stamina = Math.min(P.staminaMax, s.stamina + P.regen * (s.boostT > 0 ? 2 : 1) * dt)

  // Bewegung + Kollision
  const ox = s.x
  const oz = s.z
  const nx = s.x + s.vx * dt
  const nz = s.z + s.vz * dt
  const hit = world.collide(nx, nz, P.radius, scratch)
  s.bump = 0
  if (hit.hit) {
    // Geschwindigkeit in die Wand entfernen (an Wänden entlanggleiten)
    const into = s.vx * hit.nx + s.vz * hit.nz
    if (into < 0) {
      s.vx -= hit.nx * into
      s.vz -= hit.nz * into
      s.bump = -into
    }
  }
  s.x = hit.x
  s.z = hit.z
  s.speed = Math.hypot(s.x - ox, s.z - oz) / dt
  s.distance += Math.hypot(s.x - ox, s.z - oz)
  // Boden: Bordsteine hinauf sofort, hinab mit kleinem Fall
  const g = world.ground(s.x, s.z)
  s.y = g > s.y ? g : Math.max(g, s.y - dt * 3)
  return s
}
