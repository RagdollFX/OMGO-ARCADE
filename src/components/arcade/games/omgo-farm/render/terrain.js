// Boden der Insel: Pixel-genaue Boden-Textur (1 Texel = 1 Voxel), Erdrand, Teich mit animiertem Wasser.
// Die Textur zeigt Gras, Wege, Erde unter Gebäuden/Beeten und weiche Kontaktschatten (gebackene AO).
// Änderungen (Beet gehackt, Weg gelegt) zeichnen nur den betroffenen Bereich neu.
import * as THREE from 'three'
import { VPT, WORLD } from '../shared/config.js'
import { OBJECTS } from '../shared/objects.js'
import { islandInside, pondDist, POND, tileIndex } from '../shared/world.js'
import { hash2, noise2 } from '../shared/rng.js'
import { grassColor, POND_RING, WATER_Y } from '../assets/terrain.js'
import { hexToRgb } from '../voxel/colors.js'
import { P } from '../assets/palette.js'
import { DETAIL_GLSL } from './materials.js'

const TW = WORLD.w * VPT
const TH = WORLD.h * VPT

const rgb = (list) => list.map(hexToRgb)
const PATH = rgb(P.path)
const DIRT = rgb(['#b38a63', '#a67d58', '#c09670'])
const SOILBED = rgb(['#6d4a33', '#7a5239'])

