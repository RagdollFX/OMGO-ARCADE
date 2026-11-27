// Voxel-Partikel: kleine Würfel (ein InstancedMesh, ein Draw Call) für Erde, Wasserspritzer, Holzsplitter,
// Steinsplitter, Blätter, Blüten, Rauch und Funkeln. Leuchtende Partikel (Glühwürmchen, Funken) laufen
// über einen zweiten, unbeleuchteten Pool, der nachts im Bloom glüht.
import * as THREE from 'three'
import { VOXEL } from '../shared/config.js'

const PRESETS = {
  dirt: {
    colors: ['#7b5036', '#946444', '#a8774f'],
    n: 10,
    speed: [0.8, 1.6],
    up: [1.2, 2.2],
    size: [1.6, 2.6],
    life: [0.45, 0.8],
    gravity: 9,
  },
  dust: {
    colors: ['#d9c7a3', '#e6d8bb', '#cbb48c'],
    n: 3,
    speed: [0.2, 0.5],
    up: [0.3, 0.6],
    size: [1.2, 2],
    life: [0.35, 0.55],
    gravity: 1.5,
  },
  water: {
    colors: ['#8fdcf0', '#b9ecf7', '#6cc3d8'],
    n: 9,
    speed: [0.4, 1.1],
    up: [0.8, 1.8],
    size: [1, 1.8],
    life: [0.35, 0.6],
    gravity: 9,
  },
  splash: {
    colors: ['#b9ecf7', '#e2f8fc'],
    n: 5,
    speed: [0.3, 0.7],
    up: [0.6, 1.2],
    size: [0.8, 1.3],
    life: [0.25, 0.4],
    gravity: 8,
  },
  wood: {
    colors: ['#c79362', '#ad7a4e', '#e1b07f', '#7b5539'],
    n: 9,
    speed: [1, 2.2],
    up: [1.2, 2.6],
    size: [1.4, 2.4],
    life: [0.6, 1],
    gravity: 9,
    spin: true,
  },
  leaf: {
    colors: ['#70b75b', '#84c867', '#5ea352', '#9dd877'],
    n: 10,
    speed: [0.6, 1.4],
    up: [0.6, 1.6],
    size: [1.4, 2.2],
    life: [1.2, 2],
    gravity: 1.2,
    drag: 1.6,
    spin: true,
    flutter: true,
  },
  petal: {
    colors: ['#fdc8d9', '#ffdbe6', '#f9b5cc'],
    n: 1,
    speed: [0.2, 0.5],
    up: [-0.1, 0.1],
    size: [1, 1.4],
    life: [3, 5],
    gravity: 0.35,
    drag: 0.6,
    spin: true,
    flutter: true,
  },
  stone: {
    colors: ['#9e9b9c', '#b0adab', '#c3bfba', '#8d8a8c'],
    n: 9,
    speed: [1, 2.2],
    up: [1.2, 2.4],
    size: [1.4, 2.4],
    life: [0.5, 0.8],
    gravity: 10,
    spin: true,
  },
  harvest: {
    colors: ['#9dd877', '#ffe08a', '#ffffff'],
    n: 10,
    speed: [0.5, 1.2],
    up: [1.4, 2.4],
    size: [1, 1.8],
    life: [0.5, 0.9],
    gravity: 6,
  },
  smoke: {
    colors: ['#e8e4ea', '#d9d4dc', '#f4f1f6'],
    n: 1,
    speed: [0.05, 0.15],
    up: [0.35, 0.55],
    size: [3, 4.5],
    life: [2.6, 3.6],
    gravity: -0.05,
    drag: 0.4,
    grow: 1.8,
  },
  steam: {
    colors: ['#ffffff', '#f4f6fa', '#e9edf4'],
    n: 1,
    speed: [0.03, 0.1],
    up: [0.45, 0.7],
    size: [1.6, 2.6],
    life: [1.4, 2.2],
    gravity: -0.1,
    drag: 0.6,
    grow: 2.2,
  },
  // Pusteblumen-Schirmchen, die mit dem Wind treiben
  fluff: {
    colors: ['#fbfaf4', '#f1efe6'],
    n: 1,
    speed: [0.3, 0.6],
    up: [0.05, 0.2],
    size: [0.7, 1],
    life: [5, 8],
    gravity: 0.03,
    drag: 0.2,
    flutter: true,
    spin: true,
  },
  rainSplash: {
    colors: ['#cde7f5', '#e6f4fb'],
    n: 2,
    speed: [0.2, 0.5],
    up: [0.4, 0.8],
    size: [0.8, 1.1],
    life: [0.18, 0.3],
    gravity: 8,
  },
}
const GLOW_PRESETS = {
  // Schwebstaub/Pollen im Sonnenlicht
  mote: {
    colors: ['#cfc29a', '#d8cfae', '#c9bd94'],
    n: 1,
    speed: [0.02, 0.08],
    up: [-0.02, 0.04],
    size: [0.45, 0.7],
    life: [4, 7],
    gravity: 0,
    drag: 0,
    wander: true,
  },
  // Tautropfen funkeln am Morgen
  dew: {
    colors: ['#ffffff', '#e8f6ff', '#fff8e0'],
    n: 1,
    speed: [0, 0],
    up: [0, 0],
    size: [0.5, 0.8],
    life: [0.4, 0.9],
    gravity: 0,
  },
  sparkle: {
    colors: ['#fff6c8', '#ffffff', '#ffe08a'],
    n: 8,
    speed: [0.3, 0.8],
    up: [0.8, 1.6],
    size: [1, 1.6],
    life: [0.5, 0.9],
    gravity: 1.5,
  },
  firefly: {
    colors: ['#e9ff9a', '#fff7a8'],
    n: 1,
    speed: [0.05, 0.15],
    up: [-0.05, 0.05],
    size: [1, 1.2],
    life: [5, 9],
    gravity: 0,
    drag: 0,
    wander: true,
  },
  magic: {
    colors: ['#ffd1e8', '#d6c4ff', '#c8f4ff'],
    n: 14,
    speed: [0.6, 1.4],
    up: [1, 2],
    size: [1, 1.6],
    life: [0.7, 1.1],
    gravity: 2,
  },
}

