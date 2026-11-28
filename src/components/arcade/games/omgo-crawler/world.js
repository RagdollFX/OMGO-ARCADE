// OMGO CRAWLER: baut aus dem Dungeon-Raster die Voxel-Welt.
//   • Mauer-, Boden- und Deckenkacheln als Voxel-Modelle, instanziert und in Chunks (4 × 4 Zellen) gruppiert –
//     jeder Chunk wird einzeln gecullt; Mauern mit Detailstufen (nah: Relief, fern: flach)
//   • Schatten der Mauern über einen unsichtbaren Proxy (eine einfache Geometrie fürs ganze Level) – die
//     Fackeln werfen echte Schatten, ohne die Voxel-Mauern sechsmal pro Licht zu zeichnen
//   • Deko nach Raumtyp und Lage: Fackeln, Fässer, Kisten, Säcke, Knochenhaufen, Schädel, Kerzen, Ketten, Käfige,
//     Fleischerhaken, Spinnennetze in Ecken, Leuchtpilze, Farne, Moos, Wurzeln, Banner (Stoff, cloth.js)
//   • Höllentor am Ausgang (Steinbogen mit Runen, Gitter fährt hoch, wenn es offen ist)
// Modelle werden einmal gemesht und über alle Ebenen geteilt (Bibliothek).
import * as THREE from 'three'
import { TILE, WALL_H } from './config.js'
import { FLOOR, createRng, isWall } from './dungeon.js'
import { meshVoxels } from './voxels.js'
import * as W from './models/world.js'

const CHUNK = 4
const LOD_NEAR = 15 // m: näher volle Mauer-Details, weiter weg die flache Variante

// ---------- Bibliothek ----------
const library = new Map()
function asset(key, build, scale) {
  let a = library.get(key)
  if (!a) {
    const model = build()
    a = { key, model, scale, set: model.meta?.set ?? 'stone', meta: model.meta ?? {}, geos: meshVoxels(model, scale) }
    library.set(key, a)
  }
  return a
}

export function disposeWorldLibrary() {
  for (const a of library.values()) for (const g of Object.values(a.geos)) g?.dispose()
  library.clear()
}

const ASSETS = {
  gallery: (windowed) => asset(windowed ? 'lancet' : 'gallery', () => W.gallery(windowed), W.LEVEL_VOXEL),
  rib: () => asset('rib', W.castleRib, W.LEVEL_VOXEL),
  runner: () => asset('runner', W.runner, W.LEVEL_VOXEL),
  chandelier: () => asset('chandelier', W.ironChandelier, W.LEVEL_VOXEL),
  tomb: () => asset('tomb', W.wallTomb, W.LEVEL_VOXEL),
  shield: () => asset('heraldry', W.heraldicPanel, W.LEVEL_VOXEL),
  wall: (v) => asset(`wall${v}`, () => W.wallFace(v), W.LEVEL_VOXEL),
  wallLo: (v) => asset(`wallLo${v}`, () => W.wallFace(v, true), W.LEVEL_VOXEL),
  floor: (v) => asset(`floor${v}`, () => W.floorTile(v), W.LEVEL_VOXEL),
  ceil: (v) => asset(`ceil${v}`, () => W.ceilingTile(v), W.LEVEL_VOXEL),
  torch: () => asset('torch', W.torchBracket, W.PROP_VOXEL),
  barrel: (v) => asset(`barrel${v}`, () => W.barrel(v), W.PROP_VOXEL),
  crate: (v) => asset(`crate${v}`, () => W.crate(v), W.PROP_VOXEL),
  sack: (v) => asset(`sack${v}`, () => W.sack(v), W.PROP_VOXEL),
  bones: (v) => asset(`bones${v}`, () => W.bonePile(v), W.PROP_VOXEL),
  skull: () => asset('skull', W.skull, W.PROP_VOXEL),
  candles: (v) => asset(`candles${v}`, () => W.candles(v), W.PROP_VOXEL),
  chain: (v) => asset(`chain${v}`, () => W.chain(24 + v * 14), W.PROP_VOXEL),
  cage: () => asset('cage', W.cage, W.PROP_VOXEL),
  hook: () => asset('hook', W.meatHook, W.PROP_VOXEL),
  cobweb: () => asset('cobweb', W.cobweb, W.PROP_VOXEL),
  mushrooms: (v) => asset(`mush${v}`, () => W.mushrooms(v), W.PROP_VOXEL),
  fern: (v) => asset(`fern${v}`, () => W.fern(v), W.PROP_VOXEL),
  moss: (v) => asset(`moss${v}`, () => W.moss(v), W.PROP_VOXEL),
  roots: (v) => asset(`roots${v}`, () => W.roots(v), W.PROP_VOXEL),
  gate: () => asset('gate', W.gate, W.PROP_VOXEL),
  bars: () => asset('bars', W.gateBars, W.PROP_VOXEL),
}
export { ASSETS }

