// OMGO SLICE: Kulisse im Stil des Werbebanners – sonniger Himmel, Voxel-Wolken, Voxel-Palmen, Büsche und
// die pink-weiß gestreifte Theke der Smoothie-Bar.
//
// Alles außer dem Himmel besteht aus abgerundeten Würfeln (RoundedBoxGeometry, InstancedMesh mit Farbe pro
// Würfel): die Fase fängt das Sonnenlicht wie die Voxel im Banner. Die Lage hängt vom Bildformat ab
// (layout), damit Palmen und Theke auch im Hochformat am Rand bleiben.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const SKY_Z = -18
const CLOUD_Z = -11
const PALM_Z = -3.4
const BUSH_Z = -1.9
// Thekenplatte relativ zur Vorderseite der Bretter (wallZ)
const LEDGE_FRONT = 1.0
const LEDGE_DEPTH = 1.9

// Himmel: Verlauf (tiefblau oben, hell am Horizont), Sonnenschein oben links, dunstige Voxel-Skyline unten
const SkyShader = {
  uniforms: { uHalfH: { value: 10 } },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uHalfH;
    varying vec3 vWorld;
    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    void main() {
      float t = clamp((vWorld.y + uHalfH) / (2.0 * uHalfH), 0.0, 1.0);
      vec3 top = vec3(0.015, 0.16, 0.78);
      vec3 mid = vec3(0.07, 0.42, 1.0);
      vec3 low = vec3(0.24, 0.62, 1.0);
      vec3 c = mix(low, mid, smoothstep(0.05, 0.5, t));
      c = mix(c, top, smoothstep(0.5, 1.0, t));
      // Sonne oben links (außerhalb des Bildes): warmer Schein
      float sun = exp(-length(vWorld.xy - vec2(-uHalfH * 2.2, uHalfH * 1.3)) / (uHalfH * 0.9));
      c += vec3(1.0, 0.85, 0.55) * sun * 0.55;
      // Voxel-Skyline: Blöcke mit zufälliger Höhe, gestufte Dachkanten
      float block = 1.1;
      float col = floor(vWorld.x / block);
      float h = 2.2 + hash(col) * 3.2 + step(0.7, hash(col + 3.0)) * 1.6;
      float step2 = floor(fract(vWorld.x / block) * 3.0);
      h -= step(0.5, hash(col + 9.0)) * step2 * 0.3;
      float y = vWorld.y + uHalfH;
      float city = step(y, h);
      // kleine Fenster als hellere Pixel
      vec2 win = floor(vec2(vWorld.x, y) / 0.28);
      float lit = step(0.72, hash(win.x * 17.0 + win.y * 3.1)) * city * step(0.3, y);
      vec3 haze = mix(low, vec3(0.55, 0.8, 1.0), 0.3);
      c = mix(c, haze * (0.82 + 0.08 * hash(col + 5.0)), city * 0.7);
      c += lit * vec3(0.12, 0.16, 0.2);
      gl_FragColor = vec4(c, 1.0);
    }`,
}

function makeInstanced(geometry, material, boxes, { castShadow = true, receiveShadow = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, boxes.length)
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  boxes.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z)
    dummy.rotation.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0)
    dummy.scale.set(b.sx, b.sy ?? b.sx, b.sz ?? b.sx)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    mesh.setColorAt(i, color.set(b.color))
  })
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  // Kollisionsboxen für Safttropfen (fluid.js, surfaceHit): Mitte und halbe Kanten im Raum des Meshes,
  // dazu eine Hüllkugel für die Grobprüfung. Drehungen der Würfel sind klein und werden ignoriert.
  const data = new Float32Array(boxes.length * 6)
  const c = [0, 0, 0]
  boxes.forEach((b, i) => {
    data.set([b.x, b.y, b.z, b.sx / 2, (b.sy ?? b.sx) / 2, (b.sz ?? b.sx) / 2], i * 6)
    c[0] += b.x / boxes.length
    c[1] += b.y / boxes.length
    c[2] += b.z / boxes.length
  })
  let r = 0
  boxes.forEach((b) => (r = Math.max(r, Math.hypot(b.x - c[0], b.y - c[1], b.z - c[2]) + Math.max(b.sx, b.sy ?? b.sx, b.sz ?? b.sx))))
  mesh.userData.boxes = data
  mesh.userData.bound = [c[0], c[1], c[2], r]
  return mesh
}

const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k)

// Palme: gebogener Stamm aus versetzten Würfeln, Krone aus breiten, hängenden Wedeln
function buildPalm(rng, { height, lean }) {
  const trunk = []
  const segs = Math.round(height / 0.42)
  let top = new THREE.Vector3()
  for (let k = 0; k <= segs; k++) {
    const t = k / segs
    const x = lean * t * t
    const y = t * height
    const w = 0.62 - t * 0.16
    trunk.push({
      x, y, z: 0,
      sx: w, sy: 0.44, sz: w,
      rz: -lean * t * 0.25,
      ry: (k % 2) * 0.12,
      color: shade(k % 2 ? 0x9a6233 : 0x7a4521, 0.9 + rng() * 0.2),
    })
    top = new THREE.Vector3(x, y, 0)
  }
  const crown = []
  const fronds = 8
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + rng() * 0.4
    const dx = Math.cos(a)
    const dz = Math.sin(a) * 0.55
    const reach = 2.4 + rng() * 0.8
    const steps = 9
    for (let s = 1; s <= steps; s++) {
      const u = s / steps
      const px = dx * u * reach
      const pz = dz * u * reach
      const py = 0.7 * u - 2.0 * u * u
      const size = 0.42 - u * 0.16
      const base = u > 0.8 ? 0x8fdc3c : s % 2 ? 0x3fae2a : 0x2e8a20
      crown.push({ x: px, y: py, z: pz, sx: size, color: shade(base, 0.9 + rng() * 0.2) })
      // seitliche Blättchen hängen nach unten: breite, gezackte Wedel wie im Banner
      if (s > 1 && s < steps) {
        const ox = -dz * 0.3
        const oz = dx * 0.3
        for (const side of [-1, 1]) {
          crown.push({
            x: px + ox * side, y: py - 0.18 - u * 0.1, z: pz + oz * side,
            sx: size * 0.85,
            color: shade(s % 2 ? 0x2e8a20 : 0x4cbf30, 0.85 + rng() * 0.2),
          })
        }
      }
    }
  }
  // Kokosnüsse
  for (let c = 0; c < 3; c++) {
    const a = c * 2.1 + rng()
    crown.push({ x: Math.cos(a) * 0.32, y: -0.35, z: Math.sin(a) * 0.32, sx: 0.34, color: shade(0x5a3415, 0.9 + rng() * 0.2) })
  }
  return { trunk, crown, top }
}

function buildBush(rng, count = 34) {
  const boxes = []
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI
    const r = Math.sqrt(rng())
    const x = Math.cos(a) * r * 1.5
    const y = Math.sin(a) * r * 1.0
    const z = (rng() - 0.5) * 0.8
    const greens = [0x2e9a22, 0x45bb2d, 0x6fd63c, 0x22781a]
    boxes.push({ x, y, z, sx: 0.36 + rng() * 0.18, color: shade(greens[(rng() * greens.length) | 0], 0.9 + rng() * 0.2) })
  }
  return boxes
}

function buildCloud(rng) {
  const boxes = []
  const w = 5 + ((rng() * 4) | 0)
  for (let row = 0; row < 3; row++) {
    const len = w - row * 2 - ((rng() * 2) | 0)
    const off = row + rng() * 1.2
    for (let i = 0; i < len; i++) {
      for (let d = 0; d < 2; d++) {
        boxes.push({ x: (off + i - w / 2) * 0.7, y: row * 0.62, z: d * 0.6, sx: 0.72, color: row === 0 ? 0xdde9ff : 0xffffff })
      }
    }
  }
  return boxes
}

/**
 * @param {THREE.Scene} scene
 * @param {{ rng: () => number, wallZ: number }} options
 */
export function createScenery(scene, { rng, wallZ }) {
  const root = new THREE.Group()
  scene.add(root)
  const disposables = []
  const track = (...items) => {
    disposables.push(...items)
    return items[0]
  }

  // ---------- Himmel ----------
  const skyMat = track(new THREE.ShaderMaterial({ ...SkyShader, uniforms: THREE.UniformsUtils.clone(SkyShader.uniforms), depthWrite: false }))
  const sky = new THREE.Mesh(track(new THREE.PlaneGeometry(160, 60)), skyMat)
  sky.position.z = SKY_Z
  sky.renderOrder = -10
  root.add(sky)

  const voxel = track(new RoundedBoxGeometry(1, 1, 1, 2, 0.12))
  const propMat = track(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, envMapIntensity: 0.8 }))
  // Wolken: leicht selbstleuchtend, damit die Schattenseite hellblau statt grau bleibt
  const cloudMat = track(new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: 0x9cc8ff, emissiveIntensity: 0.18 }))

  // ---------- Wolken ----------
  const clouds = []
  // obere Bildhälfte, verteilt über die ganze Breite (in der Mitte verdeckt sie teils das Banner)
  for (let i = 0; i < 8; i++) {
    const mesh = makeInstanced(voxel, cloudMat, buildCloud(rng), { castShadow: false, receiveShadow: false })
    mesh.scale.setScalar(0.85 + rng() * 0.35)
    mesh.position.set(-30 + i * 7.5 + rng() * 3, 2.6 + rng() * 3.6, CLOUD_Z - rng() * 3)
    mesh.userData.speed = 0.15 + rng() * 0.2
    root.add(mesh)
    clouds.push(mesh)
  }

  // ---------- Palmen ----------
  const palms = [-1, 1].map((side) => {
    const def = buildPalm(rng, { height: 10.5, lean: -side * 1.4 })
    const group = new THREE.Group()
    const trunk = makeInstanced(voxel, propMat, def.trunk)
    const crown = makeInstanced(voxel, propMat, def.crown)
    const crownPivot = new THREE.Group()
    crownPivot.position.copy(def.top)
    crownPivot.add(crown)
    group.add(trunk, crownPivot)
    group.userData = { side, trunk, crownPivot, top: def.top, phase: rng() * 6.28, height: def.top.y }
    root.add(group)
    return group
  })

  // ---------- Büsche ----------
  const bushes = [-1, 1].map((side) => {
    const mesh = makeInstanced(voxel, propMat, buildBush(rng))
    mesh.userData.side = side
    root.add(mesh)
    return mesh
  })

  // ---------- Theke ----------
  // Senkrechte Bretter pink/weiß wie die Markise im Banner, oben eine cremefarbene Kante
  const counter = new THREE.Group()
  const planks = []
  const plankW = 0.6
  for (let i = -30; i <= 30; i++) {
    const pink = i % 2 === 0
    planks.push({
      x: i * plankW, y: -1.0, z: -0.45,
      sx: plankW * 0.97, sy: 2.0, sz: 0.9,
      color: shade(pink ? 0xff3d9a : 0xf4e2ee, 0.9 + rng() * 0.08),
    })
    // Thekenplatte, weit nach vorn gezogen: der „Boden“, auf dem Saft landet (Früchte fliegen davor)
    planks.push({
      x: i * plankW, y: 0.1, z: LEDGE_FRONT - LEDGE_DEPTH / 2,
      sx: plankW * 0.98, sy: 0.24, sz: LEDGE_DEPTH,
      color: shade(0xf6d8b0, 0.9 + rng() * 0.08),
    })
  }
  counter.add(makeInstanced(voxel, propMat, planks))
  counter.position.z = wallZ
  root.add(counter)
  // Vorderseite der Bretter (für Saftflecken): z = wallZ - 0.45 + 0.45
  const counterFrontZ = wallZ

  let counterTop = -4
  const view = { halfAt: () => ({ halfW: 6, halfH: 4 }) }

  /** halfAt(z) → sichtbare Halbbreite/-höhe in der Tiefe z */
  function layout(halfAt) {
    view.halfAt = halfAt
    const sky = halfAt(SKY_Z)
    skyMat.uniforms.uHalfH.value = sky.halfH
    const wall = halfAt(wallZ)
    counterTop = -wall.halfH + Math.min(1.15, wall.halfH * 0.24)
    counter.position.y = counterTop - 0.22
    // Schmale Bilder (Hochformat): Kronen, Büsche und Stammbreite schrumpfen, der Stamm bleibt so hoch,
    // dass er unten aus dem Bild ragt
    const pz = halfAt(PALM_Z)
    const k = THREE.MathUtils.clamp(pz.halfW / 6, 0.5, 1)
    for (const palm of palms) {
      const { side, trunk, crownPivot, top } = palm.userData
      trunk.scale.set(k, 1, k)
      crownPivot.scale.setScalar(k)
      crownPivot.position.set(top.x * k, top.y, top.z)
      const x = side * (pz.halfW + 0.2)
      // Krone knapp unter der oberen Bildkante
      palm.position.set(x, pz.halfH - 0.9 * k - palm.userData.height, PALM_Z)
    }
    const bz = halfAt(BUSH_Z)
    for (const bush of bushes) {
      bush.scale.setScalar(k)
      bush.position.set(bush.userData.side * (bz.halfW - 0.6 * k), -bz.halfH + 0.35 * k, BUSH_Z)
    }
  }

  function update(dt, t) {
    for (const palm of palms) {
      const { crownPivot, phase, side } = palm.userData
      crownPivot.rotation.z = Math.sin(t * 0.9 + phase) * 0.05 + side * 0.02
      crownPivot.rotation.x = Math.sin(t * 0.7 + phase * 1.7) * 0.04
    }
    const limit = view.halfAt(CLOUD_Z).halfW + 6
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt
      if (cloud.position.x > limit) cloud.position.x = -limit
    }
  }

  return {
    layout,
    update,
    get counterTop() {
      return counterTop
    },
    counterFrontZ,
    /** Thekenplatte (Weltkoordinaten z) – Saft bleibt darauf liegen */
    ledgeFrontZ: wallZ + LEDGE_FRONT,
    ledgeBackZ: wallZ + LEDGE_FRONT - LEDGE_DEPTH,
    /**
     * Flächen, an denen Saft haften bleibt: Stämme, Kronen (schwanken – Tropfen hängen am Mesh), Büsche.
     * object.matrixWorld = Raum der Boxen.
     */
    props: [
      ...palms.flatMap((p) => [p.userData.trunk, p.userData.crownPivot.children[0]]),
      ...bushes,
    ].map((object) => ({ object, boxes: object.userData.boxes, bound: object.userData.bound })),
    dispose() {
      scene.remove(root)
      root.traverse((o) => o.isInstancedMesh && o.dispose())
      for (const d of disposables) d.dispose()
    },
  }
}

/** Umgebungslicht für Reflexionen: Himmelsverlauf, rosa Bodenlicht, helle Sonne oben links. */
export function createSkyEnvironment(renderer) {
  const scene = new THREE.Scene()
  const geo = new THREE.SphereGeometry(10, 32, 16)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 c = mix(vec3(0.85, 0.95, 1.1), vec3(0.12, 0.42, 1.2), smoothstep(0.0, 0.8, y));
        c = mix(c, vec3(0.75, 0.42, 0.62), smoothstep(0.0, -0.5, y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  scene.add(new THREE.Mesh(geo, mat))
  const sunGeo = new THREE.SphereGeometry(1.1, 16, 8)
  const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(24, 21, 16) })
  const sun = new THREE.Mesh(sunGeo, sunMat)
  sun.position.set(-4.5, 6.5, 6).normalize().multiplyScalar(8)
  scene.add(sun)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(scene, 0.02)
  pmrem.dispose()
  geo.dispose()
  mat.dispose()
  sunGeo.dispose()
  sunMat.dispose()
  return target
}
