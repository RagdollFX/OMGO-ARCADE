// Nachbearbeitung (EffectComposer) für die Qualitätsstufen Mittel bis Ultra:
//
//   RenderPass        Szene in einen HDR-Puffer (HalfFloat, MSAA) mit Tiefentextur
//   AtmospherePass    • Umgebungsverdeckung aus der Tiefe (Normalen aus Tiefenableitungen – berücksichtigt den
//                       Kamera-Durchblick, anders als ein eigener Normalen-Pass)
//                     • volumetrischer Bodennebel per Raymarching: Lichtstrahlen aus der Schattenkarte der Sonne
//                       (Gassen und Hochhäuser werfen sichtbare Schattenbahnen), Lichthöfe um Laternen und Neon
//   UnrealBloomPass   kontrolliertes Leuchten (Neon, Scheinwerfer, Fenster), nachts stärker
//   FinishPass        Farbabstimmung (Tageszeit, Wetter), leichte chromatische Aberration, Vignette, Filmkorn
//   OutputPass        ACES-Tone-Mapping + sRGB
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

export const MAX_FOG_LIGHTS = 8

const ATMO_FRAG = /* glsl */ `
#include <packing>
#define MAX_STEPS 40
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tShadow;
uniform float uHasShadow;
uniform mat4 uShadowMatrix;
uniform mat4 uInvProj;
uniform mat4 uProj;
uniform mat4 uCamWorld;
uniform mat4 uView;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uDensity;
uniform float uHeight;
uniform float uTop;
uniform float uTime;
uniform int uSteps;
uniform int uAO;
uniform float uAOStrength;
uniform vec2 uRes;
uniform vec4 uLights[${MAX_FOG_LIGHTS}];
uniform vec3 uLightColors[${MAX_FOG_LIGHTS}];
uniform float uFrame;
varying vec2 vUv;

vec3 viewAt(vec2 uv, float depth) {
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y);
}
float sunVisible(vec3 p) {
  if (uHasShadow < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(p, 1.0);
  sc.xyz /= sc.w;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  return step(sc.z - 0.003, unpackRGBAToDepth(texture2D(tShadow, sc.xy)));
}

void main() {
  vec4 scene = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).x;
  bool sky = depth >= 0.99999;
  vec3 col = scene.rgb;
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618);

  // ---------- Umgebungsverdeckung aus der Tiefe ----------
  if (uAO > 0 && !sky) {
    vec3 P = viewAt(vUv, depth);
    vec3 N = normalize(cross(dFdx(P), dFdy(P)));
    if (dot(N, P) > 0.0) N = -N; // zur Kamera hin
    float radius = 0.85;
    float occ = 0.0;
    float rot = dither * 6.2831;
    for (int k = 0; k < 12; k++) {
      if (k >= uAO) break;
      float fk = float(k) + 0.5;
      float a = fk * 2.39996 + rot;
      float r = sqrt(fk / float(uAO)) * radius;
      vec3 dir = normalize(vec3(cos(a), sin(a), 0.6));
      // Halbkugel um die Normale
      vec3 t = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      vec3 b = cross(N, t);
      vec3 S = P + (t * dir.x + b * dir.y + N * dir.z) * r;
      vec4 sp = uProj * vec4(S, 1.0);
      vec2 suv = sp.xy / sp.w * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sd = texture2D(tDepth, suv).x;
      vec3 Q = viewAt(suv, sd);
      float range = smoothstep(0.0, 1.0, radius / max(abs(P.z - Q.z), 0.001));
      occ += (Q.z >= S.z + 0.02 ? 1.0 : 0.0) * range;
    }
    occ /= float(uAO);
    col *= 1.0 - occ * uAOStrength;
  }

  // ---------- Volumetrischer Nebel und Lichthöfe ----------
  vec3 p0 = (uCamWorld * vec4(viewAt(vUv, 0.0), 1.0)).xyz;
  vec3 p1 = (uCamWorld * vec4(viewAt(vUv, sky ? 0.9999 : depth), 1.0)).xyz;
  vec3 dir = p1 - p0;
  if (uDensity <= 0.0001 || uSteps <= 0 || dir.y >= 0.0) {
    gl_FragColor = vec4(col, scene.a);
    return;
  }
  float tTop = clamp((uTop - p0.y) / dir.y, 0.0, 1.0);
  float tEnd = sky ? clamp((-0.5 - p0.y) / dir.y, 0.0, 1.0) : 1.0;
  if (tEnd <= tTop) {
    gl_FragColor = vec4(col, scene.a);
    return;
  }
  float len = length(dir) * (tEnd - tTop);
  float stepT = (tEnd - tTop) / float(uSteps);
  float stepLen = len / float(uSteps);
  float trans = 1.0;
  vec3 fog = vec3(0.0);
  for (int k = 0; k < MAX_STEPS; k++) {
    if (k >= uSteps) break;
    float t = tTop + (float(k) + dither) * stepT;
    vec3 p = p0 + dir * t;
    float h = max(p.y, 0.0);
    float n = vnoise(p.xz * 0.06 + vec2(uTime * 0.03, uTime * 0.012)) * 0.6 + vnoise(p.xz * 0.21 - uTime * 0.05) * 0.4;
    float dens = uDensity * exp(-h / uHeight) * (0.45 + 1.0 * n);
    if (dens < 0.00005) continue;
    vec3 scatter = uSunColor * sunVisible(p) + uAmbient;
    for (int l = 0; l < ${MAX_FOG_LIGHTS}; l++) {
      vec4 L = uLights[l];
      if (L.w <= 0.0) continue;
      vec3 d = p - L.xyz;
      scatter += uLightColors[l] * L.w / (1.0 + dot(d, d) * 0.35);
    }
    float a = 1.0 - exp(-dens * stepLen);
    fog += trans * a * scatter;
    trans *= 1.0 - a;
    if (trans < 0.03) break;
  }
  gl_FragColor = vec4(col * trans + fog, scene.a);
}`

