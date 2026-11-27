// Darstellung einer Strecke: Fahrbahn, Randstreifen, Curbs, Wände, Tunnel, Brücken mit Pfeilern,
// Voxel-Gelände, Wasser, Boost-Pads, Rampen, Item-Boxen und Deko je Thema.
// Wiederholte Objekte laufen über InstancedMesh (wenige Draw Calls); alles wird in dispose() freigegeben.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createRng, clamp, lerp, smooth } from '../shared/math.js'
import { roadTextures, blockTextures, billboardTexture, arrowTexture, itemBoxTexture } from './textures.js'
import { createWorldMaterials } from '../../omgo-warfare/client/render/worldMesh.js'
import { TEX_WORLD } from '../../omgo-warfare/client/render/textures.js'
import { MAT } from '../../omgo-warfare/shared/maps/builder.js'

const SURF_TINT = {
  asphalt: '#ffffff', neon: '#ffffff', bridge: '#c79a6b', dirt: '#b58a5a',
}
const OFF_COLOR = {
  grass: ['#5aa83a', '#4c9a33'], sand: ['#e0c088', '#d4b070'], gravel: ['#a5765a', '#8f6448'],
  sidewalk: ['#3a3b4a', '#2f303d'], crystal: ['#5a3a7a', '#3e2a5c'], mud: ['#5a4030', '#4a3426'],
  water: ['#2f8fd8', '#2a7fc0'], dirt: ['#9a7650', '#8a6a45'],
}
const SURF_NAMES = ['asphalt', 'bridge', 'neon', 'dirt', 'grass', 'sand', 'gravel', 'sidewalk', 'crystal', 'mud', 'water']

/** Einfache 2D-Rauschfunktion (Value Noise) für Gelände. */
function makeNoise(seed) {
  const rng = createRng(seed)
  const perm = new Float32Array(512)
  for (let i = 0; i < 512; i++) perm[i] = rng()
  const h = (x, y) => perm[((x * 73856093) ^ (y * 19349663)) & 511]
  const n = (x, y) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const fx = smooth(x - xi)
    const fy = smooth(y - yi)
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), fx), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), fx), fy)
  }
  return (x, y) => n(x, y) * 0.55 + n(x * 2.1, y * 2.1) * 0.3 + n(x * 4.3, y * 4.3) * 0.15
}

class Instancer {
  constructor() {
    this.lists = new Map()
  }
  add(key, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, rx = 0, rz = 0) {
    let l = this.lists.get(key)
    if (!l) this.lists.set(key, (l = { geo, mat, items: [] }))
    l.items.push([x, y, z, sx, sy, sz, ry, color, rx, rz])
  }
  build(parent, { shadow = {}, receive = true } = {}) {
    const out = {}
    const m4 = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const c = new THREE.Color()
    for (const [key, l] of this.lists) {
      if (!l.items.length) continue
      const mesh = new THREE.InstancedMesh(l.geo, l.mat, l.items.length)
      l.items.forEach(([x, y, z, sx, sy, sz, ry, color, rx, rz], i) => {
        e.set(rx, ry, rz)
        q.setFromEuler(e)
        p.set(x, y, z)
        s.set(sx, sy, sz)
        m4.compose(p, q, s)
        mesh.setMatrixAt(i, m4)
        if (color != null) mesh.setColorAt(i, c.set(color))
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.castShadow = !!shadow[key]
      mesh.receiveShadow = receive
      mesh.computeBoundingSphere()
      parent.add(mesh)
      out[key] = mesh
    }
    return out
  }
}

export function createTrackScene(track, { quality = 1 } = {}) {
  const def = track.def
  const theme = def.theme
  const group = new THREE.Group()
  group.name = `track-${track.id}`
  const disposables = []
  const keep = (x) => (disposables.push(x), x)
  const rng = createRng(track.id.length * 977 + 13)
  const noise = makeNoise(track.id.charCodeAt(0) * 31)
  const detail = quality
  const q = {}
  const box = keep(new THREE.BoxGeometry(1, 1, 1))
  const boxBottom = keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0))
  const inst = new Instancer()
  const animated = [] // { update(t, dt) }

