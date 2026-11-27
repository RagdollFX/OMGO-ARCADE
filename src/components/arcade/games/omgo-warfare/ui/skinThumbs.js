// Vorschaubilder der Waffenskins (für Case-Rolle, Shop und Inventar).
// Ein einziger Offscreen-Renderer zeichnet jedes Modell einmal; das Bild wird als Data-URL zwischengespeichert.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createWeaponModel } from '../client/render/weaponModels.js'
import { getSkin } from '../shared/skins.js'

const W = 320
const H = 180
const cache = new Map()
let ctx = null

function setup() {
  if (ctx) return ctx
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(W, H, false)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = env.texture
  pmrem.dispose()
  const key = new THREE.DirectionalLight(0xffffff, 2.2)
  key.position.set(1, 2, 2)
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.3))
  const camera = new THREE.PerspectiveCamera(30, W / H, 0.01, 10)
  ctx = { renderer, scene, camera, env }
  return ctx
}

/** Größe eines Modells in Kamera-Koordinaten, damit jede Waffe das Bild füllt. */
function frame(object, camera) {
  const box = new THREE.Box3().setFromObject(object)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  object.position.sub(center)
  const dist = Math.max(size.z * 1.35, size.y * 3.2)
  camera.position.set(dist * 0.95, dist * 0.18, dist * 0.05)
  camera.lookAt(0, 0, 0)
}

export function skinThumb(skinId, weapon) {
  const skin = getSkin(skinId, weapon)
  const key = `${skin.id}|${weapon}`
  if (cache.has(key)) return cache.get(key)
  const { renderer, scene, camera } = setup()
  const model = createWeaponModel(weapon, skin.id)
  const holder = new THREE.Group()
  holder.add(model.group)
  model.group.rotation.y = -0.35
  scene.add(holder)
  frame(holder, camera)
  renderer.render(scene, camera)
  const url = renderer.domElement.toDataURL('image/png')
  scene.remove(holder)
  cache.set(key, url)
  return url
}

export function disposeThumbRenderer() {
  if (!ctx) return
  ctx.env.dispose()
  ctx.renderer.dispose()
  ctx.renderer.forceContextLoss()
  ctx = null
}
