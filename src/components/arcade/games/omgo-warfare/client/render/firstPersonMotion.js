import * as THREE from 'three'
import { MOVEMENT, WEAPON_ORDER } from '../../shared/config.js'
import { WEAPON_MODEL_INFO } from './weaponModels.js'
import { POSE, VIEW_SCALE } from './viewPose.js'

// Query the neutral weapon envelope, independently of the animated pose.
// Otherwise tucking the barrel would clear its own probe and cause oscillation.
export function createFirstPersonMotion(world) {
  const eye = new THREE.Vector3(), origin = new THREE.Vector3(), direction = new THREE.Vector3()
  const look = new THREE.Quaternion(), angles = new THREE.Euler(0, 0, 0, 'YXZ')
  const right = new THREE.Vector3()
  const state = { tuck: 0, lower: 0, side: 0, aim: 0, firing: false, lean: 0, rest: 0, restHeight: 0, restReach: 0, phase: 0, sway: 0, rise: 0, roll: 0, pitch: 0, yaw: 0 }
  let gait = 0, near = 0, overhead = 0, leftWall = 0, rightWall = 0
  let fireHold = 0, lastWeapon = -1
  let tuckVelocity = 0
  const support = new THREE.Vector3()

  function probe(x, y, dx, dy, dz, fullDistance, reach) {
    origin.set(x, y, 0).applyQuaternion(look).add(eye)
    direction.set(dx, dy, dz).normalize().applyQuaternion(look)
    const hit = world.raycast(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, reach)
    if (!hit) return
    const weight = 1 - THREE.MathUtils.smoothstep(hit.dist, fullDistance, reach)
    near = Math.max(near, weight)
    if (hit.ny < -0.5) overhead = Math.max(overhead, weight)
    const lateral = hit.nx * right.x + hit.nz * right.z
    leftWall = Math.max(leftWall, lateral * weight)
    rightWall = Math.max(rightWall, -lateral * weight)
  }

  function update(loc, yaw, pitch, sprint, bob, dt, fired = false) {
    if (!loc?.alive) {
      gait = 0
      fireHold = 0
      tuckVelocity = 0
      state.lean = state.rest = state.restHeight = state.restReach = 0
      state.firing = false
      state.tuck = state.lower = state.side = state.aim = state.phase = 0
      state.sway = state.rise = state.roll = state.pitch = state.yaw = 0
      return
    }
    const s = loc.s
    eye.set(loc.x, loc.y + loc.eye, loc.z)
    look.setFromEuler(angles.set(pitch, yaw, 0))
    right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    const id = WEAPON_ORDER[s.weapon] ?? 'ar'
    const barrel = -WEAPON_MODEL_INFO[id].muzzle[2]
    const reach = 0.42 + barrel * 0.98
    const full = MOVEMENT.radius + 0.045 + barrel * 0.13
    near = overhead = leftWall = rightWall = 0
    probe(0, 0, 0, 0, -1, full, reach)
    probe(0.12, -0.13, 0.02, 0, -1, full, reach)
    probe(0.10, -0.24, 0, -0.08, -1, full, reach)
    probe(0.07, -0.08, 0.47, 0, -1, full, reach)
    probe(-0.04, -0.08, -0.30, 0, -1, full, reach)
    // Clearance above the grip also determines whether to fold down under a ledge.
    probe(0.10, 0, 0, 0.90, -0.55, 0.18, 0.32 + barrel * 0.36)
    if (s.weapon !== lastWeapon || s.reloadTime > 0 || s.switchTime > 0) fireHold = 0
    lastWeapon = s.weapon
    if (fired || (s.triggerHeld && !s.reloadTime && !s.switchTime)) fireHold = 0.22
    else fireHold = Math.max(0, fireHold - dt)
    state.firing = fireHold > 0
    state.aim = s.aimT
    const tuckTarget = state.firing ? 0 : near * (1 - state.aim)
    // Critically damped transition: even a single-frame fire event changes
    // the target, never the current pose or its angular velocity.
    const rate = tuckTarget > state.tuck ? 47 : (state.firing || state.aim > 0 ? 28 : 18)
    const delta = state.tuck - tuckTarget
    const velocity = tuckVelocity + rate * delta
    const decay = Math.exp(-rate * dt)
    state.tuck = THREE.MathUtils.clamp(tuckTarget + (delta + velocity * dt) * decay, 0, 1)
    tuckVelocity = (tuckVelocity - rate * velocity * dt) * decay
    state.lower = THREE.MathUtils.damp(state.lower, overhead, 16, dt)
    let rest = 0, height = 0, restReach = 0
    if (state.aim > 0 && s.grounded && !s.sliding) {
      // Side-on walls can be parallel to the sightline and miss the muzzle probes.
      probe(0, -0.13, 1, 0, -0.15, 0.37, 0.68)
      probe(0, -0.13, -1, 0, -0.15, 0.37, 0.68)
      support.fromArray(POSE[id].support).applyQuaternion(look).add(eye)
      // Sample the glove and the part just ahead of it. A down-facing ray
      // must actually enter a top face with clear space above it.
      const available = (barrel + WEAPON_MODEL_INFO[id].fore[2]) * VIEW_SCALE
      for (const ahead of [0, Math.min(0.16, available - 0.006)]) {
        direction.set(0, 0, -ahead).applyQuaternion(look)
        origin.copy(support).add(direction)
        const hit = world.raycast(origin.x, origin.y + 0.055, origin.z, 0, -1, 0, 0.275)
        if (!hit || hit.ny < 0.92 || !world.lineOfSight(eye.x, eye.y, eye.z, hit.x, hit.y + 0.04, hit.z)) continue
        const offset = hit.y - origin.y
        const weight = state.aim * (1 - THREE.MathUtils.smoothstep(Math.abs(offset), 0.135, 0.205))
        if (weight > rest) {
          rest = weight
          height = THREE.MathUtils.clamp(offset, -0.15, 0.035) * weight
          restReach = ahead / VIEW_SCALE * weight
        }
      }
    }
    state.side = THREE.MathUtils.damp(state.side, leftWall - rightWall, 16, dt)
    state.rest = THREE.MathUtils.damp(state.rest, rest, 13, dt)
    state.restHeight = THREE.MathUtils.damp(state.restHeight, height, 13, dt)
    state.restReach = THREE.MathUtils.damp(state.restReach, restReach, 13, dt)
    const lean = (leftWall - rightWall) * state.aim * (1 - rest)
    state.lean = THREE.MathUtils.damp(state.lean, lean, 12, dt)

    const speed = Math.hypot(s.vx, s.vz)
    const stepping = s.grounded && !s.sliding && speed > 0.25
    if (stepping) state.phase = (state.phase + speed * dt * Math.PI / (s.low ? 1.2 : 2.1)) % (2 * Math.PI)
    const intensity = sprint && !s.low ? 1 : s.low ? 0.12 : 0.32
    const weight = stepping ? intensity * Math.min(1, speed / MOVEMENT.maxGroundSpeed) * (1 - s.aimT) ** 2 : 0
    gait = bob ? THREE.MathUtils.damp(gait, weight, 9, dt) : 0
    const stride = Math.sin(state.phase), footfall = Math.cos(2 * state.phase)
    state.sway = gait * 0.029 * stride
    state.rise = gait * (0.024 * footfall - 0.004 * Math.cos(4 * state.phase))
    state.roll = gait * 0.026 * Math.sin(state.phase - 0.18)
    state.pitch = gait * 0.014 * Math.sin(2 * state.phase - 0.45)
    state.yaw = gait * 0.007 * Math.cos(state.phase)
  }
  return { state, update }
}
