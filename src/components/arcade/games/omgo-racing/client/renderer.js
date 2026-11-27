// Renderer: Szene, Himmel, Umgebungslicht (PBR-Reflexionen), Sonne mit Schatten (folgt dem Spieler),
// Tone Mapping und Postprocessing (Bloom, Ambient Occlusion, MSAA) nach Qualitätsstufe.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { SHADOW_SIZES } from '../meta/settings.js'
import { createAirParticles, SunHazePass } from './atmosphere.js'
import { LensDepthPass, RacingLensPass } from './cameraOptics.js'

class RacingAOPass extends GTAOPass {
  overrideVisibility() {
    super.overrideVisibility()
    this.scene.traverseVisible(object => {
      if (object.material?.depthWrite === false || object.isSprite) object.visible = false
    })
  }
  dispose() {
    super.dispose()
    this.gtaoMaterial.dispose()
    this.blendMaterial.dispose()
  }
}

function skyMaterial(sky, sunDir, night) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(sky.top) },
      horizon: { value: new THREE.Color(sky.horizon) },
      ground: { value: new THREE.Color(sky.ground) },
      sunColor: { value: new THREE.Color(sky.sunColor) },
      sunDir: { value: sunDir.clone() },
      night: { value: night ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunColor; uniform vec3 sunDir; uniform float night;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float gradient = pow(clamp(h / mix(.58, .9, night), 0., 1.), .54);
        vec3 col = h > 0.0 ? mix(horizon, top, gradient) : mix(horizon, ground, clamp(-h * 5.0, 0.0, 1.0));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        if (night > 0.5) {
          // Sterne (Voxel-Pixel) und ein großer Mond
          vec3 cell = floor(d * 220.0);
          float st = step(0.9965, hash(cell)) * smoothstep(0.05, 0.4, h);
          col += vec3(st) * 0.9;
          col += sunColor * (smoothstep(0.9986, 0.9990, s) * 1.6 + pow(s, 60.0) * 0.25);
        } else {
          col += sunColor * (smoothstep(0.9993, 0.9996, s) * 5.0 + pow(s, 120.0) * 0.6 + pow(s, 9.0) * 0.18);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export function createRenderer(canvas, theme, quality) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = theme.exposure ?? 1
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far)
  scene.background = new THREE.Color(theme.sky.horizon)
  const camera = new THREE.PerspectiveCamera(70, 1, 0.15, 3000)

  const sunDir = new THREE.Vector3(theme.sun.x, theme.sun.y, theme.sun.z).normalize()
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), skyMaterial(theme.sky, sunDir, theme.night))
  sky.frustumCulled = false
  sky.renderOrder = -1
  scene.add(sky)
  const air = createAirParticles(theme)
  scene.add(air.points)

  // Umgebungslicht aus dem Himmel für PBR-Reflexionen
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial(theme.sky, sunDir, theme.night)))
  const envRT = pmrem.fromScene(envScene, 0.03)
  scene.environment = envRT.texture
  scene.environmentIntensity = theme.night ? 0.9 : 0.75
  envScene.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()))
  pmrem.dispose()

  const hemi = new THREE.HemisphereLight(theme.night ? '#b3c8ff' : '#d1e6ff', theme.night ? '#875c96' : theme.sky.ground, theme.night ? 0.78 : 0.72)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(theme.sky.sunColor, theme.night ? 0.6 : theme.dusk ? 2.6 : 3)
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.03
  scene.add(sun, sun.target)
  const SHADOW_HALF = 85
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 400 })
  sun.shadow.camera.updateProjectionMatrix()

  let composer = null
  let bloomPass = null
  let q = { ...quality }
  let width = 1
  let height = 1
  let scale = 1

  function disposeComposer() {
    for (const pass of composer?.passes ?? []) pass.dispose?.()
    composer?.dispose()
    composer = null
    bloomPass = null
  }

  function buildComposer() {
    disposeComposer()
    if (!q.post) return
    const shafts = sun.castShadow
    const optics = q.motionBlur || q.depthOfField || q.lensEffects
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q.aa ? 4 : 0 })
    composer = new EffectComposer(renderer, target)
    // EffectComposer clones its targets. Use independent depth sources so the
    // sampled image can never alias the active framebuffer on non-MSAA presets.
    if (shafts || optics) for (const buffer of [composer.readBuffer, composer.writeBuffer]) {
      buffer.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
    }
    composer.addPass(new RenderPass(scene, camera))
    const depth = optics ? new LensDepthPass(camera) : null
    if (depth) composer.addPass(depth)
    if (shafts) composer.addPass(new SunHazePass(camera, sun, sunDir, theme, q.ao ? 30 : q.detail >= 1 ? 20 : 12))
    if (q.ao) {
      const gtao = new RacingAOPass(scene, camera, width, height)
      gtao.output = GTAOPass.OUTPUT.Default
      gtao.blendIntensity = 0.75
      gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 1.5, scale: 1, samples: 10 })
      composer.addPass(gtao)
    }
    if (q.bloom) {
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), theme.night ? 0.43 : 0.27, 0.32, theme.night ? 0.94 : 1.02)
      composer.addPass(bloomPass)
    }
    if (depth) composer.addPass(new RacingLensPass(camera, sunDir, depth.target.texture, q))
    composer.addPass(new OutputPass())
  }

  function applyShadows() {
    const size = SHADOW_SIZES[q.shadows] ?? 0
    renderer.shadowMap.enabled = size > 0
    sun.castShadow = size > 0
    if (size > 0 && sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }
    renderer.shadowMap.needsUpdate = true
    scene.traverse((o) => {
      if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true
    })
  }

  function setQuality(next) {
    q = { ...next }
    applyShadows()
    buildComposer()
    resize(width, height)
  }

  function resize(w, h) {
    width = Math.max(1, w)
    height = Math.max(1, h)
    const ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio ?? 1.5) * (q.renderScale ?? 1) * scale
    renderer.setPixelRatio(ratio)
    air.setQuality(q.particles ?? 1, ratio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (composer) {
      composer.setPixelRatio(ratio)
      composer.setSize(width, height)
    }
  }

  /** Sonne und Schattenkamera folgen dem Fokus (lokales Kart) – scharfe Schatten im sichtbaren Bereich. */
  function follow(x, y, z) {
    const snap = 2
    const fx = Math.round(x / snap) * snap
    const fz = Math.round(z / snap) * snap
    sun.target.position.set(fx, y, fz)
    sun.position.set(fx + sunDir.x * 200, y + sunDir.y * 200, fz + sunDir.z * 200)
    sun.target.updateMatrixWorld()
    sky.position.copy(camera.position)
  }

  function render(time = 0) {
    air.update(time)
    if (composer) composer.render()
    else renderer.render(scene, camera)
  }

  setQuality(quality)

  return {
    renderer, scene, camera, sun,
    setQuality, resize, render, follow,
    /** Adaptive Auflösung (0.55 … 1) */
    setDynamicScale(s) {
      if (Math.abs(s - scale) < 0.02) return
      scale = s
      resize(width, height)
    },
    get dynamicScale() {
      return scale
    },
    dispose() {
      disposeComposer()
      air.dispose()
      envRT.dispose()
      sky.geometry.dispose()
      sky.material.dispose()
      sun.shadow.map?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
