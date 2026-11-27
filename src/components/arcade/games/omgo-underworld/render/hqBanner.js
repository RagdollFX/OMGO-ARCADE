// Leuchtreklame der eigenen Gang am Hauptquartier: senkrechtes Neonschild in Gangfarbe neben der Tür
// (Rahmen + leuchtende Fläche + Streifen), nachts mit Bloom. Ein Mesh-Paar, nur sichtbar mit HQ-Gebäude.
import * as THREE from 'three'

export function createHqBanner(scene) {
  const group = new THREE.Group()
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1b1c20',
    roughness: 0.5,
    metalness: 0.6,
  })
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ff3fa4', toneMapped: false })
  const stripMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 1.05), frameMat)
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 0.85), glowMat)
  const strips = [0.7, 0, -0.7].map((y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.6), stripMat)
    m.position.y = y
    return m
  })
  frame.castShadow = true
  group.add(frame, glow, ...strips)
  group.visible = false
  scene.add(group)
  const color = new THREE.Color()

  /** door: { x, z, nx, nz } | null; hex: Gangfarbe; night 0 … 1 */
  function update(door, hex, night, time, visible) {
    group.visible = !!door && visible
    if (!group.visible) return
    // neben der Tür an der Fassade, quer zur Wand
    const sx = -door.nz
    const sz = door.nx
    group.position.set(door.x - door.nx * 1.4 + sx * 2.2, 3.6, door.z - door.nz * 1.4 + sz * 2.2)
    group.rotation.y = Math.atan2(door.nx, door.nz) + Math.PI / 2
    const pulse = 0.85 + 0.15 * Math.sin(time * 2.4)
    color.set(hex).multiplyScalar((0.6 + night * 2.6) * pulse)
    glowMat.color.copy(color)
    stripMat.color.setScalar(0.8 + night * 2)
  }

  function dispose() {
    scene.remove(group)
    for (const m of [frame, glow, ...strips]) m.geometry.dispose()
    frameMat.dispose()
    glowMat.dispose()
    stripMat.dispose()
  }

  return { update, dispose }
}
