// Kantige Tierkörper. Alle Maße sind in Voxeln, +Z ist die Blickrichtung.
import { VoxelShape } from '../voxel.js'
import { addFace, addSolid, anchor, createLeg, createRig, joint, shapeMesh, skinColor } from './parts.js'

function buildEars(rig, mat, c, radius, top) {
  for (const side of [-1, 1]) {
    const s = new VoxelShape()
    let tilt = 0
    if (c.ears === 'long') {
      s.box(-1, 0, -1, 1, 7, 0, 'body')
      s.box(0, 1, 0, 0, 6, 0, 'accent2')
      tilt = 0.1
    } else if (c.ears === 'pointy') {
      s.box(-2, 0, -1, 1, 2, 0, 'body')
      s.box(-1, 0, 0, 0, 1, 0, 'accent2')
      const tip = side > 0 ? 0 : -2
      s.box(tip, 3, -1, tip + 1, 3, 0, c.socks ? 'accent' : 'body')
    } else if (c.ears === 'round') {
      s.box(-1, 0, -1, 1, 1, 0, 'accent')
      s.set(0, 0, 0, 'accent2')
    } else if (c.ears === 'horns') {
      s.box(-1, 0, -1, 1, 1, 1, 'accent')
      s.box(-1, 2, -2, 0, 3, 0, 'accent2')
      s.box(-1, 4, -3, 0, 4, -2, 'belly')
    } else continue
    const ear = joint(rig.head, side * (radius - 1.5), top - 0.3, 0.5)
    ear.add(shapeMesh(s, mat))
    ear.rotation.z = -side * tilt
    rig.flaps.push({ obj: ear, base: ear.rotation.clone(), side, kind: c.ears === 'horns' ? 'horn' : 'ear',
      amp: c.ears === 'long' ? 0.22 : 0.10, speed: 1.6, phase: side > 0 ? 0 : 1.3 })
  }
}

function buildWings(rig, mat, halfWidth, halfHeight) {
  for (const side of [-1, 1]) {
    const s = new VoxelShape()
    // Nach hinten gepfeilte Flügel mit zwei Kerben in der Flughaut.
    for (let i = 0; i < 7; i++) {
      const x = side > 0 ? i : -i - 1
      const leading = 1 - Math.floor(i / 2)
      const depth = [5, 6, 4, 5, 4, 2, 1][i]
      s.box(x, 0, leading - depth, x, 0, leading, 'accent')
      s.set(x, 0, leading, 'accent2')
    }
    const wing = joint(rig.body, side * (halfWidth - 1), halfHeight - 1, -3)
    wing.add(shapeMesh(s, mat))
    wing.rotation.set(-0.12, 0, side * 0.66)
    rig.flaps.push({ obj: wing, base: wing.rotation.clone(), side, kind: 'wing', amp: 0.26, speed: 3, phase: 0 })
  }
}

// Die Glieder überlappen am Gelenk leicht, damit die Kette auch beim Wedeln geschlossen bleibt.
const TAILS = {
  // Halbe Breite, halbe Höhe, Länge, Neigung, Farbe
  long: [[1, 1, 3, 0.45, 'body'], [1, 1, 4, 0.68, 'accent'], [1, 1, 3, 0.25, 'body']],
  fluffy: [[1, 2, 3, 0.18, 'body'], [2, 3, 5, 0.3, 'body'], [2, 2, 3, 0.06, 'accent2'], [1, 1, 2, 0, 'accent2']],
  puff: [[2, 2, 3, 0, 'belly']],
  stub: [[1, 1, 2, 0, 'body']],
  spiked: [[2, 2, 4, 0.05, 'body'], [2, 1, 4, 0.12, 'body'], [1, 1, 3, 0.18, 'accent']],
}

