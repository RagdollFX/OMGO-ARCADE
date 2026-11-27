// Voxel-Cosmetics für alle Tierarten. Entworfen in Voxeln für den Axolotl-Kopf (15 Voxel breit) und über
// die Anker des Rigs (anchors.hat/face/neck/back, userData.scale) an jede Tierart angepasst.
// userData.anim: 'flap' (Flügel), 'sway' (Umhang), 'float' (schwebt, z. B. Heiligenschein)
import * as THREE from 'three'
import { VoxelShape } from './voxel.js'
import { propMaterial, glowMaterial } from './materials.js'
import { ITEM_BY_ID } from '../shared/items.js'

const roles = (colors) => Object.fromEntries(colors.map((c, i) => [`c${i}`, c]))

function mesh(shape, item, origin = [0, 0, 0], extra = {}) {
  const geo = shape.build({ palette: { ...roles(item.colors), black: '#141014', white: '#ffffff', green: '#5fbf6a', yellow: '#ffd23f' }, origin, jitter: 0.02 })
  const m = new THREE.Mesh(geo, propMaterial({ metal: !!item.metal, emissive: !!item.emissive, pearl: !!item.pearl, ...extra }))
  m.castShadow = true
  return m
}

/** Ring (in der xz-Ebene) mit Radius r, Dicke in Voxeln. */
function ring(s, r, y, color, thick = 1, h = 1) {
  for (let x = -r - 1; x <= r; x++)
    for (let z = -r - 1; z <= r; z++) {
      const d = Math.hypot(x + 0.5, z + 0.5)
      if (d <= r + 0.5 && d >= r + 0.5 - thick) for (let k = 0; k < h; k++) s.set(x, y + k, z, typeof color === 'function' ? color(x, z) : color)
    }
}

/** Untere Bogenhälfte in der xy-Ebene (für Halsschmuck vor der Brust). */
function arc(s, rx, ry, cy, color, z0 = 0, zDepth = 1, from = Math.PI * 1.05, to = Math.PI * 1.95) {
  const steps = 60
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps
    const x = Math.round(Math.cos(a) * rx - 0.5)
    const y = Math.round(cy + Math.sin(a) * ry)
    for (let z = z0; z < z0 + zDepth; z++) s.set(x, y, z, typeof color === 'function' ? color(i, x, y) : color)
  }
}

