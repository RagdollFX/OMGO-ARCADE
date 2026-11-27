// Engine von OMGO UNDERWORLD: verbindet Spielstand (Store), Stadt, Darstellung, Eingaben, Figuren und Fahrzeuge.
//
//   Laden     Stadt erzeugen (Haupt-Thread, ≈ 20 ms) → Kollisionswelt → Modelle im Worker-Pool → nahe Blöcke
//             streamen → Shader vorkompilieren → bereit
//   Schleife  variable Bildrate fürs Rendern, feste 60 Hz für Bewegung/Fahrphysik (mit Interpolation),
//             eigene Takte für Streaming, Lichtzuweisung, Oberfläche und Weltlogik (config.RATES)
//   Modi      'title' (Kamerafahrt hinter dem Hauptmenü) und 'play'
//   Leben     Verkehr und Passanten (client/life.js), Wetter (Plan je Tag, Übergänge, Nässe, Gewitter),
//             begehbare Gebäude (client/interiors.js)
//   Unterwelt Kampf, Polizei/Fahndung, Aufträge, Handel, Produktion (client/crime.js, Milestone 3)
//   Ereignisse an die Oberfläche über onEvent: progress, ready, hud, district, toast, impact, map, escape,
//             toggleMap, toggleDebug, stats, interior, spot, damage, ko, pad, modal, crime, mission, busted
// Beim Verlassen werden Renderer, Worker, Geometrien, Materialien, Listener und die Schleife freigegeben.
import * as THREE from 'three'
import { getCity } from '../shared/cityGen.js'
import { buildCollision } from '../shared/collision.js'
import { districtAt, DISTRICTS } from '../shared/districts.js'
import { advanceClock, homeSpawn } from '../shared/state.js'
import { WEAPON_ORDER } from '../shared/weapons.js'
import { groundHeight } from '../shared/cityGen.js'
import { WEATHER, weatherPlan, weatherAt, nextLightning } from '../shared/weather.js'
import { buyItem, sleepMinutes, hospitalBill } from '../shared/interiors.js'
import { createRain } from '../render/rain.js'
import { createLife } from './life.js'
import { createInteriors } from './interiors.js'
import { createCrime } from './crime.js'
import { PROP_SCALE } from '../assets/props.js'
import { CITY, RATES, gameMinutesPerSecond } from '../shared/config.js'
import { VEHICLE_TYPES, vehicleKey } from '../shared/vehicles.js'
import { vehicleSpeed } from '../shared/vehicleSim.js'
import { startupKeys } from '../assets/index.js'
import { createLibrary } from '../render/library.js'
import { createMaterials } from '../render/materials.js'
import { createLighting } from '../render/lighting.js'
import { createPost } from '../render/post.js'
import { createChunkManager } from '../render/chunks.js'
import { createPropLayer, createLightPools, createSurroundings } from '../render/props.js'
import { QUALITY, VIEW, createAutoQuality } from '../render/quality.js'
import { createCameraController } from './camera.js'
import { createInput } from './input.js'
import { createGamepad, PAD } from './gamepad.js'
import { createActors } from './actors.js'
import { createAudio } from './audio.js'
import { renderCityMap, landmarkPoints } from './cityMap.js'

const STEP = 1 / RATES.physics

