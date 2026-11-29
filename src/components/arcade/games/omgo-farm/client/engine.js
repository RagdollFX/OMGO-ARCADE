// Engine von OMGO FARM: verbindet Spielstand (Store), Darstellung (render/), Eingaben, Farmer und Tiere.
//
//   Laden      Modelle im Worker bauen → Icons rendern → Welt aufbauen
//   Schleife   Zeit/Wetter → Farmer/Tiere → Effekte → Licht/Himmel → Kamera → Zielauswahl → Rendern
//   Aktionen   Klick/E/Leertaste → shared/farm.js (Logik) → Events → Partikel, Laute, Modell-Updates
//   UI         meldet sich über onEvent (Toasts, Hinweise, Menüs, Schlafen) – siehe OmgoFarm.vue
import * as THREE from 'three'
import { createPost } from '../render/post.js'
import { createEnvironment } from '../render/environment.js'
import { createLibrary } from '../render/library.js'
import { createMaterials, assetGroup } from '../render/materials.js'
import { createGround, createWater } from '../render/terrain.js'
import { createSky } from '../render/sky.js'
import { createParticles } from '../render/particles.js'
import { createWeather } from '../render/weather.js'
import { createAmbient } from '../render/ambient.js'
import { createWorldView } from '../render/worldView.js'
import { renderIcons } from '../render/icons.js'
import { startupKeys, objectModelKey } from '../assets/index.js'
import { createInput } from './input.js'
import { createCollision } from './collision.js'
import { createPlayer } from './player.js'
import { createAnimals } from './animals.js'
import { createAudio } from './audio.js'
import {
  PLAYER,
  VOXEL,
  WORLD,
  TIME,
  gameMinutesPerSecond,
  AUTOSAVE_SECONDS,
} from '../shared/config.js'
import { ITEMS, isFeed } from '../shared/items.js'
import { OBJECTS } from '../shared/objects.js'
import { CROPS, isRipe } from '../shared/crops.js'
import {
  createRuntime,
  resolveAction,
  resolveInteract,
  performAction,
  tickTime,
  weatherAt,
  advanceDay,
  objectAt,
  soilAt,
  canPlace,
  placeBuilding,
  syncInventorySize,
  greenhouseCovers,
} from '../shared/farm.js'
import { feedAnimal, petAnimal, collectProduct, ANIMALS } from '../shared/animals.js'
import { gainXp } from '../shared/levels.js'
import { trackProgress } from '../shared/goals.js'
import { tileIndex, isWaterAt, HOUSE_DOOR, pondDist, regionAt } from '../shared/world.js'

const CAM_DIR = new THREE.Vector3(
  Math.SQRT1_2 * Math.cos(0.58),
  Math.sin(0.58),
  Math.SQRT1_2 * Math.cos(0.58),
).normalize()
const ZOOM = { min: 6.5, max: 21, start: 11.5 }
const QUALITY = {
  // post: Nachbearbeitung (Nebel, Lichtstrahlen, Tilt-Shift, Farbe) · steps: Nebel-Raymarching-Schritte
  // reflections: echte Spiegelung im Teich · detail: Voxel-Detail-Normalen
  low: { ratio: 1, shadows: false, post: false, bloom: false, shadowSize: 1024, detail: 0 },
  medium: {
    ratio: 1.25,
    shadows: true,
    post: true,
    bloom: false,
    steps: 10,
    reflections: false,
    shadowSize: 1536,
    detail: 1,
  },
  high: {
    ratio: 1.75,
    shadows: true,
    post: true,
    bloom: true,
    steps: 18,
    reflections: true,
    shadowSize: 2048,
    detail: 1,
  },
}

