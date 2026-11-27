// 3D-Szene des Pet Hubs: Zimmer, Haustier (gleicher Controller wie das Desktop Pet), Kamera zum Drehen und
// Zoomen, Ball zum Werfen, Verfolgungsjagd und das Minispiel "Leckerli fangen".
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { buildRoom, floorAt, ROOM } from './room.js'
import { createPetController } from './petController.js'
import { buildProp } from '../render/props.js'
import { VOXEL } from '../render/avatar.js'
import { disposeObject } from '../render/materials.js'
import { CATCH_GAME } from '../shared/game.js'

const clamp = THREE.MathUtils.clamp

export function createHubScene({ canvas, store, options, onEvent = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = options().quality !== 'low'
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#2a2140')
  scene.fog = new THREE.Fog('#2a2140', 9, 16)
  const pm = new THREE.PMREMGenerator(renderer)
  const envScene = new RoomEnvironment()
  scene.environment = pm.fromScene(envScene, 0.04).texture
  scene.environmentIntensity = 0.45
  pm.dispose()
  envScene.traverse((o) => o.geometry?.dispose())

  const room = buildRoom()
  scene.add(room.group)

  // Licht: weiches Himmelslicht, Sonne durchs Fenster (Schatten), warme Lampe
  scene.add(new THREE.HemisphereLight('#fff6ee', '#8a6a80', 0.9))
  const sun = new THREE.DirectionalLight('#fff1dc', 2.2)
  sun.position.set(1.5, 5.5, 4)
  sun.target.position.set(0, 0, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(options().quality === 'high' ? 2048 : 1024, options().quality === 'high' ? 2048 : 1024)
  sun.shadow.camera.left = -4.5
  sun.shadow.camera.right = 4.5
  sun.shadow.camera.top = 4
  sun.shadow.camera.bottom = -4
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 14
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.02
  sun.shadow.radius = 4
  scene.add(sun, sun.target)
  const lamp = new THREE.PointLight('#ffcf8a', 3, 6, 1.6)
  lamp.position.copy(room.lampPos)
  scene.add(lamp)

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40)
  const cam = { yaw: 0, pitch: 0.42, dist: 4.6, target: new THREE.Vector3(0, 0.35, 0), focusPet: false }
  const camGoal = { ...cam, target: cam.target.clone() }

  // ---------- Mauszeiger auf dem Boden ----------
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const pointer = { x: 0, y: 0, inside: false, speed: 0, t: 0, over: null, lastMove: performance.now(), floor: new THREE.Vector3() }
  const bounds = { minX: -ROOM.halfX + 0.5, maxX: ROOM.halfX - 0.5, minZ: -ROOM.halfZ + 0.5, maxZ: ROOM.halfZ - 0.4 }

  let frameCursor = null
  const world = {
    mode: 'hub',
    bounds: () => bounds,
    spots: { bed: ROOM.bed, bowl: ROOM.bowl },
    colliders: room.colliders, // Möbel: Tier läuft drumherum bzw. hüpft ins Körbchen
    groundAt: (x, z) => floorAt(room.colliders, x, z),
    cursor: () => frameCursor,
    options: () => ({ reduced: false, interactions: true }),
  }

  const pet = createPetController({ scene, store, world, options: () => ({ particles: true, volume: options().volume }) })
  pet.brain.setPosition(0, 0.3)
  pet.avatar.object.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  pet.hooks.onEvent = (type, data) => onEvent(type, data)
  pet.hooks.onFed = (res, food) => onEvent('fed', { res, food })

  // ---------- Ball ----------
  // Eigene kleine Ballphysik (keine Engine): Schwerkraft, Abprall an Boden, Wänden und Möbeln, Rollreibung.
  // ball.pos = Auflagepunkt (Unterseite); gedreht wird das innere Mesh um seinen Mittelpunkt, sonst kippt
  // die Kugel beim Rollen um den Auflagepunkt durch den Boden.
  const ballObj = buildProp('ball')
  ballObj.scale.setScalar(VOXEL * 1.3)
  const ballMesh = ballObj.children[0]
  ballMesh.geometry.computeBoundingBox()
  const ballCy = (ballMesh.geometry.boundingBox.min.y + ballMesh.geometry.boundingBox.max.y) / 2
  ballMesh.geometry.translate(0, -ballCy, 0)
  ballMesh.position.y = ballCy
  scene.add(ballObj)
  const ball = { pos: new THREE.Vector3(-1.2, 0, 0.9), vel: new THREE.Vector3(), held: false, drop: false, active: false }
  ballObj.position.copy(ball.pos)
  const BALL_R = ballCy * VOXEL * 1.3
  const rollAxis = new THREE.Vector3()

  function throwBall(to) {
    if (pet.brain.state === 'fetch' || pet.busy) return false
    const from = new THREE.Vector3(camera.position.x * 0.4, 1.4, Math.min(2.2, camera.position.z * 0.5))
    ball.pos.copy(from)
    const t = 0.9
    ball.vel.set((to.x - from.x) / t, (0 - from.y + 0.5 * 9.8 * t * t) / t, (to.z - from.z) / t)
    ball.held = false
    ball.active = true
    pet.brain.fetch(ball, { ...ROOM.home })
    return true
  }

  // Ball gegen Möbel (Ellipsen-Grundflächen mit Höhe h). Gibt true zurück, wenn er auf etwas aufliegt.
  function collideBall(prevY) {
    const p = ball.pos
    const v = ball.vel
    for (const o of room.colliders) {
      const rx = o.rx + BALL_R
      const rz = o.rz + BALL_R
      let ex = (p.x - o.x) / rx
      let ez = (p.z - o.z) / rz
      const d = Math.hypot(ex, ez)
      if (d >= 1 || p.y >= o.h) continue
      if (o.kind === 'ring') {
        // Körbchen: Innenraum ist frei (Kissen als Boden), nur der Rand ist fest
        const irx = Math.max(0.05, o.rx * o.inner - BALL_R)
        const irz = Math.max(0.05, o.rz * o.inner - BALL_R)
        const di = Math.hypot((p.x - o.x) / irx, (p.z - o.z) / irz)
        if (di < 1) continue
        if (prevY >= o.h - 0.01) {
          // Von oben auf den Rand: zur näheren Seite abrollen lassen
          const inward = Math.hypot((p.x - o.x) / (o.rx * o.inner), (p.z - o.z) / (o.rz * o.inner)) < 1.15
          const nx = d > 1e-4 ? ex / d : 0
          const nz = d > 1e-4 ? ez / d : 1
          p.y = o.h
          v.y = Math.abs(v.y) * 0.4
          const push = inward ? -0.9 : 0.9
          v.x = v.x * 0.5 + nx * push
          v.z = v.z * 0.5 + nz * push
          continue
        }
        const wasInside = Math.hypot((p.x - v.x * 0.02 - o.x) / irx, (p.z - v.z * 0.02 - o.z) / irz) < 1.05
        const nx = ex / (d || 1)
        const nz = ez / (d || 1)
        if (wasInside) {
          p.x = o.x + nx * irx * 0.999
          p.z = o.z + nz * irz * 0.999
          reflect(-nx, -nz)
        } else {
          p.x = o.x + nx * rx * 1.001
          p.z = o.z + nz * rz * 1.001
          reflect(nx, nz)
        }
        continue
      }
      if (d < 1e-4) (ex = 0), (ez = 1)
      const nx = ex / (d || 1)
      const nz = ez / (d || 1)
      if (prevY >= o.h - 0.01) {
        // Von oben aufgekommen: abprallen und von der kleinen Oberseite herunterrollen
        p.y = o.h
        v.y = Math.abs(v.y) * 0.45
        v.x = v.x * 0.6 + nx * 0.8
        v.z = v.z * 0.6 + nz * 0.8
      } else {
        p.x = o.x + nx * rx * 1.001
        p.z = o.z + nz * rz * 1.001
        reflect(nx, nz)
      }
    }
  }
  // Geschwindigkeit an der Normalen (Bodenebene) spiegeln, mit Energieverlust
  function reflect(nx, nz) {
    const vn = ball.vel.x * nx + ball.vel.z * nz
    if (vn >= 0) return
    ball.vel.x -= 1.6 * vn * nx
    ball.vel.z -= 1.6 * vn * nz
  }

  function stepBall(dt) {
    const prevY = ball.pos.y
    ball.vel.y -= 9.8 * dt
    ball.pos.addScaledVector(ball.vel, dt)
    collideBall(prevY)
    const floor = floorAt(room.colliders, ball.pos.x, ball.pos.z)
    let grounded = false
    if (ball.pos.y <= floor) {
      ball.pos.y = floor
      grounded = true
      if (ball.vel.y < -0.6) {
        ball.vel.y = -ball.vel.y * 0.5
        ball.vel.x *= 0.85
        ball.vel.z *= 0.85
      } else ball.vel.y = 0
    }
    // Wände
    for (const [axis, min, max] of [['x', bounds.minX - 0.3, bounds.maxX + 0.3], ['z', bounds.minZ - 0.3, bounds.maxZ + 0.2]]) {
      if (ball.pos[axis] < min) (ball.pos[axis] = min), (ball.vel[axis] = Math.abs(ball.vel[axis]) * 0.6)
      if (ball.pos[axis] > max) (ball.pos[axis] = max), (ball.vel[axis] = -Math.abs(ball.vel[axis]) * 0.6)
    }
    if (grounded && ball.vel.y === 0) {
      // Rollreibung
      const f = Math.pow(0.3, dt)
      ball.vel.x *= f
      ball.vel.z *= f
    }
    // Rollen: Drehung um die Achse quer zur Bewegung, Winkel = Weg / Radius
    const hs = Math.hypot(ball.vel.x, ball.vel.z)
    if (hs > 1e-4) {
      rollAxis.set(ball.vel.z / hs, 0, -ball.vel.x / hs)
      ballMesh.rotateOnWorldAxis(rollAxis, (hs * dt) / BALL_R)
    }
    return grounded
  }

  function updateBall(dt) {
    // Fetch abgebrochen (z. B. Minispiel gestartet), während das Tier den Ball trägt → fallen lassen
    if (ball.held && pet.brain.state !== 'fetch') {
      ball.held = false
      ball.drop = true
    }
    if (ball.held) {
      pet.avatar.point('mouth', ball.pos)
      ball.pos.y = Math.max(floorAt(room.colliders, ball.pos.x, ball.pos.z), ball.pos.y - BALL_R * 0.4)
      ballObj.position.copy(ball.pos)
      return
    }
    if (ball.drop) {
      ball.drop = false
      ball.vel.set((Math.random() - 0.5) * 0.6, 1.2, 0.6)
    }
    const floor = floorAt(room.colliders, ball.pos.x, ball.pos.z)
    if (ball.pos.y > floor + 0.0005 || ball.vel.lengthSq() > 0.0004) {
      // Unterschritte, damit der schnelle Ball nicht durch Boden oder Möbel tunnelt
      const steps = Math.min(8, Math.max(1, Math.ceil((ball.vel.length() * dt) / (BALL_R * 0.5))))
      for (let i = 0; i < steps; i++) stepBall(dt / steps)
      if (ball.vel.lengthSq() <= 0.0004 && ball.pos.y <= floorAt(room.colliders, ball.pos.x, ball.pos.z) + 0.0005) ball.vel.set(0, 0, 0)
    }
    ballObj.position.copy(ball.pos)
  }

  // ---------- Verfolgungsjagd & Leckerli fangen ----------
  let mode = null // null | 'ball' | 'chase' | 'catch'
  let modeT = 0
  let chaseCatches = 0
  let chaseCd = 0
  const treats = []
  let treatSpawn = 0
  let caught = 0
  const markerGeo = new THREE.RingGeometry(0.1, 0.14, 24)
  const markerMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.8, depthWrite: false })

  function setMode(next) {
    if (mode === 'catch' && next !== 'catch') clearTreats()
    mode = next
    modeT = 0
    if (next === 'chase' || next === 'catch') {
      pet.brain.follow(true, next === 'catch' ? 2.9 : 2.3)
      chaseCatches = 0
      caught = 0
      treatSpawn = 0.8
    } else pet.brain.follow(false)
    onEvent('mode', { mode })
  }

  function clearTreats() {
    for (const t of treats) {
      scene.remove(t.obj, t.marker)
      disposeObject(t.obj)
    }
    treats.length = 0
  }

  function spawnTreat() {
    const x = clamp((Math.random() - 0.5) * 5.4, bounds.minX, bounds.maxX)
    const z = clamp((Math.random() - 0.5) * 3.8, bounds.minZ, bounds.maxZ)
    const obj = buildProp(Math.random() < 0.15 ? 'star-cookie' : 'fish-snack')
    obj.scale.setScalar(VOXEL * 1.2)
    obj.position.set(x, 3.6, z)
    const marker = new THREE.Mesh(markerGeo, markerMat)
    marker.rotation.x = -Math.PI / 2
    marker.position.set(x, 0.01, z)
    scene.add(obj, marker)
    treats.push({ obj, marker, x, z, y: 3.6, vy: -0.6 - Math.random() * 0.6 })
  }

  function updateModes(dt) {
    if (!mode) return
    modeT += dt
    if (mode === 'chase') {
      chaseCd -= dt
      const p = pet.avatar.object.position
      if (frameCursor && chaseCd <= 0 && Math.hypot(frameCursor.x - p.x, frameCursor.z - p.z) < 0.3) {
        chaseCd = 1.4
        chaseCatches++
        pet.particles.emit('sparkle', { pos: pet.avatar.point('mouth'), count: 6, colors: ['#fff', '#ffd166'], size: 0.09, spread: 0.2, vel: [0, 0.5, 0], velJitter: 0.8, life: 0.8 })
        onEvent('chaseCatch', { count: chaseCatches })
        store.interact('cursor')
      }
      if (modeT > 20) {
        store.interact('play')
        onEvent('chaseEnd', { count: chaseCatches })
        setMode(null)
      }
    } else if (mode === 'catch') {
      const left = CATCH_GAME.duration - modeT
      treatSpawn -= dt
      if (treatSpawn <= 0 && left > 1.5) {
        spawnTreat()
        treatSpawn = Math.max(0.65, 1.5 - modeT * 0.025)
      }
      const mouth = pet.avatar.point('mouth')
      for (let i = treats.length - 1; i >= 0; i--) {
        const t = treats[i]
        t.vy -= 2.6 * dt
        t.y += t.vy * dt
        t.obj.position.y = Math.max(0, t.y)
        t.obj.rotation.y += dt * 3
        t.marker.scale.setScalar(0.6 + (1 - Math.min(1, t.y / 3.6)) * 0.8)
        const near = Math.hypot(t.x - mouth.x, t.z - mouth.z) < 0.34
        if (near && t.y < 0.55) {
          caught++
          pet.particles.emit('crumb', { pos: mouth, count: 4, colors: ['#7cc6ff', '#ffd166'], size: 0.04, spread: 0.1, vel: [0, 0.5, 0.1], velJitter: 0.6, gravity: 3, life: 0.6 })
          onEvent('treatCaught', { caught })
          scene.remove(t.obj, t.marker)
          disposeObject(t.obj)
          treats.splice(i, 1)
        } else if (t.y <= 0) {
          pet.particles.emit('sparkle', { pos: new THREE.Vector3(t.x, 0.05, t.z), count: 3, colors: ['#ffffff'], size: 0.06, spread: 0.1, vel: [0, 0.3, 0], life: 0.5 })
          scene.remove(t.obj, t.marker)
          disposeObject(t.obj)
          treats.splice(i, 1)
        }
      }
      onEvent('catchTick', { left: Math.max(0, left), caught })
      if (left <= 0 && !treats.length) {
        const res = store.awardCatch(caught)
        onEvent('catchEnd', { caught, ...res })
        setMode(null)
      }
    }
  }

  // ---------- Kamera ----------
  let drag = null
  function onPointerDown(e) {
    if (e.button !== 0) return
    const hit = petHit(e)
    if (hit) {
      drag = { pet: true, x: e.clientX, y: e.clientY, moved: false }
      return
    }
    drag = { x: e.clientX, y: e.clientY, moved: false, yaw: camGoal.yaw, pitch: camGoal.pitch }
    canvas.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect()
    const now = performance.now()
    const dt = Math.max(0.008, (now - pointer.t) / 1000)
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1
    ndc.set(nx, ny)
    raycaster.setFromCamera(ndc, camera)
    const prev = pointer.floor.clone()
    if (raycaster.ray.intersectPlane(floorPlane, pointer.floor)) {
      if (pointer.inside) pointer.speed = pointer.speed * 0.6 + (pointer.floor.distanceTo(prev) / dt) * 0.4
    }
    pointer.inside = true
    pointer.t = now
    pointer.lastMove = now
    const hit = pet.avatar.hit(raycaster.ray)
    pointer.over = hit?.part ?? null
    if (hit) pointer.floor.x = hit.point.x // Streichel-Richtung entlang des Tiers
    canvas.style.cursor = drag && !drag.pet ? 'grabbing' : pointer.over ? 'pointer' : mode === 'ball' ? 'crosshair' : 'grab'
    if (drag && !drag.pet) {
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (Math.hypot(dx, dy) > 4) drag.moved = true
      camGoal.yaw = clamp(drag.yaw - dx * 0.006, -1.05, 1.05)
      camGoal.pitch = clamp(drag.pitch + dy * 0.004, 0.12, 1.15)
    } else if (drag?.pet && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true
  }
  function onPointerUp(e) {
    if (!drag) return
    const d = drag
    drag = null
    if (d.moved) return
    if (d.pet) {
      pet.brain.poke()
      onEvent('petClick')
      return
    }
    // Klick auf den Boden
    if (mode === 'ball') {
      const p = pointer.floor
      throwBall({ x: clamp(p.x, bounds.minX, bounds.maxX), z: clamp(p.z, bounds.minZ, bounds.maxZ) })
    }
  }
  function onPointerLeave() {
    pointer.inside = false
    pointer.over = null
  }
  function onWheel(e) {
    e.preventDefault()
    camGoal.dist = clamp(camGoal.dist + e.deltaY * 0.004, 1.6, 7.5)
  }
  function petHit(e) {
    const rect = canvas.getBoundingClientRect()
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(ndc, camera)
    return pet.avatar.hit(raycaster.ray)
  }
  canvas.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })

  /** Kamera auf das Tier richten (Garderobe) oder die Zimmeransicht wiederherstellen. */
  function focusPet(on) {
    cam.focusPet = on
    camGoal.dist = on ? 2.2 : 4.6
    camGoal.pitch = on ? 0.28 : 0.42
    camGoal.yaw = on ? 0.35 : 0
  }

  function updateCamera(dt) {
    const k = Math.min(1, dt * 6)
    cam.yaw += (camGoal.yaw - cam.yaw) * k
    cam.pitch += (camGoal.pitch - cam.pitch) * k
    cam.dist += (camGoal.dist - cam.dist) * k
    const p = pet.avatar.object.position
    const goal = cam.focusPet ? new THREE.Vector3(p.x, 0.3, p.z) : new THREE.Vector3(p.x * 0.25, 0.4, p.z * 0.2)
    cam.target.lerp(goal, Math.min(1, dt * 3))
    camera.position.set(
      cam.target.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
      cam.target.y + Math.sin(cam.pitch) * cam.dist,
      cam.target.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist,
    )
    camera.lookAt(cam.target)
  }

  // ---------- Schleife ----------
  let raf = 0
  let last = performance.now()
  let width = 0
  let height = 0
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h || (w === width && h === height)) return
    width = w
    height = h
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options().quality === 'high' ? 2 : 1.25))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }

  function loop(now) {
    raf = requestAnimationFrame(loop)
    if (document.hidden) {
      last = now
      return
    }
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    resize()
    pointer.speed *= Math.pow(0.05, dt)
    frameCursor = pointer.inside
      ? { x: pointer.floor.x, y: 0.15, z: pointer.floor.z, speed: pointer.speed, present: true, over: pointer.over, idleMs: now - pointer.lastMove }
      : null
    updateModes(dt)
    pet.update(dt)
    updateBall(dt)
    updateCamera(dt)
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  function dispose() {
    cancelAnimationFrame(raf)
    canvas.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('wheel', onWheel)
    clearTreats()
    pet.dispose()
    disposeObject(ballObj)
    disposeObject(room.group)
    markerGeo.dispose()
    markerMat.dispose()
    scene.environment?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }

  return {
    pet,
    throwBall,
    setMode,
    focusPet,
    dispose,
    /** Futter in den Napf legen. */
    feed: (foodId) => pet.offerFood(foodId, { x: ROOM.bowl.x, z: ROOM.bowl.z }),
    get mode() {
      return mode
    },
  }
}
