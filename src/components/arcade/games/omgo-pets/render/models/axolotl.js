// Breiter Schädel, sechs verzweigte Außenkiemen und ein flacher Ruderschwanz.
import { VoxelShape } from '../voxel.js'
import { addFace, addSolid, anchor, createLeg, createRig, joint, shapeMesh, skinColor } from './parts.js'

export function buildAxolotl(look) {
  const mat = { ...look, wet: true, glowRoles: look.material?.emissiveSpots ? ['spots'] : null }
  const bodyY = 5
  const rig = createRig(bodyY, 1, 1)
  const body = new VoxelShape()
  body.box(-4, -3, -11, 3, 2, 2, (x, y, z) =>
    y === -3 ? 'belly' : skinColor(look, x, y, z, y >= 1))
  body.box(-1, 3, -10, 0, 3, -3, 'fin')
  body.box(-1, 4, -10, 0, 4, -7, 'fin')
  addSolid(rig, 'body', body, mat)

  const skull = new VoxelShape()
  skull.box(-7, -2, -1, 6, 4, 6, (x, y, z) => {
    if (y === -2) return 'belly'
    if (z === 6 && y === 0 && (x < -4 || x > 3)) return 'blush'
    return skinColor(look, x, y, z, y >= 3)
  })
  // Ein einvöxeliges Lächeln bleibt selbst als kleines Shop-Motiv lesbar.
  skull.box(-2, -1, 6, 1, -1, 6, 'mouth')
  skull.set(-3, 0, 6, 'mouth').set(2, 0, 6, 'mouth')
  addSolid(rig, 'head', skull, mat)
  addFace(rig, mat, { eyeX: 4.8, eyeY: 2, eyeZ: 7.02, eyeSize: 1.75, mouthY: 0, mouthZ: 7, mouthWidth: 4 })

  for (const side of [-1, 1]) {
    for (const [index, [y, angle, len]] of [[3.8, 0.42, 5], [1.9, 1.05, 5], [0, 1.68, 4]].entries()) {
      const s = new VoxelShape()
      s.box(-1, 0, -1, 0, len - 1, 0, 'accent')
      s.box(-1, len - 1, -1, 0, len, 0, 'accent2')
      s.box(side > 0 ? 1 : -2, 2, -1, side > 0 ? 1 : -2, 3, 0, 'accent2')
      s.box(side > 0 ? -2 : 1, len - 1, -1, side > 0 ? -2 : 1, len, 0, 'accent2')
      const gill = joint(rig.head, side * 6.6, y, 0)
      gill.rotation.set(-0.18, 0, -side * angle)
      gill.add(shapeMesh(s, mat))
      rig.flaps.push({ obj: gill, base: gill.rotation.clone(), side, kind: 'gill',
        speed: 2, amp: 0.095, phase: index * 0.8 })
    }
  }

  for (const front of [true, false]) {
    for (const side of [-1, 1]) {
      const leg = createLeg({ ...mat, len: 2, thick: 2, toes: 'accent2' })
      leg.position.set(side * 3.6, -2, front ? 0 : -8)
      rig.body.add(leg)
      rig.legs.push({ obj: leg, side, front })
    }
  }

  let parent = rig.body
  let z = -10.5
  for (const [w, h, fin, length] of [[3, 2, 2, 4], [2, 2, 2, 4], [1, 2, 1, 4], [1, 1, 0, 3]]) {
    const s = new VoxelShape()
    s.box(-w, -h, -length, w - 1, h - 1, 0, (x, y, dz) => y === -h ? 'belly' : skinColor(look, x, y, dz + z, y > 0))
    if (fin) s.box(-1, h, -length, 0, h + fin - 1, 0, 'fin')
    const seg = joint(parent, 0, 0, z)
    seg.add(shapeMesh(s, mat))
    rig.tail.push(seg)
    parent = seg
    z = -length
  }

  rig.anchors = {
    hat: anchor(rig.head, 0, 5, 2.5, 1, 'hat'),
    face: anchor(rig.head, 0, 2, 7.35, 1, 'face'),
    neck: anchor(rig.body, 0, -1.8, 3.1, 1, 'neck'),
    back: anchor(rig.body, 0, 4, -4, 1, 'back'),
    mouth: anchor(rig.head, 0, -0.6, 8, 1, 'mouth'),
  }
  rig.anchors.face.userData.eyeSpacing = 4.8
  rig.anchors.neck.userData.radius = 4
  rig.anchors.back.userData.width = 8
  rig.dims = { bodyY, length: 36, height: 12, legLen: 2 }
  return rig
}
