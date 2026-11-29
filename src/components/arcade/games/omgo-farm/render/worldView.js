// Darstellung der Farm: übersetzt den Spielstand (Objekte, Beete, Pflanzen, Grundstücke) in instanzierte
// Voxel-Meshes. Ändert sich etwas, wird nur die betroffene Ebene neu belegt (Objekte / Beete).
// Außerdem: Grasbüschel-Streuung, Waldrand-Kulisse, Seilzäune an gesperrten Grundstücken, Lichtpunkte für
// die Nacht, Auswahl-Proxys (Raycast gegen Boxen statt gegen tausende Dreiecke) und kleine Animationen
// (Wackeln beim Hacken, "Puff" beim Fällen).
import * as THREE from 'three'
import { InstanceLayers, placeMatrix } from './instances.js'
import { assetGroup } from './materials.js'
import { objectModelKey } from '../assets/index.js'
import { OBJECTS, treeScale } from '../shared/objects.js'
import { stageOf } from '../shared/crops.js'
import { RECIPES, jobReady } from '../shared/processing.js'
import { ITEMS } from '../shared/items.js'
import { isQuarry } from '../shared/helperInfo.js'
import {
  REGIONS,
  regionAt,
  islandInside,
  isShoreTile,
  borderScenery,
  EDGE_OBJECT_TYPES,
  tileIndex,
  W,
  H,
  POND,
  pondDist,
} from '../shared/world.js'
import { hash2 } from '../shared/rng.js'
import { VOXEL } from '../shared/config.js'
import { WATER_Y } from '../assets/terrain.js'

const PROXY_KINDS = new Set([
  'tree',
  'rock',
  'stump',
  'bush',
  'log',
  'building',
  'decor',
  'forage',
  'machine',
  'helper',
])

