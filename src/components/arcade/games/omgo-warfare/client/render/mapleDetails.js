import * as THREE from 'three'
import { mapleSurfaces } from './mapleSurfaces.js'
import { createMapleVehicles } from './mapleVehicles.js'
import { mapleFurniture } from './mapleFurniture.js'
import { mapleArchitecture } from './mapleArchitecture.js'
import { mapleFixtures } from './mapleFixtures.js'
import { createRng, hashSeed } from '../../shared/math.js'

const assemblies = { ...mapleFurniture, ...mapleArchitecture, ...mapleFixtures }
export function createMapleDetails(details, world) {
  const group = new THREE.Group()
  const vehicles = createMapleVehicles(group)
  const chunks = new Map()
  const transform = new THREE.Object3D()
  const anchor = new THREE.Object3D()
  const signs = []
  const leaves = [0x416646, 0x60814b, 0x859254]
  const petals = [0xda5a58, 0xf08773, 0xe86d73]
  let random

  function block(x, y, z, w, h, d, color, lean = 0, turn = 0, pitch = 0) {
    transform.position.set(x, y, z)
    transform.scale.set(w, h, d)
    transform.rotation.set(pitch, turn, lean, 'YXZ')
    transform.updateMatrix()
    const matrix = new THREE.Matrix4().multiplyMatrices(anchor.matrix, transform.matrix)
    const key = Math.floor(matrix.elements[12] / 12) + ',' + Math.floor(matrix.elements[14] / 12)
    if (!chunks.has(key)) chunks.set(key, [])
    chunks.get(key).push({ matrix, color })
  }
  function leaf(x, y, z, angle, length, width, tilt) {
    const reach = Math.sin(tilt) * length * .5
    block(x + Math.cos(angle) * reach, y + Math.cos(tilt) * length * .5, z - Math.sin(angle) * reach,
      width, length, width * .45, leaves[Math.floor(random() * leaves.length)], -tilt, angle)
  }
  function plant(kind, x, z) {
    const height = .26 + random() * .19 + (kind === 'salvia' ? .14 : 0)
    const phase = random() * Math.PI * 2
    if (kind === 'grass') {
      for (let j = 0; j < 8; j++) leaf(x, 0, z, phase + j * 2.4, .32 + random() * .44, .055, .22 + random() * .79)
      block(x, height * .68, z, .025, height * 1.38, .025, 0x8d8756)
      block(x, height * 1.45, z, .048, .13, .055, 0xc9ac75)
      return
    }
    block(x, height * .5, z, .031, height, .031, 0x516e40)
    for (let i = 0; i < 4; i++) leaf(x, height * (.09 + i * .13), z, phase + i * 2.4, .16 + random() * .08, .075, .9)
    if (kind === 'salvia') {
      for (let k = 0; k < 5; k++) {
        const w = .13 - k * .016
        block(x, height - .10 + k * .056, z, w, .063, w, k % 2 ? 0xb296cf : 0x8866a3, 0, phase + k)
      }
    } else if (kind === 'geranium') {
      for (let k = 0; k < 6; k++) {
        const a = phase + k * 2.4
        block(x + Math.cos(a) * .072, height + random() * .09, z + Math.sin(a) * .072,
          .115, .076, .10, petals[k % petals.length], .14, a)
      }
    } else {
      for (let k = 0; k < 6; k++) {
        const a = phase + k * Math.PI / 3
        block(x + Math.cos(a) * .079, height, z - Math.sin(a) * .079, .105, .047, .072, 0xf3ead5, .15, a)
      }
      block(x, height + .027, z, .082, .047, .082, 0xe5ab49)
    }
  }
  if (world) mapleSurfaces(world, block)
  for (const item of details) {
    const { kind, x, y, z, width, depth, rotation } = item
    anchor.position.set(x, y, z)
    anchor.rotation.y = rotation
    anchor.updateMatrix()
    random = createRng(hashSeed(x * 100, z * 100, y * 100))
    if (kind === 'car' || kind === 'van') {
      vehicles.add(item)
    } else if (Object.hasOwn(assemblies, kind)) {
      assemblies[kind](block, width, depth, item.paint)
    } else if (kind === 'streetSign') {
      block(0, 0, 0, .31, .12, .34, 0x596d66)
      const sign = new THREE.Object3D()
      sign.position.set(width * .43, 0, 0).applyMatrix4(anchor.matrix)
      sign.rotation.y = rotation
      sign.updateMatrix()
      signs.push(sign.matrix)
      block(width * .43, 0, 0, width, depth, .10, 0x355e58)
    } else if (kind === 'fountain') {
      block(0, .2, 0, .16, .42, .16, 0xa3d9d8)
      for (let j = 0; j < 8; j++) {
        const a = j * Math.PI / 4
        for (let k = 1; k <= 10; k++) {
          const t = k / 10
          block(Math.cos(a) * t * 1.03, .42 + .85 * t - 2.46 * t * t, Math.sin(a) * t * 1.03,
            .055, .072 + .09 * t, .055, k % 3 ? 0x83c6ce : 0xd4e7dd)
        }
      }
    } else if (kind === 'overheadLines') {
      for (const z of [-depth / 2, 0, depth / 2]) {
        let prev = 0
        const dx = width / 12
        for (let i = 1; i <= 12; i++) {
          const t = i / 12
          const y = -2.5 * t * (1 - t)
          block((i - .5) * dx - width / 2, (y + prev) / 2, z,
            Math.hypot(dx, y - prev) + .012, .028, .028, 0x363a39, Math.atan2(y - prev, dx))
          prev = y
        }
      }
    } else if (kind === 'fallenLeaves') {
      for (let i = 0; i < 35; i++) {
        block((random() - .5) * width, random() * .01, (random() - .5) * depth, .065 + random() * .07, .013, .07,
          [0xad7545, 0xb89a4c, 0xa55b3e][i % 3], 0, random() * Math.PI)
      }
    } else if (kind === 'shrub') {
      for (let j = 0; j < 24; j++) {
        const a = j * 2.4
        const r = Math.sqrt(j / 24)
        const height = .29 + (1 - r * r) * .42 + random() * .1
        block(Math.cos(a) * r * width * .5, height * .5, Math.sin(a) * r * depth * .5,
          .26, height, .28, leaves[j % leaves.length], 0, a)
      }
    } else {
      // Jittered rows keep the planting dense without bunching at its edges.
      const cols = Math.max(1, Math.round(width / .32))
      const rows = Math.max(1, Math.round(depth / .34))
      for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
        plant(kind, ((col + .32 + random() * .36) / cols - .5) * width,
          ((row + .32 + random() * .36) / rows - .5) * depth)
      }
    }
  }

  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshStandardMaterial({ roughness: .88 })
  const tint = new THREE.Color()
  const meshes = []
  for (const blocks of chunks.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, blocks.length)
    blocks.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, tint.setHex(color))
    })
    mesh.computeBoundingSphere()
    mesh.castShadow = mesh.receiveShadow = true
    meshes.push(mesh)
    group.add(mesh)
  }
  chunks.clear()

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#2d5752'
  ctx.fillRect(0, 0, 256, 64)
  ctx.strokeStyle = ctx.fillStyle = '#f6eed8'
  ctx.lineWidth = 3
  ctx.strokeRect(5, 5, 246, 54)
  ctx.textAlign = 'center'
  ctx.font = '38px "Press Start Compact", monospace'
  ctx.fillText('MAPLE ST', 128, 46)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const panel = new THREE.PlaneGeometry(1.6, .4)
  const enamel = new THREE.MeshStandardMaterial({ map: texture, roughness: .58 })
  for (const matrix of signs) for (const side of [-1, 1]) {
    const label = new THREE.Mesh(panel, enamel)
    label.rotation.y = side < 0 ? Math.PI : 0
    label.position.z = side * .052
    label.applyMatrix4(matrix)
    label.receiveShadow = true
    group.add(label)
  }
  return {
    group,
    dispose() {
      group.removeFromParent()
      vehicles.dispose()
      for (const mesh of meshes) mesh.dispose()
      geometry.dispose()
      material.dispose()
      panel.dispose()
      enamel.dispose()
      texture.dispose()
    },
  }
}
