// OMGO CRAWLER: Atmosphäre und Kleingetier.
//   Flammen   Fackeln/Kerzen aus aufsteigenden, schrumpfenden Glut-Voxeln (weiß → gelb → orange → rot)
//   Funken    Glutfunken steigen aus Fackeln, verwirbeln, verglühen
//   Staub     schwebende Staubkörner, die im Fackellicht aufleuchten (weiche Punkte, additiv)
//   Tropfen   Wasser sammelt sich an der Decke, fällt, zerspritzt mit Wellenring
//   Fliegen   Schwärme über Leichen und Blutlachen
//   Ratten    huschen an den Wänden entlang, fliehen vor dem Spieler, lassen sich zerschießen
//   Fledermäuse kreisen unter der Decke großer Räume (Flügelschlag), Spinnen krabbeln an Wänden
import * as THREE from 'three'
import { TILE, WALL_H } from './config.js'
import { createRng, isWall } from './dungeon.js'
import { meshVoxels } from './voxels.js'
import { rat, batBody, batWing, spider } from './models/world.js'

const CRITTER_VOXEL = 1 / 80
const MAX_FLAME_CUBES = 900
const MAX_SPARKS = 300
const DUST = 1400

let critterGeos = null
function critterAssets() {
  critterGeos ??= {
    rat: meshVoxels(rat(), CRITTER_VOXEL),
    batBody: meshVoxels(batBody(), CRITTER_VOXEL),
    batWing: meshVoxels(batWing(), CRITTER_VOXEL),
    spider: meshVoxels(spider(), CRITTER_VOXEL),
  }
  return critterGeos
}

export function disposeCritterAssets() {
  if (!critterGeos) return
  for (const set of Object.values(critterGeos)) for (const g of Object.values(set)) g?.dispose()
  critterGeos = null
}