const rand = (a, b) => a + Math.random() * (b - a)

function createPool(scene, capacity, material) {
  const geo = new THREE.BoxGeometry(1, 1, 1)
  const mesh = new THREE.InstancedMesh(geo, material, capacity)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  mesh.count = 0
  mesh.frustumCulled = false
  scene.add(mesh)
  return { mesh, geo, list: [], capacity }
}

export function createParticles(scene) {
  const litMat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  const glowMat = new THREE.MeshBasicMaterial({ toneMapped: false })
  const lit = createPool(scene, 900, litMat)
  const glow = createPool(scene, 260, glowMat)
  lit.mesh.castShadow = false
  const tmpM = new THREE.Matrix4()
  const tmpQ = new THREE.Quaternion()
  const tmpE = new THREE.Euler()
  const tmpS = new THREE.Vector3()
  const tmpP = new THREE.Vector3()
  const col = new THREE.Color()
  const colorCache = new Map()
  const toColor = (hex) => {
    let c = colorCache.get(hex)
    if (!c) colorCache.set(hex, (c = new THREE.Color(hex)))
    return c
  }

  /**
   * Partikel ausstoßen. pos: THREE.Vector3 | {x,y,z}; opts: { n, colors, dir (Vector3 für gerichtete Strahlen), spread }
   */
  function emit(kind, pos, opts = {}) {
    const glowing = !!GLOW_PRESETS[kind]
    const p = { ...(GLOW_PRESETS[kind] ?? PRESETS[kind]), ...opts }
    if (!p.colors) return
    const pool = glowing ? glow : lit
    const n = opts.n ?? p.n
    for (let k = 0; k < n; k++) {
      if (pool.list.length >= pool.capacity) pool.list.shift()
      const a = Math.random() * Math.PI * 2
      const sp = rand(...p.speed)
      const v = new THREE.Vector3(Math.cos(a) * sp, rand(...p.up), Math.sin(a) * sp)
      if (opts.dir) v.add(opts.dir.clone().multiplyScalar(rand(0.7, 1.2)))
      const spread = opts.spread ?? 0.08
      pool.list.push({
        x: pos.x + (Math.random() - 0.5) * spread,
        y: pos.y + (Math.random() - 0.5) * spread * 0.5,
        z: pos.z + (Math.random() - 0.5) * spread,
        v,
        life: 0,
        max: rand(...p.life),
        size: rand(...p.size) * VOXEL,
        color: toColor(p.colors[Math.floor(Math.random() * p.colors.length)]),
        g: p.gravity ?? 9,
        drag: p.drag ?? 0.3,
        spin: p.spin ? [rand(-6, 6), rand(-6, 6)] : null,
        rot: [Math.random() * 6, Math.random() * 6],
        flutter: p.flutter ? rand(2, 4) : 0,
        wander: !!p.wander,
        kind,
        grow: p.grow ?? 0,
        phase: Math.random() * 10,
      })
    }
  }

  function step(pool, dt, time) {
    let n = 0
    const keep = []
    for (const q of pool.list) {
      q.life += dt
      if (q.life >= q.max) continue
      keep.push(q)
      q.v.y -= q.g * dt
      const dr = Math.max(0, 1 - q.drag * dt)
      q.v.x *= dr
      q.v.z *= dr
      if (q.flutter) {
        q.v.x += Math.sin(time * q.flutter + q.phase) * dt * 0.8
        q.v.y = Math.max(q.v.y, -0.35)
      }
      if (q.wander) {
        q.v.x += Math.sin(time * 0.7 + q.phase) * dt * 0.25
        q.v.z += Math.cos(time * 0.6 + q.phase * 1.3) * dt * 0.25
        q.v.y = Math.sin(time * 0.9 + q.phase) * 0.08
      }
      q.x += q.v.x * dt
      q.y += q.v.y * dt
      q.z += q.v.z * dt
      if (q.y < 0.01 && q.g > 0) {
        q.y = 0.01
        q.v.set(q.v.x * 0.4, 0, q.v.z * 0.4)
      }
      if (q.spin) {
        q.rot[0] += q.spin[0] * dt
        q.rot[1] += q.spin[1] * dt
      }
      const t = q.life / q.max
      // Ausblenden über die Größe (Instanzen teilen ein Material)
      let s = q.size * (t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1) * (1 + q.grow * t)
      if (q.wander)
        s =
          q.size * (0.6 + 0.4 * Math.sin(time * 3 + q.phase)) * Math.min(1, q.life, q.max - q.life)
      tmpE.set(q.rot[0], q.rot[1], 0)
      tmpQ.setFromEuler(tmpE)
      tmpS.set(s, s, s)
      tmpP.set(q.x, q.y, q.z)
      tmpM.compose(tmpP, tmpQ, tmpS)
      pool.mesh.setMatrixAt(n, tmpM)
      col.copy(q.color)
      pool.mesh.setColorAt(n, col)
      n++
    }
    pool.list = keep
    pool.mesh.count = n
    pool.mesh.instanceMatrix.needsUpdate = true
    if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true
  }

  return {
    emit,
    update(dt, time) {
      step(lit, dt, time)
      step(glow, dt, time)
    },
    count: () => lit.list.length + glow.list.length,
    countOf: (kind) => glow.list.filter((q) => q.kind === kind).length,
    dispose() {
      for (const p of [lit, glow]) {
        scene.remove(p.mesh)
        p.geo.dispose()
        p.mesh.dispose()
      }
      litMat.dispose()
      glowMat.dispose()
    },
  }
}
