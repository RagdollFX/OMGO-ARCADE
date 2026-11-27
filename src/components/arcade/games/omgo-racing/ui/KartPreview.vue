<!--
  Interaktive 3D-Vorschau von Kart + Fahrer (Garage, Case-Gewinn). Ziehen = drehen, Mausrad = zoomen.
  Effekt-Cosmetics (Boost, Drift, Rauch, Auspuff, Ziel, Siegerpose) werden live vorgeführt.
-->
<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as THREE from 'three'
import { createKartModel } from '../client/kartModel.js'
import { createEffects } from '../client/effects.js'
import { createWorkshop } from '../client/workshop.js'
import { clamp } from '../shared/math.js'

const props = defineProps({
  look: { type: Object, required: true },
  focus: { type: String, default: null }, // Slot, der gezeigt werden soll (Kamera-Ausschnitt / Effekt-Demo)
  glow: { type: String, default: null },
  autoRotate: { type: Boolean, default: true },
})

const wrap = ref(null)
const canvas = ref(null)
let renderer, scene, camera, model, fx, raf, ro, envRT, floor, ring, workshop
let yaw = 0.83
let pitch = 0.32
let dist = 5.65
let dragging = false
let lastX = 0
let lastY = 0
let idle = 0
let t = 0
let fxTimer = 0

function build() {
  model?.dispose()
  model = createKartModel(props.look, { quality: 1 })
  scene.add(model.root)
  if (props.focus === 'victory') model.playVictory(props.look.victory.anim)
}

function onDown(e) {
  dragging = true
  lastX = e.clientX
  lastY = e.clientY
  idle = 0
  e.currentTarget.setPointerCapture?.(e.pointerId)
}
function onMove(e) {
  if (!dragging) return
  yaw -= (e.clientX - lastX) * 0.01
  pitch = clamp(pitch + (e.clientY - lastY) * 0.006, -0.05, 1.2)
  lastX = e.clientX
  lastY = e.clientY
}
function onUp() {
  dragging = false
}
function onWheel(e) {
  e.preventDefault()
  dist = clamp(dist + e.deltaY * 0.004, 2.6, 11)
}

function loop(now) {
  raf = requestAnimationFrame(loop)
  const dt = Math.min(0.05, (now - (loop.last ?? now)) / 1000)
  loop.last = now
  t += dt
  idle += dt
  if (props.autoRotate && !dragging && idle > 1.5) yaw += dt * 0.35
  const target = new THREE.Vector3(0, 0.7, props.focus && ['boost', 'exhaust', 'exhaustFx', 'spoiler'].includes(props.focus) ? -0.6 : 0)
  camera.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist)
  camera.lookAt(target)
  const demo = props.focus
  const fakeV = demo === 'drift' || demo === 'smoke' || demo === 'boost' ? 22 : 0
  model.update({ v: fakeV, steer: demo === 'drift' ? Math.sin(t * 1.5) * 0.6 : Math.sin(t * 0.8) * 0.3, drift: demo === 'drift' ? 1 : 0, tilt: 0, grounded: 1, boostT: demo === 'boost' ? 1 : 0 }, dt)
  model.root.updateMatrixWorld()
  // Effekt-Demo
  const ep = model.effectPoints
  const w = (p) => p.clone().applyMatrix4(model.root.matrixWorld)
  const look = props.look
  if (demo === 'boost') for (const tip of ep.exhaust) { const p = w(tip); fx.flame(p.x, p.y, p.z, 0, -8, look.boost.colors, 1.4, look.boost.style) }
  if (demo === 'exhaustFx') for (const tip of ep.exhaust) { const p = w(tip); if (look.exhaustFx.style === 'puff') fx.smoke(p.x, p.y, p.z, look.exhaustFx.color, 0.3); else fx.flame(p.x, p.y, p.z, 0, -3, [look.exhaustFx.color], 0.4, look.exhaustFx.style === 'rings' ? 'plasma' : 'flame') }
  if (demo === 'drift' || demo === 'smoke') {
    const tier = Math.floor(t / 1.2) % 3
    for (const pt of [ep.rearL, ep.rearR]) {
      const p = w(pt)
      fx.smoke(p.x, p.y, p.z, look.smoke.color, demo === 'smoke' ? 0.9 : 0.4, look.smoke.style)
      if (demo === 'drift') fx.spark(p.x, p.y, p.z, look.drift.rainbow ? `hsl(${(t * 200) % 360},100%,60%)` : look.drift.tiers[tier], 1, 4)
    }
  }
  if (demo === 'finish' || demo === 'victory') {
    fxTimer -= dt
    if (fxTimer <= 0) {
      fxTimer = 2.4
      fx.finish(look.finish.style, look.finish.colors, 0, 0, 0)
      if (demo === 'victory') model.playVictory(look.victory.anim)
    }
  }
  fx.update(dt, camera)
  if (ring) ring.rotation.z += dt * 0.3
  renderer.render(scene, camera)
}

