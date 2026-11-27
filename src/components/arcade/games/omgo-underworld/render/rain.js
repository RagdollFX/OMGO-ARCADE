// Regen: Tropfen als dünne, gestreckte Quads in einem Kasten um den Fokus, komplett im Vertex-Shader bewegt
// (kein CPU-Aufwand pro Tropfen), dazu kurze Spritzer am Boden. Ein Draw Call je Effekt. Stärke = uRain.
import * as THREE from 'three'

const BOX = { w: 70, h: 34 }

const DROP_VERT = /* glsl */ `
attribute vec4 aSeed; // x, z, Phase, Länge
uniform float uTime;
uniform float uRain;
uniform vec3 uFocus;
uniform vec3 uCam;
varying float vA;
void main() {
  float h = ${BOX.h.toFixed(1)};
  float w = ${BOX.w.toFixed(1)};
  vec3 base = vec3(aSeed.x * w, 0.0, aSeed.y * w);
  // Kasten wandert mit dem Fokus (Tropfen bleiben in Weltkoordinaten stehen)
  base.xz = uFocus.xz + mod(base.xz - uFocus.xz + w * 0.5, w) - w * 0.5;
  float y = mod(aSeed.z * h - uTime * 21.0, h);
  vec3 p = base + vec3(-0.18 * y * 0.08, y, -0.12 * y * 0.08);
  // Breite quer zur Kamera
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), uCam - p));
  p += side * position.x * 0.025 + vec3(0.0, position.y * aSeed.w, 0.0);
  vA = step(fract(aSeed.x * 91.7 + aSeed.y * 13.3), uRain) * smoothstep(0.0, 2.0, y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`
const DROP_FRAG = /* glsl */ `
uniform vec3 uTint;
varying float vA;
void main() {
  if (vA < 0.01) discard;
  gl_FragColor = vec4(uTint, 0.32 * vA);
}`

const SPLASH_VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime;
uniform float uRain;
uniform vec3 uFocus;
varying float vA;
varying vec2 vP;
void main() {
  float w = 44.0;
  vec2 xz = uFocus.xz + mod(aSeed.xy * w - uFocus.xz + w * 0.5, w) - w * 0.5;
  float t = fract(uTime * 1.6 + aSeed.z);
  float r = 0.05 + t * 0.22;
  vA = (1.0 - t) * step(fract(aSeed.x * 47.1), uRain);
  vP = position.xz;
  vec3 p = vec3(xz.x, 0.14, xz.y) + vec3(position.x * r, 0.0, position.z * r);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`
const SPLASH_FRAG = /* glsl */ `
uniform vec3 uTint;
varying float vA;
varying vec2 vP;
void main() {
  float d = length(vP);
  float ring = smoothstep(0.35, 0.5, d) * (1.0 - smoothstep(0.5, 0.62, d));
  if (vA * ring < 0.01) discard;
  gl_FragColor = vec4(uTint, 0.45 * vA * ring);
}`

export function createRain(scene, count = 3200) {
  const uniforms = {
    uTime: { value: 0 },
    uRain: { value: 0 },
    uFocus: { value: new THREE.Vector3() },
    uCam: { value: new THREE.Vector3() },
    uTint: { value: new THREE.Color('#b8c6d6') },
  }
  // Tropfen
  const drop = new THREE.InstancedBufferGeometry()
  drop.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
  )
  drop.setIndex([0, 1, 2, 0, 2, 3])
  const seeds = new Float32Array(count * 4)
  for (let k = 0; k < count; k++)
    seeds.set([Math.random(), Math.random(), Math.random(), 0.5 + Math.random() * 0.5], k * 4)
  drop.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
  drop.instanceCount = count
  const dropMat = new THREE.ShaderMaterial({
    vertexShader: DROP_VERT,
    fragmentShader: DROP_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const drops = new THREE.Mesh(drop, dropMat)
  drops.frustumCulled = false
  drops.renderOrder = 3
  scene.add(drops)
  // Spritzer
  const sp = new THREE.InstancedBufferGeometry()
  sp.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3),
  )
  sp.setIndex([0, 2, 1, 0, 3, 2])
  const n2 = 900
  const s2 = new Float32Array(n2 * 3)
  for (let k = 0; k < n2; k++) s2.set([Math.random(), Math.random(), Math.random()], k * 3)
  sp.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s2, 3))
  sp.instanceCount = n2
  const spMat = new THREE.ShaderMaterial({
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const splashes = new THREE.Mesh(sp, spMat)
  splashes.frustumCulled = false
  splashes.renderOrder = 3
  scene.add(splashes)

  function update(time, rain, focus, camera, night, visible = true) {
    uniforms.uTime.value = time
    uniforms.uRain.value = rain
    uniforms.uFocus.value.set(focus.x, 0, focus.z)
    uniforms.uCam.value.copy(camera.position)
    uniforms.uTint.value.setRGB(0.72 - night * 0.35, 0.78 - night * 0.35, 0.86 - night * 0.3)
    drops.visible = splashes.visible = visible && rain > 0.02
  }

  return {
    update,
    dispose() {
      scene.remove(drops, splashes)
      drop.dispose()
      sp.dispose()
      dropMat.dispose()
      spMat.dispose()
    },
  }
}
