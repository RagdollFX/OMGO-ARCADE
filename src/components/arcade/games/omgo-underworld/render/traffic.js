// Darstellung des Verkehrs: instanzierte Autos (ein Draw Call je Modell und Materialgruppe), Scheinwerferkegel auf
// der Fahrbahn (nachts, additiv) und die Ampeln der nahen Kreuzungen mit ihrer aktuellen Phase.
import * as THREE from 'three'
import { vehicleKey } from '../shared/vehicles.js'
import { signalState } from '../shared/roads.js'
import { CITY } from '../shared/config.js'

const BEAM_VERT = /* glsl */ `
attribute float aOn;
varying vec2 vUv;
varying float vOn;
void main() {
  vUv = uv;
  vOn = aOn;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`
const BEAM_FRAG = /* glsl */ `
uniform float uNight;
uniform float uWet;
varying vec2 vUv;
varying float vOn;
void main() {
  // Kegel: schmal am Auto, breiter und schwächer nach vorn
  float along = vUv.y;
  float w = mix(0.25, 1.0, along);
  float across = abs(vUv.x - 0.5) * 2.0 / w;
  float a = (1.0 - smoothstep(0.55, 1.0, across)) * (1.0 - along) * smoothstep(0.0, 0.12, along);
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.7) * a * a * uNight * vOn * (0.12 + uWet * 0.16), 1.0);
}`

export function createTrafficView({ scene, library, materials, capacity = 48 }) {
  const root = new THREE.Group()
  root.name = 'traffic'
  scene.add(root)
  const layers = new Map()
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pos = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)

  function layer(key) {
    let L = layers.get(key)
    if (L) return L
    const asset = library.get(key)
    if (!asset) return null
    const meshes = []
    for (const [group, geo] of Object.entries(asset.parts[0].geometries)) {
      if (!geo) continue
      const mesh = new THREE.InstancedMesh(geo, materials.forGroup(group), capacity)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = group !== 'emissive'
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.count = 0
      meshes.push(mesh)
      root.add(mesh)
    }
    L = { meshes }
    layers.set(key, L)
    return L
  }

  // Scheinwerferkegel
  const beamGeo = new THREE.PlaneGeometry(1, 1)
  beamGeo.rotateX(-Math.PI / 2)
  beamGeo.translate(0, 0, 0.5)
  // uv.y entlang der Fahrtrichtung
  {
    const uv = beamGeo.attributes.uv
    const p = beamGeo.attributes.position
    for (let k = 0; k < uv.count; k++) uv.setXY(k, p.getX(k) + 0.5, p.getZ(k))
  }
  const beamOn = new THREE.InstancedBufferAttribute(new Float32Array(capacity + 1), 1)
  beamGeo.setAttribute('aOn', beamOn)
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: { uNight: materials.uniforms.uNight, uWet: materials.uniforms.uWet },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, capacity + 1)
  beams.frustumCulled = false
  beams.renderOrder = 2
  beams.count = 0
  root.add(beams)

  /** Autos aus der Simulation; extraBeam = Scheinwerfer des Spielerautos { x, z, yaw } */
  function update(agents, extraBeam = null, visible = true) {
    for (const L of layers.values()) for (const m of L.meshes) m.count = 0
    beams.count = 0
    if (!visible) return
    const addBeam = (x, z, yaw, len, on) => {
      const n = beams.count
      q.setFromAxisAngle(up, yaw)
      pos.set(x + Math.sin(yaw) * len * 0.5, 0.03, z + Math.cos(yaw) * len * 0.5)
      m4.compose(pos, q, new THREE.Vector3(3.6, 1, 14))
      beams.setMatrixAt(n, m4)
      beamOn.setX(n, on)
      beams.count = n + 1
    }
    for (const a of agents) {
      const L = layer(vehicleKey(a.type, a.paint, true))
      if (!L) continue
      q.setFromAxisAngle(up, a.yaw)
      pos.set(a.x, 0, a.z)
      m4.compose(pos, q, one)
      for (const m of L.meshes) {
        if (m.count >= capacity) continue
        m.setMatrixAt(m.count++, m4)
      }
      addBeam(a.x, a.z, a.yaw, a.len, 1)
    }
    if (extraBeam) addBeam(extraBeam.x, extraBeam.z, extraBeam.yaw, extraBeam.len, 1)
    for (const L of layers.values()) for (const m of L.meshes) m.instanceMatrix.needsUpdate = true
    beams.instanceMatrix.needsUpdate = true
    beamOn.needsUpdate = true
  }

  // ---------- Ampeln ----------
  const bulbGeo = new THREE.BoxGeometry(0.06, 0.15, 0.15)
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
  const maxBulbs = 512
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, maxBulbs)
  bulbs.frustumCulled = false
  bulbs.count = 0
  root.add(bulbs)
  const COLORS = {
    red: new THREE.Color('#ff2a1f').multiplyScalar(5),
    yellow: new THREE.Color('#ffb01f').multiplyScalar(4),
    green: new THREE.Color('#2bff7a').multiplyScalar(4),
  }
  // Lage der Leuchten im Ampelmodell (Meter, Modell blickt mit den Signalgebern nach +x)
  const HEADS = [50, 26].map((z0) => (z0 + 2.5 - 4) / 16)
  const LAMP_Y = (k) => (64 + 11 - 5 * k + 1.5) / 16
  const LAMP_X = (13.4 - 8) / 16
  const LEVEL = { red: 0, yellow: 1, green: 2 }

  /** signals: [{ x, y, z, rot, v }] (Props), time: Ampeltakt */
  function updateSignals(signals, time) {
    let n = 0
    for (const s of signals) {
      const gx = Math.round(s.x / CITY.cell)
      const gz = Math.round(s.z / CITY.cell)
      const st = signalState(gx, gz, s.v === 0 ? 'ns' : 'ew', time)
      const c = Math.cos(s.rot)
      const sn = Math.sin(s.rot)
      for (const hz of HEADS) {
        if (n >= maxBulbs) break
        const ly = LAMP_Y(LEVEL[st])
        // Drehung um y: x' = x cos + z sin, z' = −x sin + z cos
        const wx = s.x + LAMP_X * c + hz * sn
        const wz = s.z - LAMP_X * sn + hz * c
        q.setFromAxisAngle(up, s.rot)
        pos.set(wx, s.y + ly, wz)
        m4.compose(pos, q, one)
        bulbs.setMatrixAt(n, m4)
        bulbs.setColorAt(n, COLORS[st])
        n++
      }
    }
    bulbs.count = n
    bulbs.instanceMatrix.needsUpdate = true
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true
  }

  return {
    update,
    updateSignals,
    dispose() {
      for (const L of layers.values()) for (const m of L.meshes) m.dispose()
      beamGeo.dispose()
      beamMat.dispose()
      beams.dispose()
      bulbGeo.dispose()
      bulbMat.dispose()
      bulbs.dispose()
      scene.remove(root)
    },
  }
}
