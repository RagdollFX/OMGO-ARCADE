// OMGO ZOMBIES: Spiellogik und Darstellung. Endloser Top-down-Arena-Shooter mit Roguelike-Build:
// Zombies lassen XP-Kristalle fallen, jedes Level-up bietet drei Upgrade-Karten (Werte, neue
// Waffen, Waffenstufen, Evolutionen, Mastery). Alle 10 Wellen kommt ein Boss.
//
// Die Logik läuft in festen Schritten (120 Hz) auf der Bodenebene (x/z), three.js zeigt sie in 3D.
// Gegner finden über ein Flussfeld (pathfinding.js) zum Spieler, Barrikaden des Spielers und Fässer
// machen sie langsamer oder werden von ihnen eingerissen. Balancing in config.js, Build-Logik in
// progression.js, Bestenliste und Skins in records.js.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  HALF_W, HALF_D, COLS, ROWS, SPAWNS, START_BARRELS,
  buildArena, createGrid, cellX, cellZ, cellIndex, inGrid, cellCenterX, cellCenterZ,
} from './arena'
import { createFlowField } from './pathfinding'
import { createCrowd, createPlayerModel, enemyPalette } from './characters'
import { createEffects } from './effects'
import {
  PLAYER, WEAPONS, ENEMIES, ELITE, BOSS, GADGET, BARREL, HEALTH_PACK, XP_ORB, SKINS,
  WAVE_BREAK, FIRST_BREAK, REGEN_KILLS, MASTERY_REGEN_KILLS,
  enemyStats, waveRoster, spawnDuration, maxActive, isBossWave, bossIndex, bossHp, bossDamage,
  bossExtraMechanics, hpMultiplier, damageMultiplier, xpNext, scoreMultiplier, waveClearScore,
} from './config'
import { createBuild, playerStats, weaponStats, rollCards, applyCard, buildSummary } from './progression'
import { saveRun, loadBest, loadBestWave, loadSkins, unlockSkins, loadSkin, saveSkin } from './records'

const STEP = 1 / 120
const SLIME = 0x7dff3a
const POISON = 0x9dff3a
const GUN_HEIGHT = 0.95
const CROWD_MAX = 180
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
const PALETTES = Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, enemyPalette(v)]))
const ELITE_PALETTES = Object.fromEntries(
  Object.entries(ENEMIES).map(([k, v]) => [k, enemyPalette({ ...v, shirt: ELITE.shirt, eye: ELITE.eye })]),
)
const BOSS_MOVES = ['charge', 'slam', 'nova', 'summon', 'poison']

const rand = (a, b) => a + Math.random() * (b - a)
const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
const roman = (n) => ROMAN[n] || String(n)

