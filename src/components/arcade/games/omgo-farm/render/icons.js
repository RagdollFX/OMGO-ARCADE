// Voxel-Icons für Inventar, Shop und Baumenü: jedes Modell wird einmal isometrisch in ein kleines Bild
// gerendert (eigener kleiner Renderer, danach wieder freigegeben) und als Data-URL zwischengespeichert.
import * as THREE from 'three'
import { assetGroup } from './materials.js'

const SIZE = 96

export async function renderIcons(library, materials, keys, onProgress = () => {}) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    })
  } catch {
    return {}
  }
  renderer.setPixelRatio(1)
  renderer.setSize(SIZE, SIZE, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#fffaf0', '#8a8070', 1.3))
  const sun = new THREE.DirectionalLight('#fff2df', 2.4)
  sun.position.set(2, 4, 3)
  scene.add(sun)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  const dir = new THREE.Vector3(1, 0.95, 1).normalize()
  const out = {}
  let done = 0
  for (const key of keys) {
    const asset = library.get(key)
    if (!asset) {
      onProgress(++done, keys.length)
      continue
    }
    const { root } = assetGroup(asset, materials, { shadows: false })
    scene.add(root)
    const box = asset.box.clone()
    const center = box.getCenter(new THREE.Vector3())
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const r = sphere.radius * 0.92
    camera.left = -r
    camera.right = r
    camera.top = r
    camera.bottom = -r
    camera.position.copy(center).addScaledVector(dir, 20)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    out[key] = canvas.toDataURL('image/png')
    scene.remove(root)
    onProgress(++done, keys.length)
    if (done % 12 === 0) await new Promise((res) => setTimeout(res, 0))
  }
  renderer.dispose()
  renderer.forceContextLoss()
  return out
}
