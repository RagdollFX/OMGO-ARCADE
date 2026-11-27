// Kleine 3D-Objekte: Futter (je Futtersorte), Spielball. In Voxel-Einheiten – der Aufrufer skaliert wie das Tier.
import * as THREE from 'three'
import { VoxelShape } from './voxel.js'
import { propMaterial } from './materials.js'

const PAL = {
  fish: '#7cc6ff', fishDark: '#3d8fd1', fin: '#bfe6ff', eye: '#141014', worm: '#ff9a8a', wormDark: '#e8705f',
  bubble: '#9ff0ff', bubbleHi: '#ffffff', berry: '#a873ff', berryHi: '#e0c8ff', leaf: '#5fbf6a',
  cookie: '#e8b062', cookieDark: '#c88a3c', choc: '#5a3520', gold: '#ffc547', goldHi: '#fff1b8',
  red: '#ff4d5e', white: '#ffffff', yellow: '#ffd23f',
}

const BUILDERS = {
  'fish-snack'(s) {
    s.ellipsoid(0, 0, 0, 1.6, 1.5, 3, (x, y) => (y < 0 ? 'fin' : 'fish'))
    s.box(-1, -1, -5, 0, 1, -4, 'fishDark')
    s.set(-1, 2, -5, 'fishDark').set(0, -2, -5, 'fishDark')
    s.set(1, 0, 1, 'eye').set(-2, 0, 1, 'eye')
  },
  'voxel-worm'(s) {
    const path = [[0, 0, -4], [0, 1, -2], [0, 1, 0], [0, 0, 2], [0, 1, 3]]
    path.forEach(([x, y, z], i) => s.box(x - 1, y, z, x, y + 1, z + 1, i % 2 ? 'wormDark' : 'worm'))
    s.set(-1, 2, 4, 'eye').set(0, 2, 4, 'eye')
  },
  'bubble-treat'(s) {
    s.ellipsoid(0, 0, 0, 2.6, 2.6, 2.6, (x, y, z, nx, ny) => (ny > 0.55 && nx > 0.1 ? 'bubbleHi' : 'bubble'))
  },
  'crystal-berry'(s) {
    s.ellipsoid(0, 0, 0, 2.2, 2.4, 2.2, (x, y, z) => ((x + y + z) % 3 === 0 ? 'berryHi' : 'berry'))
    s.box(-1, 2, -1, 0, 2, 0, 'leaf').set(1, 3, 0, 'leaf').set(-2, 3, -1, 'leaf')
  },
  'star-cookie'(s) {
    for (let x = -4; x <= 3; x++)
      for (let z = -4; z <= 3; z++) {
        const a = Math.atan2(z + 0.5, x + 0.5)
        const r = Math.hypot(x + 0.5, z + 0.5)
        const lim = 2.4 + 1.6 * Math.abs(Math.cos((a * 5) / 2))
        if (r <= lim) for (let y = 0; y < 2; y++) s.set(x, y, z, y === 1 && (x * 3 + z * 7) % 5 === 0 ? 'choc' : y ? 'cookie' : 'cookieDark')
      }
  },
  'golden-snack'(s) {
    s.ellipsoid(0, 0, 0, 1.6, 1.5, 3, (x, y) => (y > 0 ? 'goldHi' : 'gold'))
    s.box(-1, -1, -5, 0, 1, -4, 'gold')
    s.set(1, 0, 1, 'eye').set(-2, 0, 1, 'eye')
  },
  ball(s) {
    s.ellipsoid(0, 0, 0, 2.6, 2.6, 2.6, (x, y) => (Math.abs(y + 0.5) < 1 ? 'white' : y > 0 ? 'red' : 'yellow'))
  },
}

/** Futter- bzw. Spielzeug-Mesh. Unten auf y = 0 ausgerichtet, damit es auf dem Boden liegt. */
export function buildProp(id) {
  const fill = BUILDERS[id] ?? BUILDERS['fish-snack']
  const s = new VoxelShape()
  fill(s)
  const geo = s.build({ palette: PAL, jitter: 0.02 })
  geo.computeBoundingBox()
  const minY = geo.boundingBox.min.y
  geo.translate(0, -minY, 0)
  const special = id === 'golden-snack'
  const mat = propMaterial({ metal: special, transparent: id === 'bubble-treat' })
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  const g = new THREE.Group()
  g.add(m)
  if (special) {
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(4, 12, 8),
      new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
    )
    glow.position.y = 1.5
    g.add(glow)
  }
  return g
}
