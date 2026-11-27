// OMGO-DASH: Spiellogik (2D-Physik) und 3D-Darstellung mit three.js.
// Die Physik läuft in festen Schritten (240 Hz) auf einer Ebene, three.js zeigt sie in 3D mit
// PBR-Materialien, Umgebungsreflexionen, Schatten und Bloom.
//
// Zwei Modi:
//   'level'   – festes Level aus level.js mit Ziel
//   'endless' – endlose Strecke aus endless.js, wird schneller und schwerer
// Die Strecke besteht in beiden Modi aus Abschnitten (chunks), die vor der Spielfigur aufgebaut
// und hinter ihr wieder abgebaut werden. Boden und Hintergrund wandern mit.
import * as THREE from 'three'
import { progressStorage } from '../../core/account.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { buildLevel } from './level'
import { createEndless } from './endless'
import {
  groundSurface,
  panelSurface,
  hammeredSurface,
  lacquerSurface,
  logoTexture,
} from './textures'

// ---------- Physik (Einheit: Blöcke, Sekunden) ----------
const BASE_SPEED = 10.4 // Laufgeschwindigkeit
const MAX_ENDLESS_SPEED = 12.5 // Endlos-Modus wird bis hierhin schneller
const SPEED_RAMP = 600 // Blöcke, nach denen der Endlos-Modus 1 Block/s schneller ist
const GRAVITY = 88
const JUMP = 19.5 // Sprung vom Boden und vom Ring
const PAD_JUMP = 27 // Sprungfeld
const MAX_FALL = 30
const ROTATION = Math.PI / ((2 * JUMP) / GRAVITY) // halbe Drehung pro normalem Sprung
const STEP = 1 / 240
const RESPAWN_DELAY = 0.9

// ---------- Strecke ----------
const BUILD_AHEAD = 90 // so weit vor der Figur muss die Strecke stehen
const KEEP_BEHIND = 30 // Abschnitte, die so weit hinten liegen, werden abgebaut
const FLOOR_LENGTH = 240
const DECO_PERIOD = 200 // Hintergrund wiederholt sich alle 200 Blöcke

const GOLD = 0xffc547
const PARTICLE_COUNT = 32

const BEST_KEYS = { level: 'omg-run-best', endless: 'omg-run-best-endless' }

const overlaps = (a, b) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

function loadBest(mode) {
  try {
    return Number(progressStorage.getItem(BEST_KEYS[mode])) || 0
  } catch {
    return 0
  }
}

function saveBest(mode, value) {
  try {
    progressStorage.setItem(BEST_KEYS[mode], String(value))
  } catch {
    // Ohne Speicher gilt die Bestleistung nur für diese Sitzung
  }
}

// Quader, dessen Texturen in Weltgröße kacheln (1 Kachel = tile Blöcke), statt pro Fläche zu strecken
function tiledBox(w, h, d, tile = 1) {
  const geometry = new THREE.BoxGeometry(w, h, d)
  const uv = geometry.attributes.uv
  // Reihenfolge der Flächen: +x, -x, +y, -y, +z, -z
  const sizes = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let face = 0; face < 6; face++) {
    for (let i = 0; i < 4; i++) {
      const k = face * 4 + i
      uv.setXY(k, (uv.getX(k) * sizes[face][0]) / tile, (uv.getY(k) * sizes[face][1]) / tile)
    }
  }
  return geometry
}

function glowMaterial(intensity) {
  return new THREE.MeshStandardMaterial({
    color: GOLD,
    emissive: GOLD,
    emissiveIntensity: intensity,
    metalness: 0.3,
    roughness: 0.3,
  })
}

// Liefert die Abschnitte der Strecke nacheinander, null = Strecke zu Ende
function createCourse(mode) {
  if (mode === 'endless') {
    const generator = createEndless()
    return { length: null, next: () => generator.next() }
  }
  let level = buildLevel()
  return {
    length: level.length,
    next: () => {
      const chunk = level
      level = null
      return chunk
    },
  }
}

