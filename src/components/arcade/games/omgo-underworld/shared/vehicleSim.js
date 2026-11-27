// RacingRigAdapter: Fahrphysik von OMGO RACING für die offene Stadt.
//
// Übernommen wird der komplette Fahrzeug-Rig (omgo-racing/shared/carRig.js + integrateRig aus physics.js):
// cannon-es RaycastVehicle mit Federbeinen, Dämpfern, Reifenreibung (Haft-/Gleitreibung, Reibungskreis), Heckantrieb,
// ABS-Bremsverteilung, Handbremse, geschwindigkeitsabhängiger Lenkung, Gegenlenk-Hilfe, Nicken und Wanken.
// OMGO RACING bleibt unverändert – hier wird nur ersetzt, was an der Rennstrecke hängt:
//   • statt Strecke (Pads, Rampen, Streckenwände) → Stadt-Kollision (Gebäude, Masten, geparkte Autos) über drei
//     Stützkreise entlang der Karosserie, Abprall und Tempoverlust wie an den Streckenwänden
//   • statt Untergründen der Strecke → Boden der Stadt (Fahrbahn, Bordstein, Wiese)
//   • je Fahrzeugtyp eigenes Höchsttempo, eigene Beschleunigung und Haftung (shared/vehicles.js)
// Fester Zeitschritt: TICK von OMGO RACING (60 Hz), Rig mit 4 Teilschritten.
import { createKartPhysics, integrateRig, steerAngleMax } from '../../omgo-racing/shared/physics.js'
import { KART, HANDLING as H, TICK } from '../../omgo-racing/shared/config.js'
import { clamp, wrapAngle } from '../../omgo-racing/shared/math.js'
import { VEHICLE_TYPES, tuneOf } from './vehicles.js'

export { TICK as VEHICLE_TICK, steerAngleMax }

/** Untergründe der Stadt (wie SURFACES der Rennstrecke) */
const SURF = {
  road: { accel: 1, grip: 1, drag: 0 },
  curb: { accel: 0.9, grip: 0.95, drag: 0.4 },
  grass: { accel: 0.65, grip: 0.78, drag: 2.2 },
}

export function createVehicle({ id, type, paint, x, z, yaw, y = 0, cond = 1, tune = null }) {
  const k = createKartPhysics({ x, y, z, yaw })
  return {
    id,
    type,
    paint,
    k,
    wheelRot: 0,
    impact: 0, // Stärke des letzten Aufpralls (Kamera, Sound)
    impactX: 0,
    impactZ: 0,
    throttle: 0,
    brake: 0,
    tune: tuneOf({ tune }), // Tuning (shared/vehicles.js TUNING)
    cond: Math.min(1, Math.max(0.05, cond)), // Zustand 0 … 1 (Unfälle), bestimmt Verkaufswert und Motorleistung
  }
}

/** Fahrzeug-Zustand für den Spielstand */
export function vehicleSnapshot(v) {
  return {
    id: v.id,
    type: v.type,
    paint: v.paint,
    x: v.k.x,
    z: v.k.z,
    yaw: v.k.yaw,
    cond: v.cond,
    tune: { ...v.tune },
  }
}

const scratch = {}

/** Stützkreise entlang der Karosserie (vorn, Mitte, hinten) in Weltkoordinaten */
function hullCircles(v) {
  const T = VEHICLE_TYPES[v.type]
  const k = v.k
  const fx = Math.sin(k.yaw)
  const fz = Math.cos(k.yaw)
  const r = T.wid / 2
  const off = T.len / 2 - r
  return [
    [k.x + fx * off, k.z + fz * off, r],
    [k.x, k.z, r],
    [k.x - fx * off, k.z - fz * off, r],
  ]
}

/**
 * Ein fester Physikschritt. input: { throttle 0/1, brake 0/1, steer -1 … 1 (rechts +), handbrake }
 * world: { collide(x, z, r, out, skip), surface(x, z) → 'road' | 'curb' | 'grass', ground(x, z) }
 */
