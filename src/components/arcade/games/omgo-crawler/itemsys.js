// OMGO CRAWLER: Itemsystem im Spiel – Inventar, Sockel, Sonderräume (Schatzkammer, Krämer, Geheimkammer, Dornenpforte,
// Schlachtgrube), Blutaltar/Reliquienschrein, Zähne/Schlüssel/Truhen/Ampullen, Item-Effekte, aktive Items, Wandlungen.
// Daten und reine Logik: items.js. Der Engine ruft nur die Hooks unten auf (onHit, onKill, onSever, …).
import * as THREE from 'three'
import { TILE, WALL_H } from './config.js'
import { createRng, FLOOR, WALL, isWall, lineOfSight } from './dungeon.js'
import {
  activeSets, describe, AMPULLE_COLORS, AMPULLE_SLOTS, AMPULLEN, assignAmpullen, CHARGE, createPools, DROPS, ITEMS, pactChance, pactPrice, PRICES, ROOMS, SETS,
} from './items.js'

const PICK_R = 0.95 // Abstand, ab dem man etwas aufhebt
const PROMPT_R = 2.2
const BLAST_W = { id: 'blast', melee: false, kind: 'bullet', limbMult: 2.2, weight: 1.6 }
const CUT_W = { id: 'itemcut', melee: true, kind: 'cut', limbMult: 2.8, weight: 1 }
const BILE_W = { id: 'bile', melee: false, kind: 'bullet', limbMult: 1.2, weight: 0.8 }
const ZAP_W = { id: 'zap', melee: false, kind: 'bullet', limbMult: 1.4, weight: 0.6 }
const AMPULLE_COLOR = Object.fromEntries(AMPULLE_COLORS.map((c) => [c.id, c.color]))
const AMPULLE_LABEL = { rot: 'ROT', gruen: 'GRÜN', blau: 'BLAU', gelb: 'GELB', violett: 'VIOLETT', weiss: 'WEISS' }
const LEGS = ['legLL', 'legLR', 'legUL', 'legUR']

