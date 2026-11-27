// Momentum-Movement (Quake/Source-Prinzip) mit Bunny Hopping, Air Strafing und Sliding.
//
// Die Funktion stepMovement() ist deterministisch: gleicher Zustand + gleiche Eingabe = gleiches Ergebnis.
// Darauf beruht die Client-Side Prediction im Multiplayer (Client und Server rechnen denselben Code).
// Der Zustand ("Body") besteht nur aus Zahlen, damit er sich einfach übertragen lässt (protocol.js).
//
// Kernideen:
// - Bodenreibung bremst nur, wenn man mindestens einen Tick am Boden war. Wer genau bei der Landung
//   wieder springt, verliert kein Tempo → Bunny Hopping. Dafür braucht es jedes Mal einen NEUEN,
//   gut getimten Tastendruck (Jump-Buffer); gehaltene Leertaste springt nicht automatisch erneut.
// - In der Luft wird nur die Komponente der Geschwindigkeit in Wunschrichtung bis airSpeedCap angehoben.
//   Dreht man die Maus passend zur Strafe-Taste, wächst das Tempo → Air Strafing.
// - Ohne Shift geht man (walkSpeed), mit Shift sprintet man vorwärts (maxGroundSpeed). Ducken ist langsam.
// - Sliding (nur aus dem Sprint) gibt einen einmaligen Schub (mit Cooldown) und hat kaum Reibung. Im Slide ist die Richtung
//   festgelegt (keine Lenkung) und man kann nicht herausspringen.
import { MOVEMENT as M } from './config.js'

export const BTN = {
  JUMP: 1,
  SLIDE: 2,
  FIRE: 4,
  AIM: 8,
  RELOAD: 16,
  SPRINT: 32, // Shift: rennen (nur vorwärts, nicht geduckt, nicht beim Zielen)
}

const AIR_STEP = 0.3 // in der Luft kleine Kanten "mitnehmen"
const SUBSTEP = 0.2 // maximale Strecke pro Kollisionsschritt

/** Felder des Bewegungszustands in fester Reihenfolge (für die Netzwerkübertragung). */
export const BODY_FIELDS = [
  'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch',
  'grounded', 'groundTicks', 'coyote', 'jumpBuffer', 'jumpHeld',
  'low', 'sliding', 'slideTime', 'slideCooldown', 'slideLatch', 'eye', 'airTime', 'slopeX', 'slopeZ',
]

export function createBody(x = 0, y = 0, z = 0, yaw = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0,
    grounded: 0, groundTicks: 0, coyote: 0, jumpBuffer: 0, jumpHeld: 0,
    low: 0, sliding: 0, slideTime: 0, slideCooldown: 0, slideLatch: 0, eye: M.standEye, airTime: 0,
    slopeX: 0, slopeZ: 0,
  }
}

export function copyBody(from, to = {}) {
  for (const k of BODY_FIELDS) to[k] = from[k]
  return to
}

export const bodyHeight = (b) => (b.low ? M.lowHeight : M.standHeight)
export const horizontalSpeed = (b) => Math.sqrt(b.vx * b.vx + b.vz * b.vz)

const PITCH_LIMIT = (89 * Math.PI) / 180

/**
 * Ein Simulationsschritt.
 * @param world  Voxelwelt
 * @param b      Body (wird verändert)
 * @param cmd    { fwd, right, yaw, pitch, buttons }
 * @param speedMult  Waffen-/Zielfaktor auf die Laufgeschwindigkeit
 * @param dt     Schrittlänge (TICK)
 * @returns      Ereignisse dieses Schritts: { jumped, landed, landSpeed, slideStart, perfectHop }
 */
