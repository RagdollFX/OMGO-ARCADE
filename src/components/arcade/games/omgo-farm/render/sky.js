// Himmel und Licht im Tageslauf: Hintergrundverlauf mit Sternen, Sonne/Mond (gerichtetes Licht mit weichen
// Schatten), Himmelslicht und Wettereinfluss. Die Farben kommen aus Stützpunkten über den Tag und werden
// weich interpoliert – warme Morgen, helle Mittage, orange Sonnenuntergänge, bläuliche Nächte.
import * as THREE from 'three'

// Stunde → Stimmung. top/bottom: Hintergrund, sun: Licht + Stärke, sky/ground: Himmelslicht, night 0…1
const KEYS = [
  {
    h: 0,
    top: '#121a38',
    bottom: '#27305a',
    sun: '#a9bcff',
    si: 0.8,
    sky: '#6577c4',
    ground: '#2b2b4a',
    hi: 0.78,
    night: 1,
  },
  {
    h: 4.8,
    top: '#161e40',
    bottom: '#2c3463',
    sun: '#a9bcff',
    si: 0.8,
    sky: '#6577c4',
    ground: '#2b2b4a',
    hi: 0.78,
    night: 1,
  },
  {
    h: 6,
    top: '#5d6db8',
    bottom: '#f7b89c',
    sun: '#ffb27a',
    si: 1.25,
    sky: '#ffd9c2',
    ground: '#6a5a7a',
    hi: 0.8,
    night: 0.3,
  },
  {
    h: 7.5,
    top: '#86b9ea',
    bottom: '#fde0c0',
    sun: '#ffd9a8',
    si: 2.3,
    sky: '#fff0dc',
    ground: '#7d856a',
    hi: 0.95,
    night: 0,
  },
  {
    h: 12,
    top: '#86c8f5',
    bottom: '#e4f5ff',
    sun: '#fff6ea',
    si: 2.75,
    sky: '#ffffff',
    ground: '#8a9a74',
    hi: 1.0,
    night: 0,
  },
  {
    h: 16,
    top: '#8cc0ee',
    bottom: '#ffe8cf',
    sun: '#ffe4b8',
    si: 2.5,
    sky: '#fff3e2',
    ground: '#8a8a6e',
    hi: 0.97,
    night: 0,
  },
  {
    h: 18.4,
    top: '#7c84cf',
    bottom: '#ffae7c',
    sun: '#ff9a5c',
    si: 1.85,
    sky: '#ffc9a8',
    ground: '#6e5270',
    hi: 0.86,
    night: 0.1,
  },
  {
    h: 19.6,
    top: '#454a8c',
    bottom: '#d97f86',
    sun: '#e48a8a',
    si: 0.95,
    sky: '#a88ab8',
    ground: '#45365a',
    hi: 0.7,
    night: 0.55,
  },
  {
    h: 21,
    top: '#1a2246',
    bottom: '#33396c',
    sun: '#a9bcff',
    si: 0.8,
    sky: '#6a7cc8',
    ground: '#2d2d4c',
    hi: 0.8,
    night: 1,
  },
  {
    h: 24,
    top: '#121a38',
    bottom: '#27305a',
    sun: '#a9bcff',
    si: 0.8,
    sky: '#6577c4',
    ground: '#2b2b4a',
    hi: 0.78,
    night: 1,
  },
]
for (const k of KEYS)
  for (const p of ['top', 'bottom', 'sun', 'sky', 'ground']) k[p] = new THREE.Color(k[p])

const RAIN = {
  top: new THREE.Color('#7d8aa3'),
  bottom: new THREE.Color('#aab4c4'),
  sun: new THREE.Color('#d9e2f0'),
}
const CLOUD = { top: new THREE.Color('#a9c0dc'), bottom: new THREE.Color('#e3e9f0') }