class AtmospherePass extends Pass {
  constructor() {
    super()
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tShadow: { value: null },
      uHasShadow: { value: 0 },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uInvProj: { value: new THREE.Matrix4() },
      uProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uView: { value: new THREE.Matrix4() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uAmbient: { value: new THREE.Color() },
      uDensity: { value: 0 },
      uHeight: { value: 8 },
      uTop: { value: 40 },
      uTime: { value: 0 },
      uSteps: { value: 16 },
      uAO: { value: 0 },
      uAOStrength: { value: 0.55 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uLights: { value: Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4()) },
      uLightColors: { value: Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Color()) },
      uFrame: { value: 0 },
    }
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FS_VERT,
      fragmentShader: ATMO_FRAG,
      depthTest: false,
      depthWrite: false,
    })
    this.quad = new FullScreenQuad(this.material)
  }
  setSize(w, h) {
    this.uniforms.uRes.value.set(w, h)
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture
    this.uniforms.tDepth.value = readBuffer.depthTexture
    this.uniforms.uFrame.value = (this.uniforms.uFrame.value + 1) % 64
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }
  dispose() {
    this.material.dispose()
    this.quad.dispose()
  }
}

const FINISH_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime;
uniform float uSat;
uniform vec3 uTint;
uniform vec3 uLift;
uniform float uContrast;
uniform float uVignette;
uniform float uGrain;
uniform float uCA;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 px = 1.0 / uRes;
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  vec2 fromC = vUv - 0.5;
  float e = dot(fromC, fromC);
  if (uCA > 0.0) {
    vec2 off = fromC * e * uCA * px * 60.0;
    col.r = mix(col.r, texture2D(tDiffuse, vUv + off).r, 0.85);
    col.b = mix(col.b, texture2D(tDiffuse, vUv - off).b, 0.85);
  }
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSat) * uTint;
  // Teal & Orange: Schatten leicht kühl, Lichter warm (filmische Abstimmung)
  float shadowW = 1.0 - smoothstep(0.0, 0.35, luma);
  col += uLift * shadowW * 0.06;
  col = 0.18 * pow(max(col / 0.18, 0.0), vec3(uContrast));
  col *= mix(1.0, smoothstep(0.95, 0.2, e * 2.1), uVignette);
  float g = hash(vUv * uRes + fract(uTime) * 100.0) - 0.5;
  col += g * uGrain * (luma + 0.03);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`

class FinishPass extends Pass {
  constructor() {
    super()
    this.uniforms = {
      tDiffuse: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uSat: { value: 1.05 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uLift: { value: new THREE.Color('#2a5a7a') },
      uContrast: { value: 1.06 },
      uVignette: { value: 0.35 },
      uGrain: { value: 0.025 },
      uCA: { value: 0.06 },
    }
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FS_VERT,
      fragmentShader: FINISH_FRAG,
      depthTest: false,
      depthWrite: false,
    })
    this.quad = new FullScreenQuad(this.material)
  }
  setSize(w, h) {
    this.uniforms.uRes.value.set(w, h)
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }
  dispose() {
    this.material.dispose()
    this.quad.dispose()
  }
}

/**
 * Pipeline anlegen. q: Qualitätsstufe { samples, bloom, steps, ao }
 */
export function createPost(renderer, scene, camera, q) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: q.samples,
  })
  target.depthTexture = new THREE.DepthTexture(size.x, size.y)
  target.depthTexture.type = THREE.UnsignedIntType
  const composer = new EffectComposer(renderer, target)
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y)
  composer.renderTarget2.depthTexture.type = THREE.UnsignedIntType

  const atmo = q.steps || q.ao ? new AtmospherePass() : null
  if (atmo) {
    atmo.uniforms.uSteps.value = q.steps
    atmo.uniforms.uAO.value = q.ao
  }
  const bloom = q.bloom
    ? new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.4, 0.5, 0.92)
    : null
  const finish = new FinishPass()
  composer.addPass(new RenderPass(scene, camera))
  if (atmo) composer.addPass(atmo)
  if (bloom) composer.addPass(bloom)
  composer.addPass(finish)
  composer.addPass(new OutputPass())

  const tmp = new THREE.Color()

  /** f: { lighting, weather, time, lights: [{ x, y, z, color, w }] } */
  function update(f) {
    const L = f.lighting
    const night = L.state.night
    const rain = f.weather.rain ?? 0
    const fogW = f.weather.fog ?? 0
    if (atmo) {
      const u = atmo.uniforms
      // Dichte: Morgendunst, nächtlicher Bodennebel zwischen den Häusern, Wetter
      const hour = L.state.hour
      const morning = Math.max(0, 1 - Math.abs(hour - 6.8) / 2.2)
      u.uDensity.value =
        0.0035 + morning * 0.006 + night * 0.004 + rain * 0.006 + fogW * 0.02 + L.state.dusk * 0.003
      u.uHeight.value = 6 + night * 4 + fogW * 8
      u.uTop.value = 46
      u.uTime.value = f.time
      u.uSunDir.value.copy(L.state.lightDir)
      u.uSunColor.value
        .copy(L.sun.color)
        .multiplyScalar(L.sun.intensity * (0.35 + L.state.dusk * 0.5))
      u.uAmbient.value
        .copy(L.hemi.color)
        .multiplyScalar(L.hemi.intensity * 0.22)
        .lerp(tmp.copy(L.colors.fog).multiplyScalar(0.6), 0.5)
      const sh = L.sun.shadow
      u.uHasShadow.value = L.sun.castShadow && sh.map ? 1 : 0
      u.tShadow.value = sh.map?.texture ?? null
      u.uShadowMatrix.value.copy(sh.matrix)
      u.uInvProj.value.copy(camera.projectionMatrixInverse)
      u.uProj.value.copy(camera.projectionMatrix)
      u.uCamWorld.value.copy(camera.matrixWorld)
      u.uView.value.copy(camera.matrixWorldInverse)
      for (let k = 0; k < MAX_FOG_LIGHTS; k++) {
        const l = f.lights[k]
        if (l && night > 0.05) {
          u.uLights.value[k].set(l.x, l.y, l.z, night * l.w)
          u.uLightColors.value[k].copy(l.color)
        } else u.uLights.value[k].set(0, 0, 0, 0)
      }
    }
    const fu = finish.uniforms
    fu.uTime.value = f.time
    const golden = L.state.dusk
    fu.uTint.value.setRGB(
      1 + golden * 0.07 - night * 0.04,
      1 + golden * 0.01 - night * 0.01,
      1 - golden * 0.08 + night * 0.07,
    )
    fu.uSat.value = 1.08 - rain * 0.2 - night * 0.05
    fu.uContrast.value = 1.06 + night * 0.04 - rain * 0.04
    fu.uVignette.value = 0.3 + night * 0.18
    if (bloom) {
      bloom.strength = 0.16 + night * 0.42 + rain * 0.1
      bloom.radius = 0.45 + night * 0.15
      bloom.threshold = 0.9 - night * 0.15
    }
  }

  function setSize(w, h) {
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(w, h)
    const s = renderer.getDrawingBufferSize(new THREE.Vector2())
    finish.setSize(s.x, s.y)
    atmo?.setSize(s.x, s.y)
  }

  return {
    update,
    setSize,
    render: () => composer.render(),
    dispose() {
      composer.dispose()
      atmo?.dispose()
      finish.dispose()
      bloom?.dispose()
      target.depthTexture?.dispose()
      composer.renderTarget2.depthTexture?.dispose()
      target.dispose()
    },
  }
}
