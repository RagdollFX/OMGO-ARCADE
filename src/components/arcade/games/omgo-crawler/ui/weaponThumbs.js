// OMGO CRAWLER: Vorschaubilder der Nahkampfwaffen – das echte Voxel-Modell, einmal schräg gerendert und als
// Bild zwischengespeichert (Loadout, Case-Inhalte, Case-Rolle). Ein kleiner eigener Renderer, danach freigegeben.
import * as THREE from 'three'
import { MELEE_MODELS } from '../models/melee.js'
import { meshVoxels } from '../voxels.js'

const SIZE = 256
const cache = new Map()
let renderer = null
let idleTimer = 0

function getRenderer() {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    renderer?.dispose()
    renderer?.forceContextLoss()
    renderer = null
  }, 4000)
  if (renderer) return renderer
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(SIZE, SIZE, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.5
  return renderer
}

/** Bild-URL (data:) der Waffe – beim ersten Aufruf gerendert */
export function weaponThumb(id) {
  if (cache.has(id)) return cache.get(id)
  const build = MELEE_MODELS[id]
  if (!build) return ''
  const r = getRenderer()
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xfff4ea, 0x6a5058, 3.6))
  const key = new THREE.DirectionalLight(0xffe0c0, 5.5)
  key.position.set(2, 3, 4)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x9ac4ff, 3.5)
  rim.position.set(-3, 1, -2)
  scene.add(rim)
  const geos = meshVoxels(build(0), 1 / 64)
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.12 })
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  glow.color.setScalar(2.5)
  const group = new THREE.Group()
  for (const [kind, geo] of Object.entries(geos)) if (geo) group.add(new THREE.Mesh(geo, kind === 'solid' ? solid : glow))
  // schräg ins Bild legen, Klinge zur Seite
  group.rotation.set(0.25, -1.35, -0.72)
  scene.add(group)
  const box = new THREE.Box3().setFromObject(group)
  const center = box.getCenter(new THREE.Vector3())
  group.position.sub(center)
  const sphere = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere())
  // lange Waffen liegen diagonal – die Ecken des Bildes dürfen knapp werden
  const s = sphere.radius * 0.8
  const camera = new THREE.OrthographicCamera(-s, s, s, -s, 0.01, 20)
  camera.position.set(0, 0, 5)
  r.setClearColor(0x000000, 0)
  r.render(scene, camera)
  const url = r.domElement.toDataURL('image/png')
  for (const g of Object.values(geos)) g?.dispose()
  solid.dispose()
  glow.dispose()
  cache.set(id, url)
  return url
}
