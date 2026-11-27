// Licht und Atmosphäre: Tag-Nacht-Zyklus, Sonne/Mond mit weichen Schatten, Himmelslicht, Nebel, Belichtung,
// Umgebungs-Map für PBR-Reflexionen und ein Pool echter Punktlichter für die nächsten Laternen/Leuchtreklamen.
//
// Farben und Stärken kommen aus Schlüsselbildern über den Tag (physikalisch plausibel: warmes, flaches Licht am
// Morgen/Abend, neutral-weißes Mittagslicht, kühles Mondlicht). Der Schattenbereich folgt der Kamera und wird auf
// Texel gerastert, damit Schattenkanten beim Bewegen nicht flimmern.
// Die Umgebungs-Map stammt aus OMGO FARM (render/environment.js) und liest dieselbe Himmels-Schnittstelle.
import * as THREE from 'three'
import { createEnvironment } from '../../omgo-farm/render/environment.js'

// Stunde, Sonne (Farbe, Stärke), Himmel/Boden (Hemisphäre), Hemisphärenstärke, Nebel, Belichtung, Himmel oben/unten
const KEYS = [
  [0, '#9bb2ee', 0.7, '#3a4c86', '#16141e', 1.05, '#121a30', 1.45, '#0a1024', '#26304e'],
  [4.6, '#9bb2ee', 0.62, '#3c4a82', '#18141e', 1.0, '#1a2038', 1.42, '#0e1428', '#2c3352'],
  [5.6, '#ff8a5c', 0.7, '#6a78a6', '#3a2a2a', 1.1, '#7a6a7c', 1.3, '#2e3e6a', '#c27a6a'],
  [6.6, '#ffb07a', 2.0, '#9ab0d6', '#5a4a40', 1.45, '#c8a492', 1.2, '#6890c8', '#f0b896'],
  [8.5, '#ffe2c0', 2.9, '#a8c8ee', '#7a6e60', 1.7, '#bccad8', 1.15, '#6aa0dc', '#d8e2ec'],
  [12.5, '#fff4e4', 3.3, '#b0d0f2', '#857a68', 1.8, '#c4d2e0', 1.12, '#5c98dc', '#dce8f2'],
  [16.5, '#ffdcb0', 2.9, '#a8c4e8', '#80705e', 1.7, '#cac6c0', 1.15, '#6a9ad6', '#e2dcd2'],
  [18.6, '#ff9850', 2.0, '#9a8cb4', '#5a4034', 1.4, '#c8907a', 1.2, '#4f6aa6', '#f0a070'],
  [19.6, '#ff6a3c', 0.8, '#6a5e94', '#3a2628', 1.15, '#7a5466', 1.3, '#2e3570', '#b0606a'],
  [20.6, '#9bb2ee', 0.6, '#3e4278', '#1c1622', 1.05, '#221f3a', 1.42, '#12142e', '#322a4a'],
  [24, '#9bb2ee', 0.7, '#3a4c86', '#16141e', 1.05, '#121a30', 1.45, '#0a1024', '#26304e'],
]
const KC = KEYS.map((k) => k.map((v) => (typeof v === 'string' ? new THREE.Color(v) : v)))

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Sonnenrichtung (zur Sonne zeigend): Aufgang Ost (+x), Mittag Süd (+z) hoch, Untergang West */
export function sunDirection(hour, out = new THREE.Vector3()) {
  const a = ((hour - 6.2) / 12.6) * Math.PI
  const elev = Math.sin(a) * 1.02
  out.set(Math.cos(a), elev, 0.45 + Math.sin(a) * 0.25)
  return out.normalize()
}

const MOON = new THREE.Vector3(-0.45, 0.82, 0.38).normalize()

