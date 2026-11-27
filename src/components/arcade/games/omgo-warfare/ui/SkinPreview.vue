<!--
  Interaktive 3D-Vorschau eines Waffenskins (drehbar mit der Maus). Zeigt auch die animierten
  Effekte von Legendary-Skins. Eigener kleiner Renderer, wird beim Schließen freigegeben.
-->
<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createWeaponModel } from '../client/render/weaponModels.js'
import { updateSkinEffects } from '../client/render/skinMaterials.js'

const props = defineProps({
  skinId: { type: String, default: 'default' },
  weapon: { type: String, required: true },
  glow: { type: String, default: null }, // Seltenheitsfarbe für den Lichtkranz
  autoRotate: { type: Boolean, default: true },
})

const canvasRef = ref(null)
let renderer = null
let scene = null
let camera = null
let env = null
let holder = null
let raf = 0
let ro = null
let dragX = null
let spin = 0
let spinVel = 0.6
const clock = new THREE.Clock()

function build() {
  if (holder) scene.remove(holder)
  holder = new THREE.Group()
  const model = createWeaponModel(props.weapon, props.skinId)
  const inner = new THREE.Group()
  inner.add(model.group)
  const box = new THREE.Box3().setFromObject(inner)
  inner.position.sub(box.getCenter(new THREE.Vector3()))
  holder.add(inner)
  scene.add(holder)
  const size = box.getSize(new THREE.Vector3())
  const dist = Math.max(size.z * 1.6, 0.45)
  camera.position.set(0, dist * 0.22, dist)
  camera.lookAt(0, 0, 0)
}

function resize() {
  const el = canvasRef.value
  if (!el || !renderer) return
  renderer.setSize(el.clientWidth, el.clientHeight, false)
  camera.aspect = el.clientWidth / Math.max(1, el.clientHeight)
  camera.updateProjectionMatrix()
}

function loop() {
  raf = requestAnimationFrame(loop)
  const dt = Math.min(0.05, clock.getDelta())
  if (dragX === null && props.autoRotate) spinVel += (0.6 - spinVel) * dt * 2
  else if (dragX === null) spinVel *= 0.92
  spin += spinVel * dt
  holder.rotation.y = spin + Math.PI / 2
  holder.rotation.x = Math.sin(clock.elapsedTime * 0.8) * 0.06
  updateSkinEffects(clock.elapsedTime)
  renderer.render(scene, camera)
}

function onDown(e) {
  dragX = e.clientX
  e.currentTarget.setPointerCapture(e.pointerId)
}
function onMove(e) {
  if (dragX === null) return
  const d = e.clientX - dragX
  dragX = e.clientX
  spin += d * 0.01
  spinVel = d * 0.6
}
function onUp() {
  dragX = null
}

onMounted(() => {
  renderer = new THREE.WebGLRenderer({ canvas: canvasRef.value, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  env = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = env.texture
  pmrem.dispose()
  const key = new THREE.DirectionalLight(0xffffff, 2.4)
  key.position.set(1.5, 2, 2)
  const rim = new THREE.DirectionalLight(props.glow ? new THREE.Color(props.glow) : 0x88aaff, 3)
  rim.position.set(-2, 1, -2)
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.25))
  camera = new THREE.PerspectiveCamera(32, 1, 0.01, 20)
  build()
  resize()
  ro = new ResizeObserver(resize)
  ro.observe(canvasRef.value)
  loop()
})

watch(() => [props.skinId, props.weapon], build)

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  ro?.disconnect()
  env?.dispose()
  renderer?.dispose()
  renderer?.forceContextLoss()
})
</script>

<template>
  <canvas
    ref="canvasRef"
    class="skin-preview"
    :style="glow ? { '--glow': glow } : null"
    aria-label="3D-Vorschau des Skins (ziehen zum Drehen)"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  />
</template>

<style scoped>
.skin-preview {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
  background: #2c3b45;
  border-bottom: 2px solid var(--glow, var(--a-line));
}

.skin-preview:active {
  cursor: grabbing;
}
</style>
