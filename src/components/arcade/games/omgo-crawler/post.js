// OMGO CRAWLER: Nachbearbeitung.
//   RenderPass        Welt (HDR, Tiefe)
//   VolumetricPass    Raymarching durch staubige Verliesluft: Dichte aus animiertem 3D-Rauschen + Bodennebel,
//                     Streulicht der nächsten Fackeln (Henyey-Greenstein, Halos um Flammen), Höllentor glüht rot
//   RenderPass        Waffe/Hände (eigene Szene, Tiefe gelöscht) – nach dem Nebel, der die Welttiefe braucht
//   UnrealBloomPass   Flammen, Augen, Pilze, Runen
//   FinishPass        Farbabstimmung, Vignette, Filmkorn, chromatische Aberration am Rand, roter Schadensrand,
//                     Unschärfe beim Tod
//   OutputPass        ACES-Tonemapping + sRGB
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

export const MAX_FOG_LIGHTS = 8

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const FOG = /* glsl */ `
#include <packing>
#define STEPS 28
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform mat4 uInvProj;
uniform mat4 uPreviousVP;
uniform vec2 uPixel;
uniform mat4 uCamWorld;
uniform float uNear;
uniform float uFar;
uniform float uTime;
uniform float uDensity;
uniform vec3 uAmbient;
uniform vec4 uLightPos[${MAX_FOG_LIGHTS}];   // xyz, Reichweite
uniform vec4 uLightCol[${MAX_FOG_LIGHTS}];   // rgb * Stärke, a = Halo
uniform int uLightCount;
uniform int uWindowCount;
uniform vec4 uWindows[6]; // opening centre xz, inward normal xz
uniform float uReach[6];
varying vec2 vUv;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float density(vec3 p) {
  vec3 q = p * 0.55 + vec3(uTime * 0.05, uTime * 0.02, -uTime * 0.04);
  float n = noise(q) * 0.6 + noise(q * 2.3 + 4.1) * 0.3 + noise(q * 5.1 - 2.0) * 0.1;
  float ground = exp(-max(p.y, 0.0) * 1.6) * 0.9;
  return uDensity * (0.35 + n * 0.9 + ground);
}
// Project a point backwards along the moonbeam onto the masonry opening.
float moonAt(vec3 p) {
  float flux = 0.0;
  for (int i=0; i<6; i++) {
    if (i>=uWindowCount) break;
    vec4 w=uWindows[i];
    vec2 delta=p.xz-w.xy;
    float into=dot(delta,w.zw);
    if(into<0.0 || into>uReach[i]) continue;
    float lateral=abs(dot(delta,vec2(w.w,-w.z)));
    if(lateral>1.08) continue;
    float height=p.y+into*1.32-3.25;
    float penumbra=0.035+into*0.028;
    float halfWidth=min(0.75,(2.94-height)*0.72);
    float opening=smoothstep(0.34,0.34+penumbra,height)*(1.0-smoothstep(halfWidth-penumbra,halfWidth+penumbra,lateral));
    float bars=smoothstep(0.015,0.08+penumbra,lateral)*smoothstep(0.018,0.055+penumbra,min(abs(height-1.22),abs(height-2.03)));
    flux+=opening*bars*exp(-into*0.16);
  }
  return min(flux,1.2);
}
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).x;
  vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 view = uInvProj * clip; view /= view.w;
  vec3 wp = (uCamWorld * vec4(view.xyz, 1.0)).xyz;
  // Median autofocus rejects a single bright particle or narrow gap under the reticle.
  float a = texture2D(tDepth, vec2(0.5)).r;
  float b = texture2D(tDepth, vec2(0.49, 0.5)).r;
  float c = texture2D(tDepth, vec2(0.51, 0.5)).r;
  float focus = -perspectiveDepthToViewZ(max(min(a,b), min(max(a,b),c)), uNear, uFar);
  float coc = clamp(abs(1.0 / max(0.3,-view.z) - 1.0 / max(0.3,focus)) * 7.0, 0.0, 4.0);
  vec4 previous = uPreviousVP * vec4(wp, 1.0);
  vec2 trail = clamp(previous.xy / max(0.001,previous.w) * 0.5 + 0.5 - vUv, vec2(-0.035),vec2(0.035)) * 0.55;
  for (int tap = 1; tap <= 8; tap++) {
    float t = float(tap) / 8.0;
    vec2 ring = vec2(cos(t*6.283),sin(t*6.283));
    base += texture2D(tDiffuse, clamp(vUv + t*trail + ring*coc*uPixel, vec2(0.0), vec2(1.0)));
  }
  base /= 9.0;
  vec3 ro = (uCamWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 rd = wp - ro;
  float dist = min(length(rd), 28.0);
  rd = normalize(rd);
  float stepLen = dist / float(STEPS);
  float jitter = hash(vec3(gl_FragCoord.xy, uTime * 60.0));
  vec3 moon = vec3(0.31,0.54,0.96);
  base.rgb += moon * moonAt(wp) * (0.09 + base.rgb * 0.85);
  vec3 scatter = vec3(0.0);
  float trans = 1.0;
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = ro + rd * t;
    float d = density(p);
    vec3 light = uAmbient;
    for (int l = 0; l < ${MAX_FOG_LIGHTS}; l++) {
      if (l >= uLightCount) break;
      vec3 lv = uLightPos[l].xyz - p;
      float ld2 = dot(lv, lv);
      float range = uLightPos[l].w;
      float att = max(0.0, 1.0 - ld2 / (range * range));
      att *= att / (1.0 + ld2 * 1.6);
      float ph = hg(dot(rd, -normalize(lv)), 0.35) * 6.0 + 0.6;
      // enger Halo direkt an der Flamme
      float halo = uLightCol[l].a * exp(-ld2 * 9.0) * 3.0;
      light += uLightCol[l].rgb * (att * ph + halo);
    }
    float a = d * stepLen * 0.035;
    scatter += trans * (light * a + moon * moonAt(p) * stepLen * 0.17 * d);
    trans *= exp(-a * 1.1);
    if (trans < 0.03) break;
  }
  gl_FragColor = vec4(base.rgb * trans + scatter, base.a);
}`