function resize() {
  const r = wrap.value.getBoundingClientRect()
  renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false)
  camera.aspect = Math.max(1, r.width) / Math.max(1, r.height)
  camera.updateProjectionMatrix()
}

onMounted(() => {
  renderer = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  scene = new THREE.Scene()
  scene.background = new THREE.Color('#243445')
  scene.fog = new THREE.FogExp2('#283949', 0.045)
  workshop = createWorkshop()
  scene.add(workshop.group)
  camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
  // Studio-Umgebung für Reflexionen
  const pm = new THREE.PMREMGenerator(renderer)
  const env = new THREE.Scene()
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: '#2a2358', side: THREE.BackSide })))
  for (const [c, x, y, z] of [['#85ccdf', 5, 3, 3], ['#cf9e76', -5, 2, -2], ['#ffffff', 0, 6, 0], ['#ffdb9b', 2, 1, -6]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    env.add(m)
  }
  envRT = pm.fromScene(env, 0.02)
  env.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()))
  pm.dispose()
  scene.environment = envRT.texture
  scene.add(new THREE.HemisphereLight('#bfd4ff', '#2a1a40', 0.8))
  const key = new THREE.DirectionalLight('#ffe1af', 2.8)
  key.position.set(4, 3.6, 4)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0003
  key.shadow.normalBias = 0.012
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 18 })
  key.shadow.camera.updateProjectionMatrix()
  scene.add(key)
  const rim = new THREE.DirectionalLight(props.glow ?? '#3ef0ff', 1.6)
  rim.position.set(-4, 2, -4)
  scene.add(rim)
  floor = new THREE.Mesh(new THREE.CylinderGeometry(2.46, 2.55, 0.32, 64), new THREE.MeshStandardMaterial({ color: '#354454', roughness: 0.32, metalness: 0.52 }))
  floor.position.y = -0.16
  floor.receiveShadow = true
  scene.add(floor)
  ring = new THREE.Mesh(new THREE.TorusGeometry(2.36, 0.035, 6, 96), new THREE.MeshBasicMaterial({ color: props.glow ?? '#3ef0ff', toneMapped: false }))
  ring.rotation.x = Math.PI / 2
  scene.add(ring)
  fx = createEffects(scene, { quality: 0.5 })
  build()
  ro = new ResizeObserver(resize)
  ro.observe(wrap.value)
  resize()
  raf = requestAnimationFrame(loop)
})

watch(() => props.look, build, { deep: true })
watch(() => props.focus, () => {
  fx?.clear()
  fxTimer = 0
  if (props.focus === 'victory') model?.playVictory(props.look.victory.anim)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  ro?.disconnect()
  model?.dispose()
  fx?.dispose()
  workshop?.dispose()
  scene.traverse((o) => o.shadow?.dispose())
  floor.geometry.dispose()
  floor.material.dispose()
  ring.geometry.dispose()
  ring.material.dispose()
  envRT?.dispose()
  renderer?.dispose()
  renderer?.forceContextLoss()
})
</script>

<template>
  <div ref="wrap" class="kp" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @wheel="onWheel">
    <canvas ref="canvas" class="kp__canvas" />
    <span class="kp__hint"><v-icon size="14">mdi-rotate-3d-variant</v-icon> ziehen · scrollen</span>
  </div>
</template>

<style scoped>
.kp { position: relative; width: 100%; height: 100%; cursor: grab; touch-action: none; }
.kp:active { cursor: grabbing; }
.kp__canvas { display: block; width: 100%; height: 100%; }
.kp__hint { position: absolute; right: 8px; bottom: 6px; font-size: 11px; color: var(--r-muted); pointer-events: none; }
</style>
