// Vorschaubilder für Cosmetics (Case-Shop, Roulette, Inventar, Garage).
// Kart- und Fahrerteile: ein gemeinsamer Offscreen-Renderer zeichnet das Kart mit genau diesem Gegenstand,
// Kamera je Slot. Effekte: 2D-Canvas-Grafik in den Effektfarben. Ergebnisse werden als Data-URL gecacht.
import * as THREE from 'three'
import { ref } from 'vue'
import { createKartModel } from '../client/kartModel.js'
import { resolveLook, COSMETIC_BY_ID } from '../shared/cosmetics.js'

const cache = new Map()
let r = null

const VIEWS = {
  body: [6.2, 0.42, 0.75, [0, 0.55, 0]], decal: [4.2, 0.85, 0.15, [0, 0.5, 0.4]], tires: [2.2, 0.15, 1.55, [0.8, 0.35, 0.95]],
  rims: [1.9, 0.1, 1.57, [0.85, 0.35, -0.9]], spoiler: [3.4, 0.45, 2.6, [0, 0.9, -1.1]], exhaust: [2.8, 0.3, 2.8, [0, 0.6, -1.3]],
  outfit: [3.2, 0.35, 0.5, [0, 1.1, -0.3]], helmet: [1.9, 0.25, 0.5, [0, 1.5, -0.3]], mask: [1.6, 0.15, 0.25, [0, 1.45, -0.3]],
  gloves: [2.2, 0.5, 0.6, [0, 0.95, 0.2]], accessory: [3.4, 0.4, 2.4, [0, 1.3, -0.4]],
}

function ensure() {
  if (r) return r
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setSize(240, 180, false)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const scene = new THREE.Scene()
  const pm = new THREE.PMREMGenerator(renderer)
  const env = new THREE.Scene()
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: '#3a3070', side: THREE.BackSide })))
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(3) }))
  lamp.position.set(0, 6, 3)
  lamp.lookAt(0, 0, 0)
  env.add(lamp)
  scene.environment = pm.fromScene(env, 0.02).texture
  pm.dispose()
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#2a1a40', 1))
  const key = new THREE.DirectionalLight('#ffffff', 3.2)
  key.position.set(3, 5, 4)
  scene.add(key)
  const camera = new THREE.PerspectiveCamera(30, 240 / 180, 0.1, 50)
  r = { renderer, scene, camera, canvas }
  return r
}

function fxThumb(item) {
  const c = document.createElement('canvas')
  c.width = 240
  c.height = 180
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#181437'
  ctx.fillRect(0, 0, 240, 180)
  const look = item.look
  const colors = look.colors ?? look.tiers ?? (look.color ? [look.color] : ['#ffffff'])
  const seedRand = (() => {
    let s = item.id.length * 97
    return () => ((s = (s * 16807) % 2147483647) / 2147483647)
  })()
  // Voxel-Partikel in den Effektfarben, Form je Slot
  for (let i = 0; i < 70; i++) {
    let x, y
    const k = i / 70
    switch (item.slot) {
      case 'boost':
        x = 200 - k * 180 + (seedRand() - 0.5) * 20
        y = 90 + (seedRand() - 0.5) * 40 * k
        break
      case 'drift':
        x = 40 + seedRand() * 160
        y = 150 - seedRand() * 90 * (1 - Math.abs(x - 120) / 120)
        break
      case 'victory':
      case 'finish':
        x = 120 + Math.cos(i) * k * 100
        y = 90 + Math.sin(i * 1.7) * k * 70
        break
      default:
        x = 60 + seedRand() * 120
        y = 140 - k * 110 + (seedRand() - 0.5) * 30
    }
    const s = 4 + seedRand() * 10
    let col = colors[i % colors.length]
    if (look.rainbow || look.style === 'rainbow') col = `hsl(${(i * 25) % 360},95%,62%)`
    ctx.fillStyle = col
    ctx.globalAlpha = 0.5 + seedRand() * 0.5
    ctx.fillRect(x - s / 2, y - s / 2, s, s)
  }
  ctx.globalAlpha = 1
  if (item.slot === 'victory') {
    ctx.font = '64px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('🏆', 120, 92)
  }
  return c.toDataURL('image/png')
}

// Schrittweise erzeugen (wenige Bilder pro Frame), damit große Listen die Oberfläche nicht einfrieren.
// version ist reaktiv: Komponenten rendern neu, sobald weitere Bilder fertig sind.
const version = ref(0)
const queue = []
let scheduled = false
const PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

function pump() {
  scheduled = false
  const t0 = performance.now()
  while (queue.length && performance.now() - t0 < 12) {
    const id = queue.shift()
    if (!cache.has(id)) renderThumb(id)
  }
  version.value++
  if (queue.length) schedule()
}
function schedule() {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(pump)
}

/** Vorschaubild (Data-URL) für einen Gegenstand oder die Werksausstattung eines Slots ('default:<slot>'). */
export function itemThumb(id) {
  void version.value
  if (cache.has(id)) return cache.get(id)
  if (!queue.includes(id)) queue.push(id)
  schedule()
  return PLACEHOLDER
}

function renderThumb(id) {
  let item = COSMETIC_BY_ID[id]
  if (!item && id.startsWith('default:')) item = { id, slot: id.slice(8), look: {} }
  if (!item) return ''
  let url
  if (!VIEWS[item.slot]) {
    url = fxThumb({ ...item, look: { ...resolveLook({})[item.slot], ...item.look } })
  } else {
    const { renderer, scene, camera } = ensure()
    const model = createKartModel(resolveLook(item.look && COSMETIC_BY_ID[id] ? { [item.slot]: id } : {}), { quality: 1 })
    scene.add(model.root)
    model.update({ v: 0, steer: 0.25, grounded: 1 }, 0.016)
    const [d, el, az, tgt] = VIEWS[item.slot]
    camera.position.set(tgt[0] + Math.sin(az) * Math.cos(el) * d, tgt[1] + Math.sin(el) * d, tgt[2] + Math.cos(az) * Math.cos(el) * d)
    camera.lookAt(tgt[0], tgt[1], tgt[2])
    renderer.setClearColor('#181437', 1)
    renderer.render(scene, camera)
    url = renderer.domElement.toDataURL('image/png')
    model.dispose()
  }
  cache.set(id, url)
  return url
}

export function disposeThumbRenderer() {
  queue.length = 0
  if (!r) return
  r.scene.environment?.dispose()
  r.renderer.dispose()
  r.renderer.forceContextLoss()
  r = null
}