export function createItemSystem(ctx) {
  const { scene, audio } = ctx
  const player = ctx.player
  const tmp = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0)

  // ---------- Geometrien & Materialien ----------
  const geos = {
    box: new THREE.BoxGeometry(0.26, 0.26, 0.26),
    cyl: new THREE.CylinderGeometry(0.1, 0.1, 0.32, 10),
    stick: new THREE.BoxGeometry(0.06, 0.5, 0.06),
    sphere: new THREE.SphereGeometry(0.15, 14, 10),
    plate: new THREE.BoxGeometry(0.34, 0.06, 0.26),
    torus: new THREE.TorusGeometry(0.13, 0.04, 8, 18),
    hook: new THREE.TorusGeometry(0.13, 0.035, 8, 16, 4.4),
    coin: new THREE.CylinderGeometry(0.14, 0.14, 0.03, 16),
    tetra: new THREE.TetrahedronGeometry(0.2),
    octa: new THREE.OctahedronGeometry(0.18),
    spiky: new THREE.IcosahedronGeometry(0.17, 0),
    blade: new THREE.BoxGeometry(0.04, 0.38, 0.15),
    cone: new THREE.ConeGeometry(0.13, 0.28, 10),
    jar: new THREE.CylinderGeometry(0.12, 0.12, 0.26, 12),
    jaw: new THREE.BoxGeometry(0.16, 0.06, 0.12),
    tooth: new THREE.ConeGeometry(0.045, 0.13, 6),
    keyRing: new THREE.TorusGeometry(0.06, 0.018, 6, 12),
    keyBit: new THREE.BoxGeometry(0.03, 0.16, 0.03),
    capsule: new THREE.CapsuleGeometry(0.05, 0.12, 4, 8),
    pedestal: new THREE.CylinderGeometry(0.3, 0.38, 0.85, 8),
    slab: new THREE.BoxGeometry(0.62, 0.08, 0.62),
    candle: new THREE.CylinderGeometry(0.025, 0.025, 0.12, 6),
    flame: new THREE.SphereGeometry(0.025, 6, 4),
    chest: new THREE.BoxGeometry(0.7, 0.45, 0.48),
    chestLid: new THREE.BoxGeometry(0.72, 0.12, 0.5),
    band: new THREE.BoxGeometry(0.06, 0.47, 0.5),
    bar: new THREE.CylinderGeometry(0.035, 0.035, 3.4, 6),
    beam: new THREE.BoxGeometry(TILE * 0.98, 0.12, 0.12),
    wall: new THREE.BoxGeometry(TILE, WALL_H, TILE),
    debris: new THREE.BoxGeometry(0.22, 0.18, 0.2),
    spike: new THREE.ConeGeometry(0.07, 0.4, 5),
    ring: new THREE.RingGeometry(0.55, 0.8, 28),
    blast: new THREE.SphereGeometry(1, 14, 10),
    bile: new THREE.IcosahedronGeometry(0.1, 1),
    cross: new THREE.BoxGeometry(0.3, 0.07, 0.08),
  }
  const matCache = new Map()
  const glowMat = (color, k = 0.22) => {
    const key = `${color}|${k}`
    if (!matCache.has(key)) {
      const c = new THREE.Color(color)
      matCache.set(key, new THREE.MeshStandardMaterial({ color: c, emissive: c.clone().multiplyScalar(k), emissiveIntensity: 1, roughness: 0.45, metalness: 0.2 }))
    }
    return matCache.get(key)
  }
  const mats = {
    stone: new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 0.92 }),
    altar: new THREE.MeshStandardMaterial({ color: 0x4a0a0e, roughness: 0.7, emissive: 0x2a0004 }),
    shrine: new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.6, emissive: 0x2a2210 }),
    shop: new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.8 }),
    wax: new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.5) }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.85, roughness: 0.45 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc8a040, metalness: 0.8, roughness: 0.35, emissive: 0x3a2800 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xf0e8d8, roughness: 0.5, emissive: 0x2a2620 }),
    thorn: new THREE.MeshStandardMaterial({ color: 0x5a0a0a, roughness: 0.6, emissive: 0x300000 }),
    health: new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.6, emissive: 0x3a0004 }),
    cross: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.1) }),
    eliteRing: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.15, 0.1), transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    blast: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.2, 0.3), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
    ghost: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 2.4), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
    bile: new THREE.MeshStandardMaterial({ color: 0x8aff3a, emissive: 0x4aa010, emissiveIntensity: 2, roughness: 0.15 }),
    zap: new THREE.LineBasicMaterial({ color: new THREE.Color(1.4, 2.4, 3.2), transparent: true }),
  }
  const crackTex = makeCrackTextures()
  const crackMat = new THREE.MeshStandardMaterial({ map: crackTex.map, emissiveMap: crackTex.glow, emissive: new THREE.Color(1, 0.45, 0.12), emissiveIntensity: 0, roughness: 0.95 })
  // ein eigenes Licht für Explosionen (vorab angelegt: neue Lichter würden alle Shader neu übersetzen)
  const blastLight = new THREE.PointLight(0xff8a3a, 0, 11, 1.4)
  scene.add(blastLight)
  let blastLightT = 0

  function iconMesh(icon) {
    const g = new THREE.Group()
    const m = glowMat(icon.color)
    const add = (geo, x = 0, y = 0, z = 0, rx = 0, rz = 0, mat = m) => {
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(x, y, z)
      mesh.rotation.set(rx, 0, rz)
      g.add(mesh)
      return mesh
    }
    switch (icon.shape) {
      case 'heart':
        add(geos.sphere, -0.07, 0.04).scale.setScalar(0.7)
        add(geos.sphere, 0.07, 0.04).scale.setScalar(0.7)
        add(geos.cone, 0, -0.08, 0, Math.PI).scale.set(1.25, 0.8, 0.9)
        break
      case 'skull':
        add(geos.sphere, 0, 0.03)
        add(geos.jaw, 0, -0.12, 0.02)
        break
      case 'jar':
        add(geos.jar)
        add(geos.sphere, 0, 0, 0, 0, 0, glowMat('#ff2030', 0.9)).scale.setScalar(0.55)
        break
      case 'coin':
        add(geos.coin, 0, 0, 0, Math.PI / 2)
        break
      default:
        add(geos[icon.shape] ?? geos.box)
    }
    return g
  }
  const toothMesh = () => {
    const g = new THREE.Group()
    const t = new THREE.Mesh(geos.tooth, mats.bone)
    t.rotation.x = Math.PI
    g.add(t)
    return g
  }
  const keyMesh = () => {
    const g = new THREE.Group()
    const r = new THREE.Mesh(geos.keyRing, mats.gold)
    r.position.y = 0.1
    const b = new THREE.Mesh(geos.keyBit, mats.gold)
    b.position.y = -0.03
    const t = new THREE.Mesh(geos.keyBit, mats.gold)
    t.scale.set(1, 0.3, 1)
    t.rotation.z = Math.PI / 2
    t.position.set(0.03, -0.08, 0)
    g.add(r, b, t)
    return g
  }
  const ampulleMesh = (color) => {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(geos.capsule, glowMat(AMPULLE_COLOR[color] ?? '#ffffff', 0.8)))
    return g
  }
  const healthMesh = () => {
    const g = new THREE.Group()
    const box = new THREE.Mesh(geos.box, mats.health)
    const a = new THREE.Mesh(geos.cross, mats.cross)
    const b = a.clone()
    b.rotation.y = Math.PI / 2
    const c = a.clone()
    c.rotation.z = Math.PI / 2
    g.add(box, a, b, c)
    return g
  }
  function contentMesh(c) {
    if (c.type === 'item') return iconMesh(ITEMS[c.id].icon)
    if (c.type === 'key') return keyMesh()
    if (c.type === 'ampulle') return ampulleMesh(c.color)
    if (c.type === 'health') return healthMesh()
    if (c.type === 'teeth') {
      const g = new THREE.Group()
      for (let i = 0; i < 5; i++) {
        const t = toothMesh()
        t.position.set(Math.cos(i * 1.3) * 0.1, i * 0.03, Math.sin(i * 1.3) * 0.1)
        g.add(t)
      }
      return g
    }
    return new THREE.Group()
  }

  // ---------- Zustand ----------
  let inv = null
  let pools = null
  let rng = Math.random
  let ampulleMap = {}
  let floorObjs = [] // Sockel, Truhen, lose Pickups, Gitter, Wände, Dornen
  let fxObjs = [] // kurzlebige Effekte (Explosionen, Blitze, Trümmer, Galle)
  let timers = []
  let temps = [] // zeitlich begrenzte Werte-Boni
  let fx = new Map() // Effekt → Stapel
  let sets = []
  let banner = null
  let deny = 0
  let floorState = null
  let pending = 0 // ausstehende Explosionen (Kettenreaktionen begrenzen)
  let worldSlow = 0
  let dizzy = 0
  let lastCombat = 0
  let killTimes = []
  let ghostCount = 0
  let ghostStrike = false
  let rageT = 0
  let unlocked = null
  let kind = 'cut'
  const stats = { bossKills: 0, pacts: 0, secrets: 0, transforms: 0 }

  const time = () => ctx.time
  const has = (k) => fx.get(k) ?? 0
  const say = (t, d) => ctx.say(t, d)
  const luck = () => ctx.luck()
  // Spielanalyse (telemetry.js): Ereignisse an das Run-Protokoll im Engine
  const track = (type, data) => ctx.track?.(type, data)

  // Ziehen ohne Wiederholung: nichts, was auf dieser Ebene schon gezogen wurde, auf einem Sockel liegt oder getragen
  // wird (wichtig, wenn ein dünner Pool auf 'schatz' zurückfällt, wo das Item noch ungesehen ist)
  let drawnOnFloor = new Set()
  function drawItem(pool, opts = {}) {
    const exclude = new Set(drawnOnFloor)
    for (const o of floorObjs) if (o.kind === 'pedestal' && o.content?.type === 'item') exclude.add(o.content.id)
    if (inv) {
      for (const id of inv.passives) exclude.add(id)
      if (inv.active) exclude.add(inv.active.id)
      if (inv.talisman) exclude.add(inv.talisman)
    }
    const id = pools.draw(pool, { ...opts, exclude })
    if (id) drawnOnFloor.add(id)
    return id
  }

  function newRun({ unlocked: u, kind: k = 'cut', seed = 1 }) {
    unlocked = u
    kind = k
    rng = createRng((seed ^ 0x51ed) >>> 0)
    pools = createPools(u, k)
    ampulleMap = assignAmpullen(rng)
    inv = { passives: [], active: null, talisman: null, ampullen: [], teeth: 0, keys: 0, collected: new Set(), known: new Set(), revived: false, luck: 0, pactsTaken: 0, skipped: 0 }
    temps = []
    timers = []
    sets = []
    banner = null
    worldSlow = dizzy = rageT = 0
    killTimes = []
    ghostCount = 0
    stats.bossKills = stats.pacts = stats.secrets = stats.transforms = 0
    refresh()
  }

  /** Effekte und Wandlungen neu bestimmen, Werte im Engine neu berechnen */
  function refresh() {
    fx = new Map()
    const addFx = (list) => {
      for (const e of list ?? []) fx.set(e, (fx.get(e) ?? 0) + 1)
    }
    for (const id of inv.passives) addFx(ITEMS[id].effects)
    if (inv.talisman) addFx(ITEMS[inv.talisman].effects)
    const before = new Set(sets)
    sets = activeSets([...inv.collected])
    for (const s of sets) {
      addFx(SETS[s].effects)
      if (!before.has(s)) {
        stats.transforms++
        track('set', { name: SETS[s].name })
        banner = { title: `WANDLUNG: ${SETS[s].name}`, text: SETS[s].short, desc: SETS[s].desc, big: true, until: time() + 5 }
        audio.transform()
        ctx.shake(0.5)
      }
    }
    ctx.recompute()
  }

  function statSources() {
    if (!inv) return []
    const list = inv.passives.map((id) => ITEMS[id])
    if (inv.talisman) list.push(ITEMS[inv.talisman])
    for (const s of sets) list.push(SETS[s])
    for (const t of temps) list.push(t)
    if (inv.luck) list.push({ add: { luck: inv.luck } })
    return list
  }

  /** Zeit-Bonus; floorScoped gilt bis zum Ende der Ebene. 'milk' (Milchzahn) sammelt sich an. */
  function addTemp(key, seconds, mods, floorScoped = false) {
    let t = temps.find((x) => x.key === key)
    if (!t) {
      t = { key, until: 0, floorScoped, add: {}, mul: { ...(mods.mul ?? {}) } }
      temps.push(t)
    }
    t.until = floorScoped ? Infinity : Math.max(t.until, time() + seconds)
    for (const [k, v] of Object.entries(mods.add ?? {})) t.add[k] = key === 'milk' ? (t.add[k] ?? 0) + v : v
    ctx.recompute()
  }

  // ---------- Ebene ----------
  function clearFloor() {
    for (const o of floorObjs) o.mesh?.removeFromParent()
    for (const o of fxObjs) o.mesh.removeFromParent()
    floorObjs = []
    fxObjs = []
    timers = []
    drawnOnFloor = new Set()
    pending = 0
    floorState = null
    temps = temps.filter((t) => !t.floorScoped)
    if (inv) ctx.recompute()
  }

  const tileCenter = (t) => (t + 0.5) * TILE
  const dist2 = (o) => (o.x - player.x) ** 2 + (o.z - player.z) ** 2

  function setupFloor() {
    const d = ctx.dungeon
    floorState = { treasureTaken: false, altarSpawned: false, altarTaken: false, damaged: false, pitRooms: [], curse: [], revealed: false, elite: d.enemies.some((e) => e.elite) }
    if (has('keyring')) {
      inv.keys++
      track('key', {})
      ctx.addFeed('+1 SCHLÜSSEL', '#ffd84a')
    }
    // lose Pickups aus dem Generator
    for (const p of d.pickups) {
      if (p.type === 'tooth') spawnLoose('tooth', tileCenter(p.x), tileCenter(p.y), false)
      else if (p.type === 'key') spawnLoose('key', tileCenter(p.x), tileCenter(p.y), false)
      else if (p.type === 'chest') spawnChest(tileCenter(p.x), tileCenter(p.y), false)
    }
    const floor = d.floor
    for (const r of d.special) {
      if (r.role === 'treasure') {
        if (floor >= ROOMS.treasureLockedFrom) spawnGate(r, true)
        const choice = floor >= ROOMS.treasureChoiceFrom && r.slots.length >= 3
        const slots = choice ? [r.slots[1], r.slots[2]] : [r.slots[0]]
        const group = choice ? `treasure-${floor}` : null
        for (const s of slots) spawnPedestal(s.x, s.y, { type: 'item', id: drawItem('schatz', { floor, rng }) }, { pool: 'schatz', group, room: 'treasure' })
      } else if (r.role === 'shop') {
        const offers = [
          { type: 'item', id: drawItem('kraemer', { floor, rng, type: 'passive' }) },
          rng() < 0.35 ? { type: 'item', id: drawItem('kraemer', { floor, rng, type: 'active' }) ?? drawItem('kraemer', { floor, rng, type: 'passive' }) } : { type: 'item', id: drawItem('kraemer', { floor, rng, type: 'passive' }) },
          rng() < 0.5 ? { type: 'item', id: drawItem('kraemer', { floor, rng, type: 'talisman' }) } : null,
          rng() < 0.5 ? { type: 'key' } : { type: 'health' },
        ]
        if (!offers[2]?.id) offers[2] = { type: 'ampulle', color: AMPULLE_COLORS[Math.floor(rng() * AMPULLE_COLORS.length)].id }
        offers.forEach((c, i) => {
          const s = r.slots[i]
          if (!s || !c || (c.type === 'item' && !c.id)) return
          spawnPedestal(s.x, s.y, c, { pool: 'kraemer', style: 'shop', price: { teeth: priceOf(c) }, room: 'shop' })
        })
      } else if (r.role === 'secret') {
        spawnCrack(r)
        if (rng() < 0.7) spawnPedestal(r.cx, r.cy, { type: 'item', id: drawItem('geheim', { floor, rng }) }, { pool: 'geheim', room: 'secret' })
        else spawnPedestal(r.cx, r.cy, { type: 'teeth', amount: 5 + Math.floor(rng() * 4) }, { pool: null, room: 'secret' })
      } else if (r.role === 'curse') {
        spawnThorns(r)
        if (rng() < 0.5) spawnChest(tileCenter(r.cx), tileCenter(r.cy), true)
        else spawnPedestal(r.cx, r.cy, { type: 'item', id: drawItem('blut', { floor, rng }) }, { pool: 'blut', style: 'altar', room: 'curse' })
      } else if (r.role === 'pit') {
        const gate = spawnGate(r, false)
        floorState.pitRooms.push({ room: r, gate, state: 'idle', wave: 0, list: [], delay: 0 })
      }
    }
    // Elite-Ring
    for (const e of ctx.enemies) {
      if (!e.elite || e.ring) continue
      e.ring = new THREE.Mesh(geos.ring, mats.eliteRing)
      e.ring.rotation.x = -Math.PI / 2
      e.ring.scale.setScalar(e.def.scale)
      scene.add(e.ring)
      floorObjs.push({ kind: 'fx', mesh: e.ring })
    }
  }

  const priceOf = (c) => (c.type === 'item' ? (ITEMS[c.id].type === 'talisman' ? PRICES.talisman : PRICES.item) : PRICES[c.type] ?? 5)

  function spawnPedestal(tx, ty, content, { pool = null, style = 'stone', price = null, group = null, room = null } = {}) {
    const g = new THREE.Group()
    const base = new THREE.Mesh(geos.pedestal, mats[style] ?? mats.stone)
    base.position.y = 0.425
    base.castShadow = true
    const slab = new THREE.Mesh(geos.slab, mats[style] ?? mats.stone)
    slab.position.y = 0.89
    g.add(base, slab)
    for (const sx of [-0.24, 0.24]) {
      const c = new THREE.Mesh(geos.candle, mats.wax)
      c.position.set(sx, 0.99, 0.24)
      const f = new THREE.Mesh(geos.flame, mats.flame)
      f.position.set(sx, 1.07, 0.24)
      g.add(c, f)
    }
    const holder = new THREE.Group()
    holder.position.y = 1.3
    g.add(holder)
    const x = tileCenter(tx)
    const z = tileCenter(ty)
    g.position.set(x, 0, z)
    scene.add(g)
    const p = { kind: 'pedestal', tx, ty, x, z, mesh: g, holder, content: null, pool, style, price, group, room, needLeave: false }
    setContent(p, content)
    floorObjs.push(p)
    ctx.world?.obstacles.push({ x, z, r: 0.3, pedestal: p })
    return p
  }

  function setContent(p, content) {
    p.holder.clear()
    p.content = content
    if (!content) return
    const m = contentMesh(content)
    m.scale.setScalar(1.25)
    p.holder.add(m)
  }

  function spawnLoose(type, x, z, pop = true, color = null) {
    const mesh = type === 'tooth' ? toothMesh() : type === 'key' ? keyMesh() : ampulleMesh(color)
    mesh.position.set(x, pop ? 1 : 0.18, z)
    scene.add(mesh)
    const o = { kind: 'loose', type, color, x, z, mesh, vel: new THREE.Vector3(pop ? (Math.random() - 0.5) * 3 : 0, pop ? 3 : 0, pop ? (Math.random() - 0.5) * 3 : 0), age: pop ? 0 : 1 }
    floorObjs.push(o)
    return o
  }

  function spawnChest(x, z, free) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(geos.chest, mats.iron)
    body.position.y = 0.23
    const lid = new THREE.Mesh(geos.chestLid, mats.iron)
    lid.position.y = 0.5
    const bands = [-0.22, 0.22].map((bx) => {
      const b = new THREE.Mesh(geos.band, free ? mats.thorn : mats.gold)
      b.position.set(bx, 0.24, 0)
      return b
    })
    g.add(body, lid, ...bands)
    g.position.set(x, 0, z)
    g.rotation.y = Math.random() * Math.PI
    scene.add(g)
    const o = { kind: 'chest', x, z, mesh: g, lid, free, open: false }
    floorObjs.push(o)
    ctx.world?.obstacles.push({ x, z, r: 0.38 })
    return o
  }

  // Gitter in der Gangzelle am Verlies
  function spawnGate(room, closed) {
    const { x: tx, y: ty, dx, dy } = room.door
    const g = new THREE.Group()
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(geos.bar, mats.iron)
      b.position.set(-TILE * 0.42 + (i * TILE * 0.84) / 6, 1.7, 0)
      g.add(b)
    }
    for (const y of [0.15, 3.2]) {
      const beam = new THREE.Mesh(geos.beam, mats.iron)
      beam.position.y = y
      g.add(beam)
    }
    // an der Zellkante zum Verlies: genau dort, wo die Kollision der (gesperrten) Zelle beginnt
    g.position.set(tileCenter(tx) + dx * TILE * 0.47, closed ? 0 : 3.6, tileCenter(ty) + dy * TILE * 0.47)
    g.rotation.y = dx ? Math.PI / 2 : 0
    scene.add(g)
    const o = { kind: 'gate', tx, ty, x: tileCenter(tx), z: tileCenter(ty), mesh: g, closed, target: closed ? 0 : 3.6, room, needsKey: closed }
    if (closed) setCell(tx, ty, WALL)
    floorObjs.push(o)
    return o
  }
  function setGate(o, closed) {
    if (closed) {
      // wer in der Zelle steht, wird hinausgeschoben (sonst steckt er in der Wand)
      const { dx, dy } = o.room.door
      for (const e of ctx.enemies) {
        if (e.removed || Math.floor(e.x / TILE) !== o.tx || Math.floor(e.z / TILE) !== o.ty) continue
        e.x += dx * TILE
        e.z += dy * TILE
        e.root.position.set(e.x, 0, e.z)
      }
    }
    o.closed = closed
    o.target = closed ? 0 : 3.6
    setCell(o.tx, o.ty, closed ? WALL : FLOOR)
    audio.gate(!closed)
  }
  function setCell(tx, ty, v) {
    const d = ctx.dungeon
    d.grid[ty * d.w + tx] = v
  }

  // brüchige Wand vor der Geheimkammer
  function spawnCrack(room) {
    const { x: tx, y: ty } = room.door
    const mesh = new THREE.Mesh(geos.wall, crackMat)
    mesh.position.set(tileCenter(tx), WALL_H / 2, tileCenter(ty))
    mesh.receiveShadow = true
    scene.add(mesh)
    setCell(tx, ty, WALL)
    const o = { kind: 'crack', tx, ty, x: tileCenter(tx), z: tileCenter(ty), mesh, room, broken: false, hinted: false }
    floorObjs.push(o)
    return o
  }
  function breakWall(o) {
    if (o.broken) return
    o.broken = true
    o.mesh.removeFromParent()
    setCell(o.tx, o.ty, FLOOR)
    audio.crumble()
    ctx.shake(0.45)
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(geos.debris, mats.stone)
      m.position.set(o.x + (Math.random() - 0.5) * TILE * 0.8, 0.4 + Math.random() * WALL_H * 0.7, o.z + (Math.random() - 0.5) * TILE * 0.8)
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0)
      scene.add(m)
      fxObjs.push({ kind: 'debris', mesh: m, vel: new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 3, (Math.random() - 0.5) * 5), life: 3 })
    }
    stats.secrets++
    track('room', { role: 'secret', state: 'done' })
    say('GEHEIMKAMMER!', 2.5)
  }

  // Dornenpforte: Stacheln um die Gangzelle, Durchgehen kostet Leben
  function spawnThorns(room) {
    const { x: tx, y: ty, dx, dy } = room.door
    const g = new THREE.Group()
    for (let i = 0; i < 9; i++) {
      for (const side of [-1, 1]) {
        const s = new THREE.Mesh(geos.spike, mats.thorn)
        s.position.set(side * TILE * 0.47, 0.3 + i * 0.45, 0)
        s.rotation.z = side * Math.PI / 2
        g.add(s)
      }
    }
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(geos.spike, mats.thorn)
      s.position.set(-TILE * 0.4 + i * TILE * 0.16, 3.9, 0)
      s.rotation.z = Math.PI
      g.add(s)
    }
    g.position.set(tileCenter(tx) + dx * TILE * 0.45, 0, tileCenter(ty) + dy * TILE * 0.45)
    g.rotation.y = dx ? Math.PI / 2 : 0
    scene.add(g)
    const o = { kind: 'thorns', tx, ty, mesh: g, room, inside: false }
    floorObjs.push(o)
    floorState.curse.push(o)
  }

  // ---------- Aufheben ----------
  function takeItem(id, charge = 0, src = 'debug') {
    const it = ITEMS[id]
    track('item', { id, src })
    const first = !inv.collected.has(id)
    pools.take(id)
    let dropped = null
    if (it.type === 'active') {
      if (inv.active) dropped = { type: 'item', id: inv.active.id, charge: inv.active.charge }
      inv.active = { id, charge: Math.max(charge, first ? it.charge : 0), max: it.charge }
    } else if (it.type === 'talisman') {
      if (inv.talisman) dropped = { type: 'item', id: inv.talisman }
      inv.talisman = id
    } else {
      inv.passives.push(id)
      const p = it.pickup
      if (p?.maxHp) player.maxHp += p.maxHp
      if (p?.heal === 'full') player.hp = player.maxHp
      else if (p?.heal) player.hp = Math.min(player.maxHp, player.hp + p.heal)
      if (p?.armor) player.armor += p.armor
    }
    if (it.type !== 'talisman') inv.collected.add(id)
    banner = { title: it.name.toUpperCase(), text: it.short, desc: describe(id), until: time() + 4.5 }
    audio.item(it.quality)
    ctx.jolt(0.4)
    ctx.onDiscover?.(id)
    refresh()
    return dropped
  }

  function tryPedestal(p) {
    const c = p.content
    if (!c) return
    if (p.needLeave) return
    // Preis
    let pay = null
    if (p.style === 'altar' && p.pact) {
      const price = pactPrice(ITEMS[c.id], player.maxHp)
      if (price.hp) pay = () => {
        player.maxHp -= price.hp
        player.hp = Math.min(player.hp, player.maxHp)
        ctx.addFeed(`−${price.hp} MAX-HP`, '#ff2a2a')
      }
      else if (inv.teeth >= price.teeth) pay = () => (inv.teeth -= price.teeth)
      else return refuse(`ZU WENIG ZÄHNE (${price.teeth})`)
    } else if (p.price?.teeth) {
      if (inv.teeth < p.price.teeth) return refuse(`ZU WENIG ZÄHNE (${p.price.teeth})`)
      pay = () => (inv.teeth -= p.price.teeth)
    }
    if (c.type === 'ampulle' && inv.ampullen.length >= AMPULLE_SLOTS) return refuse('KEIN PLATZ FÜR AMPULLEN')
    if (c.type === 'health' && player.hp >= player.maxHp) return refuse('DU BIST UNVERSEHRT')
    pay?.()
    if (p.price?.teeth) {
      audio.buy()
      track('buy', { price: p.price.teeth })
    }
    if (p.room) track('room', { role: p.room, state: 'done' })
    if (c.type === 'item') {
      const dropped = takeItem(c.id, c.charge ?? 0, p.pool ?? '?')
      if (p.style === 'altar' && p.pact) {
        track('pact', { id: c.id })
        stats.pacts++
        inv.pactsTaken++
        if (floorState) floorState.altarTaken = true
      }
      setContent(p, dropped)
      p.price = null
      p.pact = false
      p.needLeave = !!dropped
      if (p.group) for (const o of floorObjs) if (o !== p && o.kind === 'pedestal' && o.group === p.group && o.content) vanish(o)
    } else {
      if (c.type === 'key') {
        inv.keys++
        track('key', {})
        audio.key()
      } else if (c.type === 'health') {
        player.hp = Math.min(player.maxHp, player.hp + 25)
        ctx.addFeed('+25 LEBEN', '#5aff7a')
        audio.pickup()
      } else if (c.type === 'ampulle') {
        inv.ampullen.push(c.color)
        audio.pickup()
      } else if (c.type === 'teeth') {
        inv.teeth += c.amount
        track('teeth', { n: c.amount })
        ctx.addFeed(`+${c.amount} ZÄHNE`, '#f0e8d8')
        audio.tooth()
      }
      setContent(p, null)
      p.price = null
    }
  }
  function vanish(p) {
    setContent(p, null)
    p.price = null
    ctx.blood.mist(tmp.set(p.x, 1.3, p.z), up, 0.8)
  }
  function refuse(text) {
    if (time() < deny) return
    deny = time() + 1.2
    audio.deny()
    say(text, 1.2)
  }

  function openChest(o) {
    if (o.open) return
    if (!o.free) {
      if (inv.keys <= 0) return refuse('SCHLÜSSEL NÖTIG')
      inv.keys--
      track('key', { used: true })
      audio.key()
    }
    o.open = true
    o.lid.position.set(0, 0.62, -0.18)
    o.lid.rotation.x = -1.1
    audio.gate(true)
    const floor = ctx.dungeon.floor
    const rolls = 2 + (rng() < 0.4 ? 1 : 0)
    for (let i = 0; i < rolls; i++) {
      const r = rng()
      if (r < 0.1) {
        const id = drawItem('truhe', { floor, rng, type: 'passive' })
        dropPedestalNear(o.x, o.z, { type: 'item', id }, 'truhe')
      } else if (r < 0.32) {
        const id = drawItem('truhe', { floor, rng, type: 'talisman' })
        if (id) dropPedestalNear(o.x, o.z, { type: 'item', id }, 'truhe')
        else spawnLoose('tooth', o.x, o.z)
      } else if (r < 0.5) spawnLoose('ampulle', o.x, o.z, true, randomColor())
      else if (r < 0.62) spawnLoose('key', o.x, o.z)
      else for (let k = 0; k < 2 + Math.floor(rng() * 3); k++) spawnLoose('tooth', o.x, o.z)
    }
  }
  const randomColor = () => AMPULLE_COLORS[Math.floor(rng() * AMPULLE_COLORS.length)].id

  function dropPedestalNear(x, z, content, pool, style = 'stone') {
    const d = ctx.dungeon
    const cx = Math.floor(x / TILE)
    const cz = Math.floor(z / TILE)
    const used = new Set(floorObjs.filter((o) => o.kind === 'pedestal').map((o) => `${o.tx},${o.ty}`))
    const ex = d.exit
    for (let r = 0; r < 5; r++)
      for (let oy = -r; oy <= r; oy++)
        for (let ox = -r; ox <= r; ox++) {
          if (Math.max(Math.abs(ox), Math.abs(oy)) !== r) continue
          const tx = cx + ox
          const ty = cz + oy
          if (isWall(d, tx, ty) || used.has(`${tx},${ty}`) || (tx === ex.x && ty === ex.y)) continue
          if (Math.floor(player.x / TILE) === tx && Math.floor(player.z / TILE) === ty && r < 2) continue
          return spawnPedestal(tx, ty, content, { pool, style })
        }
    return null
  }

  // ---------- Hooks aus dem Engine ----------
  function modifyDamage(e, dmg) {
    if (has('bossBane') && (e.def.boss || e.elite)) dmg *= 1 + 0.2 * has('bossBane')
    return dmg
  }

  function onHit(e, part, dmg, dir, point, w) {
    lastCombat = time()
    if (!w?.melee || w.id === 'itemcut') return
    if (has('bleed') && e.alive) e.bleed = { t: 3, dps: 4 * has('bleed') }
    if (has('skullStun') && w.kind === 'blunt' && part === 'head' && e.alive) e.stun = Math.max(e.stun ?? 0, 1)
  }

  function onMeleeHit(e, { hit, dir, killed, w, dmg, cutNormal, power, attack }) {
    // Gnadenstoß
    if (has('execute') && e.alive && !e.def.boss && e.hp < e.maxHp * 0.2 && !e.parts.head.severed) ctx.decapitate(e, dir, hit.point)
    if (e.alive && power && has('hook')) {
      tmp.set(player.x - e.x, 0, player.z - e.z)
      const d = tmp.length()
      if (d > 1.2) e.push = tmp.normalize().multiplyScalar(Math.min(14, 4 + d * 2.2))
      e.stun = Math.max(e.stun ?? 0, 0.6)
    }
    if (attack === 'over' && has('lightning')) lightning(e, hit.point, 25 * has('lightning'))
    if (ghostStrike && !e.removed) {
      const part = hit.object.userData.part
      const point = hit.point.clone()
      timers.push({ t: 0.16, fn: () => {
        if (e.removed) return
        ghostFlash(point)
        ctx.hitEnemy(e, part, dmg * 0.6, dir, point, w, cutNormal)
        ctx.resolveOverkill()
      } })
    }
    if (rageT > time()) ctx.setSlowmo(0.08)
  }

  function onSever(e, partName) {
    if (has('limbBomb')) {
      const p = e.parts[partName]
      const pos = new THREE.Vector3(e.x, 0.6, e.z)
      if (p?.pivot) p.pivot.getWorldPosition(pos)
      pos.y = Math.max(0.3, pos.y * 0.5)
      queueBlast(0.8, pos, 2.5, 40 * has('limbBomb'))
    }
    if (has('fearGore')) fearAround(e.x, e.z, 8, 2)
  }

  function onDecap(e, crushed) {
    if (crushed) for (let i = 0; i < DROPS.toothCrush[0] + Math.floor(Math.random() * (DROPS.toothCrush[1] - DROPS.toothCrush[0] + 1)); i++) spawnLoose('tooth', e.x, e.z)
    else if (Math.random() < DROPS.toothDecap + luck() * DROPS.luck + (has('toothLuck') ? 0.1 : 0)) spawnLoose('tooth', e.x, e.z)
    if (has('bounty')) {
      for (let i = 0; i < 2; i++) spawnLoose('tooth', e.x, e.z)
      ctx.run.score += 50
      ctx.addFeed('KOPFGELD +50', '#f0e8d8')
    }
    if (has('milkTooth')) addTemp('milk', 0, { add: { luck: 0.1 } }, true)
    if (inv.active) addCharge(CHARGE.decap)
  }

  function onKill(e) {
    lastCombat = time()
    if (inv.active) addCharge(CHARGE.kill)
    if (has('bloodMoon')) player.hp = Math.min(player.maxHp, player.hp + 5)
    if (has('timeClot')) {
      killTimes.push(time())
      killTimes = killTimes.filter((t) => time() - t < 2)
      if (killTimes.length >= 3 && worldSlow <= 0) {
        worldSlow = 3
        killTimes = []
        audio.charge(1)
      }
    }
    if (e.ring) {
      e.ring.removeFromParent()
      e.ring = null
    }
    const floor = ctx.dungeon.floor
    if (e.def.boss) {
      stats.bossKills++
      const pool = pools.size('schlaechter') > 0 ? 'schlaechter' : 'boss'
      dropPedestalNear(e.x, e.z, { type: 'item', id: drawItem(pool, { floor, rng }) }, pool)
      return
    }
    if (e.elite) {
      dropPedestalNear(e.x, e.z, { type: 'item', id: drawItem('boss', { floor, rng }) }, 'boss')
      for (let i = 0; i < 3; i++) spawnLoose('tooth', e.x, e.z)
      return
    }
    const l = luck() * DROPS.luck
    if (Math.random() < DROPS.toothKill + l + (has('toothLuck') ? 0.1 : 0)) spawnLoose('tooth', e.x, e.z)
    if (Math.random() < DROPS.keyKill + l) spawnLoose('key', e.x, e.z)
    if (Math.random() < DROPS.ampulleKill + l) spawnLoose('ampulle', e.x, e.z, true, randomColor())
  }

  function onExplode(e, center) {
    if (has('chainBlast')) queueBlast(0.12, center.clone(), 3, 45 * has('chainBlast'))
    if (has('fearGore')) fearAround(e.x, e.z, 8, 2)
  }

  let strikeCharge = 0
  function onStrike(power, charge) {
    ghostCount++
    ghostStrike = has('ghostArm') > 0 && ghostCount % 4 === 0
    strikeCharge = power ? charge : 0
    if (power && charge >= 0.99 && has('shockwave')) timers.push({ t: 0.08, fn: shockwave })
  }

  function onStrikeEnd(power, meleeKind, range) {
    if (!power) return
    const wall = crackInFront(range + 0.8)
    if (!wall) return
    if (meleeKind === 'blunt') breakWall(wall)
    else if (!wall.hinted) {
      wall.hinted = true
      audio.wall()
      say('DIE MAUER BRÖCKELT – DAFÜR BRAUCHT ES WUCHT', 2.5)
    } else audio.wall()
  }

  function onShotgun() {
    const wall = crackInFront(3.6)
    if (wall) breakWall(wall)
  }

  function crackInFront(range) {
    const f = ctx.forward()
    const hl = Math.hypot(f.x, f.z) || 1
    for (const o of floorObjs) {
      if (o.kind !== 'crack' || o.broken) continue
      const dx = o.x - player.x
      const dz = o.z - player.z
      const d = Math.hypot(dx, dz)
      if (d > range + TILE * 0.5) continue
      if ((dx * f.x + dz * f.z) / (d * hl) > 0.55) return o
    }
    return null
  }

  function onHurt(dmg, attacker) {
    lastCombat = time()
    if (floorState) floorState.damaged = true
    if (attacker && has('thorns') && attacker.alive) {
      tmp.set(attacker.x - player.x, 0.2, attacker.z - player.z).normalize()
      ctx.hitEnemy(attacker, 'chest', 20 * has('thorns'), tmp.clone(), new THREE.Vector3(attacker.x, 1.2 * attacker.def.scale, attacker.z), BILE_W, null)
      ctx.resolveOverkill()
    }
    if (has('bile')) spitBile(0)
  }

  function tryRevive() {
    if (!has('revive') || inv.revived) return false
    inv.revived = true
    track('revive')
    player.hp = 50
    banner = { title: 'ZWEITES HERZ', text: 'Noch nicht.', desc: 'Du stehst mit 50 Leben wieder auf.', big: true, until: time() + 3 }
    audio.transform()
    return true
  }

  // Pakt-Nische, sobald das Tor aufgeht
  function onExitOpen() {
    const d = ctx.dungeon
    if (!floorState || !d.pactSpots.length) return
    const bossFloor = d.floor % 5 === 0
    const { chance, shrine } = pactChance({ bossFloor, eliteFloor: floorState.elite, damaged: floorState.damaged, firstBoss: bossFloor && d.floor === 5, pactsTaken: inv.pactsTaken, skipped: inv.skipped })
    if (rng() >= chance) return
    if (rng() < shrine) {
      const n = rng() < 0.4 ? 2 : 1
      for (let i = 0; i < n; i++) {
        const s = d.pactSpots[i]
        spawnPedestal(s.x, s.y, { type: 'item', id: drawItem('schrein', { floor: d.floor, rng }) }, { pool: 'schrein', style: 'shrine', group: n > 1 ? `shrine-${d.floor}` : null })
      }
      say('EIN RELIQUIENSCHREIN ERSCHEINT AM TOR', 3)
      track('pactOffer', { kind: 'shrine' })
    } else {
      const n = Math.min(d.pactSpots.length, rng() < 0.5 ? 3 : 2)
      for (let i = 0; i < n; i++) {
        const s = d.pactSpots[i]
        const p = spawnPedestal(s.x, s.y, { type: 'item', id: drawItem('blut', { floor: d.floor, rng }) }, { pool: 'blut', style: 'altar' })
        p.pact = true
      }
      floorState.altarSpawned = true
      track('pactOffer', { kind: 'altar' })
      say('EIN BLUTALTAR ERSCHEINT AM TOR', 3)
    }
    audio.open()
  }

  function onFloorLeave() {
    // liegen gelassene Items (für die Analyse: was wollen Spieler nicht?)
    for (const o of floorObjs) if (o.kind === 'pedestal' && o.content?.type === 'item') track('left', { id: o.content.id, src: o.pool ?? '?' })
    if (floorState?.altarSpawned && !floorState.altarTaken) inv.skipped++
  }

  // ---------- Effekte ----------
  function queueBlast(delay, pos, radius, dmg) {
    if (pending > 8) return
    pending++
    timers.push({ t: delay, fn: () => {
      pending--
      blast(pos, radius, dmg)
    } })
  }

  /** Explosion: Schaden an Gegnern und Leichen, bricht brüchige Wände, trifft den Spieler leicht */
  function blast(pos, radius, dmg, { selfDamage = true } = {}) {
    const r = radius * (has('blastProof') ? 1.3 : 1)
    const m = new THREE.Mesh(geos.blast, mats.blast.clone())
    m.position.copy(pos)
    m.scale.setScalar(r * 0.25)
    scene.add(m)
    fxObjs.push({ kind: 'blast', mesh: m, life: 0.3, max: 0.3, r })
    blastLight.position.set(pos.x, Math.max(0.6, pos.y + 0.4), pos.z)
    blastLightT = 0.18
    audio.explode()
    ctx.shake(0.35)
    ctx.blood.mist(pos, up, 1.5)
    for (const e of ctx.enemies) {
      if (e.removed) continue
      const dx = e.x - pos.x
      const dz = e.z - pos.z
      const d = Math.hypot(dx, dz)
      if (d > r) continue
      const dir = new THREE.Vector3(dx, 0.6, dz).normalize()
      const point = new THREE.Vector3(e.x, 1.1 * e.def.scale, e.z)
      ctx.hitEnemy(e, 'chest', dmg * (1 - (d / r) * 0.5), dir, point, BLAST_W, null)
    }
    ctx.resolveOverkill()
    for (const o of floorObjs) if (o.kind === 'crack' && !o.broken && Math.hypot(o.x - pos.x, o.z - pos.z) < r + TILE * 0.6) breakWall(o)
    if (selfDamage && !has('blastProof') && Math.hypot(player.x - pos.x, player.z - pos.z) < r * 0.6) ctx.hurtPlayer(8, pos.x, pos.z, null, 'explosion')
  }

  function lightning(from, point, dmg) {
    const targets = ctx.enemies
      .filter((e) => e !== from && e.alive && !e.removed && Math.hypot(e.x - from.x, e.z - from.z) < 7)
      .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))
      .slice(0, 3)
    if (!targets.length) return
    audio.zap()
    let last = point.clone()
    for (const t of targets) {
      const to = new THREE.Vector3(t.x, 1.2 * t.def.scale, t.z)
      const pts = []
      for (let i = 0; i <= 8; i++) {
        const p = last.clone().lerp(to, i / 8)
        if (i > 0 && i < 8) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4))
        pts.push(p)
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mats.zap)
      scene.add(line)
      fxObjs.push({ kind: 'line', mesh: line, life: 0.18 })
      ctx.hitEnemy(t, 'chest', dmg, to.clone().sub(last).normalize(), to, ZAP_W, null)
      if (t.alive) t.stun = Math.max(t.stun ?? 0, 0.4)
      last = to
    }
    ctx.resolveOverkill()
  }

  function ghostFlash(point) {
    const m = new THREE.Mesh(geos.blast, mats.ghost)
    m.position.copy(point)
    m.scale.setScalar(0.3)
    scene.add(m)
    fxObjs.push({ kind: 'blast', mesh: m, life: 0.2, max: 0.2, r: 0.7, shared: true })
  }

  function fearAround(x, z, r, seconds) {
    for (const e of ctx.enemies) {
      if (!e.alive || e.removed || e.def.boss) continue
      if (Math.hypot(e.x - x, e.z - z) > r || !lineOfSight(ctx.dungeon, e.x, e.z, x, z)) continue
      e.fear = Math.max(e.fear ?? 0, seconds)
    }
  }

  function shockwave() {
    const f = ctx.forward()
    audio.impact('blunt', 2.5, true)
    ctx.shake(0.5)
    ctx.blood.mist(tmp.set(player.x + f.x * 1.5, 0.2, player.z + f.z * 1.5), up, 1)
    for (const e of ctx.enemies) {
      if (!e.alive || e.removed) continue
      const dx = e.x - player.x
      const dz = e.z - player.z
      const d = Math.hypot(dx, dz)
      if (d > 3.8 || (dx * f.x + dz * f.z) / (d || 1) < -0.1) continue
      const dir = new THREE.Vector3(dx, 0.3, dz).normalize()
      ctx.hitEnemy(e, Math.random() < 0.5 ? 'legLL' : 'legLR', 20, dir, new THREE.Vector3(e.x, 0.4, e.z), { ...BLAST_W, kind: 'blunt' }, null)
      if (e.alive) {
        e.push = new THREE.Vector3(dx, 0, dz).normalize().multiplyScalar(9)
        e.stun = Math.max(e.stun ?? 0, 0.8)
      }
    }
    ctx.resolveOverkill()
  }

  function spitBile(spread) {
    const f = ctx.forward()
    const dir = new THREE.Vector3(f.x, f.y * 0.5 + 0.02, f.z).normalize()
    if (spread) dir.applyAxisAngle(up, spread)
    const m = new THREE.Mesh(geos.bile, mats.bile)
    m.position.set(player.x + dir.x * 0.6, 1.25, player.z + dir.z * 0.6)
    scene.add(m)
    fxObjs.push({ kind: 'bile', mesh: m, vel: dir.multiplyScalar(15), life: 1.6 })
    audio.spit()
  }

  // Kontakt beim Dash/Slide
  const touched = new Set()
  let wasDashing = false
  let wasSliding = false
  function updateContact() {
    const dashing = ctx.dashing()
    const sliding = ctx.sliding()
    if ((dashing && !wasDashing) || (sliding && !wasSliding)) touched.clear()
    wasDashing = dashing
    wasSliding = sliding
    if (!dashing && !sliding) return
    const knock = dashing && has('dashKnock')
    const cut = dashing && has('dashCut')
    const legs = sliding && has('slideCut')
    if (!knock && !cut && !legs) return
    for (const e of ctx.enemies) {
      if (!e.alive || e.removed || touched.has(e)) continue
      if (Math.hypot(e.x - player.x, e.z - player.z) > 1.25 + e.radius) continue
      touched.add(e)
      const dir = new THREE.Vector3(e.x - player.x, 0.1, e.z - player.z).normalize()
      if (cut) ctx.hitEnemy(e, 'chest', 35 * has('dashCut'), dir, new THREE.Vector3(e.x, 1.1 * e.def.scale, e.z), CUT_W, new THREE.Vector3(0, 1, 0))
      if (legs) ctx.hitEnemy(e, LEGS[Math.floor(Math.random() * 2)], 30 * has('slideCut'), dir, new THREE.Vector3(e.x, 0.35, e.z), { ...CUT_W, limbMult: 3.4 }, new THREE.Vector3(dir.z, 0, -dir.x).normalize())
      if (knock && e.alive) {
        e.push = new THREE.Vector3(dir.x, 0, dir.z).multiplyScalar(8)
        e.stun = Math.max(e.stun ?? 0, 0.6)
      }
      audio.impact(cut || legs ? 'cut' : 'blunt', 1, !e.alive)
    }
    ctx.resolveOverkill()
  }

  // ---------- aktive Items ----------
  function addCharge(n) {
    const a = inv.active
    if (!a || a.charge >= a.max) return
    a.charge = Math.min(a.max, a.charge + n)
    if (a.charge >= a.max) audio.charged()
  }

  /** Parade (engine.js): lädt das aktive Item um 1 */
  function onParry() {
    if (inv?.active) addCharge(1)
  }

  function useActive() {
    const a = inv?.active
    if (!a) return
    if (a.charge < a.max) return refuse('NOCH NICHT GELADEN')
    const effect = ITEMS[a.id].effects[0]
    const ok = ACTIVES[effect]?.()
    if (ok === false) return refuse('NICHTS IN REICHWEITE')
    a.charge = 0
    track('active', { id: a.id })
    audio.active()
    ctx.jolt(0.5)
  }

  const corpsesNear = (r) => ctx.enemies.filter((e) => !e.alive && !e.removed && Math.hypot(e.x - player.x, e.z - player.z) < r)
  const ACTIVES = {
    reroll() {
      let n = 0
      for (const o of floorObjs) {
        if (o.kind !== 'pedestal' || o.content?.type !== 'item' || Math.sqrt(dist2(o)) > 10) continue
        const it = ITEMS[o.content.id]
        const id = drawItem(o.pool ?? 'schatz', { floor: ctx.dungeon.floor, rng, type: it.type === 'passive' ? null : it.type })
        if (!id) continue
        setContent(o, { type: 'item', id })
        ctx.blood.mist(tmp.set(o.x, 1.3, o.z), up, 0.6)
        n++
      }
      return n > 0
    },
    grinder() {
      const list = corpsesNear(10)
      if (!list.length) return false
      for (const e of list) {
        for (let i = 0; i < 3; i++) ctx.spawnGlob(e.x, 1, e.z)
        ctx.blood.spray(tmp.set(e.x, 0.6, e.z), up, 50, 4, 0.5)
        ctx.removeEnemy(e)
      }
      audio.sever()
      return true
    },
    bell() {
      audio.bell()
      let n = 0
      for (const e of ctx.enemies) {
        if (!e.alive || e.removed || Math.hypot(e.x - player.x, e.z - player.z) > 10) continue
        e.fear = Math.max(e.fear ?? 0, e.def.boss ? 1.5 : 4)
        n++
      }
      return true
    },
    rage() {
      rageT = time() + 6
      addTemp('rage', 6, { mul: { swing: 2 } })
      banner = { title: 'WUTSPRITZE', text: 'Rot sehen.', until: time() + 2 }
      return true
    },
    corpseBomb() {
      const f = ctx.forward()
      let best = null
      let bestD = 16
      for (const e of corpsesNear(15)) {
        const dx = e.x - player.x
        const dz = e.z - player.z
        const d = Math.hypot(dx, dz)
        if ((dx * f.x + dz * f.z) / (d * Math.hypot(f.x, f.z) || 1) < 0.8 || d >= bestD) continue
        best = e
        bestD = d
      }
      if (!best) return false
      const pos = new THREE.Vector3(best.x, 0.7, best.z)
      ctx.explodeEnemy(best, new THREE.Vector3(best.x - player.x, 0.5, best.z - player.z).normalize())
      blast(pos, 3.5, 60, { selfDamage: true })
      return true
    },
    grapple() {
      const f = ctx.forward()
      let best = null
      let bestScore = 0.93
      for (const e of ctx.enemies) {
        if (!e.alive || e.removed) continue
        const dx = e.x - player.x
        const dz = e.z - player.z
        const d = Math.hypot(dx, dz)
        if (d > 14 || d < 1.5) continue
        const dot = (dx * f.x + dz * f.z) / (d * (Math.hypot(f.x, f.z) || 1))
        if (dot > bestScore && lineOfSight(ctx.dungeon, player.x, player.z, e.x, e.z)) {
          best = e
          bestScore = dot
        }
      }
      if (!best) return false
      const dx = best.x - player.x
      const dz = best.z - player.z
      const d = Math.hypot(dx, dz)
      const speed = 26
      player.vx = (dx / d) * speed
      player.vz = (dz / d) * speed
      const t = Math.max(0.05, (d - 1.3) / speed)
      player.dashT = t
      const target = best
      timers.push({ t, fn: () => {
        player.vx *= 0.2
        player.vz *= 0.2
        if (!target.alive || target.removed) return
        target.stun = Math.max(target.stun ?? 0, 1.2)
        ctx.hitEnemy(target, 'chest', 12, new THREE.Vector3(dx / d, 0.1, dz / d), new THREE.Vector3(target.x, 1.2 * target.def.scale, target.z), { ...BLAST_W, kind: 'blunt' }, null)
        ctx.resolveOverkill()
        audio.impact('blunt', 1.6, false)
        ctx.shake(0.3)
      } })
      audio.dash()
      return true
    },
  }

  // ---------- Ampullen ----------
  function useAmpulle() {
    if (!inv?.ampullen.length) return
    const color = inv.ampullen.shift()
    const effect = ampulleMap[color]
    track('ampulle', { effect })
    const first = !inv.known.has(color)
    inv.known.add(color)
    audio.drink()
    banner = { title: AMPULLEN[effect].name.toUpperCase(), text: first ? 'Jetzt weißt du es.' : '', desc: AMPULLEN[effect].desc, until: time() + 3 }
    switch (effect) {
      case 'heilung':
        player.hp = Math.min(player.maxHp, player.hp + 40)
        break
      case 'blutrausch':
        addTemp('rush', 10, { mul: { damage: 1.3 } })
        break
      case 'panzer':
        player.armor += 15
        break
      case 'hellsicht':
        if (floorState) floorState.revealed = true
        break
      case 'glueck':
        inv.luck += 1
        ctx.recompute()
        break
      case 'brechreiz':
        for (const s of [-0.18, 0, 0.18]) spitBile(s)
        break
      case 'schwindel':
        dizzy = time() + 5
        break
      case 'bleifuss':
        addTemp('lead', 0, { mul: { move: 0.9 } }, true)
        break
    }
  }

  // ---------- Schleife ----------
  function update(dt, rawDt) {
    if (!inv || !floorState) return
    const t = time()
    // Timer
    for (let i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt
      if (timers[i].t <= 0) {
        const fn = timers[i].fn
        timers.splice(i, 1)
        fn()
      }
    }
    // Zeit-Effekte
    const expired = temps.filter((x) => x.until <= t)
    if (expired.length) {
      temps = temps.filter((x) => x.until > t)
      ctx.recompute()
    }
    worldSlow = Math.max(0, worldSlow - rawDt)
    blastLightT = Math.max(0, blastLightT - rawDt)
    blastLight.intensity = blastLightT > 0 ? 70 * (blastLightT / 0.18) : 0
    if (dizzy > t) {
      ctx.camFx.roll.v += Math.sin(t * 2.3) * 22 * dt
      ctx.camFx.yaw.v += Math.sin(t * 1.7 + 1) * 10 * dt
    }
    // Blutmond: ohne Kampf blutet man aus
    if (has('bloodMoon') && t - lastCombat > 5 && player.hp > 1 && ctx.mode() === 'play') player.hp = Math.max(1, player.hp - dt)
    // Blutung
    for (const e of ctx.enemies) {
      if (e.ring) {
        if (e.alive && !e.removed) e.ring.position.set(e.x, 0.04, e.z)
        else {
          e.ring.removeFromParent()
          e.ring = null
        }
      }
      if (!e.bleed || !e.alive || e.removed) continue
      e.bleed.t -= dt
      e.hp -= e.bleed.dps * dt
      if (Math.random() < dt * 6) ctx.blood.spray(tmp.set(e.x, 1 * e.def.scale, e.z), tmp.clone().set(0, -1, 0), 3, 1, 0.3)
      if (e.hp <= 0) ctx.kill(e, e.lastDir, null)
      if (e.bleed?.t <= 0) e.bleed = null
    }
    // Aasfresser: Leichen in der Nähe heilen langsam
    if (has('carrion') && player.hp < player.maxHp) {
      for (const e of corpsesNear(1.6)) {
        e.eaten = e.eaten ?? 0
        if (e.eaten >= 20) continue
        const h = Math.min(4 * dt, 20 - e.eaten)
        e.eaten += h
        player.hp = Math.min(player.maxHp, player.hp + h)
        break
      }
    }
    updateContact()
    updateObjects(dt, t)
    updateFx(dt)
    updateRooms(dt)
  }

  function updateObjects(dt, t) {
    const revealed = floorState.revealed || (has('candle') && ctx.flashlightOn())
    crackMat.emissiveIntensity += ((revealed ? 1.6 : 0) - crackMat.emissiveIntensity) * Math.min(1, dt * 3)
    for (let i = floorObjs.length - 1; i >= 0; i--) {
      const o = floorObjs[i]
      if (o.kind === 'pedestal') {
        o.holder.rotation.y += dt * 1.4
        o.holder.position.y = 1.3 + Math.sin(t * 2.2 + o.x) * 0.05
        const d = Math.sqrt(dist2(o))
        if (o.needLeave && d > 1.4) o.needLeave = false
        if (d < PICK_R + 0.1) tryPedestal(o)
      } else if (o.kind === 'loose') {
        o.age += dt
        const m = o.mesh
        o.vel.y -= 12 * dt
        const d = Math.hypot(player.x - m.position.x, player.z - m.position.z)
        if (o.age > 0.5 && d < 2.2 && o.type !== 'ampulle') {
          o.vel.x += ((player.x - m.position.x) / d) * 30 * dt
          o.vel.z += ((player.z - m.position.z) / d) * 30 * dt
        }
        o.vel.x *= 1 - dt * 2
        o.vel.z *= 1 - dt * 2
        const nx = m.position.x + o.vel.x * dt
        const nz = m.position.z + o.vel.z * dt
        if (!isWall(ctx.dungeon, Math.floor(nx / TILE), Math.floor(nz / TILE))) {
          m.position.x = nx
          m.position.z = nz
        } else o.vel.x = o.vel.z = 0
        m.position.y += o.vel.y * dt
        if (m.position.y < 0.16) {
          m.position.y = 0.16
          o.vel.y = Math.abs(o.vel.y) * 0.35
        }
        m.rotation.y += dt * 3
        if (o.age > 0.35 && d < PICK_R) {
          if (o.type === 'tooth') {
            inv.teeth++
            track('teeth', { n: 1 })
            audio.tooth()
          } else if (o.type === 'key') {
            inv.keys++
            track('key', {})
            audio.key()
            ctx.addFeed('+1 SCHLÜSSEL', '#ffd84a')
          } else {
            if (inv.ampullen.length >= AMPULLE_SLOTS) continue
            inv.ampullen.push(o.color)
            audio.pickup()
            ctx.addFeed(inv.known.has(o.color) ? AMPULLEN[ampulleMap[o.color]].name.toUpperCase() : `AMPULLE (${AMPULLE_LABEL[o.color]})`, AMPULLE_COLOR[o.color])
          }
          m.removeFromParent()
          floorObjs.splice(i, 1)
        }
      } else if (o.kind === 'chest') {
        if (!o.open && Math.sqrt(dist2(o)) < PICK_R + 0.25) openChest(o)
      } else if (o.kind === 'gate') {
        o.mesh.position.y += (o.target - o.mesh.position.y) * Math.min(1, dt * 3)
        if (o.closed && o.needsKey && Math.sqrt(dist2(o)) < 1.9) {
          if (inv.keys > 0) {
            inv.keys--
            track('key', { used: true })
            o.needsKey = false
            audio.key()
            setGate(o, false)
          } else refuse('VERSCHLOSSEN – SCHLÜSSEL NÖTIG')
        }
      }
    }
    // Dornenpforte: jeder Durchgang kostet Leben
    const ptx = Math.floor(player.x / TILE)
    const pty = Math.floor(player.z / TILE)
    for (const o of floorState.curse) {
      const on = ptx === o.tx && pty === o.ty
      if (on && !o.inside) {
        ctx.hurtPlayer(ROOMS.curse.cost, player.x + o.room.door.dx, player.z + o.room.door.dy, null, 'dornen')
        track('room', { role: 'curse', state: 'done' })
        ctx.blood.spray(tmp.set(player.x, 1.2, player.z), up, 30, 2.5, 0.4)
        say('DIE DORNEN REISSEN DICH AUF', 1.5)
      }
      o.inside = on
    }
  }

  function updateFx(dt) {
    for (let i = fxObjs.length - 1; i >= 0; i--) {
      const o = fxObjs[i]
      o.life -= dt
      if (o.kind === 'blast') {
        const k = 1 - o.life / o.max
        o.mesh.scale.setScalar(o.r * (0.25 + 0.75 * k))
        if (!o.shared) o.mesh.material.opacity = 0.9 * (1 - k)
      } else if (o.kind === 'line') o.mesh.material.opacity = Math.max(0, o.life / 0.18)
      else if (o.kind === 'debris') {
        o.vel.y -= 14 * dt
        o.mesh.position.addScaledVector(o.vel, dt)
        if (o.mesh.position.y < 0.09) {
          o.mesh.position.y = 0.09
          o.vel.multiplyScalar(0.4)
          o.vel.y = Math.abs(o.vel.y) * 0.3
        }
      } else if (o.kind === 'bile') {
        o.mesh.position.addScaledVector(o.vel, dt)
        const p = o.mesh.position
        let done = isWall(ctx.dungeon, Math.floor(p.x / TILE), Math.floor(p.z / TILE))
        for (const e of ctx.enemies) {
          if (done) break
          if (!e.alive || e.removed || Math.hypot(e.x - p.x, e.z - p.z) > 0.45 + e.radius) continue
          ctx.hitEnemy(e, 'chest', 30, o.vel.clone().normalize(), p.clone(), BILE_W, null)
          ctx.resolveOverkill()
          done = true
        }
        if (done) o.life = 0
      }
      if (o.life <= 0) {
        o.mesh.removeFromParent()
        if (o.kind === 'blast' && !o.shared) o.mesh.material.dispose()
        if (o.kind === 'line') o.mesh.geometry.dispose()
        fxObjs.splice(i, 1)
      }
    }
  }

  // Schlachtgrube: Gitter zu, 3 Wellen, dann ein Item
  function updateRooms(dt) {
    const ptx = Math.floor(player.x / TILE)
    const pty = Math.floor(player.z / TILE)
    // Analyse: welche Sonderräume betreten Spieler überhaupt?
    for (const r of ctx.dungeon.special) {
      if (r.entered || ptx < r.x || ptx >= r.x + r.w || pty < r.y || pty >= r.y + r.h) continue
      r.entered = true
      track('room', { role: r.role, state: 'entered' })
    }
    for (const pit of floorState.pitRooms) {
      const r = pit.room
      const inside = ptx >= r.x && ptx < r.x + r.w && pty >= r.y && pty < r.y + r.h
      if (pit.state === 'idle' && inside) {
        pit.state = 'fight'
        setGate(pit.gate, true)
        say('SCHLACHTGRUBE – ÜBERLEBE', 2.5)
        pit.delay = 0.8
      } else if (pit.state === 'fight') {
        if (pit.delay > 0) {
          pit.delay -= dt
          if (pit.delay <= 0) spawnWave(pit)
          continue
        }
        if (pit.list.every((e) => !e.alive)) {
          if (pit.wave >= ROOMS.pit.waves) {
            pit.state = 'done'
            track('room', { role: 'pit', state: 'done' })
            setGate(pit.gate, false)
            const pool = rng() < 0.3 ? 'boss' : 'schatz'
            spawnPedestal(r.cx, r.cy, { type: 'item', id: drawItem(pool, { floor: ctx.dungeon.floor, rng }) }, { pool })
            say('GRUBE BEZWUNGEN', 2.5)
          } else pit.delay = 1.2
        }
      }
    }
  }
  function spawnWave(pit) {
    const r = pit.room
    const floor = ctx.dungeon.floor
    pit.wave++
    pit.list = []
    const n = 2 + pit.wave + Math.floor(floor / 4)
    const ptx = Math.floor(player.x / TILE)
    const pty = Math.floor(player.z / TILE)
    for (let i = 0; i < n; i++) {
      let tx = 0
      let ty = 0
      for (let k = 0; k < 20; k++) {
        tx = r.x + Math.floor(rng() * r.w)
        ty = r.y + Math.floor(rng() * r.h)
        if (Math.abs(tx - ptx) + Math.abs(ty - pty) >= 2) break
      }
      const roll = rng()
      const type = pit.wave === ROOMS.pit.waves && i === 0 ? 'brute' : roll < 0.35 ? 'spitter' : 'ghoul'
      const e = ctx.spawnEnemy({ type, x: tx, y: ty })
      e.state = 'chase'
      pit.list.push(e)
      ctx.blood.spray(tmp.set(e.x, 0.1, e.z), up, 25, 3, 0.5)
    }
    audio.growl(0, 0.8)
  }

  // ---------- HUD ----------
  function nearestPrompt() {
    let best = null
    let bestD = PROMPT_R * PROMPT_R
    for (const o of floorObjs) {
      if (o.kind !== 'pedestal' && o.kind !== 'chest' && o.kind !== 'gate' && o.kind !== 'crack') continue
      const d = dist2(o)
      if (d >= bestD) continue
      if (o.kind === 'pedestal' && !o.content) continue
      if (o.kind === 'chest' && o.open) continue
      if (o.kind === 'gate' && !o.needsKey) continue
      if (o.kind === 'crack' && (o.broken || !(floorState.revealed || (has('candle') && ctx.flashlightOn())))) continue
      best = o
      bestD = d
    }
    if (!best) return null
    if (best.kind === 'chest') return best.free ? { text: 'TRUHE', desc: 'Lauf dagegen, um sie zu öffnen.' } : { text: 'EISERNE TRUHE · SCHLÜSSEL', desc: 'Öffnet sich mit einem Schlüssel: Zähne, Schlüssel, Ampullen, manchmal mehr.' }
    if (best.kind === 'gate') return { text: 'GITTER · SCHLÜSSEL', desc: 'Öffnet sich mit einem Schlüssel.' }
    if (best.kind === 'crack') return { text: 'BRÜCHIGE MAUER', desc: 'Bricht unter einem stumpfen Wuchtschlag, einer Explosion oder Schrot aus nächster Nähe.' }
    const c = best.content
    let name = c.type === 'item' ? ITEMS[c.id].name.toUpperCase() : c.type === 'key' ? 'SCHLÜSSEL' : c.type === 'health' ? 'VERBAND +25' : c.type === 'teeth' ? `${c.amount} ZÄHNE` : inv.known.has(c.color) ? AMPULLEN[ampulleMap[c.color]].name.toUpperCase() : `AMPULLE (${AMPULLE_LABEL[c.color]})`
    if (best.pact && c.type === 'item') {
      const p = pactPrice(ITEMS[c.id], player.maxHp)
      name += p.hp ? ` · −${p.hp} MAX-HP` : ` · ${p.teeth} ZÄHNE`
    } else if (best.price?.teeth) name += ` · ${best.price.teeth} ZÄHNE`
    const desc = c.type === 'item' ? describe(c.id) : c.type === 'key' ? 'Öffnet Gitter und eiserne Truhen.' : c.type === 'health' ? 'Heilt 25 Leben.' : c.type === 'teeth' ? 'Zähne sind die Währung beim Krämer.' : inv.known.has(c.color) ? AMPULLEN[ampulleMap[c.color]].desc : 'Unbekannte Wirkung – erst nach dem Trinken weißt du es (Taste Q).'
    return { text: name, desc }
  }

  const itemView = (id) => ({ id, name: ITEMS[id].name, short: ITEMS[id].short, desc: describe(id), icon: ITEMS[id].icon })
  function hud() {
    if (!inv) return null
    const t = time()
    return {
      teeth: inv.teeth,
      keys: inv.keys,
      active: inv.active ? { ...itemView(inv.active.id), charge: inv.active.charge, max: inv.active.max } : null,
      talisman: inv.talisman ? itemView(inv.talisman) : null,
      ampullen: inv.ampullen.map((c) => ({ color: AMPULLE_COLOR[c], name: inv.known.has(c) ? AMPULLEN[ampulleMap[c]].name : null, desc: inv.known.has(c) ? AMPULLEN[ampulleMap[c]].desc : null })),
      items: inv.passives.map(itemView),
      sets: sets.map((s) => ({ name: SETS[s].name, desc: SETS[s].desc })),
      banner: banner && banner.until > t ? { title: banner.title, text: banner.text, desc: banner.desc ?? '', big: !!banner.big, id: banner.until } : null,
      prompt: floorState && ctx.mode() === 'play' ? nearestPrompt() : null,
      slowWorld: worldSlow > 0,
    }
  }

  function dispose() {
    clearFloor()
    blastLight.removeFromParent()
    for (const g of Object.values(geos)) g.dispose()
    for (const m of Object.values(mats)) m.dispose()
    for (const m of matCache.values()) m.dispose()
    crackMat.dispose()
    crackTex.map.dispose()
    crackTex.glow.dispose()
  }

  return {
    newRun,
    setupFloor,
    clearFloor,
    update,
    statSources,
    modifyDamage,
    onHit,
    onMeleeHit,
    onSever,
    onDecap,
    onKill,
    onExplode,
    onStrike,
    onStrikeEnd,
    onShotgun,
    onHurt,
    tryRevive,
    onExitOpen,
    onFloorLeave,
    useActive,
    useAmpulle,
    onParry,
    hud,
    dispose,
    get worldScale() {
      return worldSlow > 0 ? 0.4 : 1
    },
    get globMul() {
      return has('gluttony') ? 2 : 1
    },
    get globRadius() {
      return has('globMagnet') ? 8 : 3.5
    },
    get crateHealMul() {
      return has('gluttony') ? 0.5 : 1
    },
    get ammoDropBonus() {
      return has('ammoDrops') ? 0.08 * has('ammoDrops') : 0
    },
    get crateAmmoMul() {
      return has('fullCrates') ? 1.5 : 1
    },
    get runStats() {
      return { ...stats }
    },
    get inventory() {
      return inv
    },
    /** für Tests/Debug */
    debug: {
      get objects() {
        return floorObjs
      },
      get floor() {
        return floorState
      },
      get pools() {
        return pools
      },
      takeItem: (id) => takeItem(id, 0, 'debug'),
      blast: (x, z, r = 3, dmg = 50) => blast(new THREE.Vector3(x, 0.7, z), r, dmg),
    },
  }
}