export function createEngine({ canvas, store, onEvent = () => {} }) {
  let disposed = false
  let ready = false
  let raf = 0
  let mode = 'title'
  const settings = store.settings

  // ---------- Renderer ----------
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.info.autoReset = false
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1.6, 1, 900)
  const cam = createCameraController(camera, { maxZoom: VIEW[settings.viewDistance]?.maxZoom })
  cam.state.cinematic = 1
  let quality = QUALITY[settings.quality] ?? QUALITY.high
  const materials = createMaterials()
  const library = createLibrary()
  const audio = createAudio()
  const autoQ = createAutoQuality()
  let post = null
  let lighting = null
  let chunks = null
  let props = null
  let pools = null
  let surroundings = null
  let actors = null
  let city = null
  let collision = null
  let input = null
  let propsDirty = true
  let makeActors = null
  let keyTime = 0
  let playerLight = null
  let life = null
  let interiors = null
  let rain = null
  let crime = null
  let signalProps = []
  let prevButtons = 0
  const aimPoint = new THREE.Vector3()
  const lockScreen = new THREE.Vector3()
  let savedZoom = null

  /** Kamera vor die Figur stellen (Blickrichtung + 45°), damit nichts zwischen Kamera und Figur steht */
  function faceSpawn() {
    cam.state.yaw = cam.state.yawGoal = actors.player.sim.yaw + Math.PI / 4
  }
  let lightSources = []
  let fogLights = []

  // ---------- Größe / Qualität ----------
  function resize() {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 800
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || 600
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    post?.setSize(w, h)
  }
  const ro = new ResizeObserver(() => resize())
  ro.observe(canvas)

  function applyQuality() {
    quality = QUALITY[settings.quality] ?? QUALITY.high
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, quality.ratio))
    renderer.shadowMap.type = quality.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap
    lighting?.setShadows(quality.shadows, quality.shadowSize)
    if (lighting && lighting.poolLights.length !== quality.lights) lighting.setPool(quality.lights)
    chunks?.setShadows(quality.shadows)
    props?.setShadows(quality.shadows)
    post?.dispose()
    post = quality.post ? createPost(renderer, scene, camera, quality) : null
    materials.uniforms.uDetail.value = quality.detail
    // Shader neu kompilieren lassen (Lichtanzahl/Schattenart)
    for (const m of materials.all) m.needsUpdate = true
    resize()
  }

  function applySettings() {
    if ((QUALITY[settings.quality] ?? QUALITY.high) !== quality) applyQuality()
    cam.state.maxZoom = VIEW[settings.viewDistance]?.maxZoom ?? 95
    cam.zoom(0)
    cam.state.shakeOn = settings.cameraShake
    audio.setVolumes(settings)
  }

  // ---------- Laden ----------
  async function init() {
    applyQuality()
    onEvent('progress', { phase: 'Die Stadt wird vermessen', done: 0, total: 1 })
    await new Promise((r) => setTimeout(r, 0))
    city = getCity(CITY.seed)
    collision = buildCollision(city)
    for (const id of store.state.takenParked) collision.remove(id)
    onEvent('map', { map: renderCityMap(city), landmarks: landmarkPoints(city), city })
    await library.loadAssets(startupKeys(), (done, total) =>
      onEvent('progress', { phase: 'Voxel werden gesetzt', done, total }),
    )
    if (disposed) return
    lighting = createLighting(scene, renderer, {
      shadows: quality.shadows,
      shadowSize: quality.shadowSize,
      pointLights: quality.lights,
    })
    surroundings = createSurroundings(scene, materials)
    chunks = createChunkManager({
      scene,
      library,
      materials,
      seed: CITY.seed,
      onChange: (c) => c && (propsDirty = true),
    })
    props = createPropLayer({ scene, library, materials })
    pools = createLightPools(scene, materials)
    // Kollision über einen Verweis (nach "Neues Spiel" wird die Kollisionswelt neu gebaut)
    const collisionRef = {
      resolveCircle: (...a) => collision.resolveCircle(...a),
      blocked: (...a) => collision.blocked(...a),
    }
    life = createLife({
      scene,
      library,
      materials,
      collision: collisionRef,
      ground: (x, z) => groundHeight(city, x, z),
      surface: (x, z) => actors.world.surface(x, z),
      audio,
    })
    interiors = createInteriors({
      scene,
      materials,
      life,
      has: (req) => !!store.state.production?.owned?.[req],
    })
    rain = createRain(scene)
    const actorEvent = (type, d) => {
      if (type === 'interior') {
        // drinnen näher heran, draußen wieder wie vorher
        if (d) {
          savedZoom = cam.state.distGoal
          cam.state.distGoal = 15
        } else if (savedZoom) cam.state.distGoal = savedZoom
        cam.snap(actors.focus())
      }
      if (type === 'damage') {
        actors.pose.flinch = 1
        cam.shake(0.5)
        if (device === 'gamepad') pad.rumble(0.8, 0.6, 260)
      }
      if (type === 'ko') return knockOut()
      if (type === 'theft') return crime.theft(d.type, d.x, d.z)
      if (type === 'hijack') return crime.hijack(d.driver, d.x, d.z)
      if (type === 'busted') return busted(d)
      if (type === 'spot' && d.action === 'vault') return crime.heist.startDrill()
      if (type === 'impact') {
        cam.shake(Math.min(0.85, d.strength / 18))
        if (device === 'gamepad')
          pad.rumble(
            Math.min(1, d.strength / 20),
            Math.min(1, d.strength / 12),
            180 + d.strength * 8,
          )
      }
      onEvent(type, d)
    }
    crime = createCrime({
      scene,
      library,
      materials,
      store,
      city,
      collision: {
        resolveCircle: (...a) => collision.resolveCircle(...a),
        blocked: (...a) => collision.blocked(...a),
        raycast: (...a) => collision.raycast(...a),
      },
      life,
      interiors,
      audio,
      onEvent: actorEvent,
      getActors: () => actors,
      getView: () => cam.groundRect(),
    })
    const hooks = {
      interact: (phase, maxD) => crime.hook.interact(phase, maxD),
      hint: (phase, maxD) => crime.hook.hint(phase, maxD),
      pushOut: (x, z, r, out) => crime.pushOut(x, z, r, out),
      canEnter: (door) => crime.heist.canEnter(door),
    }
    makeActors = () =>
      createActors({
        hooks,
        scene,
        city,
        collision,
        library,
        materials,
        store,
        audio,
        onEvent: actorEvent,
        onTaken: () => (propsDirty = true),
        life,
        interiors,
      })
    // Fahrzeuge mit eigener Lackierung (nicht im Startpaket) vorab laden
    await library.loadAssets(store.state.vehicles.map((v) => vehicleKey(v.type, v.paint)))
    actors = makeActors()
    // Aufhelllicht an der Figur (nachts), damit sie vor dunklen Fassaden lesbar bleibt
    playerLight = new THREE.PointLight('#ffe6cc', 0, 8, 2)
    scene.add(playerLight)
    input = createInput(canvas, {
      escape: () => onEvent('escape'),
      map: () => mode === 'play' && onEvent('toggleMap'),
      debug: () => onEvent('toggleDebug'),
      zoom: (d) => cam.zoom(d),
      any: () => {
        keyTime = performance.now()
        audio.resume()
      },
    })
    input.setEnabled(false)
    // Kamera auf den Startpunkt, nahe Blöcke vorab streamen
    const f = actors.focus()
    faceSpawn()
    cam.snap(f)
    updateClockAndLight(0)
    cam.update(0.016, {
      focus: f,
      vx: 0,
      vz: 0,
      driving: false,
      speed: 0,
      heading: 0,
      follow: false,
      time: 0,
    })
    stream()
    const t0 = performance.now()
    while (!chunks.settled() && performance.now() - t0 < 15000) {
      if (disposed) return
      const total = chunks.chunks.size
      const done = [...chunks.chunks.values()].filter((c) => c.lod === c.want).length
      onEvent('progress', { phase: 'Straßenzüge werden gebaut', done, total })
      await new Promise((r) => setTimeout(r, 60))
    }
    rebuildProps()
    onEvent('progress', { phase: 'Die Lichter gehen an', done: 1, total: 1 })
    try {
      await Promise.race([
        renderer.compileAsync(scene, camera),
        new Promise((r) => setTimeout(r, 6000)),
      ])
    } catch {
      // ältere Browser kompilieren beim ersten Bild
    }
    if (disposed) return
    ready = true
    onEvent('ready')
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  /** Bezugspunkt der Stadt: Spieler – oder die Tür, solange er in einem Gebäude ist */
  function cityFocus() {
    const door = interiors?.door()
    return door ? { x: door.x, y: 0, z: door.z } : actors.focus()
  }

  function stream() {
    const door = interiors?.door()
    const view = door
      ? { x0: door.x - 30, z0: door.z - 30, x1: door.x + 30, z1: door.z + 30 }
      : cam.groundRect()
    chunks.update(view, cityFocus(), quality.near, VIEW[settings.viewDistance]?.far ?? 3)
  }

  function rebuildProps() {
    propsDirty = false
    const cells = chunks.detailed().map((c) => city.get(c.i, c.j))
    props.rebuild(cells, new Set(store.state.takenParked))
    pools.rebuild(cells)
    lightSources = cells.flatMap((d) => d.lights)
    // Ampeln (Lage wie im Prop-Layer: auf dem Raster, Vierteldrehung)
    const g = PROP_SCALE.signal === 'base' ? 1 / 16 : 1 / 32
    const quarter = Math.PI / 2
    signalProps = cells.flatMap((d) =>
      d.props
        .filter((p) => p.type === 'signal')
        .map((p) => ({
          ...p,
          x: Math.round(p.x / g) * g,
          z: Math.round(p.z / g) * g,
          rot: Math.round(p.rot / quarter) * quarter,
        })),
    )
  }

  // ---------- Uhr, Licht ----------
  function updateClockAndLight(dt, runClock = false) {
    const st = store.state
    if (runClock) {
      const rolled = advanceClock(st, dt * gameMinutesPerSecond(settings.dayLength))
      if (rolled) onEvent('toast', { text: `Tag ${st.clock.day} beginnt.`, kind: 'info' })
    }
    const hour = st.clock.minute / 60
    updateWeather(dt, runClock)
    const view = cam.state.dist * cam.state.driveMul
    lighting.update(hour, weather, actors.focus(), view, dt)
    // Blitz: Himmel und Stadt kurz hell
    if (weather.flash > 0.01) lighting.hemi.intensity += weather.flash * 7
    renderer.toneMappingExposure = lighting.exposure.value + weather.flash * 0.5
    const night = lighting.state.night
    const u = materials.uniforms
    u.uNight.value = night
    u.uLampGain.value = Math.max(0, night * 3.2 - 0.2)
    u.uNeonGain.value = 0.9 + night * 2.6
    u.uWindowGain.value = 1.25 + night * 0.35
    u.uWet.value = weather.wet
    u.uPuddle.value = weather.puddle
  }
  // ---------- Wetter ----------
  // Zielwerte aus dem Tagesplan, weiche Übergänge (~20 s), Nässe und Pfützen wachsen/trocknen langsam
  const weather = {
    kind: 'clear',
    cloud: 0,
    rain: 0,
    fog: 0,
    storm: 0,
    wet: 0,
    puddle: 0,
    flash: 0,
  }
  let lightningT = 6
  let thunderT = -1
  let weatherInit = false
  function weatherKind() {
    const st = store.state
    if (!st.weather || st.weather.day !== st.clock.day)
      st.weather = { day: st.clock.day, plan: weatherPlan(st.clock.day) }
    return weatherAt(st.weather.plan, st.clock.minute)
  }
  function updateWeather(dt, running) {
    // unbekannter Eintrag: lieber klares Wetter als ein Fehler in jedem Bild
    const raw = weatherKind()
    const kind = WEATHER[raw] ? raw : 'clear'
    const w = WEATHER[kind]
    if (kind !== weather.kind && weatherInit && running)
      onEvent('toast', { text: 'Wetter: ' + w.name, kind: 'info' })
    weather.kind = kind
    const k = weatherInit ? Math.min(1, dt * 0.05) : 1
    weatherInit = true
    for (const key of ['cloud', 'rain', 'fog', 'storm']) weather[key] += (w[key] - weather[key]) * k
    const wetGoal = weather.rain > 0.2 ? dt * 0.08 * weather.rain : -dt * 0.012
    weather.wet = Math.min(1, Math.max(0, weather.wet + wetGoal))
    weather.puddle = Math.min(
      1,
      Math.max(0, weather.puddle + (weather.rain > 0.5 ? dt * 0.02 : -dt * 0.004)),
    )
    weather.flash *= Math.exp(-dt * 10)
    if (weather.storm > 0.6 && running) {
      lightningT -= dt
      if (lightningT <= 0) {
        lightningT = nextLightning(Math.random)
        weather.flash = 1
        thunderT = 0.4 + Math.random() * 2.2
      }
    }
    if (thunderT > 0 && (thunderT -= dt) <= 0) audio.play('thunder', interiors?.current ? 0.5 : 1)
  }

  // ---------- Schleife ----------
  let last = performance.now()
  let acc = 0
  let time = 0
  const timers = { stream: 0, lights: 0, hud: 0, world: 0, save: 0 }
  const perf = { fps: 60, frames: 0, t: 0, ms: 0, calls: 0, triangles: 0 }
  let district = null

  // ---------- Controller ----------
  const pad = createGamepad()
  let device = 'keyboard' // zuletzt benutzt: 'keyboard' | 'gamepad' (Hinweise in der Oberfläche)
  const menuRepeat = { dir: null, t: 0 }

  /** Menüsteuerung mit dem Controller: Richtungen (mit Wiederholung), Bestätigen, Zurück, Start, Karte */
  function padMenu(dt) {
    const st = pad.state
    for (const [btn, action] of [
      [PAD.A, 'accept'],
      [PAD.B, 'back'],
      [PAD.START, 'start'],
      [PAD.BACK, 'select'],
    ])
      if (pad.pressed(btn)) onEvent('pad', { action })
    let dir = null
    if (pad.held(PAD.UP) || st.ly < -0.6) dir = 'up'
    else if (pad.held(PAD.DOWN) || st.ly > 0.6) dir = 'down'
    else if (pad.held(PAD.LEFT) || st.lx < -0.6) dir = 'left'
    else if (pad.held(PAD.RIGHT) || st.lx > 0.6) dir = 'right'
    if (!dir) return (menuRepeat.dir = null)
    if (dir !== menuRepeat.dir) {
      menuRepeat.dir = dir
      menuRepeat.t = 0.38
      onEvent('pad', { action: dir })
    } else if ((menuRepeat.t -= dt) <= 0) {
      menuRepeat.t = 0.11
      onEvent('pad', { action: dir })
    }
  }

  /** Kampf-Eingaben (Maus/Tastatur oder Controller) für client/combat.js */
  function combatControls() {
    const st = pad.state
    const buttons = input.mouse.buttons
    const lmbDown = !!(buttons & 1)
    const lmbHit = lmbDown && !(prevButtons & 1)
    prevButtons = buttons
    const padAim = st.lt > 0.35
    const mouseAim = !!(buttons & 2)
    let aimPt = null
    let aimDir = null
    const f = actors.focus()
    // Maus zielt auf den Bodenpunkt unter dem Zeiger (Schulterhöhe); Controller über den rechten Stick
    if ((mouseAim || lmbDown) && device === 'keyboard' && input.mouse.inside) {
      if (cam.pick(input.mouse.nx, input.mouse.ny, f.y + 1.2, aimPoint))
        aimPt = { x: aimPoint.x, z: aimPoint.z }
    }
    if (padAim && Math.hypot(st.rx, st.ry) > 0.35) {
      const b = cam.basis()
      aimDir = { x: b.rx * st.rx - b.fx * st.ry, z: b.rz * st.rx - b.fz * st.ry }
    }
    let select = null
    for (let n = 0; n < WEAPON_ORDER.length; n++)
      if (input.hit(`Digit${n + 1}`)) select = WEAPON_ORDER[n]
    return {
      aim: mouseAim || padAim,
      aimPoint: aimPt,
      aimDir,
      fire: lmbDown || st.rt > 0.35,
      firePressed: lmbHit || pad.pressed(PAD.RT),
      melee: input.hit('KeyF') || pad.pressed(PAD.X),
      reload: input.hit('KeyR') || pad.pressed(PAD.RB),
      select,
      cycle: (pad.pressed(PAD.RIGHT) ? 1 : 0) - (pad.pressed(PAD.LEFT) ? 1 : 0),
    }
  }

  function controls() {
    const a = input.axes()
    const b = cam.basis()
    const st = pad.state
    // Stick hat Vorrang, wenn er weiter ausgelenkt ist als die Tasten (analoges Gehen/Laufen)
    const usePad = Math.hypot(st.lx, st.ly) > Math.hypot(a.x, a.y)
    const ax = usePad ? st.lx : a.x
    const ay = usePad ? -st.ly : a.y
    const kThrottle = input.down('KeyW', 'ArrowUp') ? 1 : 0
    const kBrake = input.down('KeyS', 'ArrowDown') ? 1 : 0
    const kSteer =
      (input.down('KeyD', 'ArrowRight') ? 1 : 0) - (input.down('KeyA', 'ArrowLeft') ? 1 : 0)
    return {
      mx: b.rx * ax + b.fx * ay,
      mz: b.rz * ax + b.fz * ay,
      sprint: input.down('ShiftLeft', 'ShiftRight') || pad.held(PAD.LB) || pad.held(PAD.L3),
      walk: input.down('AltLeft', 'AltRight'),
      dodge: false,
      crouch: false,
      throttle: Math.max(kThrottle, st.rt),
      brake: Math.max(kBrake, st.lt),
      steer: Math.abs(st.lx) > Math.abs(kSteer) ? st.lx : kSteer,
      handbrake: input.down('Space') || pad.held(PAD.A),
    }
  }

  // Fehler in einem Bild dürfen das Spiel nicht still blockieren: melden (Konsole + Meldung), weiterlaufen
  let lastError = ''
  function frame(now) {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    try {
      step(now)
    } catch (err) {
      const msg = String(err?.message ?? err)
      if (msg !== lastError) {
        lastError = msg
        console.error('OMGO UNDERWORLD: Fehler im Spielablauf', err?.stack ?? err)
        onEvent('toast', { text: `Interner Fehler: ${msg}`, kind: 'warn' })
      }
    }
  }

  function step(now) {
    renderer.info.reset()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    time += dt
    perf.frames++
    perf.t += dt
    if (perf.t >= 1) {
      perf.fps = perf.frames / perf.t
      perf.frames = 0
      perf.t = 0
      if (settings.autoQuality && mode === 'play' && !document.hidden) {
        const next = autoQ(perf.fps, settings.quality)
        if (next) {
          store.updateSettings({ quality: next })
          applyQuality()
          onEvent('toast', {
            text: `Grafik automatisch auf „${next}“ gestellt, damit alles flüssig läuft.`,
            kind: 'info',
          })
        }
      }
    }
    const t0 = performance.now()
    const halted = store.ui.paused || !!store.ui.modal
    const paused = halted || mode !== 'play'
    const playing = mode === 'play' && !halted
    input.setEnabled(playing && !store.ui.map)
    pad.poll()
    if (pad.state.lastInput > keyTime && device !== 'gamepad') device = 'gamepad'
    else if (keyTime > pad.state.lastInput && device !== 'keyboard') device = 'keyboard'
    // einmalige Tasten
    let dodge = false
    let crouch = false
    if (playing && !store.ui.map) {
      const onFoot = !actors.driving
      if (input.hit('KeyE') || pad.pressed(PAD.Y)) actors.interact()
      dodge = input.hit('Space') || (onFoot && pad.pressed(PAD.A))
      crouch = input.hit('KeyC') || (onFoot && pad.pressed(PAD.B))
      const padAiming = onFoot && pad.state.lt > 0.35
      const rot =
        (input.down('KeyQ') ? 1 : 0) -
        (input.down('KeyZ', 'KeyY') ? 1 : 0) -
        (padAiming ? 0 : pad.state.rx)
      if (rot) cam.rotate(rot * dt * 1.8)
      if (pad.state.ry && !padAiming) cam.zoom(pad.state.ry * dt * 3)
      // Handy (Aufträge) und Inventar
      if (input.hit('KeyH') || pad.pressed(PAD.UP)) onEvent('modal', { kind: 'phone' })
      if (input.hit('KeyG')) onEvent('modal', { kind: 'gang' })
      if (input.hit('KeyI') || input.hit('Tab') || pad.pressed(PAD.DOWN))
        onEvent('modal', { kind: 'inventory' })
      const drag = input.takeDrag()
      if (drag) cam.rotate(-drag * Math.PI * 1.5)
      if (pad.pressed(PAD.START)) onEvent('escape')
      if (pad.pressed(PAD.BACK)) onEvent('toggleMap')
      if (pad.pressed(PAD.R3)) onEvent('toggleDebug')
    } else {
      input.clearPressed()
      if (ready) padMenu(dt)
    }

    // fester Zeitschritt
    if (playing) {
      const cc = !store.ui.map ? combatControls() : { cycle: 0 }
      const pose = crime.update(dt, cc)
      Object.assign(actors.pose, {
        aim: pose.aim,
        twoHand: pose.twoHand,
        swing: pose.swing,
        swingKind: pose.swingKind,
        reload: pose.reload,
      })
      acc += dt
      let n = 0
      const c = controls()
      c.aimYaw = pose.aim || pose.swing > 0 ? pose.aimYaw : null
      while (acc >= STEP && n < 5) {
        c.dodge = dodge && n === 0
        c.crouch = crouch && n === 0
        actors.step(c)
        acc -= STEP
        n++
      }
      if (n === 5) acc = 0
      store.state.playTime += dt
    } else acc = 0
    const alpha = playing ? acc / STEP : 1

    updateClockAndLight(dt, playing)
    const night = lighting.state.night
    const driving = actors.render(alpha, dt, night)
    const f = actors.focus()
    playerLight.position.set(f.x, f.y + 2.6, f.z)
    playerLight.intensity = mode === 'play' && !driving ? night * 5 : 0
    const car = actors.driving
    const sp = car ? vehicleSpeed(car.v) : actors.player.sim.speed
    const heading = car ? car.v.k.yaw + car.v.k.slip : actors.player.sim.yaw
    cam.state.cinematic +=
      ((mode === 'title' ? 1 : 0) - cam.state.cinematic) * Math.min(1, dt * 1.5)
    cam.update(dt, {
      focus: f,
      vx: car ? Math.sin(heading) * sp : actors.player.sim.vx,
      vz: car ? Math.cos(heading) * sp : actors.player.sim.vz,
      driving: !!car,
      speed: sp,
      heading: car ? car.v.k.yaw : 0,
      follow: settings.cameraFollow,
      time,
    })
    // Belebte Stadt (auch hinter dem Titelbildschirm; bei Pause eingefroren)
    if (!halted) {
      const inside = !!interiors.current
      const onFoot = mode === 'play' && !car && actors.player.mode === 'foot' && !inside
      const parked = []
      for (const e of actors.vehicles.values())
        if (e !== car) parked.push({ x: e.v.k.x, z: e.v.k.z, len: VEHICLE_TYPES[e.v.type].len })
      const hits = life.update({
        dt,
        time,
        hour: store.state.clock.minute / 60,
        rain: weather.rain,
        focus: cityFocus(),
        quality: settings.quality,
        playerOnFoot: onFoot ? { x: f.x, z: f.z } : null,
        playerCar:
          car && mode === 'play'
            ? { x: car.v.k.x, z: car.v.k.z, yaw: car.v.k.yaw, type: car.v.type, speed: sp }
            : null,
        parked: parked.concat(crime.forces.cars.map((pc) => ({ x: pc.x, z: pc.z, len: 4.7 }))),
        beam:
          car && night > 0.2
            ? { x: car.v.k.x, z: car.v.k.z, yaw: car.v.k.yaw, len: VEHICLE_TYPES[car.v.type].len }
            : null,
        visible: !inside,
      })
      for (const e of hits) {
        if (e.type === 'hitPlayer') actors.hitByCar(e)
        else if (e.type === 'pedHit') {
          store.state.stats.pedsHit = (store.state.stats.pedsHit ?? 0) + 1
          crime.pedHit(e)
        }
      }
    }
    crime.render(dt, night, time, !interiors.current, canvas.clientHeight || 600, camera.fov)
    interiors.updateWalls(camera.position)
    rain.update(time, weather.rain, f, camera, night, !interiors.current)
    audio.setListener(f.x, f.z)

    // Durchblick: Strecke Kamera → Figur (nur im Spiel)
    const u = materials.uniforms
    u.uCutFrom.value.copy(camera.position)
    u.uCutTo.value.set(f.x, f.y + (driving ? 0.6 : 0.9), f.z)
    // Radius wächst mit dem Zoom (gleich große Öffnung auf dem Bildschirm)
    u.uCutR.value =
      mode === 'play'
        ? THREE.MathUtils.clamp(
            cam.state.dist * cam.state.driveMul * (driving ? 0.14 : 0.12),
            2.6,
            9,
          )
        : 0
    u.uTime.value = time
    u.uWind.value = 0.8 + Math.sin(time * 0.13) * 0.25 + weather.rain * 0.8

    // Takte
    timers.stream -= dt
    if (timers.stream <= 0) {
      timers.stream = 1 / RATES.streaming
      stream()
      if (propsDirty) rebuildProps()
    }
    timers.lights -= dt
    if (timers.lights <= 0) {
      timers.lights = 1 / RATES.lights
      lighting.assignLights(
        interiors.current ? interiors.lights() : lightSources.concat(crime.sirens()),
        f,
      )
      life.updateSignals(signalProps, time)
      fogLights = lighting.poolLights
        .filter((l) => l.intensity > 0)
        .map((l) => ({
          x: l.position.x,
          y: l.position.y,
          z: l.position.z,
          color: l.color,
          w: Math.min(1.2, l.intensity / 14),
        }))
    }
    timers.hud -= dt
    if (timers.hud <= 0) {
      timers.hud = 1 / RATES.hud
      emitHud(sp, car)
    }
    timers.world -= dt
    if (timers.world <= 0 && playing) {
      timers.world = 1 / RATES.world
      store.tickWorld()
    }

    audio.update(dt, {
      night,
      rain: weather.rain * (interiors.current ? 0.3 : 1),
      paused,
      engine: !!car && mode === 'play',
      speed: sp,
      throttle: car?.v.throttle,
      siren: sirenLevel(f),
      club:
        mode === 'play' && district === 'entertainment' && night > 0.4
          ? night * (interiors.current ? 0.3 : 1)
          : 0,
      heart:
        mode === 'play' && store.state.player.health < 35
          ? (35 - store.state.player.health) / 35
          : 0,
    })

    if (post) {
      post.update({ lighting, weather, time, lights: fogLights })
      post.render()
    } else renderer.render(scene, camera)
    perf.ms = performance.now() - t0
    // Zähler des Renderers erst nach dem Zeichnen lesen (Schatten + Szene + Nachbearbeitung)
    perf.calls = renderer.info.render.calls
    perf.triangles = renderer.info.render.triangles
  }

  /** Lautstärke der Sirenen (nächster Streifenwagen mit Blaulicht) */
  function sirenLevel(f) {
    if (mode !== 'play') return 0
    let best = 0
    for (const c of crime.forces.cars)
      if (c.siren) best = Math.max(best, 1 - Math.hypot(c.x - f.x, c.z - f.z) / 140)
    return Math.max(0, best) * (interiors.current ? 0.3 : 1)
  }

  /** Tastenhinweis passend zum zuletzt benutzten Gerät */
  function padHint(h) {
    if (!h || device !== 'gamepad') return h
    return { ...h, key: h.key === 'E' ? 'Y' : h.key }
  }

  /** Unterwelt-Werte fürs HUD: Sterne, Waffe, Auftrag, Fortschritt, Polizei auf der Minimap, Zielerfassung */
  function crimeHud() {
    const h = crime.hud()
    let lock = null
    if (h.lock) {
      lockScreen.set(h.lock.x, actors.focus().y + 1.2, h.lock.z).project(camera)
      lock = { x: (lockScreen.x * 0.5 + 0.5) * 100, y: (-lockScreen.y * 0.5 + 0.5) * 100 }
    }
    const aiming = actors.pose.aim && !actors.driving
    return {
      wanted: h.wanted,
      evading: h.evading,
      weapon: h.weapon,
      mission: h.mission,
      progress: h.progress,
      police: h.police,
      rep: h.rep,
      places: h.places,
      territory: h.territory,
      search: h.search,
      lock,
      reticle:
        aiming && device === 'keyboard' && input.mouse.inside
          ? { x: input.mouse.x, y: input.mouse.y }
          : null,
    }
  }

  function emitHud(sp, car) {
    const s = store.state
    const p = actors.player.sim
    // drinnen: Karte und Bezirk zeigen den Standort des Gebäudes
    const f = cityFocus()
    const d = districtAt(f.x, f.z)
    if (d !== district && d !== 'edge') {
      district = d
      if (mode === 'play') onEvent('district', { id: d, ...DISTRICTS[d] })
    }
    onEvent('hud', {
      cash: s.player.cash,
      health: s.player.health,
      armor: s.player.armor,
      stamina: p.stamina,
      day: s.clock.day,
      minute: s.clock.minute,
      district: DISTRICTS[district]?.name ?? '',
      districtId: district,
      x: f.x,
      z: f.z,
      yaw: car ? car.v.k.yaw : p.yaw,
      camYaw: cam.state.yaw,
      speed: sp,
      vehicle: car ? VEHICLE_TYPES[car.v.type].name : null,
      hint: mode === 'play' ? padHint(actors.hint()) : null,
      device,
      crouch: p.crouch,
      night: lighting.state.night,
      weather: { name: WEATHER[weather.kind].name, icon: WEATHER[weather.kind].icon },
      inside: !!interiors.current,
      down: p.downT > 0,
      ...crimeHud(),
    })
    if (settings.debug)
      onEvent('stats', {
        fps: perf.fps,
        ms: perf.ms,
        calls: perf.calls,
        triangles: perf.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        chunks: { ...chunks.stats },
        props: props.stats.instances,
        npcs: life.stats.peds + crime.forces.units.length,
        units: crime.forces.units.length,
        police: crime.forces.cars.length,
        cars: life.stats.cars,
        lights: lighting.poolLights.filter((l) => l.intensity > 0).length,
        queue: library.queued,
        quality: settings.quality,
      })
  }

  // ---------- Öffentliche Schnittstelle ----------
  function setMode(m) {
    mode = m
    if (m === 'play') {
      input?.clearPressed()
      audio.resume()
    }
  }

  function writeState() {
    actors?.writeState()
    // drinnen: vor der Tür speichern (Innenräume liegen abseits der Stadt)
    const door = interiors?.door()
    if (door) {
      const p = store.state.player
      p.x = door.x + door.nx * 1.6
      p.z = door.z + door.nz * 1.6
      p.yaw = Math.atan2(door.nx, door.nz)
    }
  }

  /** K.O.: Krankenhausrechnung, aufwachen vor der eigenen Haustür, zwei Stunden später */
  function knockOut() {
    const st = store.state
    const fee = hospitalBill(st.player.cash)
    st.player.cash -= fee
    const goods = crime.onKnockout()
    st.player.health = 100
    st.stats.knockouts = (st.stats.knockouts ?? 0) + 1
    advanceClock(st, 120)
    if (interiors.current) interiors.exit()
    const home = homeSpawn(city)
    actors.player.mode = 'foot'
    actors.player.vehicle = null
    st.driving = null
    actors.player.sim.downT = 0
    actors.teleport(home.x, home.z, home.yaw)
    cam.snap(actors.focus())
    onEvent('ko', { fee, goods: goods.length })
  }

  /** Festnahme: sechs Stunden später vor dem Polizeirevier (Strafe und Beschlagnahme macht client/crime.js) */
  function busted(summary) {
    const st = store.state
    advanceClock(st, 360)
    if (interiors.current) interiors.exit()
    if (actors.driving) actors.writeState()
    actors.player.mode = 'foot'
    actors.player.vehicle = null
    st.driving = null
    actors.player.sim.downT = 0
    const sp = summary.spawn
    actors.teleport(sp.x, sp.z, sp.yaw)
    cam.snap(actors.focus())
    weatherInit = false
    onEvent('busted', {
      fine: summary.fine,
      goods: summary.goods.reduce((n, g) => n + g.n, 0),
      weapons: summary.weapons,
    })
  }

  /** Einkaufen im Laden (Oberfläche) */
  function buy(id) {
    const res = buyItem(store.state, id)
    if (res.ok) audio.play('register')
    return res
  }

  /** Schlafen bis zum Morgen (Oberfläche): Uhr vor, Gesundheit und Ausdauer voll */
  function sleep() {
    const st = store.state
    const minutes = sleepMinutes(st.clock.minute)
    advanceClock(st, minutes)
    st.player.health = 100
    actors.player.sim.stamina = 100
    weatherInit = false
    return minutes
  }

  /** Neuer Spielstand (Neues Spiel): Kollision, Figur und Fahrzeuge neu aufbauen – Modelle und Blöcke bleiben */
  function reload() {
    if (!ready) return
    if (interiors.current) interiors.exit()
    life.traffic.clear()
    life.crowd.clear()
    crime.reset()
    actors.dispose()
    collision = buildCollision(city)
    for (const id of store.state.takenParked) collision.remove(id)
    actors = makeActors()
    faceSpawn()
    cam.snap(actors.focus())
    district = null
    propsDirty = true
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(raf)
    ro.disconnect()
    input?.dispose()
    actors?.dispose()
    life?.dispose()
    interiors?.dispose()
    crime?.dispose()
    rain?.dispose()
    chunks?.dispose()
    props?.dispose()
    pools?.dispose()
    surroundings?.dispose()
    lighting?.dispose()
    post?.dispose()
    library.dispose()
    materials.dispose()
    audio.dispose()
    scene.traverse((o) => {
      if (o.isMesh && o.geometry) o.geometry.dispose?.()
    })
    renderer.dispose()
    renderer.forceContextLoss()
  }

  /** Nur Entwicklung/Tests: Zustand lesen, Weltpunkt → Bildschirm */
  function debug() {
    return {
      actors,
      cam,
      city,
      chunks,
      lighting,
      renderer,
      scene,
      camera,
      store,
      life,
      interiors,
      weather,
      crime,
    }
  }

  applySettings()
  init().catch((err) => {
    console.error('OMGO UNDERWORLD konnte nicht starten', err)
    onEvent('error', err)
  })

  return {
    setMode,
    applySettings,
    writeState,
    reload,
    buy,
    sleep,
    resumeAudio: () => audio.resume(),
    playSound: (k) => audio.play(k),
    shake: (a) => cam.shake(a),
    dispose,
    debug,
    get ready() {
      return ready
    },
    /** Aktionen der Oberfläche (Handel, Produktion, Aufträge, Inventar) */
    get crime() {
      return crime?.api ?? null
    },
    /** Gang-Menü (Milestone 4) */
    get gang() {
      return crime?.gang ?? null
    },
    /** Immobilien, Hauptquartier, Garage (Milestone 5) */
    get property() {
      return crime?.property ?? null
    },
    /** Banküberfall planen (Milestone 5) */
    get heist() {
      return crime?.heistApi ?? null
    },
  }
}
