// Passanten: GPU-animierte, instanzierte Voxelfiguren.
//
// Je Outfit wird die Figur (11 Teile) in Ruhehaltung zu EINER Geometrie zusammengefügt; jede Ecke kennt ihr Teil
// (aPart). Der Vertex-Shader rechnet die Gelenkkette (Unterschenkel → Oberschenkel → Hüfte …) um die Drehpunkte
// der Teile aus Schrittphase und Gangart (Instanz-Attribut aAnim) – dieselben Bewegungen wie client/character.js.
// Ergebnis: ein Draw Call je Outfit für beliebig viele Passanten, auch im Schattenpass (eigenes Tiefenmaterial).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { OUTFIT_COUNT } from '../shared/crowd.js'

export const PARTS = [
  'hips',
  'torso',
  'head',
  'armL',
  'armR',
  'foreL',
  'foreR',
  'thighL',
  'thighR',
  'shinL',
  'shinR',
]

const CROWD_GLSL = /* glsl */ `
uniform vec3 uPivot[11];
attribute float aPart;
attribute vec4 aAnim; // Phase, Gangart (0 stehen, 1 gehen, 2 rennen), Modus (0 normal, 2 Telefon, 3 zielen, 4 Hände hoch), Zufall
const int PARENT[11] = int[11](-1, 0, 1, 1, 1, 3, 4, 0, 0, 7, 8);
vec3 uwRx(vec3 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c);
}
void uwCrowd(inout vec3 p, inout vec3 n) {
  int part = int(aPart + 0.5);
  float ph = aAnim.x;
  float walk = clamp(aAnim.y, 0.0, 1.0);
  float run = clamp(aAnim.y - 1.0, 0.0, 1.0);
  float idle = 1.0 - walk;
  float s = sin(ph);
  float c = cos(ph);
  float br = sin(uTime * 1.6 + aAnim.w * 6.2831) * idle;
  float amp = mix(0.45, 0.85, run) * walk;
  float knee = mix(0.7, 1.3, run) * walk;
  float arm = mix(0.32, 0.75, run) * walk;
  float elbow = mix(-0.25, -1.2, run) * walk - 0.12 * idle;
  float ang[11];
  ang[0] = 0.0;
  ang[1] = mix(0.04, 0.16, run) * walk + br * 0.02;
  ang[2] = -ang[1] * 0.6 + (aAnim.z > 1.5 && aAnim.z < 2.5 ? 0.35 : 0.0);
  ang[3] = s * arm + 0.04 + br * 0.03;
  ang[4] = -s * arm + 0.04 - br * 0.03;
  ang[5] = elbow + max(0.0, -s) * 0.25 * walk;
  ang[6] = elbow + max(0.0, s) * 0.25 * walk;
  // Warten: Telefon in der rechten Hand
  if (aAnim.z > 1.5 && aAnim.z < 2.5) {
    ang[4] = -0.55;
    ang[6] = -1.7;
  }
  // Zielen: rechter Arm gestreckt nach vorn (Waffe zeigt aufs Ziel), linker stützt
  if (aAnim.z > 2.5 && aAnim.z < 3.5) {
    ang[4] = -1.52;
    ang[6] = 0.0;
    ang[3] = -1.15;
    ang[5] = -0.45;
  }
  // Hände hoch
  if (aAnim.z > 3.5) {
    ang[3] = -2.95;
    ang[4] = -2.95;
    ang[5] = -0.35;
    ang[6] = -0.35;
  }
  ang[7] = -s * amp;
  ang[8] = s * amp;
  ang[9] = (max(0.0, -c) * 0.8 + max(0.0, s) * 0.35) * knee + 0.08 * walk;
  ang[10] = (max(0.0, c) * 0.8 + max(0.0, -s) * 0.35) * knee + 0.08 * walk;
  int j = part;
  for (int k = 0; k < 4; k++) {
    if (j < 0) break;
    vec3 pv = uPivot[j];
    p = uwRx(p - pv, ang[j]) + pv;
    n = uwRx(n, ang[j]);
    j = PARENT[j];
  }
  p.y -= abs(c) * mix(0.025, 0.05, run) * walk;
}`

