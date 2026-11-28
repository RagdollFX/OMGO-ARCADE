import * as THREE from 'three'
import { VoxelModel, GLOSS } from './voxels.js'
import { TILE, WALL_H } from './config.js'
import { isWall } from './dungeon.js'

// One draw call for all detached voxels, including simultaneous shotgun hits.
export function createFragments(scene) {
  const limit = 1600
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.58 }), limit)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  scene.add(mesh)
  const particles = []
  const transform = new THREE.Object3D()
  const color = new THREE.Color()

  function burst({ model, scale, matrix }, direction, power) {
    const stride = Math.max(1, Math.floor(model.data.length / 150))
    const origin = new THREE.Vector3().fromArray(model.origin)
    for (let i = Math.floor(Math.random() * stride); i < model.data.length; i += stride) {
      const index = model.data[i]
      if (!index) continue
      const x = i % model.sx
      const y = Math.floor(i / model.sx) % model.sy
      const z = Math.floor(i / (model.sx * model.sy))
      const pos = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5).sub(origin)
      pos.multiplyScalar(scale).applyMatrix4(matrix)
      const vel = new THREE.Vector3(Math.random() * 5 - 2.5, 1 + Math.random() * 3, Math.random() * 5 - 2.5)
      vel.addScaledVector(direction, 1.4).multiplyScalar(power)
      particles.push({ pos, vel, age: 0, spin: Math.random() * 10 - 5, size: scale * (1.1 + Math.random()), hex: model.palette[index].hex })
    }
    if (particles.length > limit) particles.splice(0, particles.length - limit)
  }

  function update(dt, dungeon) {
    let count = 0
    for (const p of particles) {
      p.age += dt
      if (p.age >= 4) continue
      particles[count] = p
      const { pos, vel } = p
      const x = pos.x + vel.x * dt
      const z = pos.z + vel.z * dt
      if (isWall(dungeon, Math.floor(x / TILE), Math.floor(pos.z / TILE))) vel.x *= -0.35
      else pos.x = x
      if (isWall(dungeon, Math.floor(pos.x / TILE), Math.floor(z / TILE))) vel.z *= -0.35
      else pos.z = z
      vel.y -= dt * 12
      pos.y = Math.min(WALL_H, pos.y + vel.y * dt)
      if (pos.y <= p.size * 0.5) {
        pos.y = p.size * 0.5
        vel.multiplyScalar(0.7)
        vel.y *= -0.38
        p.spin *= 0.9
      }
      transform.position.copy(pos)
      transform.rotation.set(p.spin * p.age, p.spin * p.age * 0.7, 0)
      transform.scale.setScalar(p.size * Math.min(1, 4 - p.age))
      transform.updateMatrix()
      mesh.setMatrixAt(count, transform.matrix)
      mesh.setColorAt(count++, color.set(p.hex))
    }
    particles.length = mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  return { burst, update, clear() { particles.length = mesh.count = 0 }, dispose() { mesh.removeFromParent(); mesh.dispose(); mesh.geometry.dispose(); mesh.material.dispose() } }
}

export function organModels() {
  const heart = new VoxelModel(10, 12, 9)
  const red = heart.pal('#9d2030', GLOSS)
  heart.ellipsoid(5, 5, 4, 4, 4.8, 3.5, red)
  heart.cylinder(4, 4, 8, 11, 1.4, heart.pal('#d34a48', GLOSS))
  heart.cylinder(7, 5, 8, 10, 1.2, heart.pal('#67304b', GLOSS))
  const liver = new VoxelModel(16, 8, 10)
  const plum = liver.pal('#762137', GLOSS)
  liver.ellipsoid(5, 4, 5, 5.4, 3.6, 4.4, plum)
  liver.ellipsoid(10, 4.8, 5, 5.8, 2.5, 3.5, plum)
  return [heart, liver]
}