const FINISH = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uHurt;
uniform float uLowHp;
uniform float uDeath;
uniform float uImpact;
uniform vec2 uRes;
uniform float uAspect;
uniform float uLens; // Fisheye der Bodycam (Tonnenverzeichnung, Bild wird weitwinkliger gerendert)
uniform vec2 uShutter; // Rolling Shutter: Versatz je Bildzeile aus der Kameradrehung
uniform float uExposure; // träge Belichtungsautomatik
uniform float uSharpen; // überschärftes Kamerabild
varying vec2 vUv;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Weitwinkel-Objektiv: die Mitte wird vergrößert, der Rand gestaucht – Ecken bleiben Ecken (kein Schwarzrand)
vec2 lens(vec2 uv) {
  vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
  float r2 = dot(q, q) / (0.25 * (uAspect * uAspect + 1.0));
  return 0.5 + (uv - 0.5) * (1.0 + uLens * r2) / (1.0 + uLens);
}
void main() {
  // Rolling Shutter: der Sensor liest Zeile für Zeile von oben nach unten, beim schnellen Umsehen kippt das Bild
  vec2 suv = vUv + (0.5 - vUv.y) * uShutter;
  vec2 uv0 = lens(suv);
  vec2 c = uv0 - 0.5;
  vec2 cs = vUv - 0.5;
  float r2 = dot(c, c);
  // chromatische Aberration des billigen Weitwinkels am Rand (stärker bei Schaden)
  float ca = (0.0032 + uHurt * 0.006) * r2 * 4.0;
  vec2 blur = vec2(0.0);
  vec3 col;
  if (uDeath > 0.0) {
    col = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      vec2 o = vec2(cos(float(i) * 1.05), sin(float(i) * 1.05)) * uDeath * 0.006;
      col += texture2D(tDiffuse, uv0 + o).rgb;
    }
    col /= 6.0;
  } else if (uImpact > 0.01) {
    // Treffer-Wucht: radialer Zoom-Ruck zur Bildmitte mit Farbversatz
    col = vec3(0.0);
    float ci = ca + uImpact * 0.012 * r2 * 4.0;
    for (int i = 0; i < 5; i++) {
      float k = float(i) / 4.0 * uImpact * 0.035;
      vec2 uv = 0.5 + c * (1.0 - k);
      col.r += texture2D(tDiffuse, uv + c * ci).r;
      col.g += texture2D(tDiffuse, uv).g;
      col.b += texture2D(tDiffuse, uv - c * ci).b;
    }
    col /= 5.0;
  } else {
    col.r = texture2D(tDiffuse, uv0 + c * ca).r;
    col.g = texture2D(tDiffuse, uv0).g;
    col.b = texture2D(tDiffuse, uv0 - c * ca).b;
  }
  // Nachschärfen wie bei Kamera-Firmware (helle Säume an Kanten)
  vec2 px = 1.0 / uRes;
  vec3 nb = (texture2D(tDiffuse, uv0 + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, uv0 - vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, uv0 + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, uv0 - vec2(0.0, px.y)).rgb) * 0.25;
  col = max(vec3(0.0), col + (texture2D(tDiffuse, uv0).rgb - nb) * uSharpen);
  col *= uExposure;
  // Farbabstimmung: kühle Schatten, warme Lichter
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col * vec3(0.92, 0.95, 1.08), col * vec3(1.06, 0.98, 0.9), smoothstep(0.05, 0.6, l));
  col = mix(vec3(l), col, 1.08);
  // Vignette
  float rs = dot(cs, cs);
  col *= 1.0 - smoothstep(0.16, 0.75, rs * 1.4) * 0.8;
  // Schadensrand, pulsierend bei wenig Leben
  float edge = smoothstep(0.12, 0.6, rs * 1.5);
  float pulse = uLowHp * (0.5 + 0.5 * sin(uTime * 6.0));
  col = mix(col, vec3(0.45, 0.0, 0.02), edge * clamp(uHurt * 0.45 + pulse * 0.4, 0.0, 0.7));
  col = mix(col, vec3(l * 0.6, 0.0, 0.0), uDeath * 0.6);
  // Einschlag: kurz mehr Kontrast, Lichter blitzen
  col = mix(col, col * 1.25 + vec3(0.04, 0.0, 0.0), uImpact * 0.6);
  // Sensorrauschen: jedes Bild neu, in Lichtern und Mitteltönen sichtbar, leicht farbig
  float n = rnd(vUv * uRes + fract(uTime * 7.31) * 91.0) - 0.5;
  float n2 = rnd(vUv * uRes * 1.37 + fract(uTime * 3.7) * 53.0) - 0.5;
  col *= 1.0 + n * 0.16 + vec3(n2, -n2 * 0.6, n2) * 0.06;
  col += n * 0.0022;
  gl_FragColor = vec4(col, 1.0);
}`

class ShaderPass extends Pass {
  constructor(fragment, uniforms) {
    super()
    this.uniforms = { tDiffuse: { value: null }, ...uniforms }
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: fragment, depthTest: false, depthWrite: false })
    this.quad = new FullScreenQuad(this.material)
  }
  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture
    if (this.uniforms.tDepth) this.uniforms.tDepth.value = readBuffer.depthTexture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }
  dispose() {
    this.material.dispose()
    this.quad.dispose()
  }
}

// Bodycam-Objektiv: das Bild wird mit RENDER_FOV gerendert und tonnenförmig entzerrt. Die Bildmitte wirkt dann
// wie ~73° (vertikal), der Rand zeigt deutlich mehr – gebogene Kanten wie bei einer Brustkamera.
export const LENS = 0.3
export const RENDER_FOV = 87

export function createPost(renderer, scene, camera, viewScene, viewCamera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2())
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 })
  target.depthTexture = new THREE.DepthTexture(size.x, size.y)
  target.depthTexture.type = THREE.UnsignedIntType
  const composer = new EffectComposer(renderer, target)
  // Der Klon des Targets teilt sich sonst die GPU-Tiefentextur (gleiche Source) – der Nebel würde aus der Textur
  // lesen, in die er gerade schreibt (Feedback-Schleife → schwarz). Darum eine eigene Tiefentextur.
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y)
  composer.renderTarget2.depthTexture.type = THREE.UnsignedIntType
  composer.addPass(new RenderPass(scene, camera))

  const lightPos = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4())
  const lightCol = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4())
  const fog = new ShaderPass(FOG, {
    tDepth: { value: null },
    uPreviousVP: { value: new THREE.Matrix4() },
    uPixel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uNear: { value: camera.near },
    uFar: { value: camera.far },
    uTime: { value: 0 },
    uDensity: { value: 1 },
    uAmbient: { value: new THREE.Color(0.012, 0.01, 0.016) },
    uLightPos: { value: lightPos },
    uLightCol: { value: lightCol },
    uLightCount: { value: 0 },
    uWindowCount: { value: 0 },
    uWindows: { value: Array.from({length:6}, () => new THREE.Vector4()) },
    uReach: { value: new Float32Array(6) },
  })
  composer.addPass(fog)
  // Waffe erst nach dem Nebel: der Nebel braucht die Tiefe der Welt
  const viewPass = new RenderPass(viewScene, viewCamera)
  viewPass.clear = false
  viewPass.clearDepth = true
  composer.addPass(viewPass)
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.32, 1.35)
  composer.addPass(bloom)
  const finish = new ShaderPass(FINISH, {
    uTime: { value: 0 },
    uHurt: { value: 0 },
    uLowHp: { value: 0 },
    uDeath: { value: 0 },
    uImpact: { value: 0 },
    uRes: { value: new THREE.Vector2(size.x, size.y) },
    uAspect: { value: size.x / size.y },
    uLens: { value: LENS },
    uShutter: { value: new THREE.Vector2() },
    uExposure: { value: 1 },
    uSharpen: { value: 0.5 },
  })
  composer.addPass(finish)
  composer.addPass(new OutputPass())

  const lastVP = new THREE.Matrix4()
  let hasHistory = false
  return {
    composer,
    resetHistory() { hasHistory = false }, 
    /** lights: [{ position: Vector3, color: Color, intensity, range, halo }] */
    update(time, lights, { hurt = 0, lowHp = 0, death = 0, impact = 0, windows = [], shutter = null, exposure = 1 } = {}) {
      camera.updateMatrixWorld()
      if (hasHistory) fog.uniforms.uPreviousVP.value.copy(lastVP)
      lastVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      if (!hasHistory) fog.uniforms.uPreviousVP.value.copy(lastVP)
      hasHistory = true
      fog.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse)
      fog.uniforms.uCamWorld.value.copy(camera.matrixWorld)
      fog.uniforms.uTime.value = time
      fog.uniforms.uWindowCount.value = windows.length
      windows.forEach((w,i) => {
        fog.uniforms.uWindows.value[i].set(w.x,w.z,w.nx,w.nz)
        fog.uniforms.uReach.value[i] = w.reach
      })
      const n = Math.min(MAX_FOG_LIGHTS, lights.length)
      for (let i = 0; i < n; i++) {
        const l = lights[i]
        lightPos[i].set(l.position.x, l.position.y, l.position.z, l.range)
        lightCol[i].set(l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, l.halo ?? 0)
      }
      fog.uniforms.uLightCount.value = n
      finish.uniforms.uTime.value = time
      finish.uniforms.uHurt.value = hurt
      finish.uniforms.uLowHp.value = lowHp
      finish.uniforms.uDeath.value = death
      finish.uniforms.uImpact.value = impact
      finish.uniforms.uExposure.value = exposure
      if (shutter) finish.uniforms.uShutter.value.set(shutter.x, shutter.y)
    },
    setSize(w, h) {
      composer.setSize(w, h)
      hasHistory = false
      fog.uniforms.uPixel.value.set(1 / composer.readBuffer.width, 1 / composer.readBuffer.height)
      finish.uniforms.uRes.value.set(w, h)
      finish.uniforms.uAspect.value = w / h
    },
    render() {
      composer.render()
    },
    dispose() {
      composer.dispose()
      fog.dispose()
      finish.dispose()
      bloom.dispose()
      target.dispose()
    },
  }
}