const HATS = {
  party(item) {
    const s = new VoxelShape()
    for (let y = 0; y < 8; y++) {
      const r = 3.6 - y * 0.42
      for (let x = -4; x <= 3; x++) for (let z = -4; z <= 3; z++) if (Math.hypot(x + 0.5, z + 0.5) <= r) s.set(x, y, z, y % 3 === 1 ? 'c1' : 'c0')
    }
    s.box(-1, 8, -1, 0, 9, 0, 'c1')
    const m = mesh(s, item)
    m.rotation.z = 0.22
    m.position.x = 1
    return m
  },
  beanie(item) {
    const s = new VoxelShape()
    s.ellipsoid(0, 0, 0, 6.6, 4.4, 5.6, (x, y) => (y <= 0 ? 'c1' : y % 2 ? 'c0' : 'c0'), (x, y) => y >= -1)
    s.ellipsoid(0, 5, 0, 1.8, 1.8, 1.8, 'c1')
    return mesh(s, item, [0, 0.6, 0])
  },
  flowers(item) {
    const s = new VoxelShape()
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      const x = Math.round(Math.cos(a) * 6.4)
      const z = Math.round(Math.sin(a) * 5.0)
      const petal = `c${[0, 2, 0, 2, 0, 2, 0, 2, 0][i]}`
      s.set(x, 1, z, 'c1')
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.set(x + dx, 1, z + dz, petal)
      s.set(x, 0, z, 'c3')
    }
    return mesh(s, item)
  },
  frog(item) {
    const s = new VoxelShape()
    s.ellipsoid(0, 0, 0, 6.6, 4.2, 5.6, 'c0', (x, y) => y >= -1)
    for (const sx of [-4, 3]) {
      s.box(sx, 3, -1, sx + 1, 5, 0, 'c1')
      s.set(sx + (sx < 0 ? 0 : 1), 4, 1, 'c2')
    }
    s.box(-2, 0, 5, 1, 0, 5, 'c2')
    return mesh(s, item, [0, 0.6, 0])
  },
  tophat(item) {
    const s = new VoxelShape()
    ring(s, 5.5, 0, 'c0', 3)
    for (let y = 1; y <= 7; y++) ring(s, 3.5, y, y === 1 || y === 2 ? 'c1' : 'c0', 4)
    s.box(-3, 7, -3, 2, 7, 2, (x, y, z) => (Math.hypot(x + 0.5, z + 0.5) <= 3.5 ? 'c0' : null))
    const m = mesh(s, item)
    m.rotation.z = -0.12
    return m
  },
  wizard(item) {
    const s = new VoxelShape()
    ring(s, 6.5, 0, 'c0', 3)
    for (let y = 1; y < 10; y++) {
      const r = 4.6 - y * 0.45
      const bend = y > 6 ? (y - 6) * 0.9 : 0
      for (let x = -5; x <= 4; x++)
        for (let z = -5; z <= 4; z++) if (Math.hypot(x + 0.5, z + 0.5 + bend) <= r) s.set(x, y, z, (x * 7 + y * 3 + z * 5) % 11 === 0 ? 'c1' : 'c0')
    }
    return mesh(s, item)
  },
  halo(item) {
    const s = new VoxelShape()
    ring(s, 4.5, 0, 'c0', 1)
    const m = new THREE.Mesh(s.build({ palette: roles(item.colors), jitter: 0 }), glowMaterial(item.colors[0], 1.4))
    m.position.y = 4
    m.userData.anim = 'float'
    return m
  },
  crown(item) {
    const s = new VoxelShape()
    for (let y = 0; y < 3; y++) ring(s, 4, y, 'c0', 1)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const x = Math.round(Math.cos(a) * 4.0 - 0.5)
      const z = Math.round(Math.sin(a) * 4.0 - 0.5)
      if (i % 2 === 0) s.set(x, 3, z, 'c0').set(x, 4, z, 'c0')
      s.set(x, 1, z, i % 4 === 0 ? 'c1' : i % 2 ? 'c0' : 'c2')
    }
    return mesh(s, item)
  },
}

function glassesFrame(s, cx, color, lens, shape = 'square') {
  // Rahmen 5×4 um ein Auge
  for (let x = -2; x <= 2; x++)
    for (let y = -2; y <= 1; y++) {
      const edge = x === -2 || x === 2 || y === -2 || y === 1
      let inside = true
      if (shape === 'round' && (x === -2 || x === 2) && (y === -2 || y === 1)) inside = false
      if (shape === 'heart') {
        const hx = Math.abs(x)
        inside = !(y === 1 && hx === 0) && !(y === -2 && hx >= 1)
      }
      if (shape === 'star') inside = (Math.abs(x) <= 0 || y >= -1) && !(y === 1 && Math.abs(x) === 1) && !(y === -2 && Math.abs(x) === 1)
      if (!inside) continue
      if (edge) s.set(cx + x, y, 0, color)
      else if (lens) s.set(cx + x, y, 0, lens)
    }
}