// Stein mit Rissen (Farbe) und dieselben Risse als Leuchtmaske
function makeCrackTextures() {
  const size = 128
  const mk = () => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    return c
  }
  const a = mk()
  const g = mk()
  const ca = a.getContext('2d')
  const cg = g.getContext('2d')
  ca.fillStyle = '#4a4440'
  ca.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) {
    const v = 50 + Math.floor(Math.random() * 40)
    ca.fillStyle = `rgb(${v},${v - 4},${v - 8})`
    ca.fillRect(Math.random() * size, Math.random() * size, 3, 3)
  }
  // Blockfugen
  ca.strokeStyle = '#2a2624'
  ca.lineWidth = 2
  for (let y = 0; y < size; y += 32) {
    ca.beginPath()
    ca.moveTo(0, y)
    ca.lineTo(size, y)
    ca.stroke()
    for (let x = (y / 32) % 2 ? 0 : 32; x < size; x += 64) {
      ca.beginPath()
      ca.moveTo(x, y)
      ca.lineTo(x, y + 32)
      ca.stroke()
    }
  }
  cg.fillStyle = '#000'
  cg.fillRect(0, 0, size, size)
  // Risse
  for (const ctx2 of [ca, cg]) {
    ctx2.strokeStyle = ctx2 === ca ? '#120e0c' : '#ffffff'
    ctx2.lineWidth = ctx2 === ca ? 2 : 3
  }
  let seed = 7
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let k = 0; k < 5; k++) {
    let x = size * (0.3 + r() * 0.4)
    let y = size * (0.3 + r() * 0.4)
    const pts = [[x, y]]
    for (let i = 0; i < 7; i++) {
      x += (r() - 0.5) * 36
      y += (r() - 0.5) * 36
      pts.push([x, y])
    }
    for (const ctx2 of [ca, cg]) {
      ctx2.beginPath()
      ctx2.moveTo(pts[0][0], pts[0][1])
      for (const [px, py] of pts) ctx2.lineTo(px, py)
      ctx2.stroke()
    }
  }
  const tex = (c, color) => {
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1, WALL_H / TILE)
    t.magFilter = THREE.NearestFilter
    return t
  }
  return { map: tex(a, true), glow: tex(g, true) }
}

