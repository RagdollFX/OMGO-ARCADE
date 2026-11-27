import * as THREE from 'three'
import { batch, loft, panel } from './facetedGeometry.js'

// Each sleeve and glove shares one skinned draw call. The bind pose runs
// along +Z from palm to shoulder. All pose targets use camera rig space.
export function createViewArms(color) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 })
  const cloth = 0x353c4b
  const seam = 0x47505f
  const cuff = 0xd2d1c7
  const leather = 0x453c37
  const binding = 0x292b31
  const skin = 0xd89e7c
  function buildHand(side) {
    const parts = []
    const bones = []
    function joint(name, parent, x, y, z) {
      const bone = new THREE.Bone()
      bone.name = (side < 0 ? 'Left' : 'Right') + name
      bone.position.set(x, y, z)
      parent?.add(bone)
      bones.push(bone)
      return bone
    }
    const upperLength = 0.60
    const lowerLength = 0.59
    const shoulder = joint('UpperArm', null, 0, 0, upperLength + lowerLength)
    const elbow = joint('Forearm', shoulder, 0, 0, -upperLength)
    const wrist = joint('Hand', elbow, 0, 0, -lowerLength)
    const fingers = []
    let finger = -1
    let paintingSleeve = false
    function paint(geometry, tint) {
      const color = new THREE.Color(tint)
      const colors = new Float32Array(geometry.attributes.position.count * 3)
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      const positions = geometry.attributes.position
      const indices = new Uint16Array(positions.count * 4)
      const weights = new Float32Array(positions.count * 4)
      for (let i = 0; i < positions.count; i++) {
        const z = positions.getZ(i)
        const upper = z > 290
        indices[4 * i] = finger >= 0 ? finger : upper ? 1 : 2
        indices[4 * i + 1] = upper ? 0 : 1
        const blend = !paintingSleeve ? 0 : upper
          ? THREE.MathUtils.smoothstep(z, 535, 645)
          : THREE.MathUtils.smoothstep(z, 25, 85)
        weights[4 * i] = 1 - blend
        weights[4 * i + 1] = blend
      }
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
      parts.push(geometry)
    }
    function pad(tint, x, y, z, w, h, d, rz = 0, ry = 0) {
      paint(panel(w, h, d, 0.28).rotateZ(side * rz).rotateY(side * ry).translate(side * x, y, z), tint)
    }

    // The palm sits against the side of the grip. On the support hand the
    // fingers run across its underside, leaving a visible thumb above them.
    if (side < 0) {
      pad(leather, 13, -2, 3, 29, 48, 84, -0.21)
      pad(binding, 27, -1, 8, 6, 34, 56, -0.21)
      for (let i = 0; i < 4; i++) {
        const z = -28 + i * 17
        fingers.push(joint('Finger' + i, wrist, -0.016, -0.018, z / 1000))
        finger = bones.length - 1
        pad(leather, 1, -22, z, 38, 19, 16, 0.2)
        pad(skin, -20 + i * 1.5, -22, z, 19, 17, 15, 0.45)
      }
      finger = -1
      pad(skin, 18, 15, -14, 20, 19, 55, 0.1, -0.16)
    } else {
      pad(leather, 9, -2, 9, 38, 69, 48, -0.13)
      pad(binding, 25, 1, 12, 10, 46, 34, -0.13)
      for (let i = 0; i < 3; i++) {
        const y = -28 + i * 16
        pad(leather, 7, y, -13, 35, 15, 28)
        pad(skin, -10, y, -22, 24, 14, 17, 0.12)
      }
      fingers.push(joint('Index', wrist, 0.009, 0.020, -0.008))
      finger = bones.length - 1
      pad(skin, 9, 20, -30, 16, 16, 46, 0, 0.18)
      finger = -1
      paint(loft([[9, 22, 19, 12, 10], [25, 25, 21, 13, 6],
        [35, 27, 17, 14, -3], [39, 18, 12, 14, -8]]), skin)
    }

    paintingSleeve = true
    function sleeve(tint, geometry) {
      paint(geometry.translate(0, 0, 19), tint)
    }
    sleeve(skin, loft([[0, 48, 45], [70, 67, 58]], 0.29))
    sleeve(binding, loft([[15, 65, 57], [23, 69, 61], [45, 69, 61], [49, 66, 58]]))
    sleeve(cuff, loft([[57, 70, 66], [62, 78, 71], [90, 82, 76]], 0.19))
    sleeve(cloth, loft([[84, 80, 73], [94, 88, 81], [171, 102, 94, -2],
      [350, 132, 123], [520, 149, 138], [570, 152, 143], [610, 153, 145],
      [650, 157, 148], [880, 177, 167], [1171, 208, 181]], 0.21))
    sleeve(seam, loft([[151, 97, 91], [160, 104, 97, -2], [167, 100, 94, -2]], 0.23))
    sleeve(seam, panel(32, 5, 50).translate(0, 45, 142))
    for (const z of [136, 146]) sleeve(color, panel(18, 4, 4).translate(0, 48, z))
    const geometry = batch(parts).scale(0.001, 0.001, 0.001)
    const mesh = new THREE.SkinnedMesh(geometry, material)
    mesh.name = side < 0 ? 'SupportArm' : 'GripArm'
    mesh.add(shoulder)
    const skeleton = new THREE.Skeleton(bones)
    mesh.bind(skeleton)
    mesh.frustumCulled = false
    const axis = new THREE.Vector3(0, 0, -1)
    const direction = new THREE.Vector3(), bend = new THREE.Vector3(), forearm = new THREE.Vector3()
    const elbowPoint = new THREE.Vector3()
    const rotation = new THREE.Quaternion()

    function pose(target, orientation, opening, elbowSwing = 0, lean = 0) {
      shoulder.position.set(side * 0.32 + lean * 0.095, -0.43 - side * lean * 0.048, 0.035)
      direction.subVectors(target, shoulder.position)
      const distance = Math.max(0.001, direction.length())
      direction.divideScalar(distance)
      // The elbow bends down and away from the torso. Extend proportionally
      // for the furthest switch poses so the glove always stays on its target.
      const reach = Math.max(1, distance / (upperLength + lowerLength - 0.001))
      const a = upperLength * reach, b = lowerLength * reach
      const along = (a * a - b * b + distance * distance) / (2 * distance)
      bend.set(side * (0.78 + 0.50 * elbowSwing), -1 + 0.28 * elbowSwing, 0.18 + 0.32 * elbowSwing)
      bend.addScaledVector(direction, -bend.dot(direction)).normalize()
      elbowPoint.copy(shoulder.position).addScaledVector(direction, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)))
      shoulder.quaternion.setFromUnitVectors(axis, forearm.subVectors(elbowPoint, shoulder.position).normalize())
      rotation.setFromUnitVectors(axis, forearm.subVectors(target, elbowPoint).normalize())
      elbow.position.z = -a
      elbow.quaternion.copy(shoulder.quaternion).invert().multiply(rotation)
      wrist.position.z = -b
      wrist.quaternion.copy(rotation).invert().multiply(orientation)
      if (side < 0) {
        for (const bone of fingers) bone.rotation.z = -opening * 0.65
      } else {
        fingers[0].rotation.x = -opening * 0.30
      }
    }
    return { mesh, wrist, pose, dispose() { geometry.dispose(); skeleton.dispose() } }
  }
  const right = buildHand(1)
  const left = buildHand(-1)
  return {
    right, left,
    dispose() {
      right.dispose()
      left.dispose()
      material.dispose()
    },
  }
}