const GLASSES = {
  round(item, es) {
    const s = new VoxelShape()
    const off = Math.round(es)
    glassesFrame(s, off, 'c0', null, 'round')
    glassesFrame(s, -off - 1, 'c0', null, 'round')
    for (let x = -off + 2; x <= off - 3; x++) s.set(x, 0, 0, 'c0')
    return mesh(s, item, [0, -0.2, -0.6])
  },
  sun(item, es) {
    const s = new VoxelShape()
    const off = Math.round(es)
    glassesFrame(s, off, 'c1', 'c0')
    glassesFrame(s, -off - 1, 'c1', 'c0')
    for (let x = -off + 2; x <= off - 3; x++) s.set(x, 1, 0, 'c1')
    return mesh(s, item, [0, -0.2, -0.6])
  },
  heart(item, es) {
    const s = new VoxelShape()
    const off = Math.round(es)
    glassesFrame(s, off, 'c0', 'c1', 'heart')
    glassesFrame(s, -off - 1, 'c0', 'c1', 'heart')
    for (let x = -off + 2; x <= off - 3; x++) s.set(x, 0, 0, 'c0')
    return mesh(s, item, [0, -0.2, -0.6])
  },
  star(item, es) {
    const s = new VoxelShape()
    const off = Math.round(es)
    glassesFrame(s, off, 'c1', 'c0', 'star')
    glassesFrame(s, -off - 1, 'c1', 'c0', 'star')
    for (let x = -off + 2; x <= off - 3; x++) s.set(x, 0, 0, 'c1')
    return mesh(s, item, [0, -0.2, -0.6])
  },
  monocle(item, es) {
    const s = new VoxelShape()
    const off = Math.round(es)
    glassesFrame(s, off, 'c0', null, 'round')
    for (let y = -3; y >= -7; y--) s.set(off + 2, y, 0, y % 2 ? 'c0' : null)
    return mesh(s, item, [0, -0.2, -0.6])
  },
}

const NECK = {
  bow(item) {
    const s = new VoxelShape()
    s.box(-1, -1, 0, 0, 0, 1, 'c0')
    for (const side of [-1, 1]) {
      for (let i = 1; i <= 3; i++) for (let y = -i; y < i; y++) s.set(side > 0 ? i : -i - 1, y, 0, 'c0').set(side > 0 ? i : -i - 1, y, 1, 'c0')
    }
    s.set(-1, -2, 0, 'c0').set(0, -2, 0, 'c0').set(-2, -3, 0, 'c0').set(1, -3, 0, 'c0')
    const m = mesh(s, item)
    return m
  },
  bell(item, r) {
    const s = new VoxelShape()
    arc(s, r, 3, 3, 'c0', 0, 1)
    s.ellipsoid(0, -1, 0.5, 1.6, 1.8, 1.6, 'c1')
    return mesh(s, item)
  },
  scarf(item, r) {
    const s = new VoxelShape()
    arc(s, r + 0.5, 3.5, 3.5, (i) => (Math.floor(i / 6) % 2 ? 'c1' : 'c0'), -1, 2)
    s.box(r - 2, -4, 0, r - 1, 0, 0, (x, y) => (Math.abs(y) % 2 ? 'c1' : 'c0'))
    return mesh(s, item)
  },
  bandana(item, r) {
    const s = new VoxelShape()
    arc(s, r, 3, 3, 'c0', 0, 1)
    for (let y = 0; y >= -3; y--) for (let x = -3 - y; x <= 2 + y; x++) s.set(x, y, 1, (x + y) % 3 === 0 ? 'c1' : 'c0')
    return mesh(s, item)
  },
  pearls(item, r) {
    const s = new VoxelShape()
    arc(s, r, 3.2, 3, (i) => (i % 3 === 2 ? null : 'c0'), 0, 1)
    s.ellipsoid(0, -1, 0.5, 1.2, 1.2, 1.2, 'c0')
    return mesh(s, item)
  },
}