/** Ruhehaltung eines Figuren-Assets zu einer Geometrie (+ Drehpunkte der Teile in Metern) */
export function bakeCharacter(asset) {
  const byName = Object.fromEntries(asset.parts.map((p) => [p.name, p]))
  const abs = {}
  const posOf = (name) => {
    if (abs[name]) return abs[name]
    const p = byName[name]
    const v = p.pos.clone()
    if (p.parent) v.add(posOf(p.parent))
    return (abs[name] = v)
  }
  const geos = []
  PARTS.forEach((name, id) => {
    const g = byName[name].geometries.solid.clone()
    const o = posOf(name)
    g.translate(o.x, o.y, o.z)
    const n = g.attributes.position.count
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1))
    for (const k of Object.keys(g.attributes))
      if (!['position', 'normal', 'color', 'aSurf', 'aVox', 'aPart'].includes(k))
        g.deleteAttribute(k)
    geos.push(g)
  })
  // weitere Teile (z. B. Waffe in der Hand) bewegen sich mit ihrem Elternteil
  for (const p of asset.parts) {
    if (PARTS.includes(p.name)) continue
    const id = PARTS.indexOf(p.parent)
    if (id < 0 || !p.geometries.solid) continue
    const g = p.geometries.solid.clone()
    const o = posOf(p.name)
    g.translate(o.x, o.y, o.z)
    g.setAttribute(
      'aPart',
      new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(id), 1),
    )
    for (const k of Object.keys(g.attributes))
      if (!['position', 'normal', 'color', 'aSurf', 'aVox', 'aPart'].includes(k))
        g.deleteAttribute(k)
    geos.push(g)
  }
  const geo = mergeGeometries(geos)
  for (const g of geos) g.dispose()
  geo.computeBoundingSphere()
  return { geometry: geo, pivots: PARTS.map((name) => posOf(name).clone()) }
}

const DEFAULT_KEYS = [
  ...Array.from({ length: OUTFIT_COUNT }, (_, n) => `char:npc${n}`),
  'char:clerk',
]
const defaultSlot = (p) => (p.mode === 'clerk' ? OUTFIT_COUNT : p.outfit)

/**
 * keys: Figuren (je Schlüssel ein instanziertes Mesh); slotOf(p) → Index in keys. Standard: Passanten + Verkäufer.
 * Personen: { x, z, y?, yaw, v, phase, id, mode ('down'/'dead' = liegen, 'wait' = Telefon), aim, hands }
 */
export function createCrowdView({
  scene,
  library,
  materials,
  capacity = 64,
  keys = DEFAULT_KEYS,
  slotOf = defaultSlot,
  name = 'crowd',
}) {
  const baked = keys.map((k) => bakeCharacter(library.get(k)))
  const uPivot = { value: baked[0].pivots }
  const inject = (shader, depth) => {
    shader.uniforms.uPivot = uPivot
    shader.uniforms.uTime = materials.uniforms.uTime
    // direkt vor main(): nach den Deklarationen des Materials (u. a. uTime)
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      `${depth ? 'uniform float uTime;' : ''}\n${CROWD_GLSL}\nvoid main() {`,
    )
    if (depth)
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        'vec3 transformed = position;\nvec3 uwN = vec3(0.0, 1.0, 0.0);\nuwCrowd(transformed, uwN);',
      )
    else
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nvec3 uwP = position;\nuwCrowd(uwP, objectNormal);',
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = uwP;')
  }
  const material = materials.customSolid(name, (shader) => inject(shader, false))
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (shader) => inject(shader, true)
  depth.customProgramCacheKey = () => `uw-${name}-depth`

  const meshes = baked.map(({ geometry }) => {
    const geo = geometry.clone()
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    anim.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAnim', anim)
    const mesh = new THREE.InstancedMesh(geo, material, capacity)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.customDepthMaterial = depth
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return { mesh, anim }
  })
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const pos = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)

  /** Instanzen aus der Simulation übernehmen. ground(x, z) = Bodenhöhe */
  function update(peds, ground, visible = true) {
    const now = performance.now()
    for (const m of meshes) m.mesh.count = 0
    if (!visible) return
    for (const p of peds) {
      const slot = meshes[slotOf(p)]
      if (!slot) continue
      const k = slot.mesh.count
      if (k >= capacity) continue
      const down = p.mode === 'down' || p.mode === 'dead'
      // Umfallen über ~0,35 s (rückwärts kippen, leicht abfedern) statt sofort zu liegen
      if (down && !p._downAt) p._downAt = now
      else if (!down) p._downAt = 0
      const t = down ? Math.min(1, (now - p._downAt) / 350) : 0
      const fall = t < 1 ? t * t : 1
      pos.set(p.x, (p.y ?? ground(p.x, p.z)) + fall * 0.18, p.z)
      e.set((-Math.PI / 2) * fall, p.yaw, 0, 'YXZ')
      q.setFromEuler(e)
      m4.compose(pos, q, one)
      slot.mesh.setMatrixAt(k, m4)
      const gait = p.v < 0.2 ? 0 : p.v < 2.4 ? 1 : 2
      const stride = gait === 2 ? 1.9 : 1.1
      slot.anim.setXYZW(
        k,
        (p.phase / stride) * Math.PI,
        gait,
        p.hands ? 4 : p.aim ? 3 : p.mode === 'wait' ? 2 : 0,
        (p.id * 0.618) % 1,
      )
      slot.mesh.count = k + 1
    }
    for (const m of meshes) {
      m.mesh.instanceMatrix.needsUpdate = true
      m.anim.needsUpdate = true
    }
  }

  return {
    update,
    dispose() {
      for (const m of meshes) {
        scene.remove(m.mesh)
        m.mesh.geometry.dispose()
        m.mesh.dispose()
      }
      for (const b of baked) b.geometry.dispose()
      depth.dispose()
    },
  }
}
