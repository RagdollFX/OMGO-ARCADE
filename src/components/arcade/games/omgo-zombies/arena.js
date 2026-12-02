// OMGO ZOMBIES: die Arena. Ein weitläufiger umzäunter Hof bei Nacht mit Absperrungen, Kisten,
// Wachturm und zehn Toren, durch die die Zombies hereinkommen.
//
// Die Spiellogik arbeitet auf einem Raster aus 1x1-Zellen (für Kollision und Wegfindung),
// three.js baut daraus die Szene.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  concreteTexture,
  asphaltTexture,
  hazardTexture,
  concreteBlockTexture,
  chainLinkTexture,
  crateTexture,
  biohazardTexture,
  windowsTexture,
  splatTexture,
} from './textures'

// ---------- Raster ----------
// Innenraum x ∈ [-HALF_W, HALF_W], z ∈ [-HALF_D, HALF_D]; um den Zaun liegt ein Rand, auf dem
// die Zombies erscheinen und zu den Toren laufen.
export const HALF_W = 34
export const HALF_D = 24
const MARGIN = 4
export const COLS = (HALF_W + MARGIN) * 2
export const ROWS = (HALF_D + MARGIN) * 2
const OX = HALF_W + MARGIN
const OZ = HALF_D + MARGIN

export const cellX = (x) => Math.floor(x + OX)
export const cellZ = (z) => Math.floor(z + OZ)
export const cellIndex = (ix, iz) => iz * COLS + ix
export const inGrid = (ix, iz) => ix >= 0 && iz >= 0 && ix < COLS && iz < ROWS
export const cellCenterX = (ix) => ix - OX + 0.5
export const cellCenterZ = (iz) => iz - OZ + 0.5

// Hindernisse in Weltkoordinaten (linke obere Ecke x/z, Breite w, Tiefe d).
// Abstände untereinander mindestens 2 Zellen, damit auch große Zombies (Tank, 1,44 breit) durchpassen.
const BARRIERS = [
  { x: -22, z: -13, w: 6, d: 1 },
  { x: 14, z: -17, w: 1, d: 6 },
  { x: -15, z: 7, w: 1, d: 6 },
  { x: 14, z: 12, w: 6, d: 1 },
  { x: -2, z: -4, w: 4, d: 1 },
  { x: -29, z: -2, w: 1, d: 5 },
  { x: 28, z: -2, w: 1, d: 5 },
  { x: -6, z: 15, w: 5, d: 1 },
  { x: 4, z: -20, w: 5, d: 1 },
  { x: 24, z: -10, w: 4, d: 1 },
  { x: -26, z: 16, w: 4, d: 1 },
  { x: 22, z: 3, w: 1, d: 4 },
  { x: -8, z: -18, w: 1, d: 4 },
]

const CRATES = [
  { x: -29, z: -21, w: 2, d: 2 },
  { x: 26, z: 18, w: 2, d: 2 },
  { x: 25, z: -21, w: 1, d: 1 },
  { x: 28, z: -19, w: 1, d: 1 },
  { x: -29, z: 19, w: 2, d: 1 },
  { x: 4, z: 19, w: 1, d: 1 },
  { x: -6, z: -22, w: 1, d: 1 },
  { x: -14, z: -6, w: 2, d: 2 },
  { x: 9, z: 3, w: 2, d: 1 },
  { x: -20, z: -21, w: 1, d: 2 },
  { x: 18, z: -4, w: 1, d: 1 },
  { x: -22, z: 2, w: 2, d: 2 },
  { x: 6, z: 9, w: 1, d: 1 },
]

export const START_BARRELS = [
  [-8.5, -8.5],
  [8.5, 6.5],
  [-22.5, 13.5],
  [20.5, -7.5],
  [0.5, -14.5],
  [-25.5, -8.5],
  [26.5, 8.5],
]

// Tore: Lücken im Zaun (Mitte und halbe Breite in Zellen entlang der Seite)
const GATES = [
  { side: 'north', at: -22, half: 2 },
  { side: 'north', at: 0, half: 2 },
  { side: 'north', at: 20, half: 2 },
  { side: 'south', at: -12, half: 2 },
  { side: 'south', at: 6, half: 2 },
  { side: 'south', at: 24, half: 2 },
  { side: 'west', at: -10, half: 2 },
  { side: 'west', at: 12, half: 2 },
  { side: 'east', at: -14, half: 2 },
  { side: 'east', at: 8, half: 2 },
]

