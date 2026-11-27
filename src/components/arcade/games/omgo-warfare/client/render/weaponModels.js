// Render-only meshes. Coordinates in the shape builders are thousandths of a
// scene unit. The public attachment points below are in scene units.
import * as THREE from 'three'
import { batch, loft, outline, panel } from './facetedGeometry.js'
import { getSkinMaterials } from './skinMaterials.js'

const MODELS = {
  ar: { muzzle: [0, 0.02, -0.77], sight: { y: 0.112, z: -0.12 }, grip: [0.015, -0.078, 0.024], fore: [-0.017, -0.026, -0.36] },
  smg: { muzzle: [0, 0.012, -0.45], sight: { y: 0.094, z: -0.07 }, grip: [0.015, -0.078, 0.018], fore: [-0.012, -0.055, -0.18] },
  // bolt = Drehpunkt des Kammerverschlusses (Laufachse), knob = Kugelgriff relativ dazu, port = Auswurffenster
  sniper: { muzzle: [0, 0.015, -1.03], sight: { y: 0.1, z: -0.08 }, grip: [0.016, -0.082, 0.043], fore: [-0.017, -0.028, -0.36], bolt: [0, 0.02, 0], knob: [0.061, -0.003, 0.061], port: [0.04, 0.02, -0.012] },
  shotgun: { muzzle: [0, 0.03, -0.72], sight: { y: 0.066, z: 0 }, grip: [0.017, -0.078, 0.035], fore: [-0.017, -0.039, -0.4] },
  pistol: { muzzle: [0, 0.035, -0.17], sight: { y: 0.078, z: 0.03 }, grip: [0.012, -0.055, 0.03], fore: [-0.02, -0.072, 0.024] },
}

const geoCache = new Map()
const dotMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff382b).multiplyScalar(2), toneMapped: false })
const rubber = new THREE.MeshStandardMaterial({ color: 0x272c32, roughness: 0.88 })
const steel = new THREE.MeshStandardMaterial({ color: 0x585f66, metalness: 0.62, roughness: 0.39 })
const lens = new THREE.MeshPhysicalMaterial({ color: 0x1d4959, metalness: 0.27, roughness: 0.16, clearcoat: 1 })
const hardware = { dot: dotMaterial, rubber, steel, lens }

