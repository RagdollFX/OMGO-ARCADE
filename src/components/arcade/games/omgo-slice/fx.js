// OMGO SLICE: Effekte – Safttropfen, Saftflecken (Theke, Stoffbanner), Funken, Rauch und die Klinge.
//
// Tropfen sind ballistische Teilchen (InstancedMesh aus glänzenden Kugeln, entlang der Geschwindigkeit
// gestreckt). Treffen sie eine Fläche (Prüfung im Spiel, collide), malen sie einen nassen Fleck in eine
// Canvas-Textur; große Flecken laufen langsam nach unten ab.
import * as THREE from 'three'

const UP = new THREE.Vector3(0, 1, 0)
const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpS = new THREE.Vector3()
const tmpV = new THREE.Vector3()
const tmpC = new THREE.Color()

// ---------------------------------------------------------------------------------------------------
// Saftflecken: Canvas-Textur. Mit mesh = true liegt sie als glänzende Schicht in der Ebene wallZ
// (Koordinaten relativ zur Mitte der Schicht), sonst nutzt ein anderes Material die Textur (z. B. der Stoff).
// ---------------------------------------------------------------------------------------------------
// floor = true: waagrechte Schicht (Thekenplatte); Flecken dann mit splatFloor(x, z, …). Abläufe nur an Wänden.
export function createStains(scene, { wallZ = 0, width = 26, height = 15, resolution = 1400, darken = 0.5, alpha = 0.3, mesh: withMesh = true, floor = false }) {
  const canvas = document.createElement('canvas')
  canvas.width = resolution
  canvas.height = Math.round((resolution * height) / width)
  const ctx = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4

  let material = null
  let mesh = null
  if (withMesh) {
    material = new THREE.MeshPhysicalMaterial({
      map: texture,
      transparent: true,
      roughness: 0.12,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
    mesh.position.set(0, 0, wallZ + 0.002)
    // waagrecht: lokales +y zeigt in der Welt nach hinten (−z)
    if (floor) mesh.rotation.x = -Math.PI / 2
    mesh.receiveShadow = true
    scene.add(mesh)
  }

  const px = (x) => (x / width + 0.5) * canvas.width
  const py = (y) => (0.5 - y / height) * canvas.height
  const a = (k) => alpha * k
  const scale = canvas.width / width
  const drips = []
  let dirty = false
  let fadeClock = 0

  // Saft zieht ein: Fleckfarbe = abgedunkelter Saft (sRGB)
  function rgba(color, a) {
    const k = darken * 255
    return `rgba(${Math.round(color.r * k)},${Math.round(color.g * k)},${Math.round(color.b * k)},${a})`
  }

  /** Fleck an Wandposition (x, y); vx/vy = Aufprallrichtung (streckt den Fleck), size in Welteinheiten. */
  function splat(x, y, vx, vy, size, color) {
    splatLocal(mesh ? x - mesh.position.x : x, mesh ? y - mesh.position.y : y, vx, vy, size, color)
  }

  /** Fleck auf der waagrechten Schicht an (x, z); vx/vz = Aufprallrichtung. */
  function splatFloor(x, z, vx, vz, size, color) {
    splatLocal(x - mesh.position.x, mesh.position.z - z, vx, -vz, size, color)
  }

  // Fleck in Schichtkoordinaten (Mitte = 0)
  function splatLocal(lx, ly, vx, vy, size, color) {
    const cx = px(lx)
    const cy = py(ly)
    const speed = Math.hypot(vx, vy)
    // Ein Tropfen breitet sich beim Aufprall auf ein Vielfaches seiner Größe aus
    const r = Math.max(2, size * scale * (1.8 + Math.random() * 1.2))
    const stretch = 1 + Math.min(0.9, speed * 0.06)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(Math.atan2(-vy, vx))
    ctx.scale(stretch, 1)
    // unregelmäßiger Rand: mehrere überlagerte, leicht versetzte Kleckse
    const blobs = 3 + ((Math.random() * 3) | 0)
    for (let b = 0; b < blobs; b++) {
      const br = r * (0.55 + Math.random() * 0.45)
      const bx = (Math.random() - 0.5) * r * 0.7
      const by = (Math.random() - 0.5) * r * 0.7
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, br)
      g.addColorStop(0, rgba(color, a(1)))
      g.addColorStop(0.75, rgba(color, a(0.8)))
      g.addColorStop(1, rgba(color, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(bx, by, br, 0, Math.PI * 2)
      ctx.fill()
    }
    // kleine Spritzer in Flugrichtung
    const sats = Math.floor(Math.random() * 6 * Math.min(1, speed / 5))
    for (let i = 0; i < sats; i++) {
      const d = r * (1.1 + Math.random() * 2.2)
      const rr = r * (0.08 + Math.random() * 0.16)
      ctx.fillStyle = rgba(color, a(1))
      ctx.beginPath()
      ctx.arc(d / stretch, (Math.random() - 0.5) * r * 0.9, rr, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
    if (!floor && size > 0.02 && Math.random() < 0.18 && drips.length < 40) {
      drips.push({ x: cx, y: cy, w: r * 0.35, left: (20 + Math.random() * 70) * (scale / 50), speed: 6 + Math.random() * 10, color })
    }
    dirty = true
  }

  function update(dt) {
    // Abläufe ziehen nasse Spuren nach unten und werden langsamer
    for (let i = drips.length - 1; i >= 0; i--) {
      const d = drips[i]
      const step = d.speed * dt * (scale / 50)
      ctx.strokeStyle = rgba(d.color, a(1))
      ctx.lineWidth = d.w
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(d.x, d.y)
      d.y += step
      d.x += (Math.random() - 0.5) * 0.3
      ctx.lineTo(d.x, d.y)
      ctx.stroke()
      d.left -= step
      d.speed *= 1 - dt * 0.6
      d.w *= 1 - dt * 0.25
      if (d.left <= 0 || d.speed < 0.8) {
        ctx.fillStyle = rgba(d.color, a(1.15))
        ctx.beginPath()
        ctx.arc(d.x, d.y, d.w * 0.9, 0, Math.PI * 2)
        ctx.fill()
        drips.splice(i, 1)
      }
      dirty = true
    }
    // Flecken trocknen langsam ab
    fadeClock += dt
    if (fadeClock > 0.5) {
      fadeClock = 0
      ctx.save()
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.018)'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.restore()
      dirty = true
    }
    if (dirty) {
      texture.needsUpdate = true
      dirty = false
    }
  }

  function clear() {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drips.length = 0
    dirty = true
  }

  return {
    splat,
    splatFloor,
    update,
    clear,
    texture,
    mesh,
    dispose() {
      if (mesh) {
        scene.remove(mesh)
        mesh.geometry.dispose()
        material.dispose()
      }
      texture.dispose()
    },
  }
}

// ---------------------------------------------------------------------------------------------------
// Safttropfen
// ---------------------------------------------------------------------------------------------------
// collide(x, y, z, vx, vy, vz, size, color) → true: Tropfen ist auf einer Fläche gelandet (verschwindet)
export function createJuice(scene, { max = 1600, gravity, floorY, collide }) {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.6,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, tmpC.set(1, 1, 1))
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.castShadow = false
  scene.add(mesh)

  const pos = new Float32Array(max * 3)
  const vel = new Float32Array(max * 3)
  const size = new Float32Array(max)
  const life = new Float32Array(max)
  const colors = []
  let count = 0

  function emit(x, y, z, vx, vy, vz, s, color, lifetime = 3) {
    if (count >= max) return
    const i = count++
    pos.set([x, y, z], i * 3)
    vel.set([vx, vy, vz], i * 3)
    size[i] = s
    life[i] = lifetime
    colors[i] = color
  }

  function kill(i) {
    const last = --count
    if (i === last) return
    pos.copyWithin(i * 3, last * 3, last * 3 + 3)
    vel.copyWithin(i * 3, last * 3, last * 3 + 3)
    size[i] = size[last]
    life[i] = life[last]
    colors[i] = colors[last]
  }

  function update(dt) {
    const drag = Math.exp(-dt * 0.35)
    for (let i = count - 1; i >= 0; i--) {
      const o = i * 3
      vel[o + 1] -= gravity * dt
      vel[o] *= drag
      vel[o + 1] *= drag
      vel[o + 2] *= drag
      pos[o] += vel[o] * dt
      pos[o + 1] += vel[o + 1] * dt
      pos[o + 2] += vel[o + 2] * dt
      life[i] -= dt
      if (collide(pos[o], pos[o + 1], pos[o + 2], vel[o], vel[o + 1], vel[o + 2], size[i], colors[i])) {
        kill(i)
      } else if (life[i] <= 0 || pos[o + 1] < floorY) {
        kill(i)
      }
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3
      tmpV.set(vel[o], vel[o + 1], vel[o + 2])
      const speed = tmpV.length()
      if (speed > 1e-4) tmpQ.setFromUnitVectors(UP, tmpV.multiplyScalar(1 / speed))
      else tmpQ.identity()
      const s = size[i] * Math.min(1, life[i] * 4)
      tmpS.set(s, s * (1 + Math.min(3, speed * 0.05)), s)
      tmpM.compose(tmpV.set(pos[o], pos[o + 1], pos[o + 2]), tmpQ, tmpS)
      mesh.setMatrixAt(i, tmpM)
      mesh.setColorAt(i, colors[i])
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  return {
    emit,
    update,
    get count() {
      return count
    },
    clear() {
      count = 0
      mesh.count = 0
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// ---------------------------------------------------------------------------------------------------
// Flüssigkeit (fluid.js): glänzende Kugeln pro Partikel. Der Radius ist größer als der halbe
// Partikelabstand, deshalb verschmelzen die Kugeln eines Tropfens oder Fadens optisch zu einem Körper.
// Schnelle Partikel werden entlang der Bewegung gestreckt.
// ---------------------------------------------------------------------------------------------------
export function createFluidView(scene, fluid, { max = 2000, radius = fluid.spacing * 0.95 } = {}) {
  const geometry = new THREE.IcosahedronGeometry(1, 2)
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.7,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, tmpC.set(1, 1, 1))
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.castShadow = false
  scene.add(mesh)

  function update() {
    const n = Math.min(fluid.count, max)
    const { x, v, color } = fluid
    for (let i = 0; i < n; i++) {
      const o = i * 3
      tmpV.set(v[o], v[o + 1], v[o + 2])
      const speed = tmpV.length()
      if (speed > 1e-4) tmpQ.setFromUnitVectors(UP, tmpV.multiplyScalar(1 / speed))
      else tmpQ.identity()
      const stretch = 1 + Math.min(1.2, speed * 0.06)
      tmpS.set(radius / Math.sqrt(stretch), radius * stretch, radius / Math.sqrt(stretch))
      tmpM.compose(tmpV.set(x[o], x[o + 1], x[o + 2]), tmpQ, tmpS)
      mesh.setMatrixAt(i, tmpM)
      mesh.setColorAt(i, tmpC.setRGB(color[o], color[o + 1], color[o + 2]))
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  return {
    update,
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// ---------------------------------------------------------------------------------------------------
// Haftende Safttropfen: Was von der Flüssigkeit eine Fläche trifft, bleibt als flacher, glänzender Tropfen
// dort kleben und bewegt sich mit der Fläche:
//   STUCK.WORLD  feste Lage (Theke; an senkrechten Flächen rinnt er langsam herunter)
//   STUCK.PROP   Lage im Raum eines Meshes (Palmenstamm, schwankende Krone, Busch)
//   STUCK.CLOTH  Gitterkoordinaten im Stoffbanner (folgt jeder Falte, rinnt langsam nach unten)
// Neue Tropfen nahe an einem vorhandenen verschmelzen mit ihm (Volumen bleibt erhalten) – so wachsen
// Kleckse. Nach einiger Zeit trocknen sie ein (schrumpfen und verschwinden; der Fleck darunter bleibt).
// ---------------------------------------------------------------------------------------------------
export const STUCK = { WORLD: 0, PROP: 1, CLOTH: 2 }

export function createStuckDrops(scene, { max = 1400, maxRadius = 0.14 } = {}) {
  const geometry = new THREE.SphereGeometry(1, 18, 10)
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 0.05,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.6,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, max)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.setColorAt(0, tmpC.set(1, 1, 1))
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  scene.add(mesh)

  const type = new Uint8Array(max)
  const group = new Int16Array(max)
  const anchor = new Float32Array(max * 3) // Welt / Raum des Meshes / (u, v, 0) im Stoff
  const normal = new Float32Array(max * 3) // Welt / Raum des Meshes / – (Stoff: aus dem Stoff)
  const radius = new Float32Array(max)
  const color = new Float32Array(max * 3)
  const age = new Float32Array(max)
  const life = new Float32Array(max)
  let count = 0

  const P = new THREE.Vector3()
  const N = new THREE.Vector3()
  const Z = new THREE.Vector3(0, 0, 1)
  const nm = new THREE.Matrix3()

  function remove(i) {
    const last = --count
    if (i === last) return
    type[i] = type[last]
    group[i] = group[last]
    anchor.copyWithin(i * 3, last * 3, last * 3 + 3)
    normal.copyWithin(i * 3, last * 3, last * 3 + 3)
    color.copyWithin(i * 3, last * 3, last * 3 + 3)
    radius[i] = radius[last]
    age[i] = age[last]
    life[i] = life[last]
  }

  /**
   * Tropfen ankleben. (ax, ay, az): Weltlage, Lage im Raum des Meshes oder (u, v, 0) im Stoff;
   * near: Abstand, ab dem zwei Tropfen verschmelzen, in Einheiten der Anker (Stoff: Gitterzellen).
   */
  function add(kind, g, ax, ay, az, nx, ny, nz, r, c, near = 1) {
    // mit einem Tropfen in der Nähe verschmelzen (gleiche Fläche)
    for (let i = 0; i < count; i++) {
      if (type[i] !== kind || group[i] !== g) continue
      const o = i * 3
      const d = Math.hypot(anchor[o] - ax, anchor[o + 1] - ay, anchor[o + 2] - az) * near
      if (d > radius[i] + r * 0.5) continue
      const v = radius[i] ** 3 + r ** 3
      // Schwerpunkt wandert etwas zum neuen Tropfen, Farbe mischt sich nach Volumen
      const w = r ** 3 / v
      anchor[o] += (ax - anchor[o]) * w
      anchor[o + 1] += (ay - anchor[o + 1]) * w
      anchor[o + 2] += (az - anchor[o + 2]) * w
      color[o] += (c.r - color[o]) * w
      color[o + 1] += (c.g - color[o + 1]) * w
      color[o + 2] += (c.b - color[o + 2]) * w
      radius[i] = Math.min(maxRadius, Math.cbrt(v))
      age[i] = Math.min(age[i], 1) // frischer Saft: trocknet wieder von vorn
      return
    }
    let i = count
    if (count >= max) {
      // voll: den ältesten ersetzen
      let oldest = 0
      for (let k = 1; k < count; k++) if (age[k] > age[oldest]) oldest = k
      i = oldest
    } else count++
    const o = i * 3
    type[i] = kind
    group[i] = g
    anchor[o] = ax; anchor[o + 1] = ay; anchor[o + 2] = az
    normal[o] = nx; normal[o + 1] = ny; normal[o + 2] = nz
    color[o] = c.r; color[o + 1] = c.g; color[o + 2] = c.b
    radius[i] = Math.min(maxRadius, r)
    age[i] = 0
    life[i] = 9 + Math.random() * 4
  }

  /**
   * ctx: { cloth (pointAt, cellSize), props: [{ object }] }
   */
  function update(dt, ctx) {
    for (let i = count - 1; i >= 0; i--) {
      age[i] += dt
      if (age[i] >= life[i]) remove(i)
    }
    for (let i = 0; i < count; i++) {
      const o = i * 3
      const r = radius[i]
      // große Tropfen rinnen an senkrechten Flächen langsam herunter und bleiben dann hängen
      const run = Math.max(0, r - 0.045) * 2.5 * Math.exp(-age[i] * 0.6) * dt
      if (type[i] === STUCK.WORLD) {
        if (Math.abs(normal[o + 1]) < 0.5) anchor[o + 1] -= run
        P.set(anchor[o], anchor[o + 1], anchor[o + 2])
        N.set(normal[o], normal[o + 1], normal[o + 2])
      } else if (type[i] === STUCK.PROP) {
        const obj = ctx.props[group[i]]?.object
        if (!obj) continue
        P.set(anchor[o], anchor[o + 1], anchor[o + 2]).applyMatrix4(obj.matrixWorld)
        N.set(normal[o], normal[o + 1], normal[o + 2]).applyMatrix3(nm.getNormalMatrix(obj.matrixWorld)).normalize()
      } else {
        anchor[o + 1] = Math.min(ctx.cloth.segY, anchor[o + 1] + run / ctx.cloth.cellSize)
        ctx.cloth.pointAt(anchor[o], anchor[o + 1], P, N)
      }
      // eintrocknen: in der letzten Sekunde schrumpfen
      const s = r * Math.min(1, (life[i] - age[i]) / 1.2)
      tmpQ.setFromUnitVectors(Z, N)
      tmpV.copy(P).addScaledVector(N, s * 0.12)
      tmpS.set(s, s, s * 0.42)
      tmpM.compose(tmpV, tmpQ, tmpS)
      mesh.setMatrixAt(i, tmpM)
      mesh.setColorAt(i, tmpC.setRGB(color[o], color[o + 1], color[o + 2]))
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  return {
    add,
    update,
    get count() {
      return count
    },
    clear() {
      count = 0
      mesh.count = 0
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// ---------------------------------------------------------------------------------------------------
// Leuchtende Teilchen (Funken, Schnittblitz) und Rauch
// ---------------------------------------------------------------------------------------------------
export function createParticles(scene, { max = 1500, additive = true, gravity = 0, drag = 1.5, pixelRatio = 1 }) {
  const geometry = new THREE.BufferGeometry()
  const pos = new Float32Array(max * 3)
  const col = new Float32Array(max * 4)
  const sz = new Float32Array(max)
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('size', new THREE.BufferAttribute(sz, 1).setUsage(THREE.DynamicDrawUsage))
  const material = new THREE.ShaderMaterial({
    uniforms: { uPixel: { value: pixelRatio }, uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute vec4 color;
      attribute float size;
      uniform float uPixel;
      uniform float uScale;
      varying vec4 vColor;
      void main() {
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * uPixel * uScale / -mv.z;
      }`,
    fragmentShader: additive
      ? /* glsl */ `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 4.0) * vColor.a;
        gl_FragColor = vec4(vColor.rgb * a, 1.0);
      }`
      : /* glsl */ `
      varying vec4 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = (1.0 - smoothstep(0.2, 1.0, d)) * vColor.a;
        gl_FragColor = vec4(vColor.rgb, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = additive ? 20 : 15
  scene.add(points)

  const vel = new Float32Array(max * 3)
  const life = new Float32Array(max)
  const maxLife = new Float32Array(max)
  const base = new Float32Array(max * 4) // Farbe (HDR) + Startgröße
  const grow = new Float32Array(max)
  let count = 0

  function emit(x, y, z, vx, vy, vz, size, r, g, b, lifetime, growth = 0) {
    if (count >= max) return
    const i = count++
    pos.set([x, y, z], i * 3)
    vel.set([vx, vy, vz], i * 3)
    base.set([r, g, b, size], i * 4)
    life[i] = maxLife[i] = lifetime
    grow[i] = growth
  }

  function update(dt) {
    const k = Math.exp(-dt * drag)
    for (let i = count - 1; i >= 0; i--) {
      life[i] -= dt
      if (life[i] <= 0) {
        const last = --count
        if (i !== last) {
          pos.copyWithin(i * 3, last * 3, last * 3 + 3)
          vel.copyWithin(i * 3, last * 3, last * 3 + 3)
          base.copyWithin(i * 4, last * 4, last * 4 + 4)
          life[i] = life[last]
          maxLife[i] = maxLife[last]
          grow[i] = grow[last]
        }
        continue
      }
      const o = i * 3
      vel[o + 1] -= gravity * dt
      vel[o] *= k
      vel[o + 1] *= k
      vel[o + 2] *= k
      pos[o] += vel[o] * dt
      pos[o + 1] += vel[o + 1] * dt
      pos[o + 2] += vel[o + 2] * dt
    }
    for (let i = 0; i < count; i++) {
      const t = life[i] / maxLife[i] // 1 → 0
      const age = 1 - t
      col[i * 4] = base[i * 4]
      col[i * 4 + 1] = base[i * 4 + 1]
      col[i * 4 + 2] = base[i * 4 + 2]
      col[i * 4 + 3] = additive ? t * t : Math.min(1, age * 6) * t
      sz[i] = base[i * 4 + 3] * (1 + grow[i] * age)
    }
    geometry.setDrawRange(0, count)
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.color.needsUpdate = true
    geometry.attributes.size.needsUpdate = true
  }

  return {
    emit,
    update,
    setPixelRatio(r) {
      material.uniforms.uPixel.value = r
    },
    setViewHeight(h) {
      material.uniforms.uScale.value = h
    },
    clear() {
      count = 0
    },
    dispose() {
      scene.remove(points)
      geometry.dispose()
      material.dispose()
    },
  }
}

// ---------------------------------------------------------------------------------------------------
// Klinge: leuchtendes, sich verjüngendes Band entlang der letzten Mauspositionen
// ---------------------------------------------------------------------------------------------------
export function createBlade(scene, { maxPoints = 48 } = {}) {
  const verts = maxPoints * 2
  const geometry = new THREE.BufferGeometry()
  const position = new Float32Array(verts * 3)
  const side = new Float32Array(verts)
  const along = new Float32Array(verts)
  for (let i = 0; i < verts; i++) side[i] = i % 2 ? 1 : -1
  const index = []
  for (let i = 0; i < maxPoints - 1; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  geometry.setIndex(index)
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('side', new THREE.BufferAttribute(side, 1))
  geometry.setAttribute('along', new THREE.BufferAttribute(along, 1).setUsage(THREE.DynamicDrawUsage))
  const material = new THREE.ShaderMaterial({
    // Neon-Pink wie der Rahmen im Banner – hebt sich vom blauen Himmel ab
    uniforms: { uColor: { value: new THREE.Color(1, 0.3, 0.85) }, uPower: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float side;
      attribute float along;
      varying float vSide;
      varying float vAlong;
      void main() {
        vSide = side;
        vAlong = along;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower;
      varying float vSide;
      varying float vAlong;
      void main() {
        // clamp: am Rand kann die Interpolation minimal über 1 liegen → pow(negativ) = NaN → der Bloom
        // verschmiert das zu einem schwarzen Quadrat
        float edge = clamp(1.0 - abs(vSide), 0.0, 1.0);
        float core = edge * edge * edge;
        float glow = pow(edge, 0.8);
        vec3 c = uColor * glow * 1.6 + vec3(1.0) * core * 5.0;
        float a = clamp(vAlong, 0.0, 1.0);
        a *= a;
        gl_FragColor = vec4(c * a * uPower, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 30
  scene.add(mesh)

  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const normal = new THREE.Vector3()

  /** points: Weltpunkte (ältester zuerst), ages: 0 (neu) … 1 (alt), width: halbe Breite vorne */
  function update(points, width) {
    const n = Math.min(points.length, maxPoints)
    if (n < 2) {
      geometry.setDrawRange(0, 0)
      return
    }
    const start = points.length - n
    for (let i = 0; i < n; i++) {
      const p = points[start + i]
      a.copy(points[start + Math.max(0, i - 1)])
      b.copy(points[start + Math.min(n - 1, i + 1)])
      dir.subVectors(b, a)
      if (dir.lengthSq() < 1e-10) dir.set(1, 0, 0)
      dir.normalize()
      normal.set(-dir.y, dir.x, 0)
      const k = i / (n - 1) // 0 = Ende, 1 = Spitze
      const w = width * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.5) * (k > 0.96 ? (1 - k) / 0.04 * 0.6 + 0.4 : 1)
      position.set([p.x - normal.x * w, p.y - normal.y * w, p.z], i * 6)
      position.set([p.x + normal.x * w, p.y + normal.y * w, p.z], i * 6 + 3)
      along[i * 2] = along[i * 2 + 1] = k
    }
    geometry.setDrawRange(0, (n - 1) * 6)
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.along.needsUpdate = true
  }

  return {
    update,
    set power(v) {
      material.uniforms.uPower.value = v
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}
