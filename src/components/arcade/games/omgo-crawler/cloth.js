// OMGO CRAWLER: Stoffsimulation (Verlet, Distanz-Bedingungen in Kette, Scherung und Biegung).
//   Lumpen     Lendenschurz-Fetzen an den Gegnern, oben an Beckenpunkten fixiert, schwingen beim Laufen,
//              weichen den Oberschenkeln aus (Kugel-Kollision), fallen ab, wenn das Becken zerfetzt wird
//   Banner     zerschlissene Wandbanner, im Luftzug wehend; ein Axthieb zerschneidet die Fäden entlang der Klinge
// Gerendert mit PBR-Stoff (Albedo mit Webmuster und Flecken, Normal-Map, Rauheit) beidseitig, Alpha für Fransen.
import * as THREE from 'three'
import { TILE } from './config.js'
import { isWall } from './dungeon.js'
import { pbrTextures } from './pbr.js'
import { createRng } from './dungeon.js'

function clothTexture(kind, seed) {
  const rng = createRng(seed)
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const g = c.getContext('2d')
  const base = kind === 'banner' ? ['#5e0a10', '#4a080c', '#6e1218'] : ['#5a4836', '#4a3a2a', '#635040']
  for (let y = 0; y < 256; y += 2)
    for (let x = 0; x < 128; x += 2) {
      g.fillStyle = base[Math.floor(rng() * 3)]
      g.fillRect(x, y, 2, 2)
    }
  if (kind === 'banner') {
    // Emblem: Schädel mit Hörnern in Goldstickerei, Saum
    g.fillStyle = '#b08a2a'
    g.fillRect(0, 0, 128, 10)
    g.fillRect(6, 10, 4, 220)
    g.fillRect(118, 10, 4, 220)
    g.beginPath()
    g.arc(64, 96, 30, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#5e0a10'
    g.beginPath()
    g.arc(52, 92, 8, 0, Math.PI * 2)
    g.arc(76, 92, 8, 0, Math.PI * 2)
    g.fill()
    g.fillRect(56, 112, 4, 10)
    g.fillRect(68, 112, 4, 10)
    g.fillStyle = '#b08a2a'
    g.beginPath()
    g.moveTo(36, 80)
    g.lineTo(18, 46)
    g.lineTo(44, 70)
    g.moveTo(92, 80)
    g.lineTo(110, 46)
    g.lineTo(84, 70)
    g.fill()
  }
  // Flecken, Löcher, ausgefranster Rand unten
  for (let i = 0; i < 40; i++) {
    g.fillStyle = rng() < 0.5 ? 'rgba(20,6,6,0.35)' : 'rgba(80,0,6,0.45)'
    g.beginPath()
    g.arc(rng() * 128, rng() * 256, 3 + rng() * 14, 0, Math.PI * 2)
    g.fill()
  }
  g.globalCompositeOperation = 'destination-out'
  for (let x = 0; x < 128; x += 4) {
    const h = 10 + rng() * 40
    g.fillRect(x, 256 - h, 3 + rng() * 3, h)
  }
  for (let i = 0; i < 6; i++) {
    g.beginPath()
    g.arc(rng() * 128, 40 + rng() * 180, 2 + rng() * 6, 0, Math.PI * 2)
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

let sharedMats = null
function materials() {
  if (sharedMats) return sharedMats
  const detail = pbrTextures().fabric
  const make = (kind, seed) => {
    const map = clothTexture(kind, seed)
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.92, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 })
    // Webmuster aus dem fabric-Satz als Normal-/Rauheitsdetail
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tWeave = { value: detail }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tWeave;')
        .replace('#include <roughnessmap_fragment>', 'vec4 weave = texture2D(tWeave, vMapUv * vec2(6.0, 12.0));\nfloat roughnessFactor = clamp(0.8 + (weave.g - 0.5) * 0.3, 0.0, 1.0);')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec2 sl = (weave.ba * 2.0 - 1.0) * 1.6;
            vec3 q0 = dFdx(-vViewPosition); vec3 q1 = dFdy(-vViewPosition);
            vec2 st0 = dFdx(vMapUv * vec2(6.0, 12.0)); vec2 st1 = dFdy(vMapUv * vec2(6.0, 12.0));
            vec3 T = q1 * st0.x - q0 * st1.x; vec3 B = -q1 * st0.y + q0 * st1.y;
            float det = max(dot(T, T), dot(B, B));
            float sc = det == 0.0 ? 0.0 : inversesqrt(det);
            normal = normalize(normal + (T * sl.x + B * sl.y) * sc * 0.5);
          }`,
        )
    }
    return mat
  }
  sharedMats = { rag: make('rag', 3), banner: make('banner', 9) }
  return sharedMats
}

export function disposeClothMaterials() {
  if (!sharedMats) return
  for (const m of Object.values(sharedMats)) (m.map.dispose(), m.dispose())
  sharedMats = null
}

/**
 * Stück Stoff. cols × rows Partikel, Abstand spacing. pins: [[i, j]] fixierte Partikel (Anker kommen pro Frame).
 */
function createPatch(cols, rows, sx, sy, kind) {
  const n = cols * rows
  const x = new Float32Array(n * 3)
  const prev = new Float32Array(n * 3)
  const pinned = new Uint8Array(n)
  const links = []
  const id = (i, j) => j * cols + i
  const link = (a, b, rest) => links.push({ a, b, rest, alive: true })
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (i < cols - 1) link(id(i, j), id(i + 1, j), sx)
      if (j < rows - 1) link(id(i, j), id(i, j + 1), sy)
      if (i < cols - 1 && j < rows - 1) {
        link(id(i, j), id(i + 1, j + 1), Math.hypot(sx, sy))
        link(id(i + 1, j), id(i, j + 1), Math.hypot(sx, sy))
      }
      if (j < rows - 2) link(id(i, j), id(i, j + 2), sy * 2)
    }
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      uv[id(i, j) * 2] = i / (cols - 1)
      uv[id(i, j) * 2 + 1] = 1 - j / (rows - 1)
    }
  const index = []
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      index.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1))
    }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(index)
  const mesh = new THREE.Mesh(geo, materials()[kind])
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  return { cols, rows, sx, sy, x, prev, pinned, links, geo, mesh, index, id, spheres: [], anchors: null, asleep: false }
}

export function createCloth(scene, { getDungeon }) {
  const patches = []
  const GRAV = 9.81

  /** Lumpen am Becken: anchors(i) → THREE.Vector3 (Weltposition der fixierten Ecke i), pro Frame aufgerufen */
  function rag({ width = 0.26, length = 0.34, anchor, start }) {
    const cols = 5
    const rows = 7
    const p = createPatch(cols, rows, width / (cols - 1), length / (rows - 1), 'rag')
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = p.id(i, j) * 3
        const w = start(i / (cols - 1), (j / (rows - 1)) * length)
        p.x[k] = p.prev[k] = w.x
        p.x[k + 1] = p.prev[k + 1] = w.y
        p.x[k + 2] = p.prev[k + 2] = w.z
      }
    for (let i = 0; i < cols; i++) p.pinned[p.id(i, 0)] = 1
    p.anchor = anchor
    scene.add(p.mesh)
    patches.push(p)
    return p
  }

  /** Wandbanner an Zelle (x, y) mit Blick in Richtung (dx, dy) */
  function banner(cx, cy, dx, dy) {
    const cols = 9
    const rows = 15
    const width = 1.0
    const p = createPatch(cols, rows, width / (cols - 1), width / (cols - 1), 'banner')
    const wx = (cx + 0.5) * TILE + dx * (TILE / 2 - 0.08)
    const wz = (cy + 0.5) * TILE + dy * (TILE / 2 - 0.08)
    // entlang der Wand
    const ax = -dy
    const az = dx
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = p.id(i, j) * 3
        const s = (i / (cols - 1) - 0.5) * width
        p.x[k] = p.prev[k] = wx + ax * s - dx * 0.02 * j
        p.x[k + 1] = p.prev[k + 1] = 2.85 - j * p.sy
        p.x[k + 2] = p.prev[k + 2] = wz + az * s - dy * 0.02 * j
      }
    for (let i = 0; i < cols; i += 2) p.pinned[p.id(i, 0)] = 1
    p.wall = { nx: -dx, nz: -dy, d: -(-dx * wx + -dy * wz) }
    p.wind = Math.random() * 10
    scene.add(p.mesh)
    patches.push(p)
    return p
  }

  function release(p) {
    p.pinned.fill(0)
    p.anchor = null
    p.asleep = false
  }

  /** Axthieb durch den Stoff: Fäden nahe der Ebene (Punkt c, Normale n) im Umkreis r trennen */
  function cut(c, n, r) {
    let any = false
    for (const p of patches) {
      for (const l of p.links) {
        if (!l.alive) continue
        const a = l.a * 3
        const b = l.b * 3
        const sa = (p.x[a] - c.x) * n.x + (p.x[a + 1] - c.y) * n.y + (p.x[a + 2] - c.z) * n.z
        const sb = (p.x[b] - c.x) * n.x + (p.x[b + 1] - c.y) * n.y + (p.x[b + 2] - c.z) * n.z
        if (sa * sb > 0) continue
        const mx = (p.x[a] + p.x[b]) / 2 - c.x
        const my = (p.x[a + 1] + p.x[b + 1]) / 2 - c.y
        const mz = (p.x[a + 2] + p.x[b + 2]) / 2 - c.z
        if (mx * mx + my * my + mz * mz > r * r) continue
        l.alive = false
        any = true
        p.asleep = false
      }
      if (any) rebuildIndex(p)
    }
    return any
  }

  // Dreiecke entfernen, deren Kanten durchtrennt sind
  function rebuildIndex(p) {
    const dead = new Set()
    for (const l of p.links) if (!l.alive) dead.add(l.a < l.b ? `${l.a},${l.b}` : `${l.b},${l.a}`)
    const has = (a, b) => dead.has(a < b ? `${a},${b}` : `${b},${a}`)
    const idx = []
    for (let t = 0; t < p.index.length; t += 3) {
      const [a, b, c] = [p.index[t], p.index[t + 1], p.index[t + 2]]
      if (has(a, b) || has(b, c) || has(a, c)) continue
      idx.push(a, b, c)
    }
    p.geo.setIndex(idx)
  }

  const tmp = new THREE.Vector3()
  function update(dt, time) {
    if (dt <= 0) return
    const d = getDungeon()
    const sub = 2
    const h = dt / sub
    for (const p of patches) {
      if (p.asleep) continue
      const n = p.cols * p.rows
      for (let s = 0; s < sub; s++) {
        // Verlet-Integration mit Luftwiderstand und Luftzug
        const gust = p.wall ? Math.sin(time * 0.7 + p.wind) * 0.6 + Math.sin(time * 2.3 + p.wind * 2) * 0.25 : 0
        for (let i = 0; i < n; i++) {
          if (p.pinned[i]) continue
          const k = i * 3
          const vx = (p.x[k] - p.prev[k]) * 0.985
          const vy = (p.x[k + 1] - p.prev[k + 1]) * 0.985
          const vz = (p.x[k + 2] - p.prev[k + 2]) * 0.985
          p.prev[k] = p.x[k]
          p.prev[k + 1] = p.x[k + 1]
          p.prev[k + 2] = p.x[k + 2]
          p.x[k] += vx + (p.wall ? p.wall.nx * gust * 0.35 : 0) * h * h
          p.x[k + 1] += vy - GRAV * h * h
          p.x[k + 2] += vz + (p.wall ? p.wall.nz * gust * 0.35 : 0) * h * h
        }
        // Anker (ist der Stoff weit weg – z. B. Figur versetzt –, frisch aufhängen)
        if (p.anchor && s === 0) {
          p.anchor(0.5, tmp)
          const k0 = p.id(Math.floor(p.cols / 2), p.rows - 1) * 3
          if (Math.hypot(p.x[k0] - tmp.x, p.x[k0 + 1] - tmp.y, p.x[k0 + 2] - tmp.z) > 1.5) {
            for (let j = 0; j < p.rows; j++)
              for (let i = 0; i < p.cols; i++) {
                p.anchor(i / (p.cols - 1), tmp)
                const k = p.id(i, j) * 3
                p.x[k] = p.prev[k] = tmp.x
                p.x[k + 1] = p.prev[k + 1] = tmp.y - j * p.sy
                p.x[k + 2] = p.prev[k + 2] = tmp.z
              }
          }
        }
        if (p.anchor) {
          for (let i = 0; i < p.cols; i++) {
            const id = p.id(i, 0)
            if (!p.pinned[id]) continue
            p.anchor(i / (p.cols - 1), tmp)
            p.x[id * 3] = tmp.x
            p.x[id * 3 + 1] = tmp.y
            p.x[id * 3 + 2] = tmp.z
          }
        }
        // Bedingungen
        for (let it = 0; it < 4; it++) {
          for (const l of p.links) {
            if (!l.alive) continue
            const a = l.a * 3
            const b = l.b * 3
            const dx = p.x[b] - p.x[a]
            const dy = p.x[b + 1] - p.x[a + 1]
            const dz = p.x[b + 2] - p.x[a + 2]
            const len = Math.hypot(dx, dy, dz) || 1e-6
            const diff = (len - l.rest) / len
            const wa = p.pinned[l.a] ? 0 : 1
            const wb = p.pinned[l.b] ? 0 : 1
            const ws = wa + wb
            if (!ws) continue
            const k = (diff * 0.9) / ws
            p.x[a] += dx * k * wa
            p.x[a + 1] += dy * k * wa
            p.x[a + 2] += dz * k * wa
            p.x[b] -= dx * k * wb
            p.x[b + 1] -= dy * k * wb
            p.x[b + 2] -= dz * k * wb
          }
          // Kollision: Kugeln (Oberschenkel), Wand des Banners, Boden, Level
          for (let i = 0; i < n; i++) {
            if (p.pinned[i]) continue
            const k = i * 3
            for (const sp of p.spheres) {
              const dx = p.x[k] - sp.x
              const dy = p.x[k + 1] - sp.y
              const dz = p.x[k + 2] - sp.z
              const dd = Math.hypot(dx, dy, dz)
              if (dd < sp.r && dd > 1e-5) {
                const f = sp.r / dd
                p.x[k] = sp.x + dx * f
                p.x[k + 1] = sp.y + dy * f
                p.x[k + 2] = sp.z + dz * f
              }
            }
            if (p.wall) {
              const s = p.x[k] * p.wall.nx + p.x[k + 2] * p.wall.nz + p.wall.d
              if (s < 0.02) {
                p.x[k] += p.wall.nx * (0.02 - s)
                p.x[k + 2] += p.wall.nz * (0.02 - s)
              }
            }
            if (p.x[k + 1] < 0.01) {
              p.x[k + 1] = 0.01
              p.x[k] = p.prev[k] + (p.x[k] - p.prev[k]) * 0.3
              p.x[k + 2] = p.prev[k + 2] + (p.x[k + 2] - p.prev[k + 2]) * 0.3
            }
            if (d && !p.wall && isWall(d, Math.floor(p.x[k] / TILE), Math.floor(p.x[k + 2] / TILE))) {
              p.x[k] = p.prev[k]
              p.x[k + 2] = p.prev[k + 2]
            }
          }
        }
      }
      p.geo.attributes.position.array.set(p.x)
      p.geo.attributes.position.needsUpdate = true
      p.geo.computeVertexNormals()
      // Ruhe: lose Lumpen am Boden schlafen ein
      if (!p.anchor && !p.wall) {
        let mv = 0
        for (let i = 0; i < n * 3; i++) mv = Math.max(mv, Math.abs(p.x[i] - p.prev[i]))
        p.still = mv < 0.0005 ? (p.still ?? 0) + dt : 0
        if (p.still > 1) p.asleep = true
      }
    }
  }

  function remove(p) {
    p.mesh.removeFromParent()
    p.geo.dispose()
    const i = patches.indexOf(p)
    if (i >= 0) patches.splice(i, 1)
  }

  function clear() {
    for (const p of [...patches]) remove(p)
  }

  return { rag, banner, release, cut, update, remove, clear, patches }
}