function buildGeometries(weapon) {
  if (geoCache.has(weapon)) return geoCache.get(weapon)
  const fixed = {}
  const moving = {}
  const bolt = {}
  // movable: true = Magazin, 'bolt' = Kammerverschluss (Koordinaten relativ zu MODELS[weapon].bolt)
  function add(slot, geometry, x = 0, y = 0, z = 0, movable = false) {
    const parts = movable === 'bolt' ? bolt : movable ? moving : fixed
    geometry.translate(x, y, z).scale(0.001, 0.001, 0.001)
    parts[slot] ??= []
    parts[slot].push(geometry)
  }
  function block(slot, x, y, z, w, h, d, tilt = 0, movable = false) {
    add(slot, panel(w, h, d).rotateX(tilt), x, y, z, movable)
  }
  function tube(slot, y, z, front, rear, depth, x = 0) {
    const geometry = new THREE.CylinderGeometry(front, rear, depth, 12).toNonIndexed()
    geometry.rotateX(-Math.PI / 2)
    geometry.computeVertexNormals()
    add(slot, geometry, x, y, z)
  }
  function rail(y, start, count, pitch, width) {
    block('metal', 0, y, start + (count - 1) * pitch / 2, width - 6, 6, count * pitch)
    for (let i = 0; i < count; i++) block('metal', 0, y + 4, start + i * pitch, width, 5, pitch * 0.66)
  }
  function sight(y, z, base) {
    block('metal', 0, (base + y - 22) / 2, z, 37, y - 22 - base, 52)
    block('rubber', 0, y - 24, z, 57, 10, 49)
    const path = (w, h) => outline(w, h, 0.26).map(([x, dy]) => new THREE.Vector2(x, dy))
    const hood = new THREE.Shape(path(58, 54))
    hood.holes.push(new THREE.Path(path(46, 42).reverse()))
    const frame = new THREE.ExtrudeGeometry(hood, { depth: 22, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 1 })
    add('metal', frame, 0, y, z - 11)
    block('steel', -28, y - 13, z, 7, 12, 13)
    block('dot', 0, y, z - 10, 2.6, 2.6, 1)
  }
  function irons(y, rear, front, base) {
    for (const side of [-1, 1]) {
      block('metal', side * 11, base + (y - base) / 2, rear, 8, y - base, 14)
      block('steel', side * 11, y - 3, rear + 7, 3, 3, 1)
    }
    block('metal', 0, (base + y) / 2, front, 6, y - base, 11)
    block('dot', 0, y - 1.5, front + 5.6, 3.5, 3, 1)
  }
  function grip(z, top, length, w) {
    block('accent', 0, top - length / 2, z, w, length, 48, -0.23)
    for (let i = 0; i < 3; i++) {
      block('rubber', 0, top - length + 14 + i * 14, z + (1 - i) * 3 + 4, w + 2, 4, 47, -0.23)
    }
  }
  function badge(x, y, z) {
    for (const side of [-1, 1]) {
      block('rubber', side * x, y, z, 3, 15, 45)
      for (let i = 0; i < 3; i++) block(i === 0 ? 'glow' : 'steel', side * (x + 2), y, z - 12 + i * 9, 1.5, 7, 4, -0.22)
    }
  }
  function pins(x, y, locations) {
    for (const z of locations) {
      const pin = new THREE.CylinderGeometry(3.4, 3.4, x * 2 + 2, 8).toNonIndexed()
      add('steel', pin.rotateZ(Math.PI / 2), 0, y, z)
    }
  }
  function guard(z, y, length) {
    block('metal', 0, y, z, 11, 7, length)
    block('metal', 0, y + 13, z - length / 2 + 3, 11, 31, 7, 0.15)
  }
  function butt(z, w, h, y) {
    block('rubber', 0, y, z, w, h, 19)
    for (let i = -1; i <= 1; i++) block('metal', 0, y + i * h * 0.24, z + 9, w * 0.72, 3, 3)
  }
  function magazine(y, z, w, h, d, tilt) {
    // Rotate the stamped body, ribs and shoe around the same local origin.
    const stamp = (slot, geometry, dy, dz = 0, dx = 0) =>
      add(slot, geometry.translate(dx, dy, dz).rotateX(tilt), 0, y, z, true)
    stamp('metal', panel(w, h, d), 0)
    for (const side of [-1, 1]) {
      for (const r of [-1, 0, 1]) stamp('metal', panel(4, h * 0.68, 5), -2, r * d * 0.23, side * w / 2)
    }
    stamp('rubber', panel(w + 5, 11, d + 7), -h / 2)
  }

  if (weapon === 'ar') {
    add('body', loft([[-261, 47, 54, 2], [-236, 62, 82], [36, 67, 88], [82, 61, 76, -4], [99, 47, 54, -8]]))
    add('body', loft([[-246, 43, 19, 36], [-217, 56, 36, 35], [60, 64, 38, 32], [101, 55, 28, 23], [120, 47, 16, 16]], 0.37))
    block('metal', 0, 42, 83, 18, 10, 23, 0.19)
    add('accent', loft([[-480, 41, 47], [-461, 59, 65], [-314, 67, 74], [-251, 54, 58]]))
    for (const z of [-464, -299, -260]) block('metal', 0, 1, z, z === -464 ? 59 : 68, z === -464 ? 65 : 73, 12)
    for (let i = 0; i < 4; i++) block('rubber', 0, 13, -433 + i * 31, 64, 9, 17)
    tube('metal', 20, -598, 11, 15, 260)
    tube('steel', 20, -492, 16, 19, 26)
    tube('metal', 20, -736, 20, 17, 68)
    tube('rubber', 20, -768, 12, 12, 5)
    block('metal', 0, 39, -667, 16, 38, 24)
    block('metal', 0, 60, -667, 5, 13, 7)
    add('accent', loft([[75, 46, 48, -13], [128, 54, 58, -14], [280, 60, 96, -30], [319, 60, 108, -34]]))
    add('rubber', loft([[110, 40, 10, 12], [151, 54, 24, 16], [276, 57, 22, 18], [303, 46, 11, 16]]))
    butt(324, 64, 114, -34)
    rail(53, -221, 13, 16, 38)
    sight(112, -120, 60)
    block('metal', 0, -43, -144, 54, 24, 89)
    magazine(-122, -153, 43, 145, 72, 0.15)
    grip(20, -30, 116, 42)
    guard(-41, -72, 84)
    pins(33, -13, [-197, -92, 51])
    badge(33, 6, -43)
  } else if (weapon === 'smg') {
    add('body', loft([[-218, 44, 59], [-193, 62, 87], [44, 64, 92], [83, 46, 67, 3]]))
    block('rubber', 0, 8, -160, 66, 59, 94)
    for (let i = 0; i < 4; i++) block('body', 0, 7, -196 + i * 21, 70, 53, 12)
    tube('metal', 12, -256, 13, 16, 100)
    tube('rubber', 12, -373, 27, 25, 150)
    for (const z of [-439, -418, -315]) tube('metal', 12, z, 28, 28, 7)
    tube('metal', 12, -447, 13, 13, 6)
    for (const x of [-16, 16]) block('steel', x, 0, 145, 10, 15, 155)
    block('accent', 0, 9, 182, 45, 30, 84)
    butt(229, 46, 85, -14)
    rail(47, -160, 13, 15, 36)
    sight(94, -70, 55)
    grip(12, -29, 112, 41)
    block('rubber', 0, -58, -179, 34, 70, 45, -0.14)
    magazine(-128, -87, 36, 176, 48, 0.06)
    guard(-32, -67, 63)
    pins(32, 17, [-89, 51])
    badge(32, -6, 4)
  } else if (weapon === 'sniper') {
    add('body', loft([[-296, 45, 48], [-251, 62, 67], [88, 63, 79], [143, 44, 49, -8]]))
    add('accent', loft([[-502, 39, 34, -14], [-470, 57, 48, -14], [-280, 68, 58, -13], [-129, 61, 40, -20]]))
    tube('metal', 15, -675, 11, 18, 540)
    tube('steel', 15, -517, 18, 21, 29)
    tube('metal', 15, -986, 27, 22, 88)
    tube('rubber', 15, -1028, 14, 14, 4)
    add('accent', loft([[85, 41, 43, -12], [230, 51, 57, -24], [337, 64, 100, -28], [467, 65, 108, -32]]))
    block('rubber', 0, 22, 353, 64, 27, 164)
    butt(473, 69, 114, -31)
    for (const z of [-169, -17]) {
      block('metal', 0, 54, z, 39, 52, 30)
      tube('steel', 100, z, 26, 26, 15)
    }
    tube('metal', 100, -87, 22, 22, 282)
    tube('metal', 100, -252, 39, 22, 73)
    tube('rubber', 100, -284, 40, 40, 17)
    tube('metal', 100, 75, 23, 32, 58)
    tube('rubber', 100, 107, 33, 33, 19)
    tube('steel', 100, 117, 25, 25, 3)
    tube('lens', 100, 119, 21, 21, 2)
    tube('lens', 100, -293, 31, 31, 2)
    block('metal', 0, 127, -90, 25, 19, 26)
    // Auswurffenster (dunkel), wird vom zurückgezogenen Verschluss freigegeben
    block('rubber', 37, 20, -12, 4, 22, 58)
    // Kammerverschluss relativ zur Laufachse (y = 20): Verschlussplatte, Stängel, Kugelgriff
    block('steel', 39, 0, 14, 5, 20, 62, 0, 'bolt')
    block('metal', 39, 0, -16, 6, 23, 5, 0, 'bolt')
    block('steel', 47, 0, 59, 20, 11, 13, 0, 'bolt')
    block('rubber', 61, -3, 61, 18, 22, 23, 0, 'bolt')
    magazine(-66, -74, 49, 57, 90, 0)
    grip(44, -28, 113, 45)
    guard(-20, -71, 80)
    badge(31, 3, 9)
  } else if (weapon === 'shotgun') {
    add('body', loft([[-206, 49, 68], [-175, 67, 89], [58, 69, 94], [106, 53, 60, -9]]))
    tube('metal', 30, -451, 19, 22, 530)
    tube('rubber', 30, -715, 13, 13, 10)
    tube('metal', -17, -401, 15, 17, 434)
    tube('steel', -17, -606, 18, 18, 17)
    add('accent', loft([[-501, 44, 44, -21], [-481, 64, 64, -21], [-337, 70, 68, -21], [-311, 48, 45, -21]]), 0, 0, 0, true)
    for (let i = 0; i < 7; i++) block('accent', 0, -21, -473 + i * 20, 70, 68, 10, 0, true)
    add('accent', loft([[67, 43, 50, -15], [146, 46, 48, -26], [232, 61, 89, -32], [354, 63, 113, -41]]))
    butt(360, 68, 120, -40)
    grip(34, -35, 105, 43)
    guard(-30, -71, 80)
    irons(66, 0, -673, 48)
    block('metal', 0, 45, -616, 11, 8, 133)
    pins(34, -16, [-116, 44])
    badge(34, 8, -47)
  } else if (weapon === 'pistol') {
    add('body', loft([[-164, 30, 35, 36], [-151, 42, 47, 39], [27, 43, 47, 39], [48, 36, 42, 38]]))
    add('metal', loft([[-146, 29, 23, 6], [-127, 38, 30, 5], [31, 40, 36, 3], [53, 35, 21, 6]]))
    for (const start of [-134, 3]) {
      for (let i = 0; i < 4; i++) block('metal', 0, 38, start + i * 8, 44, 26, 3.5, -0.18)
    }
    block('steel', 0, 61, -55, 22, 5, 40)
    tube('metal', 35, -165, 11, 11, 10)
    tube('rubber', 35, -170, 7, 7, 1)
    grip(32, -7, 111, 38)
    magazine(-75, 38, 28, 95, 34, -0.18)
    guard(-29, -39, 64)
    irons(78, 30, -148, 62)
    pins(20, 3, [-65, 10])
    badge(21, 37, -69)
  }
  const merged = (groups) => Object.fromEntries(Object.entries(groups).map(([slot, parts]) => [slot, batch(parts)]))
  const out = { ...merged(fixed), mag: merged(moving), bolt: merged(bolt) }
  geoCache.set(weapon, out)
  return out
}
/**
 * Erstellt ein Waffenmodell. Gibt { group, mag, muzzle, setSkin(id) } zurück.
 * Materialien kommen aus dem Skin-Cache, Geometrien aus dem Modell-Cache (beides geteilt).
 */
