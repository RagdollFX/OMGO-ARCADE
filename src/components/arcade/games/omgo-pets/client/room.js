// Gemütliches Voxel-Zimmer für den Pet Hub: Holzboden, zwei Wände mit Fenster, Regal und Bild, runder Teppich,
// Körbchen (Schlafplatz), Futternapf, Bauklötze, Pflanze und Stehlampe. Alles aus wenigen zusammengefassten
// Voxel-Meshes mit eingebackener AO (render/voxel.js).
import * as THREE from 'three'
import { VoxelShape } from '../render/voxel.js'
import { hashNoise } from '../render/models/parts.js'

export const ROOM = {
  size: 0.125, // Kantenlänge eines Zimmer-Voxels
  halfX: 3.5,
  halfZ: 2.75,
  wallH: 3.25,
  bed: { x: 2.05, z: -1.55 },
  bowl: { x: 2.45, z: 0.75 },
  home: { x: 0, z: 1.2 },
}

const PAL = {
  wood1: '#c98d5a', wood2: '#b97c4b', wood3: '#d69c68', woodDark: '#8a5a35',
  wall: '#f6dcc8', wall2: '#efcfb8', trim: '#fff4ea', base: '#d9a88a',
  sky: '#9ad7ff', skyHi: '#d8f1ff', cloud: '#ffffff', frame: '#fff8f0',
  rug1: '#ffb3c7', rug2: '#fff0e6', rug3: '#ff8fb0',
  bedRim: '#7fb8e6', bedRim2: '#a9d3f5', cushion: '#fff1c9', cushion2: '#ffe2a3',
  bowl: '#ff7a8a', bowl2: '#ffd1d8', bowlIn: '#ffeef1',
  blockR: '#ff6b6b', blockY: '#ffd23f', blockB: '#4f9dff', blockG: '#6fd38a', blockW: '#ffffff',
  pot: '#d9734e', pot2: '#b85a3a', leaf: '#5fbf6a', leaf2: '#3fa356', soil: '#6b4a32',
  lampPole: '#3b3550', lampShade: '#ffe9b3', shelf: '#a8744a',
  frameArt: '#ffffff', art1: '#ff9ac0', art2: '#7ae7ff', art3: '#ffd166',
}

function meshOf(shape, { origin = [0, 0, 0], emissive = false, rough = 0.85, shadow = true } = {}) {
  const geo = shape.build({ palette: PAL, size: ROOM.size, origin, jitter: 0.04 })
  const mat = emissive
    ? new THREE.MeshBasicMaterial({ vertexColors: true })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 })
  const m = new THREE.Mesh(geo, mat)
  m.receiveShadow = shadow
  m.castShadow = shadow && !emissive
  return m
}

/** Bodenhöhe an (x, z): im Körbchen liegt man auf dem Kissen, im Napf auf dessen Boden. */
export function floorAt(colliders, x, z) {
  for (const o of colliders) {
    if (!o.floor) continue
    if (Math.hypot((x - o.x) / (o.rx * o.inner), (z - o.z) / (o.rz * o.inner)) < 1) return o.floor
  }
  return 0
}