/** Alle Modelle vorab bauen (Ladebildschirm); onProgress(0..1) */
export async function preloadWorld(onProgress) {
  const jobs = [
    ...[0, 1, 2, 3].flatMap((v) => [() => ASSETS.wall(v), () => ASSETS.wallLo(v), () => ASSETS.floor(v)]),
    () => ASSETS.ceil(0),
    () => ASSETS.ceil(1),
    ...[0, 1, 2].flatMap((v) => [() => ASSETS.barrel(v), () => ASSETS.crate(v), () => ASSETS.mushrooms(v), () => ASSETS.fern(v), () => ASSETS.moss(v), () => ASSETS.roots(v), () => ASSETS.candles(v), () => ASSETS.chain(v), () => ASSETS.bones(v), () => ASSETS.sack(v)]),
    ASSETS.torch, ASSETS.skull, ASSETS.cage, ASSETS.hook, ASSETS.cobweb, ASSETS.gate, ASSETS.bars,
  ]
  for (let i = 0; i < jobs.length; i++) {
    jobs[i]()
    onProgress?.((i + 1) / jobs.length)
    if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0))
  }
}

export function buildWorld(d, mats, { cloth, seed = 1 } = {}) {
  const rng = createRng(seed * 31 + d.floor * 7)
  const group = new THREE.Group()
  const instances = new Map() // key|chunk → { asset, matrices[] }
  const dummy = new THREE.Object3D()
  const obstacles = []
  const flames = [] // Weltpositionen von Flammen (Fackeln, Kerzen): Licht, Glut, Nebel-Halos
  const windows = []
  const nearbyWindows = []
  const glows = [] // Leuchtpilze (Partikel, schwaches Licht)
  const critterSpots = { floor: [], ceiling: [], wall: [] }

  function place(a, x, y, z, rotY = 0, scale = 1, extra = null, lod = null) {
    const cx = Math.floor(x / TILE / CHUNK)
    const cz = Math.floor(z / TILE / CHUNK)
    const k = `${a.key}|${cx},${cz}`
    let e = instances.get(k)
    if (!e) instances.set(k, (e = { asset: a, matrices: [], chunk: `${cx},${cz}`, lod }))
    dummy.position.set(x, y, z)
    dummy.rotation.set(extra?.rx ?? 0, rotY, extra?.rz ?? 0)
    dummy.scale.setScalar(scale)
    dummy.updateMatrix()
    e.matrices.push(dummy.matrix.clone())
  }

  const floorAt = (x, y) => !isWall(d, x, y)
  const inRoom = (x, y) => d.rooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]

  // Schatten-Proxy (Wandflächen als Vierecke, nur für die Schattenkarten)
  const proxyPos = []
  function shadowQuad(bx, bz, ax, az) {
    const h = TILE / 2
    const p = [[bx - ax * h, 0, bz - az * h], [bx + ax * h, 0, bz + az * h], [bx + ax * h, WALL_H, bz + az * h], [bx - ax * h, WALL_H, bz - az * h]]
    for (const i of [0, 1, 2, 0, 2, 3]) proxyPos.push(...p[i])
  }

  // ---------- Kacheln ----------
  for (let y = 0; y < d.h; y++)
    for (let x = 0; x < d.w; x++) {
      if (d.grid[y * d.w + x] !== FLOOR) continue
      const fv = rng() < 0.12 ? 1 : rng() < 0.15 ? 2 : rng() < 0.08 ? 3 : 0
      const rot = Math.floor(rng() * 4) * (Math.PI / 2)
      // um die Zellmitte drehen
      const cxw = (x + 0.5) * TILE
      const czw = (y + 0.5) * TILE
      const ox = -Math.cos(rot) * (TILE / 2) - Math.sin(rot) * (TILE / 2)
      const oz = Math.sin(rot) * (TILE / 2) - Math.cos(rot) * (TILE / 2)
      place(ASSETS.floor(fv), cxw + ox, 0, czw + oz, rot)
      place(ASSETS.ceil(rng() < 0.18 ? 1 : 0), cxw + ox, WALL_H, czw + oz, rot)
      if (!inRoom(x,y)) {
        const northSouth = isWall(d,x-1,y) && isWall(d,x+1,y)
        const eastWest = isWall(d,x,y-1) && isWall(d,x,y+1)
        if (northSouth || eastWest) place(ASSETS.runner(),cxw,-0.050,czw,eastWest ? Math.PI/2 : 0)
      }
      for (const [dx, dy] of DIRS) {
        if (!isWall(d, x + dx, y + dy)) continue
        const theta = Math.atan2(-dx, -dy)
        const ax = Math.cos(theta)
        const az = -Math.sin(theta)
        const bx = cxw + dx * (TILE / 2)
        const bz = czw + dy * (TILE / 2)
        const wv = rng() < 0.22 ? 1 : rng() < 0.18 ? 2 : rng() < 0.08 ? 3 : 0
        place(ASSETS.wall(wv), bx - ax * (TILE / 2), 0, bz - az * (TILE / 2), theta, 1, null, 'hi')
        place(ASSETS.wallLo(wv), bx - ax * (TILE / 2), 0, bz - az * (TILE / 2), theta, 1, null, 'lo')
        const along = dx ? y : x
        const windowed = (along + Math.abs(dx ? x : y)) % 3 === 0
        place(ASSETS.gallery(windowed), bx - ax * TILE / 2, WALL_H / 2, bz - az * TILE / 2, theta)
        place(ASSETS.rib(), bx - ax * 1.07, 0, bz - az * 1.07, theta)
        if (windowed) {
          let depth = 1
          while (depth < 5 && floorAt(x - depth * dx, y - depth * dy)) depth++
          windows.push({ x: bx, z: bz, nx: -dx, nz: -dy, reach: depth * TILE })
        } else if (along % 3 === 0 && !d.torches.some(t => t.x === x && t.y === y && t.dx === dx && t.dy === dy)) {
          place(ASSETS.shield(), bx - dx * 0.075, 1.35, bz - dy * 0.075, theta)
        }
        // Schatten-Proxy: Wandfläche als einfaches Viereck
        shadowQuad(bx, bz, ax, az)
        critterSpots.wall.push({ x: bx - dx * 0.05, z: bz - dy * 0.05, nx: -dx, nz: -dy })
      }
      critterSpots.floor.push({ x: cxw, z: czw })
      if (inRoom(x, y)) critterSpots.ceiling.push({ x: cxw, z: czw })
    }

  // ---------- Fackeln ----------
  for (const t of d.torches) {
    const cxw = (t.x + 0.5) * TILE
    const czw = (t.y + 0.5) * TILE
    const theta = Math.atan2(-t.dx, -t.dy)
    const wx = cxw + t.dx * (TILE / 2 - 0.02)
    const wz = czw + t.dy * (TILE / 2 - 0.02)
    place(ASSETS.torch(), wx, 1.55, wz, theta)
    const a = ASSETS.torch()
    const f = a.meta.flame
    const local = new THREE.Vector3((f[0] - a.model.origin[0]) * a.scale, (f[1] - a.model.origin[1]) * a.scale + 1.55, (f[2] - a.model.origin[2]) * a.scale)
    local.applyAxisAngle(new THREE.Vector3(0, 1, 0), theta)
    flames.push({ x: wx + local.x, y: local.y, z: wz + local.z, kind: 'torch', phase: rng() * 10 })
  }

  // ---------- Deko in Räumen ----------
  const used = new Set()
  const wallSpots = (r) => {
    const list = []
    for (let x = r.x; x < r.x + r.w; x++) {
      if (isWall(d, x, r.y - 1)) list.push({ x, y: r.y, dx: 0, dy: -1 })
      if (isWall(d, x, r.y + r.h)) list.push({ x, y: r.y + r.h - 1, dx: 0, dy: 1 })
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      if (isWall(d, r.x - 1, y)) list.push({ x: r.x, y, dx: -1, dy: 0 })
      if (isWall(d, r.x + r.w, y)) list.push({ x: r.x + r.w - 1, y, dx: 1, dy: 0 })
    }
    return list.filter((s) => floorAt(s.x, s.y))
  }
  const spotWorld = (s, inset, along) => {
    const cxw = (s.x + 0.5) * TILE + s.dx * (TILE / 2 - inset)
    const czw = (s.y + 0.5) * TILE + s.dy * (TILE / 2 - inset)
    return [cxw + -s.dy * along, czw + s.dx * along]
  }
  const exitKey = `${d.exit.x},${d.exit.y}`
  const startRoom = d.rooms[0]
  let banners = 0
  for (const r of d.rooms) {
    const spots = wallSpots(r).filter((s) => `${s.x},${s.y}` !== exitKey)
    const isStart = r === startRoom
    const big = r.w * r.h > 40
    const take = () => {
      for (let n = 0; n < 12 && spots.length; n++) {
        const i = Math.floor(rng() * spots.length)
        const s = spots[i]
        const k = `${s.x},${s.y},${s.dx},${s.dy}`
        if (used.has(k)) continue
        used.add(k)
        return s
      }
      return null
    }
    if (big || isStart) {
      const x=(r.x+r.w/2)*TILE, z=(r.y+r.h/2)*TILE
      place(ASSETS.chandelier(),x,WALL_H,z)
      flames.push({ x,y:WALL_H-1.68,z,kind:'candle',phase:rng()*10 })
    }
    // A wall tomb and a pair of votive candles give each chamber a focal point.
    if (isStart || big || rng() < 0.55) {
      const s = take()
      if (s) {
        const [x,z] = spotWorld(s,0.04,0)
        const yaw = Math.atan2(-s.dx,-s.dy)
        place(ASSETS.tomb(), x,0,z,yaw)
        for (const along of [-0.55,0,0.55]) {
          const [cx,cz] = spotWorld(s,0.42,along)
          obstacles.push({ x:cx,z:cz,r:0.38 })
        }
        for (const along of [-0.83,0.83]) {
          const [cx,cz] = spotWorld(s,0.32,along)
          const candles = ASSETS.candles(0)
          place(candles,cx,0.69,cz,yaw,0.65)
          flames.push({ x:cx,y:0.93,z:cz,kind:'candle',phase:rng()*10 })
        }
      }
    }
    // Fass-/Kistengruppe
    if (rng() < 0.7) {
      const s = take()
      if (s) {
        const n = 1 + Math.floor(rng() * 3)
        for (let i = 0; i < n; i++) {
          const [x, z] = spotWorld(s, 0.45 + (i === 2 ? 0.55 : 0), (i - 0.5) * 0.62)
          const kind = rng()
          if (kind < 0.45) {
            place(ASSETS.barrel(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
            obstacles.push({ x, z, r: 0.32 })
          } else if (kind < 0.8) {
            place(ASSETS.crate(Math.floor(rng() * 3)), x, 0, z, rng() * 0.4 - 0.2 + Math.atan2(s.dx, s.dy))
            obstacles.push({ x, z, r: 0.38 })
          } else place(ASSETS.sack(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
        }
      }
    }
    // Knochenhaufen und Schädel
    if (!isStart && rng() < 0.65) {
      const s = take()
      if (s) {
        const [x, z] = spotWorld(s, 0.7, (rng() - 0.5) * 1.2)
        place(ASSETS.bones(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
      }
    }
    for (let i = 0; i < 1 + Math.floor(rng() * 3); i++) {
      const x = (r.x + rng() * r.w) * TILE
      const z = (r.y + rng() * r.h) * TILE
      if (floorAt(Math.floor(x / TILE), Math.floor(z / TILE))) place(ASSETS.skull(), x, 0, z, rng() * 6.28, 1, { rz: rng() < 0.3 ? 1.4 : 0 })
    }
    // Kerzen
    if (rng() < 0.6) {
      const s = take()
      if (s) {
        const [x, z] = spotWorld(s, 0.3, (rng() - 0.5) * 1.4)
        const v = Math.floor(rng() * 3)
        const a = ASSETS.candles(v)
        const rot = rng() * 6.28
        place(a, x, 0, z, rot)
        for (const f of a.meta.flames) {
          const lp = new THREE.Vector3((f[0] - a.model.origin[0]) * a.scale, (f[1] - a.model.origin[1]) * a.scale, (f[2] - a.model.origin[2]) * a.scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot)
          flames.push({ x: x + lp.x, y: lp.y, z: z + lp.z, kind: 'candle', phase: rng() * 10 })
        }
      }
    }
    // Pflanzen: Pilze, Farne, Moos an feuchten Wänden
    for (let i = 0; i < 1 + Math.floor(rng() * 3); i++) {
      const s = take()
      if (!s) break
      const [x, z] = spotWorld(s, 0.35 + rng() * 0.3, (rng() - 0.5) * 1.6)
      const kind = rng()
      if (kind < 0.4) {
        place(ASSETS.mushrooms(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
        glows.push({ x, y: 0.3, z })
      } else if (kind < 0.7) place(ASSETS.fern(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
      else place(ASSETS.moss(Math.floor(rng() * 3)), x, 0, z, rng() * 6.28)
    }
    // Spinnennetze in Raumecken (unter der Decke)
    for (const [cx, cy, sx, sy] of [
      [r.x, r.y, -1, -1],
      [r.x + r.w - 1, r.y, 1, -1],
      [r.x, r.y + r.h - 1, -1, 1],
      [r.x + r.w - 1, r.y + r.h - 1, 1, 1],
    ]) {
      if (rng() > 0.55 || !isWall(d, cx + sx, cy) || !isWall(d, cx, cy + sy)) continue
      const x = (cx + 0.5) * TILE + sx * (TILE / 2 - 0.02)
      const z = (cy + 0.5) * TILE + sy * (TILE / 2 - 0.02)
      // Netz spannt sich von der Ecke in den Raum (Modell: Ecke im Ursprung, Ausdehnung +x/+z)
      const rot = sx < 0 ? (sy < 0 ? 0 : Math.PI / 2) : sy < 0 ? -Math.PI / 2 : Math.PI
      place(ASSETS.cobweb(), x, WALL_H - 0.02, z, rot)
    }
    // Von der Decke: Ketten, Wurzeln, Fleischerhaken
    for (let i = 0; i < (big ? 4 : 2); i++) {
      const x = (r.x + 0.5 + rng() * (r.w - 1)) * TILE
      const z = (r.y + 0.5 + rng() * (r.h - 1)) * TILE
      if (!floorAt(Math.floor(x / TILE), Math.floor(z / TILE))) continue
      const kind = rng()
      if (kind < 0.35) place(ASSETS.chain(Math.floor(rng() * 3)), x, WALL_H, z, rng() * 6.28)
      else if (kind < 0.7) place(ASSETS.roots(Math.floor(rng() * 3)), x, WALL_H, z, rng() * 6.28)
      else if (!isStart && kind < 0.85) place(ASSETS.hook(), x, WALL_H, z, rng() * 6.28)
    }
    // Käfig in großen Räumen
    if (big && !isStart && rng() < 0.45) {
      const s = take()
      if (s) {
        const [x, z] = spotWorld(s, 0.65, 0)
        place(ASSETS.cage(), x, 0, z, rng() * 6.28)
        obstacles.push({ x, z, r: 0.45 })
      }
    }
    // Banner (Stoff) an einer freien Wand
    if (cloth && banners < 6 && rng() < 0.5) {
      const s = take()
      if (s) {
        cloth.banner(s.x, s.y, s.dx, s.dy)
        banners++
      }
    }
  }

  // ---------- Höllentor ----------
  const ex = (d.exit.x + 0.5) * TILE
  const ez = (d.exit.y + 0.5) * TILE
  // Ausrichtung: zur offensten Seite
  let gateRot = 0
  let best = -1
  for (const [dx, dy] of DIRS) {
    let n = 0
    for (let k = 1; k < 4; k++) if (floorAt(d.exit.x + dx * k, d.exit.y + dy * k)) n++
    if (n > best) (best = n), (gateRot = Math.atan2(dx, dy))
  }
  const gateGroup = new THREE.Group()
  gateGroup.position.set(ex, 0, ez)
  gateGroup.rotation.y = gateRot
  group.add(gateGroup)
  const addMeshes = (parent, a) => {
    for (const [kind, geo] of Object.entries(a.geos)) {
      if (!geo) continue
      const m = new THREE.Mesh(geo, kind === 'solid' ? mats[a.set] : mats[kind])
      m.castShadow = kind === 'solid'
      m.receiveShadow = true
      parent.add(m)
    }
  }
  addMeshes(gateGroup, ASSETS.gate())
  const bars = new THREE.Group()
  addMeshes(bars, ASSETS.bars())
  gateGroup.add(bars)
  // Wirbel im Torbogen
  const swirlMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; uniform float uOpen; varying vec2 vUv;
      void main(){
        vec2 c = vUv - vec2(0.5, 0.42); c.x *= 1.25;
        float r = length(c); float a = atan(c.y, c.x);
        float s = sin(a * 5.0 - r * 18.0 + uTime * 3.0) * 0.5 + 0.5;
        float m = smoothstep(0.5, 0.0, r) * (vUv.y < 0.82 ? 1.0 : 0.0);
        vec3 col = mix(vec3(1.4, 0.12, 0.04), vec3(3.0, 0.8, 0.2), s * smoothstep(0.35, 0.0, r));
        gl_FragColor = vec4(col * m * (0.15 + s * 0.85) * uOpen, 1.0);
      }`,
  })
  const swirl = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.9), swirlMat)
  swirl.position.set(0, 0.95, 0)
  gateGroup.add(swirl)

  // ---------- Instanzen erzeugen ----------
  const disposables = [swirl.geometry, swirlMat]
  const chunks = new Map()
  for (const { asset: a, matrices, chunk, lod } of instances.values()) {
    for (const [kind, geo] of Object.entries(a.geos)) {
      if (!geo) continue
      const mesh = new THREE.InstancedMesh(geo, kind === 'solid' ? mats[a.set] : mats[kind], matrices.length)
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
      if (lod) {
        let c = chunks.get(chunk)
        if (!c) {
          const [cx, cz] = chunk.split(',').map(Number)
          chunks.set(chunk, (c = { x: (cx + 0.5) * CHUNK * TILE, z: (cz + 0.5) * CHUNK * TILE, hi: [], lo: [] }))
        }
        c[lod].push(mesh)
        mesh.visible = lod === 'lo'
      }
      // Mauern, Böden, Decken werfen keine eigenen Schatten (Proxy), Deko schon
      const level = /^(wall|floor|ceil)/.test(a.key)
      mesh.castShadow = kind === 'solid' && !level && !a.key.startsWith('cobweb')
      mesh.receiveShadow = true
      group.add(mesh)
      disposables.push({ dispose: () => mesh.dispose() })
    }
  }

  // Schatten-Proxy-Mesh
  const proxyGeo = new THREE.BufferGeometry()
  proxyGeo.setAttribute('position', new THREE.Float32BufferAttribute(proxyPos, 3))
  proxyGeo.computeVertexNormals()
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })
  const proxy = new THREE.Mesh(proxyGeo, proxyMat)
  proxy.castShadow = true
  proxy.frustumCulled = false
  group.add(proxy)
  disposables.push(proxyGeo, proxyMat)
  const chunkList = [...chunks.values()]

  const exit = {
    x: ex,
    z: ez,
    open: false,
    barsY: 0,
    setOpen(v) {
      this.open = v
    },
    update(dt, time) {
      this.barsY += ((this.open ? 2.1 : 0) - this.barsY) * Math.min(1, dt * 1.2)
      bars.position.y = this.barsY
      swirlMat.uniforms.uTime.value = time
      swirlMat.uniforms.uOpen.value += ((this.open ? 1 : 0.12) - swirlMat.uniforms.uOpen.value) * Math.min(1, dt * 2)
    },
  }

  return {
    group,
    flames,
    nearbyWindows,
    glows,
    obstacles,
    exit,
    critterSpots,
    /** Detailstufe der Mauern nach Abstand zum Spieler */
    updateLod(px, pz) {
      const distance = w => (w.x - px) ** 2 + (w.z - pz) ** 2
      windows.sort((a,b) => distance(a) - distance(b))
      nearbyWindows.splice(0, nearbyWindows.length, ...windows.slice(0, 6))
      for (const c of chunkList) {
        const near = Math.hypot(c.x - px, c.z - pz) < LOD_NEAR + CHUNK * TILE * 0.7
        for (const m of c.hi) m.visible = near
        for (const m of c.lo) m.visible = !near
      }
    },
    dispose() {
      group.removeFromParent()
      for (const o of disposables) o.dispose()
    },
  }
}