export function createGame(canvas, { mode = 'level', onWin, onHud } = {}) {
  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  const background = new THREE.Color()
  scene.background = background
  scene.fog = new THREE.Fog(background, 28, 75)

  // Umgebung für Reflexionen auf allen PBR-Materialien
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTexture
  scene.environmentIntensity = 0.9

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)

  const sun = new THREE.DirectionalLight(0xffffff, 2.4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 10, bottom: -6, near: 1, far: 45 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)

  // Goldenes Licht an der Spielfigur, spiegelt sich in Boden und Blöcken
  const playerLight = new THREE.PointLight(GOLD, 8, 7, 1.6)
  scene.add(playerLight)

  // ---------- Materialien ----------
  const ground = groundSurface()
  const panel = panelSurface()
  const hammered = hammeredSurface()
  const lacquer = lacquerSurface()
  const logo = logoTexture()
  const textures = [ground, panel, hammered, lacquer].flatMap(Object.values).concat(logo)

  const groundMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x1a2a5c,
    metalness: 0.85,
    roughness: 1,
    roughnessMap: ground.roughnessMap,
    normalMap: ground.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    bumpMap: ground.bumpMap,
    bumpScale: 0.5,
    clearcoat: 0.6,
    clearcoatRoughness: 0.15,
  })

  const blockMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x101a40,
    metalness: 0.65,
    roughness: 1,
    roughnessMap: panel.roughnessMap,
    normalMap: panel.normalMap,
    bumpMap: panel.bumpMap,
    bumpScale: 0.8,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  })

  const spikeMaterial = new THREE.MeshPhysicalMaterial({
    color: GOLD,
    metalness: 1,
    roughness: 1,
    roughnessMap: hammered.roughnessMap,
    normalMap: hammered.normalMap,
    bumpMap: hammered.bumpMap,
    bumpScale: 0.6,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
  })

  const playerMaterial = new THREE.MeshPhysicalMaterial({
    map: logo,
    metalness: 0.15,
    roughness: 1,
    roughnessMap: lacquer.roughnessMap,
    normalMap: lacquer.normalMap,
    normalScale: new THREE.Vector2(0.35, 0.35),
    bumpMap: lacquer.bumpMap,
    bumpScale: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  })

  const decoMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x2b3f95,
    metalness: 0.9,
    roughness: 1,
    roughnessMap: panel.roughnessMap,
    normalMap: panel.normalMap,
    clearcoat: 0.8,
  })

  const railMaterial = glowMaterial(2.5)

  // Gemeinsame Geometrien der Hindernisse
  const edgeGeometry = new THREE.BoxGeometry(1, 0.05, 1.02)
  const spikeGeometry = new THREE.ConeGeometry(0.62, 0.92, 4, 1)
  spikeGeometry.rotateY(Math.PI / 4)
  spikeGeometry.translate(0, 0.46, 0)
  const padGeometry = new THREE.SphereGeometry(0.42, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  padGeometry.scale(1, 0.45, 1)
  const orbRingGeometry = new THREE.TorusGeometry(0.4, 0.07, 16, 48)
  const orbCoreGeometry = new THREE.SphereGeometry(0.2, 24, 16)
  const finishGeometry = new THREE.BoxGeometry(0.25, 14, 3)
  const finishMaterial = glowMaterial(2)

  // ---------- Feste Szene ----------
  const world = new THREE.Group()
  scene.add(world)

  // Boden mit zwei leuchtenden Schienen. Er wandert in 2er-Schritten mit (Kachelgröße der
  // Textur), dadurch sieht man den Sprung nicht.
  const floorGroup = new THREE.Group()
  const floor = new THREE.Mesh(tiledBox(FLOOR_LENGTH, 4, 16, 2), groundMaterial)
  floor.position.set(FLOOR_LENGTH / 2, -2, -4)
  floor.receiveShadow = true
  floorGroup.add(floor)
  for (const z of [-0.8, 0.8]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(FLOOR_LENGTH, 0.05, 0.05), railMaterial)
    rail.position.set(FLOOR_LENGTH / 2, 0.025, z)
    floorGroup.add(rail)
  }
  world.add(floorGroup)

  // Hintergrund: schwebende Quader im Logo-Format 2 : 1, ein Muster über 200 Blöcke,
  // dreimal nebeneinander, damit es nahtlos mitwandern kann
  const decoCount = 110
  const deco = new THREE.InstancedMesh(new RoundedBoxGeometry(2, 1, 1, 3, 0.08), decoMaterial, decoCount)
  const decoRandom = (() => {
    let s = 7
    return () => (s = (s * 16807) % 2147483647) / 2147483647
  })()
  const dummy = new THREE.Object3D()
  for (let i = 0; i < decoCount; i++) {
    dummy.position.set(decoRandom() * DECO_PERIOD, -1 + decoRandom() * 16, -8 - decoRandom() * 30)
    dummy.rotation.set(decoRandom() * 0.6 - 0.3, decoRandom() * 1.2 - 0.6, decoRandom() * 0.6 - 0.3)
    dummy.scale.setScalar(0.8 + decoRandom() * 2.5)
    dummy.updateMatrix()
    deco.setMatrixAt(i, dummy.matrix)
  }
  const decoCopies = [deco, deco.clone(), deco.clone()]
  decoCopies.forEach((copy) => world.add(copy))

  // Spielfigur
  const playerMesh = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.1), playerMaterial)
  playerMesh.castShadow = true
  scene.add(playerMesh)

  // Explosionsteile
  const particleGeometry = new RoundedBoxGeometry(0.2, 0.2, 0.2, 2, 0.03)
  const whiteGlow = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.5,
  })
  const particleMeshes = Array.from({ length: PARTICLE_COUNT }, (_, i) => {
    const mesh = new THREE.Mesh(particleGeometry, i % 3 ? spikeMaterial : whiteGlow)
    mesh.visible = false
    mesh.castShadow = true
    scene.add(mesh)
    return mesh
  })

  // ---------- Nachbearbeitung ----------
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.88)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  // ---------- Strecke aus Abschnitten ----------
  let course
  let builtUntil = 0
  let chunks = [] // { end, group, disposables }
  const objects = { spikes: [], blocks: [], pads: [], orbs: [] }

  function addChunk(chunk) {
    const group = new THREE.Group()
    const disposables = []

    for (const b of chunk.blocks) {
      const geometry = tiledBox(b.w, b.h, 1)
      disposables.push(geometry)
      const mesh = new THREE.Mesh(geometry, blockMaterial)
      mesh.position.set(b.x + b.w / 2, b.y + b.h / 2, 0)
      mesh.castShadow = mesh.receiveShadow = true
      const edge = new THREE.Mesh(edgeGeometry, railMaterial)
      edge.scale.x = b.w + 0.02
      edge.position.set(b.x + b.w / 2, b.y + b.h, 0)
      group.add(mesh, edge)
    }

    // Spikes eines Abschnitts als vierseitige Pyramiden in einem InstancedMesh
    if (chunk.spikes.length) {
      const spikes = new THREE.InstancedMesh(spikeGeometry, spikeMaterial, chunk.spikes.length)
      const matrix = new THREE.Matrix4()
      chunk.spikes.forEach((s, i) => spikes.setMatrixAt(i, matrix.makeTranslation(s.x + 0.5, s.y, 0)))
      spikes.castShadow = spikes.receiveShadow = true
      spikes.computeBoundingSphere()
      group.add(spikes)
      disposables.push(spikes)
    }

    for (const p of chunk.pads) {
      p.used = false
      p.material = glowMaterial(3)
      disposables.push(p.material)
      const mesh = new THREE.Mesh(padGeometry, p.material)
      mesh.position.set(p.x + 0.5, p.y, 0)
      group.add(mesh)
    }

    for (const o of chunk.orbs) {
      o.used = false
      o.material = glowMaterial(3)
      disposables.push(o.material)
      o.mesh = new THREE.Group()
      o.mesh.add(
        new THREE.Mesh(orbRingGeometry, o.material),
        new THREE.Mesh(orbCoreGeometry, o.material),
      )
      o.mesh.position.set(o.x, o.y, 0)
      group.add(o.mesh)
    }

    if (chunk.finish) {
      const finish = new THREE.Mesh(finishGeometry, finishMaterial)
      finish.position.set(chunk.finish, 7, 0)
      group.add(finish)
    }

    world.add(group)
    chunks.push({ end: chunk.end, group, disposables })
    for (const key of Object.keys(objects)) objects[key].push(...chunk[key])
    builtUntil = chunk.end
  }

  function removeChunk(chunk) {
    world.remove(chunk.group)
    chunk.disposables.forEach((d) => d.dispose())
  }

  // Strecke vor der Figur auffüllen, Abschnitte hinter ihr abbauen
  function updateCourse() {
    while (builtUntil < player.x + BUILD_AHEAD) {
      const chunk = course.next()
      if (!chunk) break
      addChunk(chunk)
    }
    if (chunks.length && chunks[0].end < player.x - KEEP_BEHIND) {
      while (chunks.length && chunks[0].end < player.x - KEEP_BEHIND) removeChunk(chunks.shift())
      const behind = player.x - KEEP_BEHIND
      objects.spikes = objects.spikes.filter((s) => s.x > behind)
      objects.blocks = objects.blocks.filter((b) => b.x + b.w > behind)
      objects.pads = objects.pads.filter((p) => p.x > behind)
      objects.orbs = objects.orbs.filter((o) => o.x > behind)
    }
  }

  function resetCourse() {
    chunks.forEach(removeChunk)
    chunks = []
    for (const key of Object.keys(objects)) objects[key] = []
    builtUntil = 0
    course = createCourse(mode)
    updateCourse()
  }

  // ---------- Spielzustand ----------
  let input = false
  let attempts = 0
  let best = loadBest(mode)
  let player = { x: 0 }
  let particles = []
  let camY = 0
  let shake = 0
  let won = false
  let frame = 0
  let lastTime = 0
  let accumulator = 0
  let time = 0
  let lastHud = ''

  const progress = () => (course.length ? Math.min(1, Math.max(0, player.x / course.length)) : 0)
  const distance = () => Math.max(0, Math.floor(player.x))
  const score = () => (mode === 'endless' ? distance() : Math.floor(progress() * 100))
  const speed = () =>
    mode === 'endless'
      ? Math.min(MAX_ENDLESS_SPEED, BASE_SPEED + player.x / SPEED_RAMP)
      : BASE_SPEED

  function reset() {
    attempts++
    won = false
    player = { x: 0, y: 0, vy: 0, angle: 0, grounded: true, dead: false, deadTimer: 0 }
    resetCourse()
    particles = []
    particleMeshes.forEach((m) => (m.visible = false))
    playerMesh.visible = true
    camY = 0
  }

  function die() {
    if (player.dead) return
    player.dead = true
    player.deadTimer = RESPAWN_DELAY
    playerMesh.visible = false
    shake = 0.35
    if (score() > best) {
      best = score()
      saveBest(mode, best)
    }
    particles = particleMeshes.map((mesh) => {
      const angle = Math.random() * Math.PI * 2
      const force = 3 + Math.random() * 9
      mesh.visible = true
      mesh.position.set(player.x + 0.5, player.y + 0.5, 0)
      mesh.scale.setScalar(0.6 + Math.random() * 1.2)
      return {
        mesh,
        vx: Math.cos(angle) * force,
        vy: Math.sin(angle) * force,
        vz: (Math.random() - 0.5) * 8,
        spin: (Math.random() - 0.5) * 20,
        life: 0.6 + Math.random() * 0.5,
      }
    })
  }

  function win() {
    won = true
    best = 100
    saveBest(mode, best)
    onWin?.({ attempts })
  }

  function update(dt) {
    time += dt
    shake = Math.max(0, shake - dt)

    for (const p of particles) {
      p.vy -= 20 * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt)
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.y += p.spin * dt
      p.life -= dt
      if (p.life <= 0) p.mesh.visible = false
    }
    particles = particles.filter((p) => p.life > 0)

    if (won) return
    if (player.dead) {
      player.deadTimer -= dt
      if (player.deadTimer <= 0) reset()
      return
    }

    const prevY = player.y
    player.x += speed() * dt
    player.vy = Math.max(player.vy - GRAVITY * dt, -MAX_FALL)
    player.y += player.vy * dt
    player.grounded = false

    if (player.y <= 0) {
      player.y = 0
      player.vy = 0
      player.grounded = true
    }

    // Blöcke: von oben landen, sonst Absturz
    const body = { x: player.x + 0.04, y: player.y, w: 0.92, h: 1 }
    for (const b of objects.blocks) {
      if (b.x > player.x + 2 || b.x + b.w < player.x - 1) continue
      if (!overlaps(body, b)) continue
      const top = b.y + b.h
      if (prevY >= top - 0.05 && player.vy <= 0) {
        player.y = top
        player.vy = 0
        player.grounded = true
        body.y = top
      } else {
        return die()
      }
    }

    // Spikes: kleine Trefferfläche, damit knappe Sprünge fair bleiben
    const core = { x: player.x + 0.14, y: player.y + 0.1, w: 0.72, h: 0.78 }
    for (const s of objects.spikes) {
      if (s.x > player.x + 2 || s.x < player.x - 2) continue
      if (overlaps(core, { x: s.x + 0.32, y: s.y, w: 0.36, h: 0.62 })) return die()
    }

    // Sprungfelder
    for (const p of objects.pads) {
      if (p.used) continue
      if (overlaps(body, { x: p.x + 0.1, y: p.y, w: 0.8, h: 0.3 })) {
        p.used = true
        player.vy = PAD_JUMP
        player.grounded = false
      }
    }

    // Sprungringe: auslösen, solange gedrückt wird
    for (const o of objects.orbs) {
      if (o.used || !input) continue
      if (Math.hypot(player.x + 0.5 - o.x, player.y + 0.5 - o.y) < 1) {
        o.used = true
        player.vy = JUMP
        player.grounded = false
      }
    }

    if (player.grounded && input) {
      player.vy = JUMP
      player.grounded = false
    }

    // In der Luft drehen, am Boden auf die nächste Seite einrasten
    if (player.grounded) {
      const target = Math.round(player.angle / (Math.PI / 2)) * (Math.PI / 2)
      player.angle += (target - player.angle) * Math.min(1, dt * 30)
    } else {
      player.angle += ROTATION * dt
    }

    if (course.length && player.x >= course.length) win()
  }

  // ---------- Darstellung ----------
  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const size = renderer.getSize(new THREE.Vector2())
    if (!width || !height || (size.x === width && size.y === height)) return
    renderer.setSize(width, height, false)
    composer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  function render(dt) {
    resize()
    updateCourse()

    const { x, y } = player
    camY += (Math.max(0, y - 3.5) - camY) * Math.min(1, dt * 6)
    const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 0.8 : 0
    const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 0.8 : 0
    camera.position.set(x + 3 + shakeX, 3.4 + camY + shakeY, 11.5)
    camera.lookAt(x + 5.5, 1.6 + camY, 0)

    sun.position.set(x + 2, 14, 10)
    sun.target.position.set(x + 4, 0, 0)

    // Boden und Hintergrund wandern mit
    floorGroup.position.x = Math.floor(x / 2) * 2 - 60
    const decoBase = Math.floor(x / DECO_PERIOD) * DECO_PERIOD
    decoCopies.forEach((copy, i) => (copy.position.x = decoBase + (i - 1) * DECO_PERIOD))

    // Farbe: im Level von Blau über Violett nach Magenta, im Endlos-Modus pendelnd
    const shift =
      mode === 'endless' ? 0.5 - 0.5 * Math.cos((x / 400) * Math.PI * 2) : progress()
    const hue = (225 + shift * 85) / 360
    background.setHSL(hue, 0.55, 0.1)
    scene.fog.color.copy(background)
    decoMaterial.color.setHSL(hue, 0.5, 0.35)

    playerMesh.position.set(x + 0.5, y + 0.5, 0)
    playerMesh.rotation.z = -player.angle
    playerLight.position.set(x + 0.5, y + 1.2, 1.5)
    playerLight.intensity = player.dead ? 0 : 8

    for (const p of objects.pads) p.material.emissiveIntensity = p.used ? 0.4 : 3
    for (const o of objects.orbs) {
      o.mesh.rotation.y = time * 2
      o.mesh.scale.setScalar(1 + Math.sin(time * 8) * 0.06)
      o.material.emissiveIntensity = o.used ? 0.3 : 3
    }

    composer.render(dt)

    const hud = { mode, score: score(), best, attempts }
    const key = `${hud.score}|${hud.best}|${hud.attempts}`
    if (key !== lastHud) {
      lastHud = key
      onHud?.(hud)
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - (lastTime || now)) / 1000)
    lastTime = now
    accumulator += dt
    while (accumulator >= STEP) {
      update(STEP)
      accumulator -= STEP
    }
    render(dt)
    frame = requestAnimationFrame(loop)
  }

  reset()
  frame = requestAnimationFrame(loop)

  return {
    setInput(pressed) {
      input = pressed
    },
    restart() {
      attempts = 0
      reset()
    },
    destroy() {
      cancelAnimationFrame(frame)
      chunks.forEach(removeChunk)
      scene.traverse((object) => {
        object.geometry?.dispose()
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        materials.forEach((m) => m?.dispose())
      })
      ;[edgeGeometry, spikeGeometry, padGeometry, orbRingGeometry, orbCoreGeometry, finishGeometry].forEach(
        (g) => g.dispose(),
      )
      ;[blockMaterial, spikeMaterial, finishMaterial].forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      envTexture.dispose()
      pmrem.dispose()
      composer.dispose()
      renderer.dispose()
    },
  }
}
