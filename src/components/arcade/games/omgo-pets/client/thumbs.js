// Vorschaubilder für Futter, Cosmetics, Skins und Tierarten (Shop, Case-Opening, Inventar, Garderobe).
// Ein gemeinsamer Offscreen-Renderer zeichnet jedes Motiv einmal; Ergebnisse werden als Data-URL gecacht.
// Effekte sind 2D-Grafiken aus den Partikel-Symbolen in den Effektfarben.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ITEM_BY_ID } from '../shared/items.js'
import { STARTER_SPECIES, speciesOfItem } from '../shared/species.js'
import { buildProp } from '../render/props.js'
import { buildCosmetic } from '../render/cosmetics.js'
import { createPetAvatar, VOXEL } from '../render/avatar.js'
import { iconTexture } from '../render/particles.js'
import { disposeObject } from '../render/materials.js'

const cache = new Map()
let r = null
const SIZE = 160

function ensure() {
  if (r) return r
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE, false)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene()
  const pm = new THREE.PMREMGenerator(renderer)
  const envScene = new RoomEnvironment()
  scene.environment = pm.fromScene(envScene, 0.04).texture
  scene.environmentIntensity = 0.5
  pm.dispose()
  envScene.traverse((o) => o.geometry?.dispose())
  scene.add(new THREE.HemisphereLight('#ffffff', '#b8a8c8', 0.9))
  const key = new THREE.DirectionalLight('#ffffff', 2)
  key.position.set(2, 3, 4)
  scene.add(key)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50)
  r = { renderer, scene, camera, canvas }
  return r
}

/** Objekt mittig ins Bild setzen und rendern. */
function shoot(obj, { yaw = 0.6, pitch = 0.35, pad = 1.25 } = {}) {
  const { renderer, scene, camera, canvas } = ensure()
  const holder = new THREE.Group()
  holder.add(obj)
  holder.rotation.y = yaw
  scene.add(holder)
  holder.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(holder)
  const center = box.getCenter(new THREE.Vector3())
  const radius = box.getSize(new THREE.Vector3()).length() / 2 || 1
  const dist = (radius * pad) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))
  camera.position.set(center.x, center.y + Math.sin(pitch) * dist, center.z + Math.cos(pitch) * dist)
  camera.near = dist / 50
  camera.far = dist * 4
  camera.updateProjectionMatrix()
  camera.lookAt(center)
  renderer.render(scene, camera)
  const url = canvas.toDataURL('image/png')
  scene.remove(holder)
  return url
}

function effectThumb(item) {
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const g = c.getContext('2d')
  const bg = g.createRadialGradient(SIZE / 2, SIZE / 2, 10, SIZE / 2, SIZE / 2, SIZE / 2)
  bg.addColorStop(0, `${item.colors[0]}55`)
  bg.addColorStop(1, '#00000000')
  g.fillStyle = bg
  g.fillRect(0, 0, SIZE, SIZE)
  const img = iconTexture(item.particle).image
  const spots = [[0.5, 0.48, 0.5], [0.24, 0.28, 0.3], [0.76, 0.3, 0.26], [0.28, 0.76, 0.24], [0.74, 0.74, 0.3]]
  spots.forEach(([x, y, s], i) => {
    const size = SIZE * s
    // Symbol einfärben: weiße Grafik mit Farbe multiplizieren
    const t = document.createElement('canvas')
    t.width = t.height = 64
    const tg = t.getContext('2d')
    tg.drawImage(img, 0, 0, 64, 64)
    tg.globalCompositeOperation = 'source-atop'
    tg.fillStyle = item.colors[i % item.colors.length]
    if (item.particle !== 'sheep') tg.fillRect(0, 0, 64, 64)
    g.drawImage(t, SIZE * x - size / 2, SIZE * y - size / 2, size, size)
  })
  return c.toDataURL('image/png')
}

/**
 * Vorschaubild eines Gegenstands (Data-URL). speciesId: Tierart für Skin-Vorschauen (Standard: Axolotl).
 * Für Futterpakete wird das enthaltene Futter gezeigt.
 */
export function itemThumb(itemId, speciesId = STARTER_SPECIES) {
  const item = ITEM_BY_ID[itemId]
  if (!item) return ''
  const key = item.slot === 'skin' ? `${itemId}:${speciesId}` : itemId
  if (cache.has(key)) return cache.get(key)
  let url = ''
  try {
    if (item.category === 'effect') url = effectThumb(item)
    else if (item.category === 'food' || item.category === 'pack') {
      const obj = buildProp(item.category === 'pack' ? item.unpack.food : itemId)
      url = shoot(obj, { yaw: 0.9, pitch: 0.55 })
      disposeObject(obj)
    } else if (item.category === 'pet' || item.slot === 'skin') {
      const sid = item.category === 'pet' ? speciesOfItem(itemId) : speciesId
      const a = createPetAvatar({ speciesId: sid, look: item.slot === 'skin' ? { skin: itemId } : {} })
      a.update(0.016)
      url = shoot(a.object, { yaw: 0.55, pitch: 0.25, pad: 1.05 })
      a.dispose()
    } else if (item.category === 'cosmetic') {
      const obj = buildCosmetic(itemId)
      if (obj) {
        obj.scale.setScalar(VOXEL)
        url = shoot(obj, { yaw: item.slot === 'glasses' ? 0.25 : 0.6, pitch: item.slot === 'hat' ? 0.3 : 0.15 })
        disposeObject(obj)
      }
    }
  } catch (e) {
    console.error('Vorschaubild fehlgeschlagen', itemId, e)
  }
  cache.set(key, url)
  return url
}

export function disposeThumbs() {
  if (!r) return
  r.scene.environment?.dispose()
  r.renderer.dispose()
  r.renderer.forceContextLoss()
  r = null
}
