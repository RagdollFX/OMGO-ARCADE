// OMGO SLICE: Spielablauf und Darstellung.
//
// Szene im Stil des Werbebanners (banner.webp): sonniger Himmel, Voxel-Palmen, Wolken und die Theke der
// Smoothie-Bar (scenery.js). Das Banner selbst hängt als simulierter Stoff hinter der Spielebene (cloth.js).
// Licht: warme Sonne mit Schatten, blauer Himmel/rosa Boden als Hemisphärenlicht, Reflexionen aus einer
// Himmels-Umgebung; neutrales Tonemapping hält die Farben satt.
// Früchte fliegen in der Ebene z ≈ 0. Mit gedrückter Maustaste (oder dem Finger) zieht man die Klinge.
// Jedes Bewegungsstück der Klinge ergibt mit der Kamera eine Ebene (beide Sichtstrahlen liegen darin).
// Trifft das Stück eine Frucht, wird sie genau an dieser Ebene geteilt:
//   - Jede Frucht ist ein Softbody (softbody.js): Würfelgitter mit Lattice Shape Matching. Der Vertex-Shader
//     verformt das Netz über eine Textur mit den Partikelpositionen (fruits.js).
//   - Früchte bestehen aus Mikro-Voxeln (voxels.js). Das Gitter wird sofort geteilt, die Voxel werden im
//     Web Worker (cut.worker.js) nach Seite der Ebene aufgeteilt und neu vernetzt.
//     Mit der Antwort übernehmen die Hälften den aktuellen Zustand und bekommen einen Impuls pro Partikel
//     (auseinander, Scherung an der Schnittfläche, Kippen zur Kamera) – sie wackeln nach.
// Das Innere kommt aus den Fruchtshadern (fruits.js), Saft und Flecken aus fx.js, Regeln und Wellen aus rules.js.
// Saftspritzer beim Schnitt sind eine echte Flüssigkeit (Position Based Fluids, fluid.js): Strahlen aus der
// Schnittfläche dehnen sich, schnüren sich ein und zerfallen in Tropfen. Feiner Nebel bleibt ballistisch.
// Wo die Flüssigkeit auftrifft – Stoffbanner, Theke (Vorderseite und Platte), Palmen, Büsche – bleibt sie als
// Tropfen haften (createStuckDrops), bewegt sich mit der Fläche, rinnt an senkrechten Flächen und trocknet ein.
import * as THREE from 'three'
import gsap from 'gsap'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { progressStorage } from '../../core/account.js'
import { createMaterials } from '../omgo-memory/materials.js'
import {
  FRUITS, FIRMNESS, WHOLE_FIRMNESS, fruitModel, insideFruit, createFruitMaterial, createFruitDepthMaterial,
  createLatticeTexture, writeLatticeTexture,
} from './fruits.js'
import { Softbody, buildLattice, embed } from '../../../../shared/softbody/softbody.js'
import { createCollider, findPairs, solveContacts, collisionMass, MAX_CONTACT_DV } from './collisions.js'
import { createCutHandler, describeMask } from './cutService.js'
import { splitMask, voxelMesh } from './voxels.js'
import { createStains, createJuice, createParticles, createBlade, createFluidView, createStuckDrops, STUCK } from './fx.js'
import { surfaceHit, HIT } from './fluid.js'
import { createFluidClient } from './fluidClient.js'
import { createScenery, createSkyEnvironment } from './scenery.js'
import { createClothBanner } from './cloth.js'
import bannerUrl from './banner.webp'
import {
  BEST_KEY, BEST_COMBO_KEY, STRIKES, SCORE, COMBO_WINDOW, comboBonus, planWave, createRng,
} from './rules.js'

const GRAVITY = 9.5
const CAM_Z = 11
const FOV = 38
const WALL_Z = -2.4 // Vorderseite der Theke
const BANNER_Z = -1.25
const BLADE_Z = 1.2 // Klinge liegt vor den Früchten
const BLADE_LIFE = 0.11 // so lange bleibt ein Punkt der Klingenspur sichtbar (s)
const MAX_GEN = 3 // so oft lässt sich ein Stück weiter teilen
const MIN_PIECE_RADIUS = 0.09
const SUBSTEPS = 4 // Softbody-Teilschritte pro Frame
const MAX_PIECES = 70
const BOMB_VOLUME = (4 / 3) * Math.PI * 0.44 ** 3 // für die Kollisionsmasse der Bombe
const FLUID_MAX = 1600 // höchstens so viele Flüssigkeitspartikel gleichzeitig

// Netzschnitte laufen im Web Worker (cut.worker.js). Ohne Worker (oder wenn er ausfällt) rechnet derselbe
// Service im Hauptthread. Ergebnisse werden gesammelt und am Anfang des nächsten Frames übernommen.
function createCutClient() {
  const results = []
  const local = createCutHandler()
  let worker = null
  try {
    worker = new Worker(new URL('./cut.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => results.push(event.data)
    worker.onerror = () => {
      worker?.terminate()
      worker = null
    }
  } catch {
    worker = null
  }
  return {
    post(msg, { alsoLocal = false } = {}) {
      // Grundformen liegen zusätzlich lokal, damit ein ausgefallener Worker das Spiel nicht stoppt
      if (alsoLocal || !worker) {
        const out = local(msg)
        if (out && !worker) results.push(out)
      }
      if (worker) worker.postMessage(msg)
    },
    drain() {
      return results.splice(0)
    },
    dispose() {
      worker?.terminate()
    },
  }
}

// Geometrie eines Stücks: Netz (Ruhelage) + Einbettung ins Softbody-Gitter
function buildPieceGeometry(info) {
  const g = new THREE.BufferGeometry()
  const { mesh, embed } = info
  g.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 3))
  g.setAttribute('rest', new THREE.BufferAttribute(mesh.rest, 3))
  g.setAttribute('inner', new THREE.BufferAttribute(mesh.inner, 1))
  g.setAttribute('aFace', new THREE.BufferAttribute(mesh.face, 2))
  g.setAttribute('aDepth', new THREE.BufferAttribute(mesh.depth, 1))
  g.setAttribute('aCellA', new THREE.BufferAttribute(embed.cellA, 4))
  g.setAttribute('aCellB', new THREE.BufferAttribute(embed.cellB, 4))
  g.setAttribute('aLocal', new THREE.BufferAttribute(embed.local, 3))
  return g
}

function load(key) {
  try {
    return Number(progressStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

function save(key, value) {
  try {
    progressStorage.setItem(key, String(value))
  } catch {
    // ohne Speicher gilt die Bestleistung nur für diese Sitzung
  }
}

// Sanfte Vignette, etwas mehr Sättigung (Banner-Look), leichte chromatische Aberration am Rand,
// weißer Blitz (Bombe), roter Rand (Fehler)
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uHurt: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFlash;
    uniform float uHurt;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * r2 * 0.005;
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + off).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - off).b;
      float v = smoothstep(1.1, 0.35, length(d * vec2(1.0, 1.25)));
      c *= mix(0.74, 1.0, v);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.2), 0.0);
      float n = fract(sin(dot(vUv * 1000.0 + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * 0.01;
      c = mix(c, c * vec3(1.3, 0.35, 0.3) + vec3(0.1, 0.0, 0.0), uHurt * (1.0 - v * 0.7));
      c = mix(c, vec3(1.0, 0.95, 0.85), uFlash);
      gl_FragColor = vec4(c, 1.0);
    }`,
}

// Schutz vor ungültigen Pixeln: NaN/Inf (z. B. aus einem Treiber-Sonderfall) würde der Bloom über den ganzen
// Bildschirm verschmieren (schwarzes Bild). Solche Pixel werden schwarz, extreme Werte begrenzt.
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = any(isnan(c)) || any(isinf(c)) || c.r != c.r || c.g != c.g || c.b != c.b;
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(clamp(c.rgb, 0.0, 64.0), c.a);
    }`,
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onHud: Function, onPopup: Function }} options
 */
