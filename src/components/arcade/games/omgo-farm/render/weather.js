// Wetter-Darstellung: Regentropfen (instanzierte Voxel-Striche um den sichtbaren Bereich) mit Spritzern,
// und Wolken, die langsam unter und neben der schwebenden Insel vorbeiziehen.
import * as THREE from 'three'
import { VOXEL, WORLD } from '../shared/config.js'
import { assetGroup } from './materials.js'

const DROPS = 700

export function createWeather(scene, library, materials, particles) {
  // ---------- Regen ----------
  const geo = new THREE.BoxGeometry(VOXEL * 0.7, VOXEL * 7, VOXEL * 0.7)
  const mat = new THREE.MeshBasicMaterial({
    color: '#cfe6f7',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const rain = new THREE.InstancedMesh(geo, mat, DROPS)
  rain.frustumCulled = false
  rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  rain.count = 0
  scene.add(rain)
  const drops = Array.from({ length: DROPS }, () => ({
    x: 0,
    y: Math.random() * 10,
    z: 0,
    s: 7 + Math.random() * 3,
  }))
  const tmp = new THREE.Matrix4()
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0, -0.12))
  const one = new THREE.Vector3(1, 1, 1)
  const pos = new THREE.Vector3()

  // ---------- Wolken ----------
  const clouds = []
  for (let k = 0; k < 9; k++) {
    const asset = library.get(`cloud:${k % 3}`)
    if (!asset) continue
    const { root } = assetGroup(asset, materials, { shadows: false, ghost: materials.cloud })
    root.traverse((o) => o.isMesh && (o.renderOrder = -1))
    const s = 0.8 + Math.random() * 0.9
    root.scale.setScalar(s)
    const side = k % 3
    const c = {
      root,
      speed: 0.12 + Math.random() * 0.12,
      y: -2.2 - Math.random() * 3.5,
      x: Math.random() * (WORLD.w + 20) - 10,
      z:
        side === 0
          ? WORLD.h + 2 + Math.random() * 6
          : side === 1
            ? Math.random() * WORLD.h
            : -4 - Math.random() * 4,
    }
    if (side === 1) c.x = WORLD.w + 3 + Math.random() * 8
    root.position.set(c.x, c.y, c.z)
    clouds.push(c)
    scene.add(root)
  }

  let level = 0
  function update(dt, time, rainLevel, focus, viewSize) {
    level += (rainLevel - level) * Math.min(1, dt * 0.8)
    const active = Math.round(DROPS * level)
    mat.opacity = 0.55 * Math.min(1, level * 1.5)
    rain.count = active
    const span = viewSize * 0.9 + 3
    for (let i = 0; i < active; i++) {
      const d = drops[i]
      d.y -= d.s * dt
      d.x += 0.9 * dt
      if (d.y < 0 || Math.abs(d.x - focus.x) > span || Math.abs(d.z - focus.z) > span) {
        if (d.y < 0 && i % 9 === 0 && Math.abs(d.x - focus.x) < span * 0.7)
          particles.emit('rainSplash', { x: d.x, y: 0.02, z: d.z })
        d.x = focus.x + (Math.random() * 2 - 1) * span
        d.z = focus.z + (Math.random() * 2 - 1) * span
        d.y = 4 + Math.random() * 6
      }
      pos.set(d.x, d.y, d.z)
      tmp.compose(pos, tilt, one)
      rain.setMatrixAt(i, tmp)
    }
    if (active) rain.instanceMatrix.needsUpdate = true
    for (const c of clouds) {
      c.x += c.speed * dt
      if (c.x > WORLD.w + 16) c.x = -16
      c.root.position.set(c.x, c.y + Math.sin(time * 0.2 + c.speed * 40) * 0.15, c.z)
    }
    return level
  }

  return {
    update,
    get level() {
      return level
    },
    dispose() {
      scene.remove(rain)
      rain.dispose()
      geo.dispose()
      mat.dispose()
      for (const c of clouds) scene.remove(c.root)
    },
  }
}
