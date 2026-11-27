// Renderer: Szene, Himmel, Licht, Schatten, Umgebungsreflexionen und Postprocessing.
// Qualitätsstufen (meta/settings.js) steuern Auflösung, Schatten, Bloom, Ambient Occlusion (GTAO)
// und Kantenglättung (MSAA). Die Waffe in der Hand liegt in einer eigenen Szene, die nach der Welt
// mit geleertem Tiefenpuffer gezeichnet wird – so ragt sie nie in Wände.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { SHADOW_SIZES } from '../../meta/settings.js'
import { SunVolumePass, colorGradePass, createAirborneDust } from './atmosphere.js'

function skyMaterial(sky, sunDir) {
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
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunColor; uniform vec3 sunDir;
      float skyHash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float skyNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x),mix(skyHash(i+vec2(0,1)),skyHash(i+1.),f.x),f.y);
      }
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.4)) : mix(horizon, ground, clamp(-h * 4.0, 0.0, 1.0));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        vec2 cloudUV = d.xz / max(.08, h + .06) * vec2(1.4,3.2);
        float cloud = skyNoise(cloudUV) * .58 + skyNoise(cloudUV * 2.12) * .28 + skyNoise(cloudUV * 4.2) * .14;
        float veil = smoothstep(.46,.74,cloud) * smoothstep(.015,.19,h);
        col = mix(col, mix(vec3(.65,.76,.88),sunColor * 1.5,pow(s,6.)), veil * .5);
        col += sunColor * (smoothstep(.99980,.99992,s) * 4.5 + pow(s,190.) * .52 + pow(s,14.) * .22);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export function createRenderer(canvas, map, quality) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  const sky = map.sky
  scene.fog = new THREE.Fog(new THREE.Color(sky.horizon).lerp(new THREE.Color(sky.top), 0.35), 40, 120)
  scene.background = new THREE.Color(sky.horizon)

  const camera = new THREE.PerspectiveCamera(100, 1, 0.05, 300)
  camera.rotation.order = 'YXZ'
  scene.add(camera)

  // ---------- Himmel ----------
  const sunDir = new THREE.Vector3(map.sun.x, map.sun.y, map.sun.z).normalize()
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), skyMaterial(sky, sunDir))
  skyMesh.frustumCulled = false
  skyMesh.renderOrder = -1
  scene.add(skyMesh)

  // Umgebungslicht für PBR-Reflexionen aus dem Himmel
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial(sky, sunDir)))
  const envRT = pmrem.fromScene(envScene, 0.02)
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.7
  envScene.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()))
  pmrem.dispose()

  // ---------- Licht ----------
  const cx = map.world.width / 2
  const cz = map.world.depth / 2
  const hemi = new THREE.HemisphereLight(sky.top, sky.ground, 1.05)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(sky.sunColor, 3.0)
  const half = Math.hypot(cx, cz, map.world.height / 2) + 1
  sun.target.position.set(cx, map.world.height / 2, cz)
  sun.position.copy(sun.target.position).addScaledVector(sunDir, half + 5)
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 2 * half + 8 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.025
  scene.add(sun, sun.target)
  const fill = new THREE.DirectionalLight(0x8fb4ff, 0.35)
  fill.position.set(cx - sunDir.x * 40, 30, cz - sunDir.z * 40)
  fill.target = sun.target
  scene.add(fill)
  const dust = createAirborneDust(map.world, sun)
  scene.add(dust.mesh)
  const pointLights = map.lights.map((l) => {
    const p = new THREE.PointLight(l.color, l.intensity, l.distance, 1.6)
    p.position.set(l.x, l.y, l.z)
    scene.add(p)
    return p
  })

  // ---------- Waffe in der Hand (eigene Szene) ----------
  const viewScene = new THREE.Scene()
  viewScene.environment = envRT.texture
  viewScene.environmentIntensity = 0.7
  const viewCamera = new THREE.PerspectiveCamera(62, 1, 0.01, 10)
  viewScene.add(viewCamera)
  const viewKey = new THREE.DirectionalLight(sky.sunColor, 2.2)
  viewKey.position.set(-1, 2, 1)
  const viewFill = new THREE.HemisphereLight(sky.top, sky.ground, 0.9)
  const viewRim = new THREE.DirectionalLight(0xd1e0ee, 1.15)
  viewRim.position.set(1, 1, -1.5)
  viewScene.add(viewKey, viewFill, viewRim)

  // ---------- Postprocessing ----------
  let composer = null
  const viewRotation = new THREE.Quaternion()
  let q = quality
  let width = 1
  let height = 1

  function disposeComposer() {
    for (const pass of composer?.passes ?? []) pass.dispose()
    composer?.dispose()
    composer = null
  }

  function buildComposer() {
    disposeComposer()
    const shafts = q.volumetric && sun.castShadow
    if (!q.bloom && !q.ao && !q.aa && !shafts && !q.grade) return
    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: q.aa ? 4 : 0,
      depthTexture: shafts ? new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) : null,
    })
    composer = new EffectComposer(renderer, target)
    composer.addPass(new RenderPass(scene, camera))
    if (shafts) composer.addPass(new SunVolumePass(camera, sun, sunDir))
    if (q.ao) {
      const gtao = new GTAOPass(scene, camera, width, height)
      gtao.output = GTAOPass.OUTPUT.Default
      gtao.blendIntensity = 0.85
      gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 })
      composer.addPass(gtao)
    }
    const vp = new RenderPass(viewScene, viewCamera)
    vp.clear = false
    vp.clearDepth = true
    composer.addPass(vp)
    if (q.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.19, 0.3, 1.15)
      composer.addPass(bloom)
    }
    if (q.grade) composer.addPass(colorGradePass())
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
    // Materialien müssen bei an/aus neu kompiliert werden
    scene.traverse((o) => {
      if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true
    })
  }

  function setQuality(next) {
    q = { ...next }
    dust.mesh.visible = !!q.particles
    applyShadows()
    buildComposer()
    resize(width, height)
  }

  function resize(w, h) {
    width = Math.max(1, w)
    height = Math.max(1, h)
    const ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio ?? 1.5) * (q.renderScale ?? 1)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    camera.aspect = viewCamera.aspect = width / height
    camera.updateProjectionMatrix()
    viewCamera.updateProjectionMatrix()
    if (composer) {
      composer.setPixelRatio(ratio)
      composer.setSize(width, height)
    }
  }

  function render(dt = 1 / 60) {
    if (dust.mesh.visible) dust.update(dt, renderer.getPixelRatio())
    viewKey.position.copy(sunDir).applyQuaternion(viewRotation.copy(camera.quaternion).invert())
    const eye = camera.position
    const shade = sun.castShadow && map.world.raycast(eye.x, eye.y, eye.z, sunDir.x, sunDir.y, sunDir.z, half * 2)
    viewKey.intensity = THREE.MathUtils.damp(viewKey.intensity, shade ? 0.28 : 2.2, 12, dt)
    if (composer) {
      composer.render()
    } else {
      renderer.autoClear = true
      renderer.render(scene, camera)
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(viewScene, viewCamera)
      renderer.autoClear = true
    }
  }

  setQuality(quality)

  return {
    renderer,
    scene,
    camera,
    viewScene,
    viewCamera,
    sun,
    setQuality,
    resize,
    render,
    get info() {
      return renderer.info
    },
    dispose() {
      disposeComposer()
      dust.dispose()
      envRT.dispose()
      skyMesh.geometry.dispose()
      skyMesh.material.dispose()
      sun.shadow.map?.dispose()
      for (const p of pointLights) p.dispose?.()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
