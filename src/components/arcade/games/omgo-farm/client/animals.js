// Verhalten der Tiere: laufen selbstständig um ihr Zuhause, bleiben stehen, picken/grasen, schlafen nachts,
// schauen zum Farmer, hüpfen vor Freude beim Streicheln. Ist ein Produkt bereit, schwebt es über dem Tier.
import * as THREE from 'three'
import { assetGroup } from '../render/materials.js'
import { OBJECTS } from '../shared/objects.js'
import { ANIMALS } from '../shared/animals.js'
import { VOXEL } from '../shared/config.js'

const rand = (a, b) => a + Math.random() * (b - a)
const SPEED = { chicken: 0.75, cow: 0.55, sheep: 0.6 }
const RADIUS = { chicken: 0.16, cow: 0.34, sheep: 0.3 }
const ROAM = { chicken: 2.8, cow: 3.6, sheep: 3.6 }

export function createAnimals({
  scene,
  library,
  materials,
  collision,
  particles,
  audio,
  getState,
}) {
  const group = new THREE.Group()
  scene.add(group)
  const views = new Map() // animal.id → view

  function homeOf(a) {
    const o = getState().objects.find((x) => x.uid === a.home)
    if (!o) return null
    const [w, d] = OBJECTS[o.type].size
    // Auslauf vor dem Gebäude
    return { x: o.i + w / 2, z: o.j + d + 1.2, w, sleep: { x: o.i + w / 2, z: o.j + d + 0.4 } }
  }

  function create(a) {
    const key = a.kind === 'chicken' ? `animal:chicken:${a.v ?? 0}` : `animal:${a.kind}`
    const asset = library.get(key)
    if (!asset) return null
    const { root, parts } = assetGroup(asset, materials)
    root.traverse((o) => o.isMesh && (o.castShadow = true))
    group.add(root)
    const home = homeOf(a)
    const start = collision.unstuck(
      (home?.x ?? 10) + rand(-1, 1),
      (home?.z ?? 10) + rand(-0.5, 0.8),
      RADIUS[a.kind],
    )
    // schwebendes Produkt
    let bubble = null
    const pAsset = library.get(`item:${ANIMALS[a.kind].product}`)
    if (pAsset) {
      bubble = assetGroup(pAsset, materials, { shadows: false }).root
      bubble.scale.setScalar(0.55)
      bubble.visible = false
      group.add(bubble)
    }
    return {
      a,
      root,
      parts,
      bubble,
      x: start.x,
      z: start.z,
      yaw: rand(0, Math.PI * 2),
      state: 'idle',
      timer: rand(0.5, 2),
      target: null,
      phase: Math.random() * 10,
      hop: 0,
      height: asset.box.max.y,
      soundT: rand(4, 15),
    }
  }

  function sync() {
    const state = getState()
    const ids = new Set(state.animals.map((a) => a.id))
    for (const [id, v] of views) {
      if (ids.has(id)) continue
      group.remove(v.root)
      if (v.bubble) group.remove(v.bubble)
      views.delete(id)
    }
    for (const a of state.animals) {
      const v = views.get(a.id)
      if (v) v.a = a
      else {
        const nv = create(a)
        if (nv) views.set(a.id, nv)
      }
    }
  }

  function decide(v, night, player) {
    const home = homeOf(v.a)
    if (!home) return
    if (night > 0.6) {
      v.state = 'sleepWalk'
      v.target = {
        x: home.sleep.x + rand(-home.w * 0.35, home.w * 0.35),
        z: home.sleep.z + rand(0, 0.5),
      }
      return
    }
    const r = Math.random()
    const dp = Math.hypot(player.x - v.x, player.z - v.z)
    if (dp < 1.8 && r < 0.35) {
      v.state = 'look'
      v.timer = rand(1.5, 3)
    } else if (r < 0.55) {
      const ang = rand(0, Math.PI * 2)
      const rr = rand(0.4, ROAM[v.a.kind])
      v.target = { x: home.x + Math.cos(ang) * rr, z: home.z + Math.sin(ang) * rr * 0.8 }
      v.state = 'walk'
      v.timer = 8
    } else if (r < 0.8) {
      v.state = 'eat'
      v.timer = rand(2, 4.5)
    } else {
      v.state = 'idle'
      v.timer = rand(1.5, 3.5)
    }
  }

  function update(dt, time, { night, player, paused }) {
    for (const v of views.values()) {
      const kind = v.a.kind
      if (!paused) {
        v.timer -= dt
        if (v.state === 'walk' || v.state === 'sleepWalk') {
          const dx = v.target.x - v.x
          const dz = v.target.z - v.z
          const d = Math.hypot(dx, dz)
          if (d < 0.1 || v.timer <= 0) {
            if (v.state === 'sleepWalk') {
              v.state = 'sleep'
              v.timer = 9999
            } else {
              v.state = 'idle'
              v.timer = rand(0.8, 2)
            }
          } else {
            const sp = SPEED[kind] * dt
            const res = collision.move(v.x, v.z, (dx / d) * sp, (dz / d) * sp, RADIUS[kind])
            if (res.blocked) v.timer = Math.min(v.timer, 0.2)
            v.x = res.x
            v.z = res.z
            turn(v, Math.atan2(dx, dz), dt * 5)
            v.phase += dt * (kind === 'chicken' ? 16 : 7)
          }
        } else if (v.state === 'sleep') {
          if (night < 0.4) {
            v.state = 'idle'
            v.timer = 1
          } else if (Math.random() < dt * 0.35)
            particles.emit(
              'magic',
              { x: v.x, y: v.height + 0.1, z: v.z },
              {
                n: 1,
                colors: ['#dfe8ff'],
                speed: [0.05, 0.1],
                up: [0.3, 0.4],
                life: [1.6, 2],
                gravity: 0,
              },
            )
        } else if (v.state === 'look') {
          turn(v, Math.atan2(player.x - v.x, player.z - v.z), dt * 4)
          if (v.timer <= 0) decide(v, night, player)
        } else if (v.timer <= 0) decide(v, night, player)
        if (night > 0.6 && !['sleep', 'sleepWalk'].includes(v.state)) decide(v, night, player)

        v.soundT -= dt
        if (v.soundT <= 0) {
          v.soundT = rand(10, 28)
          const dp = Math.hypot(player.x - v.x, player.z - v.z)
          if (dp < 7 && v.state !== 'sleep') audio.play(ANIMALS[kind].sound)
        }
      }
      animate(v, dt, time)
    }
  }

  function turn(v, target, k) {
    let d = target - v.yaw
    d = Math.atan2(Math.sin(d), Math.cos(d))
    v.yaw += d * Math.min(1, k)
  }

  function animate(v, dt, time) {
    const p = v.parts
    const walking = v.state === 'walk' || v.state === 'sleepWalk'
    const sw = walking ? Math.sin(v.phase) : 0
    const legs = Object.keys(p).filter((n) => n.startsWith('leg'))
    legs.forEach((n, i) => {
      const sign = n.endsWith('L') || n === 'legFL' || n === 'legBR' ? 1 : -1
      p[n].rotation.x = sw * 0.6 * sign * (i % 2 ? 1 : -1)
    })
    let headX = 0
    let bodyY = 0
    if (v.state === 'eat')
      headX =
        v.a.kind === 'chicken'
          ? Math.sin(time * 9 + v.phase) > 0.2
            ? 0.9
            : 0.25
          : 0.75 + Math.sin(time * 2 + v.phase) * 0.08
    else if (v.state === 'sleep') {
      headX = 0.35
      bodyY = v.a.kind === 'chicken' ? -3 : -6
    } else headX = Math.sin(time * 1.2 + v.phase) * 0.06
    if (walking && v.a.kind === 'chicken') headX += Math.sin(v.phase * 2) * 0.12
    p.head.rotation.x += (headX - p.head.rotation.x) * Math.min(1, dt * 8)
    p.head.rotation.y = v.state === 'idle' ? Math.sin(time * 0.7 + v.phase) * 0.3 : 0
    if (v.hop > 0) {
      v.hop = Math.max(0, v.hop - dt)
      bodyY += Math.abs(Math.sin(v.hop * 14)) * 5
    }
    const breathe = Math.sin(time * 2 + v.phase) * 0.02
    p.body.scale.set(1 + breathe * 0.5, 1 + breathe, 1)
    v.root.position.set(v.x, bodyY * VOXEL, v.z)
    v.root.rotation.y = v.yaw
    if (v.bubble) {
      v.bubble.visible = !!v.a.product
      v.bubble.position.set(v.x, v.height + 0.25 + Math.sin(time * 2.5 + v.phase) * 0.05, v.z)
      v.bubble.rotation.y = time * 0.8
    }
  }

  /** Tier hat sich gefreut (Streicheln/Füttern) */
  function cheer(id) {
    const v = views.get(id)
    if (!v) return
    v.hop = 0.45
    v.state = 'look'
    v.timer = 2
    const heart = library.get('fx:heart')
    if (heart) {
      const h = assetGroup(heart, materials, { shadows: false }).root
      h.position.set(v.x, v.height + 0.1, v.z)
      h.scale.setScalar(1.4)
      group.add(h)
      floaters.push({ obj: h, t: 0 })
    }
    particles.emit('sparkle', { x: v.x, y: v.height, z: v.z }, { n: 6 })
  }
  const floaters = []
  function updateFloaters(dt, camYaw) {
    for (let k = floaters.length - 1; k >= 0; k--) {
      const f = floaters[k]
      f.t += dt
      f.obj.position.y += dt * 0.5
      f.obj.rotation.y = camYaw
      const s = 1.4 * (f.t < 0.2 ? f.t / 0.2 : Math.max(0, 1 - (f.t - 0.8) / 0.4))
      f.obj.scale.setScalar(s)
      if (f.t > 1.2) {
        group.remove(f.obj)
        floaters.splice(k, 1)
      }
    }
  }

  /** Tier unter dem Strahl (Kugel um den Körper) */
  const sphere = new THREE.Sphere()
  function pick(ray) {
    let best = null
    let bd = Infinity
    for (const v of views.values()) {
      sphere.center.set(v.x, v.height * 0.5, v.z)
      sphere.radius = Math.max(0.28, v.height * 0.6)
      const hit = ray.intersectSphere(sphere, new THREE.Vector3())
      if (!hit) continue
      const d = hit.distanceTo(ray.origin)
      if (d < bd) {
        bd = d
        best = v
      }
    }
    return best ? { animal: best.a, x: best.x, z: best.z, dist: bd } : null
  }

  function nearest(x, z, maxD) {
    let best = null
    let bd = maxD
    for (const v of views.values()) {
      const d = Math.hypot(v.x - x, v.z - z)
      if (d < bd) {
        bd = d
        best = v
      }
    }
    return best ? { animal: best.a, x: best.x, z: best.z, dist: bd } : null
  }

  return {
    sync,
    update(dt, time, opts) {
      update(dt, time, opts)
      updateFloaters(dt, Math.PI / 4)
    },
    cheer,
    pick,
    nearest,
    position: (id) => {
      const v = views.get(id)
      return v ? { x: v.x, z: v.z, height: v.height } : null
    },
    dispose() {
      scene.remove(group)
    },
  }
}
