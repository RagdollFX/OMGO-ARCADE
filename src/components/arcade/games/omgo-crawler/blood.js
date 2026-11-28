// OMGO CRAWLER: Blut – Flüssigkeit (PBF im Worker), nasse Flecken, Lachen und Sprühnebel.
//
//   Tropfen   Partikel der Flüssigkeit als kleine, glänzende Voxelwürfel (MeshPhysical mit Klarlack)
//   Flecken   Treffen Tropfen Boden/Wand/Decke, entsteht ein Fleck (Albedo + Alpha + Normal, PBR). Flecken
//             werden auf einem 12-cm-Raster gesammelt: trifft mehr Blut dieselbe Stelle, wächst der Fleck zur Lache.
//             Frisches Blut ist nass und spiegelt (Rauheit ~0.06), trocknet über ~40 s matt und dunkel.
//   Nebel     feiner Sprühnebel bei harten Treffern (weiche Sprites, kurz)
import * as THREE from 'three'
import { createFluid } from '../omgo-slice/fluid.js'
import { bloodStainTextures } from './pbr.js'

const VARIANTS = 4
const STAINS_PER_VARIANT = 700
const DROPS = 2600
const CELL = 0.12

export function createBlood(scene) {
  // ---------- Worker ----------
  let worker = null
  let local = null
  let busy = false
  let queue = []
  let level = null
  try {
    worker = new Worker(new URL('./blood.worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      busy = false
      apply(e.data.pos, e.data.hits)
    }
    worker.onerror = () => {
      worker = null
    }
  } catch {
    worker = null
  }

  // ---------- Tropfen ----------
  const dropGeo = new THREE.BoxGeometry(1, 1, 1)
  const dropMat = new THREE.MeshPhysicalMaterial({ color: 0x6a0510, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 0 })
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, DROPS)
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  drops.count = 0
  drops.frustumCulled = false
  drops.castShadow = false
  scene.add(drops)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const rot = Array.from({ length: 16 }, (_, i) => new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, i * 0.4)))

  let now = 0

  function apply(pos, hits) {
    const n = Math.min(DROPS, pos.length / 3)
    for (let i = 0; i < n; i++) {
      p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
      const k = 0.018 + ((i * 7919) % 13) * 0.0009
      s.setScalar(k)
      m4.compose(p, rot[i & 15], s)
      drops.setMatrixAt(i, m4)
    }
    drops.count = n
    drops.instanceMatrix.needsUpdate = true
    for (let i = 0; i < hits.length; i += 7) stainHit(hits[i], hits[i + 1], hits[i + 2], hits[i + 3], hits[i + 4], hits[i + 5], hits[i + 6])
  }

  // ---------- Flecken ----------
  const tex = bloodStainTextures(VARIANTS)
  const stainGeo = new THREE.PlaneGeometry(1, 1)
  const variants = tex.map(({ map, normalMap }) => {
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      alphaTest: 0.45,
      roughness: 0.5,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNow = uNow
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aBorn;\nuniform float uNow;\nvarying float vDry;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDry = clamp((uNow - aBorn) / 40.0, 0.0, 1.0);')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vDry;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(1.15, 0.5, vDry);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.05, 0.72, vDry);')
    }
    const mesh = new THREE.InstancedMesh(stainGeo, mat, STAINS_PER_VARIANT)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    const born = new THREE.InstancedBufferAttribute(new Float32Array(STAINS_PER_VARIANT), 1)
    born.setUsage(THREE.DynamicDrawUsage)
    mesh.geometry = stainGeo.clone()
    mesh.geometry.setAttribute('aBorn', born)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    scene.add(mesh)
    return { mesh, born, next: 0, mat }
  })
  const uNow = { value: 0 }
  const cells = new Map()
  const dummy = new THREE.Object3D()
  const target = new THREE.Vector3()

  function writeStain(st) {
    dummy.position.set(st.x + st.nx * st.lift, st.y + st.ny * st.lift, st.z + st.nz * st.lift)
    target.set(dummy.position.x + st.nx, dummy.position.y + st.ny, dummy.position.z + st.nz)
    dummy.lookAt(target)
    dummy.rotateZ(st.rot)
    dummy.scale.set(st.size, st.size * st.stretch, 1)
    dummy.updateMatrix()
    const v = variants[st.v]
    v.mesh.setMatrixAt(st.i, dummy.matrix)
    v.born.array[st.i] = st.born
    v.mesh.instanceMatrix.needsUpdate = true
    v.born.needsUpdate = true
  }

  let lift = 0
  function stainHit(x, y, z, nx, ny, nz, speed, size = 0.07) {
    const key = `${Math.round(x / CELL)},${Math.round(y / CELL)},${Math.round(z / CELL)},${nx},${ny},${nz}`
    let st = cells.get(key)
    if (st && st.owner.slot === st) {
      // dieselbe Stelle: Lache wächst, wird wieder nass
      st.size = Math.min(st.max, st.size + 0.018 * (1 + speed * 0.05))
      st.born = Math.max(st.born, now - 2)
      writeStain(st)
      return
    }
    const vIndex = Math.floor(Math.random() * VARIANTS)
    const v = variants[vIndex]
    const i = v.next
    v.next = (v.next + 1) % STAINS_PER_VARIANT
    v.mesh.count = Math.max(v.mesh.count, i + 1)
    lift = (lift + 1) % 30
    st = {
      x, y, z, nx, ny, nz,
      v: vIndex,
      i,
      size: size * (0.7 + Math.random() * 0.6),
      max: ny > 0.5 ? 0.9 + Math.random() * 0.5 : 0.35,
      // auf Wänden nach unten gezogen (Läufer), auf dem Boden in Flugrichtung leicht gestreckt
      stretch: ny > 0.5 ? 1 + Math.min(0.6, speed * 0.05) : 1.3,
      rot: ny > 0.5 ? Math.random() * Math.PI * 2 : 0,
      born: now,
      lift: 0.002 + lift * 0.00025,
      owner: null,
    }
    // Slot gehört diesem Fleck (überschreibt ggf. einen alten)
    const slotOwner = { slot: st }
    st.owner = slotOwner
    v.owners ??= []
    if (v.owners[i]) v.owners[i].slot = null
    v.owners[i] = slotOwner
    cells.set(key, st)
    writeStain(st)
  }

  /** Lache direkt setzen/wachsen lassen (unter Leichen, an Stümpfen) */
  function pool(x, z, grow) {
    stainHit(x, 0, z, 0, 1, 0, 0, 0.25)
    const key = `${Math.round(x / CELL)},0,${Math.round(z / CELL)},0,1,0`
    const st = cells.get(key)
    if (st) {
      st.max = Math.max(st.max, 1.3)
      st.size = Math.min(st.max, st.size + grow)
      st.born = now
      writeStain(st)
    }
  }

  // ---------- Sprühnebel ----------
  const mistTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(120,8,14,0.9)')
    grad.addColorStop(0.5, 'rgba(90,4,10,0.35)')
    grad.addColorStop(1, 'rgba(60,0,4,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })()
  const mists = []
  for (let i = 0; i < 40; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0 }))
    sp.visible = false
    scene.add(sp)
    mists.push({ sp, life: 0, vel: new THREE.Vector3() })
  }
  let mistNext = 0
  function mist(pos, dir, amount = 1) {
    for (let k = 0; k < Math.ceil(amount * 3); k++) {
      const m = mists[mistNext]
      mistNext = (mistNext + 1) % mists.length
      m.sp.visible = true
      m.sp.position.copy(pos)
      m.vel.set(dir.x + (Math.random() - 0.5), dir.y + Math.random() * 0.5, dir.z + (Math.random() - 0.5)).multiplyScalar(0.8 + Math.random())
      m.life = 1
      m.size = 0.15 + Math.random() * 0.2 * amount
    }
  }

  // ---------- Ausstoß ----------
  const tmpDir = new THREE.Vector3()
  /** Blutstoß: count Tropfen bei pos in Richtung dir (normiert), Streuung spread (0..1) */
  function spray(pos, dir, count, speed = 3, spread = 0.35) {
    for (let i = 0; i < count; i++) {
      tmpDir.set(dir.x + (Math.random() - 0.5) * spread * 2, dir.y + (Math.random() - 0.4) * spread * 2, dir.z + (Math.random() - 0.5) * spread * 2)
      const v = speed * (0.4 + Math.random() * 0.8)
      queue.push(
        pos.x + (Math.random() - 0.5) * 0.03,
        pos.y + (Math.random() - 0.5) * 0.03,
        pos.z + (Math.random() - 0.5) * 0.03,
        tmpDir.x * v,
        tmpDir.y * v,
        tmpDir.z * v,
      )
    }
    if (queue.length > 6 * 900) queue = queue.slice(queue.length - 6 * 900)
  }

  function setLevel(d, tile, wallH) {
    level = { type: 'level', grid: d.grid, w: d.w, h: d.h, tile, wallH }
    if (worker) worker.postMessage(level)
    clearStains()
    if (local) local.clear()
  }

  // Rückfall ohne Worker: dieselbe Simulation im Haupt-Thread
  function localStep(dt) {
    local ??= createFluid({ max: 1400, h: 0.06, gravity: 9.81, substeps: 2, iterations: 2, viscosity: 0.18, cohesion: 0.35, maxNeighbors: 28, floorY: -1 })
    for (let i = 0; i < queue.length; i += 6) local.emit(queue[i], queue[i + 1], queue[i + 2], queue[i + 3], queue[i + 4], queue[i + 5], 0.4, 0.01, 0.02, 6)
    queue = []
    const hits = []
    local.step(Math.min(0.033, dt), (x, y, z, vx, vy, vz) => {
      if (y <= 0.004) return hits.push(x, 0, z, 0, 1, 0, Math.hypot(vx, vy, vz)), true
      if (level) {
        const tx = Math.floor(x / level.tile)
        const tz = Math.floor(z / level.tile)
        if (tx < 0 || tz < 0 || tx >= level.w || tz >= level.h || level.grid[tz * level.w + tx] === 0) return hits.push(x, y, z, -Math.sign(vx) || 1, 0, 0, 0), true
      }
      return false
    })
    apply(local.x.subarray(0, local.count * 3), hits)
  }

  function update(dt, time) {
    now = time
    uNow.value = time
    if (worker) {
      if (!busy) {
        if (queue.length) {
          const data = new Float32Array(queue)
          worker.postMessage({ type: 'emit', data }, [data.buffer])
          queue = []
        }
        busy = true
        worker.postMessage({ type: 'step', dt })
      }
    } else localStep(dt)
    for (const m of mists) {
      if (m.life <= 0) continue
      m.life -= dt * 1.6
      m.sp.position.addScaledVector(m.vel, dt)
      m.vel.multiplyScalar(1 - dt * 3)
      m.vel.y -= dt * 0.6
      const k = Math.max(0, m.life)
      m.sp.material.opacity = k * 0.55
      m.sp.scale.setScalar(m.size * (1.8 - k))
      if (m.life <= 0) m.sp.visible = false
    }
  }

  function clearStains() {
    for (const v of variants) {
      v.mesh.count = 0
      v.next = 0
      v.owners = []
    }
    cells.clear()
  }

  function clear() {
    queue = []
    if (worker) worker.postMessage({ type: 'clear' })
    local?.clear()
    drops.count = 0
    clearStains()
  }

  function dispose() {
    worker?.terminate()
    dropGeo.dispose()
    dropMat.dispose()
    stainGeo.dispose()
    for (const v of variants) {
      v.mesh.geometry.dispose()
      v.mat.dispose()
    }
    for (const t of tex) (t.map.dispose(), t.normalMap.dispose())
    mistTex.dispose()
    for (const m of mists) m.sp.material.dispose()
  }

  return { spray, mist, pool, stainHit, setLevel, update, clear, dispose }
}