export function createWorldView({ scene, library, materials, ground, getState, rt, particles }) {
  const root = new THREE.Group()
  scene.add(root)
  const objects = new InstanceLayers(root, library, materials)
  const soilLayer = new InstanceLayers(root, library, materials, { castShadow: false })
  const cropLayer = new InstanceLayers(root, library, materials)
  const grassLayer = new InstanceLayers(root, library, materials, { castShadow: false })
  const staticLayer = new InstanceLayers(root, library, materials)
  const borderLayer = new InstanceLayers(root, library, materials)

  let proxies = []
  let lightList = []
  let treeList = []
  let flowerSpots = []
  let chimney = null
  let machineList = []
  let machineLights = []
  const shakes = []
  const effects = []

  // ---------- Unveränderliches ----------
  function buildStatic() {
    const entries = new Map()
    const add = (key, matrix, ref = null) => {
      if (!library.get(key)) return
      if (!entries.has(key)) entries.set(key, [])
      entries.get(key).push({ matrix, ref })
    }
    for (const s of borderScenery()) {
      if (EDGE_OBJECT_TYPES.has(s.type)) continue // liegt als echtes Objekt im Spielstand
      const sc = 0.9 + hash2(Math.round(s.x * 10), Math.round(s.z * 10), 3) * 0.28
      add(objectModelKey(s.type, s.v), placeMatrix(s.x, 0, s.z, 0, sc))
      if (s.type.startsWith('tree')) treeList.push({ type: s.type, x: s.x, z: s.z, border: true })
    }
    add('pond', placeMatrix(0, 0, 0))
    add('island', placeMatrix(0, 0, 0))
    // Seerosenblätter
    for (let k = 0; k < 7; k++) {
      const a = k * 2.39 + 0.4
      const r = 0.35 + (k % 3) * 0.2
      const x = POND.cx + Math.cos(a) * POND.rx * r
      const z = POND.cz + Math.sin(a) * POND.rz * r
      if (pondDist(x, z) < 0.85)
        add(`lily:${k % 2}`, placeMatrix(x, WATER_Y + VOXEL * 0.4, z, 0, 0.9 + (k % 3) * 0.15))
    }
    staticLayer.sync(entries)
  }

  // ---------- Objekte ----------
  function objectMatrix(o) {
    const def = OBJECTS[o.type]
    const [w, d] = def.size
    const cx = o.i + w / 2
    const cz = o.j + d / 2
    if (['tree', 'bush', 'rock', 'stump'].includes(def.kind)) {
      const h = hash2(o.uid, o.i, 9)
      return placeMatrix(
        cx + (h - 0.5) * 0.14,
        0,
        cz + (hash2(o.j, o.uid, 4) - 0.5) * 0.14,
        0,
        (0.92 + h * 0.16) * (def.kind === 'tree' ? treeScale(o.g) : 1),
      )
    }
    if (def.kind === 'decor' || def.kind === 'machine' || def.kind === 'helper')
      return placeMatrix(cx, 0, cz, (o.rot * Math.PI) / 2)
    return placeMatrix(cx, 0, cz)
  }

  function refreshObjects() {
    const state = getState()
    const entries = new Map()
    const add = (layerEntries, key, matrix, ref = null) => {
      if (!library.get(key)) return
      if (!layerEntries.has(key)) layerEntries.set(key, [])
      layerEntries.get(key).push({ matrix, ref })
    }
    proxies = []
    lightList = []
    machineList = []
    treeList = treeList.filter((t) => t.border)
    flowerSpots = []
    chimney = null
    const fenceAt = new Set(
      state.objects.filter((o) => o.type === 'fence').map((o) => tileIndex(o.i, o.j)),
    )
    for (const o of state.objects) {
      const def = OBJECTS[o.type]
      const key = objectModelKey(o.type, o.v, o.g)
      const m = objectMatrix(o)
      add(entries, key, m, o.uid)
      const [w, d] = def.size
      const cx = o.i + w / 2
      const cz = o.j + d / 2
      if (o.type === 'fence') {
        if (fenceAt.has(tileIndex(o.i + 1, o.j)))
          add(entries, 'fence:rail', placeMatrix(cx, 0, cz, 0), o.uid)
        if (fenceAt.has(tileIndex(o.i, o.j + 1)))
          add(entries, 'fence:rail', placeMatrix(cx, 0, cz, -Math.PI / 2), o.uid)
      }
      const asset = library.get(key)
      if (asset && PROXY_KINDS.has(def.kind)) {
        const box = asset.box.clone().applyMatrix4(m)
        proxies.push({ uid: o.uid, box, i: o.i, j: o.j, w, d })
      }
      // Steinbrüche laufen bei den Geräten mit: Staub beim Graben, schwebender Stein bei Vorrat
      if ((def.kind === 'machine' || isQuarry(o.type)) && asset)
        machineList.push({
          quarry: isQuarry(o.type),
          uid: o.uid,
          x: cx,
          z: cz,
          top: asset.box.max.y,
          vent: asset.meta?.vent ? new THREE.Vector3(...asset.meta.vent).applyMatrix4(m) : null,
          lights: (asset.meta?.lights ?? []).map((l) =>
            new THREE.Vector3(l[0], l[1], l[2]).applyMatrix4(m),
          ),
        })
      else if (asset?.meta?.lights)
        for (const l of asset.meta.lights)
          lightList.push(new THREE.Vector3(l[0], l[1], l[2]).applyMatrix4(m))
      if (asset?.meta?.chimney) chimney = new THREE.Vector3(...asset.meta.chimney).applyMatrix4(m)
      if (def.kind === 'tree') treeList.push({ type: o.type, x: cx, z: cz })
      if (def.kind === 'flower') flowerSpots.push({ x: cx, z: cz })
    }
    objects.sync(entries)
    refreshGrass()
    refreshBorders()
    refreshMachines()
  }

  // ---------- Geräte: Zustand (leer / arbeitet / fertig) ----------
  const indicators = new Map() // uid → { root, item, phase }
  function refreshMachines() {
    machineLights = []
    const alive = new Set()
    for (const m of machineList) {
      const o = rt.byUid.get(m.uid)
      if (m.quarry) {
        const n = Object.values(o?.store ?? {}).reduce((a, b) => a + b, 0)
        m.state = !o ? 'idle' : n > 0 ? 'ready' : 'work'
      } else m.state = !o?.job ? 'idle' : jobReady(o) ? 'ready' : 'work'
      if (m.state === 'work') machineLights.push(...m.lights)
      if (m.state !== 'ready') continue
      const out = m.quarry ? 'stone' : RECIPES[o.job.r].out
      alive.add(m.uid)
      const cur = indicators.get(m.uid)
      if (cur?.item === out) {
        cur.m = m
        continue
      }
      if (cur) root.remove(cur.root)
      const asset = library.get(ITEMS[out].icon)
      if (!asset) continue
      const g = assetGroup(asset, materials, { shadows: false }).root
      g.scale.setScalar(0.6)
      root.add(g)
      indicators.set(m.uid, { root: g, item: out, phase: (m.uid * 1.7) % 6, m })
    }
    for (const [uid, ind] of indicators)
      if (!alive.has(uid)) {
        root.remove(ind.root)
        indicators.delete(uid)
      }
  }

  let steamT = 0
  function updateMachines(dt, time) {
    for (const ind of indicators.values()) {
      const m = ind.m
      ind.root.position.set(m.x, m.top + 0.28 + Math.sin(time * 2.4 + ind.phase) * 0.06, m.z)
      ind.root.rotation.y = time * 1.2 + ind.phase
    }
    steamT -= dt
    if (steamT > 0) return
    steamT = 0.45
    for (const m of machineList) {
      if (m.state === 'work' && m.quarry) {
        if (Math.random() < 0.25)
          particles.emit('dust', { x: m.x - 0.25, y: 0.25, z: m.z - 0.25 }, { n: 1, spread: 0.6 })
      } else if (m.state === 'work') {
        if (m.vent) particles.emit('steam', m.vent, { n: 1, spread: 0.05 })
        else particles.emit('dust', { x: m.x, y: 0.3, z: m.z }, { n: 1, spread: 0.5 })
      } else if (m.state === 'ready' && Math.random() < 0.5)
        particles.emit(
          'sparkle',
          { x: m.x, y: m.top + 0.2, z: m.z },
          { n: 1, speed: [0.05, 0.2], up: [0.2, 0.5] },
        )
    }
  }

  // ---------- Grasbüschel ----------
  function refreshGrass() {
    const state = getState()
    const entries = new Map()
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        if (rt.occ[tileIndex(i, j)] || state.soil[tileIndex(i, j)] || isShoreTile(i, j)) continue
        const h = hash2(i, j, 17)
        const n = h < 0.42 ? 1 : h < 0.55 ? 2 : 0
        for (let k = 0; k < n; k++) {
          const x = i + 0.15 + hash2(i, j, 30 + k) * 0.7
          const z = j + 0.15 + hash2(j, i, 40 + k) * 0.7
          if (!islandInside(x, z)) continue
          const key = `grass:${Math.floor(hash2(i + k, j, 5) * 4)}`
          if (!entries.has(key)) entries.set(key, [])
          entries.get(key).push({ matrix: placeMatrix(x, 0, z, 0, 0.8 + hash2(k, i, j) * 0.5) })
        }
      }
    grassLayer.sync(entries)
  }

  // ---------- Grundstücksgrenzen ----------
  function refreshBorders() {
    const state = getState()
    const locked = (i, j) => {
      const r = regionAt(i, j)
      return !!r && r.cost > 0 && !state.regions[r.id]
    }
    const open = (i, j) => {
      const r = regionAt(i, j)
      return !!r && (r.cost === 0 || !!state.regions[r.id])
    }
    const entries = new Map()
    const add = (key, matrix) => {
      if (!entries.has(key)) entries.set(key, [])
      entries.get(key).push({ matrix })
    }
    const posts = new Set()
    const post = (x, z) => {
      const k = `${x},${z}`
      if (posts.has(k)) return
      posts.add(k)
      add('border:post', placeMatrix(x, 0, z))
    }
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        if (i + 1 < W && ((open(i, j) && locked(i + 1, j)) || (locked(i, j) && open(i + 1, j)))) {
          add('border:rope', placeMatrix(i + 1, 0, j, -Math.PI / 2))
          post(i + 1, j)
          post(i + 1, j + 1)
        }
        if (j + 1 < H && ((open(i, j) && locked(i, j + 1)) || (locked(i, j) && open(i, j + 1)))) {
          add('border:rope', placeMatrix(i, 0, j + 1, 0))
          post(i, j + 1)
          post(i + 1, j + 1)
        }
      }
    for (const r of REGIONS) {
      if (!r.sign || state.regions[r.id]) continue
      add('sign', placeMatrix(r.sign[0] + 0.5, 0, r.sign[1] + 0.5))
      proxies.push({
        sign: r.id,
        box: new THREE.Box3(
          new THREE.Vector3(r.sign[0] + 0.1, 0, r.sign[1] + 0.3),
          new THREE.Vector3(r.sign[0] + 0.9, 1.3, r.sign[1] + 0.7),
        ),
        i: r.sign[0],
        j: r.sign[1],
        w: 1,
        d: 1,
      })
    }
    borderLayer.sync(entries)
  }

  // ---------- Beete & Pflanzen ----------
  function refreshSoil() {
    const state = getState()
    const soil = new Map()
    const crops = new Map()
    const add = (map, key, matrix, ref) => {
      if (!map.has(key)) map.set(key, [])
      map.get(key).push({ matrix, ref })
    }
    for (const [k, s] of Object.entries(state.soil)) {
      const idx = Number(k)
      const i = idx % W
      const j = Math.floor(idx / W)
      add(
        soil,
        `soil:${s.w ? 'wet' : 'dry'}:${(i * 7 + j * 3) % 2}`,
        placeMatrix(i + 0.5, 0, j + 0.5),
        idx,
      )
      if (s.crop)
        add(
          crops,
          `crop:${s.crop.id}:${stageOf(s.crop.id, s.crop.g)}`,
          placeMatrix(i + 0.5, 2 * VOXEL, j + 0.5),
          idx,
        )
    }
    soilLayer.sync(soil)
    cropLayer.sync(crops)
  }

  /** Alles neu (Start, Laden) */
  function rebuild() {
    const state = getState()
    refreshObjects()
    refreshSoil()
    ground.paint(state, rt)
  }

  // ---------- Effekte ----------
  function hit(uid) {
    const h = objects.find(uid)
    const o = rt.byUid.get(uid)
    if (!h || !o) return
    shakes.push({ hit: h, base: objectMatrix(o), t: 0 })
  }

  /** Gefälltes/abgebautes Objekt verschwindet mit kleinem Kippen und Partikel-Puff */
  function poof(objType, i, j, v, kind, g = null) {
    const key = objectModelKey(objType, v, g)
    const asset = library.get(key)
    if (!asset) return
    const { root } = assetGroup(asset, materials, { cull: true })
    const def = OBJECTS[objType]
    root.position.set(i + def.size[0] / 2, 0, j + def.size[1] / 2)
    root.scale.setScalar(treeScale(g))
    root.add(new THREE.Object3D())
    scene.add(root)
    effects.push({ root, t: 0, tree: kind === 'tree' })
    const top = asset.box.max.y
    if (kind === 'tree') {
      particles.emit(
        'leaf',
        { x: root.position.x, y: top * 0.65, z: root.position.z },
        { n: 26, spread: 1.1, speed: [0.6, 1.6] },
      )
      particles.emit('wood', { x: root.position.x, y: 0.3, z: root.position.z }, { n: 12 })
    }
  }

  const tmpM = new THREE.Matrix4()
  const tmpV = new THREE.Vector3()
  function update(dt, time = 0) {
    updateMachines(dt, time)
    for (let k = shakes.length - 1; k >= 0; k--) {
      const s = shakes[k]
      s.t += dt
      const t = s.t / 0.38
      if (t >= 1) {
        objects.setMatrix(s.hit, s.base)
        shakes.splice(k, 1)
        continue
      }
      const amp = (1 - t) * 0.045
      tmpM.copy(s.base)
      tmpV.setFromMatrixPosition(tmpM)
      tmpM.setPosition(
        tmpV.x + Math.sin(t * 30) * amp,
        tmpV.y,
        tmpV.z + Math.cos(t * 26) * amp * 0.6,
      )
      objects.setMatrix(s.hit, tmpM)
    }
    for (let k = effects.length - 1; k >= 0; k--) {
      const e = effects[k]
      e.t += dt
      const t = e.t / (e.tree ? 0.55 : 0.3)
      if (t >= 1) {
        scene.remove(e.root)
        effects.splice(k, 1)
        continue
      }
      if (e.tree) e.root.rotation.x = -Math.min(1, t * 1.6) * 0.3
      const s = t < 0.35 ? 1 + t * 0.15 : Math.max(0, 1 - (t - 0.35) / 0.65)
      e.root.scale.set(s, s, s)
    }
  }

  // ---------- Auswahl ----------
  const tmpHit = new THREE.Vector3()
  /** Nächstes Objekt entlang des Strahls (Proxy-Boxen) */
  function pick(ray) {
    let best = null
    let bestD = Infinity
    for (const p of proxies) {
      if (!ray.intersectBox(p.box, tmpHit)) continue
      const d = tmpHit.distanceToSquared(ray.origin)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    return best ? { ...best, dist: Math.sqrt(bestD) } : null
  }

  function setShadows(on) {
    for (const l of [objects, cropLayer, staticLayer, borderLayer]) l.setShadows(on)
  }

  buildStatic()

  return {
    rebuild,
    refreshObjects,
    refreshSoil,
    hit,
    poof,
    update,
    pick,
    setShadows,
    lights: () => (machineLights.length ? [...lightList, ...machineLights] : lightList),
    refreshMachines,
    chimney: () => chimney,
    trees: (type, focus) =>
      treeList.filter(
        (t) =>
          (!type || t.type === type) &&
          Math.abs(t.x - focus.x) < 12 &&
          Math.abs(t.z - focus.z) < 10,
      ),
    flowerSpots: () => flowerSpots,
    fireflySpots: (focus) => [
      { x: POND.cx, z: POND.cz },
      ...treeList.filter((t) => Math.abs(t.x - focus.x) < 10 && Math.abs(t.z - focus.z) < 8),
    ],
    dispose() {
      for (const l of [objects, soilLayer, cropLayer, grassLayer, staticLayer, borderLayer])
        l.dispose()
      for (const e of effects) scene.remove(e.root)
      for (const ind of indicators.values()) root.remove(ind.root)
      scene.remove(root)
    },
  }
}
