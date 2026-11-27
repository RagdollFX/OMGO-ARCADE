// Nachbearbeitung (EffectComposer) für „Mittel" und „Schön":
//
//   RenderPass        Szene in einen HDR-Puffer (HalfFloat, MSAA) inkl. Tiefentextur
//   VolumetricPass    Volumetrischer Bodennebel per Raymarching durch eine Nebelschicht über der Insel:
//                     • Lichtstrahlen: jede Probe fragt die Schattenkarte der Sonne ab → Bäume und Häuser
//                       werfen sichtbare Schattenbahnen in den Morgendunst (God Rays)
//                     • Laternen/Fenster-Halos: Punktlichter streuen nachts im Nebel
//                     • ziehende Wolkenschatten auf dem Boden
//                     Dichte/Höhe/Farbe folgen Tageszeit und Wetter (Morgennebel, Abenddunst, Regen)
//   UnrealBloomPass   Leuchten (nur „Schön")
//   FinishPass        Tilt-Shift (Miniatur-Look), Farbabstimmung, leichte chromatische Aberration am
//                     Rand, Vignette, feines Filmkorn
//   OutputPass        Tone Mapping + sRGB
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { WORLD } from '../shared/config.js'

const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

// ---------- Volumetrischer Nebel ----------
const FOG_FRAG = /* glsl */ `
#include <packing>
#define MAX_STEPS 32
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tShadow;
uniform float uHasShadow;
uniform mat4 uShadowMatrix;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uDensity;
uniform float uHeight;
uniform float uTop;
uniform float uTime;
uniform vec2 uWind;
uniform int uSteps;
uniform vec4 uLights[4];
uniform vec3 uLightColor;
uniform float uCloudShadow;
uniform vec4 uIsland;
uniform float uFrame;
varying vec2 vUv;

vec3 worldAt(vec2 uv, float depth) {
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  v /= v.w;
  return (uCamWorld * v).xyz;
}
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  return vnoise(p) * 0.55 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.1 + 2.3) * 0.15;
}
float islandMask(vec2 p) {
  vec2 lo = smoothstep(uIsland.xy - 3.0, uIsland.xy + 1.0, p);
  vec2 hi = 1.0 - smoothstep(uIsland.zw - 1.0, uIsland.zw + 3.0, p);
  return lo.x * lo.y * hi.x * hi.y;
}
float sunVisible(vec3 p) {
  if (uHasShadow < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(p, 1.0);
  sc.xyz /= sc.w;
  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
  return step(sc.z - 0.002, unpackRGBAToDepth(texture2D(tShadow, sc.xy)));
}
float cloudShade(vec2 p) {
  vec2 q = p * 0.09 + uWind * uTime * 0.012;
  return smoothstep(0.48, 0.72, fbm(q));
}

void main() {
  vec4 scene = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).x;
  bool sky = depth >= 0.99999;
  vec3 p0 = worldAt(vUv, 0.0);
  vec3 p1 = worldAt(vUv, sky ? 1.0 : depth);
  vec3 col = scene.rgb;

  // Wolkenschatten auf beleuchteten Flächen
  if (!sky && uCloudShadow > 0.0) {
    vec2 sp = p1.xz + uSunDir.xz / max(uSunDir.y, 0.2) * max(p1.y, 0.0);
    col *= 1.0 - uCloudShadow * cloudShade(sp) * islandMask(p1.xz);
  }

  vec3 dir = p1 - p0;
  float tTop = clamp((uTop - p0.y) / dir.y, 0.0, 1.0);
  float tEnd = sky ? clamp((-1.0 - p0.y) / dir.y, 0.0, 1.0) : 1.0;
  if (uDensity <= 0.0001 || tEnd <= tTop || dir.y >= 0.0) {
    gl_FragColor = vec4(col, scene.a);
    return;
  }
  float len = length(dir) * (tEnd - tTop);
  float stepT = (tEnd - tTop) / float(uSteps);
  float stepLen = len / float(uSteps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618);
  float trans = 1.0;
  vec3 fog = vec3(0.0);
  for (int k = 0; k < MAX_STEPS; k++) {
    if (k >= uSteps) break;
    float t = tTop + (float(k) + jitter) * stepT;
    vec3 p = p0 + dir * t;
    float h = max(p.y, 0.0) + max(-p.y, 0.0) * 4.0; // unter Bodenniveau (Teich) kaum Nebel
    float n = fbm(p.xz * 0.32 + uWind * uTime * 0.03 + vec2(0.0, p.y * 0.4));
    float dens = uDensity * exp(-h / uHeight) * (0.35 + 1.1 * n) * islandMask(p.xz);
    if (dens < 0.0005) continue;
    float lit = sunVisible(p) * (1.0 - uCloudShadow * cloudShade(p.xz) * 0.8);
    vec3 scatter = uSunColor * lit + uAmbient;
    for (int l = 0; l < 4; l++) {
      vec4 L = uLights[l];
      if (L.w <= 0.0) continue;
      vec3 d = p - L.xyz;
      scatter += uLightColor * L.w / (1.0 + dot(d, d) * 9.0);
    }
    float a = 1.0 - exp(-dens * stepLen);
    fog += trans * a * scatter;
    trans *= 1.0 - a;
    if (trans < 0.02) break;
  }
  gl_FragColor = vec4(col * trans + fog, scene.a);
}`

