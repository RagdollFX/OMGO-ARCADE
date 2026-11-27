// Partikeleffekte im Voxel-Stil: kleine Würfel aus zwei festen Pools (InstancedMesh, kein Garbage).
//   lit   – beleuchtet (Rauch, Staub, Matsch, Trümmer, Konfetti)
//   glow  – additiv und unbeleuchtet, wird vom Bloom erfasst (Funken, Flammen, Boost, Explosionen)
// Dazu Ringe (EMP, Shockwave) und Speedlines. Anzahl je Qualitätsstufe begrenzt.
import * as THREE from 'three'

const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpE = new THREE.Euler()
const tmpP = new THREE.Vector3()
const tmpS = new THREE.Vector3()
const tmpC = new THREE.Color()
const zAxis = new THREE.Vector3(0, 0, 1)

function createPool(max, material, billboard = false) {
  const geo = billboard ? new THREE.PlaneGeometry(1, 1) : new THREE.BoxGeometry(1, 1, 1)
  const opacity = billboard ? new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage) : null
  if (opacity) geo.setAttribute('puffOpacity', opacity)
  const mesh = new THREE.InstancedMesh(geo, material, max)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, new THREE.Color())
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  const p = {
    n: 0,
    x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
    vx: new Float32Array(max), vy: new Float32Array(max), vz: new Float32Array(max),
    life: new Float32Array(max), age: new Float32Array(max), size: new Float32Array(max), grow: new Float32Array(max),
    grav: new Float32Array(max), drag: new Float32Array(max), rot: new Float32Array(max), spin: new Float32Array(max),
    r: new Float32Array(max), g: new Float32Array(max), b: new Float32Array(max), fade: new Uint8Array(max),
  }
  return {
    mesh,
    max,
    spawn(x, y, z, vx, vy, vz, color, { life = 0.8, size = 0.3, grow = 0, grav = 0, drag = 1, fade = 1 } = {}) {
      let i = p.n
      if (i >= max) {
        // ältesten überschreiben
        i = Math.floor(Math.random() * max)
      } else p.n++
      p.x[i] = x
      p.y[i] = y
      p.z[i] = z
      p.vx[i] = vx
      p.vy[i] = vy
      p.vz[i] = vz
      p.life[i] = life
      p.age[i] = 0
      p.size[i] = size
      p.grow[i] = grow
      p.grav[i] = grav
      p.drag[i] = drag
      p.rot[i] = Math.random() * 6
      p.spin[i] = (Math.random() - 0.5) * 8
      tmpC.set(color)
      p.r[i] = tmpC.r
      p.g[i] = tmpC.g
      p.b[i] = tmpC.b
      p.fade[i] = fade
    },
    update(dt, camera) {
      let i = 0
      while (i < p.n) {
        p.age[i] += dt
        if (p.age[i] >= p.life[i]) {
          // mit dem letzten tauschen
          const j = --p.n
          for (const k in p) if (k !== 'n') p[k][i] = p[k][j]
          continue
        }
        const d = Math.exp(-p.drag[i] * dt)
        p.vx[i] *= d
        p.vy[i] = p.vy[i] * d - p.grav[i] * dt
        p.vz[i] *= d
        p.x[i] += p.vx[i] * dt
        p.y[i] += p.vy[i] * dt
        p.z[i] += p.vz[i] * dt
        p.rot[i] += p.spin[i] * dt
        const t = p.age[i] / p.life[i]
        const shrink = billboard || p.fade[i] === 2 ? 1 : p.fade[i] === 1 ? 1 - t * t : 1 - t
        const s = Math.max(0.001, (p.size[i] + p.grow[i] * p.age[i]) * shrink)
        if (billboard) {
          tmpQ.setFromAxisAngle(zAxis, p.rot[i]).premultiply(camera.quaternion)
          opacity.setX(i, (1 - t) ** 1.4)
        } else {
          tmpE.set(p.rot[i], p.rot[i] * 0.7, 0)
          tmpQ.setFromEuler(tmpE)
        }
        tmpP.set(p.x[i], p.y[i], p.z[i])
        tmpS.set(s, s, s)
        mesh.setMatrixAt(i, tmpM.compose(tmpP, tmpQ, tmpS))
        const f = p.fade[i] === 2 ? 1 - t : 1 // additive: über Farbe ausblenden
        tmpC.setRGB(p.r[i] * f, p.g[i] * f, p.b[i] * f)
        mesh.setColorAt(i, tmpC)
        i++
      }
      mesh.count = p.n
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
      if (opacity) opacity.needsUpdate = true
    },
    clear() {
      p.n = 0
      mesh.count = 0
    },
    dispose() {
      geo.dispose()
      mesh.dispose()
    },
  }
}