export function createGround(materials) {
  const canvas = document.createElement('canvas')
  canvas.width = TW
  canvas.height = TH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  // Grundfarben einmal berechnen
  const base = new Uint8ClampedArray(TW * TH * 4)
  for (let vz = 0; vz < TH; vz++)
    for (let vx = 0; vx < TW; vx++) {
      const o = (vz * TW + vx) * 4
      const x = (vx + 0.5) / VPT
      const z = (vz + 0.5) / VPT
      if (!islandInside(x, z) || pondDist(x, z) < POND_RING) {
        base[o + 3] = 0
        continue
      }
      const [r, g, b] = hexToRgb(grassColor(vx, vz))
      // Inselrand leicht heller (Licht fängt sich an der Kante)
      const edge = islandInside(x + 0.12, z + 0.12) ? 1 : 1.06
      base[o] = r * edge
      base[o + 1] = g * edge
      base[o + 2] = b * edge
      base[o + 3] = 255
    }
  const image = new ImageData(TW, TH)
  image.data.set(base)
  ctx.putImageData(image, 0, 0)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4

  const geo = new THREE.PlaneGeometry(WORLD.w, WORLD.h)
  geo.rotateX(-Math.PI / 2)
  geo.translate(WORLD.w / 2, 0, WORLD.h / 2)
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.5,
    roughness: 1,
    metalness: 0,
  })
  // PBR-Boden: Voxel-Detail-Normalen, Nässe bei Regen und Pfützen, die den Himmel spiegeln
  const u = materials.uniforms
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = u.uWet
    shader.uniforms.uPuddle = u.uPuddle
    shader.uniforms.uDetail = u.uDetail
    shader.uniforms.uTime = u.uTime
    shader.uniforms.uSkyRefl = u.uSkyRefl
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGW;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xz;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWet;
        uniform float uPuddle;
        uniform float uDetail;
        uniform float uTime;
        uniform vec3 uSkyRefl;
        varying vec2 vGW;
        ${DETAIL_GLSL}
        float gNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = farmHash(vec3(i, 3.0));
          float b = farmHash(vec3(i + vec2(1.0, 0.0), 3.0));
          float c = farmHash(vec3(i + vec2(0.0, 1.0), 3.0));
          float d = farmHash(vec3(i + vec2(1.0, 1.0), 3.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 gG = vGW * 32.0;
        vec2 gCell = floor(gG);
        float gH1 = farmHash(vec3(gCell, 1.0));
        float gH2 = farmHash(vec3(gCell, 2.0));
        // Pfützen im Voxelraster (wachsen bei Dauerregen, trocknen langsam)
        vec2 pq = (gCell + 0.5) / 32.0;
        float pn = gNoise(pq * 0.55) * 0.65 + gNoise(pq * 1.7 + 4.0) * 0.35;
        float gPuddle = step(0.81 - uPuddle * 0.06, pn) * step(0.02, uPuddle);
        diffuseColor.rgb *= 1.0 - uWet * 0.28;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.3, gPuddle);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.93 - gH2 * 0.12, 0.42, uWet * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.03, gPuddle);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Pfützen spiegeln den Himmel (stilisiert stärker als physikalisch)
        totalEmissiveRadiance += uSkyRefl * gPuddle * 0.34;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float det = farmDetailFade(gG) * uDetail * (1.0 - gPuddle);
          vec2 slope = farmBevel(gG, 0.14) * 0.45 + (vec2(gH1, gH2) - 0.5) * 0.3;
          // Regentropfen-Ringe in Pfützen
          if (gPuddle > 0.5 && uWet > 0.05) {
            vec2 cell = floor(gG / 7.0);
            float t = fract(uTime * 0.8 + farmHash(vec3(cell, 9.0)) * 7.0);
            vec2 rel = mod(gG, 7.0) - 3.5;
            float r = length(rel) / 3.5;
            float ring = smoothstep(0.18, 0.0, abs(r - t)) * (1.0 - t);
            slope += normalize(rel + 0.001) * ring * 0.9 * uWet;
            det = 1.0;
          }
          if (det > 0.002) normal = farmPerturb(normal, -vViewPosition, gG, slope * det);
        }`,
      )
  }
  mat.customProgramCacheKey = () => 'farm-ground-pbr'
  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  mesh.name = 'ground'

  /**
   * Bereich [i0, i1] × [j0, j1] (Felder) neu zeichnen: Wege, Erde, Beete, Kontaktschatten.
   */
  function paint(state, rt, i0 = 0, j0 = 0, i1 = WORLD.w - 1, j1 = WORLD.h - 1) {
    i0 = Math.max(0, i0 - 1)
    j0 = Math.max(0, j0 - 1)
    i1 = Math.min(WORLD.w - 1, i1 + 1)
    j1 = Math.min(WORLD.h - 1, j1 + 1)
    const px0 = i0 * VPT
    const pz0 = j0 * VPT
    const pw = (i1 - i0 + 1) * VPT
    const ph = (j1 - j0 + 1) * VPT
    const img = ctx.createImageData(pw, ph)
    const d = img.data
    // Schattenwerfer in der Nähe
    const occ = []
    for (const o of state.objects) {
      const def = OBJECTS[o.type]
      const [w, dd] = def.size
      if (o.i + w < i0 - 2 || o.i > i1 + 2 || o.j + dd < j0 - 2 || o.j > j1 + 2) continue
      if (def.kind === 'building')
        occ.push({ box: [o.i + 0.1, o.j + 0.1, o.i + w - 0.1, o.j + dd - 0.05], r: 0.35, k: 0.32 })
      else if (def.kind === 'tree') occ.push({ x: o.i + 0.5, z: o.j + 0.5, r: 0.55, k: 0.3 })
      else if (['rock', 'stump', 'bush', 'log'].includes(def.kind))
        occ.push({ x: o.i + 0.5, z: o.j + 0.5, r: 0.42, k: 0.22 })
      else if (def.kind === 'decor' || def.kind === 'helper')
        occ.push({ x: o.i + 0.5, z: o.j + 0.5, r: 0.3, k: 0.14 })
      else if (def.kind === 'machine') occ.push({ x: o.i + 0.5, z: o.j + 0.5, r: 0.48, k: 0.24 })
    }
    // Kontaktschatten: je Schattenwerfer nur die Pixel in seiner Nähe
    const shadeBuf = new Float32Array(pw * ph)
    for (const c of occ) {
      const bx0 = c.box ? c.box[0] - c.r : c.x - c.r
      const bz0 = c.box ? c.box[1] - c.r : c.z - c.r
      const bx1 = c.box ? c.box[2] + c.r : c.x + c.r
      const bz1 = c.box ? c.box[3] + c.r : c.z + c.r
      const x0 = Math.max(0, Math.floor(bx0 * VPT) - px0)
      const z0 = Math.max(0, Math.floor(bz0 * VPT) - pz0)
      const x1 = Math.min(pw - 1, Math.ceil(bx1 * VPT) - px0)
      const z1 = Math.min(ph - 1, Math.ceil(bz1 * VPT) - pz0)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const wx = (px0 + x + 0.5) / VPT
          const wz = (pz0 + z + 0.5) / VPT
          let dist
          if (c.box)
            dist = Math.hypot(
              Math.max(c.box[0] - wx, 0, wx - c.box[2]),
              Math.max(c.box[1] - wz, 0, wz - c.box[3]),
            )
          else dist = Math.hypot(wx - c.x, wz - c.z)
          if (dist >= c.r) continue
          const v = c.k * (1 - dist / c.r) ** 1.6
          const k = z * pw + x
          if (v > shadeBuf[k]) shadeBuf[k] = v
        }
    }
    for (let z = 0; z < ph; z++)
      for (let x = 0; x < pw; x++) {
        const vx = px0 + x
        const vz = pz0 + z
        const so = (vz * TW + vx) * 4
        const o = (z * pw + x) * 4
        if (base[so + 3] === 0) {
          d[o + 3] = 0
          continue
        }
        let r = base[so]
        let g = base[so + 1]
        let b = base[so + 2]
        const i = Math.floor(vx / VPT)
        const j = Math.floor(vz / VPT)
        const lx = vx - i * VPT
        const lz = vz - j * VPT
        const obj = rt.byUid.get(rt.occ[tileIndex(i, j)])
        const kind = obj ? OBJECTS[obj.type].kind : null
        if (kind === 'path') {
          ;[r, g, b] = PATH[Math.floor(hash2(vx >> 1, vz >> 1, 4) * PATH.length)]
        } else if (kind === 'building') {
          ;[r, g, b] =
            DIRT[
              Math.floor((noise2(vx / 5, vz / 5, 3) * 0.7 + hash2(vx, vz, 2) * 0.4) * DIRT.length) %
                DIRT.length
            ]
        } else if (state.soil[tileIndex(i, j)]) {
          const ex = Math.min(lx, VPT - 1 - lx)
          const ez = Math.min(lz, VPT - 1 - lz)
          if (ex + ez > 1) [r, g, b] = SOILBED[(hash2(vx, vz, 8) * 2) | 0]
        }
        const f = 1 - shadeBuf[z * pw + x]
        d[o] = r * f
        d[o + 1] = g * f
        d[o + 2] = b * f
        d[o + 3] = 255
      }
    ctx.putImageData(img, px0, pz0)
    texture.needsUpdate = true
  }

  return {
    mesh,
    paint,
    dispose() {
      geo.dispose()
      mat.dispose()
      texture.dispose()
    },
  }
}

// ---------- Wasser ----------
//
// Stilisiertes PBR-Wasser: Wellen-Normalen (im Voxelraster gerastert), Fresnel-Mischung aus Tiefenfarbe und
// Spiegelung, Sonnenglanz (Bloom), Uferschaum und Regenringe. Die Spiegelung kommt auf „Schön" aus einer
// echten Planar-Reflexion (renderReflection rendert die Szene gespiegelt in tRefl), sonst aus dem Himmel.

const WATER_VERT = /* glsl */ `
uniform mat4 uReflMatrix;
varying vec3 vWorld;
varying vec4 vRefl;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vRefl = uReflMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec2 uCenter;
uniform vec2 uRadius;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uLight;
uniform float uNight;
uniform float uRain;
uniform sampler2D tRefl;
uniform float uHasRefl;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uViewDir;
varying vec3 vWorld;
varying vec4 vRefl;