class VolumetricPass extends Pass {
  constructor() {
    super()
    this.uniforms = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      tShadow: { value: null },
      uHasShadow: { value: 0 },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uAmbient: { value: new THREE.Color() },
      uDensity: { value: 0 },
      uHeight: { value: 0.6 },
      uTop: { value: 3 },
      uTime: { value: 0 },
      uWind: { value: new THREE.Vector2(1, 0.3) },
      uSteps: { value: 16 },
      uLights: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
      uLightColor: { value: new THREE.Color('#ffb35c') },
      uCloudShadow: { value: 0 },
      uIsland: { value: new THREE.Vector4(0, 0, WORLD.w, WORLD.h) },
      uFrame: { value: 0 },
    }
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FS_VERT,
      fragmentShader: FOG_FRAG,
      depthTest: false,
      depthWrite: false,
    })
    this.quad = new FullScreenQuad(this.material)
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

// ---------- Abschluss: Tilt-Shift, Farbe, Vignette, Korn ----------
const FINISH_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime;
uniform float uTilt;
uniform float uSat;
uniform vec3 uTint;
uniform float uContrast;
uniform float uVignette;
uniform float uGrain;
uniform float uCA;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 px = 1.0 / uRes;
  // Tilt-Shift: oben und unten zunehmend weich (Scheibchen mit goldenem Winkel)
  float band = smoothstep(0.16, 0.5, abs(vUv.y - 0.52));
  float radius = uTilt * band * 5.5;
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  if (radius > 0.3) {
    vec3 acc = col;
    float wsum = 1.0;
    for (int k = 1; k < 14; k++) {
      float fk = float(k);
      float r = sqrt(fk / 13.0) * radius;
      float a = fk * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * r * px;
      acc += texture2D(tDiffuse, vUv + o).rgb;
      wsum += 1.0;
    }
    col = acc / wsum;
  }
  // chromatische Aberration am Bildrand
  vec2 fromC = vUv - 0.5;
  float e = dot(fromC, fromC);
  if (uCA > 0.0) {
    vec2 off = fromC * e * uCA * px * 60.0;
    col.r = mix(col.r, texture2D(tDiffuse, vUv + off).r, 0.85);
    col.b = mix(col.b, texture2D(tDiffuse, vUv - off).b, 0.85);
  }
  // Farbe (im linearen HDR vor dem Tone Mapping)
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSat) * uTint;
  col = 0.18 * pow(max(col / 0.18, 0.0), vec3(uContrast));
  // Vignette
  col *= mix(1.0, smoothstep(0.9, 0.18, e * 2.2), uVignette);
  // Filmkorn (luminanzabhängig)
  float g = hash(vUv * uRes + fract(uTime) * 100.0) - 0.5;
  col += g * uGrain * (luma + 0.04);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`

class FinishPass extends Pass {
  constructor() {
    super()
    this.uniforms = {
      tDiffuse: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uTilt: { value: 0.6 },
      uSat: { value: 1.08 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uContrast: { value: 1.04 },
      uVignette: { value: 0.35 },
      uGrain: { value: 0.02 },
      uCA: { value: 0.3 },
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

// ---------- Stimmung über den Tag ----------
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** Nebeldichte/-höhe nach Stunde und Wetter */
function fogFor(hour, rain, cloud) {
  const morning = smooth(4.2, 5.8, hour) * (1 - smooth(7.2, 9.6, hour))
  const evening = smooth(17.2, 19, hour) * (1 - smooth(20.5, 22, hour))
  const night = Math.max(1 - smooth(4.5, 6, hour), smooth(20.5, 22, hour))
  let density = 0.02 + morning * 0.3 + evening * 0.06 + night * 0.11
  let height = 0.75 - morning * 0.4
  density += rain * 0.1 + cloud * 0.02
  height += rain * 0.5
  return { density, height }
}

/**
 * Pipeline anlegen. opts: { bloom, steps }
 * update(frame) setzt alle Uniforms aus Himmel, Wetter, Lichtern; render() zeichnet.
 */
export function createPost(renderer, scene, camera, opts) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: 4,
  })
  target.depthTexture = new THREE.DepthTexture(size.x, size.y)
  target.depthTexture.type = THREE.UnsignedIntType
  const composer = new EffectComposer(renderer, target)
  // der zweite (Ping-Pong-)Puffer bekommt ebenfalls eine eigene Tiefentextur
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y)
  composer.renderTarget2.depthTexture.type = THREE.UnsignedIntType

  const renderPass = new RenderPass(scene, camera)
  const fog = new VolumetricPass()
  fog.uniforms.uSteps.value = opts.steps
  const bloom = opts.bloom
    ? new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.25, 0.55, 0.9)
    : null
  const finish = new FinishPass()
  composer.addPass(renderPass)
  composer.addPass(fog)
  if (bloom) composer.addPass(bloom)
  composer.addPass(finish)
  composer.addPass(new OutputPass())

  const tmpC = new THREE.Color()

  /**
   * f: { sky, weather {cloud, rain}, time, zoom, lights: Vector3[], wind }
   */
  function update(f) {
    const u = fog.uniforms
    const { sky } = f
    const hour = sky.state.hour
    const night = sky.state.night
    const { density, height } = fogFor(hour, f.weather.rain, f.weather.cloud)
    u.uDensity.value = density
    u.uHeight.value = height
    u.uTop.value = 0.8 + height * 2.6
    u.uTime.value = f.time
    u.uWind.value.set(0.9 * f.wind, 0.35 * f.wind)
    u.uSunDir.value.copy(sky.state.sunDir)
    // Streulicht: Sonne (mit Vorwärtsstreuung), Himmel als Grundhelligkeit
    const sunK = sky.sun.intensity * (0.2 + (1 - night) * 0.1)
    u.uSunColor.value.copy(sky.sun.color).multiplyScalar(sunK)
    u.uAmbient.value
      .copy(sky.hemi.color)
      .multiplyScalar(sky.hemi.intensity * 0.3)
      .lerp(tmpC.copy(sky.colors.bottom).multiplyScalar(0.5), 0.35)
    const sh = sky.sun.shadow
    u.uHasShadow.value = sky.sun.castShadow && sh.map ? 1 : 0
    u.tShadow.value = sh.map?.texture ?? null
    u.uShadowMatrix.value.copy(sh.matrix)
    u.uInvProj.value.copy(camera.projectionMatrixInverse)
    u.uCamWorld.value.copy(camera.matrixWorld)
    u.uCloudShadow.value =
      (0.16 + f.weather.cloud * 0.12) * (1 - night) * (1 - f.weather.rain * 0.7)
    for (let k = 0; k < 4; k++) {
      const l = f.lights[k]
      if (l && night > 0.05) u.uLights.value[k].set(l.x, l.y, l.z, night * 0.9)
      else u.uLights.value[k].set(0, 0, 0, 0)
    }

    const fu = finish.uniforms
    fu.uTime.value = f.time
    // Tilt-Shift stärker beim Herauszoomen (Miniatur-Diorama)
    fu.uTilt.value = THREE.MathUtils.clamp((f.zoom - 7) / 12, 0.15, 1)
    // Farbstimmung: warm am Morgen/Abend, kühl in der Nacht, entsättigt bei Regen
    const golden = Math.max(
      smooth(5, 6.5, hour) * (1 - smooth(7.5, 9.5, hour)),
      smooth(16.5, 18.5, hour) * (1 - smooth(19.6, 20.6, hour)),
    )
    fu.uTint.value.setRGB(
      1 + golden * 0.06 - night * 0.05,
      1 + golden * 0.01,
      1 - golden * 0.07 + night * 0.06,
    )
    fu.uSat.value = 1.1 - f.weather.rain * 0.18 - night * 0.12
    fu.uContrast.value = 1.05 - f.weather.rain * 0.04
    fu.uVignette.value = 0.32 + night * 0.18
    if (bloom) bloom.strength = 0.14 + night * 0.55
  }

  function setSize(w, h) {
    composer.setPixelRatio(renderer.getPixelRatio())
    composer.setSize(w, h)
    const s = renderer.getDrawingBufferSize(new THREE.Vector2())
    finish.setSize(s.x, s.y)
  }

  return {
    composer,
    update,
    setSize,
    render: () => composer.render(),
    dispose() {
      composer.dispose()
      fog.dispose()
      finish.dispose()
      bloom?.dispose()
      target.depthTexture?.dispose()
      composer.renderTarget2.depthTexture?.dispose()
    },
  }
}
