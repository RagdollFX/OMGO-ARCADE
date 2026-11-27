// Die Taverne: Raum aus Stein und Holz, der alte Tisch, zwei Fenster mit Sprossen in der linken Wand
// (durch sie fällt die Sonne, siehe volumetrics.js), Kerzen, Wandleuchter, ein Bierkrug.
//
// Maßstab: 1 Einheit ≈ 10 cm. Die Tischplatte liegt auf y = 0, der Kartenstapel in der Mitte.
import * as THREE from 'three'
import { tiledBox } from './materials'

export const ROOM = { floorY: -7.5, wallX: -13, wallT: 0.7, backZ: -12, rightX: 17, frontZ: 22, ceilY: 15 }
export const TABLE = { w: 22, d: 15, thick: 0.7 }
// Fensteröffnungen in der linken Wand (Mitte z/y, Breite in z, Höhe in y)
export const WINDOWS = [
  { z: -3.4, y: 9.4, w: 2.8, h: 5.0 },
  { z: 2.4, y: 9.4, w: 2.8, h: 5.0 },
]
export const MULLION = 0.13 // Stärke der Fenstersprossen
export const SUN_DIR = new THREE.Vector3(1, -0.62, 0.2).normalize() // Richtung, in die das Licht fällt
export const SUN_COLOR = new THREE.Color(1.0, 0.8, 0.58)

// Deko-Positionen auf dem Tisch (außerhalb des größten Rasters)
export const DECK_POS = new THREE.Vector3(6.2, 0, -1.2) // Kartenstapel zum Austeilen
const CANDLES = [
  { x: -5.4, z: -3.2, h: 1.7, shadow: true },
  { x: -6.1, z: -2.1, h: 1.0 },
  { x: 5.6, z: 3.4, h: 1.3 },
]
const SCONCES = [
  { x: -5.5, y: 3.6 },
  { x: 7.5, y: 3.6 },
]

const rand = (a, b) => a + Math.random() * (b - a)

// Flackern aus überlagerten Sinuswellen, ruhiger als Zufall pro Frame
function flicker(t, seed) {
  return (
    0.82 +
    0.08 * Math.sin(t * 7.3 + seed) +
    0.06 * Math.sin(t * 13.1 + seed * 2.1) +
    0.04 * Math.sin(t * 23.7 + seed * 3.7)
  )
}

// Weiche Tropfenform für die Kerzenflamme
function flameTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(32, 92, 2, 32, 80, 60)
  grad.addColorStop(0, 'rgba(255,255,240,1)')
  grad.addColorStop(0.18, 'rgba(255,225,150,0.95)')
  grad.addColorStop(0.45, 'rgba(255,140,40,0.55)')
  grad.addColorStop(1, 'rgba(255,80,0,0)')
  g.fillStyle = grad
  g.beginPath()
  g.moveTo(32, 4)
  g.bezierCurveTo(52, 50, 58, 88, 32, 124)
  g.bezierCurveTo(6, 88, 12, 50, 32, 4)
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,190,110,0.55)')
  grad.addColorStop(0.35, 'rgba(255,140,60,0.16)')
  grad.addColorStop(1, 'rgba(255,100,30,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Environment für PBR-Reflexionen: dunkler, warmer Raum mit hellem Fenster links und Feuerschein rechts
function buildEnvironment(renderer) {
  const env = new THREE.Scene()
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(40, 20, 40),
    new THREE.MeshBasicMaterial({ color: 0x1c120a, side: THREE.BackSide }),
  )
  const windowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.85, 0.62).multiplyScalar(9) })
  const win = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), windowMat)
  win.position.set(-19.5, 5, 0)
  win.rotation.y = Math.PI / 2
  const fireMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.35, 0.08).multiplyScalar(3) })
  const fire = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), fireMat)
  fire.position.set(19.5, -4, 6)
  fire.rotation.y = -Math.PI / 2
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ color: 0x3a2412 }),
  )
  ceiling.position.y = 9.9
  ceiling.rotation.x = Math.PI / 2
  env.add(room, win, fire, ceiling)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(env, 0.04)
  pmrem.dispose()
  env.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  return target
}

