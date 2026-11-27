// Umgebungs-Map für PBR-Reflexionen: eine kleine Himmelskugel (Verlauf Himmel → Horizont → Wiesen-Abglanz
// plus weiche Sonnenscheibe) wird regelmäßig in eine Cube-Map gerendert. three.js filtert sie automatisch
// (PMREM) für alle Rauheitsstufen – glänzende Flächen (Metall, Glas, nasse Wege, Pfützen) spiegeln so den
// aktuellen Himmel samt Morgenrot und Nacht.
import * as THREE from 'three'

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = d.y > 0.0
    ? mix(uHorizon, uTop, pow(smoothstep(0.0, 1.0, d.y), 0.6))
    : mix(uHorizon, uGround, smoothstep(0.0, 0.25, -d.y));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(s, 900.0) * 30.0 + pow(s, 24.0) * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`

export function createEnvironment(renderer, scene) {
  const envScene = new THREE.Scene()
  const uniforms = {
    uTop: { value: new THREE.Color('#86c8f5') },
    uHorizon: { value: new THREE.Color('#e4f5ff') },
    uGround: { value: new THREE.Color('#6f8f55') },
    uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.4) },
    uSunColor: { value: new THREE.Color('#ffffff') },
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  )
  envScene.add(dome)
  const target = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType })
  const cubeCamera = new THREE.CubeCamera(0.1, 50, target)
  scene.environment = target.texture
  scene.environmentIntensity = 0.55

  let timer = 0
  const ground = new THREE.Color()

  /** sky: render/sky.js-Zustand; alle ~0,8 s neu rendern (Himmel ändert sich langsam) */
  function update(dt, sky, force = false) {
    timer -= dt
    if (timer > 0 && !force) return
    timer = 0.8
    uniforms.uTop.value.copy(sky.colors.top)
    uniforms.uHorizon.value.copy(sky.colors.bottom)
    ground.copy(sky.hemi.groundColor).multiplyScalar(0.8)
    uniforms.uGround.value.copy(ground)
    uniforms.uSunDir.value.copy(sky.state.sunDir)
    uniforms.uSunColor.value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.6)
    // Nachts: Mond schwächer, Reflexionen dunkler
    scene.environmentIntensity = 0.55 - sky.state.night * 0.3
    cubeCamera.update(renderer, envScene)
    target.texture.needsPMREMUpdate = true
  }

  return {
    update,
    dispose() {
      if (scene.environment === target.texture) scene.environment = null
      target.dispose()
      dome.geometry.dispose()
      dome.material.dispose()
    },
  }
}