// Erscheinungspunkte vor den Toren, außerhalb des Zauns
export const SPAWNS = GATES.map((g) => {
  const out = MARGIN - 1.5
  if (g.side === 'north') return { x: g.at, z: -HALF_D - out, side: g.side }
  if (g.side === 'south') return { x: g.at, z: HALF_D + out, side: g.side }
  if (g.side === 'west') return { x: -HALF_W - out, z: g.at, side: g.side }
  return { x: HALF_W + out, z: g.at, side: g.side }
})

// solid: 1 = Hindernis (blockiert alles), 2 = Zaun
export function createGrid() {
  const solid = new Uint8Array(COLS * ROWS)
  const mark = (x, z, w, d, value) => {
    for (let iz = cellZ(z); iz < cellZ(z) + d; iz++) {
      for (let ix = cellX(x); ix < cellX(x) + w; ix++) {
        if (inGrid(ix, iz)) solid[cellIndex(ix, iz)] = value
      }
    }
  }
  for (const b of BARRIERS) mark(b.x, b.z, b.w, b.d, 1)
  for (const c of CRATES) mark(c.x, c.z, c.w, c.d, 1)

  // Zaun als Ring von Zellen direkt außerhalb des Innenraums, Tore bleiben frei
  const isGate = (side, along) => GATES.some((g) => g.side === side && Math.abs(along - g.at) < g.half)
  for (let x = -HALF_W - 1; x < HALF_W + 1; x++) {
    if (!isGate('north', x + 0.5)) mark(x, -HALF_D - 1, 1, 1, 2)
    if (!isGate('south', x + 0.5)) mark(x, HALF_D, 1, 1, 2)
  }
  for (let z = -HALF_D; z < HALF_D; z++) {
    if (!isGate('west', z + 0.5)) mark(-HALF_W - 1, z, 1, 1, 2)
    if (!isGate('east', z + 0.5)) mark(HALF_W, z, 1, 1, 2)
  }
  return solid
}