export function createGame(canvas, { onHud } = {}) {
  // ---------- Renderer und Szene ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x120a24)
  scene.fog = new THREE.Fog(0x120a24, 26, 58)

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200)
  const arena = buildArena(scene)
  const crowd = createCrowd(scene, CROWD_MAX)
  const hero = createPlayerModel(scene)
  const fx = createEffects(scene)

  // Warmes Licht am Spieler, Mündungsfeuer
  const playerLight = new THREE.PointLight(0xffd9a0, 6, 9, 1.4)
  const muzzleLight = new THREE.PointLight(0xffb13b, 0, 7, 1.6)
  scene.add(playerLight, muzzleLight)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.45, 0.82)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  // ---------- Barrikaden, Fässer, Health-Packs ----------
  const disposables = []
  const keep = (x) => (disposables.push(x), x)
  const wallGeo = keep(new RoundedBoxGeometry(0.98, 1.15, 0.98, 2, 0.05))
  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a4f6a, metalness: 0.7, roughness: 0.35 }))
  const stripGeo = keep(new THREE.BoxGeometry(1.0, 0.08, 1.0))
  const stripMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc547).multiplyScalar(2), toneMapped: false }))
  const barrelGeo = keep(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 20))
  const barrelMat = keep(new THREE.MeshStandardMaterial({ color: 0xc0262b, metalness: 0.55, roughness: 0.35 }))
  const barrelRingGeo = keep(new THREE.TorusGeometry(0.37, 0.035, 6, 24))
  const barrelGlowMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff8a20).multiplyScalar(2.2), toneMapped: false }))
  const pickupGeo = keep(new RoundedBoxGeometry(0.55, 0.42, 0.55, 2, 0.06))
  const healthMat = keep(new THREE.MeshStandardMaterial({ color: 0xf2f2f8, metalness: 0.1, roughness: 0.4, emissive: 0x3dff9e, emissiveIntensity: 0.3 }))
  const crossGeo = keep(new THREE.BoxGeometry(0.36, 0.1, 0.1))
  const crossMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a3a).multiplyScalar(2), toneMapped: false }))

  function makeWallMesh() {
    const g = new THREE.Group()
    const body = new THREE.Mesh(wallGeo, wallMat)
    body.position.y = 0.575
    body.castShadow = body.receiveShadow = true
    const strip = new THREE.Mesh(stripGeo, stripMat)
    strip.position.y = 0.9
    g.add(body, strip)
    return g
  }

  function makeBarrelMesh() {
    const g = new THREE.Group()
    const body = new THREE.Mesh(barrelGeo, barrelMat)
    body.position.y = 0.475
    body.castShadow = body.receiveShadow = true
    for (const y of [0.25, 0.7]) {
      const ring = new THREE.Mesh(barrelRingGeo, barrelGlowMat)
      ring.rotation.x = Math.PI / 2
      ring.position.y = y
      g.add(ring)
    }
    g.add(body)
    return g
  }

  function makeHealthMesh(big) {
    const g = new THREE.Group()
    const box = new THREE.Mesh(pickupGeo, healthMat)
    box.castShadow = true
    const a = new THREE.Mesh(crossGeo, crossMat)
    a.position.y = 0.22
    const b = a.clone()
    b.rotation.y = Math.PI / 2
    g.add(box, a, b)
    if (big) g.scale.setScalar(1.35)
    return g
  }

  // ---------- Raster und Wegfindung ----------
  const solid = createGrid()
  const blocked = new Uint8Array(COLS * ROWS) // Barrikaden/Fässer
  const dyn = new Map() // Zellindex → Barrikade oder Fass
  const flow = createFlowField(solid)
  let flowDirty = true
  let flowCell = -1
  let flowTimer = 0

  const insideArena = (ix, iz) => {
    const x = cellCenterX(ix)
    const z = cellCenterZ(iz)
    return x > -HALF_W && x < HALF_W && z > -HALF_D && z < HALF_D
  }
  const playerBlocks = (ix, iz) => !inGrid(ix, iz) || !insideArena(ix, iz) || solid[cellIndex(ix, iz)] || dyn.has(cellIndex(ix, iz))
  const enemyBlocks = (ix, iz) => !inGrid(ix, iz) || solid[cellIndex(ix, iz)] || dyn.has(cellIndex(ix, iz))
  const bossBlocks = (ix, iz) => !inGrid(ix, iz) || solid[cellIndex(ix, iz)] === 2

  // Kreis gegen Rasterzellen: herausschieben, liefert die letzte berührte Zelle
  function collide(ent, r, blocks) {
    let hit = -1
    for (let iz = cellZ(ent.z - r); iz <= cellZ(ent.z + r); iz++) {
      for (let ix = cellX(ent.x - r); ix <= cellX(ent.x + r); ix++) {
        if (!blocks(ix, iz)) continue
        const minX = cellCenterX(ix) - 0.5
        const minZ = cellCenterZ(iz) - 0.5
        const nx = Math.max(minX, Math.min(ent.x, minX + 1))
        const nz = Math.max(minZ, Math.min(ent.z, minZ + 1))
        const dx = ent.x - nx
        const dz = ent.z - nz
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2)
          ent.x += (dx / d) * (r - d)
          ent.z += (dz / d) * (r - d)
        } else {
          // Mittelpunkt in der Zelle: auf kürzestem Weg hinaus
          const cx = cellCenterX(ix)
          const cz = cellCenterZ(iz)
          if (Math.abs(ent.x - cx) > Math.abs(ent.z - cz)) ent.x = cx + Math.sign(ent.x - cx || 1) * (0.5 + r)
          else ent.z = cz + Math.sign(ent.z - cz || 1) * (0.5 + r)
        }
        hit = cellIndex(ix, iz)
      }
    }
    return hit
  }

  // Sichtlinie: keine Kisten/Absperrungen dazwischen
  function lineClear(x0, z0, x1, z1) {
    const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4)
    for (let i = 1; i < steps; i++) {
      const t = i / steps
      const ix = cellX(x0 + (x1 - x0) * t)
      const iz = cellZ(z0 + (z1 - z0) * t)
      if (inGrid(ix, iz) && solid[cellIndex(ix, iz)] === 1) return false
    }
    return true
  }

  // ---------- Spielzustand ----------
  const keys = new Set()
  const pointer = new THREE.Vector2()
  const aim = new THREE.Vector3()
  const raycaster = new THREE.Raycaster()
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GUN_HEIGHT)
  let firing = false

  let state
  let build
  let best = loadBest()
  let bestWave = loadBestWave()
  let skinId = loadSkin()
  let skinsUnlocked = loadSkins()
  let time = 0
  let shake = 0
  let frame = 0
  let lastTime = 0
  let accumulator = 0
  let lastHud = ''
  let nextId = 1

  function reset() {
    for (const obj of dyn.values()) scene.remove(obj.mesh)
    dyn.clear()
    blocked.fill(0)
    state?.pickups.forEach((p) => scene.remove(p.mesh))
    fx.clear()

    build = createBuild()
    state = {
      phase: 'break', // 'break' | 'wave' | 'over'
      paused: false,
      wave: 0,
      breakTimer: FIRST_BREAK,
      roster: [],
      spawnTimer: 0,
      spawnInterval: 1,
      bossTimer: 0, // > 0: Boss kommt gleich
      score: 0,
      kills: 0,
      bosses: 0,
      runTime: 0,
      level: 1,
      xp: 0,
      picks: [], // ausstehende Level-up-Auswahlen ('level' | 'boss')
      choice: null, // offene Auswahl { source, cards, replace }
      stats: null,
      wstats: [],
      active: 0,
      gadget: GADGET.start,
      regenKills: 0,
      masterKills: 0,
      player: {
        x: 0, z: 4, vx: 0, vz: 0, yaw: Math.PI, hp: PLAYER.hp, maxHp: PLAYER.hp, phase: 0, moving: 0,
        recoil: 0, hurt: 0, invuln: 0, cooldown: 0, dead: false,
      },
      enemies: [],
      bullets: [],
      flames: [],
      blobs: [],
      pools: [],
      orbs: [],
      vacuum: false,
      pickups: [],
      boss: null,
      banner: { title: 'OMGO ZOMBIES', sub: 'Wie viele Wellen schaffst du?', t: FIRST_BREAK },
      message: null,
      pendingBlasts: [],
      pendingSlams: [],
      result: null,
    }
    refreshStats()
    for (const [x, z] of START_BARRELS) placeObject('barrel', cellX(x), cellZ(z))
    hero.setWeapon(build.slots[0].id)
    flowDirty = true
  }

  // Abgeleitete Werte nach jeder Änderung am Build neu berechnen
  function refreshStats() {
    state.stats = playerStats(build)
    state.wstats = build.slots.map((slot) => weaponStats(build, slot, state.stats))
    state.player.maxHp = state.stats.maxHp
    state.player.hp = Math.min(state.player.hp, state.player.maxHp)
    build.slots.forEach((slot, i) => {
      const size = state.wstats[i].mag
      if (!slot.filled) {
        slot.mag = size
        slot.filled = true
      } else if (slot.size && size > slot.size) {
        slot.mag += size - slot.size // größeres Magazin wird direkt aufgefüllt
      }
      slot.size = size
    })
  }

  const activeSlot = () => build.slots[state.active]
  const activeWeapon = () => state.wstats[state.active]

  function selectWeapon(index) {
    if (!build.slots[index] || state.active === index || state.phase === 'over') return
    activeSlot().reload = 0 // Wechsel bricht das Nachladen ab
    state.active = index
    hero.setWeapon(build.slots[index].id)
  }

  function cycleWeapon(dir) {
    const n = build.slots.length
    if (n > 1) selectWeapon((state.active + dir + n) % n)
  }

  function startReload() {
    const slot = activeSlot()
    const w = activeWeapon()
    if (slot.reload > 0 || slot.mag >= w.mag) return
    slot.reload = w.reload
  }

  function message(text, t = 2.2) {
    state.message = { text, t }
  }

  // ---------- Wellen ----------
  function startWave() {
    state.wave++
    state.phase = 'wave'
    state.roster = waveRoster(state.wave)
    state.spawnInterval = spawnDuration(state.wave) / state.roster.length
    state.spawnTimer = 0.4
    state.vacuum = false
    if (state.wave > 1) state.gadget = Math.min(GADGET.max, state.gadget + GADGET.perWave)
    const boss = isBossWave(state.wave)
    state.bossTimer = boss ? BOSS.spawnDelay : 0
    state.banner = boss
      ? { title: `WELLE ${state.wave}`, sub: `BOSS NAHT: KOLOSS ${roman(bossIndex(state.wave))}`, t: 3, boss: true }
      : { title: `WELLE ${state.wave}`, sub: `${state.roster.length} Zombies`, t: 2.2 }
  }

  function finishWave() {
    state.phase = 'break'
    state.breakTimer = WAVE_BREAK
    state.vacuum = true // liegengebliebene XP fliegen zum Spieler
    const bonus = Math.round(waveClearScore(state.wave))
    state.score += bonus
    state.banner = { title: 'WELLE GESCHAFFT', sub: `+${bonus} Punkte`, t: 2.2 }
    const skins = unlockSkins(state.wave)
    skinsUnlocked = loadSkins()
    if (skins.length) message(`SKIN FREIGESCHALTET: ${skins.map((s) => s.name).join(', ')}`, 4)
    // Nach einem Boss stehen die Fässer wieder
    if (isBossWave(state.wave)) {
      for (const [x, z] of START_BARRELS) {
        const ix = cellX(x)
        const iz = cellZ(z)
        if (!dyn.has(cellIndex(ix, iz)) && Math.hypot(state.player.x - x, state.player.z - z) > 1.5) placeObject('barrel', ix, iz)
      }
    }
  }

  function pickSpawn() {
    // Tor möglichst weit weg vom Spieler, mit etwas Zufall – Gegner erscheinen außerhalb des Sichtfelds
    const p = state.player
    return [...SPAWNS].sort(
      (a, b) => Math.hypot(b.x - p.x, b.z - p.z) * rand(0.6, 1.4) - Math.hypot(a.x - p.x, a.z - p.z) * rand(0.6, 1.4),
    )[0]
  }

  function spawnEnemy({ type, elite = false }, at = null, summoned = false) {
    const stats = enemyStats(type, state.wave, elite)
    const spawn = at ?? pickSpawn()
    const horizontal = spawn.side === 'north' || spawn.side === 'south'
    const grow = elite ? 1.12 : 1
    const e = {
      id: nextId++,
      type,
      stats,
      elite,
      summoned,
      hp: stats.hp,
      maxHp: stats.hp,
      x: spawn.x + (horizontal ? rand(-1.4, 1.4) : rand(-0.6, 0.6)),
      z: spawn.z + (horizontal ? rand(-0.6, 0.6) : rand(-1.4, 1.4)),
      vx: 0,
      vz: 0,
      yaw: 0,
      radius: stats.radius * grow,
      scale: stats.scale * grow,
      palette: elite ? ELITE_PALETTES[type] : PALETTES[type],
      phase: Math.random() * 6,
      attack: 0,
      attacking: false,
      attackCd: rand(0.2, 0.6),
      flash: 0,
      dying: 0,
      dead: false,
      lean: 0,
      lift: 0,
      seed: Math.random() * 10,
      boss: false,
      spitCd: rand(1, 2.5),
      knockX: 0,
      knockZ: 0,
      charge: 0,
      fuse: 0,
      burn: null,
    }
    state.enemies.push(e)
    return e
  }

  function spawnBoss() {
    const spawn = pickSpawn()
    const e = spawnEnemy({ type: 'boss' }, spawn)
    const horizontal = spawn.side === 'north' || spawn.side === 'south'
    e.boss = true
    e.hp = e.maxHp = bossHp(state.wave)
    e.stats = { ...e.stats, hp: e.hp, damage: bossDamage(state.wave) }
    // Der Boss bricht direkt durchs Tor in die Arena
    const inset = e.radius + 1
    if (spawn.side === 'north') e.z = -HALF_D + inset
    else if (spawn.side === 'south') e.z = HALF_D - inset
    else if (spawn.side === 'west') e.x = -HALF_W + inset
    else e.x = HALF_W - inset
    if (horizontal) e.x = spawn.x
    else e.z = spawn.z
    // Ab Welle 30 laufen weitere Mechaniken parallel zur Hauptattacke
    const extras = [...BOSS_MOVES].sort(() => Math.random() - 0.5).slice(0, bossExtraMechanics(state.wave))
    Object.assign(e, {
      ai: 'walk', aiTimer: 3, aiCount: 0, dirX: 0, dirZ: 0, hitPlayer: false, chain: 0, last: null,
      extras: extras.map((kind) => ({ kind, cd: rand(4, 6) })),
    })
    state.boss = e
    shake = 0.5
    message(`DER KOLOSS ${roman(bossIndex(state.wave))} IST DA!`, 2.5)
    fx.shockwave(e.x, e.z, 5, 0xff3dd8, 0.8)
  }

  // ---------- Barrikaden und Fässer ----------
  function placeObject(type, ix, iz) {
    const index = cellIndex(ix, iz)
    const mesh = type === 'wall' ? makeWallMesh() : makeBarrelMesh()
    const hp = type === 'wall' ? Math.round(GADGET.wallHp * damageMultiplier(Math.max(1, state.wave))) : BARREL.hp
    const obj = { type, ix, iz, index, x: cellCenterX(ix), z: cellCenterZ(iz), hp, mesh, pop: 0 }
    mesh.position.set(obj.x, 0, obj.z)
    mesh.rotation.y = type === 'barrel' ? Math.random() * 6 : 0
    scene.add(mesh)
    dyn.set(index, obj)
    blocked[index] = 1
    flowDirty = true
    return obj
  }

  function removeObject(obj) {
    if (!dyn.has(obj.index)) return
    dyn.delete(obj.index)
    blocked[obj.index] = 0
    scene.remove(obj.mesh)
    flowDirty = true
  }

  function damageObject(obj, amount) {
    if (!dyn.has(obj.index)) return
    obj.hp -= amount
    obj.pop = 1
    if (obj.hp > 0) return
    removeObject(obj)
    if (obj.type === 'barrel') {
      // Kettenreaktion leicht verzögert, damit es knallt statt zu verschmelzen
      state.pendingBlasts.push({
        x: obj.x, z: obj.z, t: 0.08, radius: BARREL.radius,
        damage: BARREL.damage * hpMultiplier(Math.max(1, state.wave)), color: 0xff6a20, selfDamage: BARREL.selfDamage,
      })
    } else {
      fx.burst({ x: obj.x, z: obj.z, count: 14, color: 0x4a4f6a, speed: 4, size: 0.2, life: 1 })
    }
  }

  function placeBarricade() {
    if (state.gadget <= 0 || state.phase === 'over') return
    const p = state.player
    const ix = cellX(p.x + Math.sin(p.yaw) * 1.25)
    const iz = cellZ(p.z + Math.cos(p.yaw) * 1.25)
    if (!inGrid(ix, iz) || !insideArena(ix, iz) || solid[cellIndex(ix, iz)] || dyn.has(cellIndex(ix, iz))) return
    const cx = cellCenterX(ix)
    const cz = cellCenterZ(iz)
    const overlaps = (x, z, r) => Math.abs(x - cx) < 0.5 + r && Math.abs(z - cz) < 0.5 + r
    if (overlaps(p.x, p.z, PLAYER.radius)) return
    if (state.enemies.some((e) => !e.dead && overlaps(e.x, e.z, e.radius))) return
    placeObject('wall', ix, iz)
    state.gadget--
    fx.burst({ x: cx, z: cz, y: 0.2, count: 8, color: 0x8a8fa8, speed: 2, size: 0.1, life: 0.5 })
  }

  // ---------- Schaden ----------
  function hurtPlayer(amount) {
    const p = state.player
    if (p.dead || state.phase === 'over' || p.invuln > 0 || amount <= 0) return
    p.hp -= amount * (1 - state.stats.armor)
    p.hurt = 1
    p.invuln = PLAYER.invulnerable
    shake = Math.max(shake, 0.18)
    fx.burst({ x: p.x, z: p.z, y: 1, count: 6, color: 0xff3a3a, speed: 3, size: 0.09, life: 0.5, glow: 1.5 })
    if (p.hp <= 0) {
      p.hp = 0
      p.dead = true
      fx.burst({ x: p.x, z: p.z, y: 1, count: 30, color: 0xffbe1a, speed: 6, size: 0.18, life: 1.4 })
      shake = 0.6
      endRun(false)
    }
  }

  function heal(amount) {
    const p = state.player
    p.hp = Math.min(p.maxHp, p.hp + amount)
  }

  // Run beenden und in die Bestenliste schreiben
  function endRun(aborted) {
    if (state.phase === 'over') return
    state.phase = 'over'
    state.choice = null
    state.picks.length = 0
    firing = false
    const run = {
      wave: state.wave,
      score: state.score,
      kills: state.kills,
      bosses: state.bosses,
      level: state.level,
      time: Math.round(state.runTime),
      aborted,
      date: Date.now(),
      ...buildSummary(build),
    }
    const saved = saveRun(run)
    best = loadBest()
    bestWave = loadBestWave()
    state.result = {
      aborted,
      rank: saved.rank,
      newBestWave: saved.newBestWave,
      newBestScore: saved.newBestScore,
      runs: saved.runs.map((r) => ({
        wave: r.wave, score: r.score, level: r.level, kills: r.kills, aborted: !!r.aborted, current: r === run,
      })),
    }
  }

  // Kritischer Treffer?
  function rollDamage(amount) {
    const s = state.stats
    const crit = Math.random() < s.crit
    return [crit ? amount * s.critDamage : amount, crit]
  }

  function damageEnemy(e, amount, kx = 0, kz = 0, crit = false) {
    if (e.dead) return
    e.hp -= amount
    e.flash = 1
    const knock = e.boss ? 0.05 : e.type === 'brute' ? 0.4 : 1
    e.knockX += kx * knock
    e.knockZ += kz * knock
    fx.burst({ x: e.x, z: e.z, y: 0.9 * e.scale, count: crit ? 6 : 3, color: crit ? 0xffe14d : SLIME, speed: crit ? 5 : 3, size: 0.09, life: 0.5, glow: crit ? 2.6 : 1.6 })
    if (e.hp <= 0) killEnemy(e)
  }

  function killEnemy(e) {
    e.dead = true
    e.attacking = false
    e.burn = null
    state.kills++
    const size = e.scale
    fx.decal(e.x, e.z, 1.4 * size, SLIME, 0.9)
    fx.burst({ x: e.x, z: e.z, y: 0.8 * size, count: Math.round(8 * size), color: e.palette.skin, speed: 4 * size, size: 0.16 * size, life: 1.1 })
    fx.burst({ x: e.x, z: e.z, y: 0.8 * size, count: Math.round(8 * size), color: SLIME, speed: 5 * size, size: 0.1 * size, life: 0.7, glow: 2 })

    if (e.boss) {
      const index = bossIndex(state.wave)
      state.boss = null
      state.bosses++
      shake = 0.9
      state.score += BOSS.score * index
      for (let i = 0; i < 6; i++) {
        state.pendingBlasts.push({ x: e.x + rand(-2, 2), z: e.z + rand(-2, 2), t: 0.15 * i, radius: 2.5, damage: 0, color: 0xff3dd8 })
      }
      // Belohnung: großes Health-Pack, viel XP und eine zusätzliche Upgrade-Auswahl
      dropHealth(e.x, e.z, BOSS.heal, true)
      const xp = BOSS.xp * index
      for (let i = 0; i < 6; i++) dropOrb(e.x + rand(-2, 2), e.z + rand(-2, 2), xp / 6)
      state.picks.push('boss')
      message('KOLOSS BESIEGT! BONUS-UPGRADE', 3)
      return
    }

    if (e.type === 'exploder') {
      // Getroffene Exploder platzen und reißen andere Zombies mit – der Spieler bleibt verschont
      state.pendingBlasts.push({ x: e.x, z: e.z, t: 0.05, radius: e.stats.blast, damage: e.stats.damage * 3, color: 0xffa020 })
    }

    // Beschworene Gegner geben weder Punkte noch XP (kein Farmen am Boss)
    if (e.summoned) return
    state.score += Math.round(e.stats.score * scoreMultiplier(state.wave))
    dropOrb(e.x, e.z, e.stats.xp)
    if (Math.random() < HEALTH_PACK.chance) dropHealth(e.x, e.z, HEALTH_PACK.heal)

    // Regeneration über Kills
    const s = state.stats
    if (s.regen && ++state.regenKills >= REGEN_KILLS) {
      state.regenKills = 0
      heal(s.regen)
    }
    if (s.masterRegen && ++state.masterKills >= MASTERY_REGEN_KILLS) {
      state.masterKills = 0
      heal(s.masterRegen)
    }
  }

  // Exploder zündet selbst: trifft den Spieler, gibt keine Punkte
  function detonate(e) {
    e.dead = true
    e.attacking = false
    e.dying = 1
    e.lift = -10
    fx.explosion(e.x, e.z, e.stats.blast, 0xffa020)
    shake = Math.max(shake, 0.35)
    const p = state.player
    if (Math.hypot(p.x - e.x, p.z - e.z) < e.stats.blast + PLAYER.radius) hurtPlayer(e.stats.damage)
    for (const obj of [...dyn.values()]) {
      if (Math.hypot(obj.x - e.x, obj.z - e.z) < e.stats.blast) damageObject(obj, e.stats.damage * 4)
    }
  }

  function explode(x, z, radius, damage, color = 0xff8a3b, selfDamage = 0) {
    fx.explosion(x, z, radius, color)
    shake = Math.max(shake, 0.35 + radius * 0.04)
    if (!damage) return
    for (const e of state.enemies) {
      if (e.dead) continue
      const d = Math.hypot(e.x - x, e.z - z) - e.radius
      if (d > radius) continue
      const k = 1 - Math.max(0, d) / radius
      const nx = (e.x - x) / (d + e.radius || 1)
      const nz = (e.z - z) / (d + e.radius || 1)
      damageEnemy(e, damage * (0.35 + 0.65 * k), nx * 8 * k, nz * 8 * k)
    }
    for (const obj of [...dyn.values()]) {
      const d = Math.hypot(obj.x - x, obj.z - z)
      if (d < radius) damageObject(obj, obj.type === 'barrel' ? 999 : damage * 0.6 * (1 - d / radius))
    }
    if (selfDamage) {
      const p = state.player
      const d = Math.hypot(p.x - x, p.z - z)
      if (d < radius) hurtPlayer(damage * selfDamage * (1 - d / radius))
    }
  }

  // ---------- XP und Health-Packs ----------
  function dropOrb(x, z, value) {
    if (state.orbs.length >= XP_ORB.max) {
      // Zu viele Kristalle: in einen vorhandenen einrechnen statt einen neuen zu erzeugen
      state.orbs[Math.floor(Math.random() * state.orbs.length)].value += value
      return
    }
    const a = Math.random() * Math.PI * 2
    state.orbs.push({ x, z, vx: Math.sin(a) * 2, vz: Math.cos(a) * 2, value, pull: false, speed: 0 })
  }

  function updateOrbs(dt) {
    const p = state.player
    const magnet = state.stats.magnet
    for (let i = state.orbs.length - 1; i >= 0; i--) {
      const o = state.orbs[i]
      const dx = p.x - o.x
      const dz = p.z - o.z
      const d = Math.hypot(dx, dz)
      if (!p.dead && (state.vacuum || d < magnet)) o.pull = true
      if (o.pull && !p.dead) {
        o.speed = Math.min(22, o.speed + XP_ORB.attract * dt * 3)
        o.vx = (dx / (d || 1)) * o.speed
        o.vz = (dz / (d || 1)) * o.speed
      } else {
        o.vx *= Math.max(0, 1 - dt * 5)
        o.vz *= Math.max(0, 1 - dt * 5)
      }
      o.x += o.vx * dt
      o.z += o.vz * dt
      if (!p.dead && d < XP_ORB.collect) {
        state.orbs.splice(i, 1)
        addXp(o.value)
      }
    }
  }

  function addXp(value) {
    state.xp += value
    while (state.xp >= xpNext(state.level)) {
      state.xp -= xpNext(state.level)
      state.level++
      state.picks.push('level')
    }
  }

  function dropHealth(x, z, amount, force = false) {
    if (!force && state.pickups.length > 10) return
    const ix = cellX(x)
    const iz = cellZ(z)
    if (!inGrid(ix, iz) || !insideArena(ix, iz) || solid[cellIndex(ix, iz)]) {
      x = Math.max(-HALF_W + 1, Math.min(HALF_W - 1, x))
      z = Math.max(-HALF_D + 1, Math.min(HALF_D - 1, z))
    }
    const mesh = makeHealthMesh(amount > HEALTH_PACK.heal)
    mesh.position.set(x, 0.3, z)
    scene.add(mesh)
    state.pickups.push({ x, z, mesh, heal: amount, life: force ? Infinity : HEALTH_PACK.life })
  }

  function collectHealth(pk) {
    const p = state.player
    if (p.hp >= p.maxHp) return false
    heal(pk.heal)
    message(`+${pk.heal} HP`, 1.4)
    fx.burst({ x: pk.x, z: pk.z, count: 12, color: 0x3dff9e, speed: 3, size: 0.1, life: 0.6, glow: 2 })
    return true
  }

  // ---------- Level-up-Auswahl ----------
  function openChoice() {
    const source = state.picks.shift()
    const p = state.player
    const cards = rollCards(build, { level: state.level, hp: p.hp, maxHp: p.maxHp })
    if (!cards.length) return
    state.choice = { source, cards, replace: null }
    firing = false
  }

  function applyChoice(card, replaceSlot = null) {
    const p = state.player
    const result = applyCard(build, card, replaceSlot)
    refreshStats()
    heal(result.heal + result.maxHpGain)
    if (result.weaponSlot != null) {
      if (state.active === result.weaponSlot) hero.setWeapon(build.slots[result.weaponSlot].id)
      else selectWeapon(result.weaponSlot)
      p.cooldown = 0
    }
    if (card.kind === 'evolution') {
      message(`EVOLUTION: ${WEAPONS[card.id].name}!`, 3)
      fx.shockwave(p.x, p.z, 3, 0xff3dd8, 0.6)
    }
    state.choice = null
  }

  function chooseCard(index) {
    const choice = state.choice
    const card = choice?.cards[index]
    if (!card) return
    if (card.kind === 'weapon' && card.replace) {
      choice.replace = index // erst fragen, welche Waffe ersetzt wird
      emitHud()
      return
    }
    applyChoice(card)
  }

  function chooseReplace(slot) {
    const choice = state.choice
    if (choice?.replace == null || !build.slots[slot]) return
    applyChoice(choice.cards[choice.replace], slot)
  }

  // ---------- Schießen ----------
  function fire() {
    const p = state.player
    const slot = activeSlot()
    const w = activeWeapon()
    if (p.cooldown > 0 || slot.reload > 0) return
    if (slot.mag <= 0) return startReload()
    p.cooldown += 1 / w.rate
    slot.mag--
    if (slot.mag <= 0) startReload()

    const sin = Math.sin(p.yaw)
    const cos = Math.cos(p.yaw)
    // Mündung: Waffe hängt rechts vor der Brust
    const mx = p.x + cos * 0.08 + sin * 1.0
    const mz = p.z - sin * 0.08 + cos * 1.0

    if (w.flame) {
      flameTick(w, mx, mz)
      return
    }

    for (let i = 0; i < (w.pellets ?? 1); i++) {
      const angle = p.yaw + (Math.random() - 0.5) * w.spread
      const speed = w.speed * (w.pellets ? rand(0.85, 1.1) : 1)
      state.bullets.push({
        x: mx, z: mz, px: mx, pz: mz,
        vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed,
        angle, life: w.range / speed, range: w.range, damage: w.damage, pierce: w.splash ? 1 : w.pierce, hits: new Set(),
        bounces: w.ricochet, splash: w.splash, cluster: w.cluster, burn: w.burn,
        color: new THREE.Color(w.color).multiplyScalar(2.4),
        width: w.tracer[0], length: w.tracer[1], rocket: !!w.splash,
      })
    }
    p.recoil = 1
    shake = Math.max(shake, w.shake)
    const big = w.pellets || w.splash || w.id === 'sniper'
    fx.flash(mx, GUN_HEIGHT, mz, big ? 1.6 : 0.9, w.color, 0.06)
    muzzleLight.position.set(mx, GUN_HEIGHT + 0.3, mz)
    muzzleLight.color.set(w.color)
    muzzleLight.intensity = 14
    if (!w.splash) fx.casing(p.x + cos * 0.15 + sin * 0.6, GUN_HEIGHT, p.z - sin * 0.15 + cos * 0.6, p.yaw)
  }

  // Flammenwerfer: ein Tick trifft alle Gegner im Kegel mit freier Sicht
  function flameTick(w, mx, mz) {
    const p = state.player
    const { range, cone } = w.flame
    for (const e of state.enemies) {
      if (e.dead) continue
      const dx = e.x - p.x
      const dz = e.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > range + e.radius) continue
      if (angleDiff(p.yaw, Math.atan2(dx, dz)) > cone + Math.atan2(e.radius, d)) continue
      if (!lineClear(p.x, p.z, e.x, e.z)) continue
      const [amount, crit] = rollDamage(w.damage)
      damageEnemy(e, amount, (dx / (d || 1)) * 0.6, (dz / (d || 1)) * 0.6, crit)
    }
    for (const obj of [...dyn.values()]) {
      if (obj.type !== 'barrel') continue
      const d = Math.hypot(obj.x - p.x, obj.z - p.z)
      if (d < range && angleDiff(p.yaw, Math.atan2(obj.x - p.x, obj.z - p.z)) < cone) damageObject(obj, w.damage)
    }
    // Sichtbare Flammen (nur Darstellung)
    for (let i = 0; i < 3; i++) {
      const angle = p.yaw + (Math.random() - 0.5) * cone * 1.6
      const speed = rand(11, 15)
      state.flames.push({
        x: mx, z: mz, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, angle,
        life: (range / speed) * rand(0.8, 1.05), maxLife: (range / speed) * rand(0.8, 1.05), color: new THREE.Color(),
      })
    }
    muzzleLight.position.set(mx, GUN_HEIGHT + 0.3, mz)
    muzzleLight.color.set(w.color)
    muzzleLight.intensity = 10
    shake = Math.max(shake, w.shake)
  }

  function updateFlames(dt) {
    for (let i = state.flames.length - 1; i >= 0; i--) {
      const f = state.flames[i]
      f.life -= dt
      f.x += f.vx * dt
      f.z += f.vz * dt
      const ix = cellX(f.x)
      const iz = cellZ(f.z)
      if (f.life <= 0 || !inGrid(ix, iz) || solid[cellIndex(ix, iz)] === 1) state.flames.splice(i, 1)
    }
  }

  // Brennen auffrischen; vom Boss springt das Feuer nicht über
  function ignite(e, burn) {
    if (e.dead) return
    e.burn = { t: burn.duration, dps: burn.damage / burn.duration, spread: e.boss ? 0 : burn.spread, src: burn, tick: 0 }
  }

  // Abpraller: zum nächsten Gegner umlenken
  function ricochet(b) {
    let target = null
    let bestD = 9
    for (const e of state.enemies) {
      if (e.dead || b.hits.has(e.id)) continue
      const d = Math.hypot(e.x - b.x, e.z - b.z)
      if (d < bestD && lineClear(b.x, b.z, e.x, e.z)) {
        bestD = d
        target = e
      }
    }
    if (!target) return false
    const speed = Math.hypot(b.vx, b.vz)
    b.angle = Math.atan2(target.x - b.x, target.z - b.z)
    b.vx = Math.sin(b.angle) * speed
    b.vz = Math.cos(b.angle) * speed
    b.life = Math.max(b.life, (b.range / speed) * 0.6)
    b.bounces--
    b.pierce++
    return true
  }

  function updateBullets(dt) {
    const list = state.bullets
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]
      b.life -= dt
      let done = b.life <= 0
      // In Teilschritten bewegen, damit schnelle Kugeln nichts überspringen
      const dist = Math.hypot(b.vx, b.vz) * dt
      const steps = Math.max(1, Math.ceil(dist / 0.3))
      b.px = b.x
      b.pz = b.z
      for (let s = 0; s < steps && !done; s++) {
        const ox = b.x
        const oz = b.z
        b.x += (b.vx * dt) / steps
        b.z += (b.vz * dt) / steps
        const ix = cellX(b.x)
        const iz = cellZ(b.z)
        if (!inGrid(ix, iz)) {
          done = true
          break
        }
        const index = cellIndex(ix, iz)
        if (solid[index] === 1) {
          fx.burst({ x: ox, z: oz, y: GUN_HEIGHT, count: 4, color: 0xffd34d, speed: 3, size: 0.06, life: 0.3, glow: 2.5, up: 2 })
          if (b.bounces > 0) {
            // An der Wand abprallen
            if (cellX(ox) !== ix) b.vx = -b.vx
            if (cellZ(oz) !== iz) b.vz = -b.vz
            b.x = ox
            b.z = oz
            b.angle = Math.atan2(b.vx, b.vz)
            b.bounces--
            continue
          }
          done = true
          break
        }
        const obj = dyn.get(index)
        if (obj?.type === 'barrel') {
          damageObject(obj, b.damage)
          done = true
          break
        }
        for (const e of state.enemies) {
          if (e.dead || b.hits.has(e.id)) continue
          const r = e.radius * 1.1 + 0.12
          if ((e.x - b.x) ** 2 + (e.z - b.z) ** 2 > r * r) continue
          b.hits.add(e.id)
          if (b.splash) {
            done = true
            break
          }
          const speed = Math.hypot(b.vx, b.vz)
          const [amount, crit] = rollDamage(b.damage)
          damageEnemy(e, amount, (b.vx / speed) * 2.5, (b.vz / speed) * 2.5, crit)
          if (b.burn) ignite(e, b.burn)
          if (b.hits.size >= b.pierce && !(b.bounces > 0 && ricochet(b))) {
            done = true
            break
          }
        }
      }
      if (b.rocket && Math.random() < 0.7) {
        fx.burst({ x: b.x, z: b.z, y: GUN_HEIGHT, count: 1, color: 0x6a6478, speed: 0.4, size: 0.18, life: 0.5, up: 0.6, gravity: -1 })
      }
      if (done) {
        if (b.splash) {
          const [amount] = rollDamage(b.damage)
          explode(b.x, b.z, b.splash, amount, b.cluster ? 0xff3dd8 : 0xff6a20)
          if (b.cluster) {
            for (let k = 0; k < b.cluster.count; k++) {
              const a = (k / b.cluster.count) * Math.PI * 2 + rand(-0.4, 0.4)
              const r = rand(1.2, 2.2)
              state.pendingBlasts.push({
                x: b.x + Math.sin(a) * r, z: b.z + Math.cos(a) * r, t: 0.14 + k * 0.1,
                radius: b.cluster.radius, damage: b.cluster.damage, color: 0xff6ae8,
              })
            }
          }
        }
        list.splice(i, 1)
      }
    }
  }

  // ---------- Gegner ----------
  function updateEnemies(dt) {
    const p = state.player
    const list = state.enemies

    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i]
      e.flash = Math.max(0, e.flash - dt * 7)
      if (e.dead) {
        e.dying = Math.min(1, e.dying + dt * (e.boss ? 0.8 : 2.6))
        if (e.dying >= 1) {
          e.lift -= dt * 1.5
          if (e.lift < -0.6 * e.scale) list.splice(i, 1)
        }
        continue
      }

      // Brennen: Schaden über Zeit, Feuer springt auf Nachbarn über
      if (e.burn) {
        const burn = e.burn
        burn.t -= dt
        burn.tick += dt
        if (burn.tick >= 0.25) {
          damageEnemy(e, burn.dps * burn.tick)
          burn.tick = 0
        }
        if (Math.random() < dt * 10) fx.burst({ x: e.x, z: e.z, y: 0.6 * e.scale + 0.4, count: 1, color: 0xff7a1a, speed: 1, size: 0.12, life: 0.4, glow: 2.5, up: 3, gravity: -2 })
        if (burn.spread && !e.dead) {
          for (const o of list) {
            if (o === e || o.dead || o.burn || o.boss) continue
            const r = e.radius + o.radius + 0.4
            if ((o.x - e.x) ** 2 + (o.z - e.z) ** 2 < r * r && Math.random() < burn.spread * dt) ignite(o, burn.src)
          }
        }
        if (e.dead) continue
        if (burn.t <= 0) e.burn = null
      }
      if (e.elite && Math.random() < dt * 3) {
        fx.burst({ x: e.x, z: e.z, y: 1.4 * e.scale, count: 1, color: 0xffd23d, speed: 0.6, size: 0.08, life: 0.6, glow: 2.6, up: 1.5, gravity: -1 })
      }

      // Rückstoß abklingen lassen
      e.x += e.knockX * dt
      e.z += e.knockZ * dt
      e.knockX *= Math.max(0, 1 - dt * 8)
      e.knockZ *= Math.max(0, 1 - dt * 8)

      const dx = p.x - e.x
      const dz = p.z - e.z
      const distance = Math.hypot(dx, dz)
      const reach = e.radius + PLAYER.radius + 0.35 * e.scale

      if (e.boss) {
        updateBoss(e, dt, dx, dz, distance)
      } else {
        // Exploder: Zündung mit Vorwarnung, dann Knall
        if (e.fuse > 0) {
          e.fuse -= dt
          e.charge = 0.6 + Math.sin(time * 40) * 0.4
          e.vx *= 0.8
          e.vz *= 0.8
          e.x += e.vx * dt
          e.z += e.vz * dt
          if (e.fuse <= 0) detonate(e)
          continue
        }
        if (e.type === 'exploder' && distance < e.stats.trigger && !p.dead) {
          e.fuse = e.stats.fuse
          fx.warning(e.x, e.z, e.stats.blast, e.stats.fuse, 0xffa020)
          continue
        }

        // Wohin? Nah am Spieler direkt, sonst über das Flussfeld
        let tx = dx
        let tz = dz
        if (distance > 2.2 || !lineClear(e.x, e.z, p.x, p.z)) {
          const next = flow.next(cellX(e.x), cellZ(e.z))
          if (next) {
            tx = cellCenterX(next[0]) - e.x
            tz = cellCenterZ(next[1]) - e.z
          }
        }
        const len = Math.hypot(tx, tz) || 1
        let speed = e.stats.speed
        let wantMove = true

        // Spitter bleiben auf Abstand und spucken Säure
        if (e.type === 'spitter') {
          e.spitCd -= dt
          const sees = distance < e.stats.range && lineClear(e.x, e.z, p.x, p.z)
          if (sees && distance < e.stats.range * 0.8) wantMove = false
          if (sees && e.spitCd <= 0 && !p.dead) {
            e.spitCd = e.stats.spitRate * rand(0.85, 1.2)
            e.attacking = true
            e.attack = 0
            const lead = (distance / e.stats.spitSpeed) * 0.6
            spit(e, p.x + p.vx * lead, p.z + p.vz * lead, e.stats.damage, e.stats.spitSpeed)
          }
        }
        if (distance < reach) wantMove = false
        if (e.attacking) speed *= 0.4

        const desiredX = wantMove ? (tx / len) * speed : 0
        const desiredZ = wantMove ? (tz / len) * speed : 0
        e.vx += (desiredX - e.vx) * Math.min(1, dt * 8)
        e.vz += (desiredZ - e.vz) * Math.min(1, dt * 8)
        e.x += e.vx * dt
        e.z += e.vz * dt
        e.yaw = angleLerp(e.yaw, Math.atan2(distance < 4 ? dx : tx, distance < 4 ? dz : tz), Math.min(1, dt * 8))

        // Gegen Barrikaden: hängen bleiben und draufhauen
        const hit = collide(e, e.radius, enemyBlocks)
        const obj = hit >= 0 ? dyn.get(hit) : null
        if (obj && e.attackCd <= 0 && !e.attacking && distance >= reach) {
          e.attacking = true
          e.attack = 0
          e.target = obj
          e.yaw = Math.atan2(obj.x - e.x, obj.z - e.z)
        }

        // Angriff auf den Spieler
        e.attackCd -= dt
        if (distance < reach && e.attackCd <= 0 && !e.attacking && !p.dead) {
          e.attacking = true
          e.attack = 0
          e.target = null
        }
      }

      // Angriffsanimation; Treffer in der Mitte des Schlags
      if (e.attacking) {
        const before = e.attack
        e.attack += dt / (e.boss ? 0.7 : 0.45)
        if (before < 0.5 && e.attack >= 0.5 && e.type !== 'spitter') {
          if (e.target) {
            damageObject(e.target, e.stats.damage * 1.5)
          } else if (Math.hypot(p.x - e.x, p.z - e.z) < reach + 0.4) {
            hurtPlayer(e.stats.damage)
          }
        }
        if (e.attack >= 1) {
          e.attacking = false
          e.attack = 0
          e.attackCd = e.stats.attackRate
          e.target = null
        }
      }

      const moved = Math.hypot(e.vx, e.vz)
      e.phase += (dt * moved * (e.boss ? 1.6 : 3.2)) / e.scale
      e.lean = Math.min(0.25, moved * 0.03)
    }

    // Gegner schieben sich gegenseitig auseinander
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.dead) continue
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (b.dead) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const min = a.radius + b.radius
        const d2 = dx * dx + dz * dz
        if (d2 >= min * min || d2 < 1e-6) continue
        const d = Math.sqrt(d2)
        const push = (min - d) / 2
        const wa = a.boss ? 0.05 : b.boss ? 1.95 : 1
        const wb = 2 - wa
        a.x -= (dx / d) * push * wa
        a.z -= (dz / d) * push * wa
        b.x += (dx / d) * push * wb
        b.z += (dz / d) * push * wb
      }
      // Spieler und Gegner überlappen nicht
      const dx = p.x - a.x
      const dz = p.z - a.z
      const min = a.radius + PLAYER.radius
      const d = Math.hypot(dx, dz)
      if (d < min && d > 1e-4) {
        a.x -= (dx / d) * (min - d)
        a.z -= (dz / d) * (min - d)
      }
      collide(a, a.radius, a.boss ? bossBlocks : enemyBlocks)
    }
  }

  // Säurekugel. pool = landet als Giftfläche statt beim Aufprall zu treffen
  function spit(e, tx, tz, damage, speed, pool = false) {
    const dx = tx - e.x
    const dz = tz - e.z
    const len = Math.hypot(dx, dz) || 1
    if (pool) speed = Math.max(6, len / 0.9)
    const life = pool ? len / speed : Math.min(1.6, len / speed + 0.4)
    state.blobs.push({
      x: e.x + (dx / len) * 0.6, z: e.z + (dz / len) * 0.6, y: 1.3 * e.scale,
      vx: (dx / len) * speed, vz: (dz / len) * speed,
      life, maxLife: life, damage, size: e.boss ? 1.6 : 1, pool,
    })
  }

  function updateBlobs(dt) {
    const p = state.player
    for (let i = state.blobs.length - 1; i >= 0; i--) {
      const b = state.blobs[i]
      b.life -= dt
      b.x += b.vx * dt
      b.z += b.vz * dt
      // Bogenflug: hoch und am Ende zum Boden
      const t = 1 - b.life / b.maxLife
      b.y = b.pool ? 0.4 + Math.sin(t * Math.PI) * 3 : 0.6 + Math.sin(t * Math.PI) * 0.9 + (1 - t) * 0.5
      let done = b.life <= 0
      const ix = cellX(b.x)
      const iz = cellZ(b.z)
      if (!b.pool && (!inGrid(ix, iz) || solid[cellIndex(ix, iz)] === 1)) done = true
      if (!b.pool && !p.dead && Math.hypot(p.x - b.x, p.z - b.z) < PLAYER.radius + 0.25 * b.size) {
        hurtPlayer(b.damage)
        done = true
      }
      if (done) {
        fx.decal(b.x, b.z, 0.9 * b.size, SLIME, 1.3)
        fx.burst({ x: b.x, z: b.z, y: 0.4, count: 6, color: SLIME, speed: 2.5, size: 0.08, life: 0.5, glow: 2 })
        if (b.pool) createPool(b.x, b.z, b.damage)
        state.blobs.splice(i, 1)
      }
    }
  }

  // ---------- Giftflächen und Fern-Stampfer ----------
  function createPool(x, z, damage) {
    const r = 1.7
    const life = 5
    state.pools.push({ x, z, r, t: life, damage })
    fx.warning(x, z, r, life, POISON)
    fx.decal(x, z, r * 2, POISON, 1.6)
  }

  function updateHazards(dt) {
    const p = state.player
    for (let i = state.pools.length - 1; i >= 0; i--) {
      const pool = state.pools[i]
      pool.t -= dt
      if (Math.random() < dt * 6) fx.burst({ x: pool.x + rand(-1, 1), z: pool.z + rand(-1, 1), y: 0.1, count: 1, color: POISON, speed: 0.4, size: 0.1, life: 0.7, glow: 2, up: 1.2, gravity: -1 })
      if (!p.dead && Math.hypot(p.x - pool.x, p.z - pool.z) < pool.r) hurtPlayer(pool.damage)
      if (pool.t <= 0) state.pools.splice(i, 1)
    }
    for (let i = state.pendingSlams.length - 1; i >= 0; i--) {
      const s = state.pendingSlams[i]
      s.t -= dt
      if (s.t > 0) continue
      state.pendingSlams.splice(i, 1)
      slamAt(s.x, s.z, s.r, s.damage)
    }
  }

  function slamAt(x, z, r, damage) {
    const p = state.player
    shake = Math.max(shake, 0.5)
    fx.shockwave(x, z, r, 0xff3dd8, 0.5)
    fx.burst({ x, z, y: 0.3, count: 24, color: 0x4a4458, speed: 7, size: 0.22, life: 1, up: 8 })
    if (Math.hypot(p.x - x, p.z - z) < r) hurtPlayer(damage)
    for (const obj of [...dyn.values()]) {
      if (Math.hypot(obj.x - x, obj.z - z) < r) damageObject(obj, 999)
    }
  }

  // ---------- Boss ----------
  function lobPools(e, count, spreadRadius) {
    const p = state.player
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const r = i === 0 ? 0 : rand(1, spreadRadius)
      const x = Math.max(-HALF_W + 1, Math.min(HALF_W - 1, p.x + p.vx * 0.4 + Math.sin(a) * r))
      const z = Math.max(-HALF_D + 1, Math.min(HALF_D - 1, p.z + p.vz * 0.4 + Math.cos(a) * r))
      fx.warning(x, z, 1.7, 0.9, POISON)
      spit(e, x, z, e.stats.damage * 0.35, 0, true)
    }
  }

  function novaRing(e, count, offset) {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2
      spit(e, e.x + Math.sin(a) * 10, e.z + Math.cos(a) * 10, e.stats.damage * 0.6, 8)
    }
  }

  function summonMinions(e, n) {
    const alive = state.enemies.filter((x) => !x.dead).length
    n = Math.min(n, maxActive(state.wave) + 12 - alive)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const x = e.x + Math.sin(a) * (e.radius + 1.2)
      const z = e.z + Math.cos(a) * (e.radius + 1.2)
      const ix = cellX(x)
      const iz = cellZ(z)
      if (!inGrid(ix, iz) || solid[cellIndex(ix, iz)]) continue
      const minion = spawnEnemy({ type: Math.random() < 0.3 ? 'runner' : 'walker' }, { x, z, side: 'north' }, true)
      minion.x = x
      minion.z = z
      fx.burst({ x, z, y: 0.3, count: 10, color: SLIME, speed: 3, size: 0.12, life: 0.7, glow: 2 })
    }
    fx.shockwave(e.x, e.z, 4, SLIME)
  }

  // Parallele Mechaniken (ab Welle 30): laufen unabhängig von der Hauptattacke
  function bossExtra(e, kind) {
    const p = state.player
    if (kind === 'poison') lobPools(e, 2, 3)
    else if (kind === 'slam' || kind === 'charge') {
      fx.warning(p.x, p.z, 2.8, 1.1)
      state.pendingSlams.push({ x: p.x, z: p.z, r: 2.8, t: 1.1, damage: e.stats.damage })
    } else if (kind === 'nova') novaRing(e, 10 + bossIndex(state.wave), Math.random() * 6)
    else summonMinions(e, 3)
  }

  function startBossAttack(e, fresh) {
    const p = state.player
    const rage = e.hp < e.maxHp * 0.5
    // Mehrere Attacken hintereinander: ab dem zweiten Boss und in Rage
    if (fresh) e.chain = (bossIndex(state.wave) >= 2 ? 1 : 0) + (rage ? 1 : 0)
    const crowded = state.enemies.filter((x) => !x.dead).length > maxActive(state.wave)
    const options = BOSS_MOVES.filter((m) => m !== e.last && !(m === 'summon' && crowded))
    e.ai = options[Math.floor(Math.random() * options.length)]
    e.last = e.ai
    e.aiCount = 0
    e.vx = e.vz = 0
    if (e.ai === 'charge') {
      e.ai = 'windup'
      e.aiTimer = 0.85
    } else if (e.ai === 'slam') {
      e.aiTimer = 1.1
      e.slamX = p.x
      e.slamZ = p.z
      fx.warning(p.x, p.z, 3.4, 1.1)
    } else if (e.ai === 'nova') {
      e.aiTimer = 0.4
    } else if (e.ai === 'poison') {
      e.aiTimer = 0.6
    } else {
      e.aiTimer = 0.9
    }
  }

  function updateBoss(e, dt, dx, dz, distance) {
    const p = state.player
    const rage = e.hp < e.maxHp * 0.5
    e.aiTimer -= dt
    e.attackCd -= dt
    e.charge = Math.max(0, e.charge - dt * 2)
    const inside = Math.abs(e.x) < HALF_W - 0.5 && Math.abs(e.z) < HALF_D - 0.5

    if (inside) {
      for (const extra of e.extras) {
        extra.cd -= dt
        if (extra.cd <= 0) {
          bossExtra(e, extra.kind)
          extra.cd = rand(4.5, 7) * (rage ? 0.75 : 1)
        }
      }
    }

    const walk = (speedFactor) => {
      let tx = dx
      let tz = dz
      if (!inside) {
        const next = flow.next(cellX(e.x), cellZ(e.z))
        if (next) {
          tx = cellCenterX(next[0]) - e.x
          tz = cellCenterZ(next[1]) - e.z
        }
      }
      const len = Math.hypot(tx, tz) || 1
      const speed = e.stats.speed * speedFactor * (distance < e.radius + 1 ? 0 : 1)
      e.vx += ((tx / len) * speed - e.vx) * Math.min(1, dt * 4)
      e.vz += ((tz / len) * speed - e.vz) * Math.min(1, dt * 4)
      e.yaw = angleLerp(e.yaw, Math.atan2(dx, dz), Math.min(1, dt * 4))
    }

    // Was der Boss niedertrampelt
    const trample = () => {
      for (const obj of [...dyn.values()]) {
        if (Math.hypot(obj.x - e.x, obj.z - e.z) < e.radius + 0.6) damageObject(obj, 999)
      }
    }

    switch (e.ai) {
      case 'walk': {
        walk(rage ? 1.3 : 1)
        if (distance < e.radius + PLAYER.radius + 0.9 && e.attackCd <= 0 && !e.attacking) {
          e.attacking = true
          e.attack = 0
          e.target = null
        }
        if (e.aiTimer <= 0 && inside) startBossAttack(e, true)
        break
      }
      case 'windup':
        // Rot aufglühen, dann Anlauf in Richtung Spieler
        e.charge = 1
        e.vx *= 0.9
        e.vz *= 0.9
        e.yaw = angleLerp(e.yaw, Math.atan2(dx, dz), Math.min(1, dt * 10))
        if (e.aiTimer <= 0) {
          e.ai = 'charge'
          e.aiTimer = 1.25
          const len = distance || 1
          e.dirX = dx / len
          e.dirZ = dz / len
          e.hitPlayer = false
          shake = Math.max(shake, 0.2)
        }
        break
      case 'charge': {
        const speed = rage ? 15 : 13
        e.vx = e.dirX * speed
        e.vz = e.dirZ * speed
        e.charge = 0.8
        trample()
        if (Math.random() < 0.5) fx.burst({ x: e.x, z: e.z, y: 0.2, count: 1, color: 0x3a3448, speed: 2, size: 0.25, life: 0.6 })
        if (!e.hitPlayer && distance < e.radius + PLAYER.radius + 0.3) {
          e.hitPlayer = true
          hurtPlayer(e.stats.damage)
          const len = distance || 1
          p.vx += (dx / len) * 14
          p.vz += (dz / len) * 14
        }
        // An der Wand gestoppt: kurz benommen
        const nearWall = Math.abs(e.x) > HALF_W - e.radius - 0.2 || Math.abs(e.z) > HALF_D - e.radius - 0.2
        if (e.aiTimer <= 0 || nearWall) {
          if (nearWall) {
            shake = 0.45
            fx.shockwave(e.x, e.z, 3, 0xff3dd8)
          }
          e.ai = 'stunned'
          e.aiTimer = nearWall ? 1.2 : 0.5
        }
        break
      }
      case 'slam':
        e.vx *= 0.85
        e.vz *= 0.85
        e.attack = Math.min(0.49, 1 - e.aiTimer / 1.1) // Arme heben
        if (e.aiTimer <= 0) {
          e.attack = 0
          slamAt(e.slamX, e.slamZ, 3.4, e.stats.damage)
          e.ai = 'stunned'
          e.aiTimer = 0.5
        }
        break
      case 'nova':
        // Mehrere Ringe aus Säurekugeln
        e.vx *= 0.85
        e.vz *= 0.85
        e.charge = 0.5
        if (e.aiTimer <= 0) {
          novaRing(e, (rage ? 18 : 12) + bossIndex(state.wave) * 2, e.aiCount * 0.35)
          e.attacking = true
          e.attack = 0
          shake = Math.max(shake, 0.15)
          e.aiCount++
          e.aiTimer = 0.5
          if (e.aiCount >= (rage ? 4 : 3)) {
            e.ai = 'stunned'
            e.aiTimer = 0.4
          }
        }
        break
      case 'poison':
        // Giftbomben auf den Spieler und seine Umgebung
        e.vx *= 0.85
        e.vz *= 0.85
        e.charge = 0.4 + Math.sin(time * 20) * 0.2
        if (e.aiTimer <= 0) {
          lobPools(e, (rage ? 5 : 3) + Math.min(4, bossIndex(state.wave) - 1), 4)
          e.attacking = true
          e.attack = 0
          e.ai = 'stunned'
          e.aiTimer = 0.6
        }
        break
      case 'summon':
        e.vx *= 0.85
        e.vz *= 0.85
        e.charge = 0.6 + Math.sin(time * 30) * 0.4
        if (e.aiTimer <= 0) {
          summonMinions(e, (rage ? 6 : 4) + Math.floor(bossIndex(state.wave) / 2))
          e.ai = 'stunned'
          e.aiTimer = 0.5
        }
        break
      default: // 'stunned': kurze Pause nach einer Attacke, ggf. direkt die nächste
        e.vx *= 0.8
        e.vz *= 0.8
        if (e.aiTimer <= 0) {
          if (e.chain > 0 && inside) {
            e.chain--
            startBossAttack(e, false)
          } else {
            e.ai = 'walk'
            e.aiTimer = rage ? rand(1.6, 2.6) : rand(2.6, 4)
          }
        }
    }
    e.x += e.vx * dt
    e.z += e.vz * dt
  }

  // ---------- Spieler ----------
  function updatePlayer(dt) {
    const p = state.player
    p.hurt = Math.max(0, p.hurt - dt * 3)
    p.recoil = Math.max(0, p.recoil - dt * 9)
    p.invuln = Math.max(0, p.invuln - dt)
    p.cooldown -= dt
    // Nur bei Dauerfeuer darf der Takt leicht vorauslaufen, sonst gäbe es Salven nach Pausen
    const slot = activeSlot()
    if (!firing || slot.reload > 0) p.cooldown = Math.max(0, p.cooldown)
    if (p.dead) return

    // Nachladen der aktiven Waffe
    if (slot.reload > 0) {
      slot.reload -= dt
      if (slot.reload <= 0) {
        slot.reload = 0
        slot.mag = activeWeapon().mag
      }
    }

    let mx = 0
    let mz = 0
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1
    const len = Math.hypot(mx, mz) || 1
    const maxSpeed = state.stats.speed
    const tx = (mx / len) * maxSpeed
    const tz = (mz / len) * maxSpeed
    p.vx += (tx - p.vx) * Math.min(1, dt * 14)
    p.vz += (tz - p.vz) * Math.min(1, dt * 14)
    p.x += p.vx * dt
    p.z += p.vz * dt
    collide(p, PLAYER.radius, playerBlocks)
    const speed = Math.hypot(p.vx, p.vz)
    p.moving = Math.min(1, speed / PLAYER.speed)
    p.phase += dt * speed * 2.4

    p.yaw = Math.atan2(aim.x - p.x, aim.z - p.z)
    if (firing) fire()

    // Health-Packs einsammeln
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i]
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < PLAYER.pickupRadius && collectHealth(pk)) {
        scene.remove(pk.mesh)
        state.pickups.splice(i, 1)
      }
    }
  }

  // ---------- Takt ----------
  function update(dt) {
    time += dt
    shake = Math.max(0, shake - dt * 1.4)
    if (state.phase !== 'over') state.runTime += dt
    if (state.banner) {
      state.banner.t -= dt
      if (state.banner.t <= 0) state.banner = null
    }
    if (state.message) {
      state.message.t -= dt
      if (state.message.t <= 0) state.message = null
    }

    // Flussfeld neu, wenn der Spieler die Zelle wechselt oder sich Barrikaden ändern
    flowTimer -= dt
    const p = state.player
    const playerCell = cellIndex(cellX(p.x), cellZ(p.z))
    if ((flowDirty || playerCell !== flowCell) && flowTimer <= 0) {
      flow.compute(cellX(p.x), cellZ(p.z), blocked)
      flowCell = playerCell
      flowDirty = false
      flowTimer = 0.08
    }

    updatePlayer(dt)
    updateBullets(dt)
    updateFlames(dt)
    updateBlobs(dt)
    updateHazards(dt)
    updateEnemies(dt)
    updateOrbs(dt)

    for (let i = state.pendingBlasts.length - 1; i >= 0; i--) {
      const b = state.pendingBlasts[i]
      b.t -= dt
      if (b.t <= 0) {
        state.pendingBlasts.splice(i, 1)
        explode(b.x, b.z, b.radius, b.damage, b.color, b.selfDamage)
      }
    }

    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i]
      pk.life -= dt
      if (pk.life <= 0) {
        scene.remove(pk.mesh)
        state.pickups.splice(i, 1)
      }
    }

    if (state.phase === 'break') {
      state.breakTimer -= dt
      if (state.breakTimer <= 0) startWave()
    } else if (state.phase === 'wave') {
      if (state.bossTimer > 0) {
        state.bossTimer -= dt
        if (state.bossTimer <= 0) spawnBoss()
      }
      state.spawnTimer -= dt
      const alive = state.enemies.filter((e) => !e.dead && !e.boss).length
      // Gleichzeitig aktive Zombies sind begrenzt, der Rest wartet in der Warteschlange
      if (state.roster.length && state.spawnTimer <= 0 && alive < maxActive(state.wave)) {
        spawnEnemy(state.roster.shift())
        state.spawnTimer = Math.max(0, state.spawnTimer) + state.spawnInterval * rand(0.7, 1.3)
      }
      if (!state.roster.length && alive === 0 && state.bossTimer <= 0 && !state.boss) finishWave()
    }

    if (!state.choice && state.picks.length && state.phase !== 'over') openChoice()
  }

  // ---------- Darstellung ----------
  function resize() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const size = renderer.getSize(new THREE.Vector2())
    if (!width || !height || (size.x === width && size.y === height)) return
    renderer.setSize(width, height, false)
    composer.setSize(width, height)
    camera.aspect = width / height
    // Schmale Fenster: weiter weg, damit genug vom Hof zu sehen ist
    camera.fov = camera.aspect < 1 ? 55 : 42
    camera.updateProjectionMatrix()
  }

  const camPos = new THREE.Vector3(0, 20, 16)
  const camTarget = new THREE.Vector3()
  const tracers = []
  const tmp = new THREE.Vector3()
  const FLAME_HOT = new THREE.Color(0xffe080).multiplyScalar(2.6)
  const FLAME_COOL = new THREE.Color(0xff3a10).multiplyScalar(1.8)

  function render(dt) {
    resize()
    const p = state.player

    // Kamera folgt dem Spieler und schaut etwas in Zielrichtung
    const lookX = p.x + (aim.x - p.x) * 0.18
    const lookZ = p.z + (aim.z - p.z) * 0.18
    camTarget.lerp(tmp.set(lookX, 0, lookZ), Math.min(1, dt * 6))
    camPos.set(camTarget.x, 15.5, camTarget.z + 10)
    const sx = shake > 0 ? (Math.random() - 0.5) * shake * 0.9 : 0
    const sz = shake > 0 ? (Math.random() - 0.5) * shake * 0.9 : 0
    camera.position.set(camPos.x + sx, camPos.y, camPos.z + sz)
    camera.lookAt(camTarget.x + sx * 0.5, 0, camTarget.z + sz * 0.5)

    // Zielpunkt aus der Mausposition
    raycaster.setFromCamera(pointer, camera)
    raycaster.ray.intersectPlane(aimPlane, aim)

    const blink = !p.dead && p.invuln > 0 && Math.sin(time * 45) > 0.3
    hero.animate({ x: p.x, z: p.z, yaw: p.yaw, phase: p.phase, moving: p.moving, recoil: p.recoil, hurt: p.hurt, time, dead: p.dead, blink })
    playerLight.position.set(p.x, 3.6, p.z + 1.2)
    muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 120)

    crowd.render(state.enemies, time)

    tracers.length = 0
    for (const b of state.bullets) {
      const traveled = Math.hypot(b.x - b.px, b.z - b.pz)
      const length = Math.max(b.length * 0.5, Math.min(b.length, traveled * 3))
      tracers.push({
        x: b.x - Math.sin(b.angle) * length * 0.5,
        y: GUN_HEIGHT,
        z: b.z - Math.cos(b.angle) * length * 0.5,
        angle: b.angle, length, width: b.width, color: b.color,
      })
    }
    for (const f of state.flames) {
      const k = 1 - f.life / f.maxLife
      f.color.copy(FLAME_HOT).lerp(FLAME_COOL, k)
      tracers.push({ x: f.x, y: GUN_HEIGHT - k * 0.3, z: f.z, angle: f.angle, length: 0.5 + k * 0.6, width: 0.18 + k * 0.55, color: f.color })
    }
    fx.drawTracers(tracers)
    fx.drawBlobs(state.blobs, time)
    fx.drawOrbs(state.orbs, time)
    fx.update(dt, camera)
    arena.update(time)

    for (const obj of dyn.values()) {
      obj.pop = Math.max(0, obj.pop - dt * 6)
      obj.mesh.scale.setScalar(1 + obj.pop * 0.08)
    }
    for (const pk of state.pickups) {
      pk.mesh.rotation.y = time * 2
      pk.mesh.position.y = 0.35 + Math.sin(time * 4 + pk.x) * 0.08
      pk.mesh.visible = pk.life > 3 || Math.sin(time * 20) > 0
    }

    composer.render(dt)
    emitHud()
  }

  function emitHud() {
    const p = state.player
    const boss = state.boss && !state.boss.dead ? state.boss : null
    const hud = {
      hp: Math.max(0, Math.ceil(p.hp)),
      maxHp: p.maxHp,
      armor: Math.round(state.stats.armor * 100),
      wave: state.wave,
      left: state.roster.length + state.enemies.filter((e) => !e.dead).length + (state.bossTimer > 0 ? 1 : 0),
      score: state.score,
      best: Math.max(best, state.score),
      bestWave: Math.max(bestWave, state.wave),
      level: state.level,
      xp: Math.floor(state.xp),
      xpNext: xpNext(state.level),
      gadget: state.gadget,
      weapons: build.slots.map((slot, i) => {
        const w = state.wstats[i]
        return {
          slot: i + 1,
          id: slot.id,
          name: w.name,
          level: slot.level,
          evo: !!w.evolution,
          mag: slot.mag,
          magSize: w.mag,
          reload: slot.reload > 0 ? Math.round((1 - slot.reload / w.reload) * 20) / 20 : null,
          active: i === state.active,
        }
      }),
      boss: boss ? { name: `KOLOSS ${roman(bossIndex(state.wave))}`, hp: Math.max(0, boss.hp / boss.maxHp) } : null,
      banner: state.banner ? { title: state.banner.title, sub: state.banner.sub, boss: !!state.banner.boss } : null,
      message: state.message?.text ?? null,
      breakTimer: state.phase === 'break' && state.wave > 0 ? Math.ceil(state.breakTimer) : 0,
      over: state.phase === 'over',
      dead: p.dead,
      paused: state.paused,
      kills: state.kills,
      bosses: state.bosses,
      runTime: Math.floor(state.runTime),
      choice: state.choice
        ? {
            source: state.choice.source,
            cards: state.choice.cards.map(({ kind, title, text, icon, tag }) => ({ kind, title, text, icon, tag })),
            replace: state.choice.replace,
            more: state.picks.length,
          }
        : null,
      result: state.result,
      skins: SKINS.map((s) => ({
        id: s.id, name: s.name, wave: s.wave, unlocked: skinsUnlocked.has(s.id), active: s.id === skinId,
        color: `#${s.body.toString(16).padStart(6, '0')}`, rainbow: !!s.rainbow,
      })),
    }
    const key = JSON.stringify(hud)
    if (key !== lastHud) {
      lastHud = key
      onHud?.(hud)
    }
  }

  function applySkin(id) {
    const skin = SKINS.find((s) => s.id === id) ?? SKINS[0]
    skinId = skin.id
    hero.setSkin(skin)
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - (lastTime || now)) / 1000)
    lastTime = now
    const frozen = state.paused || !!state.choice
    if (!frozen) {
      accumulator += dt
      while (accumulator >= STEP) {
        update(STEP)
        accumulator -= STEP
        if (state.choice) {
          accumulator = 0
          break
        }
      }
    }
    render(frozen ? 0 : dt)
    frame = requestAnimationFrame(loop)
  }

  reset()
  applySkin(skinId)
  frame = requestAnimationFrame(loop)

  return {
    setKey(code, down) {
      if (down) keys.add(code)
      else keys.delete(code)
    },
    // Zeiger in normierten Koordinaten (-1..1)
    setPointer(x, y) {
      pointer.set(x, y)
    },
    setFiring(value) {
      firing = value && !state.choice && !state.paused
    },
    selectSlot(slot) {
      selectWeapon(slot - 1)
    },
    cycleWeapon,
    reload() {
      if (state.phase !== 'over') startReload()
    },
    placeBarricade,
    chooseCard,
    chooseReplace,
    cancelReplace() {
      if (state.choice) state.choice.replace = null
      emitHud()
    },
    setSkin(id) {
      if (!skinsUnlocked.has(id)) return
      applySkin(id)
      saveSkin(id)
      emitHud()
    },
    togglePause() {
      if (state.phase === 'over' || state.choice) return
      state.paused = !state.paused
      emitHud()
    },
    pause() {
      keys.clear()
      firing = false
      if (state.phase !== 'over' && !state.paused && !state.choice) {
        state.paused = true
        emitHud()
      }
    },
    // Run aufgeben: wird gespeichert, aber als aufgegeben markiert
    giveUp() {
      if (state.phase === 'over' || state.wave === 0) return
      state.paused = false
      endRun(true)
      emitHud()
    },
    restart() {
      if (state.phase !== 'over' && state.wave > 0) endRun(true)
      reset()
    },
    destroy() {
      cancelAnimationFrame(frame)
      for (const obj of dyn.values()) scene.remove(obj.mesh)
      state.pickups.forEach((pk) => scene.remove(pk.mesh))
      crowd.dispose()
      hero.dispose()
      fx.dispose()
      arena.dispose()
      disposables.forEach((d) => d.dispose())
      composer.dispose()
      renderer.dispose()
    },
  }
}