export function createEffects(scene, { quality = 1 } = {}) {
  const litMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })
  const lit = createPool(Math.round(1400 * quality) + 100, litMat)
  const glow = createPool(Math.round(1800 * quality) + 100, glowMat)
  const puffMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.37, depthWrite: false })
  puffMat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float puffOpacity; varying float vPuff; varying vec2 puffUv;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPuff = puffOpacity; puffUv = uv * 2. - 1.;')
    shader.fragmentShader = 'varying float vPuff; varying vec2 puffUv;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
      vec2 p = puffUv;
      float body = 1. - smoothstep(.08, .84, length(p + .12 * sin(5.*p.yx)));
      float edge = 1. - smoothstep(.05, .43, length(p - vec2(.34,.10)));
      diffuseColor.a *= max(body, edge * .72) * vPuff;
    `)
  }
  const puffs = createPool(Math.round(760 * quality) + 64, puffMat, true)
  lit.mesh.castShadow = false
  scene.add(lit.mesh, glow.mesh, puffs.mesh)
  const rate = Math.max(0.3, quality)

  // Ringe (EMP, Shockwave, Item-Pickup)
  const ringGeo = new THREE.TorusGeometry(1, 0.08, 6, 32)
  const rings = []
  function ring(x, y, z, color, radius, dur = 0.5) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
    m.position.set(x, y, z)
    m.rotation.x = Math.PI / 2
    scene.add(m)
    rings.push({ m, t: 0, dur, radius })
  }

  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a
  const chance = (p) => Math.random() < p * rate

  const api = {
    lit,
    glow,
    ring,
    smoke(x, y, z, color = '#e9ecef', amount = 1, style = 'puff') {
      if (!chance(amount)) return
      let c = color
      if (style === 'rainbow') c = `hsl(${Math.floor(Math.random() * 360)},90%,65%)`
      puffs.spawn(x + rnd(0.2), y + 0.1, z + rnd(0.2), rnd(0.8), 0.6 + Math.random() * 0.8, rnd(0.8), c, { life: 0.7 + Math.random() * 0.5, size: 0.38, grow: 1.2, grav: -0.4, drag: 2.5 })
      if (style === 'hearts' && chance(0.2)) glow.spawn(x, y + 0.5, z, rnd(0.5), 1.5, rnd(0.5), color, { life: 0.8, size: 0.25, fade: 2 })
    },
    dust(x, y, z, color = '#b59a72', amount = 1) {
      if (!chance(amount)) return
      puffs.spawn(x + rnd(0.3), y + 0.1, z + rnd(0.3), rnd(1.5), 0.8 + Math.random() * 1.5, rnd(1.5), color, { life: 0.6 + Math.random() * 0.4, size: 0.38, grow: 1.5, grav: 1, drag: 2 })
    },
    splash(x, y, z, color = '#7fc8ff', amount = 1) {
      if (!chance(amount)) return
      lit.spawn(x + rnd(0.3), y + 0.1, z + rnd(0.3), rnd(2), 2 + Math.random() * 3, rnd(2), color, { life: 0.6, size: 0.16, grav: 14, drag: 0.5 })
    },
    spark(x, y, z, color, amount = 1, speed = 4) {
      if (!chance(amount)) return
      glow.spawn(x + rnd(0.1), y + 0.1, z + rnd(0.1), rnd(speed), Math.random() * speed, rnd(speed), color, { life: 0.25 + Math.random() * 0.25, size: 0.12, grav: 12, drag: 1, fade: 2 })
    },
    flame(x, y, z, vx, vz, colors, amount = 1, style = 'flame') {
      if (!chance(amount)) return
      let c = colors[Math.floor(Math.random() * colors.length)]
      if (style === 'rainbow') c = `hsl(${(performance.now() / 4 + Math.random() * 40) % 360},100%,60%)`
      const size = style === 'pixel' ? 0.22 : style === 'plasma' ? 0.32 : 0.26
      glow.spawn(x + rnd(0.08), y + rnd(0.08), z + rnd(0.08), vx + rnd(1), rnd(0.6), vz + rnd(1), c, { life: style === 'pixel' ? 0.45 : 0.28, size, grow: style === 'plasma' ? 0.6 : -0.3, drag: 3, fade: 2 })
    },
    explosion(x, y, z, color = '#ff9a1e', big = 1) {
      const n = Math.round(40 * big * rate)
      for (let i = 0; i < n; i++) glow.spawn(x, y + 0.6, z, rnd(9 * big), Math.random() * 9 * big, rnd(9 * big), i % 3 ? color : '#fff2b0', { life: 0.4 + Math.random() * 0.4, size: 0.3 + Math.random() * 0.3, grav: 9, drag: 2, fade: 2 })
      for (let i = 0; i < n * 0.6; i++) puffs.spawn(x + rnd(0.6), y + 0.4, z + rnd(0.6), rnd(4), 2 + Math.random() * 3, rnd(4), '#4a4a50', { life: 1 + Math.random() * 0.6, size: 0.64, grow: 1.8, grav: -0.5, drag: 1.8 })
      ring(x, y + 0.3, z, color, 5 * big, 0.4)
    },
    debris(x, y, z, color, n = 8) {
      for (let i = 0; i < n * rate; i++) lit.spawn(x, y + 0.5, z, rnd(5), 3 + Math.random() * 4, rnd(5), color, { life: 0.8, size: 0.18, grav: 18, drag: 0.6, fade: 0 })
    },
    confetti(x, y, z, colors, n = 80) {
      for (let i = 0; i < n * rate; i++) lit.spawn(x + rnd(3), y + 2, z + rnd(3), rnd(6), 6 + Math.random() * 8, rnd(6), colors[i % colors.length], { life: 2 + Math.random(), size: 0.18, grav: 7, drag: 1.4, fade: 0 })
    },
    burst(x, y, z, colors, n = 60, speed = 10) {
      for (let i = 0; i < n * rate; i++) {
        const a = Math.random() * Math.PI * 2
        const e = (Math.random() - 0.3) * Math.PI
        const v = speed * (0.6 + Math.random() * 0.4)
        glow.spawn(x, y, z, Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 2, Math.sin(a) * Math.cos(e) * v, colors[i % colors.length], { life: 0.8 + Math.random() * 0.6, size: 0.2, grav: 6, drag: 1.5, fade: 2 })
      }
    },
    /** Zieleffekt je Cosmetic. */
    finish(style, colors, x, y, z) {
      switch (style) {
        case 'stars':
          api.burst(x, y + 3, z, colors, 70, 9)
          break
        case 'pixels':
          api.confetti(x, y, z, colors, 120)
          api.burst(x, y + 2, z, colors, 40, 8)
          break
        case 'fireworks':
          for (let k = 0; k < 4; k++) setTimeout(() => api.burst(x + rnd(8), y + 10 + Math.random() * 6, z + rnd(8), [colors[k % colors.length], '#ffffff'], 70, 12), k * 280)
          break
        case 'lightning':
          for (let k = 0; k < 30; k++) glow.spawn(x + rnd(0.5), y + k * 0.8, z + rnd(0.5), rnd(0.3), 0, rnd(0.3), colors[k % 2], { life: 0.5, size: 0.5, fade: 2 })
          api.burst(x, y + 1, z, colors, 60, 12)
          ring(x, y + 0.3, z, colors[0], 8, 0.6)
          break
        case 'supernova':
          api.burst(x, y + 2, z, colors, 160, 16)
          ring(x, y + 0.5, z, colors[1], 14, 0.9)
          ring(x, y + 0.5, z, colors[2], 9, 0.6)
          break
        default:
          api.confetti(x, y, z, colors, 110)
      }
    },
    update(dt, camera) {
      lit.update(dt)
      glow.update(dt)
      puffs.update(dt, camera)
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]
        r.t += dt
        const k = r.t / r.dur
        if (k >= 1) {
          r.m.material.dispose()
          scene.remove(r.m)
          rings.splice(i, 1)
          continue
        }
        const s = 0.5 + k * r.radius
        r.m.scale.set(s, s, s * 3)
        r.m.material.opacity = 1 - k
      }
    },
    clear() {
      lit.clear()
      glow.clear()
      puffs.clear()
    },
    dispose() {
      lit.dispose()
      glow.dispose()
      puffs.dispose()
      puffMat.dispose()
      litMat.dispose()
      glowMat.dispose()
      for (const r of rings) {
        r.m.material.dispose()
        scene.remove(r.m)
      }
      ringGeo.dispose()
      scene.remove(lit.mesh, glow.mesh, puffs.mesh)
    },
  }
  return api
}