export function createWeaponModel(weapon, skinId, { shadows = false } = {}) {
  const geos = buildGeometries(weapon)
  const group = new THREE.Group()
  const mag = new THREE.Group()
  const meshes = []
  let mats = getSkinMaterials(skinId, weapon)
  const matFor = (slot) => hardware[slot] ?? mats[slot]
  for (const slot of Object.keys(geos)) {
    if (slot === 'mag' || slot === 'bolt') continue
    const m = new THREE.Mesh(geos[slot], matFor(slot))
    m.userData.slot = slot
    m.castShadow = shadows && slot !== 'glow' && slot !== 'dot'
    meshes.push(m)
    group.add(m)
  }
  for (const slot of Object.keys(geos.mag)) {
    if (!geos.mag[slot]) continue
    const m = new THREE.Mesh(geos.mag[slot], matFor(slot))
    m.userData.slot = slot
    m.castShadow = shadows
    meshes.push(m)
    mag.add(m)
  }
  group.add(mag)
  // Kammerverschluss: rotation.z hebt den Griff an, position.z zieht ihn zurück
  let bolt = null
  if (MODELS[weapon].bolt) {
    bolt = new THREE.Group()
    bolt.position.fromArray(MODELS[weapon].bolt)
    for (const slot of Object.keys(geos.bolt)) {
      const m = new THREE.Mesh(geos.bolt[slot], matFor(slot))
      m.userData.slot = slot
      m.castShadow = shadows
      meshes.push(m)
      bolt.add(m)
    }
    group.add(bolt)
  }
  const muzzle = new THREE.Object3D()
  muzzle.position.fromArray(MODELS[weapon].muzzle)
  group.add(muzzle)
  return {
    weapon,
    group,
    mag,
    bolt,
    muzzle,
    /** Verschluss stellen: lift 0..1 = Griff hochgeklappt, pull 0..1 = ganz zurückgezogen. */
    setBolt(lift, pull) {
      if (!bolt) return
      bolt.rotation.z = lift * 1.15
      bolt.position.z = MODELS[weapon].bolt[2] + pull * 0.085
    },
    get skinId() {
      return mats.skin.id
    },
    setSkin(id) {
      mats = getSkinMaterials(id, weapon)
      for (const m of meshes) m.material = matFor(m.userData.slot)
    },
  }
}

