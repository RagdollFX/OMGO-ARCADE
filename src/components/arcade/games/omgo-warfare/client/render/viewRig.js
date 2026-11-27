import * as THREE from 'three'
import { createViewArms } from './viewArms.js'
import { WEAPON_MODEL_INFO } from './weaponModels.js'

// Hand contact points in weapon-model coordinates. Magazine meshes are authored
// in those same coordinates, so a carried magazine uses the inverse offset.
const magazineContacts = {
  ar: [-0.017, -0.14, -0.153], smg: [-0.015, -0.154, -0.087],
  sniper: [-0.019, -0.078, -0.074], pistol: [-0.015, -0.117, 0.045],
}
const ease = THREE.MathUtils.smoothstep

// Continuous tangents carry velocity through the intermediate poses. Each row
// contains time, grip-to-socket blend, XYZ offset, wrist pitch/roll and finger opening.
export const MAG_EJECT = 0.245, MAG_SEAT = 0.755
const pickup = 0.45
const magazinePath = [
  [0,        0,    0,      0,      0,      0,     0,     0],
  [0.08,     0.12, -0.078, -0.049, 0.022, -0.12, -0.22, 0.86],
  [0.18,     0.38, -0.176, -0.23,  0.095,  0.15, -0.39, 0.55],
  [0.34,     0.88, -0.23,  -0.46,  0.17,   0.40, -0.66, 0.42],
  [pickup,   1,    -0.22,  -0.49,  0.16,   0.38, -0.62, 0.04],
  [0.56,     1,    -0.145, -0.305, 0.084,  0.15, -0.32, 0],
  [0.64,     1,    -0.067, -0.185, 0.040,  0.04, -0.18, 0],
  [0.705,    1,    -0.017, -0.067, 0.009, -0.02, -0.052,0],
  // Mirrored contact keys give the wrist zero velocity relative to the socket
  // at the parent change. Both keep moving together in camera space.
  [MAG_SEAT - 0.02, 1, -0.003, -0.014, 0.002, -0.006, -0.012, 0],
  [MAG_SEAT, 1,     0,      0,     0,      0,     0,    0],
  [MAG_SEAT + 0.02, 1, -0.003, -0.014, 0.002, -0.006, -0.012, 0.10],
  [0.85,     0.85, -0.035, -0.016,-0.008, -0.04, -0.13, 0.71],
  [0.94,     0.31,-0.034, -0.013,-0.012, -0.09, -0.15, 0.47],
  [1,        0,    0,      0,      0,      0,     0,     0],
]