export function stepMovement(world, b, cmd, speedMult, dt) {
  const ev = { jumped: false, landed: false, landSpeed: 0, slideStart: false, perfectHop: false }
  b.yaw = cmd.yaw
  b.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, cmd.pitch))

  // ---------- Wunschrichtung ----------
  let fwd = Math.max(-1, Math.min(1, cmd.fwd || 0))
  let right = Math.max(-1, Math.min(1, cmd.right || 0))
  let wishLen = Math.hypot(fwd, right)
  if (wishLen > 1) {
    fwd /= wishLen
    right /= wishLen
    wishLen = 1
  }
  const sy = Math.sin(b.yaw)
  const cy = Math.cos(b.yaw)
  // vorwärts = (-sin yaw, -cos yaw), rechts = (cos yaw, -sin yaw)
  let wx = -sy * fwd + cy * right
  let wz = -cy * fwd - sy * right
  const wl = Math.hypot(wx, wz)
  if (wl > 1e-6) {
    wx /= wl
    wz /= wl
  }

  // ---------- Tasten ----------
  const jumpDown = (cmd.buttons & BTN.JUMP) !== 0
  const slideDown = (cmd.buttons & BTN.SLIDE) !== 0
  // Nur ein neuer Tastendruck zählt (kein Auto-Bhop durch Halten)
  if (jumpDown && !b.jumpHeld) b.jumpBuffer = M.jumpBuffer
  else b.jumpBuffer = Math.max(0, b.jumpBuffer - dt)
  b.jumpHeld = jumpDown ? 1 : 0
  // Aus dem Slide kann man nicht springen; ein Druck während des Slides verfällt
  if (b.sliding) b.jumpBuffer = 0
  const wantJump = b.jumpBuffer > 0

  b.slideCooldown = Math.max(0, b.slideCooldown - dt)
  if (!slideDown) b.slideLatch = 0
  if (b.grounded) b.coyote = M.coyoteTime
  else b.coyote = Math.max(0, b.coyote - dt)

  // ---------- Springen ----------
  let jumped = false
  if (wantJump && (b.grounded || b.coyote > 0)) {
    const perfect = b.grounded && b.groundTicks <= M.perfectHopWindow
    jumped = true
    b.vy = M.jumpVelocity
    b.grounded = 0
    b.coyote = 0
    b.jumpBuffer = 0
    if (perfect) {
      const sp = horizontalSpeed(b)
      if (sp > 0.5 && sp < M.perfectHopBonusCap) {
        const target = Math.min(sp * (1 + M.perfectHopBonus), M.perfectHopBonusCap)
        b.vx *= target / sp
        b.vz *= target / sp
      }
      ev.perfectHop = true
    }
    ev.jumped = true
  }

  // ---------- Sliding / Ducken ----------
  let speed = horizontalSpeed(b)
  if (slideDown) {
    if (b.grounded && !b.sliding && !b.slideLatch && speed >= M.slideMinSpeed) {
      b.sliding = 1
      b.slideTime = 0
      if (b.slideCooldown <= 0) {
        const boost = M.slideBoost * Math.max(0, 1 - speed / M.slideBoostFalloffSpeed)
        b.vx += (b.vx / speed) * boost
        b.vz += (b.vz / speed) * boost
        b.slideCooldown = M.slideCooldown
        speed += boost
      }
      ev.slideStart = true
    }
    b.low = 1
  } else {
    b.sliding = 0
    if (b.low) {
      // Aufstehen nur mit Platz über dem Kopf
      const r = M.radius
      if (!world.boxBlocked(b.x - r, b.y + 0.02, b.z - r, b.x + r, b.y + M.standHeight, b.z + r)) b.low = 0
    }
  }
  if (!b.grounded && b.sliding) b.sliding = 0

  // ---------- Reibung (nur am Boden, nicht im Sprung-Tick) ----------
  if (b.grounded && !jumped && speed > 0) {
    const fr = b.sliding ? M.slideFriction : M.friction
    const control = Math.max(speed, M.stopSpeed)
    const next = Math.max(0, speed - control * fr * dt)
    const k = next / speed
    b.vx *= k
    b.vz *= k
    speed = next
  }

  // ---------- Beschleunigung ----------
  const sprinting = (cmd.buttons & BTN.SPRINT) !== 0 && (cmd.buttons & BTN.AIM) === 0 && fwd > 0 && !b.low
  const baseSpeed = b.low && !b.sliding && b.grounded ? M.crouchSpeed : sprinting ? M.maxGroundSpeed : M.walkSpeed
  const wishSpeed = wishLen * baseSpeed * speedMult
  if (wishSpeed > 0 && !b.sliding) {
    // Im Slide keine Beschleunigung: die Richtung bleibt bis zum Ende des Slides fest
    if (b.grounded && !jumped) {
      accelerate(b, wx, wz, wishSpeed, M.groundAccel, wishSpeed, dt)
    } else {
      accelerate(b, wx, wz, Math.min(wishSpeed, M.airSpeedCap), M.airAccel, wishSpeed, dt)
    }
  }

  // ---------- Slide bergab beschleunigt, Slide-Ende ----------
  if (b.sliding) {
    const downhill = -(b.vx * b.slopeX + b.vz * b.slopeZ)
    if ((b.slopeX || b.slopeZ) && downhill > 0) {
      // Beschleunigung proportional zum Gefälle, in Richtung bergab
      b.vx -= b.slopeX * M.slopeSlideAccel * dt
      b.vz -= b.slopeZ * M.slopeSlideAccel * dt
    } else {
      b.slideTime += dt
    }
    if (b.slideTime > M.slideMaxTime || horizontalSpeed(b) < M.slideStopSpeed) {
      b.sliding = 0
      b.slideLatch = 1 // erst nach Loslassen der Taste wieder sliden
    }
  }

  // ---------- Schwerkraft ----------
  if (!b.grounded) b.vy = Math.max(-M.maxFallSpeed, b.vy - M.gravity * dt)

  // ---------- Tempolimits (Schutz vor Exploits) ----------
  speed = horizontalSpeed(b)
  if (speed > M.softSpeedCap) {
    const next = Math.max(M.softSpeedCap, speed - (speed - M.softSpeedCap) * M.softSpeedDrag * dt)
    b.vx *= next / speed
    b.vz *= next / speed
    speed = next
  }
  if (speed > M.maxSpeed) {
    b.vx *= M.maxSpeed / speed
    b.vz *= M.maxSpeed / speed
  }

  // ---------- Bewegen mit Kollision ----------
  const wasGrounded = b.grounded
  const vyBefore = b.vy
  moveBody(world, b, dt)
  if (b.grounded && !wasGrounded) {
    ev.landed = true
    ev.landSpeed = -vyBefore
  }
  b.groundTicks = b.grounded ? Math.min(b.groundTicks + 1, 1000) : 0
  b.airTime = b.grounded ? 0 : b.airTime + dt

  // Augenhöhe gleitet zwischen Stehen und Ducken (Kamera)
  const targetEye = b.low ? M.lowEye : M.standEye
  b.eye += (targetEye - b.eye) * Math.min(1, M.heightLerp * dt)
  return ev
}