// ---------- Szene ----------
export function buildArena(scene) {
  const disposables = []
  const keep = (...items) => {
    disposables.push(...items)
    return items[0]
  }
  const group = new THREE.Group()
  scene.add(group)

  const concrete = keep(concreteTexture())
  const asphalt = keep(asphaltTexture())
  const hazard = keep(hazardTexture())
  const blockTex = keep(concreteBlockTexture())
  const chain = keep(chainLinkTexture())
  const crateTex = keep(crateTexture())
  const bioTex = keep(biohazardTexture())
  const windows = keep(windowsTexture())
  const splat = keep(splatTexture())

  // Boden innen: Betonplatten (Textur = 4x4 Zellen)
  concrete.repeat.set((HALF_W * 2) / 4, (HALF_D * 2) / 4)
  const floorMat = keep(
    new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.82, metalness: 0.05, color: 0xb8b0d8 }),
  )
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(HALF_W * 2, HALF_D * 2)), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  group.add(floor)

  // Asphalt außen
  asphalt.repeat.set(60, 60)
  const outsideMat = keep(new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95, color: 0x8880a8 }))
  const outside = new THREE.Mesh(keep(new THREE.PlaneGeometry(320, 320)), outsideMat)
  outside.rotation.x = -Math.PI / 2
  outside.position.y = -0.01
  outside.receiveShadow = true
  group.add(outside)

  // Leuchtender Schleim als Deko auf dem Boden
  const slimeMat = keep(
    new THREE.MeshBasicMaterial({ map: splat, color: 0x4fc21e, transparent: true, opacity: 0.8, depthWrite: false }),
  )
  const slimeGeo = keep(new THREE.PlaneGeometry(1, 1))
  slimeGeo.rotateX(-Math.PI / 2)
  const slimeSpots = [
    [-12, 2, 2.2], [9, -3, 1.6], [3, 7, 1.8], [-6, -10, 1.4], [16, 5, 1.6], [-17, -6, 2], [6, -12, 1.5],
    [-27, 10, 2.4], [24, -15, 2], [11, 19, 1.7], [-18, -19, 1.9], [30, 14, 1.5], [-31, -14, 1.6], [19, 0, 1.4], [-4, 21, 2],
  ]
  for (const [x, z, s] of slimeSpots) {
    const spot = new THREE.Mesh(slimeGeo, slimeMat)
    spot.position.set(x, 0.012, z)
    spot.rotation.y = x * 1.7
    spot.scale.setScalar(s)
    group.add(spot)
  }

  // Absperrungen: unten Warnstreifen, oben schmaler Betonaufsatz
  const hazardMat = keep(new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.7, metalness: 0.05 }))
  const blockMat = keep(new THREE.MeshStandardMaterial({ map: blockTex, roughness: 0.9, color: 0x8e8aa6 }))
  for (const b of BARRIERS) {
    const long = Math.max(b.w, b.d)
    const base = keep(new THREE.BoxGeometry(b.w - 0.04, 0.62, b.d - 0.04))
    const tex = hazard.clone()
    tex.repeat.set(long / 1.2, 0.5)
    tex.needsUpdate = true
    keep(tex)
    const mat = keep(hazardMat.clone())
    mat.map = tex
    const mesh = new THREE.Mesh(base, [mat, mat, blockMat, blockMat, mat, mat])
    mesh.position.set(b.x + b.w / 2, 0.31, b.z + b.d / 2)
    mesh.castShadow = mesh.receiveShadow = true
    const top = new THREE.Mesh(
      keep(new THREE.BoxGeometry(b.w === long ? b.w - 0.1 : b.w * 0.5, 0.38, b.d === long ? b.d - 0.1 : b.d * 0.5)),
      blockMat,
    )
    top.position.set(mesh.position.x, 0.81, mesh.position.z)
    top.castShadow = top.receiveShadow = true
    group.add(mesh, top)
  }

  // Kisten
  const crateMat = keep(new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.75, metalness: 0.1 }))
  const crateGeo = keep(new RoundedBoxGeometry(0.96, 0.96, 0.96, 2, 0.04))
  for (const c of CRATES) {
    for (let x = 0; x < c.w; x++) {
      for (let z = 0; z < c.d; z++) {
        const levels = (c.w > 1 || c.d > 1) && (x + z) % 2 === 0 ? 2 : 1
        for (let y = 0; y < levels; y++) {
          const crate = new THREE.Mesh(crateGeo, crateMat)
          crate.position.set(c.x + x + 0.5, 0.48 + y * 0.96, c.z + z + 0.5)
          crate.rotation.y = ((x * 7 + z * 3 + y * 5) % 5) * 0.04 - 0.08
          crate.castShadow = crate.receiveShadow = true
          group.add(crate)
        }
      }
    }
  }

  // ---------- Zaun ----------
  const postMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a4e66, metalness: 0.8, roughness: 0.35 }))
  const postGeo = keep(new THREE.CylinderGeometry(0.07, 0.07, 3, 8))
  chain.repeat.set(1, 3)
  const fenceMat = keep(
    new THREE.MeshStandardMaterial({
      map: chain,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      metalness: 0.7,
      roughness: 0.4,
      color: 0x9aa0c8,
    }),
  )
  const wireMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a8fa8, metalness: 0.9, roughness: 0.3 }))
  const coilGeo = keep(new THREE.TorusGeometry(0.22, 0.018, 4, 14))
  const gateMat = hazardMat
  const lampMat = keep(new THREE.MeshBasicMaterial({ color: 0xff3b2a, toneMapped: false }))
  const lampGeo = keep(new THREE.SphereGeometry(0.12, 12, 8))
  const gateLamps = []

  const coils = []
  // Zaunstücke: von a bis b entlang einer Seite, Tore dazwischen
  function fenceRun(side, from, to) {
    const length = to - from
    if (length <= 0.01) return
    const horizontal = side === 'north' || side === 'south'
    const fixed = { north: -HALF_D - 0.5, south: HALF_D + 0.5, west: -HALF_W - 0.5, east: HALF_W + 0.5 }[side]
    const mid = (from + to) / 2
    const tex = chain.clone()
    tex.repeat.set(length / 1.0, 2.6)
    tex.needsUpdate = true
    keep(tex)
    const mat = keep(fenceMat.clone())
    mat.map = tex
    const panel = new THREE.Mesh(keep(new THREE.PlaneGeometry(length, 2.6)), mat)
    panel.position.set(horizontal ? mid : fixed, 1.3, horizontal ? fixed : mid)
    if (!horizontal) panel.rotation.y = Math.PI / 2
    panel.castShadow = true
    group.add(panel)
    for (let t = from; t <= to + 0.01; t += Math.max(1, length / Math.ceil(length / 3))) {
      const post = new THREE.Mesh(postGeo, postMat)
      post.position.set(horizontal ? t : fixed, 1.5, horizontal ? fixed : t)
      post.castShadow = true
      group.add(post)
    }
    for (let t = from + 0.2; t < to; t += 0.36) coils.push([horizontal ? t : fixed, horizontal ? fixed : t, horizontal])
  }

  for (const side of ['north', 'south', 'west', 'east']) {
    const horizontal = side === 'north' || side === 'south'
    const half = horizontal ? HALF_W + 1 : HALF_D
    const gates = GATES.filter((g) => g.side === side).sort((a, b) => a.at - b.at)
    let from = -half
    for (const g of gates) {
      const g0 = g.at - g.half
      const g1 = g.at + g.half
      fenceRun(side, from, g0)
      from = g1
      // Torpfosten mit Warnstreifen und rotem Blinklicht
      const fixed = { north: -HALF_D - 0.5, south: HALF_D + 0.5, west: -HALF_W - 0.5, east: HALF_W + 0.5 }[side]
      for (const t of [g0, g1]) {
        const pillar = new THREE.Mesh(keep(new THREE.BoxGeometry(0.4, 2.8, 0.4)), gateMat)
        pillar.position.set(horizontal ? t : fixed, 1.4, horizontal ? fixed : t)
        pillar.castShadow = true
        const lamp = new THREE.Mesh(lampGeo, lampMat)
        lamp.position.set(pillar.position.x, 2.95, pillar.position.z)
        gateLamps.push(lamp)
        group.add(pillar, lamp)
      }
    }
    fenceRun(side, from, half)
  }

  // Stacheldraht oben auf dem Zaun
  const wire = new THREE.InstancedMesh(coilGeo, wireMat, coils.length)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  coils.forEach(([x, z, horizontal], i) => {
    q.setFromEuler(new THREE.Euler(0, horizontal ? 0 : Math.PI / 2, 0))
    m.compose(new THREE.Vector3(x, 2.78, z), q, new THREE.Vector3(1, 1, 1))
    wire.setMatrixAt(i, m)
  })
  group.add(wire)

  // Warnschild am Nordzaun
  const sign = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(1.3, 1.3)),
    keep(new THREE.MeshStandardMaterial({ map: bioTex, roughness: 0.6, metalness: 0.3 })),
  )
  sign.position.set(-13, 1.6, -HALF_D - 0.45)
  const sign3 = sign.clone()
  sign3.position.set(14, 1.6, -HALF_D - 0.45)
  group.add(sign3)
  group.add(sign)
  const sign2 = sign.clone()
  sign2.position.set(HALF_W + 0.45, 1.6, 6)
  sign2.rotation.y = -Math.PI / 2
  group.add(sign2)

  // ---------- Wachturm (Nordwestecke, außerhalb) ----------
  const tower = new THREE.Group()
  const legGeo = keep(new THREE.BoxGeometry(0.22, 7, 0.22))
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new THREE.Mesh(legGeo, postMat)
    leg.position.set(x * 1.1, 3.5, z * 1.1)
    leg.castShadow = true
    tower.add(leg)
  }
  for (const y of [2, 4.5]) {
    for (const r of [0, Math.PI / 2]) {
      const brace = new THREE.Mesh(keep(new THREE.BoxGeometry(3.1, 0.1, 0.1)), postMat)
      brace.position.y = y
      brace.rotation.set(0, r, 0.6)
      tower.add(brace)
    }
  }
  const cabinMat = keep(new THREE.MeshStandardMaterial({ color: 0x2e2a44, roughness: 0.6, metalness: 0.4 }))
  const cabin = new THREE.Mesh(keep(new THREE.BoxGeometry(3, 1.8, 3)), cabinMat)
  cabin.position.y = 7.9
  cabin.castShadow = true
  const roof = new THREE.Mesh(keep(new THREE.ConeGeometry(2.5, 1, 4)), cabinMat)
  roof.position.y = 9.3
  roof.rotation.y = Math.PI / 4
  const windowMat = keep(new THREE.MeshBasicMaterial({ color: 0xffc547, toneMapped: false }))
  for (let i = 0; i < 6; i++) {
    const win = new THREE.Mesh(keep(new THREE.BoxGeometry(0.32, 0.32, 0.05)), windowMat)
    win.position.set(-0.85 + (i % 3) * 0.85, 8.1 + Math.floor(i / 3) * -0.45, 1.53)
    tower.add(win)
  }
  tower.add(cabin, roof)
  tower.position.set(-HALF_W - 2.6, 0, -HALF_D - 2.6)
  group.add(tower)

  // Suchscheinwerfer vom Turm
  const searchlight = new THREE.SpotLight(0xd8e6ff, 220, 90, 0.2, 0.6, 1.2)
  searchlight.position.set(tower.position.x, 8.4, tower.position.z)
  scene.add(searchlight, searchlight.target)

  // ---------- Häuser hinter dem Zaun ----------
  windows.repeat.set(2, 3)
  const houseMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x1d1830,
      roughness: 0.9,
      emissive: 0xffffff,
      emissiveMap: windows,
      emissiveIntensity: 1.6,
    }),
  )
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x15111f, roughness: 1 }))
  const houseRandom = (() => {
    let s = 3
    return () => (s = (s * 16807) % 2147483647) / 2147483647
  })()
  const houses = []
  for (let x = -HALF_W - 22; x < HALF_W + 22; x += 4 + houseRandom() * 3) houses.push([x, -HALF_D - 9 - houseRandom() * 8])
  for (let x = -HALF_W - 22; x < HALF_W + 22; x += 5 + houseRandom() * 3) houses.push([x, HALF_D + 11 + houseRandom() * 6])
  for (let z = -HALF_D - 3; z < HALF_D + 3; z += 5 + houseRandom() * 3) {
    houses.push([-HALF_W - 10 - houseRandom() * 6, z])
    houses.push([HALF_W + 10 + houseRandom() * 6, z])
  }
  for (const [x, z] of houses) {
    const w = 3 + houseRandom() * 3
    const h = 3 + houseRandom() * 7
    const geo = keep(new THREE.BoxGeometry(w, h, w))
    const house = new THREE.Mesh(geo, [houseMat, houseMat, roofMat, roofMat, houseMat, houseMat])
    house.position.set(x, h / 2, z)
    group.add(house)
  }

  // ---------- Licht ----------
  const hemi = new THREE.HemisphereLight(0x8f84ff, 0x2a1840, 1.6)
  scene.add(hemi)

  const moon = new THREE.DirectionalLight(0xa9b8ff, 1.9)
  moon.position.set(-12, 30, 10)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 })
  moon.shadow.bias = -0.0005
  moon.shadow.normalBias = 0.03
  // Der Schattenbereich folgt dem Spieler, sonst wäre die Auflösung auf dem großen Hof zu grob
  const MOON_OFFSET = moon.position.clone()
  scene.add(moon, moon.target)

  // Laternen mit warmem Licht in den Ecken und in der Mitte
  const lampPosts = [[HALF_W - 1.5, HALF_D - 1.5], [-HALF_W + 1.5, HALF_D - 1.5], [HALF_W - 1.5, -HALF_D + 1.5], [-3.5, 1.5]]
  const lights = [hemi, moon, searchlight]
  const bulbMat = keep(new THREE.MeshBasicMaterial({ color: 0xffb35c, toneMapped: false }))
  for (const [x, z] of lampPosts) {
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8)), postMat)
    pole.position.set(x, 2.1, z)
    pole.castShadow = true
    const bulb = new THREE.Mesh(keep(new THREE.BoxGeometry(0.5, 0.12, 0.3)), bulbMat)
    bulb.position.set(x, 4.2, z)
    const light = new THREE.PointLight(0xffa64d, 22, 12, 1.6)
    light.position.set(x, 3.9, z)
    group.add(pole, bulb)
    scene.add(light)
    lights.push(light)
  }

  return {
    update(time, focusX = 0, focusZ = 0) {
      // Scheinwerfer schwenkt über den Hof
      const t = time * 0.32
      searchlight.target.position.set(Math.sin(t) * HALF_W * 0.72, 0, Math.sin(t * 1.7) * HALF_D * 0.7)
      moon.target.position.set(focusX, 0, focusZ)
      moon.position.set(focusX + MOON_OFFSET.x, MOON_OFFSET.y, focusZ + MOON_OFFSET.z)
      const blink = Math.sin(time * 6) > 0
      lampMat.color.setHex(blink ? 0xff3b2a : 0x3a0a08)
      for (const lamp of gateLamps) lamp.scale.setScalar(blink ? 1.15 : 0.9)
    },
    dispose() {
      scene.remove(group, searchlight, searchlight.target, ...lights)
      disposables.forEach((d) => d.dispose())
      wire.dispose()
    },
  }
}