export function createViewRig(camera, weaponPivot, color) {
  const path = new THREE.CubicInterpolant(magazinePath.map(row => row[0]), magazinePath.flatMap(row => row.slice(1)), 7)
  path.settings = { endingStart: THREE.ZeroSlopeEnding, endingEnd: THREE.ZeroSlopeEnding }
  const arms = createViewArms(color)
  const group = new THREE.Group()
  group.scale.copy(weaponPivot.scale)
  group.add(arms.left.mesh, arms.right.mesh)
  camera.add(group)
  const shell = new THREE.Group()
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.061, 8),
    new THREE.MeshStandardMaterial({ color: 0xaf4b39, roughness: 0.65 }))
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8),
    new THREE.MeshStandardMaterial({ color: 0xd5ae65, metalness: 0.55, roughness: 0.4 }))
  cap.position.y = -0.034
  shell.add(hull, cap)
  shell.rotation.x = Math.PI / 2
  shell.position.set(0.004, -0.008, -0.018)
  shell.visible = false
  arms.left.wrist.add(shell)

  const hand = new THREE.Vector3(), grip = new THREE.Vector3(), fore = new THREE.Vector3()
  const contact = new THREE.Vector3(), target = new THREE.Vector3(), runHand = new THREE.Vector3()
  const orientation = new THREE.Quaternion(), localRotation = new THREE.Quaternion(), rightOrientation = new THREE.Quaternion()
  const angles = new THREE.Euler(), runRotation = new THREE.Quaternion()
  const dropOrigin = new THREE.Vector3(), dropOrientation = new THREE.Quaternion()
  const dropOffset = new THREE.Vector3(), tumble = new THREE.Quaternion()

  function toRig(point) {
    return target.copy(point).applyQuaternion(weaponPivot.quaternion)
      .addScaledVector(weaponPivot.position, 1 / group.scale.x)
  }
  function mount(mag, parent, held) {
    if (mag.parent !== parent) {
      parent.add(mag)
      mag.quaternion.identity()
    }
    if (held) mag.position.copy(contact).negate()
    else mag.position.set(0, 0, 0)
  }

  // Capture the release in camera-rig space so the empty prop keeps falling
  // independently as the weapon recovers. Rotate around its centre, not the grip.
  function drop(model, seconds) {
    const mag = model.mag
    if (mag.parent !== group) {
      group.add(mag)
      dropOrientation.copy(weaponPivot.quaternion)
      dropOrigin.copy(toRig(contact))
    }
    mag.quaternion.copy(dropOrientation).multiply(tumble.setFromEuler(angles.set(1.8 * seconds, 0, -2.4 * seconds)))
    dropOffset.copy(contact).applyQuaternion(mag.quaternion)
    mag.position.copy(dropOrigin).sub(dropOffset)
    mag.position.x -= 0.24 * seconds
    mag.position.y -= seconds * (1.65 + 6.9 * seconds)
    mag.position.z += 0.11 * seconds
    mag.visible = seconds < 0.65
  }
  function reset(model) {
    shell.visible = false
    mount(model.mag, model.group, false)
    model.mag.visible = true
    if (model.spare) {
      mount(model.spare, model.group, false)
      model.spare.visible = false
    }
  }

  function update(model, r, run, stride, pump, missing, trigger, reloadDuration, motion, bolt) {
    const lean = motion?.lean ?? 0, rest = motion?.rest ?? 0
    const id = model.weapon, info = WEAPON_MODEL_INFO[id]
    const pivotRotation = weaponPivot.quaternion
    // Repetieren: die Schusshand wandert vom Griffstück zum Kammerstängel und folgt ihm
    const boltReach = bolt?.reach ?? 0
    grip.fromArray(info.grip)
    if (boltReach > 0) grip.lerp(bolt.point, boltReach)
    rightOrientation.copy(pivotRotation)
    if (boltReach > 0) rightOrientation.multiply(localRotation.setFromEuler(angles.set(-0.25 * boltReach, 0.2 * boltReach, -0.9 * boltReach)))
    arms.right.pose(toRig(grip), rightOrientation, trigger * (1 - boltReach), boltReach * 0.45, lean)
    hand.copy(fore.fromArray(info.fore))
    let opening = 0, roll = 0, pitch = id === 'pistol' ? 0.35 : 0, yaw = id === 'pistol' ? -0.16 : 0
    let elbowSwing = 0
    if (id === 'shotgun') {
      model.mag.position.z = pump
      hand.z += pump
      // Fit one visible pickup per missing shell into the simulation timer.
      const reach = ease(r, 0.05, 0.2) * (1 - ease(r, 0.85, 1))
      const phase = THREE.MathUtils.clamp((r - 0.2) / 0.64, 0, 1)
      // Ease into and out of the whole loop while carrying speed between shells.
      const edge = Math.min(phase, 1 - phase)
      const ramp = Math.max(0, 1 - edge / 0.10)
      const cycle = missing * (phase + (phase < 0.5 ? -1 : 1) * edge * ramp * ramp)
      const feed = Math.sin(Math.PI * (cycle % 1)) ** 2
      const arc = Math.sin(cycle * Math.PI * 2)
      hand.lerp(contact.set(-0.16 + 0.13 * feed - 0.046 * arc, -0.39 + 0.31 * feed, 0.06 - 0.19 * feed + 0.021 * arc), reach)
      shell.visible = r >= 0.2 && cycle < missing && cycle % 1 < 0.5
      roll = (-0.48 + 0.22 * feed - 0.11 * arc) * reach
      pitch = (-0.16 + 0.24 * feed) * reach
      elbowSwing = reach * (0.52 + 0.23 * arc)
      opening = reach * (1 - feed)
    } else {
      contact.fromArray(magazineContacts[id])
      const [reach, x, y, z, wristPitch, wristRoll, fingers] = path.evaluate(r)
      hand.lerp(contact, reach)
      hand.x += x
      hand.y += y
      hand.z += z
      roll = wristRoll
      pitch = pitch * (1 - reach) + wristPitch
      yaw *= 1 - reach
      opening = THREE.MathUtils.clamp(fingers, 0, 1)
      elbowSwing = Math.sin(Math.PI * r) ** 2 * (0.7 - 0.35 * Math.sin(2 * Math.PI * r))

      if (r >= MAG_EJECT) {
        drop(model, (r - MAG_EJECT) * reloadDuration)
      } else {
        mount(model.mag, model.group, false)
        model.mag.visible = true
      }
      const carrying = r >= pickup && r < MAG_SEAT
      mount(model.spare, carrying ? arms.left.wrist : model.group, carrying)
      model.spare.visible = r >= pickup
    }
    // Release the relaxed support pose before the hand reaches a magazine.
    const onFore = 1 - ease(r, 0, 0.10)
    hand.z -= (motion?.restReach ?? 0) * onFore
    roll += rest * onFore * 0.14
    opening += rest * onFore * 0.2
    localRotation.setFromEuler(angles.set(pitch, yaw, roll))
    orientation.copy(pivotRotation).multiply(localRotation)
    toRig(hand)
    const armSwing = run * (1 - ease(r, 0, 0.18))
    runHand.set(-0.29, -0.34 + stride * 0.085, -0.48 - stride * 0.14)
    target.lerp(runHand, armSwing)
    runRotation.setFromEuler(angles.set(-0.52 + stride * 0.2, -0.32, -0.48))
    orientation.slerp(runRotation, armSwing)
    arms.left.pose(target, orientation, opening + armSwing * 0.3, elbowSwing - rest * 0.7, lean)
  }
  return {
    group, update, reset,
    dispose() {
      group.removeFromParent()
      arms.dispose()
      for (const part of shell.children) {
        part.geometry.dispose()
        part.material.dispose()
      }
    },
  }
}