/** Beschleunigt in Richtung (wx, wz) bis zur Zielgeschwindigkeit cap. accelBase skaliert die Rate. */
function accelerate(b, wx, wz, cap, accel, accelBase, dt) {
  const current = b.vx * wx + b.vz * wz
  const add = cap - current
  if (add <= 0) return
  const a = Math.min(accel * accelBase * dt, add)
  b.vx += a * wx
  b.vz += a * wz
}

/** Bewegt den Body um v·dt und löst Kollisionen auf (in Teilschritten gegen Durchtunneln). */
export function moveBody(world, b, dt) {
  const dx = b.vx * dt
  const dy = b.vy * dt
  const dz = b.vz * dt
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / SUBSTEP))
  for (let i = 0; i < steps; i++) {
    moveAxis(world, b, 0, (b.vx * dt) / steps)
    moveAxis(world, b, 2, (b.vz * dt) / steps)
    moveVertical(world, b, (b.vy * dt) / steps)
  }
}

function moveAxis(world, b, axis, d) {
  if (d === 0) return
  const r = M.radius
  const h = bodyHeight(b)
  const nx = axis === 0 ? b.x + d : b.x
  const nz = axis === 2 ? b.z + d : b.z
  if (!world.boxBlocked(nx - r, b.y + 0.01, nz - r, nx + r, b.y + h, nz + r)) {
    b.x = nx
    b.z = nz
    return
  }
  // Stufe hinauf (am Boden) bzw. Kante mitnehmen (in der Luft, nur fallend/am Scheitel)
  const allow = b.grounded ? M.stepHeight : b.vy < 2.5 ? AIR_STEP : 0
  if (allow > 0) {
    const f = world.floorHeight(nx - r, nz - r, nx + r, nz + r, b.y + allow, b.y - 0.01)
    if (f.y > b.y - 0.01 && f.y - b.y <= allow) {
      const ny = f.y
      if (!world.boxBlocked(nx - r, ny + 0.01, nz - r, nx + r, ny + h, nz + r)) {
        b.x = nx
        b.z = nz
        b.y = ny
        if (!b.grounded) {
          b.grounded = 1
          b.vy = 0
        }
        return
      }
    }
  }
  // An der Wand anliegen und die Geschwindigkeit in dieser Achse stoppen
  if (axis === 0) {
    if (d > 0) b.x = Math.max(b.x, Math.floor((nx + r) / world.voxelSize) * world.voxelSize - r - 1e-3)
    else b.x = Math.min(b.x, Math.ceil((nx - r) / world.voxelSize) * world.voxelSize + r + 1e-3)
    b.vx = 0
  } else {
    if (d > 0) b.z = Math.max(b.z, Math.floor((nz + r) / world.voxelSize) * world.voxelSize - r - 1e-3)
    else b.z = Math.min(b.z, Math.ceil((nz - r) / world.voxelSize) * world.voxelSize + r + 1e-3)
    b.vz = 0
  }
}

