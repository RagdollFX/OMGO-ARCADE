// Waffe in der Hand (First Person). Liegt in einer eigenen Szene vor der Kamera.
// Animationen: Hüft-/Visierposition, Schwanken bei Mausbewegung, Laufbewegung, Rückstoß-Feder,
// Nachladen (Magazin raus/rein bzw. Pumpen), Waffenwechsel, Neigen beim Sliden, Einfedern bei Landung,
// Repetieren der Sniper (Verschluss hoch/zurück, Hülse fliegt raus, Verschluss vor/runter).
import * as THREE from 'three'
import { createViewRig, MAG_EJECT, MAG_SEAT } from './viewRig.js'
import { WEAPONS, WEAPON_ORDER, MOVEMENT, TICK } from '../../shared/config.js'
import { createWeaponModel, WEAPON_MODEL_INFO, boltCycle, boltKnob, BOLT_EJECT_AT } from './weaponModels.js'
import { POSE, VIEW_SCALE } from './viewPose.js'

const lerp = (a, b, t) => a + (b - a) * t
// Handgelenk sitzt etwas außerhalb/hinter dem Kugelgriff, damit die Finger ihn umfassen
const KNOB_GRIP = new THREE.Vector3(0.006, 0.004, 0.006)

export function createViewmodel(viewScene, viewCamera, { skins = {}, color = 0xffc547 } = {}) {
  const root = new THREE.Group()
  root.scale.setScalar(VIEW_SCALE)
  viewCamera.add(root)
  const models = {}
  let current = null
  let currentId = null
  let reloadElapsed = 0
  let skinMap = { ...skins }

  const rig = createViewRig(viewCamera, root, color)

  function ensure(id) {
    if (!models[id]) {
      const m = createWeaponModel(id, skinMap[id])
      const sight = WEAPON_MODEL_INFO[id].sight
      m.aimPoint = new THREE.Vector3(0, sight.y, sight.z)
      const dot = m.group.children.find(part => part.userData.slot === 'dot')
      if (dot) {
        dot.geometry.computeBoundingBox()
        dot.geometry.boundingBox.getCenter(m.aimPoint)
      }
      if (id !== 'shotgun') {
        m.spare = m.mag.clone()
        m.spare.visible = false
        m.group.add(m.spare)
      }
      m.group.visible = false
      root.add(m.group)
      models[id] = m
    }
    return models[id]
  }

  function show(id) {
    if (id === currentId) return
    if (current) {
      rig.reset(current)
      current.group.visible = false
    }
    current = ensure(id)
    currentId = id
    reloadElapsed = 0
    current.group.visible = true
  }
  // Muzzle-Flash in der Ansichtsszene
  const flashMat = new THREE.SpriteMaterial({ color: 0xffe2a8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const flashCanvas = document.createElement('canvas')
  flashCanvas.width = flashCanvas.height = 64
  {
    const ctx = flashCanvas.getContext('2d')
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,230,1)')
    g.addColorStop(0.3, 'rgba(255,200,110,0.8)')
    g.addColorStop(1, 'rgba(255,120,20,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
  }
  flashMat.map = new THREE.CanvasTexture(flashCanvas)
  flashMat.map.colorSpace = THREE.SRGBColorSpace
  const flash = new THREE.Sprite(flashMat)
  flash.visible = false
  root.add(flash)
  let flashLife = 0

  // ---------- Animationszustand ----------
  const pos = new THREE.Vector3()
  const sightOffset = new THREE.Vector3()
  let kick = 0 // Rückstoß 0..1
  let kickVel = 0
  let swayX = 0
  let swayY = 0
  let bobPhase = 0
  let bobAmp = 0
  let land = 0
  let slideTilt = 0
  let run = 0
  let runPhase = 0

  // ---------- Repetieren und Patronenhülsen ----------
  let boltElapsed = 0
  const bolt = { lift: 0, pull: 0, reach: 0, point: new THREE.Vector3() }
  const casingGeo = new THREE.CylinderGeometry(0.0085, 0.0095, 0.068, 8)
  casingGeo.translate(0, 0.004, 0)
  const casingMat = new THREE.MeshStandardMaterial({ color: 0xd9a845, metalness: 0.8, roughness: 0.32 })
  const casings = Array.from({ length: 3 }, () => {
    const mesh = new THREE.Mesh(casingGeo, casingMat)
    mesh.visible = false
    mesh.scale.setScalar(VIEW_SCALE)
    viewCamera.add(mesh)
    return { mesh, life: 0, vel: new THREE.Vector3(), spin: new THREE.Vector3() }
  })
  let nextCasing = 0
  const portLocal = new THREE.Vector3()
  function ejectCasing() {
    const c = casings[nextCasing]
    nextCasing = (nextCasing + 1) % casings.length
    root.updateMatrix()
    c.mesh.position.copy(portLocal.fromArray(WEAPON_MODEL_INFO[currentId].port)).applyMatrix4(root.matrix)
    c.mesh.quaternion.copy(root.quaternion)
    c.mesh.rotateX(Math.PI / 2)
    c.vel.set(0.9 + Math.random() * 0.35, 0.75 + Math.random() * 0.3, 0.12 + Math.random() * 0.12)
    c.spin.set(9 + Math.random() * 5, 2 - Math.random() * 4, 14 + Math.random() * 6)
    c.life = 0.9
    c.mesh.visible = true
  }
  function updateCasings(dt, visible) {
    for (const c of casings) {
      if (c.life <= 0) continue
      c.life -= dt
      c.vel.y -= 5.5 * dt
      c.mesh.position.addScaledVector(c.vel, dt)
      c.mesh.rotation.x += c.spin.x * dt
      c.mesh.rotation.y += c.spin.y * dt
      c.mesh.rotation.z += c.spin.z * dt
      c.mesh.visible = visible && c.life > 0
    }
  }

  function fire() {
    // Sniper tritt deutlich stärker aus als der Rest
    kickVel += currentId === 'sniper' ? 19 : 9
    if (currentId === 'sniper') boltElapsed = 0
    flashLife = 0.045
    flash.visible = true
    flash.material.rotation = Math.random() * Math.PI
    const s = currentId === 'shotgun' ? 0.22 : currentId === 'sniper' ? 0.26 : 0.14
    flash.scale.setScalar(s * (0.8 + Math.random() * 0.4))
  }

  function landed(speed) {
    land = Math.min(1, speed / 12)
  }

  const muzzleLocal = new THREE.Vector3()

  /**
   * @param s      vorhergesagter Spielerzustand (Body + Waffe)
   * @param look   Mausbewegung dieses Frames (für das Schwanken)
   */
  function update(s, dt, look, time, opts = {}) {
    const id = WEAPON_ORDER[s.weapon] ?? 'ar'
    show(id)
    const def = WEAPONS[id]
    const pose = POSE[id]

    const switchT = 1 - Math.min(1, s.switchTime / def.switchTime)
    // Advance on render frames, bounded by the simulation timer. Fast screens
    // get intermediate poses while corrections and cancellations remain immediate.
    const elapsed = def.reloadTime - s.reloadTime
    reloadElapsed = s.reloadTime > 0
      ? THREE.MathUtils.clamp(reloadElapsed + dt, Math.max(0, elapsed - TICK), Math.min(def.reloadTime, elapsed + TICK))
      : 0
    const r = reloadElapsed / def.reloadTime
    const present = THREE.MathUtils.smootherstep(r, 0, 0.29) * (1 - THREE.MathUtils.smootherstep(r, 0.75, 1))
    const arc = Math.sin(Math.PI * r) ** 2
    const reloadPose = present * (0.89 + 0.11 * Math.cos(2 * Math.PI * (r - 0.23)))
    const follow = arc * Math.sin(2 * Math.PI * (r - 0.09))
    const smooth = THREE.MathUtils.smootherstep
    const boxMag = id !== 'shotgun'
    const lift = boxMag ? smooth(r, 0.10, 0.20) * (1 - smooth(r, 0.20, MAG_EJECT)) : 0
    const flick = boxMag ? smooth(r, MAG_EJECT - 0.035, MAG_EJECT + 0.025) * (1 - smooth(r, MAG_EJECT + 0.025, 0.41)) : 0
    // Pressure builds in the last 25 ms of insertion. The pulse starts with
    // zero slope and acceleration and settles without a second bounce.
    const pressureTime = ((r - MAG_SEAT) * def.reloadTime + 0.025) / 0.095
    const impact = boxMag && pressureTime > 0
      ? pressureTime ** 3 * Math.exp(3 * (1 - pressureTime)) * (1 - smooth(r, 0.93, 1))
      : 0

    // Repetieren folgt dem Feuer-Cooldown der Simulation, auf Renderframes geglättet wie das Nachladen.
    const boltInfo = WEAPON_MODEL_INFO[id]
    let ejectNow = false
    if (boltInfo.bolt && s.fireCooldown > 0) {
      const simElapsed = def.fireInterval - s.fireCooldown
      const before = boltElapsed
      boltElapsed = THREE.MathUtils.clamp(boltElapsed + dt, Math.max(0, simElapsed - TICK), Math.min(def.fireInterval, simElapsed + TICK))
      const ejectTime = BOLT_EJECT_AT * def.fireInterval
      ejectNow = before < ejectTime && boltElapsed >= ejectTime
    } else {
      boltElapsed = def.fireInterval
    }
    boltCycle(boltInfo.bolt ? boltElapsed / def.fireInterval : 1, bolt)
    // Bricht ein Nachladen das Repetieren ab, übernimmt die Nachladeanimation
    const boltWeight = 1 - present
    bolt.lift *= boltWeight
    bolt.pull *= boltWeight
    bolt.reach *= boltWeight
    current.setBolt(bolt.lift, bolt.pull)
    if (boltInfo.knob) boltKnob(boltInfo, bolt.lift, bolt.pull, bolt.point).add(KNOB_GRIP)

    const aim = opts.motion?.aim ?? s.aimT
    const tuck = (opts.motion?.tuck ?? 0) * (1 - aim)
    const rest = opts.motion?.rest ?? 0
    const lean = opts.motion?.lean ?? 0
    // Rückstoß-Feder
    kickVel -= kick * 220 * dt
    kickVel *= Math.exp(-18 * dt)
    kick += kickVel * dt
    // Schwanken folgt der Mausbewegung, federt zurück
    const swayScale = 1 - aim * 0.8
    swayX = lerp(swayX, Math.max(-0.06, Math.min(0.06, -look.x * 0.0009)) * swayScale, Math.min(1, dt * 10))
    swayY = lerp(swayY, Math.max(-0.06, Math.min(0.06, look.y * 0.0009)) * swayScale, Math.min(1, dt * 10))
    // Laufbewegung
    const speed = Math.hypot(s.vx, s.vz)
    const moving = s.grounded && !s.sliding ? Math.min(1, speed / MOVEMENT.maxGroundSpeed) : 0
    bobAmp = lerp(bobAmp, opts.viewBob === false ? 0 : moving, Math.min(1, dt * 8))
    bobPhase += dt * (4 + speed * 1.3)
    land = Math.max(0, land - dt * 4)
    slideTilt = lerp(slideTilt, s.sliding ? 1 : 0, Math.min(1, dt * 10))

    const running = opts.sprint && !opts.motion?.firing && s.grounded && !s.low && !s.sliding && !s.triggerHeld &&
      s.fireCooldown <= 0 && s.reloadTime <= 0 && s.switchTime <= 0 && s.aimT < 0.05 && speed > 1
    run = lerp(run, running ? 1 : 0, 1 - Math.exp(-dt * (running ? 10 : 13)))
    const carry = THREE.MathUtils.smoothstep(run, 0, 1) * (1 - tuck) * (1 - aim)
    runPhase = opts.motion?.phase ?? runPhase + dt * speed * 1.55
    const stride = opts.viewBob === false ? 0 : Math.sin(runPhase)
    const bounce = opts.viewBob === false ? 0 : Math.cos(runPhase * 2)
    const bobX = Math.sin(bobPhase) * 0.012 * bobAmp * (1 - aim * 0.85)
    const bobY = -Math.abs(Math.cos(bobPhase)) * 0.012 * bobAmp * (1 - aim * 0.85)
    pos.set(lerp(pose.hip[0], pose.ads[0], aim), lerp(pose.hip[1], pose.ads[1], aim), lerp(pose.hip[2], pose.ads[2], aim))
    pos.x += bobX + swayX - reloadPose * 0.076 + carry * (0.047 - stride * 0.012)
    pos.y += bobY + swayY - land * 0.04 - (1 - switchT) * 0.35 + reloadPose * 0.112 + carry * (-0.055 + bounce * 0.012)
    pos.z += kick * (0.06 - aim * 0.035) - reloadPose * 0.095 - follow * 0.016 - carry * 0.037
    pos.y += lift * 0.023 - flick * 0.052 + impact * 0.020
    pos.z += flick * 0.012 + impact * 0.008
    // Move the hand targets with the grip; overhead cover reverses the tilt.
    const wallSide = opts.motion?.side ?? 0
    pos.x += (0.024 + 0.063 * wallSide) * tuck
    pos.y -= 0.072 * tuck
    pos.z += (-0.165 - pose.hip[2]) * tuck
    const fold = tuck * (id === 'pistol' ? 0.76 : 1.32) * (1 - 2 * (opts.motion?.lower ?? 0))
    root.rotation.set(
      0.052 * (1 - aim) + kick * 0.12 * (1 - aim * 0.5) - (1 - switchT) * 0.6 + reloadPose * 0.19 + carry * (1.02 + stride * 0.055) + swayY * 1.5 + lift * 0.06 - flick * 0.18 + impact * 0.052 + fold,
      swayX * 2 + 0.118 * (1 - aim) + reloadPose * 0.28 - carry * 0.19 - tuck * (0.16 + wallSide * 0.26),
      slideTilt * 0.28 - reloadPose * 0.32 - follow * 0.095 + bobX * 2 + carry * (-0.19 + stride * 0.05) - tuck * 0.34,
    )
    root.rotation.x *= 1 - rest * 0.45
    root.rotation.z -= lean * 0.14
    // Beim Repetieren kippt die Waffe leicht nach links, damit der Griff zur Hand kommt
    root.rotation.z += bolt.reach * 0.2 * (1 - aim * 0.6)
    root.rotation.y -= bolt.reach * 0.06
    root.rotation.x += bolt.pull * 0.025
    pos.x -= bolt.reach * 0.012
    pos.z += bolt.pull * 0.008
    // Pivot around the rendered dot after recoil, sway, slide and wall cant.
    // At full ADS its camera-space X/Y are exactly zero, with depth free to move.
    sightOffset.copy(current.aimPoint).multiplyScalar(VIEW_SCALE).applyQuaternion(root.quaternion)
    const lock = THREE.MathUtils.smootherstep(aim, 0.1, 1)
    pos.x = lerp(pos.x, -sightOffset.x, lock)
    pos.y = lerp(pos.y, -sightOffset.y, lock)
    root.position.copy(pos)

    const pump = id === 'shotgun' ? Math.min(0.09, Math.max(0, kick) * 0.23) : 0
    const missing = def.magazine - s[`ammo${s.weapon}`]
    rig.update(current, r, carry, stride, pump, missing, s.triggerHeld ? 1 : 0, def.reloadTime, opts.motion, bolt)
    current.group.visible = !(def.scope && aim > 0.9)
    if (ejectNow) ejectCasing()
    updateCasings(dt, root.visible && current.group.visible)
    rig.group.visible = root.visible && current.group.visible
    flash.position.copy(current.muzzle.position)
    if (flashLife > 0) {
      flashLife -= dt
      if (flashLife <= 0) flash.visible = false
    }
    if (current && def.scope && aim > 0.9) flash.visible = false
  }

  return {
    update,
    fire,
    landed,
    /** Mündung in Kamerakoordinaten (für den Start der eigenen Leuchtspur). */
    muzzleInCamera() {
      if (!current) return muzzleLocal.set(0.2, -0.15, -0.8)
      root.updateMatrix()
      return muzzleLocal.copy(current.muzzle.position).applyMatrix4(root.matrix)
    },
    setSkins(next) {
      skinMap = { ...next }
      for (const [id, m] of Object.entries(models)) {
        m.setSkin(skinMap[id])
        m.spare?.children.forEach((part, i) => { part.material = m.mag.children[i].material })
      }
    },
    setVisible(v) {
      root.visible = v
      rig.group.visible = v && !!current?.group.visible
    },
    dispose() {
      root.removeFromParent()
      rig.dispose()
      for (const c of casings) c.mesh.removeFromParent()
      casingGeo.dispose()
      casingMat.dispose()
      flashMat.map.dispose()
      flashMat.dispose()
    },
  }
}

