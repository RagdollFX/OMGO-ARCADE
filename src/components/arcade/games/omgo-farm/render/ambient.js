// Lebendige Kleinigkeiten: Schmetterlinge, vorbeiziehende Vögel, Glühwürmchen, Schornsteinrauch,
// fallende Kirschblüten und Blätter. Alles aus Voxeln, alles leicht – die Welt soll atmen.
import * as THREE from 'three'
import { assetGroup } from './materials.js'
import { WORLD } from '../shared/config.js'

const rand = (a, b) => a + Math.random() * (b - a)

export function createAmbient(scene, library, materials, particles, world) {
  const group = new THREE.Group()
  scene.add(group)

  // ---------- Schmetterlinge ----------
  const butterflies = []
  for (let k = 0; k < 7; k++) {
    const asset = library.get(`fx:butterfly:${k % 4}`)
    if (!asset) continue
    const { root, parts } = assetGroup(asset, materials, { shadows: false })
    root.scale.setScalar(1.3)
    group.add(root)
    butterflies.push({
      root,
      parts,
      pos: new THREE.Vector3(rand(4, 22), rand(0.3, 1), rand(4, 20)),
      target: new THREE.Vector3(),
      t: 0,
      phase: Math.random() * 10,
      speed: rand(0.5, 0.9),
      rest: 0,
    })
  }
  function pickTarget(b, focus) {
    const spots = world.flowerSpots()
    const near = spots.filter((s) => Math.abs(s.x - focus.x) < 9 && Math.abs(s.z - focus.z) < 9)
    const s =
      near.length && Math.random() < 0.7
        ? near[(Math.random() * near.length) | 0]
        : { x: focus.x + rand(-7, 7), z: focus.z + rand(-6, 6) }
    b.target.set(s.x + rand(-0.3, 0.3), rand(0.25, 1.1), s.z + rand(-0.3, 0.3))
  }

  // ---------- Vögel ----------
  const birds = []
  let nextFlock = rand(12, 30)
  function spawnFlock(focus) {
    const n = 3 + Math.floor(Math.random() * 3)
    const dir = new THREE.Vector3(rand(0.6, 1), 0, rand(-0.6, 0.4)).normalize()
    const start = new THREE.Vector3(
      focus.x - dir.x * 18,
      rand(3.2, 4.4),
      focus.z - dir.z * 18 + rand(-4, 4),
    )
    for (let k = 0; k < n; k++) {
      const asset = library.get('fx:bird')
      if (!asset) return
      const { root, parts } = assetGroup(asset, materials, { shadows: true })
      root.scale.setScalar(1.6)
      const off = new THREE.Vector3(-k * 0.5, rand(-0.2, 0.2), (k % 2 ? 1 : -1) * k * 0.35)
      root.position.copy(start).add(off)
      root.rotation.y = Math.atan2(dir.x, dir.z)
      group.add(root)
      birds.push({ root, parts, dir, life: 0, phase: Math.random() * 6 })
    }
  }

  let smokeT = 0
  let petalT = 0
  let leafT = 0
  let fireflyT = 0
  let moteT = 0
  let dewT = 0
  let fluffT = 0

  function update(dt, time, { night, wind, rain, focus, paused, hour = 12 }) {
    // Schmetterlinge: tagsüber, nicht bei Regen
    const visible = night < 0.45 && rain < 0.3
    for (const b of butterflies) {
      const s = b.root.scale.x
      const goal = visible ? 1.3 : 0
      b.root.scale.setScalar(s + (goal - s) * Math.min(1, dt * 2))
      b.root.visible = b.root.scale.x > 0.05
      if (!b.root.visible) continue
      if (b.rest > 0) {
        b.rest -= dt
        const flap = Math.sin(time * 3 + b.phase) * 0.5 + 0.6
        b.parts.wingL.rotation.z = -flap
        b.parts.wingR.rotation.z = flap
        continue
      }
      if (b.target.lengthSq() === 0 || b.pos.distanceTo(b.target) < 0.15) {
        if (Math.random() < 0.35) b.rest = rand(1.5, 4)
        pickTarget(b, focus)
      }
      const d = b.target.clone().sub(b.pos)
      const len = d.length()
      d.normalize()
      b.pos.addScaledVector(d, Math.min(len, b.speed * dt))
      b.pos.y += Math.sin(time * 4 + b.phase) * dt * 0.35
      b.root.position.copy(b.pos)
      b.root.rotation.y = Math.atan2(d.x, d.z)
      const flap = Math.sin(time * 22 + b.phase) * 1.1
      b.parts.wingL.rotation.z = -flap
      b.parts.wingR.rotation.z = flap
    }

    // Vögel
    nextFlock -= dt
    if (nextFlock <= 0 && night < 0.5 && rain < 0.5 && !paused) {
      spawnFlock(focus)
      nextFlock = rand(35, 80)
    }
    for (let i = birds.length - 1; i >= 0; i--) {
      const b = birds[i]
      b.life += dt
      b.root.position.addScaledVector(b.dir, dt * 3.4)
      b.root.position.y += Math.sin(time * 2 + b.phase) * dt * 0.2
      const flap = Math.sin(time * 14 + b.phase) * 0.9
      b.parts.wingL.rotation.z = flap
      b.parts.wingR.rotation.z = -flap
      if (b.life > 14) {
        group.remove(b.root)
        birds.splice(i, 1)
      }
    }

    if (paused) return

    // Schornsteinrauch
    const chimney = world.chimney()
    if (chimney) {
      smokeT -= dt
      if (smokeT <= 0) {
        particles.emit('smoke', chimney, {
          n: 1,
          spread: 0.06,
          dir: new THREE.Vector3(0.12 * wind, 0, -0.04),
        })
        smokeT = night > 0.5 || (night > 0.1 && night < 0.5) ? 0.32 : 0.55
      }
    }

    // Kirschblüten und Blätter
    petalT -= dt
    if (petalT <= 0) {
      petalT = rand(0.25, 0.6) / Math.max(0.4, wind)
      const trees = world.trees('tree-cherry', focus)
      if (trees.length) {
        const t = trees[(Math.random() * trees.length) | 0]
        particles.emit(
          'petal',
          { x: t.x + rand(-0.6, 0.6), y: rand(1.6, 2.4), z: t.z + rand(-0.6, 0.6) },
          { dir: new THREE.Vector3(0.25 * wind, 0, 0.1) },
        )
      }
    }
    leafT -= dt
    if (leafT <= 0) {
      leafT = rand(1.2, 3) / Math.max(0.4, wind)
      const trees = world.trees(null, focus)
      if (trees.length) {
        const t = trees[(Math.random() * trees.length) | 0]
        particles.emit(
          'leaf',
          { x: t.x + rand(-0.6, 0.6), y: rand(1.4, 2.2), z: t.z + rand(-0.6, 0.6) },
          { n: 1, speed: [0.1, 0.3], up: [-0.1, 0.1], life: [3, 4.5], gravity: 0.4 },
        )
      }
    }

    // Schwebstaub im Sonnenlicht (tagsüber, trocken)
    if (night < 0.35 && rain < 0.3) {
      moteT -= dt
      if (moteT <= 0) {
        moteT = 0.22
        particles.emit('mote', {
          x: focus.x + rand(-8, 8),
          y: rand(0.25, 2.2),
          z: focus.z + rand(-6, 6),
        })
      }
    }
    // Tau am Morgen: kurzes Funkeln im Gras
    if (hour > 5.2 && hour < 8.6 && rain < 0.3) {
      dewT -= dt
      if (dewT <= 0) {
        dewT = 0.06
        const x = focus.x + rand(-8, 8)
        const z = focus.z + rand(-6, 6)
        if (x > 1 && z > 1 && x < WORLD.w - 1 && z < WORLD.h - 1)
          particles.emit('dew', { x, y: rand(0.02, 0.12), z })
      }
    }
    // Pusteblumen-Schirmchen bei Wind
    fluffT -= dt
    if (fluffT <= 0 && rain < 0.4 && night < 0.6) {
      fluffT = rand(0.8, 2.2) / Math.max(0.5, wind)
      particles.emit(
        'fluff',
        { x: focus.x + rand(-9, 4), y: rand(0.3, 1.2), z: focus.z + rand(-6, 6) },
        { dir: new THREE.Vector3(0.5 * wind, 0.05, 0.15 * wind) },
      )
    }

    // Glühwürmchen nachts
    if (night > 0.55 && rain < 0.4) {
      fireflyT -= dt
      if (fireflyT <= 0) {
        fireflyT = 0.35
        if (particles.countOf('firefly') < 34) {
          const spots = world.fireflySpots(focus)
          const s =
            spots.length && Math.random() < 0.6
              ? spots[(Math.random() * spots.length) | 0]
              : { x: focus.x + rand(-8, 8), z: focus.z + rand(-6, 6) }
          if (s.x > 1 && s.z > 1 && s.x < WORLD.w - 1 && s.z < WORLD.h - 1)
            particles.emit('firefly', {
              x: s.x + rand(-1, 1),
              y: rand(0.3, 1.3),
              z: s.z + rand(-1, 1),
            })
        }
      }
    }
  }

  return {
    update,
    dispose() {
      scene.remove(group)
    },
  }
}