function setSlope(b, f) {
  b.slopeX = f.slopeX
  b.slopeZ = f.slopeZ
}

function moveVertical(world, b, d) {
  const r = M.radius
  const h = bodyHeight(b)
  // Am Boden: Boden unter den Füßen halten (Rampen hinauf und hinunter)
  if (b.grounded && b.vy <= 0) {
    const f = world.floorHeight(b.x - r, b.z - r, b.x + r, b.z + r, b.y + M.stepHeight, b.y - M.groundSnap)
    if (f.y > -Infinity && f.y >= b.y - M.groundSnap) {
      if (f.y > b.y && world.boxBlocked(b.x - r, f.y + 0.01, b.z - r, b.x + r, f.y + h, b.z + r)) return
      b.y = f.y
      b.vy = 0
      setSlope(b, f)
      return
    }
    b.grounded = 0 // Kante verlassen
  }
  const ny = b.y + d
  if (d <= 0) {
    const f = world.floorHeight(b.x - r, b.z - r, b.x + r, b.z + r, b.y + AIR_STEP, ny)
    if (f.y > -Infinity && f.y >= ny) {
      b.y = f.y
      b.vy = 0
      b.grounded = 1
      setSlope(b, f)
    } else {
      b.y = ny
    }
    return
  }
  // nach oben: Decke prüfen
  if (world.boxBlocked(b.x - r, ny + 0.01, b.z - r, b.x + r, ny + h, b.z + r)) {
    const ceiling = Math.floor((ny + h) / world.voxelSize) * world.voxelSize
    b.y = Math.max(b.y, ceiling - h - 1e-3)
    b.vy = 0
  } else {
    b.y = ny
  }
  // innerhalb einer Rampe nach oben schieben
  const f = world.floorHeight(b.x - r, b.z - r, b.x + r, b.z + r, b.y + AIR_STEP, b.y - 0.01)
  if (f.y > b.y) b.y = f.y
}