export function buildTavern(scene, lib, renderer) {
  const group = new THREE.Group()
  scene.add(group)
  const geos = []
  const mats = []
  const keepG = (g) => (geos.push(g), g)
  const keepM = (m) => (mats.push(m), m)

  // ---------- Materialien ----------
  const tableTop = lib.pbr('table', {
    repeat: [0.92, 0.625],
    displacement: 0.07,
    bumpScale: 1.4,
    normalScale: 1.1,
    physical: { clearcoat: 0.18, clearcoatRoughness: 0.55 },
  })
  const tableSide = lib.pbr('table', { bumpScale: 1.2 })
  const wood = lib.pbr('wood', { bumpScale: 1.5, normalScale: 1.2, color: 0xb59a80 })
  const floorWood = lib.pbr('wood', { bumpScale: 1.2, color: 0x8a7563 })
  const stone = lib.pbr('stone', { bumpScale: 2.2, normalScale: 1.3, color: 0xa89c90 })
  const iron = lib.pbr('iron', { bumpScale: 0.8, envMapIntensity: 1.4 })

  const add = (geo, mat, { x = 0, y = 0, z = 0, cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    group.add(mesh)
    return mesh
  }

  // ---------- Raum ----------
  const { floorY, wallX, wallT, backZ, rightX, frontZ, ceilY } = ROOM
  const roomW = rightX - wallX
  const roomD = frontZ - backZ
  const roomH = ceilY - floorY
  const midX = (wallX + rightX) / 2
  const midZ = (backZ + frontZ) / 2

  add(keepG(tiledBox(roomW, 0.6, roomD, 9)), floorWood, { x: midX, y: floorY - 0.3, z: midZ, cast: false })
  add(keepG(tiledBox(roomW, wallT, roomD, 12)), wood, { x: midX, y: ceilY + wallT / 2, z: midZ, cast: false })
  add(keepG(tiledBox(roomW, roomH, wallT, 9)), stone, { x: midX, y: floorY + roomH / 2, z: backZ - wallT / 2 })
  add(keepG(tiledBox(wallT, roomH, roomD, 9)), stone, { x: rightX + wallT / 2, y: floorY + roomH / 2, z: midZ })

  // Linke Wand mit zwei Fensteröffnungen, aus Quadern zusammengesetzt (wirft den Sonnenschatten)
  const wx = wallX - wallT / 2
  const winBottom = WINDOWS[0].y - WINDOWS[0].h / 2
  const winTop = WINDOWS[0].y + WINDOWS[0].h / 2
  const wallPiece = (y0, y1, z0, z1) =>
    add(keepG(tiledBox(wallT, y1 - y0, z1 - z0, 9)), stone, { x: wx, y: (y0 + y1) / 2, z: (z0 + z1) / 2 })
  wallPiece(floorY, winBottom, backZ, frontZ)
  wallPiece(winTop, ceilY, backZ, frontZ)
  const edges = [backZ, ...WINDOWS.flatMap((w) => [w.z - w.w / 2, w.z + w.w / 2]), frontZ]
  for (let i = 0; i < edges.length; i += 2) wallPiece(winBottom, winTop, edges[i], edges[i + 1])

  // Fensterrahmen (um die Öffnung herum, verdeckt kein Licht), Sprossen in der Wandmitte, Sims
  const frame = 0.28
  for (const w of WINDOWS) {
    const fx = wallX + 0.06
    add(keepG(tiledBox(0.16, frame, w.w + frame * 2, 3)), wood, { x: fx, y: w.y + w.h / 2 + frame / 2, z: w.z })
    add(keepG(tiledBox(0.16, w.h, frame, 3)), wood, { x: fx, y: w.y, z: w.z - w.w / 2 - frame / 2 })
    add(keepG(tiledBox(0.16, w.h, frame, 3)), wood, { x: fx, y: w.y, z: w.z + w.w / 2 + frame / 2 })
    add(keepG(tiledBox(0.9, 0.22, w.w + frame * 2.6, 3)), wood, { x: wallX + 0.3, y: w.y - w.h / 2 - 0.11, z: w.z })
    add(keepG(tiledBox(0.12, w.h, MULLION, 3)), wood, { x: wx, y: w.y, z: w.z })
    for (const s of [-1, 1]) {
      add(keepG(tiledBox(0.12, MULLION, w.w, 3)), wood, { x: wx, y: w.y + (s * w.h) / 6, z: w.z })
    }
  }

  // Helles Draußen hinter den Fenstern (leuchtet über Bloom)
  const outsideMat = keepM(
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.86, 0.66) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying vec2 vUv;
        void main() {
          float sky = mix(3.0, 9.0, smoothstep(0.2, 0.9, vUv.y));
          gl_FragColor = vec4(uColor * sky, 1.0);
        }`,
    }),
  )
  const outside = add(keepG(new THREE.PlaneGeometry(roomD, 24)), outsideMat, {
    x: wallX - wallT - 3,
    y: 9,
    z: midZ,
    cast: false,
    receive: false,
  })
  outside.rotation.y = Math.PI / 2

  // Deckenbalken und Pfosten
  for (let x = wallX + 3; x < rightX; x += 5) {
    add(keepG(tiledBox(0.9, 1.1, roomD, 6)), wood, { x, y: ceilY - 0.55, z: midZ })
  }
  add(keepG(tiledBox(roomW, 0.9, 0.8, 6)), wood, { x: midX, y: ceilY - 1.6, z: backZ + 0.4 })
  for (const x of [wallX + 0.6, rightX - 0.6]) {
    add(keepG(tiledBox(1.1, roomH, 1.1, 6)), wood, { x, y: floorY + roomH / 2, z: backZ + 0.55 })
  }

  // ---------- Tisch ----------
  const topGeo = keepG(new THREE.PlaneGeometry(TABLE.w, TABLE.d, 220, 150))
  topGeo.rotateX(-Math.PI / 2)
  add(topGeo, tableTop, { cast: false })
  add(keepG(tiledBox(TABLE.w, TABLE.thick, TABLE.d, 24)), tableSide, { y: -TABLE.thick / 2 - 0.02 })
  const legH = -floorY - TABLE.thick - 0.9
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(keepG(tiledBox(1.1, legH, 1.1, 6)), wood, {
        x: sx * (TABLE.w / 2 - 1.4),
        y: floorY + legH / 2,
        z: sz * (TABLE.d / 2 - 1.3),
      })
    }
  }
  for (const sz of [-1, 1]) {
    add(keepG(tiledBox(TABLE.w - 2.4, 0.9, 0.5, 6)), wood, { y: -TABLE.thick - 0.45, z: sz * (TABLE.d / 2 - 1.3) })
  }
  for (const sx of [-1, 1]) {
    add(keepG(tiledBox(0.5, 0.9, TABLE.d - 2.4, 6)), wood, { x: sx * (TABLE.w / 2 - 1.4), y: -TABLE.thick - 0.45 })
  }

  // Bänke an der Längsseite
  for (const sz of [-1, 1]) {
    add(keepG(tiledBox(18, 0.5, 3, 6)), wood, { y: floorY + 4.2, z: sz * (TABLE.d / 2 + 2.6) })
    for (const sx of [-1, 1]) {
      add(keepG(tiledBox(0.6, 4, 2.4, 6)), wood, { x: sx * 7.5, y: floorY + 2, z: sz * (TABLE.d / 2 + 2.6) })
    }
  }

  // ---------- Kerzen ----------
  const flameTex = flameTexture()
  const glowTex = glowTexture()
  const flameMat = keepM(
    new THREE.SpriteMaterial({
      map: flameTex,
      color: new THREE.Color(1.6, 1.3, 1.0),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  const glowMat = keepM(
    new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 }),
  )
  const waxMat = keepM(
    new THREE.MeshPhysicalMaterial({
      color: 0xe9dcbf,
      roughness: 0.48,
      sheen: 0.6,
      sheenColor: new THREE.Color(1, 0.75, 0.45),
      emissive: new THREE.Color(0xff8a30),
      emissiveIntensity: 0.06,
    }),
  )
  const wickMat = keepM(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 1 }))

  const plateGeo = keepG(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.72, 0),
        new THREE.Vector2(0.8, 0.06),
        new THREE.Vector2(0.78, 0.14),
        new THREE.Vector2(0.66, 0.1),
        new THREE.Vector2(0.3, 0.12),
        new THREE.Vector2(0.27, 0.36),
        new THREE.Vector2(0.33, 0.42),
        new THREE.Vector2(0.3, 0.46),
        new THREE.Vector2(0, 0.46),
      ],
      32,
    ),
  )
  const handleGeo = keepG(new THREE.TorusGeometry(0.22, 0.045, 8, 20))
  const lights = []
  const flames = []

  function candle({ x, y = 0, z, h, shadow = false, plate = true }) {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    g.rotation.y = rand(0, Math.PI * 2)
    if (plate) {
      const p = new THREE.Mesh(plateGeo, iron)
      p.castShadow = p.receiveShadow = true
      const handle = new THREE.Mesh(handleGeo, iron)
      handle.position.set(0.86, 0.08, 0)
      handle.rotation.x = Math.PI / 2
      handle.castShadow = true
      g.add(p, handle)
    }
    const base = plate ? 0.4 : 0
    // Wachs mit unregelmäßigem, heruntergebranntem Rand
    const r = 0.27
    const pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(r, 0),
      new THREE.Vector2(r * 1.02, h * 0.4),
      new THREE.Vector2(r * 0.98, h * 0.85),
      new THREE.Vector2(r * 0.95, h),
      new THREE.Vector2(r * 0.7, h - 0.04),
      new THREE.Vector2(0.03, h - 0.1),
      new THREE.Vector2(0, h - 0.1),
    ]
    const wax = new THREE.Mesh(keepG(new THREE.LatheGeometry(pts, 28)), waxMat)
    wax.position.y = base
    wax.castShadow = !shadow
    wax.receiveShadow = true
    // Wachstropfen
    for (let i = 0; i < 3; i++) {
      const drip = new THREE.Mesh(keepG(new THREE.CapsuleGeometry(0.05, rand(0.2, 0.6), 4, 8)), waxMat)
      const a = rand(0, Math.PI * 2)
      drip.position.set(Math.cos(a) * r, base + h - rand(0.3, 0.6), Math.sin(a) * r)
      g.add(drip)
    }
    const wick = new THREE.Mesh(keepG(new THREE.CylinderGeometry(0.012, 0.015, 0.16, 6)), wickMat)
    wick.position.y = base + h - 0.04
    const flame = new THREE.Sprite(flameMat)
    flame.scale.set(0.2, 0.5, 1)
    flame.position.y = base + h + 0.2
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(2.6, 2.6, 1)
    glow.position.y = base + h + 0.2
    const light = new THREE.PointLight(0xff9a48, 0, 0, 2)
    light.position.y = base + h + 0.35
    if (shadow) {
      light.castShadow = true
      light.shadow.mapSize.set(512, 512)
      light.shadow.bias = -0.002
      light.shadow.radius = 4
      light.shadow.camera.near = 0.3
      light.shadow.camera.far = 40
    }
    g.add(wax, wick, flame, glow, light)
    group.add(g)
    const seed = rand(0, 100)
    lights.push({ light, base: 22, seed })
    flames.push({ flame, glow, seed, h: 0.5 })
    return g
  }

  CANDLES.forEach((c) => candle(c))

  // Wandleuchter an der Rückwand
  for (const s of SCONCES) {
    const arm = new THREE.Mesh(keepG(tiledBox(0.2, 0.2, 1.4, 1)), iron)
    arm.position.set(s.x, s.y - 0.2, backZ + 0.7)
    arm.castShadow = true
    const plateMount = new THREE.Mesh(keepG(tiledBox(0.9, 1.4, 0.15, 1)), iron)
    plateMount.position.set(s.x, s.y, backZ + 0.08)
    group.add(arm, plateMount)
    candle({ x: s.x, y: s.y - 0.55, z: backZ + 1.4, h: 1.2 })
    lights[lights.length - 1].base = 30
  }

  // ---------- Bierkrug ----------
  const mug = new THREE.Group()
  const mugWood = lib.pbr('wood', { bumpScale: 1.6, repeat: [2, 0.6], color: 0xc9a27a })
  const mugBody = new THREE.Mesh(
    keepG(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0, 0.02),
          new THREE.Vector2(0.86, 0),
          new THREE.Vector2(0.92, 0.08),
          new THREE.Vector2(0.84, 2.0),
          new THREE.Vector2(0.88, 2.12),
          new THREE.Vector2(0.76, 2.14),
          new THREE.Vector2(0.72, 1.9),
          new THREE.Vector2(0, 1.9),
        ],
        40,
      ),
    ),
    mugWood,
  )
  mugBody.castShadow = mugBody.receiveShadow = true
  mug.add(mugBody)
  for (const [y, rr] of [
    [0.32, 0.9],
    [1.75, 0.86],
  ]) {
    const band = new THREE.Mesh(keepG(new THREE.TorusGeometry(rr, 0.055, 8, 40)), iron)
    band.rotation.x = Math.PI / 2
    band.position.y = y
    band.castShadow = true
    mug.add(band)
  }
  const handle = new THREE.Mesh(keepG(new THREE.TorusGeometry(0.55, 0.11, 10, 24, Math.PI)), mugWood)
  handle.rotation.z = -Math.PI / 2
  handle.position.set(0.86, 1.05, 0)
  handle.castShadow = true
  const foam = new THREE.Mesh(
    keepG(new THREE.SphereGeometry(0.78, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
    keepM(new THREE.MeshPhysicalMaterial({ color: 0xd8c39a, roughness: 0.85, sheen: 0.5, sheenColor: new THREE.Color(0xfff0d0) })),
  )
  foam.scale.y = 0.22
  foam.position.y = 2.0
  mug.add(handle, foam)
  mug.position.set(6.3, 0, -3.9)
  mug.rotation.y = -0.6
  group.add(mug)

  // ---------- Lichter ----------
  const sun = new THREE.DirectionalLight(SUN_COLOR, 5.5)
  const sunTarget = new THREE.Object3D()
  sunTarget.position.set(2, 0, 0.5)
  sun.target = sunTarget
  sun.position.copy(sunTarget.position).addScaledVector(SUN_DIR, -45)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 10, far: 90 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 3
  scene.add(sun, sunTarget)

  const hemi = new THREE.HemisphereLight(0x4a3424, 0x0c0705, 0.55)
  scene.add(hemi)

  // Kaminfeuer rechts außerhalb des Bildes
  const fire = new THREE.PointLight(0xff5a1e, 0, 0, 1.6)
  fire.position.set(rightX - 1.5, -2, 9)
  scene.add(fire)
  lights.push({ light: fire, base: 260, seed: 7, fire: true })

  const envTarget = buildEnvironment(renderer)
  scene.environment = envTarget.texture
  scene.environmentIntensity = 0.5

  let spook = 0 // 0..1, Kerzen flackern bei Spuk heftiger

  function update(t) {
    for (const l of lights) {
      const f = flicker(t * (l.fire ? 0.6 : 1), l.seed)
      const s = spook * (0.5 + 0.5 * Math.sin(t * 31 + l.seed))
      l.light.intensity = l.base * f * (1 - spook * 0.55 + s * 0.3)
    }
    for (const f of flames) {
      const k = flicker(t * 1.3, f.seed + 1)
      f.flame.scale.set(0.2 * (1.1 - (k - 0.8)), 0.5 * k * (1 - spook * 0.4), 1)
      f.flame.position.x = Math.sin(t * 3.1 + f.seed) * 0.015
      f.glow.material.opacity = 0.8 * k
    }
  }

  function dispose() {
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
    flameTex.dispose()
    glowTex.dispose()
    envTarget.dispose()
    scene.remove(group, sun, sunTarget, hemi, fire)
  }

  return {
    update,
    dispose,
    sun,
    setSpook: (v) => (spook = v),
    get spook() {
      return spook
    },
  }
}