export function createEngine({ canvas, store, onEvent = () => {} }) {
  const getState = () => store.state
  let disposed = false
  let ready = false
  let raf = 0

  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.info.autoReset = false
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  let post = null
  let env = null
  const wetness = { wet: 0, puddle: 0 }
  let quality = QUALITY[store.settings.quality] ?? QUALITY.high

  const library = createLibrary()
  const materials = createMaterials()
  const audio = createAudio()
  const rt = createRuntime(getState())
  let ground, water, sky, particles, weather, ambient, world, collision, player, animals, input
  let icons = {}
  const lightPool = []

  const cam = {
    target: new THREE.Vector3(getState().player.x, 0.4, getState().player.z),
    zoom: ZOOM.start,
    zoomGoal: ZOOM.start,
  }
  const weatherBlend = { cloud: 0, rain: 0 }
  const raycaster = new THREE.Raycaster()
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const hover = { target: null, action: null, reach: false, key: '' }
  let placing = null // { type, building: bool, ghost, rot }
  let placeRot = 0
  let sleeping = false
  let clockT = 0
  let saveT = 0
  let sparkleT = 0
  let lightT = 0
  let time = 0
  let last = performance.now()
  const floaters = []
  const perf = { fps: 0, frames: 0, acc: 0 }

  // ---------- Laden ----------
  async function init() {
    applyQuality()
    resize()
    const keys = startupKeys()
    await library.load(keys, (done, total) =>
      onEvent('progress', { phase: 'Voxel werden geschnitzt', done, total }),
    )
    if (disposed) return
    const iconKeys = [...new Set(Object.values(ITEMS).map((it) => it.icon))]
    const buildingIcons = [
      'building:coop',
      'building:barn',
      'building:well',
      'building:shed',
      'building:greenhouse',
      'animal:chicken:0',
      'animal:cow',
      'animal:sheep',
    ]
    icons = await renderIcons(library, materials, [...iconKeys, ...buildingIcons], (d, t) =>
      onEvent('progress', { phase: 'Icons werden gemalt', done: d, total: t }),
    )
    if (disposed) return
    store.setIcons(icons)
    buildWorld()
    // Shader vorab kompilieren (sonst ruckeln die ersten Sekunden)
    onEvent('progress', { phase: 'Licht wird angeknipst', done: 1, total: 1 })
    updateCamera(0)
    sky.update(getState().time / 60, weatherBlend, cam.target, cam.zoom, 0)
    env.update(0, sky, true)
    try {
      await Promise.race([
        renderer.compileAsync(scene, camera),
        new Promise((res) => setTimeout(res, 5000)),
      ])
    } catch {
      // ältere Browser: dann eben beim ersten Bild
    }
    if (disposed) return
    ready = true
    onEvent('ready')
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  function buildWorld() {
    syncInventorySize(getState())
    ground = createGround(materials)
    scene.add(ground.mesh)
    water = createWater()
    scene.add(water.mesh)
    sky = createSky(scene, { shadows: quality.shadows, shadowSize: quality.shadowSize })
    env = createEnvironment(renderer, scene)
    particles = createParticles(scene)
    world = createWorldView({ scene, library, materials, ground, getState, rt, particles })
    world.rebuild()
    collision = createCollision(getState)
    weather = createWeather(scene, library, materials, particles)
    ambient = createAmbient(scene, library, materials, particles, world)
    player = createPlayer({
      scene,
      library,
      materials,
      collision,
      particles,
      audio,
      getState,
      surfaceAt,
    })
    animals = createAnimals({ scene, library, materials, collision, particles, audio, getState })
    animals.sync()
    for (let k = 0; k < 4; k++) {
      const l = new THREE.PointLight('#ffc477', 0, 3.6, 1.6)
      scene.add(l)
      lightPool.push(l)
    }
    input = createInput(canvas, {
      escape: () => onEvent('escape'),
      slot: (i) => selectSlot(i),
      cycle: (d) => selectSlot((getState().selected + d + 9) % 9),
      interact: () => !locked() && interact(),
      use: () => !locked() && useFront(),
      rotate: () => {
        placeRot = (placeRot + 1) % 4
        audio.play('ui')
      },
      panel: (p) => onEvent('togglePanel', p),
      click: () => !locked() && click(),
      secondary: () => cancelPlacement(),
      zoom: (d) =>
        (cam.zoomGoal = THREE.MathUtils.clamp(
          cam.zoomGoal * (d > 0 ? 1.12 : 1 / 1.12),
          ZOOM.min,
          ZOOM.max,
        )),
      anyKey: () => audio.resume(),
    })
    const w = weatherAt(getState())
    weatherBlend.cloud = w === 'sunny' ? 0 : 1
    weatherBlend.rain = w === 'rain' ? 1 : 0
    // Highlight-Rahmen
    scene.add(cursor.group)
  }

  // ---------- Qualität / Größe ----------
  function applyQuality() {
    quality = QUALITY[store.settings.quality] ?? QUALITY.high
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, quality.ratio))
    renderer.shadowMap.enabled = quality.shadows
    sky?.setShadows(quality.shadows, quality.shadowSize)
    world?.setShadows(quality.shadows)
    post?.dispose()
    post = quality.post
      ? createPost(renderer, scene, camera, { bloom: quality.bloom, steps: quality.steps })
      : null
    materials.uniforms.uDetail.value = quality.detail
    resize()
  }

  function resize() {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 800
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || 600
    renderer.setSize(w, h, false)
    post?.setSize(w, h)
    camera.userData.aspect = w / h
    sky?.setResolution(w, h)
  }
  const ro = new ResizeObserver(() => resize())
  ro.observe(canvas)

  function updateCamera(dt) {
    const p = player.me
    const goal = new THREE.Vector3(
      THREE.MathUtils.clamp(p.x, 4, WORLD.w - 4),
      0.4,
      THREE.MathUtils.clamp(p.z, 4, WORLD.h - 3),
    )
    cam.target.lerp(goal, Math.min(1, dt * 4.5))
    cam.zoom += (cam.zoomGoal - cam.zoom) * Math.min(1, dt * 8)
    const aspect = camera.userData.aspect || 1.6
    const hh = cam.zoom / 2
    camera.left = -hh * aspect
    camera.right = hh * aspect
    camera.top = hh
    camera.bottom = -hh
    camera.position.copy(cam.target).addScaledVector(CAM_DIR, 60)
    camera.lookAt(cam.target)
    camera.updateProjectionMatrix()
  }

  // ---------- Zielauswahl ----------
  const cursor = (() => {
    const group = new THREE.Group()
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
    const bars = []
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, VOXEL, VOXEL * 1.6), mat)
      m.renderOrder = 5
      bars.push(m)
      group.add(m)
    }
    group.visible = false
    function set(i, j, w, d, y, color) {
      group.visible = true
      group.position.set(i, y, j)
      const t = VOXEL * 0.8
      bars[0].scale.set(w, 1, 1)
      bars[0].position.set(w / 2, 0, t)
      bars[1].scale.set(w, 1, 1)
      bars[1].position.set(w / 2, 0, d - t)
      bars[2].scale.set(d, 1, 1)
      bars[2].rotation.y = Math.PI / 2
      bars[2].position.set(t, 0, d / 2)
      bars[3].scale.set(d, 1, 1)
      bars[3].rotation.y = Math.PI / 2
      bars[3].position.set(w - t, 0, d / 2)
      mat.color.set(color)
    }
    return {
      group,
      set,
      mat,
      hide: () => (group.visible = false),
      dispose: () => (bars.forEach((b) => b.geometry.dispose()), mat.dispose()),
    }
  })()

  const locked = () => !ready || sleeping || store.ui.panel !== null || store.ui.paused

  function selectedItem() {
    const s = getState().inventory.slots[getState().selected]
    return s ? s.id : null
  }

  function selectSlot(i) {
    if (i < 0 || i > 8) return
    getState().selected = i
    store.touch()
    audio.play('ui')
  }

  // Waldrand (außerhalb der Grundstücke) ist nicht begehbar – dort etwas weiter reichen
  const edgeBonus = (t) => (t.kind === 'tile' && !regionAt(t.i, t.j) ? 0.6 : 0)

  function distToTile(i, j, w = 1, d = 1) {
    const p = player.me
    const dx = Math.max(i - p.x, 0, p.x - (i + w))
    const dz = Math.max(j - p.z, 0, p.z - (j + d))
    // Mitte statt Rand für Einzelfelder (fühlt sich natürlicher an)
    if (w === 1 && d === 1) return Math.hypot(i + 0.5 - p.x, j + 0.5 - p.z)
    return Math.hypot(dx, dz) + 0.5
  }

  function animalAction(a, item) {
    if (a.product)
      return {
        kind: 'collect',
        label: `${ANIMALS[a.kind].name} ${a.name}: Produkt einsammeln`,
        anim: 'harvest',
      }
    if (!a.fed && (isFeed(item) || getState().inventory.slots.some((s) => s && isFeed(s.id))))
      return { kind: 'feed', label: `${a.name} füttern`, anim: 'pet' }
    return { kind: 'pet', label: `${a.name} streicheln`, anim: 'pet' }
  }

  function computeHover() {
    const st = getState()
    if (!input.mouse.inside || locked()) {
      hover.target = null
      hover.action = null
      return
    }
    raycaster.setFromCamera({ x: input.mouse.ndcX, y: input.mouse.ndcY }, camera)
    const ray = raycaster.ray
    const gp = ray.intersectPlane(groundPlane, new THREE.Vector3())
    const gDist = gp ? gp.distanceTo(ray.origin) : Infinity
    if (placing) {
      hover.target = gp
        ? { kind: 'tile', i: Math.floor(gp.x), j: Math.floor(gp.z), x: gp.x, z: gp.z }
        : null
      return
    }
    const an = animals.pick(ray)
    const obj = world.pick(ray)
    let target = null
    if (an && an.dist <= Math.min(gDist, obj?.dist ?? Infinity) + 0.2)
      target = { kind: 'animal', animal: an.animal, x: an.x, z: an.z }
    else if (obj && obj.dist < gDist) {
      const inside =
        gp && gp.x >= obj.i && gp.x < obj.i + obj.w && gp.z >= obj.j && gp.z < obj.j + obj.d
      const i = inside ? Math.floor(gp.x) : obj.i
      const j = inside ? Math.floor(gp.z) : obj.j
      target = {
        kind: 'tile',
        i,
        j,
        x: i + 0.5,
        z: j + 0.5,
        uid: obj.uid,
        foot: [obj.i, obj.j, obj.w, obj.d],
      }
    } else if (gp)
      target = { kind: 'tile', i: Math.floor(gp.x), j: Math.floor(gp.z), x: gp.x, z: gp.z }
    hover.target = target
    if (!target) {
      hover.action = null
      return
    }
    const item = selectedItem()
    if (target.kind === 'animal') {
      hover.action = animalAction(target.animal, item)
      hover.reach = Math.hypot(target.x - player.me.x, target.z - player.me.z) <= PLAYER.reach
      return
    }
    const facing = [target.i + 0.5 - player.me.x, target.j + 0.5 - player.me.z]
    let action = resolveAction(st, rt, { item, i: target.i, j: target.j, facing })
    if (action.kind === 'none') {
      const inter = resolveInteract(st, rt, target.i, target.j)
      if (inter) action = { ...inter, viaE: true }
    }
    hover.action = action
    const foot = target.foot ?? [target.i, target.j, 1, 1]
    hover.reach = distToTile(...foot) <= PLAYER.reach + (foot[2] > 1 ? 0.6 : 0) + edgeBonus(target)
  }

  function updateCursor(time) {
    const st = getState()
    if (placing) {
      setCropInfo(null)
      updatePlacementGhost()
      return
    }
    const t = hover.target
    const a = hover.action
    setCropInfo(t?.kind === 'tile' ? cropInfo(st, t.i, t.j) : null)
    if (!t || !a || t.kind === 'animal') {
      cursor.hide()
      setHint(
        t?.kind === 'animal' && a
          ? `${hover.reach ? '' : '(hinlaufen) '}Klick / E: ${a.label}`
          : decorHint(),
      )
      return
    }
    const [i, j, w, d] = t.foot ?? [t.i, t.j, 1, 1]
    const soil = soilAt(st, t.i, t.j)
    const y = soil && w === 1 ? 4 * VOXEL : 0.02
    const has = a.kind !== 'none'
    const color = !has ? '#d8d2c8' : hover.reach ? '#ffffff' : '#ffe39a'
    cursor.set(i, j, w, d, y, color)
    cursor.mat.opacity = (has ? 0.75 : 0.35) + Math.sin(time * 5) * 0.12
    if (a.kind === 'place') updateDecorGhost(t.i, t.j, true)
    else if (selectedDecor()) updateDecorGhost(t.i, t.j, false)
    else hideGhost()
    const verb = a.viaE ? 'E' : 'Klick'
    setHint(
      has
        ? `${hover.reach ? '' : '(hinlaufen) '}${verb}: ${a.label}${a.kind === 'place' ? ' · R: drehen' : ''}`
        : a.label || decorHint(),
    )
  }

  const decorHint = () => (selectedDecor() ? 'Freies Feld wählen zum Platzieren · R: drehen' : '')
  const selectedDecor = () => {
    const it = ITEMS[selectedItem()]
    return it?.object ? it : null
  }

  // Wachstumsanzeige der Pflanze unter der Maus
  function cropInfo(st, i, j) {
    const s = soilAt(st, i, j)
    if (!s?.crop) return null
    const c = CROPS[s.crop.id]
    return {
      id: c.id,
      name: c.name,
      g: Math.min(s.crop.g, c.days),
      days: c.days,
      ripe: isRipe(c.id, s.crop.g),
      watered: !!s.w,
      greenhouse: greenhouseCovers(st, i, j),
    }
  }
  let lastCrop = ''
  function setCropInfo(info) {
    const key = info ? JSON.stringify(info) : ''
    if (key === lastCrop) return
    lastCrop = key
    onEvent('crop', info)
  }

  let lastHint = ''
  function setHint(text) {
    if (text === lastHint) return
    lastHint = text
    onEvent('hint', text)
  }

  // ---------- Ausführen ----------
  // ---------- Gedrückt halten ----------
  // Maustaste bzw. Leertaste gedrückt halten wiederholt die Aktion (fällen, abbauen, hacken, gießen,
  // pflanzen, ernten …), sobald die vorige Animation fertig ist – auch über mehrere Felder hinweg.
  // Nur in Reichweite (kein Hinlaufen) und nie für Platzieren, Aufheben, Gebäude oder Tiere.
  const REPEATABLE = new Set([
    'chop',
    'mine',
    'till',
    'untill',
    'water',
    'plant',
    'plant-tree',
    'harvest',
    'clear',
    'forage',
  ])
  let holdStopped = false // nach einem Fehlschlag erst wieder nach dem Loslassen
  const repeatable = (t, a) =>
    !!t &&
    !!a &&
    t.kind === 'tile' &&
    !a.viaE &&
    REPEATABLE.has(a.kind) &&
    // schon nasse Felder nicht erneut gießen (kostet sonst Wasser)
    (a.kind !== 'water' || (a.tiles ?? []).some(([i, j]) => !soilAt(getState(), i, j)?.w))

  function holdRepeat() {
    const mouseHeld = input.mouse.down
    const spaceHeld = input.keys.has('Space')
    if (!mouseHeld && !spaceHeld) {
      holdStopped = false
      return
    }
    if (holdStopped || placing || locked() || player.busy || player.me.walk || sleeping) return
    if (mouseHeld) {
      computeHover()
      if (hover.reach && repeatable(hover.target, hover.action))
        return run(hover.target, hover.action, true)
    }
    if (spaceHeld) useFront(true)
  }

  function click() {
    holdStopped = false
    audio.resume()
    if (placing) return confirmPlacement()
    computeHover()
    const t = hover.target
    const a = hover.action
    if (!t || !a || a.kind === 'none') {
      if (a?.label) onEvent('toast', { text: a.label, kind: 'info' })
      return
    }
    run(t, a, hover.reach)
  }

  function run(t, a, inReach) {
    if (player.busy) return
    const go = () => {
      if (t.kind === 'animal') return doAnimal(a, t.animal)
      if (a.viaE) return doInteract(a, t)
      doTileAction(a, t)
    }
    if (inReach) go()
    else {
      const x = t.foot ? t.foot[0] + t.foot[2] / 2 : t.kind === 'animal' ? t.x : t.i + 0.5
      const z = t.foot ? t.foot[1] + t.foot[3] : t.kind === 'animal' ? t.z : t.j + 0.5
      player.walkTo(
        { x, z },
        t.kind === 'animal'
          ? 0.9
          : t.foot && t.foot[2] > 1
            ? 0.7
            : PLAYER.reach - 0.25 + edgeBonus(t),
        () => {
          // erneut prüfen – die Welt kann sich verändert haben
          if (t.kind === 'animal') return doAnimal(animalAction(t.animal, selectedItem()), t.animal)
          const facing = [t.i + 0.5 - player.me.x, t.j + 0.5 - player.me.z]
          const again = a.viaE
            ? resolveInteract(getState(), rt, t.i, t.j)
            : resolveAction(getState(), rt, { item: selectedItem(), i: t.i, j: t.j, facing })
          if (again && again.kind !== 'none')
            a.viaE ? doInteract({ ...again, viaE: true }, t) : doTileAction(again, t)
        },
      )
    }
  }

  function doTileAction(a, t) {
    const st = getState()
    if (a.kind === 'place') return placeDecor(t.i, t.j)
    const anim = a.anim ?? 'interact'
    player.startAction(
      anim,
      () => {
        const res = performAction(st, rt, a, { i: t.i, j: t.j, slot: st.selected, rot: placeRot })
        if (a.kind === 'water' && res.ok) emitWater(t)
        if (a.kind === 'refill') {
          particles.emit('water', { x: t.i + 0.5, y: 0.1, z: t.j + 0.5 }, { n: 12 })
          audio.play('refill')
          onEvent('toast', { text: 'Gießkanne aufgefüllt', kind: 'info' })
        }
        if ((a.kind === 'plant' || a.kind === 'plant-tree') && res.ok) {
          particles.emit(
            'dirt',
            { x: t.i + 0.5, y: 0.1, z: t.j + 0.5 },
            { n: 5, speed: [0.3, 0.6], up: [0.6, 1] },
          )
          audio.play('plant')
        }
        handleEvents(res.events)
        if (!res.ok) holdStopped = true
        if (!res.ok && res.message) {
          onEvent('toast', { text: res.message, kind: 'warn' })
          audio.play('denied')
        }
        store.touch()
      },
      { x: t.i + 0.5, z: t.j + 0.5 },
    )
  }

  function emitWater(t) {
    const p = player.me
    const dir = new THREE.Vector3(t.i + 0.5 - p.x, 0, t.j + 0.5 - p.z)
      .normalize()
      .multiplyScalar(0.6)
    particles.emit(
      'water',
      { x: p.x + dir.x * 0.6, y: 0.55, z: p.z + dir.z * 0.6 },
      { n: 14, dir, speed: [0.1, 0.4], up: [0.2, 0.8] },
    )
    audio.play('water')
  }

  function doAnimal(a, animal) {
    const st = getState()
    const pos = animals.position(animal.id)
    player.startAction(
      a.anim ?? 'pet',
      () => {
        const events = []
        if (a.kind === 'collect') {
          const res = collectProduct(st, animal)
          if (res.ok) {
            events.push({ type: 'gain', items: [[res.item, res.n]] })
            trackProgress(st, 'collect', res.n, events)
            gainXp(st, 3 * res.n, events)
            audio.play('pickup')
            if (pos) popItem(res.item, pos.x, pos.height + 0.2, pos.z)
          } else if (res.error) onEvent('toast', { text: res.error, kind: 'warn' })
        } else if (a.kind === 'feed') {
          const res = feedAnimal(st, animal, st.selected)
          if (res.ok) {
            onEvent('toast', {
              text: `${animal.name} frisst ${ITEMS[res.food].name} – morgen gibt es ${ITEMS[ANIMALS[animal.kind].product].name}!`,
              kind: 'info',
            })
            animals.cheer(animal.id)
            audio.play(ANIMALS[animal.kind].sound)
          } else onEvent('toast', { text: res.error, kind: 'warn' })
        } else {
          const res = petAnimal(st, animal)
          animals.cheer(animal.id)
          audio.play('pet')
          setTimeout(() => !disposed && audio.play(ANIMALS[animal.kind].sound), 250)
          if (!res.already) {
            trackProgress(st, 'pet', 1, events)
            onEvent('toast', { text: `${animal.name} freut sich! ♥ ${animal.love}`, kind: 'info' })
          }
        }
        handleEvents(events)
        store.touch()
      },
      pos ?? undefined,
    )
  }

  function doInteract(a, t) {
    const st = getState()
    switch (a.kind) {
      case 'harvest':
      case 'forage':
      case 'clear':
      case 'machine-collect':
      case 'trough-fill':
      case 'helper-empty':
        return doTileAction(a, t)
      case 'machine':
        return onEvent('openPanel', { panel: 'machine', uid: a.uid })
      case 'quarry':
        return onEvent('openPanel', { panel: 'quarry', uid: a.uid })
      case 'sleep':
        return onEvent('askSleep')
      case 'shop':
        return onEvent('openPanel', { panel: 'shop' })
      case 'storage':
        return onEvent('openPanel', { panel: 'inventory' })
      case 'animals':
        return onEvent('openPanel', { panel: 'animals', uid: a.uid })
      case 'expand':
        return onEvent('openPanel', { panel: 'build', tab: 'land', region: a.region })
      case 'refill':
        if (ITEMS[selectedItem()]?.tool !== 'can') {
          const k = st.inventory.slots.findIndex((s) => s?.id === 'can')
          if (k >= 0 && k < 9) st.selected = k
          else
            return onEvent('toast', {
              text: 'Nimm die Gießkanne in die Hand, um sie aufzufüllen.',
              kind: 'info',
            })
        }
        return doTileAction({ kind: 'refill', anim: 'water' }, t)
      case 'sit': {
        const o = rt.byUid.get(a.uid)
        if (!o) return
        const yaw = (o.rot * Math.PI) / 2
        player.sit({
          x: o.i + 0.5 + Math.sin(yaw) * 0.08,
          z: o.j + 0.5 + Math.cos(yaw) * 0.08,
          yaw,
        })
        return onEvent('toast', { text: 'Kurz durchatmen … (bewegen zum Aufstehen)', kind: 'info' })
      }
      default:
    }
  }

  /** E: Interaktion mit dem Ziel unter der Maus oder dem nächsten Ding vor dem Farmer */
  function interact() {
    audio.resume()
    computeHover()
    const st = getState()
    const t = hover.target
    if (t && hover.reach) {
      if (t.kind === 'animal') return doAnimal(animalAction(t.animal, selectedItem()), t.animal)
      const inter = resolveInteract(st, rt, t.i, t.j)
      if (inter) return doInteract({ ...inter, viaE: true }, t)
    }
    const p = player.me
    const an = animals.nearest(p.x, p.z, 1.3)
    if (an) return doAnimal(animalAction(an.animal, selectedItem()), an.animal)
    // Felder rund um den Farmer, das vordere zuerst
    const f = player.front(0.7)
    const cands = []
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        const i = Math.floor(p.x) + di
        const j = Math.floor(p.z) + dj
        cands.push({ i, j, d: Math.hypot(i + 0.5 - f.x, j + 0.5 - f.z) })
      }
    cands.sort((a, b) => a.d - b.d)
    for (const c of cands) {
      const inter = resolveInteract(st, rt, c.i, c.j)
      if (inter) return doInteract({ ...inter, viaE: true }, { kind: 'tile', i: c.i, j: c.j })
    }
    // Gebäude in der Nähe (Tür)
    const door = Math.hypot(p.x - HOUSE_DOOR.x, p.z - HOUSE_DOOR.z)
    if (door < 1.4) return onEvent('askSleep')
  }

  /** Leertaste: Werkzeug auf das Feld vor dem Farmer */
  function useFront(held = false) {
    const f = player.front(0.75)
    const t = { kind: 'tile', i: Math.floor(f.x), j: Math.floor(f.z), x: f.x, z: f.z }
    const st = getState()
    const facing = [Math.sin(player.me.yaw), Math.cos(player.me.yaw)]
    const a = resolveAction(st, rt, { item: selectedItem(), i: t.i, j: t.j, facing })
    if (held ? repeatable(t, a) : a.kind !== 'none') run(t, a, true)
  }

  // ---------- Events → Effekte ----------
  function handleEvents(events = []) {
    const st = getState()
    let worldChanged = null
    let soilChanged = false
    let waterSound = false
    for (const e of events) {
      const c = { x: (e.i ?? 0) + 0.5, y: 0.15, z: (e.j ?? 0) + 0.5 }
      switch (e.type) {
        case 'till':
          particles.emit('dirt', c)
          audio.play('hoe')
          soilChanged = true
          break
        case 'untill':
          particles.emit('dirt', c, { n: 6 })
          audio.play('hoe')
          soilChanged = true
          break
        case 'water':
          particles.emit('splash', { ...c, y: 0.12 }, { n: 4 })
          waterSound = true
          soilChanged = true
          break
        case 'sprinkle':
          particles.emit('splash', { ...c, y: 0.4 }, { n: 14 })
          audio.play('water')
          soilChanged = true
          break
        case 'trough':
          particles.emit('leaf', { ...c, y: 0.3 }, { n: 6, life: [0.4, 0.8], gravity: 4 })
          onEvent('toast', {
            text: `${e.added} Futter eingefüllt – der Trog hat jetzt ${e.feed} Portionen.`,
            kind: 'info',
          })
          break
        case 'harvest': {
          const crop = CROPS[e.crop]
          particles.emit('harvest', { ...c, y: 0.3 })
          particles.emit('sparkle', { ...c, y: 0.4 }, { n: 6 })
          audio.play('harvest')
          popItem(crop.id, c.x, 0.5, c.z)
          soilChanged = true
          break
        }
        case 'gain':
          onEvent('gain', e.items)
          break
        case 'crafted': {
          particles.emit('sparkle', { ...c, y: 0.6 }, { n: 10 })
          particles.emit('magic', { ...c, y: 0.5 }, { n: 8, spread: 0.4 })
          audio.play('harvest')
          popItem(e.item, c.x, 0.7, c.z)
          world.refreshMachines()
          break
        }
        case 'hit-wood': {
          world.hit(e.uid)
          const tree = OBJECTS[e.objType]?.kind === 'tree'
          particles.emit('wood', { x: e.i + 0.5, y: 0.35, z: e.j + 0.5 }, { n: 6 })
          if (tree)
            particles.emit('leaf', { x: e.i + 0.5, y: 1.8, z: e.j + 0.5 }, { n: 7, spread: 0.9 })
          audio.play('chop')
          break
        }
        case 'hit-stone':
          world.hit(e.uid)
          particles.emit('stone', { x: e.i + 0.5, y: 0.2, z: e.j + 0.5 }, { n: 6 })
          particles.emit('sparkle', { x: e.i + 0.5, y: 0.25, z: e.j + 0.5 }, { n: 2 })
          audio.play('mine')
          break
        case 'fell':
          world.poof(e.objType, e.i, e.j, rtVariant(e), OBJECTS[e.objType].kind, e.g)
          particles.emit('wood', { x: e.i + 0.5, y: 0.3, z: e.j + 0.5 }, { n: 10 })
          audio.play(e.tree ? 'fell' : 'chop')
          break
        case 'break':
          world.poof(e.objType, e.i, e.j, rtVariant(e), 'rock')
          particles.emit('stone', { x: e.i + 0.5, y: 0.2, z: e.j + 0.5 }, { n: 14 })
          audio.play('break')
          break
        case 'clear':
          particles.emit('leaf', c, { n: 6, life: [0.5, 0.9], gravity: 4 })
          audio.play('clear')
          break
        case 'forage':
          particles.emit('sparkle', c, { n: 6 })
          audio.play('pickup')
          break
        case 'pickup':
          particles.emit('dust', c, { n: 6 })
          audio.play('pickup')
          break
        case 'place':
          particles.emit('dust', c, { n: 8 })
          audio.play('place')
          break
        case 'full':
          onEvent('toast', { text: 'Inventar voll!', kind: 'warn' })
          break
        case 'task':
          store.completeTask(e.task)
          audio.play('task')
          break
        case 'levelUp':
          store.celebrate(e) // Banner + Fanfare in OmgoFarm.vue
          break
        case 'world':
          worldChanged = worldChanged ?? []
          break
        case 'soil':
          soilChanged = true
          break
        default:
      }
      if (e.type === 'world' || e.type === 'till' || e.type === 'untill') {
        worldChanged = worldChanged ?? []
      }
      if (
        e.i !== undefined &&
        ['till', 'untill', 'fell', 'break', 'clear', 'forage', 'pickup', 'place'].includes(e.type)
      )
        (worldChanged ??= []).push([e.i, e.j])
    }
    if (waterSound) audio.play('step', { surface: 'grass' })
    if (worldChanged) {
      world.refreshObjects()
      collision.rebuild()
      if (worldChanged.length) {
        const is = worldChanged.map((p) => p[0])
        const js = worldChanged.map((p) => p[1])
        ground.paint(
          st,
          rt,
          Math.min(...is) - 1,
          Math.min(...js) - 1,
          Math.max(...is) + 1,
          Math.max(...js) + 1,
        )
      }
    }
    if (soilChanged || worldChanged) world.refreshSoil()
    if (events.length) store.checkMilestones()
  }
  const rtVariant = (e) => e.v ?? 0

  /** Geerntetes kurz über dem Feld anzeigen */
  function popItem(itemId, x, y, z) {
    const asset = library.get(ITEMS[itemId]?.icon)
    if (!asset) return
    const obj = assetGroup(asset, materials, { shadows: false }).root
    obj.position.set(x, y, z)
    scene.add(obj)
    floaters.push({ obj, t: 0, y })
  }
  function updateFloaters(dt) {
    for (let k = floaters.length - 1; k >= 0; k--) {
      const f = floaters[k]
      f.t += dt
      const t = f.t / 0.8
      f.obj.position.y = f.y + Math.sin(Math.min(1, t) * Math.PI * 0.5) * 0.6
      f.obj.rotation.y += dt * 4
      const s = 0.7 * (t < 0.15 ? t / 0.15 : t > 0.7 ? Math.max(0, 1 - (t - 0.7) / 0.3) : 1)
      f.obj.scale.setScalar(Math.max(0.001, s))
      if (t >= 1) {
        scene.remove(f.obj)
        floaters.splice(k, 1)
      }
    }
  }

  // ---------- Bauen & Platzieren ----------
  let ghost = null
  function setGhost(key, rot = 0) {
    if (ghost?.key === key) {
      ghost.root.rotation.y = (rot * Math.PI) / 2
      return ghost
    }
    hideGhost()
    const asset = library.get(key)
    if (!asset) return null
    const { root } = assetGroup(asset, materials, { ghost: materials.ghostOk, shadows: false })
    root.rotation.y = (rot * Math.PI) / 2
    scene.add(root)
    ghost = { key, root, ok: true }
    return ghost
  }
  function hideGhost() {
    if (!ghost) return
    scene.remove(ghost.root)
    ghost = null
  }
  function tintGhost(ok) {
    if (!ghost || ghost.ok === ok) return
    ghost.ok = ok
    ghost.root.traverse(
      (o) => o.isMesh && (o.material = ok ? materials.ghostOk : materials.ghostBad),
    )
  }

  function updateDecorGhost(i, j, ok) {
    const it = selectedDecor()
    if (!it) return hideGhost()
    const g = setGhost(
      objectModelKey(it.object, 0),
      it.object === 'fence' || it.object === 'path' ? 0 : placeRot,
    )
    if (!g) return
    g.root.position.set(i + 0.5, 0, j + 0.5)
    tintGhost(ok)
  }

  function placeDecor(i, j) {
    const st = getState()
    const res = performAction(st, rt, { kind: 'place' }, { i, j, slot: st.selected, rot: placeRot })
    if (!res.ok) {
      onEvent('toast', { text: res.message ?? 'Hier ist kein Platz.', kind: 'warn' })
      audio.play('denied')
      return
    }
    handleEvents(res.events)
    store.touch()
    if (!selectedDecor()) hideGhost()
  }

  function startPlacement(type) {
    placing = { type }
    onEvent('hint', 'Klick: Bauen · Rechtsklick/ESC: Abbrechen')
    lastHint = ''
  }

  function anchorFor(t) {
    const [w, d] = OBJECTS[placing.type].size
    return { i: Math.floor(t.x - w / 2 + 0.5), j: Math.floor(t.z - d / 2 + 0.5), w, d }
  }

  function updatePlacementGhost() {
    const t = hover.target
    if (!t) {
      cursor.hide()
      return hideGhost()
    }
    const { i, j, w, d } = anchorFor(t)
    const ok = canPlace(getState(), rt, placing.type, i, j)
    const g = setGhost(`building:${placing.type}`)
    if (g) {
      g.root.position.set(i + w / 2, 0, j + d / 2)
      tintGhost(ok)
    }
    cursor.set(i, j, w, d, 0.02, ok ? '#9dffb0' : '#ff8a8a')
    setHint(
      ok
        ? 'Klick: Hier bauen · Rechtsklick/ESC: Abbrechen'
        : 'Hier ist kein Platz (frei, eben, mit Zugang nach vorne)',
    )
  }

  function confirmPlacement() {
    const t = hover.target
    if (!placing || !t) return
    const { i, j } = anchorFor(t)
    const st = getState()
    if (!canPlace(st, rt, placing.type, i, j)) {
      audio.play('denied')
      return onEvent('toast', { text: 'Hier ist kein Platz.', kind: 'warn' })
    }
    const paid = store.payBuilding(placing.type)
    if (!paid.ok) {
      audio.play('denied')
      onEvent('toast', { text: paid.error, kind: 'warn' })
      return cancelPlacement()
    }
    const o = placeBuilding(st, rt, placing.type, i, j)
    if (!o) return
    syncInventorySize(st)
    const [w, d] = OBJECTS[o.type].size
    for (let k = 0; k < 24; k++)
      particles.emit(
        'dust',
        { x: i + Math.random() * w, y: 0.05, z: j + Math.random() * d },
        { n: 1 },
      )
    particles.emit('magic', { x: i + w / 2, y: 1, z: j + d / 2 }, { n: 24, spread: w })
    audio.play('build')
    world.refreshObjects()
    world.refreshSoil()
    collision.rebuild()
    ground.paint(st, rt, i - 1, j - 1, i + w + 1, j + d + 1)
    const fix = collision.unstuck(player.me.x, player.me.z, PLAYER.radius)
    player.me.x = fix.x
    player.me.z = fix.z
    onEvent('toast', { text: `${OBJECTS[o.type].name} gebaut!`, kind: 'success' })
    placing = null
    hideGhost()
    store.touch()
    store.checkMilestones()
  }

  function cancelPlacement() {
    if (!placing) return false
    placing = null
    hideGhost()
    cursor.hide()
    lastHint = ''
    onEvent('hint', '')
    return true
  }

  // ---------- Schlafen / Tageswechsel ----------
  function sleep(forced = false) {
    if (sleeping) return
    sleeping = true
    player.me.walk = null
    audio.play('sleep')
    onEvent('sleepStart', { forced })
    setTimeout(() => {
      if (disposed) return
      const st = getState()
      const before = Object.values(st.soil).filter(
        (s) => s.crop && isRipe(s.crop.id, s.crop.g),
      ).length
      const helpers = advanceDay(st, rt).find((ev) => ev.type === 'helpers') ?? null
      const ripe = Object.values(st.soil).filter(
        (s) => s.crop && isRipe(s.crop.id, s.crop.g),
      ).length
      st.player.x = HOUSE_DOOR.x
      st.player.z = HOUSE_DOOR.z + 0.45
      player.me.x = st.player.x
      player.me.z = st.player.z
      player.me.yaw = 0
      if (player.me.sitting) player.stand()
      world.refreshObjects()
      world.refreshSoil()
      collision.rebuild()
      ground.paint(st, rt)
      animals.sync()
      cam.target.set(player.me.x, 0.4, player.me.z)
      const w = weatherAt(st)
      weatherBlend.cloud = w === 'sunny' ? 0 : 1
      weatherBlend.rain = w === 'rain' ? 1 : 0
      store.touch()
      store.checkMilestones()
      store.save()
      onEvent('sleepEnd', {
        day: st.day,
        weather: w,
        ripe,
        newlyRipe: Math.max(0, ripe - before),
        products: st.animals.filter((a) => a.product).length,
        helpers,
        forced,
      })
      setTimeout(() => {
        sleeping = false
        if (!disposed) audio.play('morning')
      }, 900)
    }, 1300)
  }

  // ---------- Hilfen ----------
  /**
   * Läuft das Spiel dauerhaft zu langsam (ältere/integrierte Grafik), wird die Qualität einmal je Stufe
   * automatisch gesenkt – die Spieler können sie in den Einstellungen jederzeit wieder erhöhen.
   */
  const slow = { seconds: 0, warmup: 6, done: new Set() }
  function autoQuality() {
    if (slow.warmup > 0) {
      slow.warmup--
      return
    }
    if (sleeping || document.hidden) return
    slow.seconds = perf.fps < 32 ? slow.seconds + 1 : 0
    if (slow.seconds < 6) return
    slow.seconds = 0
    slow.warmup = 4
    const next = { high: 'medium', medium: 'low' }[store.settings.quality]
    if (!next || slow.done.has(next)) return
    slow.done.add(next)
    store.updateSettings({ quality: next })
    applySettings()
    onEvent('toast', {
      text: `Grafik automatisch auf „${next === 'medium' ? 'Mittel' : 'Leicht'}“ gestellt, damit alles flüssig läuft (Einstellungen: ESC).`,
      kind: 'info',
    })
  }

  function surfaceAt(x, z) {
    const o = objectAt(rt, Math.floor(x), Math.floor(z))
    return o?.type === 'path' ? 'path' : 'grass'
  }

  function updateLights() {
    const night = sky.state.night
    const list = world.lights()
    const sorted = list
      .map((p) => ({ p, d: (p.x - cam.target.x) ** 2 + (p.z - cam.target.z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, lightPool.length)
    lightPool.forEach((l, k) => {
      const s = sorted[k]
      if (!s || night < 0.05) {
        l.intensity = 0
        return
      }
      l.position.copy(s.p)
      l.position.y = Math.max(0.5, s.p.y)
      l.intensity = night * 2.2
    })
  }

  // ---------- Schleife ----------
  function frame(now) {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    renderer.info.reset()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    time += dt
    perf.frames++
    perf.acc += dt
    if (perf.acc >= 1) {
      perf.fps = perf.frames / perf.acc
      perf.frames = 0
      perf.acc = 0
      autoQuality()
    }
    const st = getState()
    const paused = store.ui.paused
    const menu = store.ui.panel !== null
    const timeRuns = !paused && !menu && !sleeping

    if (timeRuns) {
      const res = tickTime(st, dt * gameMinutesPerSecond(store.settings.dayLength))
      if (res.ordersChanged) store.touch()
      if (res.rainStarted) {
        world.refreshSoil()
        onEvent('toast', {
          text: 'Es fängt an zu regnen – deine Beete werden bewässert.',
          kind: 'info',
        })
      }
      if (res.exhausted) {
        onEvent('toast', {
          text: 'Es ist 2 Uhr – dein Farmer schläft vor Müdigkeit ein.',
          kind: 'info',
        })
        sleep(true)
      }
    }
    const w = weatherAt(st)
    const goalCloud = w === 'sunny' ? 0 : 1
    const goalRain = w === 'rain' ? 1 : 0
    weatherBlend.cloud += (goalCloud - weatherBlend.cloud) * Math.min(1, dt * 0.25)
    weatherBlend.rain += (goalRain - weatherBlend.rain) * Math.min(1, dt * 0.25)

    if (!paused) {
      player.update(dt, input, time, locked())
      holdRepeat()
      animals.update(dt, time, { night: sky.state.night, player: player.me, paused: false })
    }
    world.update(dt, time)
    updateFloaters(dt)
    const hour = st.time / 60
    updateCamera(dt)
    sky.update(hour, weatherBlend, cam.target, cam.zoom, time)
    const night = sky.state.night
    const wind =
      0.8 + weatherBlend.rain * 0.9 + weatherBlend.cloud * 0.3 + Math.sin(time * 0.1) * 0.2
    materials.uniforms.uTime.value = time
    materials.uniforms.uWind.value = wind
    materials.uniforms.uNight.value = night
    water.uniforms.uTime.value = time
    water.uniforms.uNight.value = night
    water.uniforms.uRain.value = weatherBlend.rain
    water.uniforms.uLight.value.copy(sky.state.lightTint)
    weather.update(dt, time, weatherBlend.rain, cam.target, cam.zoom)
    ambient.update(dt, time, {
      night,
      wind,
      rain: weatherBlend.rain,
      focus: cam.target,
      paused,
      hour: hour % 24,
    })
    particles.update(dt, time)
    lightT -= dt
    if (lightT <= 0) {
      lightT = 0.5
      updateLights()
    }
    // Nässe: Oberflächen werden bei Regen langsam nass, Pfützen wachsen bei Dauerregen und trocknen langsam
    wetness.wet +=
      (weatherBlend.rain - wetness.wet) *
      Math.min(1, dt * (weatherBlend.rain > wetness.wet ? 0.25 : 0.04))
    wetness.puddle = THREE.MathUtils.clamp(
      wetness.puddle + (weatherBlend.rain > 0.6 ? dt * 0.03 : -dt * 0.008),
      0,
      1,
    )
    materials.uniforms.uWet.value = wetness.wet
    materials.uniforms.uPuddle.value = wetness.puddle
    materials.uniforms.uSkyRefl.value
      .copy(sky.colors.top)
      .lerp(sky.colors.bottom, 0.45)
      .multiplyScalar(0.55 + (1 - sky.state.night) * 0.45)
    env.update(dt, sky)
    const wu = water.uniforms
    wu.uSkyTop.value.copy(sky.colors.top)
    wu.uSkyHorizon.value.copy(sky.colors.bottom)
    wu.uSunDir.value.copy(sky.state.sunDir)
    wu.uSunColor.value
      .copy(sky.sun.color)
      .multiplyScalar(sky.sun.intensity * (1 - weatherBlend.cloud * 0.6))
    wu.uViewDir.value.copy(CAM_DIR)

    // reife Pflanzen funkeln
    sparkleT -= dt
    if (sparkleT <= 0) {
      sparkleT = 0.7
      const ripe = Object.entries(st.soil).filter(([, s]) => s.crop && isRipe(s.crop.id, s.crop.g))
      if (ripe.length) {
        const [k] = ripe[(Math.random() * ripe.length) | 0]
        const idx = Number(k)
        particles.emit(
          'sparkle',
          { x: (idx % WORLD.w) + 0.5, y: 0.45, z: Math.floor(idx / WORLD.w) + 0.5 },
          { n: 2, speed: [0.05, 0.2], up: [0.3, 0.6] },
        )
      }
    }

    computeHover()
    updateCursor(time)
    if (locked() && !placing) {
      cursor.hide()
      hideGhost()
    }

    audio.update(dt, {
      night,
      rain: weatherBlend.rain,
      wind,
      paused,
      nearWater: Math.max(0, 1 - Math.abs(pondDist(player.me.x, player.me.z) - 1) * 0.6),
    })

    water.renderReflection(renderer, scene, camera, !!quality.reflections)
    if (post) {
      post.update({
        sky,
        weather: weatherBlend,
        time,
        zoom: cam.zoom,
        wind,
        lights: lightPool.filter((l) => l.intensity > 0).map((l) => l.position),
      })
      post.render()
    } else renderer.render(scene, camera)

    clockT -= dt
    if (clockT <= 0) {
      clockT = 0.25
      store.syncClock({ day: st.day, time: st.time, weather: w, water: st.tools.water })
    }
    saveT += dt
    if (saveT >= AUTOSAVE_SECONDS) {
      saveT = 0
      store.save()
    }
  }

  // ---------- Öffentliche Schnittstelle ----------
  function applySettings() {
    const s = store.settings
    if ((QUALITY[s.quality] ?? QUALITY.high) !== quality) applyQuality()
    audio.setVolumes({ master: s.master, sfx: s.sfx, ambient: s.ambient, music: s.music })
  }

  /** Nach Änderungen aus der Oberfläche (Shop, Inventar, Tiere, Grundstücke) */
  function refresh(kind = 'all') {
    if (!ready) return
    const st = getState()
    syncInventorySize(st)
    if (kind === 'animals' || kind === 'all') animals.sync()
    if (kind === 'machines') world.refreshMachines()
    if (kind === 'world' || kind === 'all') {
      world.refreshObjects()
      world.refreshSoil()
      collision.rebuild()
      ground.paint(st, rt)
    }
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(raf)
    ro.disconnect()
    input?.dispose()
    audio.dispose()
    for (const f of floaters) scene.remove(f.obj)
    hideGhost()
    world?.dispose()
    ambient?.dispose()
    weather?.dispose()
    particles?.dispose()
    sky?.dispose()
    ground?.dispose()
    water?.dispose()
    player?.dispose()
    animals?.dispose()
    cursor.dispose()
    library.dispose()
    materials.dispose()
    post?.dispose()
    env?.dispose()
    scene.traverse((o) => {
      if (o.isMesh && o.geometry && !o.geometry.userData.shared) o.geometry.dispose?.()
    })
    renderer.dispose()
    renderer.forceContextLoss()
  }

  /** Nur Entwicklung/Tests: Bildschirmposition eines Weltpunkts (Client-Koordinaten) */
  function project(x, z, y = 0) {
    const v = new THREE.Vector3(x, y, z).project(camera)
    const r = canvas.getBoundingClientRect()
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
  }

  applySettings()
  init().catch((err) => {
    console.error('OMGO FARM konnte nicht starten', err)
    onEvent('error', err)
  })

  return {
    sleep,
    startPlacement,
    cancelPlacement,
    isPlacing: () => !!placing,
    applySettings,
    refresh,
    resumeAudio: () => audio.resume(),
    playSound: (k) => audio.play(k),
    dispose,
    debug: () => ({
      fps: Math.round(perf.fps),
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      particles: particles?.count() ?? 0,
      ready,
    }),
    project,
    player: () =>
      player
        ? {
            x: player.me.x,
            z: player.me.z,
            busy: player.busy || !!player.me.walk,
            action: player.me.action && {
              anim: player.me.action.anim,
              t: player.me.action.t,
              dur: player.me.action.dur,
              fired: player.me.action.fired,
            },
            walk: player.me.walk,
          }
        : null,
    setTime: (minutes) => (getState().time = minutes),
    /** Nur Tests: Nässe/Pfützen direkt setzen */
    setWetness: (wet, puddle) => Object.assign(wetness, { wet, puddle }),
    animalPos: (id) => animals?.position(id) ?? null,
    canPlace: (type, i, j) => canPlace(getState(), rt, type, i, j),
    /** Nur Tests: gewählten Hotbar-Gegenstand (Deko/Gerät) direkt platzieren */
    placeSelected: (i, j) => placeDecor(i, j),
    teleport: (x, z) => {
      if (!player) return
      player.me.x = x
      player.me.z = z
      player.me.walk = null
      cam.target.set(x, 0.4, z)
    },
    get ready() {
      return ready
    },
  }
}