const BACK = {
  backpack(item) {
    const s = new VoxelShape()
    s.box(-3, 0, -3, 2, 4, 2, 'c0')
    s.box(-3, 3, 1, 2, 4, 3, 'c1')
    s.box(-1, 2, 3, 0, 2, 3, 'yellow')
    s.box(-4, -2, 0, -4, 3, 0, 'c1')
    s.box(3, -2, 0, 3, 3, 0, 'c1')
    return mesh(s, item)
  },
  cape(item, w) {
    const s = new VoxelShape()
    const hw = Math.round(w / 2) + 1
    for (let z = 0; z >= -11; z--)
      for (let x = -hw - 1; x <= hw; x++) {
        const edge = x === -hw - 1 || x === hw
        const droop = edge ? -1 : 0
        s.set(x, droop, z, z === 0 || edge ? 'c1' : 'c0')
        if (edge) s.set(x, droop - 1, z, 'c0')
      }
    const m = mesh(s, item, [0, 0, -3])
    const g = new THREE.Group()
    g.add(m)
    g.position.z = 3
    m.userData.anim = 'sway'
    return g
  },
  shell(item) {
    const s = new VoxelShape()
    s.ellipsoid(0, 3, -1, 4, 4.2, 3.6, (x, y, z) => (Math.floor(Math.hypot(y - 3, z + 1) * 1.2 + Math.atan2(y - 3, z + 1) * 1.2) % 2 ? 'c1' : 'c0'))
    return mesh(s, item)
  },
  butterfly(item) {
    const g = new THREE.Group()
    for (const side of [-1, 1]) {
      const s = new VoxelShape()
      for (let x = 0; x < 6; x++) for (let y = 0; y < 6 - x * 0.5; y++) s.set(side > 0 ? x : -x - 1, y, 0, (x + y) % 3 === 0 ? 'c1' : 'c0')
      for (let x = 0; x < 4; x++) for (let y = -1; y > -4 + x * 0.6; y--) s.set(side > 0 ? x : -x - 1, y, 0, 'c1')
      const m = mesh(s, item)
      const p = new THREE.Group()
      p.add(m)
      p.position.set(side * 0.5, 1, -1)
      p.rotation.set(0.3, -side * 0.5, side * 0.5)
      p.userData.anim = 'flap'
      p.userData.side = side
      p.userData.base = p.rotation.clone()
      g.add(p)
    }
    return g
  },
  angel(item) {
    const g = new THREE.Group()
    for (const side of [-1, 1]) {
      const s = new VoxelShape()
      for (let x = 0; x < 8; x++) {
        const h = Math.max(1, 6 - Math.abs(x - 3) - (x > 4 ? x - 4 : 0))
        for (let y = 0; y < h; y++) s.set(side > 0 ? x : -x - 1, y - (x > 5 ? 1 : 0), 0, y === h - 1 ? 'c1' : 'c0')
      }
      const m = mesh(s, item)
      const p = new THREE.Group()
      p.add(m)
      p.position.set(side * 1, 1, -1)
      p.rotation.set(0.25, -side * 0.6, side * 0.4)
      p.userData.anim = 'flap'
      p.userData.side = side
      p.userData.base = p.rotation.clone()
      g.add(p)
    }
    return g
  },
}

/** Mesh eines Cosmetics (ohne Anker) – auch für Vorschaubilder. */
export function buildCosmetic(itemId, anchorData = {}) {
  const item = ITEM_BY_ID[itemId]
  if (!item || item.category !== 'cosmetic' || item.slot === 'skin') return null
  if (item.slot === 'hat') return HATS[item.model]?.(item) ?? null
  if (item.slot === 'glasses') return GLASSES[item.model]?.(item, anchorData.eyeSpacing ?? 4.3) ?? null
  if (item.slot === 'neck') return NECK[item.model]?.(item, Math.round(anchorData.radius ?? 4)) ?? null
  if (item.slot === 'back') return BACK[item.model]?.(item, anchorData.width ?? 9) ?? null
  return null
}

/** Cosmetics eines Looks an die Anker eines Rigs hängen. Gibt die erzeugten Objekte zurück (für dispose). */
export function attachCosmetics(rig, look) {
  const attached = []
  for (const slot of ['hat', 'glasses', 'neck', 'back']) {
    const id = look[slot]
    if (!id) continue
    const target = rig.anchors[slot === 'glasses' ? 'face' : slot]
    if (!target) continue
    const obj = buildCosmetic(id, target.userData)
    if (!obj) continue
    const sc = target.userData.scale ?? 1
    // Brillen sitzen im Gesicht: Breite folgt dem Augenabstand, nicht dem Kopf
    if (slot !== 'glasses') obj.scale.setScalar(sc)
    target.add(obj)
    attached.push(obj)
  }
  return attached
}