export function stepVehicle(v, input, world) {
  const k = v.k
  const T = VEHICLE_TYPES[v.type]
  const dt = TICK
  v.impact = 0
  v.throttle = input.throttle
  v.brake = input.brake

  // Lenkung wie in OMGO RACING: Lenkgeschwindigkeit sinkt mit dem Tempo, zurück zur Mitte geht es schnell
  const steer = clamp(input.steer, -1, 1)
  {
    const sf = clamp(Math.abs(k.v) / KART.maxSpeed, 0, 1)
    const outward =
      Math.abs(steer) > Math.abs(k.steer) &&
      (Math.sign(steer) === Math.sign(k.steer) || k.steer === 0)
    const rate = outward ? H.steerSpeed + (H.steerSpeedHigh - H.steerSpeed) * sf : H.steerReturn
    k.steer += clamp(steer - k.steer, -rate * dt, rate * dt)
  }

  const surf = SURF[world.surface(k.x, k.z)] ?? SURF.road
  // Analoges Gas (Controller-Trigger): halbes Pedal = weniger Kraft und niedrigeres Tempo. Bremse ab halbem Druck.
  const pedal = clamp(input.throttle, 0, 1)
  // stark beschädigt: weniger Leistung und Höchsttempo
  const health = (v.cond < 0.35 ? 0.55 + v.cond : 1) * (1 + 0.06 * v.tune.engine)
  integrateRig(k, {
    throttle: pedal > 0.02 ? 1 : 0,
    brake: input.brake > 0.35 ? 1 : 0,
    handbrake: !!input.handbrake,
    limit: (pedal > 0.02 ? T.maxSpeed * (0.35 + 0.65 * pedal) : T.maxSpeed) * health, // ohne Gas: frei rollen
    surfAccel:
      (T.accel / KART.accel) *
      surf.accel *
      (0.3 + 0.7 * pedal) *
      health *
      (1 + 0.04 * v.tune.engine),
    grip: T.grip * surf.grip,
    offroad: surf.drag > 1,
    boosting: false,
  })
  if (surf.drag && k.v > 0) k.v = Math.max(0, k.v - surf.drag * dt)
  // Bremsverhalten je Typ und Tuning (zusätzliche Verzögerung beim Bremsen in Fahrtrichtung)
  if (input.brake > 0.35 && k.v > 0.5)
    k.v = Math.max(0, k.v - ((T.brake ?? 2) + 2 * v.tune.brakes) * dt)

  // Bewegung (wie stepKart: Fahrtrichtung = Nase + Schräglauf, dazu abklingender Stoß)
  const damp = Math.exp(-KART.externalDamping * dt)
  k.ex *= damp
  k.ez *= damp
  const moveYaw = k.yaw + k.slip
  const vx = Math.sin(moveYaw) * k.v + k.ex
  const vz = Math.cos(moveYaw) * k.v + k.ez
  k.x += vx * dt
  k.z += vz * dt

  // Kollision über die Stützkreise
  let pushX = 0
  let pushZ = 0
  let best = null
  for (const [cx, cz, r] of hullCircles(v)) {
    const res = world.collide(cx, cz, r, scratch, v.skip)
    if (!res.hit) continue
    const px = res.x - cx
    const pz = res.z - cz
    if (Math.abs(px) > Math.abs(pushX)) pushX = px
    if (Math.abs(pz) > Math.abs(pushZ)) pushZ = pz
    if (!best || res.depth > best.depth) best = { nx: res.nx, nz: res.nz, depth: res.depth }
  }
  if (best) {
    k.x += pushX
    k.z += pushZ
    const nx = best.nx
    const nz = best.nz
    const into = -(vx * nx + vz * nz)
    if (into > 0) {
      // Abprall und Tempoverlust wie an den Streckenwänden von OMGO RACING
      const frontal = clamp(into / Math.max(1, Math.abs(k.v)), 0, 1)
      k.v *= 1 - KART.wallSpeedLoss * frontal * 1.4
      k.ex += nx * (into * 0.45 + KART.wallBounce * frontal * 0.3)
      k.ez += nz * (into * 0.45 + KART.wallBounce * frontal * 0.3)
      // Nase etwas an der Wand ausrichten (streifende Treffer)
      if (frontal < 0.6) {
        const along = Math.atan2(-nz, nx)
        const back = along + Math.PI
        const target =
          Math.abs(wrapAngle(along - k.yaw)) < Math.abs(wrapAngle(back - k.yaw)) ? along : back
        k.yaw = wrapAngle(k.yaw + wrapAngle(target - k.yaw) * (1 - frontal) * 0.12)
      }
      v.impact = into
      // Schaden ab einem spürbaren Aufprall
      if (into > 4)
        v.cond = Math.max(
          0.05,
          v.cond - ((into - 4) * 0.0065 * (1 - 0.2 * v.tune.armor)) / (T.durability ?? 1),
        )
      v.impactX = nx
      v.impactZ = nz
    }
  }

  // Boden (Bordsteine): Höhe weich nachführen
  const g = world.ground(k.x, k.z)
  k.y += (g - k.y) * Math.min(1, dt * 14)
  v.wheelRot += (k.v / H.wheelRadius) * dt
  return v
}

/** Lenkwinkel der Vorderräder für die Darstellung */
export function wheelSteerAngle(v) {
  return -v.k.steer * steerAngleMax(v.k.v)
}

/** Tempo über Grund (m/s) */
export const vehicleSpeed = (v) =>
  Math.hypot(
    Math.sin(v.k.yaw + v.k.slip) * v.k.v + v.k.ex,
    Math.cos(v.k.yaw + v.k.slip) * v.k.v + v.k.ez,
  )

/** Position der Fahrertür (links in Fahrtrichtung) und der Beifahrertür */
export function doorPoint(v, side = 1, out = 0.65) {
  const T = VEHICLE_TYPES[v.type]
  const k = v.k
  const fx = Math.sin(k.yaw)
  const fz = Math.cos(k.yaw)
  // links = +x bei yaw 0 (Modell: -x ist rechts)
  const lx = fz
  const lz = -fx
  const d = (T.wid / 2 + out) * side
  return { x: k.x + lx * d + fx * 0.3, z: k.z + lz * d + fz * 0.3 }
}