export function createGame(canvas, { onHud, onPopup }) {
  const loadStart = performance.now()
  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  const pixelRatio = Math.min(window.devicePixelRatio, 1.75)
  renderer.setPixelRatio(pixelRatio)
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x3f9bff)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  camera.position.set(0, 0, CAM_Z)

  const envTarget = createSkyEnvironment(renderer)
  scene.environment = envTarget.texture
  scene.environmentIntensity = 0.75

  // ---------- Licht ----------
  // Sonne oben links vorne: warme Lichtkanten oben an jedem Voxel, Schatten auf Banner und Theke
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.7)
  sun.position.set(-6, 9, 12)
  sun.target.position.set(0, 0, -2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 9, bottom: -9, near: 1, far: 40 })
  scene.add(sun, sun.target)
  // Gegenlicht vom Himmel (oben rechts hinten): helle Silhouetten wie im Banner
  const rim = new THREE.DirectionalLight(0xbfe2ff, 1.6)
  rim.position.set(6, 6, -4)
  scene.add(rim)
  scene.add(new THREE.HemisphereLight(0x9ad4ff, 0xff9ccf, 0.95))
  // Lichter für Bomben (fest angelegt, damit sich die Zahl der Lichter nie ändert → keine Shader-Neukompilierung)
  const bombLights = [0, 1, 2].map(() => {
    const l = new THREE.PointLight(0xff7a2a, 0, 6, 2)
    scene.add(l)
    return l
  })
  const blastLight = new THREE.PointLight(0xffb060, 0, 25, 2)
  scene.add(blastLight)

  // ---------- Kulisse und Stoffbanner ----------
  const lib = createMaterials(renderer)
  const rng = createRng(Date.now())
  const scenery = createScenery(scene, { rng, wallZ: WALL_Z })
  const bannerTexture = new THREE.TextureLoader().load(bannerUrl)
  bannerTexture.colorSpace = THREE.SRGBColorSpace
  bannerTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const cloth = createClothBanner(scene, { texture: bannerTexture, z: BANNER_Z })

  // ---------- Bombe ----------
  const ironMat = lib.pbr('iron', { bumpScale: 0.8, envMapIntensity: 1.6, roughness: 0.9 })
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x220303, emissive: 0xff2a10, emissiveIntensity: 1, roughness: 0.4 })
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 0.9 })
  const bombGeo = new THREE.SphereGeometry(0.44, 48, 32)
  const bandGeo = new THREE.TorusGeometry(0.445, 0.035, 12, 64)
  const capGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.12, 24)
  const fuseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.48, 0),
    new THREE.Vector3(0.05, 0.6, 0.02),
    new THREE.Vector3(0.14, 0.68, 0),
    new THREE.Vector3(0.22, 0.7, -0.02),
  ])
  const fuseGeo = new THREE.TubeGeometry(fuseCurve, 16, 0.022, 6)
  const FUSE_TIP = new THREE.Vector3(0.22, 0.7, -0.02)

  function buildBomb() {
    const group = new THREE.Group()
    const body = new THREE.Mesh(bombGeo, ironMat)
    const band = new THREE.Mesh(bandGeo, bandMat)
    band.rotation.x = Math.PI / 2
    const cap = new THREE.Mesh(capGeo, ironMat)
    cap.position.y = 0.44
    const fuse = new THREE.Mesh(fuseGeo, fuseMat)
    for (const m of [body, band, cap, fuse]) {
      m.castShadow = true
      m.receiveShadow = true
      group.add(m)
    }
    return group
  }

  // ---------- Früchte ----------
  // Pro Sorte: Voxelmodell, Netz der ganzen Frucht, Softbody-Gitter, Einbettung, Geometrie.
  // Das Voxelmodell geht einmal an den Schnitt-Worker.
  const cutClient = createCutClient()
  const fruitKit = {}
  for (const id of Object.keys(FRUITS)) {
    const model = fruitModel(id)
    const mask = model.base.slice()
    const lattice = buildLattice(voxelMesh(model, mask).position, insideFruit(id))
    const info = describeMask(model, mask, lattice)
    const collider = createCollider(id, [], info.mesh.position)
    cutClient.post({ type: 'model', fruit: id, model }, { alsoLocal: true })
    fruitKit[id] = {
      id,
      model,
      lattice,
      info,
      mask,
      geometry: buildPieceGeometry(info),
      collider,
      sampleEmbed: embed(collider.samples, lattice),
      juice: new THREE.Color(FRUITS[id].juice),
    }
  }

  // ---------- Effekte ----------
  // Flecken auf der Theke (Schicht vor den Brettern, Lage in resize)
  const stains = createStains(scene, { wallZ: WALL_Z, width: 40, height: 2.4, resolution: 2048 })
  // Flecken auf der Thekenplatte (waagrecht, Lage in resize)
  const ledgeDepth = scenery.ledgeFrontZ - scenery.ledgeBackZ
  const floorStains = createStains(scene, { width: 40, height: ledgeDepth, resolution: 2048, floor: true })
  floorStains.mesh.position.z = (scenery.ledgeFrontZ + scenery.ledgeBackZ) / 2
  const stuck = createStuckDrops(scene)
  const propTmp = new THREE.Matrix4()
  let bounds = { halfW: 6, halfH: 3.8, g: GRAVITY }
  // Tropfen (Nebel und Flüssigkeit) landen auf dem Stoffbanner (Fleck + kleiner Stoß in den Stoff) oder auf
  // der Theke. Feiner Nebel (< 0.008) verdunstet ohne Fleck. Was daneben fliegt, verschwindet in der Ferne.
  // Die Prüfung (surfaceHit, fluid.js) ist dieselbe für den Nebel hier und die Flüssigkeit im Worker.
  const surfaceEnv = {
    bannerZ: BANNER_Z,
    wallZ: WALL_Z,
    counterTop: -4,
    ledgeFrontZ: scenery.ledgeFrontZ,
    ledgeBackZ: scenery.ledgeBackZ,
    cloth: null,
    // Palmen und Büsche: Welt → Raum der Boxen (jeden Frame neu, die Kronen schwanken)
    props: scenery.props.map((p) => ({ object: p.object, boxes: p.boxes, bound: p.bound, inv: new Float32Array(16) })),
  }
  function refreshSurfaces() {
    surfaceEnv.counterTop = scenery.counterTop
    surfaceEnv.cloth = cloth.surfaceInfo()
    for (const p of surfaceEnv.props) p.inv.set(propTmp.copy(p.object.matrixWorld).invert().elements)
  }
  // Treffer: Fleck auf Banner/Theke; Flüssigkeit (mit info) bleibt zusätzlich als Tropfen haften
  const stuckRadius = 0.05
  function applyJuiceHit(kind, x, y, z, vx, vy, vz, size, color, info = null) {
    const wet = size >= 0.008
    if (kind === HIT.CLOTH) {
      if (wet) cloth.splat(x, y, vx, vy, size, color)
      cloth.poke(x, y, vz * size * 6, 0.25)
      if (info) stuck.add(STUCK.CLOTH, -1, info.u, info.v, 0, 0, 0, 1, stuckRadius, color, cloth.cellSize)
    } else if (kind === HIT.COUNTER) {
      if (wet) stains.splat(x, y, vx, vy, size, color)
      if (info) stuck.add(STUCK.WORLD, -1, x, y, WALL_Z + 0.01, 0, 0, 1, stuckRadius, color)
    } else if (kind === HIT.LEDGE) {
      if (wet) floorStains.splatFloor(x, z, vx, vz, size, color)
      if (info) stuck.add(STUCK.WORLD, -2, x, scenery.counterTop + 0.01, z, 0, 1, 0, stuckRadius * 1.2, color)
    } else if (kind === HIT.PROP && info) {
      stuck.add(STUCK.PROP, info.group, info.lx, info.ly, info.lz, info.nx, info.ny, info.nz, stuckRadius, color)
    }
  }
  function juiceHit(x, y, z, vx, vy, vz, size, color) {
    const kind = surfaceHit(surfaceEnv, x, y, z, vz, size)
    if (kind) applyJuiceHit(kind, x, y, z, vx, vy, vz, size, color)
    return kind !== HIT.NONE
  }
  const juice = createJuice(scene, { gravity: GRAVITY, floorY: -12, collide: juiceHit })
  const stuckCtx = { cloth, props: surfaceEnv.props }
  // Kernradius 0.1: Partikelabstand 5 cm – Tropfen sind gut sichtbar, das Budget reicht für viele Spritzer
  const fluid = createFluidClient({ max: FLUID_MAX, h: 0.1, gravity: GRAVITY, floorY: -12 }, applyJuiceHit)
  const fluidView = createFluidView(scene, fluid, { max: FLUID_MAX })
  const sparks = createParticles(scene, { max: 1800, additive: true, gravity: 4, drag: 2.2, pixelRatio })
  const smoke = createParticles(scene, { max: 400, additive: false, gravity: -0.6, drag: 1.2, pixelRatio })
  const blade = createBlade(scene)

  // ---------- Nachbearbeitung ----------
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new ShaderPass(SanitizeShader))
  // Schwelle im HDR-Bereich: beleuchtete Früchte (~1) leuchten nicht, Klinge und Funken (3–6) schon
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 1.35)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const grade = new ShaderPass(GradeShader)
  composer.addPass(grade)

  // ---------- Zustand ----------
  const pieces = []
  let phase = 'loading' // loading | title | play | over
  let score = 0
  let best = load(BEST_KEY)
  let bestCombo = load(BEST_COMBO_KEY)
  let strikes = 0
  let sliced = 0
  let wave = 0
  let queue = [] // geplante Würfe { at, launch }
  let waveWait = 0
  let clock = 0
  let timeScale = 1
  let hitStop = 0
  let shake = 0
  let destroyed = false
  let frame = 0
  let overCall = null
  let startCall = null
  let banner = null
  let bannerCall = null
  const stroke = { count: 0, last: -1, pos: null }

  // ---------- HUD ----------
  function pushHud() {
    onHud?.({
      phase,
      loading: phase === 'loading',
      score,
      best,
      bestCombo,
      strikes,
      maxStrikes: STRIKES.max,
      sliced,
      banner,
      over: phase === 'over',
    })
  }

  function showBanner(title, sub = '', seconds = 1.8, kind = '') {
    banner = { title, sub, kind, id: Math.random() }
    bannerCall?.kill()
    bannerCall = gsap.delayedCall(seconds, () => {
      banner = null
      pushHud()
    })
    pushHud()
  }

  const projV = new THREE.Vector3()
  function popupAt(world, text, kind) {
    projV.copy(world).project(camera)
    onPopup?.({ id: Math.random(), x: (projV.x * 0.5 + 0.5) * 100, y: (0.5 - projV.y * 0.5) * 100, text, kind })
  }

  function addScore(points) {
    score += points
    if (score > best) {
      best = score
      save(BEST_KEY, best)
    }
  }

  // ---------- Größe ----------
  function resize() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    bloom.resolution.set(w / 2, h / 2)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z
    bounds = { halfW: halfH * camera.aspect, halfH, g: GRAVITY }
    const viewScale = h / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)))
    sparks.setViewHeight(viewScale)
    smoke.setViewHeight(viewScale)
    // Kulisse und Banner an das Bildformat anpassen
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const halfAt = (z) => {
      const hh = tanHalf * (CAM_Z - z)
      return { halfW: hh * camera.aspect, halfH: hh }
    }
    scenery.layout(halfAt)
    stains.mesh.position.y = scenery.counterTop - 1.2
    floorStains.mesh.position.y = scenery.counterTop + 0.003
    const b = halfAt(BANNER_Z)
    cloth.layout(b.halfH - 0.25, b.halfW * 2 * 0.86)
  }
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  resize()

  // ---------- Stücke ----------
  function addPiece(p) {
    pieces.push(p)
    scene.add(p.object)
    return p
  }

  function removePiece(i) {
    const p = pieces[i]
    scene.remove(p.object)
    if (p.kind === 'fruit') {
      if (p.ownGeometry) p.object.geometry.dispose()
      p.material.dispose()
      p.depth.dispose()
      p.texture.dispose()
    }
    if (p.light) p.light.intensity = 0
    pieces.splice(i, 1)
  }

  function clearPieces() {
    for (let i = pieces.length - 1; i >= 0; i--) removePiece(i)
  }

  // Ein Fruchtstück: Softbody + Netz, das der Vertex-Shader über die Partikeltextur verformt
  function makeFruitPiece({ type, body, geometry, info, mask, ownGeometry, gen = 0, whole = true, float = false, planes = [], collider = null, sampleEmbed = null }) {
    const texture = createLatticeTexture(body.count)
    writeLatticeTexture(texture, body.x, body.count)
    const uniform = { value: texture }
    const material = createFruitMaterial(type, uniform)
    const depth = createFruitDepthMaterial(uniform)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.customDepthMaterial = depth
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false // Lage kommt erst im Shader aus dem Gitter
    mesh.matrixAutoUpdate = false
    const p = {
      kind: 'fruit',
      type,
      object: mesh,
      body,
      texture,
      material,
      depth,
      info,
      mask,
      ownGeometry,
      gen,
      whole,
      float,
      radius: info.radius,
      center: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      cooldown: 0,
      pending: false,
      drip: null,
      planes,
      // Eintrag für die Kollisionen (collisions.js)
      col: {
        body,
        collider: collider ?? fruitKit[type].collider,
        emb: sampleEmbed ?? fruitKit[type].sampleEmbed,
        mass: info.volume,
        restCenter: info.center,
        radius: info.radius,
        center: [0, 0, 0],
        moving: 0,
      },
      age: 0,
    }
    syncFruit(p, 0)
    return p
  }

  const centerTmp = [0, 0, 0]
  // Mittelpunkt (Welt) und Geschwindigkeit eines Fruchtstücks aus dem Softbody
  function syncFruit(p, dt) {
    const before = p.center.clone()
    p.body.toWorld(p.info.center, centerTmp)
    p.center.set(centerTmp[0], centerTmp[1], centerTmp[2])
    if (dt > 0) p.vel.subVectors(p.center, before).multiplyScalar(1 / dt)
    writeLatticeTexture(p.texture, p.body.x, p.body.count)
  }

  const eulerTmp = new THREE.Euler()
  const quatTmp = new THREE.Quaternion()
  function spawnFruit(type, x, y, vx, vy, spin, { float = false } = {}) {
    const kit = fruitKit[type]
    const body = new Softbody(kit.lattice, WHOLE_FIRMNESS[type])
    quatTmp.setFromEuler(eulerTmp.set(rng() * 6.28, rng() * 6.28, rng() * 6.28))
    // Nie in einem anderen Stück starten: notfalls seitlich ausweichen (unterhalb des Bildes, unsichtbar)
    const r = kit.info.radius
    const z = (rng() - 0.5) * 0.8
    for (let tries = 0; tries < 8; tries++) {
      const hit = pieces.find((o) => {
        const c = o.kind === 'fruit' ? o.center : o.object.position
        return Math.hypot(c.x - x, c.y - y, c.z - z) < r + o.radius + 0.05
      })
      if (!hit) break
      const c = hit.kind === 'fruit' ? hit.center : hit.object.position
      x = c.x + Math.sign(x - c.x || 1) * (r + hit.radius + 0.1)
    }
    body.place([x, y, z], [quatTmp.x, quatTmp.y, quatTmp.z, quatTmp.w], [vx, vy, 0], spin)
    // Wurf von unten: die untere Hälfte bekommt etwas mehr Schwung als die obere → die Frucht staucht sich
    // leicht und federt kurz nach (ganze Früchte sind fest, damit man sie gut treffen kann)
    const squash = 0.45 + rng() * 0.25
    for (let k = 0; k < body.count; k++) {
      const ry = (body.x[k * 3 + 1] - body.center[1]) / body.restRadius
      body.v[k * 3 + 1] -= ry * squash
      body.v[k * 3] += ry * squash * 0.25 * (rng() - 0.5)
    }
    const p = makeFruitPiece({ type, body, geometry: kit.geometry, info: kit.info, mask: kit.mask, ownGeometry: false, float })
    p.vel.set(vx, vy, 0)
    return addPiece(p)
  }

  function spawnBomb(x, y, vx, vy, spin) {
    const group = buildBomb()
    group.position.set(x, y, (rng() - 0.5) * 0.5)
    const light = bombLights.find((l) => !pieces.some((p) => p.light === l)) ?? null
    return addPiece({
      kind: 'bomb',
      type: 'bomb',
      object: group,
      ownGeometry: false,
      gen: 0,
      whole: true,
      float: false,
      vel: new THREE.Vector3(vx, vy, 0),
      ang: new THREE.Vector3(spin[0] * 0.5, spin[1] * 0.5, spin[2] * 0.5),
      radius: 0.5,
      cooldown: 0,
      light,
      col: { bomb: true, center: [x, y, 0], radius: 0.46, moving: 0 },
      age: 0,
    })
  }

  // ---------- Schneiden ----------
  // Schnitt anfragen: Ebene in die Ruhelage der Frucht bringen, Softbody-Gitter sofort teilen (Würfel auf
  // der Ebene in beide Hälften), Netzschnitt an den Worker. Bis die Antwort da ist (meist im nächsten Frame),
  // fliegt das ganze Stück weiter; danach übernehmen die Hälften den dann aktuellen Zustand.
  let cutSeq = 0
  const pendingCuts = new Map()

  function requestCut(p, plane, dir) {
    if (p.pending || p.gen >= MAX_GEN || p.radius < MIN_PIECE_RADIUS || pieces.length > MAX_PIECES) return false
    const b = p.body
    const nR = b.dirToRest([plane.normal.x, plane.normal.y, plane.normal.z])
    // Die Ebene geht durch die Kamera
    const pR = b.pointToRest([camera.position.x, camera.position.y, camera.position.z])
    let dR = -(nR[0] * pR[0] + nR[1] * pR[1] + nR[2] * pR[2])
    // Die Trefferprüfung nutzt die Hüllkugel. Bei länglichen Früchten (Zitrone, Kiwi) oder knapp am Rand
    // könnte die Ebene am Fruchtfleisch vorbeigehen – dann gäbe es keinen Schnitt. Deshalb die Ebene parallel
    // so weit zur Mitte schieben, dass sie sicher durch die Frucht geht.
    const c = p.info.center
    const off = nR[0] * c[0] + nR[1] * c[1] + nR[2] * c[2] + dR
    const limit = p.whole ? Math.min(...FRUITS[p.type].radii) * 0.6 : p.radius * 0.3
    if (Math.abs(off) > limit) dR -= off - Math.sign(off) * limit
    const split = b.splitCells(nR, dR, fruitKit[p.type].model.size * 0.9)
    if (!split.front.length || !split.back.length) return false
    const front = b.extract(split.front)
    const back = b.extract(split.back)
    const reqId = ++cutSeq
    cutClient.post({
      type: 'cut',
      reqId,
      fruit: p.type,
      mask: p.mask,
      n: nR,
      d: dR,
      front: { lattice: front.body.latticeInfo() },
      back: { lattice: back.body.latticeInfo() },
    })
    pendingCuts.set(reqId, {
      parent: p,
      front,
      back,
      normal: plane.normal.clone(),
      nR,
      dR,
      bladeDir: dir.clone(),
      at: clock,
    })
    p.pending = true
    return true
  }

  const worldN = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const jetDir = new THREE.Vector3()
  const jetUnit = new THREE.Vector3()
  const jetSide = new THREE.Vector3()
  const loopPoint = new THREE.Vector3()
  const pointTmp = [0, 0, 0]

  function restToWorld(body, q, out) {
    body.toWorld(q, pointTmp)
    return out.set(pointTmp[0], pointTmp[1], pointTmp[2])
  }

  // Saft aus der Schnittfläche: Voxel an der Schnittebene (Ruhelage) → Welt über die Lage des Elternkörpers
  function spawnCutJuice(p, points, bladeDirW) {
    const fruit = FRUITS[p.type]
    const kit = fruitKit[p.type]
    if (!points.length) return null
    const centroid = new THREE.Vector3()
    for (const q of points) centroid.add(restToWorld(p.body, q, tmp))
    centroid.multiplyScalar(1 / points.length)
    const area = Math.PI * p.radius * p.radius
    const scale = fruit.mist * (p.whole ? 1 : 0.6)
    // Feiner Nebel: ballistisch (billig), wird entlang der Klinge mitgerissen
    const mist = Math.round((20 + 80 * area) * scale)
    for (let i = 0; i < mist; i++) {
      restToWorld(p.body, points[(rng() * points.length) | 0], loopPoint)
      loopPoint.lerp(centroid, rng() * rng())
      const along = (0.8 + rng() * 4.5) * 1.5
      const side = (0.6 + rng() * 3.2) * (rng() < 0.5 ? -1 : 1)
      juice.emit(
        loopPoint.x, loopPoint.y, loopPoint.z,
        p.vel.x * 0.45 + bladeDirW.x * along + worldN.x * side + (rng() - 0.5) * 2.2,
        p.vel.y * 0.45 + bladeDirW.y * along + worldN.y * side + (rng() - 0.35) * 2.4,
        (rng() - 0.75) * 7,
        0.004 + rng() * 0.006,
        kit.juice,
        2.5,
      )
    }
    // Spritzer: Strahlen aus der Schnittfläche als Flüssigkeit. Jeder Strahl ist ein Faden aus Partikeln,
    // vorne schneller als hinten – er dehnt sich, schnürt sich ein und zerfällt in Tropfen (fluid.js).
    // Die Strahlen quellen seitlich aus beiden Schnittflächen und werden von der Klinge mitgerissen.
    const jets = Math.max(2, Math.min(10, Math.round((2 + 4 * area) * scale)))
    const gap = fluid.spacing * 0.85
    const jc = kit.juice
    for (let j = 0; j < jets; j++) {
      restToWorld(p.body, points[(rng() * points.length) | 0], loopPoint)
      const along = 0.8 + rng() * 3.5
      const side = (1 + rng() * 2.4) * (rng() < 0.5 ? -1 : 1)
      // flach über den Bildschirm (wenig Tiefe), damit man die Spritzer fliegen sieht; ein Teil klatscht
      // nach hinten auf das Banner
      jetDir.set(
        p.vel.x * 0.4 + bladeDirW.x * along + worldN.x * side + (rng() - 0.5) * 1.5,
        p.vel.y * 0.4 + bladeDirW.y * along + worldN.y * side + 0.5 + rng() * 2.2,
        (rng() - 0.6) * 2.4,
      )
      jetUnit.copy(jetDir).normalize()
      // quer zum Strahl (für die Dicke des Fadens)
      jetSide.set(-jetUnit.y, jetUnit.x, 0).normalize()
      const n = 5 + ((rng() * (p.whole ? 9 : 5)) | 0)
      for (let k = 0; k < n; k++) {
        const t = k / n // 0 = Spitze des Strahls
        const back = k * gap
        // Spitze dick (wird zum Tropfen), hinten dünner Faden; die Spitze ist nur wenig schneller als das
        // Ende – der Faden dehnt sich langsam, schnürt sich ein und reißt zu Tropfen ab
        const thick = t < 0.3 ? 3 : 2
        const slow = 1 - 0.22 * t
        for (let m = 0; m < thick; m++) {
          const o = (m - (thick - 1) / 2) * gap
          const jz = (rng() - 0.5) * gap * 0.6
          if (!fluid.emit(
            loopPoint.x - jetUnit.x * back + jetSide.x * o, loopPoint.y - jetUnit.y * back + jetSide.y * o,
            loopPoint.z - jetUnit.z * back + jz,
            jetDir.x * slow, jetDir.y * slow, jetDir.z * slow,
            jc.r, jc.g, jc.b, 4,
          )) break
        }
      }
    }
    // Schnittblitz entlang der Klinge
    for (let i = 0; i < 14; i++) {
      const t = (rng() - 0.5) * 2 * p.radius
      sparks.emit(
        centroid.x + bladeDirW.x * t, centroid.y + bladeDirW.y * t, centroid.z + 0.3,
        bladeDirW.x * (2 + rng() * 4) + (rng() - 0.5), bladeDirW.y * (2 + rng() * 4) + (rng() - 0.5), 0.5,
        0.05 + rng() * 0.05, 3.5, 3.2, 2.8, 0.18 + rng() * 0.12,
      )
    }
    return points
  }

  // Impuls auf eine frische Hälfte. Alles pro Partikel, deshalb verformt sich die weiche Hälfte dabei und
  // wabbelt nach:
  //   - beide Hälften weichen quer zur Klinge auseinander
  //   - nahe der Schnittfläche zieht die Klinge das Fruchtfleisch mit (Scherung) und drückt es nach außen
  //   - Drehung um die Klingenachse: die Schnittebene enthält die Blickrichtung, ohne Drehung sähe man die
  //     Schnittfläche nur als Kante. (Kein sofortiges Kippen – die Hälften würden sich sonst ineinanderdrehen.)
  function cutImpulse(body, sign, nR, dR, bladeDirW) {
    const { x, v, count } = body
    const rest = body.lattice.rest
    const h = body.lattice.h
    body.updateFrame()
    const c = body.center
    const push = 1.0 + rng() * 0.6
    const drag = 3.5 + rng() * 1.5 // Klinge reißt das Fruchtfleisch an der Schnittfläche mit
    const bulge = 2.6 + rng() * 1.0 // Schnittfläche quillt nach außen
    const jitter = 0.7 // leichtes Zittern regt lokale Wellen an
    const flip = sign * (3.2 + rng() * 2)
    const vz = (rng() - 0.5) * 0.6
    const ax = bladeDirW.x
    const ay = bladeDirW.y
    const az = bladeDirW.z
    for (let i = 0; i < count; i++) {
      const o = i * 3
      const s = nR[0] * rest[o] + nR[1] * rest[o + 1] + nR[2] * rest[o + 2] + dR
      const near = Math.exp(-((s / h) ** 2) * 1.5)
      const rx = x[o] - c[0]
      const ry = x[o + 1] - c[1]
      const rz = x[o + 2] - c[2]
      const out = sign * (push + bulge * near)
      const along = 0.7 + drag * near
      const jx = (rng() - 0.5) * jitter, jy = (rng() - 0.5) * jitter, jz = (rng() - 0.5) * jitter
      // Drehung um die Klingenachse: flip * (a × r)
      v[o] += worldN.x * out + ax * along + flip * (ay * rz - az * ry) + jx
      v[o + 1] += worldN.y * out + ay * along + flip * (az * rx - ax * rz) + jy
      v[o + 2] += worldN.z * out + az * along + flip * (ax * ry - ay * rx) + vz + jz
    }
  }

  function applyCutResult(res) {
    const pc = pendingCuts.get(res.reqId)
    if (!pc) return
    pendingCuts.delete(res.reqId)
    const p = pc.parent
    const alive = pieces.includes(p)
    if (!res.ok || !alive) {
      p.pending = false
      return
    }
    worldN.copy(pc.normal)
    const points = spawnCutJuice(p, res.points, pc.bladeDir)
    const dripRest = points ? points.filter((_, i) => i % Math.max(1, Math.floor(points.length / 24)) === 0) : []
    for (const piece of res.pieces) {
      const sideInfo = piece.side === 'front' ? pc.front : pc.back
      const sign = piece.side === 'front' ? 1 : -1
      const body = sideInfo.body
      body.refreshFrom(p.body, sideInfo.map)
      // Ab dem Schnitt sind die Stücke weich und wabbeln kräftig nach
      Object.assign(body, FIRMNESS[p.type], { strainLimit: 0.32 })
      cutImpulse(body, sign, pc.nR, pc.dR, pc.bladeDir)
      // Kollisionsform: Frucht geschnitten mit allen Ebenen bis hierher (innen: sign·(n·p + d) ≥ 0)
      const planes = [...p.planes, { n: pc.nR, d: pc.dR, sign }]
      const collider = createCollider(p.type, planes, piece.mesh.position)
      const np = makeFruitPiece({
        type: p.type,
        body,
        geometry: buildPieceGeometry(piece),
        info: { center: piece.center, radius: piece.radius, volume: piece.volume },
        mask: piece.mask,
        ownGeometry: true,
        gen: p.gen + 1,
        whole: false,
        planes,
        collider,
        sampleEmbed: embed(collider.samples, body.lattice),
      })
      np.cooldown = 0.22
      np.vel.copy(p.vel)
      if (dripRest.length) np.drip = { points: dripRest, time: 0.9 }
      addPiece(np)
    }
    const wasWhole = p.whole
    const startFruit = p.float
    const at = p.center.clone()
    removePiece(pieces.indexOf(p))
    if (startFruit) {
      startCall?.kill()
      startCall = gsap.delayedCall(0.7, startRun)
      return
    }
    if (phase !== 'play') return
    if (wasWhole) {
      sliced++
      addScore(SCORE.fruit)
      if (clock - stroke.last > COMBO_WINDOW) stroke.count = 0
      stroke.count++
      stroke.last = clock
      stroke.pos = at
    } else {
      addScore(SCORE.piece)
    }
    pushHud()
  }

  // Ein Schnitt, dessen Antwort ausbleibt (Worker ausgefallen), gibt das Stück nach kurzer Zeit wieder frei
  function expirePendingCuts() {
    for (const [reqId, pc] of pendingCuts) {
      if (clock - pc.at < 0.6) continue
      pendingCuts.delete(reqId)
      pc.parent.pending = false
    }
  }

  function explode(p) {
    const at = p.object.position.clone()
    shake = Math.max(shake, 0.6)
    gsap.killTweensOf(grade.uniforms.uFlash)
    grade.uniforms.uFlash.value = 0.9
    gsap.to(grade.uniforms.uFlash, { value: 0, duration: 0.9, ease: 'power2.out' })
    cloth.blast(at.x, at.y, at.z, 14, 4.5)
    blastLight.position.copy(at).setZ(at.z + 1)
    blastLight.intensity = 900
    gsap.to(blastLight, { intensity: 0, duration: 1.1, ease: 'power3.out' })
    for (let i = 0; i < 260; i++) {
      const dir = tmp.set(rng() - 0.5, rng() - 0.5, (rng() - 0.5) * 0.6).normalize()
      const sp = 3 + rng() * 11
      const hot = rng()
      sparks.emit(at.x, at.y, at.z, dir.x * sp, dir.y * sp, dir.z * sp,
        0.03 + rng() * 0.07, 6, 2.6 + hot * 2, 0.6 + hot, 0.5 + rng() * 0.9)
    }
    for (let i = 0; i < 60; i++) {
      const dir = tmp.set(rng() - 0.5, rng() - 0.5, (rng() - 0.5) * 0.4).normalize()
      const sp = 0.6 + rng() * 2.4
      const g = 0.04 + rng() * 0.05
      smoke.emit(at.x + dir.x * 0.3, at.y + dir.y * 0.3, at.z, dir.x * sp, dir.y * sp, dir.z * sp,
        0.6 + rng() * 0.6, g, g * 0.9, g * 0.85, 1.6 + rng() * 1.6, 2.5)
    }
    // Druckwelle: Impuls pro Partikel, nahe Seiten stärker → Früchte werden eingedellt und wackeln nach
    for (const q of pieces) {
      if (q.kind !== 'fruit') continue
      const { x, v, count } = q.body
      for (let k = 0; k < count; k++) {
        const dx = x[k * 3] - at.x
        const dy = x[k * 3 + 1] - at.y
        const dz = x[k * 3 + 2] - at.z
        const d = Math.hypot(dx, dy, dz) + 1e-4
        const f = 14 / (1 + d * d * 1.5) / d
        v[k * 3] += dx * f
        v[k * 3 + 1] += dy * f
        v[k * 3 + 2] += dz * f * 0.4
      }
    }
    const i = pieces.indexOf(p)
    if (i >= 0) removePiece(i)
  }

  // ---------- Klinge ----------
  const trail = [] // { x, y (NDC), t, down }
  let pointerDown = false
  let lastPointer = null
  let pendingSegments = [] // Segmente seit dem letzten Frame [{ ax, ay, bx, by }]

  function pointer(x, y, down) {
    const now = performance.now() / 1000
    if (down && pointerDown && lastPointer) pendingSegments.push({ ax: lastPointer.x, ay: lastPointer.y, bx: x, by: y })
    if (down) trail.push({ x, y, t: now })
    pointerDown = down
    lastPointer = down ? { x, y } : null
    hover.x = x
    hover.y = y
  }
  const hover = { x: 0, y: 0 }

  const rayA = new THREE.Vector3()
  const rayB = new THREE.Vector3()
  const cutPlane = new THREE.Plane()
  const bladeDir = new THREE.Vector3()
  const centerNdc = new THREE.Vector3()

  function rayDir(out, x, y) {
    return out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize()
  }

  // Abstand Punkt–Strecke im seitenrichtigen NDC-Raum
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
  }

  // Klinge schubst das Fruchtfleisch entlang ihrer Spur an – nahe Partikel stark, ferne kaum (lokale Delle,
  // danach Wabbeln). Die Spur wird auf die Tiefe der Frucht projiziert.
  const smackA = new THREE.Vector3()
  const smackB = new THREE.Vector3()
  // Pro Frame kommen oft viele Mausereignisse (Segmente) – ohne Budget würden sich die Schubse aufsummieren
  // und die Frucht der Klinge davonschieben
  let smackTick = 0
  function bladeSmack(p, seg, strength) {
    if (p.smackTick !== smackTick) {
      p.smackTick = smackTick
      p.smackUsed = 0
    }
    strength = Math.min(strength, (p.whole ? 0.6 : 2.5) - p.smackUsed)
    if (strength <= 0) return
    p.smackUsed += strength
    const z = p.center.z
    rayDir(rayA, seg.ax, seg.ay)
    rayDir(rayB, seg.bx, seg.by)
    smackA.copy(camera.position).addScaledVector(rayA, (z - camera.position.z) / rayA.z)
    smackB.copy(camera.position).addScaledVector(rayB, (z - camera.position.z) / rayB.z)
    const dx = smackB.x - smackA.x
    const dy = smackB.y - smackA.y
    const l2 = dx * dx + dy * dy
    if (l2 < 1e-8) return
    const l = Math.sqrt(l2)
    const ux = dx / l, uy = dy / l
    const sigma = p.radius * 0.45
    const b = p.body
    for (let k = 0; k < b.count; k++) {
      const px = b.x[k * 3] - smackA.x, py = b.x[k * 3 + 1] - smackA.y
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / l2))
      const ex = px - dx * t, ey = py - dy * t
      const w = Math.exp(-(ex * ex + ey * ey) / (sigma * sigma))
      if (w < 0.02) continue
      // in Klingenrichtung mitreißen und von der Spur wegdrücken
      const el = Math.hypot(ex, ey) || 1
      b.v[k * 3] += (ux * 0.8 + (ex / el) * 0.6) * strength * w
      b.v[k * 3 + 1] += (uy * 0.8 + (ey / el) * 0.6) * strength * w
    }
  }

  function processBlade() {
    const segs = pendingSegments
    pendingSegments = []
    smackTick++
    if (phase === 'loading') return
    const aspect = camera.aspect
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    for (const s of segs) {
      const len = Math.hypot((s.bx - s.ax) * aspect, s.by - s.ay)
      if (len < 0.004) continue
      rayDir(rayA, s.ax, s.ay)
      rayDir(rayB, s.bx, s.by)
      const n = tmp.crossVectors(rayA, rayB)
      if (n.lengthSq() < 1e-14) continue
      n.normalize()
      cutPlane.setFromNormalAndCoplanarPoint(n, camera.position)
      bladeDir.subVectors(rayB, rayA).setZ(0).normalize()
      // Luftzug der Klinge: der Stoff dahinter weicht kurz zurück
      if (len > 0.01) {
        const k = (BANNER_Z - camera.position.z) / rayB.z
        cloth.poke(camera.position.x + rayB.x * k, camera.position.y + rayB.y * k, -Math.min(4, len * 60), 0.7)
      }
      const hits = []
      for (const p of pieces) {
        if (p.cooldown > 0 || p.pending) continue
        const center = p.kind === 'fruit' ? p.center : p.object.position
        centerNdc.copy(center).project(camera)
        const depth = camera.position.z - center.z
        // ganze Früchte großzügig treffen, kleine Stücke etwas genauer
        const r = (p.radius * (p.whole ? 1.0 : 0.92)) / (depth * tanHalf)
        const d = segDist(centerNdc.x * aspect, centerNdc.y, s.ax * aspect, s.ay, s.bx * aspect, s.by)
        if (d < r) hits.push(p)
        // knapp vorbei: der Luftzug der Klinge schubst die Frucht an (sie wabbelt)
        // ganze Früchte nur leicht, sonst weichen sie der Klinge aus
        else if (p.kind === 'fruit' && d < r * 1.6) bladeSmack(p, s, (p.whole ? 0.3 : 1.2) * (1 - (d - r) / (r * 0.6)))
      }
      for (const p of hits) {
        if (!pieces.includes(p)) continue
        if (p.kind === 'bomb') {
          if (phase === 'play') {
            explode(p)
            gameOver(true)
          }
          continue
        }
        // Punkte und Kombo zählen, sobald der Worker die Hälften liefert (applyCutResult)
        // nicht mehr teilbar (zu klein, schon in Arbeit): stattdessen kräftig anschubsen
        if (!requestCut(p, cutPlane, bladeDir)) bladeSmack(p, s, p.whole ? 0.5 : 2)
      }
    }
  }

  function finishStroke() {
    if (stroke.count && clock - stroke.last > COMBO_WINDOW) {
      const bonus = comboBonus(stroke.count)
      if (bonus && phase === 'play') {
        addScore(bonus)
        popupAt(stroke.pos, `${stroke.count} KOMBO +${bonus}`, 'combo')
        if (stroke.count > bestCombo) {
          bestCombo = stroke.count
          save(BEST_COMBO_KEY, bestCombo)
        }
        hitStop = 0.14
        shake = Math.max(shake, 0.12 + stroke.count * 0.03)
        pushHud()
      }
      stroke.count = 0
    }
  }

  // ---------- Ablauf ----------
  function spawnStartFruit() {
    const kit = fruitKit.melon
    const body = new Softbody(kit.lattice, WHOLE_FIRMNESS.melon)
    quatTmp.setFromEuler(eulerTmp.set(0.3, 0.5, 0.15))
    body.place([0, -0.4, 0], [quatTmp.x, quatTmp.y, quatTmp.z, quatTmp.w], [0, 0, 0], [0.1, 0.35, 0.05])
    return addPiece(makeFruitPiece({ type: 'melon', body, geometry: kit.geometry, info: kit.info, mask: kit.mask, ownGeometry: false, float: true }))
  }

  function toTitle() {
    phase = 'title'
    clearPieces()
    spawnStartFruit()
    pushHud()
  }

  function startRun() {
    overCall?.kill()
    startCall?.kill()
    for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].whole) removePiece(i)
    score = 0
    strikes = 0
    sliced = 0
    wave = 0
    queue = []
    waveWait = 0.6
    stroke.count = 0
    phase = 'play'
    showBanner('LOS!', 'Maustaste halten und durch die Früchte ziehen', 1.6)
    pushHud()
  }

  function gameOver(byBomb) {
    if (phase !== 'play') return
    phase = 'over-pending'
    queue = []
    showBanner(byBomb ? 'BOMBE!' : 'DREI DANEBEN', '', 1.4, 'bad')
    overCall = gsap.delayedCall(byBomb ? 1.5 : 1.1, () => {
      phase = 'over'
      pushHud()
    })
    pushHud()
  }

  function strike(at) {
    if (phase !== 'play') return
    strikes++
    popupAt(tmp.set(THREE.MathUtils.clamp(at.x, -bounds.halfW + 0.6, bounds.halfW - 0.6), -bounds.halfH + 0.5, 0), '✕', 'miss')
    gsap.killTweensOf(grade.uniforms.uHurt)
    grade.uniforms.uHurt.value = 0.55
    gsap.to(grade.uniforms.uHurt, { value: 0, duration: 0.7 })
    pushHud()
    if (strikes >= STRIKES.max) gameOver(false)
  }

  function updateWaves(dt) {
    if (phase !== 'play') return
    for (let i = queue.length - 1; i >= 0; i--) {
      queue[i].at -= dt
      if (queue[i].at > 0) continue
      const l = queue[i].launch
      queue.splice(i, 1)
      if (l.kind === 'bomb') spawnBomb(l.x, l.y, l.vx, l.vy, l.spin)
      else spawnFruit(l.type, l.x, l.y, l.vx, l.vy, l.spin)
    }
    if (queue.length) return
    const airborne = pieces.some((p) => p.whole && !p.float)
    if (airborne && waveWait <= 0) return
    waveWait -= dt
    if (waveWait > 0) return
    const plan = planWave(wave++, bounds, rng)
    queue = plan.launches.map((launch) => ({ at: launch.delay, launch }))
    waveWait = plan.pause
  }

  // ---------- Physik ----------
  const dq = new THREE.Quaternion()
  const axis = new THREE.Vector3()
  const dripWorld = new THREE.Vector3()
  const fuseWorld = new THREE.Vector3()
  const floatGoal = [0, 0, 0]
  let lastContacts = 0

  // Alle Softbodies gemeinsam: pro Teilschritt Flug → Formerhaltung → Kollisionen → Geschwindigkeit.
  // So schieben sich Stücke gegenseitig weg und dellen sich dabei ein, statt ineinanderzurutschen.
  function stepPhysics(dt) {
    const fruits = []
    const entries = []
    for (const p of pieces) {
      if (p.kind === 'fruit') {
        fruits.push(p)
        p.body.toWorld(p.info.center, p.col.center)
        p.col.moving = p.vel.length() * dt + 0.05
        // Hochfliegende ganze Früchte setzen sich durch, Fallendes und Stücke sind leicht (collisions.js)
        // „steigt“ nur bis zum Scheitelpunkt; wer einmal gefallen ist, bleibt leicht
        if (p.vel.y < 0) p.fallen = true
        p.col.mass = collisionMass(p.info.volume, p.whole, !p.fallen)
      } else {
        const o = p.object.position
        p.col.center[0] = o.x
        p.col.center[1] = o.y
        p.col.center[2] = o.z
        p.col.moving = p.vel.length() * dt
        if (p.vel.y < 0) p.fallen = true
        p.col.mass = collisionMass(BOMB_VOLUME, true, !p.fallen)
        p.col.shift = [0, 0, 0]
      }
      entries.push(p.col)
    }
    const pairs = findPairs(entries)
    const h = dt / SUBSTEPS
    let contacts = 0
    for (const p of fruits) p.body.beginFrame()
    for (let s = 0; s < SUBSTEPS; s++) {
      for (const p of fruits) p.body.predict(h, p.float ? 0 : GRAVITY)
      for (const p of fruits) p.body.solveShape(h)
      if (pairs.length) contacts += solveContacts(pairs)
      for (const p of fruits) p.body.finish(h)
    }
    // Kontakte dürfen nichts wegschießen: Geschwindigkeitsgewinn begrenzen (schwebende Startfrucht ohne Schwerkraft)
    for (const p of fruits) p.body.limitImpulse(dt, p.float ? 0 : GRAVITY, MAX_CONTACT_DV)
    for (const p of fruits) p.body.endFrame(dt)
    // Bomben, die von schwereren (hochfliegenden) Früchten weggeschoben wurden
    for (const p of pieces) {
      if (p.kind !== 'bomb' || !p.col.shift) continue
      const [sx, sy, sz] = p.col.shift
      if (sx === 0 && sy === 0 && sz === 0) continue
      p.object.position.x += sx
      p.object.position.y += sy
      p.object.position.z += sz
      // wie bei den Früchten: Lage voll korrigieren, Schwung aus dem Kontakt begrenzen
      const sv = Math.hypot(sx, sy, sz) / dt
      const k = sv > 3.5 ? 3.5 / sv : 1
      p.vel.x += (sx / dt) * k
      p.vel.y += (sy / dt) * k
      p.vel.z += (sz / dt) * k
    }
    lastContacts = contacts
  }

  function updateFruit(p, dt, t) {
    const b = p.body
    if (p.float) {
      // Startfrucht schwebt: ohne Schwerkraft simuliert, als Ganzes zur Wippbewegung geschoben
      b.toWorld(p.info.center, floatGoal)
      const home = p.floatAt ?? [0, -0.4]
      const dy = home[1] + Math.sin(t * 1.6) * 0.12 - floatGoal[1]
      const dx = home[0] - floatGoal[0]
      const dz = -floatGoal[2]
      for (let k = 0; k < b.count; k++) {
        b.x[k * 3] += dx
        b.x[k * 3 + 1] += dy
        b.x[k * 3 + 2] += dz
      }
      b.updateFrame(2)
    }
    syncFruit(p, dt)
    if (p.drip && p.drip.time > 0) {
      p.drip.time -= dt
      const kit = fruitKit[p.type]
      // Nachtropfen als Flüssigkeit: aufeinanderfolgende Partikel sammeln sich zu Tropfen
      if (Math.random() < dt * 30) {
        restToWorld(b, p.drip.points[(rng() * p.drip.points.length) | 0], dripWorld)
        const c = kit.juice
        fluid.emit(dripWorld.x, dripWorld.y, dripWorld.z,
          p.vel.x * 0.8 + (rng() - 0.5) * 0.4, p.vel.y * 0.8 - rng() * 0.5, -(0.5 + rng() * 2),
          c.r, c.g, c.b, 2.5)
      }
    }
  }

  function updateBomb(p, dt, t) {
    const o = p.object
    p.vel.y -= GRAVITY * dt
    o.position.addScaledVector(p.vel, dt)
    const w = p.ang.length()
    if (w > 1e-5) {
      axis.copy(p.ang).multiplyScalar(1 / w)
      dq.setFromAxisAngle(axis, w * dt)
      o.quaternion.premultiply(dq)
    }
    bandMat.emissiveIntensity = 1.2 + Math.sin(t * 14) * 0.8
    fuseWorld.copy(FUSE_TIP).applyQuaternion(o.quaternion).add(o.position)
    for (let k = 0; k < 3; k++) {
      sparks.emit(fuseWorld.x, fuseWorld.y, fuseWorld.z,
        (rng() - 0.5) * 2.5, rng() * 2.5, (rng() - 0.5) * 2.5,
        0.025 + rng() * 0.03, 5, 2.6, 0.8, 0.15 + rng() * 0.2)
    }
    if (p.light) {
      p.light.position.copy(fuseWorld)
      p.light.intensity = 6 + rng() * 5
    }
  }

  function updatePieces(dt, t) {
    if (dt <= 0) return
    stepPhysics(dt)
    const floor = -bounds.halfH - 1.6
    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i]
      p.age += dt
      p.cooldown -= dt
      if (p.kind === 'fruit') updateFruit(p, dt, t)
      else updateBomb(p, dt, t)
      const y = p.kind === 'fruit' ? p.center.y : p.object.position.y
      // Stück unter der Unterkante: verschwindet (ganze Frucht = Fehler). Bei laufendem Schnitt warten.
      if (y < floor && p.vel.y < 0 && !p.pending) {
        if (p.whole && p.kind === 'fruit') strike(p.center)
        removePiece(i)
      }
    }
  }

  // ---------- Kamera ----------
  let pointerSmooth = { x: 0, y: 0 }
  function updateCamera(dt, t) {
    pointerSmooth.x += (hover.x - pointerSmooth.x) * Math.min(1, dt * 1.5)
    pointerSmooth.y += (hover.y - pointerSmooth.y) * Math.min(1, dt * 1.5)
    shake *= Math.exp(-dt * 6)
    const sx = (Math.sin(t * 61) + Math.sin(t * 37)) * 0.5 * shake * 0.25
    const sy = (Math.sin(t * 53) + Math.sin(t * 29)) * 0.5 * shake * 0.25
    camera.position.set(pointerSmooth.x * 0.25 + sx, pointerSmooth.y * 0.15 + sy, CAM_Z)
    camera.lookAt(sx * 0.3, sy * 0.3, 0)
  }

  // ---------- Schleife ----------
  let last = performance.now()
  const trailWorld = []
  function loop() {
    frame = requestAnimationFrame(loop)
    const now = performance.now()
    const realDt = Math.min(0.05, (now - last) / 1000)
    last = now
    hitStop = Math.max(0, hitStop - realDt)
    timeScale += ((hitStop > 0 ? 0.2 : 1) - timeScale) * Math.min(1, realDt * (hitStop > 0 ? 40 : 8))
    const dt = realDt * timeScale
    clock += dt

    updateCamera(realDt, now / 1000)
    camera.updateMatrixWorld()
    for (const res of cutClient.drain()) applyCutResult(res)
    expirePendingCuts()
    processBlade()
    finishStroke()
    updateWaves(dt)
    updatePieces(dt, clock)

    // Klingenspur (nur jüngste Punkte, auch nach dem Loslassen ausklingen lassen)
    const nowS = now / 1000
    while (trail.length && nowS - trail[0].t > BLADE_LIFE) trail.shift()
    trailWorld.length = 0
    for (const q of trail) {
      rayDir(rayA, q.x, q.y)
      const k = (BLADE_Z - camera.position.z) / rayA.z
      trailWorld.push(new THREE.Vector3().copy(camera.position).addScaledVector(rayA, k))
    }
    blade.update(trailWorld, 0.075)

    refreshSurfaces()
    juice.update(dt)
    fluid.update(dt, surfaceEnv)
    fluidView.update()
    stuck.update(dt, stuckCtx)
    sparks.update(dt)
    smoke.update(dt)
    stains.update(dt)
    floorStains.update(dt)
    cloth.update(dt)
    scenery.update(dt, clock)
    grade.uniforms.uTime.value = nowS
    composer.render()
  }

  // ---------- Start ----------
  const loadTimes = { setup: Math.round(performance.now() - loadStart) }
  ;(async () => {
    pushHud()
    await Promise.all([lib.ready, document.fonts?.load('20px "Press Start 2P"')])
    if (destroyed) return
    // Alle Shader vorab übersetzen, damit der erste Wurf nicht ruckelt
    const warm = new THREE.Group()
    const warmPieces = Object.values(fruitKit).map((kit) => {
      const body = new Softbody(kit.lattice, WHOLE_FIRMNESS[kit.id])
      body.place([0, 0, 0], [0, 0, 0, 1])
      const p = makeFruitPiece({ type: kit.id, body, geometry: kit.geometry, info: kit.info, mask: kit.mask, ownGeometry: false })
      warm.add(p.object)
      return p
    })
    warm.add(buildBomb())
    scene.add(warm)
    loadTimes.assets = Math.round(performance.now() - loadStart)
    // Vorab übersetzen beschleunigt den ersten Wurf – darf den Start aber nie blockieren
    await Promise.race([
      renderer.compileAsync(scene, camera).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ])
    loadTimes.compiled = Math.round(performance.now() - loadStart)
    scene.remove(warm)
    for (const p of warmPieces) {
      p.material.dispose()
      p.depth.dispose()
      p.texture.dispose()
    }
    if (destroyed) return
    toTitle()
  })()
  loop()

  // Nur im Dev-Modus: Zustand für automatische Tests im Browser (Fruchtpositionen in NDC, Zeitmessung)
  if (import.meta.env?.DEV) {
    window.__omgoSlice = {
      pieces: () => pieces.map((p) => {
        const v = (p.kind === 'fruit' ? p.center : p.object.position).clone().project(camera)
        return { kind: p.kind, type: p.type, gen: p.gen, whole: p.whole, pending: !!p.pending, x: v.x, y: v.y, r: p.radius }
      }),
      phase: () => phase,
      start: () => startRun(),
      // alle Fruchtsorten schwebend nebeneinander (zum Ansehen); cut = zusätzlich je eine Hälfte daneben
      showcase() {
        clearPieces()
        phase = 'title'
        Object.keys(FRUITS).forEach((type, i) => {
          const kit = fruitKit[type]
          const body = new Softbody(kit.lattice, WHOLE_FIRMNESS[type])
          quatTmp.setFromEuler(eulerTmp.set(0.35, 0.6 + i, 0.1))
          const x = (i - 2.5) * 2.1
          body.place([x, 0.2, 0], [quatTmp.x, quatTmp.y, quatTmp.z, quatTmp.w], [0, 0, 0], [0, 0.4, 0])
          const p = makeFruitPiece({ type, body, geometry: kit.geometry, info: kit.info, mask: kit.mask, ownGeometry: false, float: true })
          p.floatAt = [x, 0.2]
          addPiece(p)
        })
        composer.render()
      },
      loadTimes: () => loadTimes,
      // Saftstrahl von (x, y, z) mit Geschwindigkeit (vx, vy, vz) – zum Prüfen, wo Saft haften bleibt
      splash(x, y, z, vx, vy, vz, n = 40, hex = 0xff3040) {
        const c = new THREE.Color(hex)
        for (let k = 0; k < n; k++) {
          const o = (k % 3 - 1) * fluid.spacing
          fluid.emit(x - (vx * k * fluid.spacing) / 6 + o, y - (vy * k * fluid.spacing) / 6, z - (vz * k * fluid.spacing) / 6, vx, vy, vz, c.r, c.g, c.b, 4)
        }
      },
      // Flüssigkeit: Anzahl und Lage (Minimum/Maximum je Achse)
      fluidSample() {
        const n = fluid.count
        const x = fluid.x
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
        for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], x[i * 3 + a]); hi[a] = Math.max(hi[a], x[i * 3 + a]) }
        return { n, lo: lo.map((v) => +v.toFixed(2)), hi: hi.map((v) => +v.toFixed(2)) }
      },
      stats: () => ({ juice: juice.count, fluid: fluid.count, stuck: stuck.count, fluidWorker: !fluid.local, pieces: pieces.length, pendingCuts: pendingCuts.size, contacts: lastContacts }),
      // Verformung: größte Abweichung eines Partikels von der starr bewegten Ruheform (pro Stück)
      deformation: () => pieces.filter((p) => p.kind === 'fruit').map((p) => {
        const b = p.body
        const q = [0, 0, 0]
        let max = 0
        for (let k = 0; k < b.count; k++) {
          b.toWorld([b.lattice.rest[k * 3], b.lattice.rest[k * 3 + 1], b.lattice.rest[k * 3 + 2]], q)
          max = Math.max(max, Math.hypot(q[0] - b.x[k * 3], q[1] - b.x[k * 3 + 1], q[2] - b.x[k * 3 + 2]))
        }
        return +max.toFixed(4)
      }),
      // Allen Früchten einen ungleichmäßigen Stoß geben (oben nach links, unten nach rechts) – zum Prüfen,
      // ob die Verformung sichtbar ankommt
      poke(strength = 3) {
        for (const p of pieces) {
          if (p.kind !== 'fruit') continue
          const b = p.body
          for (let k = 0; k < b.count; k++) {
            const ry = b.x[k * 3 + 1] - b.center[1]
            b.v[k * 3] += -ry * strength * 4
            b.v[k * 3 + 1] += (b.x[k * 3] - b.center[0]) * strength
          }
        }
      },
      // Simulation von Hand vorspulen und sofort rendern (unabhängig davon, ob der Browser die Seite drosselt)
      advance(frames = 1, dt = 1 / 60) {
        for (let f = 0; f < frames; f++) {
          clock += dt
          for (const res of cutClient.drain()) applyCutResult(res)
          processBlade()
          updateWaves(dt)
          updatePieces(dt, clock)
          refreshSurfaces()
          juice.update(dt)
          fluid.update(dt, surfaceEnv)
          fluidView.update()
          stuck.update(dt, stuckCtx)
          floorStains.update(dt)
          sparks.update(dt)
          smoke.update(dt)
          stains.update(dt)
          cloth.update(dt)
          scenery.update(dt, clock)
        }
        composer.render()
      },
      timeStep(type = 'melon', frames = 100) {
        const body = new Softbody(fruitKit[type].lattice, FIRMNESS[type])
        body.place([0, 0, 0], [0, 0, 0, 1], [0, 0, 0], [1, 2, 3])
        const t0 = performance.now()
        for (let f = 0; f < frames; f++) body.step(1 / 60, GRAVITY, SUBSTEPS)
        return { msPerFrame: (performance.now() - t0) / frames, particles: body.count }
      },
      timeCut(type = 'melon') {
        const t0 = performance.now()
        const kit = fruitKit[type]
        const res = splitMask(kit.model, kit.mask, [0.6, 0.8, 0], 0.01)
        const a = describeMask(kit.model, res.front, kit.lattice)
        return { ms: performance.now() - t0, points: res.points.length, faces: a.mesh.position.length / 18 }
      },
    }
  }

  return {
    pointer,
    restart() {
      if (phase === 'loading') return
      stains.clear()
      floorStains.clear()
      stuck.clear()
      cloth.clearStains()
      startRun()
    },
    destroy() {
      destroyed = true
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      overCall?.kill()
      startCall?.kill()
      bannerCall?.kill()
      gsap.killTweensOf(grade.uniforms.uFlash)
      gsap.killTweensOf(grade.uniforms.uHurt)
      gsap.killTweensOf(blastLight)
      clearPieces()
      cutClient.dispose()
      pendingCuts.clear()
      for (const kit of Object.values(fruitKit)) kit.geometry.dispose()
      for (const g of [bombGeo, bandGeo, capGeo, fuseGeo]) g.dispose()
      bandMat.dispose()
      fuseMat.dispose()
      juice.dispose()
      fluidView.dispose()
      stuck.dispose()
      floorStains.dispose()
      fluid.dispose()
      sparks.dispose()
      smoke.dispose()
      stains.dispose()
      blade.dispose()
      cloth.dispose()
      scenery.dispose()
      bannerTexture.dispose()
      if (window.__omgoSlice) delete window.__omgoSlice
      lib.dispose()
      envTarget.dispose()
      target.dispose()
      composer.dispose()
      renderer.dispose()
    },
  }
}
