// Spielfiguren im Blockstil (große Würfelköpfe, kurze Beine) mit prozeduraler Animation.
// Aufbau: Wurzel (Füße, dreht mit Yaw) → Hüfte → Oberkörper (neigt mit dem Zielwinkel) → Kopf, Arme, Waffe;
// Beine hängen an der Hüfte. Die Animation folgt dem Bewegungszustand: Laufen (Schrittfrequenz nach Tempo),
// Springen, Sliden, Ducken. Treffer lassen die Figur kurz aufleuchten. Der Kopf deckt sich mit der
// Kopf-Hitbox aus shared/combat.js (COMBAT.headHeight/headWidth).
import * as THREE from 'three'
import { characterParts } from './characterParts.js'
import { WEAPON_ORDER, WEAPONS, MOVEMENT } from '../../shared/config.js'
import { createWeaponModel, WEAPON_MODEL_INFO, boltCycle, boltKnob } from './weaponModels.js'

const HIP_Y = 0.6

let geos = null
export function createCharacter(info, { shadows = true } = {}) {
  const g = geos ??= characterParts()
  const color = new THREE.Color(info.color)
  const mats = {
    main: new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: .9 }),
    kit: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }),
  }
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = shadows
    m.receiveShadow = shadows
    return m
  }

  const root = new THREE.Group()
  const hips = new THREE.Group()
  hips.position.y = HIP_Y
  root.add(hips)

  const upper = new THREE.Group() // Oberkörper, neigt mit dem Zielwinkel
  hips.add(upper)
  upper.add(mesh(g.jacket, mats.main), mesh(g.gear, mats.kit))
  const head = new THREE.Group()
  head.position.y = .53
  upper.add(head)
  head.add(mesh(g.head, mats.kit), mesh(g.helmetShell, mats.main), mesh(g.helmetKit, mats.kit))

  const gunMount = new THREE.Group()
  gunMount.name = 'WeaponMount'
  gunMount.scale.setScalar(.82)
  upper.add(gunMount)
  const down = new THREE.Vector3(0, -1, 0)
  const axis = new THREE.Vector3(), bend = new THREE.Vector3(), target = new THREE.Vector3()
  const joint = new THREE.Vector3(), segment = new THREE.Vector3()
  const foreRotation = new THREE.Quaternion()
  function arm(side) {
    const shoulder = new THREE.Bone(), elbow = new THREE.Bone(), hand = new THREE.Bone()
    const name = side < 0 ? 'Left' : 'Right'
    shoulder.name = name + 'UpperArm'
    elbow.name = name + 'Forearm'
    hand.name = name + 'Hand'
    shoulder.position.set(side * .31, .44, -.02)
    const sleeve = mesh(g.sleeve, mats.main), forearm = mesh(g.forearm, mats.main)
    upper.add(shoulder)
    shoulder.add(sleeve, elbow)
    elbow.add(forearm, hand)
    hand.add(mesh(side < 0 ? g.supportGlove : g.gripGlove, mats.kit))
    // Solve in torso space and convert to parent-relative joint rotations.
    return function pose(anchor) {
      target.fromArray(anchor).applyMatrix4(gunMount.matrix)
      axis.subVectors(target, shoulder.position)
      const dist = Math.max(.001, axis.length())
      axis.divideScalar(dist)
      const length = Math.max(.29, dist * .5 + .0001)
      bend.set(side * .72, -1, .24)
      bend.addScaledVector(axis, -axis.dot(bend)).normalize()
      joint.lerpVectors(shoulder.position, target, .5)
        .addScaledVector(bend, Math.sqrt(Math.max(0, length * length - dist * dist * .25)))
      shoulder.quaternion.setFromUnitVectors(down, segment.subVectors(joint, shoulder.position).normalize())
      foreRotation.setFromUnitVectors(down, segment.subVectors(target, joint).normalize())
      elbow.position.y = hand.position.y = -length
      elbow.quaternion.copy(shoulder.quaternion).invert().multiply(foreRotation)
      hand.quaternion.copy(foreRotation).invert().multiply(gunMount.quaternion)
      sleeve.scale.y = forearm.scale.y = length / .31
    }
  }
  const poseGrip = arm(1), poseSupport = arm(-1)

  function leg(side) {
    const hip = new THREE.Group()
    hip.position.set(side * 0.12, 0, 0)
    hip.add(mesh(g.thigh, mats.main))
    const knee = new THREE.Group()
    knee.position.y = -0.3
    hip.add(knee)
    knee.add(mesh(g.shin, mats.main))
    knee.add(mesh(g.boot, mats.kit))
    hips.add(hip)
    return { hip, knee }
  }
  const legR = leg(1)
  const legL = leg(-1)

  // ---------- Waffe ----------
  const weapons = {}
  let weaponKey = null
  let skins = { ...(info.skins ?? {}) }
  function showWeapon(index) {
    const id = WEAPON_ORDER[index] ?? 'ar'
    if (id === weaponKey) return
    if (weaponKey) weapons[weaponKey].group.visible = false
    if (!weapons[id]) {
      weapons[id] = createWeaponModel(id, skins[id], { shadows })
      gunMount.add(weapons[id].group)
    }
    weapons[id].group.visible = true
    weaponKey = id
  }
  // Repetieren (Sniper): läuft lokal ab dem Schuss-Ereignis
  let boltClock = Infinity
  const bolt = {}
  const anchor = new THREE.Vector3(), knob = new THREE.Vector3(), anchorArray = [0, 0, 0]
  function poseWeapon(aim, reload, time, pitch = 0) {
    gunMount.position.set(.14 - aim * .06, .36 + aim * .13, weaponKey === 'pistol' ? -.46 : -.36)
    // Der Oberkörper neigt nur wenig mit (sonst wandert der große Kopf aus der Hitbox), den Rest macht die Waffe
    gunMount.rotation.set(pitch * .65 - .3 * reload, 0, (.36 + Math.sin(time * 6) * .07) * reload)
    const model = WEAPON_MODEL_INFO[weaponKey]
    anchor.fromArray(model.grip)
    if (model.bolt) {
      boltCycle(Math.min(1, boltClock / WEAPONS[weaponKey].fireInterval), bolt)
      const w = 1 - reload
      weapons[weaponKey].setBolt(bolt.lift * w, bolt.pull * w)
      anchor.lerp(boltKnob(model, bolt.lift * w, bolt.pull * w, knob), bolt.reach * w)
      gunMount.rotation.z += bolt.reach * w * .25
    }
    gunMount.updateMatrix()
    poseGrip(anchor.toArray(anchorArray))
    poseSupport(model.fore)
  }
  showWeapon(0)
  poseWeapon(0, 0, 0)

  // ---------- Namensschild ----------
  const tagCanvas = document.createElement('canvas')
  tagCanvas.width = 256
  tagCanvas.height = 64
  const tagTex = new THREE.CanvasTexture(tagCanvas)
  tagTex.colorSpace = THREE.SRGBColorSpace
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthWrite: false, transparent: true }))
  tag.scale.set(1.2, 0.3, 1)
  tag.position.y = 2.15
  tag.renderOrder = 5
  root.add(tag)
  let tagHp = -1
  function drawTag(hp) {
    const ctx = tagCanvas.getContext('2d')
    ctx.clearRect(0, 0, 256, 64)
    ctx.font = '26px "Press Start Compact", monospace'
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'
    ctx.strokeText(info.name, 128, 28)
    ctx.fillStyle = '#fff'
    ctx.fillText(info.name, 128, 28)
    ctx.fillStyle = 'rgba(0,0,0,0.6)'
    ctx.fillRect(68, 40, 120, 10)
    ctx.fillStyle = hp > 35 ? `#${color.getHexString()}` : '#ff4d5a'
    ctx.fillRect(70, 42, 116 * Math.max(0, hp / 100), 6)
    tagTex.needsUpdate = true
  }

  // ---------- Animation ----------
  let phase = 0
  let flash = 0
  let lowBlend = 0
  let slideBlend = 0
  let airBlend = 0
  let reloadBlend = 0
  const tmp = new THREE.Vector3()

  function update(state, dt, time, camera) {
    root.visible = state.alive
    if (!state.alive) return
    root.position.set(state.x, state.y, state.z)
    root.rotation.y = state.yaw
    showWeapon(state.weapon)

    const speed = Math.hypot(state.vx, state.vz)
    lowBlend += ((state.low && !state.sliding ? 1 : 0) - lowBlend) * Math.min(1, dt * 12)
    slideBlend += ((state.sliding ? 1 : 0) - slideBlend) * Math.min(1, dt * 12)
    airBlend += ((state.grounded ? 0 : 1) - airBlend) * Math.min(1, dt * 10)

    // Laufrichtung relativ zur Blickrichtung (rückwärts laufen = Beine rückwärts)
    const fwdSpeed = -state.vx * Math.sin(state.yaw) - state.vz * Math.cos(state.yaw)
    const dir = fwdSpeed < -0.5 ? -1 : 1
    if (state.grounded && !state.sliding) phase += dt * speed * 1.9 * dir
    const stride = Math.min(1, speed / MOVEMENT.maxGroundSpeed) * (1 - airBlend) * (1 - slideBlend)
    const swing = Math.sin(phase) * 0.75 * stride

    // Positive Hüftrotation = Oberschenkel nach vorne, negative Knierotation = Unterschenkel nach hinten.
    // Kurze Beine: Ducken faltet stärker, damit die Füße am Boden bleiben.
    legR.hip.rotation.x = swing + lowBlend * 1.1 + airBlend * 0.6 + slideBlend * 1.35
    legL.hip.rotation.x = -swing + lowBlend * 1.1 - airBlend * 0.25 + slideBlend * 1.2
    legR.knee.rotation.x = -(Math.max(0, -Math.sin(phase + 1.2)) * 0.9 * stride + lowBlend * 1.9 + airBlend * 1.1 + slideBlend * 0.2)
    legL.knee.rotation.x = -(Math.max(0, -Math.sin(phase + 1.2 + Math.PI)) * 0.9 * stride + lowBlend * 1.9 + airBlend * 0.5 + slideBlend * 0.5)
    hips.position.y = HIP_Y - lowBlend * 0.26 - slideBlend * 0.37 + Math.abs(Math.cos(phase)) * 0.03 * stride
    hips.rotation.x = slideBlend * 0.35 - lowBlend * 0.08

    const pitch = state.pitch
    upper.rotation.x = pitch * 0.3 - slideBlend * 0.2 - lowBlend * 0.06
    head.rotation.x = pitch * 0.35
    reloadBlend = THREE.MathUtils.damp(reloadBlend, state.reloading ? 1 : 0, 14, dt)
    boltClock += dt
    poseWeapon(state.aimT ?? 0, reloadBlend, time, pitch)

    // Treffer-Aufleuchten (ganze Figur inkl. Kopf) und Spawnschutz
    flash = Math.max(0, flash - dt * 5)
    for (const m of [mats.main, mats.kit]) {
      if (state.protect) {
        m.emissive.setRGB(0.1, 0.5, 0.6)
        m.emissiveIntensity = 0.5 + Math.sin(time * 10) * 0.3
      } else {
        m.emissive.setRGB(1, 0.15, 0.1)
        m.emissiveIntensity = flash * 1.4
      }
    }

    // Namensschild: Leben aktualisieren, Größe konstant zur Entfernung
    const hp = Math.ceil(state.hp)
    if (hp !== tagHp) {
      tagHp = hp
      drawTag(hp)
    }
    tag.position.y = 2.1 - lowBlend * 0.3 - slideBlend * 0.42
    const d = tmp.copy(root.position).distanceTo(camera.position)
    tag.visible = d < 30
    const s = Math.max(1, d / 10)
    tag.scale.set(1.2 * s * 0.6, 0.3 * s * 0.6, 1)
  }

  const muzzleWorld = new THREE.Vector3()
  return {
    id: info.id,
    root,
    update,
    hit() {
      flash = 1
    },
    /** Schuss-Ereignis dieses Spielers (startet das Repetieren der Sniper). */
    fired(weapon) {
      if (weapon === 'sniper') boltClock = 0
    },
    setSkins(next) {
      skins = { ...next }
      for (const [w, m] of Object.entries(weapons)) m.setSkin(skins[w])
    },
    /** Weltposition der Mündung (für Mündungsfeuer und Leuchtspur). */
    muzzle() {
      const m = weapons[weaponKey]
      root.updateMatrixWorld(true)
      return m ? m.muzzle.getWorldPosition(muzzleWorld) : root.getWorldPosition(muzzleWorld).setY(root.position.y + 1.4)
    },
    dispose() {
      root.removeFromParent()
      for (const m of Object.values(mats)) m.dispose()
      tag.material.dispose()
      tagTex.dispose()
    },
  }
}

export function disposeCharacterGeometries() {
  if (!geos) return
  for (const g of Object.values(geos)) g.dispose()
  geos = null
}