const BG_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`
const BG_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBottom;
uniform float uNight;
uniform float uTime;
uniform vec2 uRes;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  float t = smoothstep(0.0, 1.0, vUv.y);
  vec3 col = mix(uBottom, uTop, t);
  // Sterne (gerastert, funkeln leicht)
  vec2 cell = floor(gl_FragCoord.xy / 3.0);
  float h = hash(cell);
  float star = step(0.9965, h) * (0.6 + 0.4 * sin(uTime * (1.5 + h * 3.0) + h * 40.0));
  col += vec3(0.95, 0.93, 1.0) * star * uNight * smoothstep(0.15, 0.7, vUv.y);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

const lerpKey = (hour) => {
  let a = KEYS[0]
  let b = KEYS[KEYS.length - 1]
  for (let i = 0; i < KEYS.length - 1; i++) {
    if (hour >= KEYS[i].h && hour <= KEYS[i + 1].h) {
      a = KEYS[i]
      b = KEYS[i + 1]
      break
    }
  }
  const t = b.h > a.h ? (hour - a.h) / (b.h - a.h) : 0
  const s = t * t * (3 - 2 * t)
  return { a, b, s }
}

export function createSky(scene, { shadows = true, shadowSize = 2048 } = {}) {
  const bgUniforms = {
    uTop: { value: new THREE.Color() },
    uBottom: { value: new THREE.Color() },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  }
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      uniforms: bgUniforms,
      depthWrite: false,
      depthTest: false,
    }),
  )
  bg.frustumCulled = false
  bg.renderOrder = -100
  scene.add(bg)

  const hemi = new THREE.HemisphereLight('#ffffff', '#8a9a74', 1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#ffffff', 2.5)
  sun.castShadow = shadows
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.025
  sun.shadow.radius = 3
  sun.shadow.camera.near = 0.5
  sun.shadow.camera.far = 80
  scene.add(sun, sun.target)

  const state = {
    sunColor: new THREE.Color(),
    lightTint: new THREE.Color(),
    night: 0,
    cloud: 0,
    rain: 0,
    sunDir: new THREE.Vector3(0, 1, 0),
    hour: 12,
  }
  const tmpA = new THREE.Color()
  const tmpB = new THREE.Color()
  const sunDir = new THREE.Vector3()

  /**
   * hour: Tageszeit (Stunden, 0…26), weather: { cloud, rain } 0…1 (bereits weich überblendet),
   * focus: Kameraziel (Schattenbereich folgt), viewSize: sichtbarer Bereich (Schattenkamera)
   */
  function update(hour, weather, focus, viewSize, time) {
    const h = hour % 24
    const { a, b, s } = lerpKey(h)
    const night = a.night + (b.night - a.night) * s
    state.night = night
    state.cloud = weather.cloud
    state.rain = weather.rain
    const dim = 1 - weather.cloud * 0.35 - weather.rain * 0.4

    tmpA.copy(a.top).lerp(b.top, s)
    tmpA
      .lerp(RAIN.top, weather.rain * (1 - night * 0.6) * 0.8)
      .lerp(CLOUD.top, weather.cloud * (1 - night) * 0.45)
    if (weather.rain) tmpA.multiplyScalar(1 - weather.rain * night * 0.3)
    bgUniforms.uTop.value.copy(tmpA)
    tmpB.copy(a.bottom).lerp(b.bottom, s)
    tmpB
      .lerp(RAIN.bottom, weather.rain * (1 - night * 0.6) * 0.75)
      .lerp(CLOUD.bottom, weather.cloud * (1 - night) * 0.4)
    if (weather.rain) tmpB.multiplyScalar(1 - weather.rain * night * 0.3)
    bgUniforms.uBottom.value.copy(tmpB)
    bgUniforms.uNight.value = night * (1 - weather.rain * 0.85 - weather.cloud * 0.5)
    bgUniforms.uTime.value = time

    sun.color
      .copy(a.sun)
      .lerp(b.sun, s)
      .lerp(RAIN.sun, weather.rain * 0.6)
    sun.intensity = (a.si + (b.si - a.si) * s) * dim
    hemi.color.copy(a.sky).lerp(b.sky, s)
    hemi.groundColor.copy(a.ground).lerp(b.ground, s)
    hemi.intensity =
      (a.hi + (b.hi - a.hi) * s) * (1 - weather.rain * 0.12) +
      weather.cloud * 0.12 +
      weather.rain * 0.15
    state.sunColor.copy(sun.color)

    // Sonnenbahn: morgens von hinten-rechts, mittags von vorne oben, abends von links; nachts Mond
    const dayT = THREE.MathUtils.clamp((h - 6) / (20 - 6), 0, 1)
    let az
    let el
    if (h >= 5.5 && h <= 20.3) {
      az = THREE.MathUtils.lerp(-0.9, 2.5, dayT)
      el = 0.16 + Math.sin(dayT * Math.PI) * 0.95
    } else {
      az = 1.2
      el = 0.95
    }
    sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize()
    state.sunDir.copy(sunDir)
    state.hour = h
    // Schattenkamera folgt dem sichtbaren Bereich, in Texelschritten (kein Flimmern)
    const size = viewSize * 0.75 + 4
    const cam = sun.shadow.camera
    if (cam.right !== size) {
      cam.left = -size
      cam.right = size
      cam.top = size
      cam.bottom = -size
      cam.updateProjectionMatrix()
    }
    const texel = (size * 2) / sun.shadow.mapSize.x
    const fx = Math.round(focus.x / texel) * texel
    const fz = Math.round(focus.z / texel) * texel
    sun.target.position.set(fx, 0, fz)
    sun.position.set(fx + sunDir.x * 40, sunDir.y * 40, fz + sunDir.z * 40)
    sun.shadow.intensity =
      THREE.MathUtils.clamp(1 - weather.rain * 0.55 - weather.cloud * 0.3, 0.25, 1) *
      (night > 0.5 ? 0.7 : 1)

    // Gesamttönung für Wasser und Effekte
    state.lightTint
      .copy(hemi.color)
      .multiplyScalar(0.55)
      .add(tmpA.copy(sun.color).multiplyScalar(sun.intensity * 0.18))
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
    update,
    state,
    sun,
    hemi,
    colors: { top: bgUniforms.uTop.value, bottom: bgUniforms.uBottom.value },
    setShadows,
    setResolution: (w, h) => bgUniforms.uRes.value.set(w, h),
    dispose() {
      bg.geometry.dispose()
      bg.material.dispose()
      sun.shadow.map?.dispose()
      scene.remove(bg, hemi, sun, sun.target)
    },
  }
}
