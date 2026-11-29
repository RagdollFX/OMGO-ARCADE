// OMGO ZOMBIES: Effekte. Alles läuft über Pools mit InstancedMesh, damit auch bei vielen
// Schüssen und Explosionen die Zahl der Draw-Calls klein bleibt.
import * as THREE from 'three'
import { splatTexture, glowTexture } from './textures'

const m4 = new THREE.Matrix4()
const q = new THREE.Quaternion()
const e = new THREE.Euler()
const p = new THREE.Vector3()
const s = new THREE.Vector3()
const c = new THREE.Color()

function instanced(scene, geometry, material, max, { shadow = false } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, c.set(0xffffff))
  mesh.frustumCulled = false
  mesh.castShadow = shadow
  mesh.count = 0
  scene.add(mesh)
  return mesh
}

function finish(mesh, count) {
  mesh.count = count
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
}

// Kugeln, Flammen, Beschwörungen, Böen und Blitzsegmente teilen sich diesen Vorrat
const TRACER_MAX = 1200

export function createEffects(scene) {
  const disposables = []
  const keep = (x) => (disposables.push(x), x)

  // ---------- Leuchtspuren (Kugeln, Plasma, Raketen) ----------
  const tracerMesh = instanced(
    scene,
    keep(new THREE.BoxGeometry(1, 1, 1)),
    keep(new THREE.MeshBasicMaterial({ toneMapped: false })),
    TRACER_MAX,
  )

  // Projektile zeichnet das Spiel selbst, hier nur die Darstellung: { x, y, z, angle, length, width, color }
  function drawTracers(list) {
    const n = Math.min(list.length, TRACER_MAX)
    for (let i = 0; i < n; i++) {
      const t = list[i]
      q.setFromEuler(e.set(0, t.angle, 0))
      m4.compose(p.set(t.x, t.y, t.z), q, s.set(t.width, t.width, t.length))
      tracerMesh.setMatrixAt(i, m4)
      tracerMesh.setColorAt(i, t.color)
    }
    finish(tracerMesh, n)
  }

  // ---------- Säurekugeln ----------
  const blobMesh = instanced(
    scene,
    keep(new THREE.IcosahedronGeometry(0.22, 1)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7dff3a).multiplyScalar(2.2), toneMapped: false })),
    240,
  )
  function drawBlobs(list, time) {
    const n = Math.min(list.length, 240)
    for (let i = 0; i < n; i++) {
      const b = list[i]
      const wobble = 1 + Math.sin(time * 20 + i) * 0.15
      m4.compose(p.set(b.x, b.y, b.z), q.identity(), s.setScalar(b.size * wobble))
      blobMesh.setMatrixAt(i, m4)
    }
    finish(blobMesh, n)
  }

  // ---------- XP-Kristalle ----------
  const orbMesh = instanced(
    scene,
    keep(new THREE.OctahedronGeometry(0.14, 0)),
    keep(new THREE.MeshBasicMaterial({ toneMapped: false })),
    300,
  )
  const orbSmall = new THREE.Color(0x45f0ff).multiplyScalar(2.2)
  const orbBig = new THREE.Color(0xb6ff3a).multiplyScalar(2.4)
  // list: { x, z, value }
  function drawOrbs(list, time) {
    const n = Math.min(list.length, 300)
    for (let i = 0; i < n; i++) {
      const o = list[i]
      const size = 0.8 + Math.min(1.6, Math.sqrt(o.value) * 0.22)
      q.setFromEuler(e.set(0, time * 3 + i, 0))
      m4.compose(p.set(o.x, 0.35 + Math.sin(time * 5 + i) * 0.08, o.z), q, s.setScalar(size))
      orbMesh.setMatrixAt(i, m4)
      orbMesh.setColorAt(i, o.value >= 10 ? orbBig : orbSmall)
    }
    finish(orbMesh, n)
  }

  // ---------- Partikel ----------
  // Zwei Sorten: matte Brocken (Schleim, Splitter, Hülsen) und leuchtende Funken
  const particleGeo = keep(new THREE.BoxGeometry(1, 1, 1))
  const debrisMesh = instanced(
    scene,
    particleGeo,
    keep(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 })),
    700,
    { shadow: true },
  )
  const sparkMesh = instanced(scene, particleGeo, keep(new THREE.MeshBasicMaterial({ toneMapped: false })), 500)
  const debris = []
  const sparks = []

  function emit(list, max, opts) {
    if (list.length >= max) list.shift()
    list.push({
      x: opts.x, y: opts.y, z: opts.z,
      vx: opts.vx, vy: opts.vy, vz: opts.vz,
      size: opts.size, life: opts.life, maxLife: opts.life,
      color: new THREE.Color(opts.color).multiplyScalar(opts.glow ?? 1),
      spin: (Math.random() - 0.5) * 18, rot: Math.random() * 6,
      gravity: opts.gravity ?? 22, bounce: opts.bounce ?? 0.35,
    })
  }

  // Wolke aus count Teilen in alle Richtungen
  function burst({ x, y = 0.8, z, count = 10, color, speed = 5, size = 0.14, life = 0.8, glow, up = 4, gravity, spread = 1 }) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const f = speed * (0.3 + Math.random() * 0.9)
      emit(glow ? sparks : debris, glow ? 500 : 700, {
        x: x + (Math.random() - 0.5) * 0.3 * spread,
        y,
        z: z + (Math.random() - 0.5) * 0.3 * spread,
        vx: Math.cos(a) * f,
        vy: up * (0.4 + Math.random()),
        vz: Math.sin(a) * f,
        size: size * (0.6 + Math.random() * 0.8),
        life: life * (0.6 + Math.random() * 0.8),
        color,
        glow,
        gravity,
      })
    }
  }

  // Patronenhülse fliegt seitlich aus der Waffe
  function casing(x, y, z, angle) {
    const side = angle + Math.PI / 2
    emit(debris, 700, {
      x, y, z,
      vx: Math.sin(side) * 2.5 + (Math.random() - 0.5),
      vy: 3 + Math.random() * 2,
      vz: Math.cos(side) * 2.5 + (Math.random() - 0.5),
      size: 0.07, life: 1.6, color: 0xffb627, glow: 1.3, bounce: 0.45,
    })
  }

  function updateParticles(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const pt = list[i]
      pt.life -= dt
      if (pt.life <= 0) {
        list.splice(i, 1)
        continue
      }
      pt.vy -= pt.gravity * dt
      pt.x += pt.vx * dt
      pt.y += pt.vy * dt
      pt.z += pt.vz * dt
      pt.rot += pt.spin * dt
      if (pt.y < pt.size / 2) {
        pt.y = pt.size / 2
        pt.vy = -pt.vy * pt.bounce
        pt.vx *= 0.6
        pt.vz *= 0.6
        pt.spin *= 0.6
      }
    }
  }

  function drawParticles(list, mesh) {
    const n = list.length
    for (let i = 0; i < n; i++) {
      const pt = list[i]
      const k = Math.min(1, pt.life / (pt.maxLife * 0.35))
      q.setFromEuler(e.set(pt.rot, pt.rot * 0.7, 0))
      m4.compose(p.set(pt.x, pt.y, pt.z), q, s.setScalar(pt.size * k))
      mesh.setMatrixAt(i, m4)
      mesh.setColorAt(i, pt.color)
    }
    finish(mesh, n)
  }

  // ---------- Flecken am Boden ----------
  const splat = keep(splatTexture())
  const decalGeo = keep(new THREE.PlaneGeometry(1, 1))
  decalGeo.rotateX(-Math.PI / 2)
  const decalMesh = instanced(
    scene,
    decalGeo,
    keep(
      new THREE.MeshBasicMaterial({
        map: splat,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    ),
    220,
  )
  decalMesh.renderOrder = 1
  const decals = []
  function decal(x, z, size, color, glow = 1) {
    if (decals.length >= 220) decals.shift()
    decals.push({ x, z, size, angle: Math.random() * 6.28, age: 0, color: new THREE.Color(color).multiplyScalar(glow) })
  }
  function drawDecals(dt) {
    for (let i = decals.length - 1; i >= 0; i--) {
      decals[i].age += dt
      if (decals[i].age > 40) decals.splice(i, 1)
    }
    decals.forEach((d, i) => {
      const grow = Math.min(1, d.age * 8)
      const fade = d.age > 30 ? 1 - (d.age - 30) / 10 : 1
      q.setFromEuler(e.set(0, d.angle, 0))
      m4.compose(p.set(d.x, 0.015 + i * 0.00005, d.z), q, s.set(d.size * grow * fade, 1, d.size * grow * fade))
      decalMesh.setMatrixAt(i, m4)
      decalMesh.setColorAt(i, d.color)
    })
    finish(decalMesh, decals.length)
  }

  // ---------- Explosionen und Mündungsfeuer ----------
  const glow = keep(glowTexture())
  const flashes = []
  const flashGeo = keep(new THREE.PlaneGeometry(1, 1))
  const flashPool = Array.from({ length: 24 }, () => {
    const mat = keep(
      new THREE.MeshBasicMaterial({
        map: glow,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    )
    const mesh = new THREE.Mesh(flashGeo, mat)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  const shockGeo = keep(new THREE.RingGeometry(0.8, 1, 48))
  shockGeo.rotateX(-Math.PI / 2)
  const shockPool = Array.from({ length: 36 }, () => {
    const mat = keep(
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }),
    )
    const mesh = new THREE.Mesh(shockGeo, mat)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  const explosionLight = new THREE.PointLight(0xff8a3b, 0, 14, 1.4)
  scene.add(explosionLight)
  let lightLife = 0

  // Leuchtfleck, der kurz aufblitzt (zur Kamera gedreht)
  function flash(x, y, z, size, color, life = 0.08) {
    const mesh = flashPool.find((m) => !m.visible)
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, y, z)
    mesh.material.color.set(color).multiplyScalar(2)
    flashes.push({ mesh, life, maxLife: life, size, kind: 'flash' })
  }

  // Ring am Boden, der sich ausbreitet
  function shockwave(x, z, radius, color, life = 0.45) {
    const mesh = shockPool.find((m) => !m.visible)
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, 0.05, z)
    mesh.material.color.set(color).multiplyScalar(2)
    flashes.push({ mesh, life, maxLife: life, size: radius, kind: 'ring' })
  }

  // Warnkreis für einen Angriff, pulsiert bis zum Ablauf von life
  function warning(x, z, radius, life, color = 0xff2a4d) {
    const mesh = shockPool.find((m) => !m.visible)
    if (!mesh) return
    mesh.visible = true
    mesh.position.set(x, 0.05, z)
    mesh.material.color.set(color).multiplyScalar(2)
    flashes.push({ mesh, life, maxLife: life, size: radius, kind: 'warn' })
  }

  function explosion(x, z, radius, color = 0xff8a3b) {
    flash(x, 1, z, radius * 2.4, color, 0.35)
    flash(x, 0.8, z, radius * 1.2, 0xfff2b0, 0.18)
    shockwave(x, z, radius, color)
    burst({ x, z, y: 0.6, count: 26, color: 0xffc547, glow: 2.5, speed: radius * 3, size: 0.12, life: 0.6, up: 7 })
    burst({ x, z, y: 0.5, count: 16, color: 0x2a2530, speed: radius * 2, size: 0.22, life: 1.2, up: 8 })
    decal(x, z, radius * 1.1, 0x0c0a12, 1)
    explosionLight.position.set(x, 2, z)
    explosionLight.color.set(color)
    explosionLight.intensity = 60
    lightLife = 0.3
  }

  function updateFlashes(dt, camera) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]
      f.life -= dt
      const k = Math.max(0, f.life / f.maxLife)
      if (f.kind === 'flash') {
        f.mesh.quaternion.copy(camera.quaternion)
        f.mesh.scale.setScalar(f.size * (1.3 - k * 0.3))
        f.mesh.material.opacity = k
      } else if (f.kind === 'warn') {
        f.mesh.scale.setScalar(f.size * (1 + Math.sin(f.life * 30) * 0.03))
        f.mesh.material.opacity = 0.45 + (1 - k) * 0.55
      } else {
        f.mesh.scale.setScalar(f.size * (1 - k * k))
        f.mesh.material.opacity = k
      }
      if (f.life <= 0) {
        f.mesh.visible = false
        flashes.splice(i, 1)
      }
    }
    lightLife = Math.max(0, lightLife - dt)
    explosionLight.intensity = lightLife > 0 ? 60 * (lightLife / 0.3) : 0
  }

  return {
    burst,
    casing,
    decal,
    flash,
    shockwave,
    warning,
    explosion,
    drawTracers,
    drawBlobs,
    drawOrbs,
    update(dt, camera) {
      updateParticles(debris, dt)
      updateParticles(sparks, dt)
      drawParticles(debris, debrisMesh)
      drawParticles(sparks, sparkMesh)
      drawDecals(dt)
      updateFlashes(dt, camera)
    },
    clear() {
      debris.length = 0
      sparks.length = 0
      decals.length = 0
      flashes.forEach((f) => (f.mesh.visible = false))
      flashes.length = 0
      lightLife = 0
    },
    dispose() {
      for (const mesh of [tracerMesh, blobMesh, orbMesh, debrisMesh, sparkMesh, decalMesh]) {
        scene.remove(mesh)
        mesh.dispose()
      }
      flashPool.forEach((m) => scene.remove(m))
      shockPool.forEach((m) => scene.remove(m))
      scene.remove(explosionLight)
      disposables.forEach((d) => d.dispose())
    },
  }
}