float pondDist(vec2 p) {
  vec2 u = (p - uCenter) / uRadius;
  float a = atan(u.y, u.x);
  float wob = 0.07 * sin(3.0 * a + 1.3) + 0.045 * sin(5.0 * a + 0.4) + 0.025 * sin(9.0 * a + 2.1);
  return length(u) / (1.0 + wob);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// Gradient der Wellenhöhe (Summe gerichteter Sinuswellen)
vec2 waveGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  vec2 d1 = normalize(vec2(1.0, 0.35));
  vec2 d2 = normalize(vec2(-0.45, 1.0));
  vec2 d3 = normalize(vec2(0.8, -0.7));
  g += d1 * cos(dot(p, d1) * 5.1 + t * 1.6) * 0.32;
  g += d2 * cos(dot(p, d2) * 7.3 - t * 1.9) * 0.22;
  g += d3 * cos(dot(p, d3) * 11.0 + t * 2.6) * 0.12;
  return g;
}

void main() {
  vec2 q = (floor(vWorld.xz * 32.0) + 0.5) / 32.0; // Voxel-Raster
  float d = pondDist(q);
  if (d > 1.0) discard;
  float depth = clamp(1.0 - d * d, 0.0, 1.0);
  vec3 base = mix(uShallow, uDeep, smoothstep(0.05, 0.85, depth)) * uLight;

  // Normale aus Wellen (+ Regentropfen)
  vec2 grad = waveGrad(q, uTime) * (0.16 + uRain * 0.12);
  vec2 c = floor(vWorld.xz * 32.0);
  float ring = 0.0;
  if (uRain > 0.01) {
    vec2 cell = floor(c / 6.0);
    float t = fract(uTime * 0.9 + hash(cell) * 7.0);
    vec2 rel = mod(c, 6.0) - 3.0;
    float r = length(rel) / 3.0;
    ring = step(abs(r - t), 0.12) * (1.0 - t) * uRain;
    grad += normalize(rel + 0.001) * ring * 0.5;
  }
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  vec3 V = normalize(uViewDir);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = 0.22 + 0.6 * pow(1.0 - ndv, 3.0);

  // Spiegelung: planar (durch die Wellen verzerrt) oder Himmelsverlauf
  vec3 R = reflect(-V, N);
  vec3 refl = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.9, R.y));
  if (uHasRefl > 0.5) {
    vec4 rc = vRefl;
    rc.xy += grad * 0.035 * rc.w;
    refl = texture2DProj(tRefl, rc).rgb;
  }
  vec3 col = mix(base, refl, fres);

  // Sonnenglanz (wird im Bloom zum Glitzern)
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float spec = pow(nh, 220.0) * 6.0 + pow(nh, 40.0) * 0.25;
  col += uSunColor * spec * (1.0 - uRain * 0.7);

  // Schaumring am Ufer + Regenringe
  float a = atan(q.y - uCenter.y, q.x - uCenter.x);
  float foam = step(0.93 + 0.025 * sin(uTime * 1.6 + a * 6.0), d);
  col = mix(col, vec3(0.95, 0.98, 0.97) * uLight * 1.2, foam * 0.75);
  col = mix(col, vec3(0.9, 0.96, 1.0) * uLight, ring * 0.6);
  gl_FragColor = vec4(col, mix(0.8, 0.94, depth));
  #include <colorspace_fragment>
}`

export function createWater() {
  const pad = 0.4
  const w = POND.rx * 2 + pad * 2
  const h = POND.rz * 2 + pad * 2
  const geo = new THREE.PlaneGeometry(w, h)
  geo.rotateX(-Math.PI / 2)
  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector2(POND.cx, POND.cz) },
    uRadius: { value: new THREE.Vector2(POND.rx, POND.rz) },
    uShallow: { value: new THREE.Color('#7fd6d8') },
    uDeep: { value: new THREE.Color('#2f84a6') },
    uLight: { value: new THREE.Color('#ffffff') },
    uNight: { value: 0 },
    uRain: { value: 0 },
    tRefl: { value: null },
    uHasRefl: { value: 0 },
    uReflMatrix: { value: new THREE.Matrix4() },
    uSkyTop: { value: new THREE.Color('#86c8f5') },
    uSkyHorizon: { value: new THREE.Color('#e4f5ff') },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color('#ffffff') },
    uViewDir: { value: new THREE.Vector3(0.5, 0.55, 0.5) },
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(POND.cx, WATER_Y, POND.cz)
  mesh.renderOrder = 1
  mesh.updateMatrixWorld()
  const box = new THREE.Box3().setFromObject(mesh).expandByScalar(0.3)

  // ---------- Planar-Reflexion ----------
  let target = null
  const mirrorCam = new THREE.OrthographicCamera()
  const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_Y + 0.004)]
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const frustum = new THREE.Frustum()
  const size = new THREE.Vector2()
  const tmpM = new THREE.Matrix4()
  const tmpV = new THREE.Vector3()
  const tmpT = new THREE.Vector3()

  /** Szene gespiegelt in tRefl rendern (nur wenn der Teich sichtbar ist) */
  function renderReflection(renderer, scene, camera, enabled) {
    uniforms.uHasRefl.value = 0
    if (!enabled) return
    frustum.setFromProjectionMatrix(
      tmpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    if (!frustum.intersectsBox(box)) return
    renderer.getDrawingBufferSize(size)
    const rw = Math.max(64, Math.floor(size.x / 2))
    const rh = Math.max(64, Math.floor(size.y / 2))
    if (!target) target = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType })
    else if (target.width !== rw || target.height !== rh) target.setSize(rw, rh)

    // Spiegelkamera: Position und Blickrichtung an der Wasserebene spiegeln
    mirrorCam.copy(camera)
    mirrorCam.position.y = 2 * WATER_Y - camera.position.y
    camera.getWorldDirection(tmpV)
    tmpT.copy(camera.position).add(tmpV)
    tmpT.y = 2 * WATER_Y - tmpT.y
    mirrorCam.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    mirrorCam.up.y *= -1
    mirrorCam.lookAt(tmpT)
    mirrorCam.updateMatrixWorld()
    mirrorCam.updateProjectionMatrix()
    uniforms.uReflMatrix.value
      .copy(bias)
      .multiply(mirrorCam.projectionMatrix)
      .multiply(mirrorCam.matrixWorldInverse)

    const prevTarget = renderer.getRenderTarget()
    const prevClip = renderer.clippingPlanes
    const prevAuto = renderer.shadowMap.autoUpdate
    mesh.visible = false
    renderer.shadowMap.autoUpdate = false
    renderer.clippingPlanes = clip
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, mirrorCam)
    renderer.setRenderTarget(prevTarget)
    renderer.clippingPlanes = prevClip
    renderer.shadowMap.autoUpdate = prevAuto
    mesh.visible = true
    uniforms.tRefl.value = target.texture
    uniforms.uHasRefl.value = 1
  }

  return {
    mesh,
    uniforms,
    renderReflection,
    dispose() {
      geo.dispose()
      mat.dispose()
      target?.dispose()
    },
  }
}
