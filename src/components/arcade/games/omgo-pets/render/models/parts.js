// Gemeinsame Bauteile aller Tiermodelle und die Rig-Konvention, mit der render/avatar.js jedes Tier animiert.
//
// Ein Modell-Builder gibt zurück (alle Maße in Voxel-Einheiten, root ist auf Weltgröße skaliert):
//   root, lift            lift trägt Sprung/Liegen/Rollen
//   body, neck, head      Gruppen (Pivot jeweils am Gelenk)
//   eyes[]                { group, open, closed, happy }
//   mouth                 Mesh (offenes Mäulchen, scale.y = Öffnung)
//   flaps[]               Kiemen/Ohren/Flügel: { obj, base: Euler, amp, speed, phase, kind }
//   legs[]                { obj, side, front }
//   tail[]                Gruppen-Kette
//   anchors               { hat, face, neck, back, mouth } Gruppen für Cosmetics, mit userData.scale
//   hitParts[]            { obj, box: Box3 (lokal), part: 'head' | 'body' }
//   dims                  { bodyY, length, height }
import * as THREE from 'three'
import { VoxelShape } from '../voxel.js'
import { bodyMaterial, eyeMaterial, highlightMaterial } from '../materials.js'

/** Mesh aus einer Shape mit Körpermaterial (+ optional leuchtende Flecken als zweites Mesh). */
export function shapeMesh(shape, { palette, material, origin = [0, 0, 0], wet = true, glowRoles = null, shade = null }) {
  const group = new THREE.Group()
  const include = glowRoles ? (c) => !glowRoles.includes(c) : null
  const geo = shape.build({ palette, origin, include, shade, jitter: 0 })
  const mesh = new THREE.Mesh(geo, bodyMaterial(material, { wet }))
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  if (glowRoles) {
    const g = shape.build({ palette, origin, include: (c) => glowRoles.includes(c), jitter: 0 })
    if (g.attributes.position.count) {
      group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })))
    }
  }
  group.userData.mainMesh = mesh
  return group
}

/**
 * Flaches Pixelauge mit einem einzelnen Lichtpunkt und zwei alternativen Lidformen.
 * w/h in Voxeln. side: +1 rechts, -1 links (Glanzpunkt sitzt außen oben).
 */
export function createEye(w = 2.2, h = 2.6, side = 1) {
  const group = new THREE.Group()
  const open = new THREE.Group()
  const ball = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.32), eyeMaterial())
  ball.position.z = 0.12
  open.add(ball)
  const hl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, w * 0.28, 0.06), highlightMaterial())
  hl.position.set(-side * w * 0.23, h * 0.24, 0.30)
  open.add(hl)
  group.add(open)

  const closed = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.45, 0.6), eyeMaterial())
  closed.position.set(0, -h * 0.2, 0.3)
  closed.visible = false
  group.add(closed)

  // "^"-Augen (glücklich zugekniffen): zwei schräge Balken
  const happy = new THREE.Group()
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.45, 0.6), eyeMaterial())
    bar.position.set(s * w * 0.24, 0, 0.3)
    bar.rotation.z = -s * 0.6
    happy.add(bar)
  }
  happy.visible = false
  group.add(happy)
  return { group, open, closed, happy, h }
}

/** Kleines offenes Mäulchen (zum Gähnen, Essen, Schnappen). */
export function createMouth(palette, w = 3) {
  const s = new VoxelShape()
  s.box(0, -2, 0, w - 1, -1, 0, 'mouth')
  s.set(Math.floor(w / 2), -2, 0, '#ff8fa8')
  const mesh = new THREE.Mesh(s.build({ palette, origin: [w / 2, 0, 0.5], jitter: 0 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))
  mesh.visible = false
  mesh.scale.y = 0.01
  return mesh
}

/** Kurzes Bein mit Fuß und kleinen Zehen. len = Beinlänge bis zum Fuß in Voxeln. */
export function createLeg({ palette, material, wet, len = 3, color = 'body', foot = 'body', toes = null, thick = 2, sole = 1 }) {
  const s = new VoxelShape()
  const x0 = -Math.floor(thick / 2)
  const x1 = x0 + thick - 1
  s.box(x0, -len, x0, x1, -1, x1, color)
  s.box(x0, -len - 1, x0, x1, -len - 1, x1 + sole, foot)
  if (toes) {
    s.set(x0, -len - 1, x1 + sole + 1, toes)
    s.set(x1, -len - 1, x1 + sole + 1, toes)
  }
  const g = new THREE.Group()
  g.add(shapeMesh(s, { palette, material, wet, origin: [x0 + thick / 2, 0, x0 + thick / 2] }))
  return g
}

/** Anker für Cosmetics; scale = Größenfaktor relativ zum Axolotl-Kopf (15 Voxel breit). */
export function anchor(parent, x, y, z, scale = 1, name = '') {
  const a = new THREE.Group()
  a.name = name
  a.position.set(x, y, z)
  a.userData.scale = scale
  parent.add(a)
  return a
}

export function boxOf(object3d) {
  const mesh = object3d.userData.mainMesh ?? object3d
  mesh.geometry?.computeBoundingBox()
  return mesh.geometry?.boundingBox?.clone() ?? new THREE.Box3()
}

export function joint(parent, x = 0, y = 0, z = 0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

export function createRig(bodyY, neckY, neckZ) {
  const root = new THREE.Group()
  const lift = joint(root)
  const body = joint(lift, 0, bodyY)
  const neck = joint(body, 0, neckY, neckZ)
  const head = joint(neck)
  return { root, lift, body, neck, head, flaps: [], legs: [], tail: [], hitParts: [] }
}

export function addSolid(rig, part, shape, mat) {
  const obj = shapeMesh(shape, mat)
  rig[part].add(obj)
  rig.hitParts.push({ obj, part, box: boxOf(obj) })
}

export function addFace(rig, mat, { eyeX, eyeY, eyeZ, eyeSize, mouthY, mouthZ, mouthWidth }) {
  rig.eyes = [-1, 1].map((side) => {
    const eye = createEye(eyeSize, eyeSize * 1.15, side)
    eye.group.position.set(side * eyeX, eyeY, eyeZ)
    rig.head.add(eye.group)
    return eye
  })
  rig.mouth = createMouth(mat.palette, mouthWidth)
  rig.mouth.position.set(0, mouthY, mouthZ + 0.45)
  rig.head.add(rig.mouth)
}

// Größere Farbfelder halten die Skin-Muster auch auf kleinen Desktop-Pets lesbar.
export function skinColor(look, x, y, z, upper) {
  if (look.spots && hashNoise(Math.floor(x / 2), Math.floor(y / 2), Math.floor(z / 3)) < 0.10) return 'spots'
  return look.gradient && upper ? 'gradient' : 'body'
}

export function hashNoise(x, y, z) {
  let h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