export function buildRoom() {
  const group = new THREE.Group()
  const nx = Math.round((ROOM.halfX * 2) / ROOM.size) // 56
  const nz = Math.round((ROOM.halfZ * 2) / ROOM.size) // 44
  const ny = Math.round(ROOM.wallH / ROOM.size)

  // ---------- Boden: Dielen ----------
  const floor = new VoxelShape()
  for (let x = 0; x < nx; x++)
    for (let z = 0; z < nz; z++) {
      const plank = Math.floor(z / 4)
      const seg = Math.floor((x + (plank % 3) * 7) / 14)
      const seam = (x + (plank % 3) * 7) % 14 === 0 || z % 4 === 0
      const v = hashNoise(plank, seg, 3)
      floor.set(x, -1, z, seam ? 'woodDark' : v < 0.33 ? 'wood1' : v < 0.66 ? 'wood2' : 'wood3')
    }
  const floorMesh = meshOf(floor, { origin: [nx / 2, 0, nz / 2] })
  floorMesh.castShadow = false
  group.add(floorMesh)

  // ---------- Wände ----------
  const walls = new VoxelShape()
  const winX0 = 22
  const winX1 = 37
  const winY0 = 9
  const winY1 = 20
  for (let y = 0; y < ny; y++) {
    for (let x = -1; x < nx; x++) {
      // Rückwand mit Fensteröffnung
      const inWin = x >= winX0 && x <= winX1 && y >= winY0 && y <= winY1
      if (inWin) continue
      const role = y < 2 ? 'base' : y === 7 ? 'trim' : y < 7 ? 'wall2' : 'wall'
      walls.set(x, y, -1, role)
    }
    for (let z = -1; z < nz; z++) {
      const role = y < 2 ? 'base' : y === 7 ? 'trim' : y < 7 ? 'wall2' : 'wall'
      walls.set(-1, y, z, role)
    }
  }
  // Fensterrahmen und Fensterbank
  for (let x = winX0 - 1; x <= winX1 + 1; x++) {
    walls.set(x, winY0 - 1, 0, 'frame').set(x, winY0 - 1, 1, 'frame')
    walls.set(x, winY1 + 1, -1, 'frame')
  }
  for (let y = winY0; y <= winY1; y++) {
    walls.set(winX0 - 1, y, -1, 'frame').set(winX1 + 1, y, -1, 'frame').set(Math.round((winX0 + winX1) / 2), y, -1, 'frame')
  }
  for (let x = winX0; x <= winX1; x++) walls.set(x, Math.round((winY0 + winY1) / 2), -1, 'frame')
  // Regal an der linken Wand mit Töpfchen
  for (let z = 10; z <= 20; z++) walls.set(0, 15, z, 'shelf').set(1, 15, z, 'shelf')
  walls.box(0, 16, 11, 1, 17, 12, 'pot').set(0, 18, 11, 'leaf').set(1, 18, 12, 'leaf').set(0, 19, 12, 'leaf2')
  walls.box(0, 16, 15, 1, 18, 16, 'blockB').box(0, 16, 18, 1, 16, 19, 'art3')
  // Bild an der Rückwand
  for (let x = 6; x <= 14; x++) for (let y = 11; y <= 17; y++) {
    const edge = x === 6 || x === 14 || y === 11 || y === 17
    walls.set(x, y, 0, edge ? 'frameArt' : y < 14 ? 'art2' : hashNoise(x, y, 1) < 0.3 ? 'art1' : 'art3')
  }
  const wallMesh = meshOf(walls, { origin: [nx / 2, 0, nz / 2] })
  group.add(wallMesh)

  // Himmel hinter dem Fenster (leuchtend)
  const sky = new VoxelShape()
  for (let x = winX0; x <= winX1; x++)
    for (let y = winY0; y <= winY1; y++) sky.set(x, y, -2, y > winY1 - 3 ? 'skyHi' : (x + y * 2) % 13 === 0 && y > winY0 + 3 ? 'cloud' : 'sky')
  group.add(meshOf(sky, { origin: [nx / 2, 0, nz / 2], emissive: true, shadow: false }))

  // ---------- Teppich ----------
  const rug = new VoxelShape()
  for (let x = -14; x < 14; x++)
    for (let z = -10; z < 10; z++) {
      const d = Math.hypot((x + 0.5) / 14, (z + 0.5) / 10)
      if (d > 1) continue
      rug.set(x, 0, z, d > 0.86 ? 'rug3' : Math.floor(d * 6) % 2 ? 'rug2' : 'rug1')
    }
  const rugMesh = meshOf(rug, { origin: [0, 0.6, 0] })
  rugMesh.scale.y = 0.35
  rugMesh.position.set(-0.3, 0, 0.2)
  rugMesh.castShadow = false
  group.add(rugMesh)

  // ---------- Körbchen ----------
  const bed = new VoxelShape()
  for (let x = -7; x < 7; x++)
    for (let z = -6; z < 6; z++) {
      const d = Math.hypot((x + 0.5) / 7, (z + 0.5) / 6)
      if (d > 1) continue
      if (d > 0.72) for (let y = 0; y < 3; y++) bed.set(x, y, z, y === 2 ? 'bedRim2' : 'bedRim')
      else bed.set(x, 0, z, (x + z) % 3 === 0 ? 'cushion2' : 'cushion')
    }
  const bedMesh = meshOf(bed, { origin: [0, 0, 0], rough: 0.95 })
  bedMesh.position.set(ROOM.bed.x, 0, ROOM.bed.z)
  group.add(bedMesh)

  // ---------- Futternapf ----------
  const bowl = new VoxelShape()
  for (let x = -4; x < 4; x++)
    for (let z = -4; z < 4; z++) {
      const d = Math.hypot((x + 0.5) / 4, (z + 0.5) / 4)
      if (d > 1) continue
      bowl.set(x, 0, z, d > 0.7 ? 'bowl' : 'bowlIn')
      if (d > 0.7) bowl.set(x, 1, z, 'bowl2')
    }
  const bowlMesh = meshOf(bowl, { rough: 0.4 })
  bowlMesh.scale.y = 0.6
  bowlMesh.position.set(ROOM.bowl.x, 0, ROOM.bowl.z)
  group.add(bowlMesh)

  // ---------- Bauklötze ----------
  const blocks = new VoxelShape()
  const cube = (x0, y0, z0, c) => blocks.box(x0, y0, z0, x0 + 2, y0 + 2, z0 + 2, (x, y, z) => ((x - x0) % 2 === 1 && (y - y0) % 2 === 1 && z === z0 + 2 ? 'blockW' : c))
  cube(0, 0, 0, 'blockR')
  cube(3, 0, 1, 'blockB')
  cube(1, 3, 0, 'blockY')
  cube(-1, 0, 4, 'blockG')
  const blockMesh = meshOf(blocks)
  blockMesh.position.set(-2.6, 0, 1.3)
  blockMesh.rotation.y = 0.4
  group.add(blockMesh)

  // ---------- Pflanze ----------
  const plant = new VoxelShape()
  plant.box(-2, 0, -2, 1, 3, 1, (x, y) => (y === 3 ? 'pot2' : 'pot'))
  plant.box(-1, 3, -1, 0, 3, 0, 'soil')
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4
    const h = 4 + (i % 7)
    plant.set(Math.round(Math.cos(a) * (1 + (i % 3))) - 1, h, Math.round(Math.sin(a) * (1 + (i % 3))) - 1, i % 2 ? 'leaf' : 'leaf2')
  }
  const plantMesh = meshOf(plant)
  plantMesh.position.set(-3.05, 0, -2.3)
  group.add(plantMesh)

  // ---------- Stehlampe ----------
  const lamp = new VoxelShape()
  lamp.box(-1, 0, -1, 0, 0, 0, 'lampPole')
  for (let y = 1; y < 16; y++) lamp.set(0, y, 0, 'lampPole')
  for (let y = 16; y < 20; y++) {
    const r = 1 + (19 - y) * 0.5
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (Math.hypot(x, z) <= r && Math.hypot(x, z) > r - 1.2) lamp.set(x, y, z, 'lampShade')
  }
  const lampMesh = meshOf(lamp)
  lampMesh.position.set(3.1, 0, -2.35)
  group.add(lampMesh)

  // ---------- Kollision: Grundflächen der Möbel (Ellipsen in der Bodenebene) ----------
  // solid: undurchdringlich (Tier läuft drumherum, Ball prallt ab)
  // ring:  Körbchen – der Rand ist fest, ins Innere kommt das Tier nur per Sprung; innen liegt es auf dem Kissen
  group.updateMatrixWorld(true)
  const footprint = (mesh, extra) => {
    const b = new THREE.Box3().setFromObject(mesh)
    return { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, rx: (b.max.x - b.min.x) / 2, rz: (b.max.z - b.min.z) / 2, h: b.max.y, ...extra }
  }
  const colliders = [
    footprint(bedMesh, { id: 'bed', kind: 'ring', inner: 0.72, floor: ROOM.size }),
    footprint(bowlMesh, { id: 'bowl', kind: 'solid', inner: 0.7, floor: ROOM.size * 0.6 }),
    footprint(blockMesh, { id: 'blocks', kind: 'solid' }),
    footprint(plantMesh, { id: 'plant', kind: 'solid' }),
    // Stehlampe: nur Fuß und Mast stehen im Weg, der Schirm hängt über dem Tier
    { id: 'lamp', kind: 'solid', x: 3.1 - ROOM.size / 2, z: -2.35 - ROOM.size / 2, rx: 0.14, rz: 0.14, h: 2.5 },
  ]

  return { group, colliders, lampPos: new THREE.Vector3(3.1, 2.25, -2.35), windowPos: new THREE.Vector3(((winX0 + winX1) / 2 - nx / 2) * ROOM.size, ((winY0 + winY1) / 2) * ROOM.size, -ROOM.halfZ) }
}