  // ---------- Materialien ----------
  // The Warfare factory owns its cached texture sets. Only the material
  // instance belongs to this scene. Keep the two-metre world projection.
  const roadMat = keep(createWorldMaterials({}, { mat: [MAT.asphalt] })[MAT.asphalt])
  roadMat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 laneUv; varying vec2 vLane;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vLane = laneUv;')
    shader.fragmentShader = 'varying vec2 vLane;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float aa = max(.0002, fwidth(vLane.x));
      float edge = 1. - smoothstep(.003, .003 + aa, abs(min(vLane.x,1.-vLane.x)-.017));
      float dash = 1. - smoothstep(.0035, .0035 + aa, abs(vLane.x-.5));
      dash *= 1. - smoothstep(.22,.22 + fwidth(vLane.y),abs(fract(vLane.y)-.5));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82,.80,.72), edge*.90);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.90,.60,.17), dash*.90);
    `)
  }
  const roadMaterials = [roadMat]
  for (const [index, surface] of ['bridge', 'dirt'].entries()) {
    if (!track.paths.some(path => path.surf.includes(SURF_NAMES.indexOf(surface)))) {
      roadMaterials[index + 1] = roadMat
      continue
    }
    const maps = roadTextures(theme, track.id.length + surface.length, surface)
    Object.values(maps).forEach(keep)
    Object.values(maps).forEach(map => { map.channel = 1 })
    roadMaterials[index + 1] = keep(new THREE.MeshStandardMaterial({ ...maps, roughness: 0.94, normalScale: new THREE.Vector2(0.10, 0.10) }))
  }
  const offTex = blockTextures('#ffffff', { seed: 5, cells: 16, contrast: 0.23 })
  keep(offTex.map)
  keep(offTex.normalMap)
  offTex.map.repeat.set(1, 1)
  const offMat = keep(new THREE.MeshStandardMaterial({ map: offTex.map, normalMap: offTex.normalMap, normalScale: new THREE.Vector2(0.10, 0.10), vertexColors: true, roughness: 0.96 }))
  const terrTex = blockTextures('#ffffff', { seed: 9, cells: 12, contrast: 0.21, bumps: 0.85 })
  keep(terrTex.map)
  keep(terrTex.normalMap)
  const terrainMat = keep(new THREE.MeshStandardMaterial({ map: terrTex.map, normalMap: terrTex.normalMap, normalScale: new THREE.Vector2(0.13, 0.13), roughness: 0.94, vertexColors: true }))
  const plain = (color, o = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0, emissive: o.emissive ? new THREE.Color(o.emissive) : new THREE.Color(0), emissiveIntensity: o.ei ?? 1 }))
  const white = plain('#ffffff')
  // Voxel-Blocktextur für Wände, Felsen, Tunnel, Häuser (Farbe kommt je Instanz)
  const blockMat = keep(new THREE.MeshStandardMaterial({ map: terrTex.map, normalMap: terrTex.normalMap, normalScale: new THREE.Vector2(0.16, 0.16), roughness: 0.89 }))
  const glowWhite = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 2.1, 2.1) }))

  // ---------- Fahrbahn und Randstreifen ----------
  function ribbon(path, l0fn, l1fn, yOff, colorFn, uvScale, skip, surfaceGroups = false) {
    const pos = []
    const nor = []
    const uv = []
    const colr = []
    const idx = []
    const g = new THREE.BufferGeometry()
    const n = path.n
    const count = path.closed ? n + 1 : n
    const c = new THREE.Color()
    let vi = 0
    let prevOk = false
    // Dreiecke müssen von oben gesehen gegen den Uhrzeigersinn laufen (sonst werden sie weggeculled)
    const up = l1fn(0) > l0fn(0)
    for (let k = 0; k < count; k++) {
      const i = k % n
      const rx = -path.tz[i]
      const rz = path.tx[i]
      const l0 = l0fn(i)
      const l1 = l1fn(i)
      const y = path.y[i] + yOff
      pos.push(path.x[i] + rx * l0, y, path.z[i] + rz * l0, path.x[i] + rx * l1, y, path.z[i] + rz * l1)
      nor.push(0, 1, 0, 0, 1, 0)
      const v = (k === n ? path.length : path.s[i]) / uvScale
      uv.push(0, v, 1, v)
      c.set(colorFn(i, 0))
      colr.push(c.r, c.g, c.b)
      c.set(colorFn(i, 1))
      colr.push(c.r, c.g, c.b)
      const ok = !skip(i)
      if (k > 0 && ok && prevOk) {
        if (surfaceGroups) {
          const surf = SURF_NAMES[path.surf[(k - 1) % n]]
          const material = surf === 'bridge' ? 1 : surf === 'dirt' ? 2 : 0
          const last = g.groups.at(-1)
          if (last?.materialIndex === material) last.count += 6
          else g.addGroup(idx.length, 6, material)
        }
        if (up) idx.push(vi - 2, vi - 1, vi, vi - 1, vi + 1, vi)
        else idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1)
      }
      prevOk = ok
      vi += 2
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    const laneUv = new THREE.Float32BufferAttribute(uv, 2)
    if (surfaceGroups) {
      const asphaltUv = []
      for (let j = 0; j < pos.length; j += 3) asphaltUv.push(pos[j] / TEX_WORLD, pos[j + 2] / TEX_WORLD)
      g.setAttribute('uv', new THREE.Float32BufferAttribute(asphaltUv, 2))
      g.setAttribute('uv1', laneUv)
      g.setAttribute('laneUv', laneUv)
    } else g.setAttribute('uv', laneUv)
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return keep(g)
  }

  const isGap = (p) => (i) => p.gap[i] === 1
  for (const p of track.paths) {
    const roadGeo = ribbon(
      p,
      (i) => -p.hw[i],
      (i) => p.hw[i],
      0.03 + (p.kind === 'main' ? 0 : 0.012),
      (i) => SURF_TINT[SURF_NAMES[p.surf[i]]] ?? '#ffffff',
      8,
      isGap(p),
      true,
    )
    // Querkoordinate der Textur: u über die Fahrbahnbreite
    const road = new THREE.Mesh(roadGeo, roadMaterials)
    road.receiveShadow = true
    group.add(road)
    // Randstreifen links und rechts
    for (const side of [-1, 1]) {
      const offGeo = ribbon(
        p,
        (i) => side * p.hw[i],
        (i) => side * (p.hw[i] + p.mg[i]),
        0.015,
        (i, j) => {
          const cols = OFF_COLOR[SURF_NAMES[p.off[i]]] ?? OFF_COLOR.grass
          return cols[(i + j) % 2 === 0 ? 0 : 1]
        },
        4,
        (i) => p.gap[i] === 1 || p.mg[i] < 0.2,
      )
      const off = new THREE.Mesh(offGeo, offMat)
      off.receiveShadow = true
      group.add(off)
    }
  }

  // Start-/Ziellinie (Schachbrett)
  {
    const pt = track.pointAt(track.main, 0.5)
    const yaw = Math.atan2(pt.tx, pt.tz)
    const cells = Math.round(pt.hw * 2 / 1)
    for (let r = 0; r < 2; r++) {
      for (let cI = 0; cI < cells; cI++) {
        const lat = -pt.hw + (cI + 0.5) * (pt.hw * 2 / cells)
        const along = (r - 0.5) * 1
        const x = pt.x - pt.tz * lat + pt.tx * along
        const z = pt.z + pt.tx * lat + pt.tz * along
        inst.add('checker', box, white, x, pt.y + 0.045, z, pt.hw * 2 / cells, 0.02, 1, yaw, (r + cI) % 2 ? '#111111' : '#f4f4f4')
      }
    }
  }

  // ---------- Curbs, Wände, Tunnel, Pfeiler ----------
  const wallStyle = theme.wall
  const curbEvery = 2
  const isElsewhereRoad = (x, y, z, path) => {
    track.query(x, y + 1, z, q)
    return q.path !== path && !q.outside && Math.abs(q.groundY - y) < 3
  }
  for (const p of track.paths) {
    for (let i = 0; i < p.n; i += curbEvery) {
      const yaw = Math.atan2(p.tx[i], p.tz[i])
      const rx = -p.tz[i]
      const rz = p.tx[i]
      const y = p.y[i]
      if (p.gap[i]) continue
      // Curbs in Kurven (abwechselnd gefärbt), in der Stadt durchgehende Leuchtstreifen
      const curvy = Math.abs(p.curv[i]) > 1 / 70
      const upcomingCurve = p.curv[p.closed ? (i + 7) % p.n : Math.min(i + 7, p.n - 1)]
      for (const side of [-1, 1]) {
        const l = side * (p.hw[i] + 0.35)
        const x = p.x[i] + rx * l
        const z = p.z[i] + rz * l
        if (curvy || p.edge[i] === 1) {
          inst.add('curb', box, white, x, y + 0.06, z, 0.7, 0.14, 3.0, yaw, Math.floor(i / curbEvery) % 2 ? theme.road.curbA : theme.road.curbB)
        }
      }
      // Wände (nicht an Abgründen und nicht über einer anderen Fahrbahn)
      if (p.edge[i] === 0) {
        for (const side of [-1, 1]) {
          const l = side * (p.hw[i] + p.mg[i] + 0.6)
          const x = p.x[i] + rx * l
          const z = p.z[i] + rz * l
          if (isElsewhereRoad(x, y, z, p)) continue
          if (wallStyle.kind === 'hedge') {
            for (const rail of [0.52, 1.04]) inst.add('wall', box, blockMat, x, y + rail, z, 0.19, 0.19, 3.15, yaw, rail > 1 ? '#ae804c' : '#956b40')
            inst.add('fencePost', boxBottom, blockMat, x, y - 0.14, z, 0.29, 1.46, 0.30, yaw, '#835730')
            inst.add('fenceCap', box, white, x, y + 1.33, z, 0.31, 0.09, 0.32, yaw, '#c49a62')
          } else {
            // Felswand: unterschiedlich hohe Blöcke
            const exposure = smooth(clamp((noise(x * 0.022, z * 0.022) - 0.30) * 2.5, 0, 1))
            const hh = 0.95 + exposure * (3.5 + noise(x * 0.11, z * 0.11) * 6)
            inst.add('wall', boxBottom, blockMat, x + side * rx * 0.6, y - 1, z + side * rz * 0.6, 2.4, hh + 1, 3.2, yaw, noise(x * 0.3, z * 0.3) > 0.5 ? wallStyle.color : wallStyle.color2)
            for (const [fraction, tint] of [[0.36, '#ab6546'], [0.71, '#db9260']]) {
              inst.add('strata', box, blockMat, x + side * rx * 0.56, y + hh * fraction, z + side * rz * 0.56, 2.52, 0.22 + hh * 0.04, 3.14, yaw, tint)
            }
          }
          // Arrow board on the outside of the curve. Its face points at approaching karts.
          if (Math.abs(upcomingCurve) > 1 / 95 && !p.roof[i] && i % 12 === 0 && side === -Math.sign(upcomingCurve)) {
            const signY = y + 2.25
            const bx = x - side * rx * 0.92, bz = z - side * rz * 0.92
            inst.add('signPost', box, white, bx, signY - 0.8, bz, 0.14, 1.65, 0.14, yaw, '#60574b')
            inst.add('board', box, white, bx, signY, bz, 2.2, 1.38, 0.13, yaw, '#1a2023')
            for (let j = -2; j <= 2; j++) {
              const offset = Math.sign(upcomingCurve) * (Math.abs(j) * 0.24 - 0.27)
              inst.add('signInk', box, glowWhite, bx + Math.cos(yaw) * offset - p.tx[i] * 0.08, signY + j * 0.22, bz - Math.sin(yaw) * offset - p.tz[i] * 0.08, 0.57, 0.225, 0.035, yaw, '#ffc02b')
            }
          }
        }
      } else if (i % 6 === 0) {
        // Abgrund: niedrige Leitpfosten mit Reflektoren
        for (const side of [-1, 1]) {
          const l = side * (p.hw[i] + 0.25)
          inst.add('post', box, white, p.x[i] + rx * l, y + 0.35, p.z[i] + rz * l, 0.16, 0.7, 0.16, yaw, '#f4f1e8')
          inst.add('reflector', box, glowWhite, p.x[i] + rx * l, y + 0.6, p.z[i] + rz * l, 0.18, 0.12, 0.18, yaw, '#ff9a1e')
        }
      }
      // Tunnel: Seitenwände bis zum Dach, Dach, Lichter
      if (p.roof[i]) {
        const hw = p.hw[i] + p.mg[i] + 1
        for (const side of [-1, 1]) {
          const x = p.x[i] + rx * side * hw
          const z = p.z[i] + rz * side * hw
          inst.add('tunnel', boxBottom, blockMat, x, y - 0.5, z, 1.4, 7.5, 3.1, yaw, '#2a2b38')
        }
        inst.add('tunnel', box, blockMat, p.x[i], y + 7.4, p.z[i], hw * 2 + 1.4, 1.2, 3.1, yaw, '#24252f')
        if (i % 8 === 0) {
          const steel = '#67483b'
          inst.add('rib', box, blockMat, p.x[i], y + 6.76, p.z[i], hw * 2, 0.35, 0.46, yaw, steel)
          for (const side of [-1, 1]) {
            const l = (hw - 0.81) * side
            inst.add('rib', boxBottom, blockMat, p.x[i] + rx * l, y, p.z[i] + rz * l, 0.36, 6.76, 0.47, yaw, steel)
          }
          const tint = '#ffffff'
          inst.add('lamp', box, glowWhite, p.x[i], y + 6.52, p.z[i], hw * 1.4, 0.12, 0.42, yaw, tint)
        }
      }
      // Erhöhte Abschnitte: Fahrbahnunterseite und Pfeiler
      const ground = groundBelow(p, i)
      if (y - ground > 2 && !p.gap[i]) {
        inst.add('under', box, blockMat, p.x[i], y - 0.4, p.z[i], p.hw[i] * 2 + 0.6, 0.7, 3.1, yaw, '#7a6a5a')
        if (i % 12 === 0) {
          const h = y - ground
          for (const side of [-1, 1]) {
            const l = side * p.hw[i] * 0.6
            inst.add('pillar', boxBottom, blockMat, p.x[i] + rx * l, ground - 2, p.z[i] + rz * l, 1.2, h + 1.6, 1.2, yaw, '#8a7a68')
          }
        }
      }
    }
  }

  // Geländehöhe unter einem Fahrbahnstück (für Pfeiler): Brücken über Wasser/Abgrund, Stadt-Hochstraße
  function groundBelow(p, i) {
    if (p.edge[i] === 1 || p.gap[i]) return -40
    if (SURF_NAMES[p.surf[i]] === 'bridge') return theme.water ? theme.water.y - 2 : p.y[i] - 6
    return p.y[i]
  }

  // ---------- Boost-Pads ----------
  const arrowTex = keep(arrowTexture('#ffb21e', '#ff4fd8'))
  const padMat = keep(new THREE.MeshStandardMaterial({ map: arrowTex, emissive: '#ffffff', emissiveMap: arrowTex, emissiveIntensity: 1.4, roughness: 0.4 }))
  for (const pad of track.pads) {
    const g = keep(new THREE.PlaneGeometry(pad.width, pad.len))
    const m = new THREE.Mesh(g, padMat)
    m.rotation.order = 'YXZ'
    m.rotation.y = Math.atan2(pad.tx, pad.tz)
    m.rotation.x = -Math.PI / 2
    m.position.set(pad.x, pad.y + 0.06, pad.z)
    group.add(m)
  }
  animated.push({ update: (t) => (arrowTex.offset.y = -t * 1.6) })

  // ---------- Rampen ----------
  const rampMat = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.6 }))
  for (const r of track.ramps) {
    const g = new THREE.BufferGeometry()
    const w = r.width / 2
    const L = r.len
    const hgt = r.height
    // Keil: hinten flach, vorn hoch
    const v = [
      -w, 0, -L / 2, w, 0, -L / 2, w, hgt, L / 2, -w, hgt, L / 2, // Lauffläche
      -w, 0, L / 2, w, 0, L / 2, // unten vorn
    ]
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    g.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5])
    const cols = []
    for (let k = 0; k < 6; k++) {
      const c = new THREE.Color(k % 2 ? '#ffcf3a' : '#1d1f24')
      cols.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    g.computeVertexNormals()
    keep(g)
    const m = new THREE.Mesh(g, rampMat)
    m.position.set(r.x, r.y + 0.03, r.z)
    m.rotation.y = Math.atan2(r.tx, r.tz)
    m.castShadow = true
    m.receiveShadow = true
    group.add(m)
    // Pfeilmarkierung auf der Rampe
    const pg = keep(new THREE.PlaneGeometry(w * 1.2, L * 0.9))
    const pm = new THREE.Mesh(pg, padMat)
    pm.rotation.order = 'YXZ'
    pm.rotation.y = m.rotation.y
    pm.rotation.x = -Math.PI / 2 - Math.atan2(hgt, L)
    pm.position.set(r.x, r.y + hgt / 2 + 0.06, r.z)
    group.add(pm)
  }

  // ---------- Item-Boxen (dynamisch) ----------
  const boxTex = keep(itemBoxTexture())
  const boxMat = keep(new THREE.MeshPhysicalMaterial({ map: boxTex, emissive: '#ffffff', emissiveMap: boxTex, emissiveIntensity: 0.5, roughness: 0.22, metalness: 0.18, clearcoat: 1 }))
  const gem = (color, glow) => keep(new THREE.MeshPhysicalMaterial({ color, emissive: glow, emissiveIntensity: 0.65, roughness: 0.16, metalness: 0.32, clearcoat: 1, flatShading: true }))
  const halfWidth = 0.53, radius = halfWidth * Math.SQRT2
  const parts = [
    new THREE.BoxGeometry(halfWidth * 2, 0.48, halfWidth * 2),
    new THREE.CylinderGeometry(radius * 0.30, radius, 0.43, 4).rotateY(Math.PI / 4).translate(0, 0.455, 0),
    new THREE.ConeGeometry(radius, 0.66, 4).rotateX(Math.PI).rotateY(Math.PI / 4).translate(0, -0.57, 0),
  ]
  const boxGeo = keep(mergeGeometries(parts, true))
  parts.forEach(part => part.dispose())
  const itemBoxes = keep(new THREE.InstancedMesh(boxGeo, [boxMat, gem('#82f5ff', '#218aa6'), gem('#178bdf', '#1257c8')], track.boxes.length))
  itemBoxes.castShadow = true
  group.add(itemBoxes)
  const boxScale = track.boxes.map(() => 1)
  const m4 = new THREE.Matrix4()
  const qq = new THREE.Quaternion()
  const eu = new THREE.Euler()
  const pv = new THREE.Vector3()
  const sv = new THREE.Vector3()
  function updateBoxes(t, dt, states) {
    track.boxes.forEach((b, i) => {
      const active = states ? states[i]?.active !== false : true
      boxScale[i] = clamp(boxScale[i] + (active ? dt * 2.5 : -dt * 8), 0, 1)
      const s = smooth(boxScale[i])
      eu.set(0.06 * Math.sin(t + i), t * 1.3 + i * 0.7, 0.08)
      qq.setFromEuler(eu)
      pv.set(b.x, b.y + Math.sin(t * 2 + i) * 0.18, b.z)
      sv.set(s, s, s)
      itemBoxes.setMatrixAt(i, m4.compose(pv, qq, sv))
    })
    itemBoxes.instanceMatrix.needsUpdate = true
  }

  // ---------- Gelände ----------
  const b = track.bounds
  const WS = theme.worldScale ?? 1 // Maßstab der Welt (shared/tracks/index.js)
  const pad = 150 * WS
  // Geländeraster wächst mit der Welt (sonst vervielfacht sich die Zellenzahl)
  const cell = (detail >= 1 ? 2.5 : detail >= 0.7 ? 3.5 : 5) * Math.sqrt(WS) * 1.25
  const heightStep = detail >= 0.7 ? 0.5 : 1
  const x0 = Math.floor((b.minX - pad) / cell) * cell
  const z0 = Math.floor((b.minZ - pad) / cell) * cell
  const nx = Math.ceil((b.maxX - b.minX + pad * 2) / cell)
  const nz = Math.ceil((b.maxZ - b.minZ + pad * 2) / cell)
  const amp = theme.terrain.amplitude
  const river = (theme.scenery ?? []).find((s) => s.type === 'river')
  let riverInfo = null
  if (river) {
    const s = track.sAtT(river.t)
    const pt = track.pointAt(track.main, s)
    riverInfo = { x: pt.x, z: pt.z, dx: -pt.tz, dz: pt.tx, w: river.width / 2, len: river.length / 2, y: theme.water.y }
  }
  const inRiver = (x, z) => {
    if (!riverInfo) return 0
    const rx = x - riverInfo.x
    const rz = z - riverInfo.z
    const across = Math.abs(rx * riverInfo.dx + rz * riverInfo.dz)
    const side = rx * riverInfo.dz - rz * riverInfo.dx
    // Fluss verläuft quer zur Strecke: Breite = Abstand entlang der Fahrtrichtung
    const wob = Math.sin(across * 0.04) * 6
    return across < riverInfo.len && Math.abs(side + wob) < riverInfo.w ? 1 : 0
  }
  function terrainHeight(x, z) {
    track.query(x, 50, z, q)
    const dist = Math.max(0, Math.abs(q.lateral) - q.wall)
    const trackY = q.groundY
    let hill = (noise(x * 0.012, z * 0.012) - 0.35) * amp + noise(x * 0.05, z * 0.05) * 3
    const blend = smooth(clamp(dist / 40, 0, 1))
    let h = lerp(trackY - 0.4, Math.max(trackY - 0.4, hill + trackY * 0.5), blend)
    const surfName = SURF_NAMES[q.path.surf[q.idx]]
    if (surfName === 'bridge' && q.path.edge[q.idx] === 0 && dist < 30) h = Math.min(h, trackY - 6)
    if (q.edgeVoid && q.outside) h = -40
    if (inRiver(x, z)) h = (theme.water?.y ?? 0) - 1.6
    return { h, dist }
  }

  const cols = theme.terrain
  const cLow = new THREE.Color(cols.low)
  const cMid = new THREE.Color(cols.mid)
  const cHigh = new THREE.Color(cols.high)
  const cPeak = new THREE.Color(cols.peak)
  const cDirt = new THREE.Color(cols.dirt)
  const tmpC = new THREE.Color()
  // Quantized height, albedo and visibility for each terrain cell.
  const heights = new Float32Array(nx * nz)
  const colorsArr = new Uint32Array(nx * nz)
  const topVisible = new Uint8Array(nx * nz)
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const x = x0 + ix * cell + cell / 2
      const z = z0 + iz * cell + cell / 2
      const { h, dist } = terrainHeight(x, z)
      const hq = Math.floor(h / heightStep) * heightStep
      heights[iz * nx + ix] = hq
      // unter der Fahrbahn keine Oberseite (läge darunter, kostet nur Füllrate)
      if (dist <= 0 && Math.abs(q.lateral) + cell < q.wall) continue
      topVisible[iz * nx + ix] = 1
      const rel = clamp((hq + 10) / (amp * 1.4 + 20), 0, 1)
      tmpC.copy(cLow).lerp(cMid, noise(x * 0.08, z * 0.08))
      if (rel > 0.62) tmpC.lerp(cHigh, (rel - 0.62) * 3)
      if (rel > 0.85) tmpC.copy(cPeak)
      if (h < (theme.water?.y ?? -99) + 0.3) tmpC.copy(cDirt)
      tmpC.offsetHSL(0, 0, (noise(x * 0.5, z * 0.5) - 0.5) * 0.06)
      colorsArr[iz * nx + ix] = tmpC.getHex()
    }
  }
  buildTerrainChunks()

  /**
   * Gelände als zusammengeführte Geometrie in Blöcken (Frustum Culling je Block): je Zelle die Oberseite,
   * Seitenflächen nur dort, wo die Nachbarzelle tiefer liegt. Deutlich weniger Dreiecke als einzelne Würfel.
   */
  function buildTerrainChunks() {
    const CH = Math.ceil(90 / cell)
    const c = new THREE.Color()
    const n = new THREE.Vector3()
    const e1 = new THREE.Vector3()
    const e2 = new THREE.Vector3()
    for (let cz = 0; cz < nz; cz += CH) {
      for (let cx = 0; cx < nx; cx += CH) {
        const pos = []
        const nor = []
        const col = []
        const uv = []
        const indices = []
        const quad = (p, normal, color, uvs) => {
          // Reihenfolge so wählen, dass die Fläche nach "normal" zeigt
          e1.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2])
          e2.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])
          n.crossVectors(e1, e2)
          const order = n.dot(normal) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
          const base = pos.length / 3
          for (const k of order) indices.push(base + k)
          for (let k = 0; k < 4; k++) {
            pos.push(p[k][0], p[k][1], p[k][2])
            nor.push(normal.x, normal.y, normal.z)
            col.push(color.r, color.g, color.b)
            uv.push(uvs[k][0], uvs[k][1])
          }
        }
        const UP = new THREE.Vector3(0, 1, 0)
        const DIRS = [
          [1, 0, new THREE.Vector3(1, 0, 0)],
          [-1, 0, new THREE.Vector3(-1, 0, 0)],
          [0, 1, new THREE.Vector3(0, 0, 1)],
          [0, -1, new THREE.Vector3(0, 0, -1)],
        ]
        for (let iz = cz; iz < Math.min(nz, cz + CH); iz++) {
          for (let ix = cx; ix < Math.min(nx, cx + CH); ix++) {
            const i = iz * nx + ix
            const h = heights[i]
            const xa = x0 + ix * cell
            const za = z0 + iz * cell
            const xb = xa + cell
            const zb = za + cell
            c.setHex(colorsArr[i] || 0x777777)
            if (topVisible[i]) quad([[xa, h, za], [xb, h, za], [xb, h, zb], [xa, h, zb]], UP, c, [[0, 0], [1, 0], [1, 1], [0, 1]])
            // Seiten zu tieferen Nachbarn
            for (const [dx, dz, normal] of DIRS) {
              const jx = ix + dx
              const jz = iz + dz
              const hn = jx < 0 || jz < 0 || jx >= nx || jz >= nz ? h - 12 : heights[jz * nx + jx]
              if (hn >= h - 0.01) continue
              if (!topVisible[i] && hn > h - 1.5) continue
              const sideC = c.clone().multiplyScalar(0.78)
              let p
              if (dx === 1) p = [[xb, hn, za], [xb, hn, zb], [xb, h, zb], [xb, h, za]]
              else if (dx === -1) p = [[xa, hn, za], [xa, hn, zb], [xa, h, zb], [xa, h, za]]
              else if (dz === 1) p = [[xa, hn, zb], [xb, hn, zb], [xb, h, zb], [xa, h, zb]]
              else p = [[xa, hn, za], [xb, hn, za], [xb, h, za], [xa, h, za]]
              const v = (h - hn) / cell
              quad(p, normal, sideC, [[0, 0], [1, 0], [1, v], [0, v]])
            }
          }
        }
        if (!pos.length) continue
        const g = new THREE.BufferGeometry()
        g.setIndex(indices)
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
        g.computeBoundingSphere()
        keep(g)
        const m = new THREE.Mesh(g, terrainMat)
        m.receiveShadow = true
        group.add(m)
      }
    }
  }

  // ---------- Wasser ----------
  if (theme.water && riverInfo) {
    const wg = keep(new THREE.PlaneGeometry(riverInfo.w * 2 + 14, riverInfo.len * 2, 1, 1))
    const wn = blockTextures('#ffffff', { seed: 3, cells: 16, bumps: 1.2 })
    keep(wn.map)
    keep(wn.normalMap)
    wn.normalMap.repeat.set(4, 30)
    const waterMat = keep(new THREE.MeshPhysicalMaterial({ color: theme.water.color, roughness: 0.08, metalness: 0.1, normalMap: wn.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), transparent: true, opacity: 0.85, clearcoat: 1 }))
    const water = new THREE.Mesh(wg, waterMat)
    water.rotation.order = 'YXZ'
    water.rotation.y = Math.atan2(riverInfo.dx, riverInfo.dz)
    water.rotation.x = -Math.PI / 2
    water.position.set(riverInfo.x, riverInfo.y, riverInfo.z)
    water.receiveShadow = true
    group.add(water)
    animated.push({ update: (t) => (wn.normalMap.offset.y = t * 0.15) })
  }
  // Boden unter allem (verhindert Löcher am Horizont)
  {
    const gg = keep(new THREE.PlaneGeometry(3000, 3000))
    const gm = keep(new THREE.MeshStandardMaterial({ color: cols.low, roughness: 1 }))
    const g = new THREE.Mesh(gg, gm)
    g.rotation.x = -Math.PI / 2
    g.position.y = -8
    g.receiveShadow = false
    group.add(g)
  }

  // ---------- Deko ----------
  const freeSpot = (x, z, margin) => {
    track.query(x, 50, z, q)
    const dist = Math.abs(q.lateral) - q.wall
    if (dist < margin) return null
    const ix = clamp(Math.floor((x - x0) / cell), 0, nx - 1)
    const iz = clamp(Math.floor((z - z0) / cell), 0, nz - 1)
    const h = heights[iz * nx + ix]
    if (riverInfo && inRiver(x, z)) return null
    return { h, dist }
  }
  const randSpot = (margin, tries = 30) => {
    for (let k = 0; k < tries; k++) {
      const x = lerp(b.minX - pad * 0.8, b.maxX + pad * 0.8, rng())
      const z = lerp(b.minZ - pad * 0.8, b.maxZ + pad * 0.8, rng())
      const s = freeSpot(x, z, margin)
      if (s) return { x, z, ...s }
    }
    return null
  }
  const nearTrack = (t, side, dist) => {
    const pt = track.pointAt(track.main, track.sAtT(t))
    const l = side * (pt.hw + pt.mg + dist)
    return { x: pt.x - pt.tz * l, z: pt.z + pt.tx * l, yaw: Math.atan2(pt.tx, pt.tz), y: pt.y }
  }
  const decor = theme.decor ?? {}
  if (theme.id === 'valley') {
    const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24
      const x = cx + Math.cos(a) * ((b.maxX - b.minX) * 0.5 + 117)
      const z = cz + Math.sin(a) * ((b.maxZ - b.minZ) * 0.5 + 117)
      const h = 24 + 34 * noise(x * 0.016, z * 0.016) + 14 * Math.sin(a * 3)
      const width = 35 + rng() * 24
      for (let k = 0; k < 6; k++) {
        const w = width * (1 - k * 0.12)
        inst.add('ridge', boxBottom, blockMat, x + k * 0.8, -2 + k * h / 6, z, w, h / 6 + 0.08, w * 0.89, 0, ['#557652','#65815a','#71845e','#898b72','#9b9c89','#aeb29c'][k])
      }
    }
  }
  function tree(x, y, z, mature = false) {
    const birch = rng() < 0.29
    const h = mature ? 7.8 + rng() * 3.3 : 3.6 + rng() * 3.7
    const radius = mature ? 4.1 + rng() * 2.6 : 1.9 + rng() * 1.5
    const bark = birch ? '#ddcfab' : '#735032'
    const girth = mature ? 1.28 : 0.76
    inst.add('trunk', boxBottom, blockMat, x, y - 0.3, z, girth, h + 0.3, girth, 0, bark)
    if (mature) for (const s of [-1, 1]) {
      inst.add('trunk', boxBottom, blockMat, x + s * girth, y + h * 0.57, z, 2.3, 0.58, 0.60, 0, bark)
      inst.add('trunk', boxBottom, blockMat, x + s * 2.15, y + h * 0.57, z, 0.53, h * 0.48, 0.58, 0, bark)
    }
    for (let k = 0; k < 4; k++) {
      inst.add('bark', box, blockMat, x + (k % 2 ? 0.19 : -0.21), y + 0.6 + k * h * 0.20, z, 0.41, 0.12, girth + 0.03, 0, birch ? '#605e53' : '#8f6740')
    }
    const palette = birch ? ['#648e39', '#83ac43', '#afbd4d'] : ['#326637', '#50873b', '#75aa42']
    inst.add('leaves', box, blockMat, x, y + h + radius, z, radius * 1.55, radius * 1.6, radius * 1.5, 0, palette[1])
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4, d = radius * (0.5 + rng() * 0.48)
      const lx = x + Math.cos(a) * d, lz = z + Math.sin(a) * d
      const cy = y + h + rng() * radius * 0.8
      inst.add('leaves', box, blockMat, lx, cy, lz, radius * 1.16, radius * 0.95, radius * 1.25, 0, palette[k % 2])
      inst.add('leaves', box, blockMat, lx + 0.22, cy + radius * 0.54, lz, radius * 0.82, radius * 0.28, radius * 0.9, 0, palette[2])
      if (mature && detail >= 0.7) for (let sprig = 0; sprig < 3; sprig++) {
        const offset = a + sprig * 1.6
        const size = radius * (0.17 + rng() * 0.16)
        inst.add('leaves', box, blockMat, lx + Math.cos(offset) * radius * 0.61, cy + (rng() - 0.36) * radius, lz + Math.sin(offset) * radius * 0.62, size * 1.5, size, size * 1.4, 0, palette[(k + sprig) % 3])
      }
    }
  }
  for (let i = 0; i < Math.round((decor.trees ?? 0) * detail); i++) {
    const s = randSpot(5)
    if (s) tree(s.x, s.h, s.z)
  }
  // Dress the driving corridor first. Far scenery alone is barely visible from kart height.
  for (const path of track.paths) {
    for (let i = 0; i < path.n; i += detail < 0.7 ? 8 : 5) {
      if (path.gap[i] || path.edge[i] || path.roof[i]) continue
      const side = rng() < 0.5 ? -1 : 1
      const off = side * (path.hw[i] + path.mg[i] + 2.5 + rng() * 4)
      const x = path.x[i] - path.tz[i] * off, z = path.z[i] + path.tx[i] * off
      const spot = freeSpot(x, z, 2)
      if (!spot) continue
      const y = spot.h
      if (theme.id === 'valley') {
        if (rng() < 0.72 && spot.dist > 3) tree(x, y, z, true)
        if (path.mg[i] > 2 && SURF_NAMES[path.off[i]] === 'grass' && SURF_NAMES[path.surf[i]] !== 'bridge') {
          const verge = side * (path.hw[i] + 1.2 + rng() * (path.mg[i] - 2))
          for (let k = 0; k < 8 * detail; k++) {
            const along = (rng() - 0.5) * 2.5
            const lat = verge + (rng() - 0.5) * 0.8
            const xx = path.x[i] - path.tz[i] * lat + path.tx[i] * along
            const zz = path.z[i] + path.tx[i] * lat + path.tz[i] * along
            const blade = 0.22 + rng() * 0.28
            inst.add('grass', boxBottom, white, xx, path.y[i] - 0.04, zz, 0.09, blade, 0.12, 0, k % 3 ? '#6f9839' : '#9ca242')
            if (k % 3 === 0) inst.add('petal', box, white, xx, path.y[i] + blade, zz, 0.19, 0.11, 0.18, 0, k % 2 ? '#fff1c6' : '#eeb24e')
          }
        }
        for (let k = 0; k < 12 * detail; k++) {
          const bx = x + rng() * 2 - 1, bz = z + rng() * 2 - 1
          const h = 0.36 + rng() * 0.48
          inst.add('grass', boxBottom, white, bx, y - 0.1, bz, 0.11, h, 0.13, 0, k % 2 ? '#77a13e' : '#557c2b')
          if (k % 3 === 0) inst.add('petal', box, white, bx, y + h - 0.08, bz, 0.26, 0.15, 0.26, 0, k % 2 ? '#ffc747' : '#e58976')
        }
      } else {
        for (let k = 0; k < 4; k++) {
          const w = 0.45 + rng() * 1.1
          inst.add('rock', boxBottom, blockMat, x + rng() * 2 - 1, y - 0.22, z + rng() * 2 - 1, w, w * 0.6, w * 0.8, rng(), k % 2 ? '#b96a46' : '#db945e')
        }
      }
    }
  }
  // Blumen
  for (let i = 0; i < Math.round((decor.flowers ?? 0) * detail); i++) {
    const s = randSpot(1)
    if (!s) continue
    const c = ['#ff4f7a', '#ffe14d', '#ffffff', '#a07bff', '#ff9a1e'][Math.floor(rng() * 5)]
    inst.add('flower', box, white, s.x, Math.round(s.h) + 0.25, s.z, 0.35, 0.35, 0.35, 0, c)
  }
  // Felsen
  for (let i = 0; i < Math.round((decor.rocks ?? 0) * detail); i++) {
    const s = randSpot(2)
    if (!s) continue
    const r = 0.8 + rng() * 2.2
    const c = '#8a8f99'
    inst.add('rock', boxBottom, blockMat, s.x, Math.round(s.h) - 0.3, s.z, r * 1.4, r, r * 1.2, rng() * 3, c)
    inst.add('rock', boxBottom, blockMat, s.x + r * 0.18, s.h + r * 0.6, s.z, r * 1.02, r * 0.44, r * 0.85, 0.15, c)
  }
  // Kakteen
  for (let i = 0; i < Math.round((decor.cactus ?? 0) * detail); i++) {
    const s = randSpot(3)
    if (!s) continue
    const h = 2 + rng() * 2.5
    const y = Math.round(s.h)
    inst.add('cactus', boxBottom, white, s.x, y, s.z, 0.6, h, 0.6, 0, '#4f8a3a')
    inst.add('cactus', boxBottom, white, s.x + 0.6, y + h * 0.45, s.z, 0.5, h * 0.4, 0.5, 0, '#4f8a3a')
    inst.add('cactus', box, white, s.x + 0.36, y + h * 0.47, s.z, 0.61, 0.28, 0.42, 0, '#568d47')
    inst.add('cactus', box, white, s.x - 0.43, y + h * 0.38, s.z, 0.62, 0.26, 0.42, 0, '#467c3e')
    inst.add('cactus', boxBottom, white, s.x - 0.66, y + h * 0.38, s.z, 0.32, h * 0.26, 0.38, 0, '#679e53')
    inst.add('flower', box, white, s.x + 0.60, y + h * 0.85, s.z, 0.27, 0.17, 0.27, 0, '#e78767')
  }
  // Wolken
  for (let i = 0; i < (decor.clouds ?? 0); i++) {
    const x = lerp(b.minX - 300, b.maxX + 300, rng())
    const z = lerp(b.minZ - 300, b.maxZ + 300, rng())
    const y = 90 + rng() * 50
    for (let k = 0; k < 4; k++) {
      inst.add('cloud', box, white, x + (rng() - 0.5) * 30, y + rng() * 6, z + (rng() - 0.5) * 20, 14 + rng() * 16, 6 + rng() * 5, 10 + rng() * 12, 0, theme.dusk ? '#ffd8c0' : '#ffffff')
    }
  }

  // Thematische Elemente
  const windmills = []
  for (const sc of theme.scenery ?? []) {
    switch (sc.type) {
      case 'arch': {
        const pt = track.pointAt(track.main, 0.5)
        const yaw = Math.atan2(pt.tx, pt.tz)
        const w = pt.hw + pt.mg * 0.5 + 1.5
        for (const side of [-1, 1]) {
          const l = side * w
          inst.add('arch', boxBottom, white, pt.x - pt.tz * l, pt.y, pt.z + pt.tx * l, 1.4, 8, 1.4, yaw, '#e8e8e8')
          inst.add('arch', boxBottom, blockMat, pt.x - pt.tz * l, pt.y - 0.13, pt.z + pt.tx * l, 2.1, 0.64, 2.1, yaw, '#56616c')
          for (let j = 0; j < 6; j++) inst.add('arch', box, white, pt.x - pt.tz * l, pt.y + 0.6 + j * 1.22, pt.z + pt.tx * l, 1.49, 0.37, 1.49, yaw, '#26323d')
        }
        const bannerTex = keep(billboardTexture(`${sc.label}  ★  OMGO RACING  ★  ${sc.label}`, '#ff4fd8', '#ffcf3a', 5, 1024))
        const bm = keep(new THREE.MeshStandardMaterial({ map: bannerTex, emissive: '#ffffff', emissiveMap: bannerTex, emissiveIntensity: theme.night ? 1.2 : 0.35 }))
        const bg = keep(new THREE.BoxGeometry(w * 2 + 1.4, 2, 0.5))
        const banner = new THREE.Mesh(bg, [white, white, white, white, bm, bm])
        banner.position.set(pt.x, pt.y + 8.5, pt.z)
        banner.rotation.y = yaw
        banner.castShadow = true
        group.add(banner)
        break
      }
      case 'grandstand': {
        const p = nearTrack(sc.t, sc.side, sc.dist)
        for (let r = 0; r < 5; r++) {
          inst.add('stand', boxBottom, blockMat, p.x + Math.sin(p.yaw + Math.PI / 2) * sc.side * r * -1.2, p.y, p.z + Math.cos(p.yaw + Math.PI / 2) * sc.side * r * -1.2, 1.2, 0.6 + r * 0.9, 30, p.yaw, r % 2 ? '#3a5a8c' : '#d81e3b')
        }
        // Zuschauer (bunte Blöcke)
        for (let k = 0; k < 60 * detail; k++) {
          const r = Math.floor(rng() * 5)
          const a = (rng() - 0.5) * 28
          const ox = Math.sin(p.yaw) * a + Math.sin(p.yaw + Math.PI / 2) * sc.side * r * -1.2
          const oz = Math.cos(p.yaw) * a + Math.cos(p.yaw + Math.PI / 2) * sc.side * r * -1.2
          inst.add('fan', box, white, p.x + ox, p.y + 0.6 + r * 0.9 + 0.4, p.z + oz, 0.5, 0.8, 0.5, 0, ['#ffcf3a', '#3ef0ff', '#ff4fd8', '#7dff5a', '#ffffff'][Math.floor(rng() * 5)])
          inst.add('fan', box, white, p.x + ox, p.y + 1.58 + r * 0.9, p.z + oz, 0.37, 0.36, 0.37, 0, k % 3 ? '#d99c71' : '#8c614c')
        }
        break
      }
      case 'village': {
        for (let k = 0; k < sc.houses; k++) {
          const p = nearTrack(sc.t + (k - sc.houses / 2) * 0.12, sc.side, sc.dist + (k % 2) * 16 * WS)
          const s = freeSpot(p.x, p.z, 6)
          if (!s) continue
          const w = 6 + rng() * 3
          const d = 5 + rng() * 3
          const hh = 4 + rng() * 2
          const y = Math.round(s.h)
          const yaw = p.yaw + (rng() - 0.5) * 0.3
          inst.add('house', boxBottom, blockMat, p.x, y, p.z, w, hh, d, yaw, ['#f4ead2', '#e8d6b0', '#f2c9a0', '#dfe8f0'][k % 4])
          // Dach aus gestuften Blöcken
          const roofCol = ['#c0392b', '#8e5a3a', '#3a5a8c'][k % 3]
          for (let r = 0; r < 3; r++) inst.add('roof', boxBottom, white, p.x, y + hh + r * 0.8, p.z, w + 0.6 - r * (w / 3.2), 0.8, d + 0.6, yaw, roofCol)
          inst.add('window', box, glowWhite, p.x + Math.sin(yaw) * (d / 2 + 0.02), y + hh * 0.55, p.z + Math.cos(yaw) * (d / 2 + 0.02), 1.2, 1.2, 0.1, yaw, '#ffe9a8')
          for (const side of [-1, 1]) {
            const dx = side * w * 0.40
            inst.add('timber', box, blockMat, p.x + Math.cos(yaw) * dx, y + hh * 0.5, p.z - Math.sin(yaw) * dx, 0.22, hh, d + 0.1, yaw, '#725239')
          }
          inst.add('timber', box, blockMat, p.x, y + hh * 0.27, p.z, w + 0.14, 0.19, d + 0.13, yaw, '#926948')
          inst.add('chimney', boxBottom, blockMat, p.x + w * 0.19, y + hh, p.z + d * 0.23, 0.78, 3.1, 0.85, yaw, '#985c45')
        }
        break
      }
      case 'windmill': {
        const p = nearTrack(sc.t, sc.side, sc.dist)
        const s = freeSpot(p.x, p.z, 5)
        if (!s) break
        const y = Math.round(s.h)
        inst.add('mill', boxBottom, blockMat, p.x, y, p.z, 4, 12, 4, 0, '#efe6d2')
        inst.add('roof', boxBottom, white, p.x, y + 12, p.z, 4.6, 2, 4.6, 0, '#8e5a3a')
        const blades = new THREE.Group()
        blades.position.set(p.x + Math.sin(p.yaw) * 2.6, y + 11, p.z + Math.cos(p.yaw) * 2.6)
        blades.rotation.y = p.yaw
        const sail = [
          new THREE.BoxGeometry(0.22, 8.4, 0.24).translate(0, 4.2, 0),
          new THREE.BoxGeometry(0.13, 5.6, 0.18).translate(1.05, 5.6, 0),
        ]
        for (let rung = 0; rung < 9; rung++) {
          sail.push(new THREE.BoxGeometry(1.12, 0.27, 0.12).translate(0.51, 3.0 + rung * 0.64, 0.1))
        }
        const bladeGeo = keep(mergeGeometries(sail))
        sail.forEach(part => part.dispose())
        for (let k = 0; k < 4; k++) {
          const bl = new THREE.Mesh(bladeGeo, white)
          bl.rotation.z = (k * Math.PI) / 2
          bl.castShadow = true
          blades.add(bl)
        }
        group.add(blades)
        windmills.push(blades)
        break
      }
      case 'waterfall': {
        const p = nearTrack(sc.t, sc.side, sc.dist)
        const s = freeSpot(p.x, p.z, 10)
        if (!s) break
        const y = Math.round(s.h)
        const H = sc.height
        // Felswand
        for (let k = -3; k <= 3; k++) {
          const ox = Math.cos(p.yaw) * k * 4
          const oz = -Math.sin(p.yaw) * k * 4
          inst.add('rock', boxBottom, blockMat, p.x + ox, y - 1, p.z + oz, 4.2, H + 2 - Math.abs(k) * 3, 4, 0, k % 2 ? '#7c8a63' : '#6a7856')
        }
        const wfTex = blockTextures('#9fd8ff', { seed: 4, cells: 8, contrast: 0.35 })
        keep(wfTex.map)
        keep(wfTex.normalMap)
        wfTex.map.repeat.set(1, 3)
        const wfMat = keep(new THREE.MeshStandardMaterial({ map: wfTex.map, emissive: '#5fb8ff', emissiveIntensity: 0.25, transparent: true, opacity: 0.88, roughness: 0.2 }))
        const wf = new THREE.Mesh(keep(new THREE.PlaneGeometry(7, H)), wfMat)
        const toTrack = -sc.side
        wf.position.set(p.x + Math.sin(p.yaw + Math.PI / 2) * toTrack * -2.2, y + H / 2, p.z + Math.cos(p.yaw + Math.PI / 2) * toTrack * -2.2)
        wf.lookAt(nearTrack(sc.t, 0, 0).x, y + H / 2, nearTrack(sc.t, 0, 0).z)
        group.add(wf)
        animated.push({ update: (t) => (wfTex.map.offset.y = t * 1.2) })
        const pool = new THREE.Mesh(keep(new THREE.CircleGeometry(7, 12)), keep(new THREE.MeshPhysicalMaterial({ color: '#3f9fe0', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 })))
        pool.rotation.x = -Math.PI / 2
        pool.position.set(wf.position.x, y + 0.1, wf.position.z)
        group.add(pool)
        animated.push({ waterfall: { x: wf.position.x, y: y + 0.4, z: wf.position.z } })
        break
      }
      default:
    }
  }
  animated.push({ update: (t, dt) => windmills.forEach((w) => (w.rotation.z += dt * 0.8)) })

  const meshes = inst.build(group, {
    shadow: { wall: true, fencePost: true, board: true, trunk: true, leaves: true, house: true, roof: true, mill: true, rock: true, pillar: true, arch: true, stand: true, cactus: true, tunnel: true },
  })
  for (const m of Object.values(meshes)) disposables.push({ dispose: () => m.dispose() })
  if (meshes.cloud) {
    meshes.cloud.castShadow = false
    meshes.cloud.receiveShadow = false
  }

  const lights = []

  const waterfalls = animated.filter((a) => a.waterfall).map((a) => a.waterfall)

  return {
    group,
    waterfalls,
    update(t, dt, boxStates) {
      updateBoxes(t, dt, boxStates)
      for (const a of animated) a.update?.(t, dt)
    },
    dispose() {
      for (const d of disposables) d.dispose?.()
      for (const l of lights) l.dispose?.()
      group.removeFromParent()
    },
  }
}
