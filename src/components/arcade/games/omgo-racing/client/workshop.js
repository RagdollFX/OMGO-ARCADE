import * as THREE from 'three'

// Four workshop bays built in local wall coordinates. All cabinets, tiles,
// tools and luminaires share three instance batches across the room.
export function createWorkshop() {
  const group = new THREE.Group()
  const geometry = new THREE.BoxGeometry()
  const surfaces = [
    new THREE.MeshStandardMaterial({ roughness: 0.74 }),
    new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.45 }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.2) }),
  ]
  const batches = surfaces.map(() => [])
  const part = new THREE.Object3D()
  function block(mat, color, x, y, z, w, h, d, yaw = 0) {
    part.position.set(x, y, z)
    part.rotation.set(0, yaw, 0)
    part.scale.set(w, h, d)
    part.updateMatrix()
    batches[mat].push([part.matrix.clone(), color])
  }
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) {
    block(1, (x + z) % 2 ? '#354051' : '#67717c', x * 1.35, -0.43, z * 1.35, 1.34, 0.12, 1.34)
  }
  for (let wall = 0; wall < 4; wall++) {
    const a = wall * Math.PI / 2
    function local(mat, color, x, y, z, w, h, d) {
      block(mat, color, x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a), w, h, d, a)
    }
    local(0, '#354252', 0, 4, -12, 24, 9, 0.45)
    local(1, '#21303f', 0, 1.28, -11.69, 24, 0.18, 0.13)
    local(1, '#27303a', 0, 5.4, -10.5, 23, 0.28, 0.44)
    for (let row = 0; row < 3; row++) for (let col = 0; col < 6; col++) {
      local(0, (row + col) % 2 ? '#303943' : '#c4c4b4', -3.0 + col * 0.33, 2.2 + row * 0.32, -11.41, 0.33, 0.32, 0.06)
    }
    for (let i = -2; i <= 2; i++) {
      local(1, '#253342', i * 4.6, 3.1, -11.55, 0.32, 7.2, 0.42)
      local(1, '#20313e', i * 4.6 + 2.0, 3.7, -11.48, 3.38, 1.42, 0.16)
      for (let p = 0; p < 5; p++) {
        local(1, p % 2 ? '#496376' : '#547182', i * 4.6 + 0.72 + p * 0.63, 3.72, -11.35, 0.57, 1.20, 0.08)
      }
      local(2, '#ffdb9a', i * 4.6, 3.05, -10.97, 1.2, 0.09, 0.45)
    }
    for (let j = -1; j <= 1; j++) {
      const x = j * 5.4 + (wall % 2 ? 1 : 0)
      const paint = ['#97483a', '#31536c', '#ac7133'][(j + wall + 1) % 3]
      local(1, paint, x, 0.54, -10.7, 2.7, 1.72, 1.0)
      local(1, '#73818b', x, 1.44, -10.7, 2.84, 0.13, 1.12)
      for (let row = 0; row < 5; row++) {
        local(1, '#34414b', x, 0.13 + row * 0.27, -10.18, 2.48, 0.035, 0.035)
        local(1, '#afbbc0', x, 0.20 + row * 0.27, -10.12, 1.8, 0.046, 0.08)
      }
      local(0, '#283442', x, 2.10, -11.52, 2.70, 1.05, 0.13)
      for (let tool = 0; tool < 6; tool++) {
        const tx = x - 1.04 + tool * 0.40
        local(1, '#adb6b5', tx, 2.14, -11.40, 0.065, 0.44 + (tool % 3) * 0.11, 0.07)
        local(1, tool % 2 ? '#cf8041' : '#627e91', tx, 1.93, -11.39, 0.12, 0.18, 0.09)
      }
    }
    const lamp = new THREE.PointLight(wall % 2 ? '#a2d8ed' : '#ffc88c', 66, 13, 2)
    lamp.position.set(-8.6 * Math.sin(a), 3.45, -8.6 * Math.cos(a))
    group.add(lamp)
  }
  const color = new THREE.Color()
  batches.forEach((items, i) => {
    const mesh = new THREE.InstancedMesh(geometry, surfaces[i], items.length)
    items.forEach(([matrix, tint], k) => { mesh.setMatrixAt(k, matrix); mesh.setColorAt(k, color.set(tint)) })
    mesh.receiveShadow = i < 2
    group.add(mesh)
  })
  // Soft contact under the stationary display kart supplements the long key shadow.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const falloff = ctx.createRadialGradient(32, 32, 4, 32, 32, 32)
  falloff.addColorStop(0, 'rgba(8,13,20,0.73)')
  falloff.addColorStop(0.63, 'rgba(8,13,20,0.48)')
  falloff.addColorStop(1, 'rgba(8,13,20,0)')
  ctx.fillStyle = falloff
  ctx.fillRect(0, 0, 64, 64)
  const contactMap = new THREE.CanvasTexture(canvas)
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 3.9), new THREE.MeshBasicMaterial({ map: contactMap, transparent: true, depthWrite: false }))
  contact.rotation.x = -Math.PI / 2
  contact.position.y = 0.004
  contact.renderOrder = -1
  group.add(contact)
  return {
    group,
    dispose() {
      for (const child of group.children) child.dispose?.()
      contact.geometry.dispose()
      contact.material.dispose()
      contactMap.dispose()
      geometry.dispose()
      for (const material of surfaces) material.dispose()
      group.removeFromParent()
    },
  }
}