/**
 * Repetierbewegung nach einem Schuss, t = 0..1 über das Schussintervall.
 * lift: Griff hoch, pull: Verschluss zurück, reach: Hand am Griff, EJECT_AT: Hülse fliegt raus.
 */
export const BOLT_EJECT_AT = 0.45
export function boltCycle(t, out = {}) {
  const s = THREE.MathUtils.smoothstep
  out.lift = s(t, 0.2, 0.3) * (1 - s(t, 0.72, 0.82))
  out.pull = s(t, 0.31, 0.46) * (1 - s(t, 0.55, 0.7))
  out.reach = s(t, 0.08, 0.2) * (1 - s(t, 0.83, 0.96))
  return out
}

/** Kugelgriff des Verschlusses in Waffenkoordinaten für den gegebenen Zustand (muss zu setBolt passen). */
export function boltKnob(info, lift, pull, out) {
  const a = lift * 1.15
  const [kx, ky, kz] = info.knob
  return out.set(
    info.bolt[0] + kx * Math.cos(a) - ky * Math.sin(a),
    info.bolt[1] + kx * Math.sin(a) + ky * Math.cos(a),
    info.bolt[2] + kz + pull * 0.085,
  )
}

/** Mündung, Visierlinie und Griffpunkte je Waffe (für Ansichtswaffe und Arme). */
export const WEAPON_MODEL_INFO = Object.fromEntries(
  Object.entries(MODELS).map(([k, v]) => [k, { muzzle: v.muzzle, sight: v.sight, grip: v.grip, fore: v.fore, bolt: v.bolt, knob: v.knob, port: v.port }]),
)

export function disposeWeaponGeometries() {
  for (const g of geoCache.values()) {
    for (const k of Object.keys(g)) if (k !== 'mag' && k !== 'bolt') g[k].dispose()
    for (const k of Object.keys(g.mag)) g.mag[k]?.dispose()
    for (const k of Object.keys(g.bolt)) g.bolt[k]?.dispose()
  }
  for (const material of Object.values(hardware)) material.dispose()
}

