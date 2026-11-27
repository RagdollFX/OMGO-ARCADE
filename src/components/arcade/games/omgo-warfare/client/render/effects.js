// Effekte: Leuchtspuren, Einschläge (Partikel + Einschusslöcher), Mündungsfeuer, Treffer und
// Eliminierungen (die Figur zerfällt in Voxel). Alles läuft über wenige InstancedMeshes mit festen
// Pools – keine Objekte pro Schuss, keine Speicher-Spitzen.
import * as THREE from 'three'

const UP = new THREE.Vector3(0, 1, 0)
const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpV = new THREE.Vector3()
const tmpS = new THREE.Vector3()
const tmpC = new THREE.Color()
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const tmpE = new THREE.Euler()
const tmpB = new THREE.Vector3()
const tmpD = new THREE.Vector3()
const FORWARD = new THREE.Vector3(0, 0, -1)

function particlePool(scene, count, material, geometry) {
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
  mesh.frustumCulled = false
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, ZERO)
  scene.add(mesh)
  const p = Array.from({ length: count }, () => ({
    life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.05, rx: 0, ry: 0, spin: 0, color: new THREE.Color(), gravity: 1, floor: -99,
  }))
  let next = 0
  function spawn(o) {
    const q = p[next]
    next = (next + 1) % count
    const { color, ...rest } = o
    Object.assign(q, rest)
    q.color.set(color ?? 0xffffff)
    q.max = q.life
    return q
  }
  function update(dt, cam) {
    let dirty = false
    for (let i = 0; i < count; i++) {
      const q = p[i]
      if (q.life <= 0) continue
      dirty = true
      q.life -= dt
      if (q.life <= 0) {
        mesh.setMatrixAt(i, ZERO)
        continue
      }
      q.vy -= 18 * q.gravity * dt
      q.x += q.vx * dt
      q.y += q.vy * dt
      q.z += q.vz * dt
      if (q.y < q.floor) {
        q.y = q.floor
        q.vy *= -0.35
        q.vx *= 0.6
        q.vz *= 0.6
      }
      q.rx += q.spin * dt
      q.ry += q.spin * 0.7 * dt
      const t = q.life / q.max
      let s = q.size * Math.min(1, t * 3)
      // Partikel direkt vor der Kamera ausblenden – sie würden sonst große Teile des Bildes verdecken
      if (cam && (q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 + (q.z - cam.z) ** 2 < 0.36) s = 0
      tmpQ.setFromEuler(tmpE.set(q.rx, q.ry, 0))
      tmpM.compose(tmpV.set(q.x, q.y, q.z), tmpQ, tmpS.set(s, s, s))
      mesh.setMatrixAt(i, tmpM)
      tmpC.copy(q.color)
      if (material.blending === THREE.AdditiveBlending) tmpC.multiplyScalar(t)
      mesh.setColorAt(i, tmpC)
    }
    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
  }
  return { mesh, spawn, update }
}

function flashTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,240,1)')
  g.addColorStop(0.25, 'rgba(255,210,120,0.9)')
  g.addColorStop(1, 'rgba(255,120,20,0)')
  ctx.fillStyle = g
  ctx.translate(64, 64)
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3)
    ctx.beginPath()
    ctx.moveTo(-10, 0)
    ctx.lineTo(0, -62)
    ctx.lineTo(10, 0)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(0, 0, 30, 0, Math.PI * 2)
  ctx.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function createEffects(scene, { lights = 4 } = {}) {
  const disposables = []
  const keep = (x) => (disposables.push(x), x)
  const cube = keep(new THREE.BoxGeometry(1, 1, 1))

  // Trümmer (beleuchtet) und Funken (leuchtend, additiv)
  const debris = particlePool(scene, 700, keep(new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.1 })), cube)
  const sparks = particlePool(
    scene,
    500,
    keep(new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })),
    cube,
  )

  // Leuchtspuren
  const TRACERS = 64
  const tracerMat = keep(new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }))
  const tracerGeo = keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5))
  const tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, TRACERS)
  tracerMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(TRACERS * 3), 3)
  tracerMesh.frustumCulled = false
  for (let i = 0; i < TRACERS; i++) tracerMesh.setMatrixAt(i, ZERO)
  scene.add(tracerMesh)
  const tracers = Array.from({ length: TRACERS }, () => ({ life: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), color: new THREE.Color(), speed: 0 }))
  let tracerNext = 0

  // Einschusslöcher
  const DECALS = 160
  const decalGeo = keep(new THREE.PlaneGeometry(1, 1))
  const decalMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x111111, roughness: 0.9, transparent: true, opacity: 0.85, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, map: keep(decalTexture()),
    }),
  )
  const decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, DECALS)
  decalMesh.frustumCulled = false
  for (let i = 0; i < DECALS; i++) decalMesh.setMatrixAt(i, ZERO)
  scene.add(decalMesh)
  let decalNext = 0

  // Mündungsfeuer (3rd Person) + Lichtpool mit fester Anzahl (keine Shader-Neukompilierung)
  const flashTex = keep(flashTexture())
  const FLASHES = 12
  const flashes = Array.from({ length: FLASHES }, () => {
    const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: 0xffe2a8 })))
    s.visible = false
    scene.add(s)
    return { s, life: 0 }
  })
  let flashNext = 0
  const lightPool = Array.from({ length: lights }, () => {
    const l = new THREE.PointLight(0xffb85a, 0, 8, 1.8)
    scene.add(l)
    return { l, life: 0 }
  })
  let lightNext = 0

  function decalTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.35, 'rgba(20,20,20,0.9)')
    g.addColorStop(1, 'rgba(40,40,40,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }

  // ---------- Öffentliche Effekte ----------
  function tracer(from, to, color = 0xffe08a) {
    const t = tracers[tracerNext]
    tracerNext = (tracerNext + 1) % TRACERS
    t.from.copy(from)
    t.to.copy(to)
    t.life = 1
    t.color.set(color)
    t.speed = 9 // Lebensdauer ~0,11 s
  }

  function muzzleFlash(pos, size = 0.5, withLight = true) {
    const f = flashes[flashNext]
    flashNext = (flashNext + 1) % FLASHES
    f.s.position.copy(pos)
    f.s.scale.setScalar(size * (0.8 + Math.random() * 0.4))
    f.s.material.rotation = Math.random() * Math.PI
    f.s.visible = true
    f.life = 0.05
    if (withLight) light(pos, 0xffb85a, 5, 0.06)
  }

  function light(pos, color, intensity, life) {
    const L = lightPool[lightNext]
    lightNext = (lightNext + 1) % lightPool.length
    L.l.position.copy(pos)
    L.l.color.set(color)
    L.l.intensity = intensity
    L.life = life
    L.max = life
    L.peak = intensity
  }

  function impact(point, normal, color, heavy = false) {
    const n = heavy ? 10 : 6
    for (let i = 0; i < n; i++) {
      debris.spawn({
        x: point.x + normal.x * 0.03, y: point.y + normal.y * 0.03, z: point.z + normal.z * 0.03,
        vx: normal.x * (1 + Math.random() * 3) + (Math.random() - 0.5) * 2.5,
        vy: normal.y * (1 + Math.random() * 3) + Math.random() * 2.5,
        vz: normal.z * (1 + Math.random() * 3) + (Math.random() - 0.5) * 2.5,
        life: 0.5 + Math.random() * 0.6,
        size: 0.03 + Math.random() * 0.05,
        spin: 10,
        color,
        gravity: 1,
        floor: point.y - (normal.y > 0.5 ? 0 : 3),
      })
    }
    for (let i = 0; i < 4; i++) {
      sparks.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: normal.x * 4 + (Math.random() - 0.5) * 5, vy: normal.y * 4 + Math.random() * 4, vz: normal.z * 4 + (Math.random() - 0.5) * 5,
        life: 0.15 + Math.random() * 0.15, size: 0.025, spin: 0, color: 0xffd38a, gravity: 0.5,
      })
    }
    // Einschussloch, ausgerichtet an der Oberfläche
    const i = decalNext
    decalNext = (decalNext + 1) % DECALS
    tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tmpV.set(normal.x, normal.y, normal.z))
    const s = 0.09 + Math.random() * 0.05
    tmpM.compose(new THREE.Vector3(point.x + normal.x * 0.005, point.y + normal.y * 0.005, point.z + normal.z * 0.005), tmpQ, tmpS.set(s, s, s))
    decalMesh.setMatrixAt(i, tmpM)
    decalMesh.instanceMatrix.needsUpdate = true
  }

  function hit(point, color, head) {
    const n = head ? 14 : 8
    for (let i = 0; i < n; i++) {
      sparks.spawn({
        x: point.x, y: point.y, z: point.z,
        vx: (Math.random() - 0.5) * 6, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 6,
        life: 0.25 + Math.random() * 0.2, size: head ? 0.06 : 0.045, spin: 6,
        color: head ? 0xffe066 : color, gravity: 0.6,
      })
    }
  }

  /** Eliminierung: Figur zerfällt in Würfel in Spielerfarbe. */
  function death(pos, color) {
    tmpC.set(color)
    for (let i = 0; i < 46; i++) {
      const y = pos.y + 0.2 + Math.random() * 1.6
      debris.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.5, y, z: pos.z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 6, vy: 1 + Math.random() * 5, vz: (Math.random() - 0.5) * 6,
        life: 1.2 + Math.random() * 1.2, size: 0.1 + Math.random() * 0.1, spin: 8,
        color: i % 3 ? color : 0x23262e, gravity: 1, floor: pos.y,
      })
    }
    for (let i = 0; i < 20; i++) {
      sparks.spawn({
        x: pos.x, y: pos.y + 1, z: pos.z,
        vx: (Math.random() - 0.5) * 9, vy: Math.random() * 6, vz: (Math.random() - 0.5) * 9,
        life: 0.4 + Math.random() * 0.3, size: 0.06, spin: 4, color, gravity: 0.3,
      })
    }
    light(tmpV.set(pos.x, pos.y + 1, pos.z), color, 8, 0.3)
  }

  /** Staubwolke bei harter Landung oder beim Sliden. */
  function dust(pos, amount = 6) {
    for (let i = 0; i < amount; i++) {
      debris.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.5, y: pos.y + 0.05, z: pos.z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.2, vz: (Math.random() - 0.5) * 2,
        life: 0.4 + Math.random() * 0.3, size: 0.05 + Math.random() * 0.05, spin: 2, color: 0x8a857c, gravity: 0.4, floor: pos.y,
      })
    }
  }

  function update(dt, cam) {
    debris.update(dt, cam)
    sparks.update(dt, cam)
    let dirty = false
    for (let i = 0; i < TRACERS; i++) {
      const t = tracers[i]
      if (t.life <= 0) continue
      dirty = true
      t.life -= dt * t.speed
      if (t.life <= 0) {
        tracerMesh.setMatrixAt(i, ZERO)
        continue
      }
      // Kurzer Lichtstreifen, der vom Lauf zum Ziel wandert
      const len = t.from.distanceTo(t.to)
      const head = 1 - t.life
      const a = tmpV.copy(t.from).lerp(t.to, Math.max(0, head - 0.35))
      const b = tmpB.copy(t.from).lerp(t.to, Math.min(1, head + 0.05))
      const segLen = a.distanceTo(b)
      tmpQ.setFromUnitVectors(FORWARD, tmpD.copy(b).sub(a).normalize())
      tmpM.compose(a, tmpQ, tmpS.set(0.018, 0.018, Math.max(0.01, segLen)))
      tracerMesh.setMatrixAt(i, tmpM)
      tmpC.copy(t.color).multiplyScalar(2.5 * t.life)
      tracerMesh.setColorAt(i, tmpC)
      if (len < 0.01) tracerMesh.setMatrixAt(i, ZERO)
    }
    if (dirty) {
      tracerMesh.instanceMatrix.needsUpdate = true
      tracerMesh.instanceColor.needsUpdate = true
    }
    for (const f of flashes) {
      if (f.life > 0) {
        f.life -= dt
        if (f.life <= 0) f.s.visible = false
      }
    }
    for (const L of lightPool) {
      if (L.life > 0) {
        L.life -= dt
        L.l.intensity = Math.max(0, (L.life / L.max) * L.peak)
      } else L.l.intensity = 0
    }
  }

  return {
    tracer, muzzleFlash, impact, hit, death, dust, light, update,
    dispose() {
      for (const o of [debris.mesh, sparks.mesh, tracerMesh, decalMesh, ...flashes.map((f) => f.s), ...lightPool.map((l) => l.l)]) {
        o.removeFromParent()
        o.dispose?.()
      }
      for (const d of disposables) d.dispose()
    },
  }
}

export { UP }
