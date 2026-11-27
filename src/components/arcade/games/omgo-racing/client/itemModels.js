import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Shared by all active instances of each racing item.
export function createItemGeometry(kind) {
  const pieces = []
  const color = new THREE.Color()
  function part(geometry, tint, x = 0, y = 0, z = 0) {
    geometry.translate(x, y, z)
    color.set(tint)
    const colors = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    pieces.push(geometry)
  }
  if (kind === 'mine') {
    part(new THREE.CylinderGeometry(0.46, 0.54, 0.32, 8), '#485363', 0, -0.13)
    part(new THREE.CylinderGeometry(0.34, 0.46, 0.19, 8), '#dca442', 0, 0.125)
    part(new THREE.CylinderGeometry(0.24, 0.34, 0.11, 8), '#273443', 0, 0.275)
    for (const x of [-0.32, 0.32]) for (const z of [-0.32, 0.32]) {
      part(new THREE.BoxGeometry(0.31, 0.13, 0.31), '#252c34', x, -0.27, z)
    }
  } else if (kind === 'shot') {
    part(new THREE.OctahedronGeometry(0.34).scale(0.74, 0.74, 2.2), '#ff95eb')
    return pieces[0]
  } else {
    part(new THREE.CylinderGeometry(0.16, 0.20, 0.62, 8).rotateX(Math.PI / 2), '#e8dfc6')
    part(new THREE.ConeGeometry(0.17, 0.37, 8).rotateX(Math.PI / 2), '#e75742', 0, 0, 0.48)
    part(new THREE.CylinderGeometry(0.16, 0.21, 0.18, 8).rotateX(Math.PI / 2), '#465565', 0, 0, -0.4)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2
      part(new THREE.BoxGeometry(0.22, 0.052, 0.32).rotateZ(a), '#e65a43', Math.cos(a) * 0.2, Math.sin(a) * 0.2, -0.25)
    }
  }
  const geometry = mergeGeometries(pieces)
  pieces.forEach(p => p.dispose())
  return geometry
}