export function buildCritter(look, species) {
  const c = species.critter
  const mat = { ...look, wet: false, glowRoles: look.material?.emissiveSpots ? ['spots'] : null }
  const bunny = species.hop
  const width = c.shell ? 5 : 4
  const height = c.shell ? 2 : c.boxy || bunny ? 4 : 3
  const rear = -c.bodyLen
  const legLen = c.legLen
  const bodyY = height + legLen
  const neckY = c.shell ? 0 : c.boxy ? 2 : 3
  const rig = createRig(bodyY, neckY, 1)
  const body = new VoxelShape()
  body.box(-width, -height, rear, width - 1, height - 1, 2, (x, y, z) => {
    if (y === -height || (c.wings && z === 2 && y < 2)) return 'belly'
    if (c.pattern === 'stripes' && (z === -3 || z === -7) && y >= 1) return 'accent'
    return skinColor(look, x, y, z, y >= 2)
  })
  let backTop = height
  if (c.shell) {
    body.box(-6, 0, rear - 1, 5, 1, 2, 'accent2')
    body.box(-5, 2, rear, 4, 4, 1, 'accent')
    body.box(-4, 5, rear + 1, 3, 5, 0, (x, y, z) =>
      z === -4 || ((z < -4 ? x === 1 : x === -2)) ? 'accent' : skinColor(look, x, y, z, true))
    backTop = 6
  } else if (c.wings) {
    for (const z of [-8, -5, -2]) body.box(-1, height, z, 0, height + 1, z + 1, 'accent2')
    backTop += 2
  } else if (bunny) {
    body.box(-4, height, rear, 3, height, -4, 'body')
    backTop++
  }
  addSolid(rig, 'body', body, mat)

  const radius = c.shell ? 3 : 5
  const top = c.shell ? 3 : c.boxy ? 5 : 6
  const front = c.boxy ? 7 : c.shell ? 6 : 5
  const hs = new VoxelShape()
  hs.box(-radius, -2, -1, radius - 1, top - 1, front - 1, (x, y, z) => {
    if (c.pattern === 'mask' && y <= 0) return 'belly'
    if (c.pattern === 'stripes' && (x === -2 || x === 1) && y >= top - 2 && z >= 2) return 'accent'
    return skinColor(look, x, y, z, y >= top - 2)
  })
  if (c.pattern === 'mask') {
    for (const x of [-radius - 1, radius]) hs.box(x, -1, 1, x, 0, 3, 'belly')
  }
  const muzzleZ = front + c.snout
  if (c.snout) {
    const mw = c.boxy || c.wings ? 4 : 2
    hs.box(-mw, -2, front, mw - 1, c.boxy || c.wings ? 1 : 0, muzzleZ - 1, c.boxy ? 'accent' : 'belly')
    if (c.wings || c.boxy) {
      for (const x of [-3, 2]) hs.set(x, 1, muzzleZ - 1, 'dark')
    } else {
      hs.box(-1, 0, muzzleZ, 0, 0, muzzleZ, c.socks ? 'dark' : 'nose')
    }
    if (c.whiskers) for (const x of [-4, 3]) hs.set(x, -1, front - 1, 'accent')
    if (bunny) hs.box(-1, -2, muzzleZ, 0, -2, muzzleZ, 'belly')
  } else hs.box(-1, -1, front - 1, 0, -1, front - 1, 'mouth')
  addSolid(rig, 'head', hs, mat)
  const eyeX = radius - 1.3
  const eyeY = c.shell ? 1.5 : c.boxy ? 2.8 : 3
  addFace(rig, mat, { eyeX, eyeY, eyeZ: front + 0.02, eyeSize: c.shell ? 1.1 : 1.5,
    mouthY: -0.7, mouthZ: muzzleZ + (bunny ? 1 : 0), mouthWidth: 2 })
  buildEars(rig, mat, c, radius, top)
  if (c.wings) buildWings(rig, mat, width, height)

  for (const frontLeg of [true, false]) {
    for (const side of [-1, 1]) {
      const haunch = bunny && !frontLeg
      const leg = createLeg({ ...mat, len: legLen, thick: haunch ? 4 : c.boxy || c.socks ? 3 : 2,
        sole: haunch ? 3 : 1, foot: c.socks || c.boxy ? 'accent' : 'body', color: c.socks ? 'accent' : 'body' })
      leg.position.set(side * (width - (haunch ? 1.5 : 1)), 1 - height, frontLeg ? 1 : rear + 2)
      rig.body.add(leg)
      rig.legs.push({ obj: leg, side, front: frontLeg })
    }
  }

  let parent = rig.body
  let tailZ = rear + 0.5
  for (const [w, h, length, tilt, role] of TAILS[c.tail] ?? []) {
    const s = new VoxelShape()
    s.box(-w, -h, -length, w - 1, h - 1, 0, role)
    if (c.wings) s.box(-1, h, -length + 1, 0, h, -length + 2, 'accent2')
    const seg = joint(parent, 0, parent === rig.body && !c.shell ? 1 : 0, tailZ)
    seg.rotation.x = tilt
    seg.add(shapeMesh(s, mat))
    rig.tail.push(seg)
    parent = seg
    tailZ = -length
  }

  const sc = radius * 2 / 15
  rig.anchors = {
    hat: anchor(rig.head, 0, top, 2, sc, 'hat'),
    face: anchor(rig.head, 0, eyeY, front + 0.35, sc, 'face'),
    neck: anchor(rig.body, 0, neckY - 2.5, 3, sc, 'neck'),
    back: anchor(rig.body, 0, backTop, rear / 2, sc, 'back'),
    mouth: anchor(rig.head, 0, -1, muzzleZ + 1.6, sc, 'mouth'),
  }
  rig.anchors.face.userData.eyeSpacing = eyeX
  rig.anchors.neck.userData.radius = width / sc
  rig.anchors.back.userData.width = width * 2 / sc
  const tailLength = (TAILS[c.tail] ?? []).reduce((n, seg) => n + seg[2], 0)
  rig.dims = { bodyY, legLen, length: Math.max(30, 1 + muzzleZ - rear + tailLength), height: bodyY + neckY + top }
  return rig
}