export function createLife(scene, mats, { getDungeon, onCritterDeath }) {
  const group = new THREE.Group()
  scene.add(group)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const v = new THREE.Vector3()
  const s = new THREE.Vector3()
  const col = new THREE.Color()

  // ---------- Flammen + Funken (leuchtende Würfel) ----------
  const cubeGeo = new THREE.BoxGeometry(1, 1, 1)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true })
  const flameMesh = new THREE.InstancedMesh(cubeGeo, glowMat, MAX_FLAME_CUBES)
  flameMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAME_CUBES * 3), 3)
  flameMesh.frustumCulled = false
  flameMesh.count = 0
  group.add(flameMesh)
  const sparkMesh = new THREE.InstancedMesh(cubeGeo, glowMat, MAX_SPARKS)
  sparkMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPARKS * 3), 3)
  sparkMesh.frustumCulled = false
  sparkMesh.count = 0
  group.add(sparkMesh)
  let flames = []
  const sparks = []
  // Farbverlauf über die Lebenszeit einer Flammenzunge (HDR für Bloom)
  const FLAME_RAMP = [
    [6, 5.2, 3.6],
    [5.5, 3.4, 0.9],
    [4.2, 1.5, 0.25],
    [2.2, 0.45, 0.08],
    [0.6, 0.08, 0.02],
  ]
  const ramp = (t) => {
    const f = Math.min(0.999, t) * (FLAME_RAMP.length - 1)
    const i = Math.floor(f)
    const k = f - i
    const a = FLAME_RAMP[i]
    const b = FLAME_RAMP[i + 1]
    return col.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)
  }

  function setFlames(list) {
    flames = list.map((f) => ({ ...f, tongues: Array.from({ length: f.kind === 'torch' ? 14 : 4 }, (_, i) => ({ t: i / 14, ox: 0, oz: 0, speed: 0 })) }))
  }

  // ---------- Staub ----------
  const dustGeo = new THREE.BufferGeometry()
  const dustPos = new Float32Array(DUST * 3)
  const dustSeed = new Float32Array(DUST)
  const rng = createRng(77)
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (rng() - 0.5) * 16
    dustPos[i * 3 + 1] = rng() * WALL_H
    dustPos[i * 3 + 2] = (rng() - 0.5) * 16
    dustSeed[i] = rng() * 100
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1))
  const dustLights = Array.from({ length: 8 }, () => new THREE.Vector4())
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uLights: { value: dustLights }, uScale: { value: 300 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime; uniform vec3 uCenter; uniform vec4 uLights[8]; uniform float uScale;
      varying float vBright;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.13 + aSeed) * 0.6 + uTime * 0.03;
        p.y += sin(uTime * 0.21 + aSeed * 1.7) * 0.25;
        p.z += cos(uTime * 0.11 + aSeed * 0.7) * 0.6;
        // um die Kamera herum wiederholen
        p.xz = uCenter.xz + mod(p.xz - uCenter.xz + 8.0, 16.0) - 8.0;
        p.y = mod(p.y, ${WALL_H.toFixed(2)});
        float b = 0.0;
        for (int i = 0; i < 8; i++) {
          vec3 d = uLights[i].xyz - p;
          b += uLights[i].w / (1.0 + dot(d, d) * 2.5);
        }
        vBright = b * (0.6 + 0.4 * sin(uTime * 2.0 + aSeed * 3.0));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 0.012 / -mv.z, 1.0, 6.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vBright;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, r);
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.45) * vBright * a * 0.5, 1.0);
      }`,
  })
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  group.add(dust)

  // ---------- Tropfen ----------
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0x8fa6c0, roughness: 0.02, transmission: 0, metalness: 0, clearcoat: 1 })
  const dropMesh = new THREE.InstancedMesh(cubeGeo, dropMat, 64)
  dropMesh.frustumCulled = false
  dropMesh.count = 0
  group.add(dropMesh)
  const ringTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    g.strokeStyle = 'rgba(200,220,255,0.9)'
    g.lineWidth = 3
    g.beginPath()
    g.arc(32, 32, 26, 0, Math.PI * 2)
    g.stroke()
    return new THREE.CanvasTexture(c)
  })()
  const rings = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, opacity: 0 }))
    m.rotation.x = -Math.PI / 2
    m.visible = false
    group.add(m)
    return { m, t: 1 }
  })
  let drips = []

  // ---------- Fliegen ----------
  const flyMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.4 })
  const flyMesh = new THREE.InstancedMesh(cubeGeo, flyMat, 200)
  flyMesh.frustumCulled = false
  flyMesh.count = 0
  group.add(flyMesh)
  const swarms = []
  function addSwarm(x, z) {
    if (swarms.some((sw) => Math.hypot(sw.x - x, sw.z - z) < 1.5)) return
    swarms.push({ x, z, seed: Math.random() * 100, n: 6 + Math.floor(Math.random() * 6), born: performance.now() })
    if (swarms.length > 16) swarms.shift()
  }

  // ---------- Tiere ----------
  let critters = []
  const hittables = []
  function critterMesh(geos) {
    const g = new THREE.Group()
    for (const [kind, geo] of Object.entries(geos)) {
      if (!geo) continue
      const m = new THREE.Mesh(geo, kind === 'solid' ? mats.organic : mats[kind])
      m.castShadow = kind === 'solid'
      g.add(m)
    }
    return g
  }

  function spawnCritters(spots, seed) {
    for (const c of critters) c.root.removeFromParent()
    critters = []
    hittables.length = 0
    const r = createRng(seed)
    const A = critterAssets()
    const pick = (list) => list[Math.floor(r() * list.length)]
    for (let i = 0; i < 8 && spots.floor.length; i++) {
      const sp = pick(spots.floor)
      const root = critterMesh(A.rat)
      root.position.set(sp.x + (r() - 0.5), 0, sp.z + (r() - 0.5))
      group.add(root)
      critters.push({ kind: 'rat', root, target: null, wait: r() * 3, speed: 0, alive: true, phase: r() * 10 })
    }
    for (let i = 0; i < 6 && spots.ceiling.length; i++) {
      const sp = pick(spots.ceiling)
      const root = new THREE.Group()
      const body = critterMesh(A.batBody)
      const wl = critterMesh(A.batWing)
      const wr = critterMesh(A.batWing)
      wr.scale.x = -1
      root.add(body, wl, wr)
      group.add(root)
      critters.push({ kind: 'bat', root, wl, wr, cx: sp.x, cz: sp.z, radius: 1.2 + r() * 1.8, phase: r() * 10, alive: true, vy: 0 })
    }
    for (let i = 0; i < 8 && spots.wall.length; i++) {
      const sp = pick(spots.wall)
      const root = critterMesh(A.spider)
      // Bauch zur Wand: Modell-Oben = Wandnormale
      root.position.set(sp.x, 0.4 + r() * 2.4, sp.z)
      root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(sp.nx, 0, sp.nz))
      group.add(root)
      critters.push({ kind: 'spider', root, base: root.position.clone(), phase: r() * 10, alive: true, dir: r() < 0.5 ? 1 : -1, nx: sp.nx, nz: sp.nz })
    }
    for (const c of critters) {
      c.root.traverse((o) => {
        if (o.isMesh) {
          o.userData.critter = c
          hittables.push(o)
        }
      })
    }
    drips = Array.from({ length: 10 }, () => {
      const sp = pick(spots.ceiling.length ? spots.ceiling : spots.floor)
      return { x: sp.x + (r() - 0.5) * 2, z: sp.z + (r() - 0.5) * 2, t: r() * 4, y: WALL_H, falling: false, vy: 0 }
    })
  }

  /** Treffer auf ein Tier: liefert Weltposition für das Blut */
  function killCritter(c, dir) {
    if (!c.alive) return
    c.alive = false
    c.root.getWorldPosition(v)
    onCritterDeath?.(c, v.clone(), dir)
    c.root.removeFromParent()
    c.root.traverse((o) => {
      const i = hittables.indexOf(o)
      if (i >= 0) hittables.splice(i, 1)
    })
  }

  // ---------- Update ----------
  function update(dt, time, player, lights) {
    const d = getDungeon()
    // Flammen
    let n = 0
    for (const f of flames) {
      const near = Math.hypot(f.x - player.x, f.z - player.z) < 22
      for (const tg of f.tongues) {
        tg.t += dt * (f.kind === 'torch' ? 1.6 : 2.4) * (0.7 + ((tg.speed * 7.3) % 0.6))
        if (tg.t >= 1) {
          tg.t -= 1
          tg.ox = (Math.random() - 0.5) * (f.kind === 'torch' ? 0.07 : 0.012)
          tg.oz = (Math.random() - 0.5) * (f.kind === 'torch' ? 0.07 : 0.012)
          tg.speed = Math.random()
        }
        if (!near || n >= MAX_FLAME_CUBES) continue
        const t = tg.t
        const size = (f.kind === 'torch' ? 0.07 : 0.018) * (1 - t * 0.85)
        const wob = Math.sin(time * 9 + f.phase + tg.speed * 6) * 0.015 * t
        v.set(f.x + tg.ox * (1 - t * 0.5) + wob, f.y + t * (f.kind === 'torch' ? 0.28 : 0.05), f.z + tg.oz * (1 - t * 0.5))
        q.setFromEuler(new THREE.Euler(t * 2 + tg.speed * 5, t * 3, 0))
        s.setScalar(size)
        m4.compose(v, q, s)
        flameMesh.setMatrixAt(n, m4)
        flameMesh.setColorAt(n, ramp(t))
        n++
      }
      // Funken
      if (near && f.kind === 'torch' && Math.random() < dt * 3 && sparks.length < MAX_SPARKS) {
        sparks.push({ x: f.x, y: f.y + 0.15, z: f.z, vx: (Math.random() - 0.5) * 0.4, vy: 0.6 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.4, life: 1.4 + Math.random() * 1.4 })
      }
    }
    flameMesh.count = n
    flameMesh.instanceMatrix.needsUpdate = true
    if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true
    let k = 0
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i]
      sp.life -= dt
      if (sp.life <= 0 || sp.y > WALL_H) {
        sparks.splice(i, 1)
        continue
      }
      sp.vx += Math.sin(time * 3 + sp.y * 5) * dt * 0.8
      sp.vz += Math.cos(time * 2.6 + sp.x * 5) * dt * 0.8
      sp.x += sp.vx * dt
      sp.y += sp.vy * dt
      sp.z += sp.vz * dt
      v.set(sp.x, sp.y, sp.z)
      s.setScalar(0.012)
      m4.compose(v, q.identity(), s)
      sparkMesh.setMatrixAt(k, m4)
      const b = Math.min(1, sp.life) * 4
      sparkMesh.setColorAt(k, col.setRGB(b * 1.6, b * 0.5, b * 0.1))
      k++
    }
    sparkMesh.count = k
    sparkMesh.instanceMatrix.needsUpdate = true
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true

    // Staub
    dustMat.uniforms.uTime.value = time
    dustMat.uniforms.uCenter.value.set(player.x, 0, player.z)
    for (let i = 0; i < 8; i++) {
      const l = lights[i]
      if (l) dustLights[i].set(l.position.x, l.position.y, l.position.z, l.intensity * 0.6)
      else dustLights[i].set(0, -100, 0, 0)
    }

    // Tropfen
    let dn = 0
    for (const dr of drips) {
      if (!dr.falling) {
        dr.t -= dt
        const grow = Math.max(0, 1 - dr.t / 3)
        if (dr.t <= 0) (dr.falling = true), (dr.vy = 0)
        v.set(dr.x, WALL_H - 0.01 - grow * 0.012, dr.z)
        s.set(0.012 * grow + 0.002, 0.016 * grow + 0.002, 0.012 * grow + 0.002)
      } else {
        dr.vy -= 9.81 * dt
        dr.y += dr.vy * dt
        if (dr.y <= 0) {
          const ring = rings.find((rg) => rg.t >= 1)
          if (ring && Math.hypot(dr.x - player.x, dr.z - player.z) < 18) {
            ring.t = 0
            ring.m.position.set(dr.x, 0.012, dr.z)
            ring.m.visible = true
          }
          dr.falling = false
          dr.y = WALL_H
          dr.t = 2 + Math.random() * 5
          continue
        }
        v.set(dr.x, dr.y, dr.z)
        s.set(0.01, 0.022, 0.01)
      }
      m4.compose(v, q.identity(), s)
      dropMesh.setMatrixAt(dn++, m4)
    }
    dropMesh.count = dn
    dropMesh.instanceMatrix.needsUpdate = true
    for (const rg of rings) {
      if (rg.t >= 1) continue
      rg.t += dt * 1.2
      rg.m.scale.setScalar(0.04 + rg.t * 0.35)
      rg.m.material.opacity = (1 - rg.t) * 0.5
      if (rg.t >= 1) rg.m.visible = false
    }

    // Fliegen
    let fn = 0
    for (const sw of swarms) {
      if (Math.hypot(sw.x - player.x, sw.z - player.z) > 20) continue
      for (let i = 0; i < sw.n && fn < 200; i++) {
        const a = time * (3 + (i % 3)) + sw.seed + i * 2.1
        v.set(sw.x + Math.sin(a) * 0.4 * Math.sin(a * 0.37 + i), 0.25 + Math.abs(Math.sin(a * 0.71 + i)) * 0.6, sw.z + Math.cos(a * 1.13) * 0.4 * Math.cos(a * 0.29 + i))
        s.setScalar(0.008)
        m4.compose(v, q.identity(), s)
        flyMesh.setMatrixAt(fn++, m4)
      }
    }
    flyMesh.count = fn
    flyMesh.instanceMatrix.needsUpdate = true

    // Tiere
    for (const c of critters) {
      if (!c.alive) continue
      if (c.kind === 'rat') updateRat(c, dt, time, player, d)
      else if (c.kind === 'bat') updateBat(c, dt, time, player)
      else updateSpider(c, dt, time)
    }
  }

  function updateRat(c, dt, time, player, d) {
    const p = c.root.position
    const dist = Math.hypot(p.x - player.x, p.z - player.z)
    const flee = dist < 3.2
    if (flee) {
      // weg vom Spieler, Richtung mit etwas Zappeln
      const a = Math.atan2(p.x - player.x, p.z - player.z) + Math.sin(time * 7 + c.phase) * 0.6
      c.target = { x: p.x + Math.sin(a) * 2, z: p.z + Math.cos(a) * 2 }
      c.wait = 0
    }
    if (c.wait > 0) {
      c.wait -= dt
      c.speed = 0
      // schnuppern
      c.root.rotation.x = Math.sin(time * 20 + c.phase) * 0.05
      return
    }
    if (!c.target) {
      const a = Math.random() * Math.PI * 2
      c.target = { x: p.x + Math.sin(a) * (1 + Math.random() * 3), z: p.z + Math.cos(a) * (1 + Math.random() * 3) }
    }
    const dx = c.target.x - p.x
    const dz = c.target.z - p.z
    const len = Math.hypot(dx, dz)
    if (len < 0.1) {
      c.target = null
      c.wait = 0.5 + Math.random() * 3
      return
    }
    const sp = flee ? 4.2 : 1.8
    const nx = p.x + (dx / len) * sp * dt
    const nz = p.z + (dz / len) * sp * dt
    const blocked = (x, z) => isWall(d, Math.floor(x / TILE), Math.floor(z / TILE))
    if (blocked(nx, nz)) {
      c.target = null
      return
    }
    p.x = nx
    p.z = nz
    const yaw = Math.atan2(dx, dz)
    let diff = yaw - c.root.rotation.y
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    c.root.rotation.y += diff * Math.min(1, dt * 14)
    p.y = Math.abs(Math.sin(time * 26 + c.phase)) * 0.012
    c.root.rotation.x = 0
  }

  function updateBat(c, dt, time, player) {
    const p = c.root.position
    if (c.falling) {
      c.vy -= 9.81 * dt
      p.y = Math.max(0.03, p.y + c.vy * dt)
      return
    }
    c.phase += dt
    const scared = Math.hypot(p.x - player.x, p.z - player.z) < 2.5 ? 1.8 : 1
    const a = c.phase * 1.1 * scared
    const x = c.cx + Math.cos(a) * c.radius + Math.sin(a * 2.3) * 0.3
    const z = c.cz + Math.sin(a) * c.radius + Math.cos(a * 1.7) * 0.3
    const y = WALL_H - 0.45 + Math.sin(a * 3.1) * 0.2
    const yaw = Math.atan2(x - p.x, z - p.z)
    p.set(x, y, z)
    c.root.rotation.y = yaw
    const flap = Math.sin(time * 26 + c.phase * 3) * 1.1
    c.wl.rotation.z = flap
    c.wr.rotation.z = -flap
  }

  function updateSpider(c, dt, time) {
    c.phase += dt
    // ruckartiges Krabbeln: kurze Schritte, Pausen
    const step = Math.max(0, Math.sin(c.phase * 1.3)) ** 6
    c.root.position.y = Math.max(0.3, Math.min(WALL_H - 0.3, c.root.position.y + c.dir * step * dt * 0.5))
    if (c.root.position.y <= 0.31 || c.root.position.y >= WALL_H - 0.31) c.dir *= -1
    c.root.rotateY(Math.sin(c.phase * 0.7) * dt * 0.3)
  }

  function clear() {
    swarms.length = 0
    sparks.length = 0
    flames = []
    for (const c of critters) c.root.removeFromParent()
    critters = []
    hittables.length = 0
  }

  function dispose() {
    clear()
    group.removeFromParent()
    cubeGeo.dispose()
    glowMat.dispose()
    dustGeo.dispose()
    dustMat.dispose()
    dropMat.dispose()
    flyMat.dispose()
    ringTex.dispose()
    for (const rg of rings) (rg.m.geometry.dispose(), rg.m.material.dispose())
  }

  return { setFlames, spawnCritters, addSwarm, killCritter, update, clear, dispose, hittables }
}