export function createLighting(
  scene,
  renderer,
  { shadows = true, shadowSize = 2048, pointLights = 8 } = {},
) {
  const sun = new THREE.DirectionalLight('#ffffff', 2)
  sun.castShadow = shadows
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.035
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 420
  scene.add(sun)
  scene.add(sun.target)
  const hemi = new THREE.HemisphereLight('#a6c8ee', '#635a4e', 1)
  scene.add(hemi)
  scene.fog = new THREE.Fog('#bfcddc', 80, 320)
  scene.background = new THREE.Color('#bfcddc')

  const state = {
    hour: 12,
    night: 0,
    sunDir: new THREE.Vector3(0, 1, 0),
    lightDir: new THREE.Vector3(0, 1, 0),
    dusk: 0,
  }
  const colors = { top: new THREE.Color(), bottom: new THREE.Color(), fog: new THREE.Color() }
  // Schnittstelle der Umgebungs-Map (OMGO FARM): sky.colors, sky.hemi, sky.sun, sky.state.
  // Die Sonnenscheibe geht nur gedämpft in die Map ein: sonst wirkt das Umgebungslicht wie eine zweite, schattenlose
  // Sonne und hellt alle Schatten auf. Glanzlichter auf Lack und Glas bleiben erhalten.
  const sky = { colors, hemi, sun, state }
  const envSky = { colors, hemi, state, sun: { color: new THREE.Color(), intensity: 0 } }
  const env = createEnvironment(renderer, scene)

  // Punktlicht-Pool
  let pool = []
  function setPool(n) {
    for (const l of pool) scene.remove(l)
    pool = Array.from({ length: n }, () => {
      const l = new THREE.PointLight('#ffbf7a', 0, 12, 2)
      l.castShadow = false
      scene.add(l)
      return l
    })
  }
  setPool(pointLights)

  let envReady = false
  const tmp = new THREE.Color()
  const tmp2 = new THREE.Color()
  const exposure = { value: 1 }

  function sample(hour) {
    let k = 0
    while (k < KC.length - 2 && KC[k + 1][0] <= hour) k++
    const a = KC[k]
    const b = KC[k + 1]
    const t = smooth(0, 1, (hour - a[0]) / (b[0] - a[0]))
    return { a, b, t }
  }

  /**
   * Pro Bild: Stunde, Wetter { cloud, rain, fog } (0 … 1), Fokuspunkt (Spieler), Sichtweite (Kameradistanz).
   */
  function update(hour, weather, focus, viewDist, dt = 0) {
    state.hour = hour
    const { a, b, t } = sample(hour)
    sunDirection(hour, state.sunDir)
    const elev = state.sunDir.y
    state.night = 1 - smooth(-0.1, 0.16, elev)
    state.dusk = smooth(-0.15, 0.05, elev) * (1 - smooth(0.12, 0.38, elev))
    const cloud = weather.cloud ?? 0
    const rain = weather.rain ?? 0
    // Licht kommt nachts vom Mond (fest im Südwesten, hoch) – Übergang ohne Sprung bei Sonnenstand ≈ Horizont
    state.lightDir.copy(elev > 0.02 ? state.sunDir : MOON)
    sun.color.lerpColors(a[1], b[1], t)
    let si = THREE.MathUtils.lerp(a[2], b[2], t)
    // in der Dämmerung blenden Sonne und Mond über ein Minimum ineinander (kein sichtbarer Schattensprung)
    if (elev > -0.12 && elev < 0.1) si *= Math.abs(elev - 0.02) / 0.1
    si *= 1 - cloud * 0.55 - rain * 0.2
    sun.intensity = Math.max(0, si)
    hemi.color.lerpColors(a[3], b[3], t)
    hemi.groundColor.lerpColors(a[4], b[4], t)
    hemi.intensity = THREE.MathUtils.lerp(a[5], b[5], t) * (1 + cloud * 0.25)
    colors.fog.lerpColors(a[6], b[6], t)
    colors.top.lerpColors(a[8], b[8], t)
    colors.bottom.lerpColors(a[9], b[9], t)
    if (cloud > 0) {
      const gray = tmp.copy(colors.fog).getHSL({ h: 0, s: 0, l: 0 })
      tmp2.setHSL(gray.h, gray.s * 0.3, gray.l * (0.85 - rain * 0.2))
      colors.fog.lerp(tmp2, cloud * 0.7)
      colors.bottom.lerp(tmp2, cloud * 0.6)
      colors.top.lerp(tmp2, cloud * 0.6)
    }
    exposure.value = THREE.MathUtils.lerp(a[7], b[7], t)
    // Umgebungs-Map (Himmel → PBR-Reflexionen und diffuses Himmelslicht), etwa jede Sekunde neu
    envSky.sun.color.copy(sun.color)
    envSky.sun.intensity = sun.intensity * 0.08
    env.update(dt, envSky, !envReady)
    envReady = true
    scene.environmentIntensity = 0.8 - state.night * 0.25
    // Nebel: Sichtweite folgt dem Zoom, Wetter verdichtet ihn
    const fogMul = 1 - (weather.fog ?? 0) * 0.65 - rain * 0.25
    scene.fog.color.copy(colors.fog)
    scene.fog.near = viewDist * 1.15 * fogMul
    scene.fog.far = viewDist * (4.2 + (1 - state.night) * 0.8) * fogMul
    scene.background.copy(colors.fog)

    // Schatten: Lichtquelle über dem Fokus, Bereich nach Zoom, auf Texel gerastert
    const half = THREE.MathUtils.clamp(viewDist * 0.95, 28, 110)
    const cam = sun.shadow.camera
    cam.left = -half
    cam.right = half
    cam.top = half
    cam.bottom = -half
    cam.updateProjectionMatrix()
    const texel = (half * 2) / sun.shadow.mapSize.x
    const fx = Math.round(focus.x / texel) * texel
    const fz = Math.round(focus.z / texel) * texel
    sun.target.position.set(fx, 0, fz)
    sun.position.set(fx, 0, fz).addScaledVector(state.lightDir, 200)
    sun.target.updateMatrixWorld()
  }

  /** Echte Punktlichter den nächsten Lichtquellen zuweisen (einige Male pro Sekunde) */
  function assignLights(sources, focus) {
    const n = pool.length
    if (!n) return
    const night = state.night
    if (night < 0.05) {
      for (const l of pool) l.intensity = 0
      return
    }
    const best = []
    for (const s of sources) {
      const d = (s.x - focus.x) ** 2 + (s.z - focus.z) ** 2
      if (d > 70 * 70) continue
      if (best.length < n) best.push([d, s])
      else if (d < best[n - 1][0]) best[n - 1] = [d, s]
      else continue
      best.sort((p, q) => p[0] - q[0])
    }
    pool.forEach((l, k) => {
      const e = best[k]
      if (!e) {
        l.intensity = 0
        return
      }
      const s = e[1]
      l.position.set(s.x, s.y - 0.4, s.z)
      l.color.set(s.color)
      l.distance = s.range * 1.2
      l.intensity = night * s.i * (s.kind === 'neon' ? 3.2 : 14)
    })
  }

  function setShadows(on, size) {
    sun.castShadow = on
    if (size && sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
  }

  return {
    sun,
    hemi,
    sky,
    state,
    colors,
    exposure,
    env,
    update,
    assignLights,
    setPool,
    setShadows,
    get poolLights() {
      return pool
    },
    dispose() {
      env.dispose()
      for (const l of pool) scene.remove(l)
      scene.remove(sun, sun.target, hemi)
      sun.shadow.map?.dispose()
      scene.fog = null
    },
  }
}
