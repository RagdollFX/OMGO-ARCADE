// OMGO ZOMBIES: Spiellogik und Darstellung. Endloser Top-down-Arena-Shooter mit Roguelike-Build:
// Vor dem Run wählt man eine Waffe. Zombies lassen XP-Kristalle fallen, jedes Level-up bietet
// 5 Karten aus 25 Upgrade-Bäumen (plus Synergien), Level 20 die Waffen-Evolution (1 aus 3).
// Alle 10 Wellen kommt ein Boss, der ein Relikt hinterlässt (1 aus 3).
//
// Die Logik läuft in festen Schritten (120 Hz) auf der Bodenebene (x/z), three.js zeigt sie in 3D.
// Gegner finden über ein Flussfeld (pathfinding.js) zum Spieler, Barrikaden des Spielers und Fässer
// machen sie langsamer oder werden von ihnen eingerissen. Balancing in config.js, Upgrade-Katalog in
// upgrades.js, Stat-Formel und Karten in progression.js, Statuseffekte in status.js,
// Bestenliste und Skins in records.js.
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
  PLAYER, PLAYER_HP, WEAPONS, WEAPON_IDS, ENEMIES, ELITE, BOSS, GADGET, BARREL, HEALTH_PACK, XP_ORB, SKINS, STATUS,
  WAVE_BREAK, FIRST_BREAK, EVOLUTION_LEVEL,
  enemyStats, waveRoster, spawnDuration, maxActive, isBossWave, bossIndex, bossHp, bossDamage,
  bossExtraMechanics, hpMultiplier, damageMultiplier, xpNext, scoreMultiplier, waveClearScore,
} from './config'
import {
  createBuild, computeStats, rollCards, rollRelics, evolutionCards, applyCard, buildSummary, buildOverview,
} from './progression'
import { EVOLUTION_BY_ID } from './upgrades'
import { createStatus, addBurn, applyFreeze, applyCurse, tickStatus, isFrozen, isCursed, burnStacks, clearStatus } from './status'
import { saveRun, loadBest, loadBestWave, loadSkins, unlockSkins, loadSkin, saveSkin } from './records'

const STEP = 1 / 120
const SPAWN_MIN_DIST = 18 // Tore näher am Spieler bleiben zu (Sichtweite + Rand)
const SLIME = 0x7dff3a
const POISON = 0x9dff3a
const FIRE = 0xff7a1a
const ICE = 0x9fe8ff
const SPARK = 0x7fe8ff
const HOLY = 0xffe58a
const HEX = 0xa46bff
const GUN_HEIGHT = 0.95
const CROWD_MAX = 180
const BULLET_MAX = 700
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
const PALETTES = Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, enemyPalette(v)]))
const ELITE_PALETTES = Object.fromEntries(
  Object.entries(ENEMIES).map(([k, v]) => [k, enemyPalette({ ...v, shirt: ELITE.shirt, eye: ELITE.eye })]),
)
// Gefrorene Gegner werden eisblau gezeichnet
const FROZEN_PALETTES = Object.fromEntries(
  Object.entries(ENEMIES).map(([k, v]) => [k, enemyPalette({ ...v, skin: 0xa8ecff, shirt: 0x5aa8d8, pants: 0x3a6a9a, eye: 0xffffff })]),
)
const BOSS_MOVES = ['charge', 'slam', 'nova', 'summon', 'poison']
// Evolutionen mit eigenem Waffenmodell
const EVO_MODELS = { minigun: 'minigun', cluster: 'cluster', breacher: 'dragon', napalm: 'cluster' }
const tc = (hex, k = 2.4) => new THREE.Color(hex).multiplyScalar(k)
const SUMMON_COLORS = {
  spirit: tc(0xc8f6ff, 2.6), egg: tc(0xffe0b0, 1.4), drake: tc(0xff6a20, 2.4), wing: tc(0xffa040, 2),
  lens: tc(0xffd34d, 2.6), blade: tc(0xd8d8ff, 2.6), shadow: tc(0xa46bff, 2.8), spear: tc(0xfff0b0, 2.6),
  bug: tc(SPARK, 3), gust: tc(0xd8f4ff, 1.4), bolt: tc(SPARK, 3.4), shield: tc(HOLY, 2.6), soul: tc(HEX, 3),
  shard: tc(ICE, 3), fireball: tc(0xff7a1a, 3), spark: tc(SPARK, 3), holy: tc(HOLY, 3),
}

const rand = (a, b) => a + Math.random() * (b - a)
const angleLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
const roman = (n) => ROMAN[n] || String(n)

export function createGame(canvas, { onHud } = {}) {
  // ---------- Renderer und Szene ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  // Touch-Geräte (Handys) rendern mit etwas geringerer Auflösung, sonst wird es dort zu langsam
  const coarse = window.matchMedia?.('(pointer: coarse)').matches
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.5 : 2))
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
  const ghostBlocks = (ix, iz) => !inGrid(ix, iz) || solid[cellIndex(ix, iz)] === 2 || dyn.has(cellIndex(ix, iz))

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
  // Touch-Steuerung: Bewegungs-Stick (analog) und Ziel-Stick (Richtung in Weltkoordinaten, x = rechts, z = unten)
  const moveStick = { x: 0, z: 0, active: false }
  const aimStick = { x: 0, z: 1, active: false }
  let touchAim = false // true: Ziel kommt vom Stick statt vom Mauszeiger
  const AIM_ASSIST = 0.26 // halber Öffnungswinkel der Zielhilfe (rad, ≈ 15°)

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
  let lastWeapon = 'pistol'

  function reset() {
    for (const obj of dyn.values()) scene.remove(obj.mesh)
    dyn.clear()
    blocked.fill(0)
    state?.pickups.forEach((p) => scene.remove(p.mesh))
    fx.clear()

    build = createBuild(lastWeapon)
    state = {
      phase: 'select', // 'select' (Waffenwahl) | 'break' | 'wave' | 'over'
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
      picks: [], // ausstehende Auswahlen ('level' | 'evolution' | 'boss')
      choice: null, // offene Auswahl { source, cards }
      base: null, // Werte des Builds ohne Laufzeit-Boni
      stats: null, // Werte inklusive Laufzeit-Boni (Tailwind, Fresh Mag, …)
      statsKey: '',
      gadget: GADGET.start,
      gun: { mag: 0, reload: 0 }, // reload = verbleibender Anteil 1 → 0
      shots: 0,
      moveInput: false,
      // Laufzeit-Boni: Restdauer in Sekunden bzw. Stapel
      buffs: { fresh: 0, anger: 0, angerCd: 0, thrill: 0, dynamo: 0, tailwind: 0, tailwindT: 0, shadow: 0, shadowT: 0, killRush: 0 },
      counters: { curseKills: 0, smiteKills: 0, summonKills: 0, combustion: 0 },
      shield: { owned: false, up: false, t: 0 },
      soul: { hearts: 0, timer: 0, received: 0 },
      regenT: 0,
      dodgeStreak: 0,
      timers: { glare: 0, gust: 0, blaze: 0, wrath: 0, pulse: 0 },
      summons: [],
      gusts: [],
      fires: [],
      bolts: [],
      player: {
        x: 0, z: 4, vx: 0, vz: 0, yaw: Math.PI, hp: PLAYER_HP, maxHp: PLAYER_HP, phase: 0, moving: 0,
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
      banner: null,
      message: null,
      pendingBlasts: [],
      pendingSlams: [],
      result: null,
    }
    refreshStats(true)
    for (const [x, z] of START_BARRELS) placeObject('barrel', cellX(x), cellZ(z))
    hero.setWeapon(build.weapon)
    flowDirty = true
  }

  // Waffenwahl vor dem Run
  function chooseWeapon(id) {
    if (state.phase !== 'select' || !WEAPONS[id]) return
    lastWeapon = id
    build = createBuild(id)
    state.phase = 'break'
    state.breakTimer = FIRST_BREAK
    state.banner = { title: 'OMGO ZOMBIES', sub: `${WEAPONS[id].name} · Wie viele Wellen schaffst du?`, t: FIRST_BREAK }
    state.stats = null
    refreshStats(true)
    hero.setWeapon(id)
    emitHud()
  }

  // Laufzeit-Boni als Modifikatoren für die Stat-Formel
  function extraMods() {
    const fx = state.base.fx
    const d = state.buffs
    const c = state.counters
    const m = []
    if (d.fresh > 0) m.push({ s: 'damage', p: 0.5 * fx.freshMag })
    if (d.anger > 0) m.push({ s: 'damage', p: 0.75 }, { s: 'rate', p: 0.75 })
    if (d.thrill > 0) m.push({ s: 'rate', p: 0.5 })
    if (d.dynamo > 0) m.push({ s: 'rate', p: 0.35 })
    if (d.tailwind) m.push({ s: 'damage', p: 0.1 * d.tailwind }, { s: 'moveSpeed', p: 0.1 * d.tailwind })
    if (d.shadow) m.push({ s: 'rate', p: 0.1 * d.shadow }, { s: 'pierce', f: d.shadow })
    if (d.killRush) m.push({ s: 'reload', p: 0.05 * d.killRush * fx.killRush })
    if (fx.ritual && c.curseKills >= 10) m.push({ s: 'damage', p: 0.01 * Math.floor(c.curseKills / 10) * fx.ritual })
    if (fx.feeding && state.kills >= 15) m.push({ s: 'summonDamage', p: 0.01 * Math.floor(state.kills / 15) * fx.feeding })
    if (fx.soulPower && state.soul.hearts) m.push({ s: 'damage', p: 0.1 * state.soul.hearts * fx.soulPower })
    if (fx.blessed && state.shield.up) m.push({ s: 'reload', p: 0.25 }, { s: 'moveSpeed', p: 0.25 })
    if (fx.justice && c.smiteKills >= 500) m.push({ s: 'hearts', f: Math.min(3, Math.floor(c.smiteKills / 500)) })
    return m
  }

  // Werte nach einer Änderung am Build neu berechnen. fill = Magazin auffüllen (Run-Start)
  function refreshStats(fill = false) {
    state.base = computeStats(build)
    const fx = state.base.fx
    if (fx.aegis && !state.shield.owned) {
      state.shield.owned = true
      state.shield.up = true
    }
    updateStats(true)
    if (fill) state.gun.mag = state.stats.mag
    syncSummons()
  }

  // Laufzeit-Boni anwenden (nur neu rechnen, wenn sich etwas geändert hat)
  function updateStats(force = false) {
    const extra = extraMods()
    const key = JSON.stringify(extra)
    if (!force && key === state.statsKey) return
    state.statsKey = key
    const prev = state.stats
    state.stats = computeStats(build, extra)
    const p = state.player
    const s = state.stats
    p.maxHp = s.maxHp
    if (prev && s.maxHp > prev.maxHp) p.hp += s.maxHp - prev.maxHp // neue Herzen sind gefüllt
    p.hp = Math.min(p.hp, p.maxHp)
    if (prev && s.mag > prev.mag) state.gun.mag += s.mag - prev.mag // größeres Magazin wird direkt aufgefüllt
    state.gun.mag = Math.min(state.gun.mag, s.mag)
    hero.model.scale.setScalar(s.charSize)
    const model = EVO_MODELS[build.evolution] ?? build.weapon
    if (model !== heroWeapon) {
      heroWeapon = model
      hero.setWeapon(model)
    }
  }
  let heroWeapon = null

  function startReload() {
    const g = state.gun
    if (g.reload > 0 || g.mag >= state.stats.mag || state.phase === 'select') return
    g.reload = 1
  }

  function finishReload() {
    const g = state.gun
    g.reload = 0
    g.mag = state.stats.mag
    state.buffs.killRush = 0
    if (state.stats.fx.freshMag) state.buffs.fresh = 1
  }

  // Munition zurückgewinnen (Capacitor, Recharge)
  function gainAmmo(n) {
    const g = state.gun
    if (g.reload > 0) return
    g.mag = Math.min(state.stats.mag, g.mag + n)
    if (state.stats.fx.dynamo) state.buffs.dynamo = 2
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
    // Eines der nächsten Tore außerhalb des Sichtfelds, mit etwas Zufall. Auf dem großen Hof wären die
    // fernsten Tore zu weit weg; die nächsten drei verteilen den Druck auf mehrere Richtungen.
    const p = state.player
    const list = SPAWNS.map((g) => ({ g, d: Math.hypot(g.x - p.x, g.z - p.z) }))
    const out = list.filter((x) => x.d >= SPAWN_MIN_DIST).sort((a, b) => a.d - b.d)
    const pool = out.length ? out.slice(0, 3) : list.sort((a, b) => b.d - a.d).slice(0, 1)
    return pool[Math.floor(Math.random() * pool.length)].g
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
      st: createStatus(),
    }
    e.basePalette = e.palette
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
      // Kettenreaktion leicht verzögert, damit es knallt statt zu verschmelzen.
      // Gegen Zombies wächst der Schaden mit deren HP, gegen den Spieler nur wie Zombie-Schaden
      // (sonst tötet ein Fass ab Welle ~40 sofort)
      const wave = Math.max(1, state.wave)
      state.pendingBlasts.push({
        x: obj.x, z: obj.z, t: 0.08, radius: BARREL.radius,
        damage: BARREL.damage * hpMultiplier(wave), color: 0xff6a20,
        selfDamage: (BARREL.selfDamage * damageMultiplier(wave)) / hpMultiplier(wave),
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
    if (overlaps(p.x, p.z, playerRadius())) return
    if (state.enemies.some((e) => !e.dead && overlaps(e.x, e.z, e.radius))) return
    placeObject('wall', ix, iz)
    state.gadget--
    fx.burst({ x: cx, z: cz, y: 0.2, count: 8, color: 0x8a8fa8, speed: 2, size: 0.1, life: 0.5 })
  }

  // ---------- Schaden ----------
  const playerRadius = () => PLAYER.radius * (state.stats?.charSize ?? 1)

  // Gegner rund um einen Punkt wegstoßen (nach Level-up, Schildbruch, Ausweichen)
  function pushEnemies(x, z, radius, force) {
    for (const e of state.enemies) {
      if (e.dead || e.boss) continue
      const dx = e.x - x
      const dz = e.z - z
      const d = Math.hypot(dx, dz)
      if (d > radius || d < 1e-4) continue
      const k = force * (1 - d / radius) * (e.type === 'brute' ? 0.4 : 1)
      e.knockX += (dx / d) * k
      e.knockZ += (dz / d) * k
    }
  }

  // Reihenfolge: Schild → Ausweichen → Seelenherz → Leben
  function hurtPlayer(amount) {
    const p = state.player
    const s = state.stats
    if (p.dead || state.phase === 'over' || p.invuln > 0 || amount <= 0) return
    if (state.shield.up) {
      // Der Schild blockt den Treffer; das zählt nicht als „getroffen“
      state.shield.up = false
      state.shield.t = s.fx.stalwart ? 60 : 120
      p.invuln = PLAYER.invulnerable
      pushEnemies(p.x, p.z, 3.5, 10)
      fx.shockwave(p.x, p.z, 3.5, HOLY, 0.5)
      message('SCHILD GEBROCHEN', 1.2)
      return
    }
    if (s.dodge > 0 && Math.random() < s.dodge * PLAYER.dodgeDecay ** state.dodgeStreak) {
      state.dodgeStreak++
      p.invuln = 0.35
      pushEnemies(p.x, p.z, 2.2, 6)
      fx.burst({ x: p.x, z: p.z, y: 1, count: 8, color: 0xffffff, speed: 4, size: 0.08, life: 0.4, glow: 2 })
      return
    }
    state.dodgeStreak = 0
    p.hurt = 1
    p.invuln = PLAYER.invulnerable
    shake = Math.max(shake, 0.18)
    onPlayerHit()
    if (state.soul.hearts > 0) {
      state.soul.hearts--
      fx.burst({ x: p.x, z: p.z, y: 1.2, count: 12, color: HEX, speed: 4, size: 0.1, life: 0.6, glow: 2.5 })
      if (s.fx.soulLink) {
        fx.shockwave(p.x, p.z, 12, HEX, 0.7)
        for (const e of state.enemies) if (!e.dead && !e.boss) damageEnemy(e, e.maxHp * 0.8, 0, 0, 'soul')
      }
      return
    }
    p.hp -= s.fx.glass ? p.hp : amount
    fx.burst({ x: p.x, z: p.z, y: 1, count: 6, color: 0xff3a3a, speed: 3, size: 0.09, life: 0.5, glow: 1.5 })
    if (p.hp <= 0) {
      p.hp = 0
      p.dead = true
      fx.burst({ x: p.x, z: p.z, y: 1, count: 30, color: 0xffbe1a, speed: 6, size: 0.18, life: 1.4 })
      shake = 0.6
      endRun(false)
    }
  }

  // Treffer bricht Stapel-Boni ab, Anger springt an
  function onPlayerHit() {
    const d = state.buffs
    d.tailwind = d.tailwindT = d.shadow = d.shadowT = 0
    if (state.stats.fx.anger && d.angerCd <= 0) {
      d.anger = 30
      d.angerCd = 60
      message('ANGER! +75 % SCHADEN UND FEUERRATE', 1.6)
    }
  }

  function heal(amount) {
    const p = state.player
    if (amount <= 0 || p.dead) return
    p.hp = Math.min(p.maxHp, p.hp + amount)
  }

  const soulMax = () => {
    const f = state.stats.fx
    return f.soulShield || f.soulExpand || f.soulLink ? 3 + 2 * (f.soulExpand ?? 0) : 0
  }

  function grantSoul(n) {
    const before = state.soul.hearts
    state.soul.hearts = Math.min(soulMax(), before + n)
    state.soul.received += state.soul.hearts - before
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

  // ---------- Schaden an Gegnern ----------
  // src: 'bullet' | 'summon' | 'burn' | 'curse' | 'lightning' | 'smite' | 'glare' | 'blast' | …
  function damageEnemy(e, amount, kx = 0, kz = 0, src = 'bullet', big = false) {
    if (e.dead || amount <= 0) return false
    if (state.stats.fx.wither && isCursed(e.st)) amount *= 1.3
    e.hp -= amount
    const knock = e.boss ? 0.05 : e.type === 'brute' ? 0.4 : 1
    e.knockX += kx * knock
    e.knockZ += kz * knock
    if (src !== 'burn' && src !== 'glare') {
      e.flash = 1
      fx.burst({ x: e.x, z: e.z, y: 0.9 * e.scale, count: big ? 6 : 3, color: big ? 0xffe14d : SLIME, speed: big ? 5 : 3, size: 0.09, life: 0.5, glow: big ? 2.6 : 1.6 })
    } else e.flash = Math.max(e.flash, 0.35)
    if (e.hp <= 0) {
      killEnemy(e, src)
      return true
    }
    return false
  }

  // Werte der Statuseffekte (wachsen nur über eigene Boni)
  function burnDps() {
    const s = state.stats
    let dps = STATUS.burn.dps * s.burnDamage * s.allDamage
    if (s.fx.heatwave) dps *= s.damageFactor
    if (s.fx.overclock && state.gun.mag < s.mag * 0.75) dps *= 2
    return dps
  }
  const lightningDamage = () => state.stats.lightningDamage * state.stats.allDamage
  const curseDamage = () => state.stats.curseDamage * state.stats.bulletDamage

  function freezeEnemy(e) {
    const s = state.stats
    const fresh = applyFreeze(e.st, STATUS.freeze.duration * s.freezeDuration, e.boss)
    if (!fresh) return
    fx.burst({ x: e.x, z: e.z, y: 0.9 * e.scale, count: 8, color: ICE, speed: 3, size: 0.1, life: 0.6, glow: 2.4 })
    if (s.fx.frostbite) damageEnemy(e, e.maxHp * (e.boss ? 0.01 : 0.15) * s.fx.frostbite, 0, 0, 'freeze')
    if (s.fx.steamBurn && !e.dead) addBurn(e.st, burnDps(), 2)
  }

  function curseEnemy(e) {
    if (applyCurse(e.st, curseDamage())) {
      fx.burst({ x: e.x, z: e.z, y: 1.2 * e.scale, count: 5, color: HEX, speed: 2, size: 0.09, life: 0.6, glow: 2.6, up: 2 })
    }
  }

  // Treffer-Effekte mit Chance (Waffe, Geist mit Hex Spirit, Blick mit Sight Magic)
  function onHitEffects(e, damage, proc = 1) {
    const f = state.stats.fx
    const roll = (chance) => Math.random() < Math.min(1, chance * proc)
    if (e.dead) return
    if (f.kindle && roll(0.5)) addBurn(e.st, burnDps(), f.kindle)
    if (f.frostTouch && roll(0.35)) freezeEnemy(e)
    if (f.hex && roll(0.35)) curseEnemy(e)
    if (f.cryoRounds && roll(0.1)) freezeEnemy(e)
    if (f.cryoRail) freezeEnemy(e)
    if (f.stormRifle && roll(0.15)) lightning(e)
    if (f.incendiary && roll(0.2)) {
      fx.burst({ x: e.x, z: e.z, y: 0.6, count: 8, color: FIRE, speed: 3, size: 0.12, life: 0.5, glow: 2.4 })
      for (const o of state.enemies) {
        if (!o.dead && Math.hypot(o.x - e.x, o.z - e.z) < 1.4 + o.radius) addBurn(o.st, burnDps(), 2)
      }
    }
    if (f.executioner && !e.dead && !e.boss && e.hp < e.maxHp * 0.2) {
      e.hp = 0
      killEnemy(e, 'bullet')
    }
  }

  // Blitz: schlägt bei einem Gegner ein und trifft alles im kleinen Radius
  function lightning(target, damage = lightningDamage(), src = 'lightning') {
    const s = state.stats
    const r = STATUS.lightning.radius * s.lightningArea
    addBolt(target.x, target.z)
    fx.flash(target.x, 1.2, target.z, 1.2, SPARK, 0.08)
    fx.burst({ x: target.x, z: target.z, y: 0.6, count: 8, color: SPARK, speed: 5, size: 0.07, life: 0.35, glow: 3 })
    for (const e of state.enemies) {
      if (e.dead || Math.hypot(e.x - target.x, e.z - target.z) > r + e.radius) continue
      const burning = burnStacks(e.st) > 0
      damageEnemy(e, damage, 0, 0, src)
      if (s.fx.flashpoint && burning) {
        state.pendingBlasts.push({ x: e.x, z: e.z, t: 0.04, radius: 1.6, damage: 27 * s.allDamage, color: 0xffb040, src: 'blast' })
      }
    }
    if (s.fx.capacitor && Math.random() < 0.2) gainAmmo(3)
  }

  function addBolt(x, z) {
    if (state.bolts.length < 40) state.bolts.push({ x, z, t: 0.16, seed: Math.random() * 100 })
  }

  // Nächster lebender Gegner an einem Punkt
  function nearestEnemy(x, z, maxDist = Infinity, skip = null) {
    let best = null
    let bestD = maxDist
    for (const e of state.enemies) {
      if (e.dead || (skip && skip.has(e.id))) continue
      const d = Math.hypot(e.x - x, e.z - z)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  // Zufällige Gegner in Reichweite
  function enemiesNear(x, z, radius, n) {
    const list = state.enemies.filter((e) => !e.dead && Math.hypot(e.x - x, e.z - z) < radius)
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const t = list[i]
      list[i] = list[j]
      list[j] = t
    }
    return list.slice(0, n)
  }

  // Lichtschlag um den Spieler (nach der letzten Kugel)
  function smiteBurst() {
    const p = state.player
    const s = state.stats
    const hearts = Math.ceil(p.hp / PLAYER.heart)
    const damage = (STATUS.smite.damage + 11 * hearts * (s.fx.righteous ?? 0)) * s.allDamage * s.fx.smite
    fx.shockwave(p.x, p.z, STATUS.smite.radius, HOLY, 0.45)
    for (const e of enemiesNear(p.x, p.z, STATUS.smite.radius + 0.5, 999)) {
      addBolt(e.x, e.z)
      damageEnemy(e, damage, 0, 0, 'smite')
    }
  }

  function killEnemy(e, src = 'bullet') {
    e.dead = true
    e.attacking = false
    const frozen = isFrozen(e.st)
    clearStatus(e.st)
    e.palette = e.basePalette
    state.kills++
    const size = e.scale
    fx.decal(e.x, e.z, 1.4 * size, SLIME, 0.9)
    fx.burst({ x: e.x, z: e.z, y: 0.8 * size, count: Math.round(8 * size), color: e.palette.skin, speed: 4 * size, size: 0.16 * size, life: 1.1 })
    fx.burst({ x: e.x, z: e.z, y: 0.8 * size, count: Math.round(8 * size), color: SLIME, speed: 5 * size, size: 0.1 * size, life: 0.7, glow: 2 })
    onKillEffects(e, src, frozen)

    if (e.boss) {
      const index = bossIndex(state.wave)
      state.boss = null
      state.bosses++
      shake = 0.9
      state.score += BOSS.score * index
      for (let i = 0; i < 6; i++) {
        state.pendingBlasts.push({ x: e.x + rand(-2, 2), z: e.z + rand(-2, 2), t: 0.15 * i, radius: 2.5, damage: 0, color: 0xff3dd8 })
      }
      // Belohnung: großes Health-Pack und ein Relikt (1 aus 3) statt XP
      dropHealth(e.x, e.z, BOSS.heal, true)
      state.picks.push('boss')
      message('KOLOSS BESIEGT! WÄHLE EIN RELIKT', 3)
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
  }

  // Effekte beim Tod eines Gegners
  function onKillEffects(e, src, frozen) {
    const s = state.stats
    const f = s.fx
    const c = state.counters
    if (f.killRush) state.buffs.killRush = Math.min(40, state.buffs.killRush + 1)
    if (f.shrapnel && state.bullets.length < BULLET_MAX) {
      for (let i = 0; i < 3 * f.shrapnel; i++) {
        makeBullet(e.x, e.z, Math.random() * Math.PI * 2, {
          damage: s.bulletDamage * 0.1, src: 'shrapnel', proc: false, pierce: 0, bounces: 0, splash: 0, size: 0.6,
          range: 6, color: SUMMON_COLORS.fireball, skip: e.id,
        })
      }
    }
    if (f.shatter && frozen) {
      state.pendingBlasts.push({
        x: e.x, z: e.z, t: 0.05, radius: 1.8 + e.radius, damage: e.maxHp * 0.07 * (e.boss ? 0.1 : 1) * f.shatter, color: ICE, src: 'shatter',
      })
    }
    if (f.combustion && ++c.combustion % 3 === 0) addFire(e.x, e.z, 1.6, 4, 'burn')
    if (src === 'curse') {
      c.curseKills++
      if (f.plague) for (const o of enemiesNear(e.x, e.z, 3, 6)) curseEnemy(o)
    }
    if (src === 'smite') {
      c.smiteKills++
      if (f.angelic && c.smiteKills % 500 === 0) heal(PLAYER.heart)
      if (f.crusader && state.shield.owned && !state.shield.up) state.shield.t = Math.max(0, state.shield.t - 1)
    }
    if (src === 'summon') {
      c.summonKills++
      if (c.summonKills % 500 === 0) {
        if (f.soulSiphon) {
          grantSoul(f.soulSiphon)
          message('SEELENHERZ!', 1.4)
        }
        if (f.leeches) heal(PLAYER.heart * f.leeches)
      }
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
    if (Math.hypot(p.x - e.x, p.z - e.z) < e.stats.blast + playerRadius()) hurtPlayer(e.stats.damage)
    for (const obj of [...dyn.values()]) {
      if (Math.hypot(obj.x - e.x, obj.z - e.z) < e.stats.blast) damageObject(obj, e.stats.damage * 4)
    }
  }

  // src = Schadensquelle, proc = Treffer-Effekte auslösen (Raketen des Spielers), burn = Brand-Stapel
  function explode(x, z, radius, damage, color = 0xff8a3b, selfDamage = 0, { src = 'blast', proc = 0, burn = 0 } = {}) {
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
      const amount = damage * (0.35 + 0.65 * k)
      if (damageEnemy(e, amount, nx * 8 * k, nz * 8 * k, src)) continue
      if (burn) addBurn(e.st, burnDps(), burn)
      if (proc) onHitEffects(e, amount, proc)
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
    const magnet = state.stats.pickup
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
        collectOrb(o)
      }
    }
  }

  function collectOrb(o) {
    const s = state.stats
    addXp(o.value * s.xpGain)
    if (s.fx.recharge && Math.random() < 0.1 * s.fx.recharge) gainAmmo(1)
    if (s.fx.thrill) state.buffs.thrill = 1
  }

  // Level 20 bringt die Waffen-Evolution statt der normalen Karten
  function addXp(value) {
    state.xp += value
    while (state.xp >= xpNext(state.level)) {
      state.xp -= xpNext(state.level)
      state.level++
      state.picks.push(state.level === EVOLUTION_LEVEL && !build.evolution ? 'evolution' : 'level')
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
  // 'level': 5 Karten aus den Bäumen und Synergien, 'evolution': 3 Evolutionen, 'boss': 3 Relikte
  function openChoice() {
    const source = state.picks.shift()
    let cards = []
    if (source === 'boss') cards = rollRelics(build)
    else if (source === 'evolution') cards = evolutionCards(build)
    if (!cards.length) cards = rollCards(build, { level: state.level })
    state.choice = { source, cards }
    firing = false
  }

  function chooseCard(index) {
    const card = state.choice?.cards[index]
    if (!card) return
    const p = state.player
    const result = applyCard(build, card)
    refreshStats()
    heal(result.heal)
    if (result.soulHearts) grantSoul(result.soulHearts)
    if (card.kind === 'evolution') {
      message(`EVOLUTION: ${card.title}!`, 3)
      fx.shockwave(p.x, p.z, 3, 0xff3dd8, 0.6)
    } else if (card.kind === 'synergy') message(`SYNERGIE: ${card.title}!`, 2.4)
    else if (card.kind === 'relic') message(card.title, 2.4)
    state.choice = null
    // Nach der Wahl werden die Gegner vom Spieler weggestoßen
    pushEnemies(p.x, p.z, 7, 14)
    fx.shockwave(p.x, p.z, 7, 0x5ef0ff, 0.45)
  }

  // ---------- Schießen ----------
  // Ein Geschoss. o überschreibt die Werte der Waffe (Splitter, Feuerbälle, Geister, …)
  function makeBullet(x, z, angle, o = {}) {
    const s = state.stats
    const w = WEAPONS[build.weapon]
    const speed = Math.max(4, (o.speed ?? s.bulletSpeed) * (o.jitter ? rand(0.85, 1.1) : 1))
    const range = o.range ?? s.range
    const size = o.size ?? s.size
    const splash = o.splash ?? (s.splash ? s.splash * Math.sqrt(s.size) : 0)
    const hits = new Set()
    if (o.skip != null) hits.add(o.skip)
    const tracer = w.tracer ?? [0.06, 0.9]
    state.bullets.push({
      x, z, px: x, pz: z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, angle,
      life: range / speed, range,
      damage: o.damage ?? s.bulletDamage,
      pierce: o.pierce ?? s.pierce,
      bounces: o.bounces ?? s.bounce,
      bounced: 0,
      size,
      knock: o.knock ?? s.knockback,
      splash,
      src: o.src ?? 'bullet',
      proc: o.proc ?? s.proc,
      summon: !!o.summon,
      burn: o.burn ?? 0,
      freeze: !!o.freeze,
      fireball: !!o.fireball,
      lensed: false,
      hits,
      color: o.color ?? tc(w.color),
      width: (o.width ?? tracer[0]) * Math.sqrt(size),
      length: o.length ?? tracer[1],
      rocket: splash > 0,
    })
  }

  // Mehrere Projektile: Schrot streut zufällig, sonst als Fächer
  function volley(x, z, yaw, n, spread, opts = {}) {
    const scatter = WEAPONS[build.weapon].projectiles > 1
    for (let i = 0; i < n; i++) {
      let angle
      if (n === 1 || scatter) angle = yaw + (Math.random() - 0.5) * spread
      else {
        const fan = Math.max(spread, 0.09 * (n - 1))
        angle = yaw + (i / (n - 1) - 0.5) * fan + (Math.random() - 0.5) * spread * 0.15
      }
      makeBullet(x, z, angle, { jitter: scatter, ...opts })
    }
  }

  function fire() {
    const p = state.player
    const g = state.gun
    const s = state.stats
    const f = s.fx
    if (p.cooldown > 0 || g.reload > 0) return
    if (g.mag < 1) return startReload()
    p.cooldown += 1 / s.rate
    const first = g.mag >= s.mag
    // Entrench: im Stehen mit 40 % Chance keine Munition
    if (!(f.entrench && !state.moveInput && Math.random() < 0.4)) g.mag -= 1
    const last = g.mag < 1
    state.shots++

    const sin = Math.sin(p.yaw)
    const cos = Math.cos(p.yaw)
    // Mündung: Waffe hängt rechts vor der Brust
    const mx = p.x + cos * 0.08 + sin * s.charSize
    const mz = p.z - sin * 0.08 + cos * s.charSize
    const w = WEAPONS[build.weapon]

    if (s.flame) flameTick(mx, mz)
    else {
      let n = s.projectiles
      if (f.hammerFan && (first || last)) n += 3
      volley(mx, mz, p.yaw, n, s.spreadRad)
      for (let i = 0; i < (f.rearGuard ?? 0); i++) makeBullet(p.x - sin * 0.5, p.z - cos * 0.5, p.yaw + Math.PI + rand(-0.06, 0.06))
      if (f.backVolley) volley(p.x - sin * 0.5, p.z - cos * 0.5, p.yaw + Math.PI, n, s.spreadRad)
      p.recoil = 1
      shake = Math.max(shake, w.shake)
      const big = s.projectiles > 1 || s.splash || build.weapon === 'sniper'
      fx.flash(mx, GUN_HEIGHT, mz, big ? 1.6 : 0.9, w.color, 0.06)
      muzzleLight.position.set(mx, GUN_HEIGHT + 0.3, mz)
      muzzleLight.color.set(w.color)
      muzzleLight.intensity = 14
      if (!s.splash) fx.casing(p.x + cos * 0.15 + sin * 0.6, GUN_HEIGHT, p.z - sin * 0.15 + cos * 0.6, p.yaw)
    }
    shotEffects(last, mx, mz)
    if (last) startReload()
  }

  // Effekte im Schussrhythmus: jeder n-te Schuss und die letzte Kugel des Magazins
  function shotEffects(last, mx, mz) {
    const p = state.player
    const s = state.stats
    const f = s.fx
    const n = state.shots
    if (f.stormCaller && n % 2 === 0) {
      for (let i = 0; i < f.stormCaller; i++) {
        const target = nearestEnemy(aim.x, aim.z, 5) ?? nearestEnemy(p.x, p.z, s.vision)
        if (target) lightning(target)
      }
    }
    if (f.fireball && n % 5 === 0) {
      for (let i = 0; i < f.fireball; i++) {
        makeBullet(mx, mz, p.yaw + (i - (f.fireball - 1) / 2) * 0.15, {
          damage: 44 * s.allDamage, splash: 2.4, pierce: 0, bounces: 0, size: 2.2, speed: 18, src: 'fireball', proc: 0,
          burn: 1, fireball: true, color: SUMMON_COLORS.fireball, width: 0.28, length: 0.6, range: 16,
        })
      }
    }
    if (f.sparkMag && n % 10 === 0) {
      for (let i = 1; i <= 5; i++) {
        const x = p.x + Math.sin(p.yaw) * i * 2.2
        const z = p.z + Math.cos(p.yaw) * i * 2.2
        const target = nearestEnemy(x, z, 2)
        if (target) lightning(target)
        else addBolt(x, z)
      }
    }
    if (!last) return
    if (f.novaMag) {
      const count = 10 * f.novaMag
      for (let k = 0; k < count; k++) {
        makeBullet(p.x, p.z, (k / count) * Math.PI * 2, { damage: s.bulletDamage * 0.15, pierce: 0, bounces: 0, splash: 0, proc: s.proc * 0.5, range: 10 })
      }
    }
    if (f.iceShards) {
      for (let k = 0; k < 3 * f.iceShards; k++) {
        makeBullet(mx, mz, p.yaw + (k - 1) * 0.25 + rand(-0.05, 0.05), {
          damage: s.bulletDamage * 0.5, freeze: true, splash: 0, pierce: 1, proc: 0, color: SUMMON_COLORS.shard, src: 'shard',
        })
      }
    }
    if (f.smite) smiteBurst()
    if (f.stormRelic) for (const e of enemiesNear(p.x, p.z, 7, 3)) lightning(e)
  }

  // Flammenwerfer: ein Tick trifft alle Gegner im Kegel mit freier Sicht, jeder Treffer ein Brand-Stapel
  function flameTick(mx, mz) {
    const p = state.player
    const s = state.stats
    const range = s.range
    const cone = (s.spreadRad / 2) * (1 + 0.15 * (s.projectiles - 1))
    for (const e of state.enemies) {
      if (e.dead) continue
      const dx = e.x - p.x
      const dz = e.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > range + e.radius) continue
      if (angleDiff(p.yaw, Math.atan2(dx, dz)) > cone + Math.atan2(e.radius, d)) continue
      if (!lineClear(p.x, p.z, e.x, e.z)) continue
      const k = s.knockback * 0.3
      if (damageEnemy(e, s.bulletDamage, (dx / (d || 1)) * k, (dz / (d || 1)) * k)) continue
      addBurn(e.st, burnDps(), 1)
      onHitEffects(e, s.bulletDamage, s.proc)
    }
    for (const obj of [...dyn.values()]) {
      if (obj.type !== 'barrel') continue
      const d = Math.hypot(obj.x - p.x, obj.z - p.z)
      if (d < range && angleDiff(p.yaw, Math.atan2(obj.x - p.x, obj.z - p.z)) < cone) damageObject(obj, s.bulletDamage)
    }
    // Sichtbare Flammen (nur Darstellung)
    for (let i = 0; i < 3; i++) {
      const angle = p.yaw + (Math.random() - 0.5) * cone * 1.6
      const speed = rand(11, 15)
      const life = (range / speed) * rand(0.8, 1.05)
      state.flames.push({ x: mx, z: mz, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, angle, life, maxLife: life, color: new THREE.Color() })
    }
    muzzleLight.position.set(mx, GUN_HEIGHT + 0.3, mz)
    muzzleLight.color.set(WEAPONS.flamer.color)
    muzzleLight.intensity = 10
    shake = Math.max(shake, WEAPONS.flamer.shake)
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
    b.bounced++
    return true
  }

  // Schaden des Drachen (wächst mit Elder Drake pro Minute, auch im Ei)
  function drakeDamage(m = state.summons.find((x) => x.kind === 'drake')) {
    if (!m) return 0
    const s = state.stats
    const minutes = Math.floor((state.runTime - m.born) / 60)
    return (22 + 16 * minutes * (s.fx.elderDrake ?? 0)) * s.summonDamage * s.allDamage
  }
  const drakeHatched = (m) => state.runTime - m.born >= 180

  // Ein Geschoss trifft einen Gegner. Liefert true, wenn der Gegner dabei stirbt.
  function hitEnemy(e, b) {
    const s = state.stats
    const f = s.fx
    const speed = Math.hypot(b.vx, b.vz) || 1
    const k = b.knock * 1.25
    const kx = (b.vx / speed) * k
    const kz = (b.vz / speed) * k
    if (b.summon) {
      summonHit(e, b.damage, kx, kz)
      if (!e.dead && b.burn) addBurn(e.st, burnDps(), b.burn)
      if (!e.dead && b.proc) onHitEffects(e, b.damage, b.proc)
      return e.dead
    }
    let dmg = b.damage
    let big = false
    if (b.src === 'bullet') {
      if (f.carom) dmg *= 1 + 0.2 * b.bounced
      if (f.drakeBond) {
        const drake = state.summons.find((x) => x.kind === 'drake' && drakeHatched(x))
        if (drake) dmg += 0.1 * f.drakeBond * drakeDamage(drake)
      }
      if (f.deadeye && Math.random() < 0.3) {
        dmg *= 3
        big = true
      }
    }
    if (isFrozen(e.st)) {
      if (f.cryoRounds) dmg *= 4
      if (f.cryoRail) dmg *= 1.5
    }
    if (damageEnemy(e, dmg, kx, kz, 'bullet', big)) return true
    if (b.burn) addBurn(e.st, burnDps(), b.burn)
    if (b.freeze) freezeEnemy(e)
    if (b.proc) onHitEffects(e, dmg, b.proc)
    else if (f.executioner && !e.dead && !e.boss && e.hp < e.maxHp * 0.2) {
      e.hp = 0
      killEnemy(e, 'bullet')
    }
    return e.dead
  }

  // Rakete oder Feuerball schlägt ein
  function bulletBlast(b) {
    const s = state.stats
    const f = s.fx
    const own = b.src === 'bullet'
    explode(b.x, b.z, b.splash, b.damage, b.fireball ? FIRE : f.cluster ? 0xff3dd8 : 0xff6a20, 0, {
      src: b.summon ? 'summon' : 'bullet', proc: own ? b.proc : 0, burn: b.burn,
    })
    if (!own) return
    if (f.cluster) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rand(-0.4, 0.4)
        const r = rand(1.2, 2.4)
        state.pendingBlasts.push({
          x: b.x + Math.sin(a) * r, z: b.z + Math.cos(a) * r, t: 0.12 + k * 0.07, radius: 1.4, damage: b.damage * 0.2, color: 0xff6ae8, src: 'bullet',
        })
      }
    }
    if (f.napalm) addFire(b.x, b.z, b.splash * 0.8, 3, 'dps', 0.5 * s.bulletDamage)
    if (f.thunderhead) for (const e of enemiesNear(b.x, b.z, b.splash + 2, 3)) lightning(e)
  }

  function updateBullets(dt) {
    const list = state.bullets
    const f = state.stats.fx
    const lenses = state.summons.filter((m) => m.kind === 'lens')
    const lensR = f.focal ? 0.34 : 0.68
    if (list.length > BULLET_MAX) list.splice(0, list.length - BULLET_MAX)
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
            b.bounced++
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
        // Linse: verstärkt jede eigene Kugel einmal
        if (!b.lensed && b.src === 'bullet' && lenses.length) {
          for (const lens of lenses) {
            if ((lens.x - b.x) ** 2 + (lens.z - b.z) ** 2 > lensR * lensR) continue
            const k = f.focal ? 2 : 1
            b.lensed = true
            b.damage *= 1 + 0.3 * k
            b.size *= 1 + 0.3 * k
            b.width *= 1 + 0.3 * k
            if (f.flareLens) b.burn += f.flareLens * k
            if (f.prism) b.bounces += 2 * f.prism * k
            fx.burst({ x: lens.x, z: lens.z, y: GUN_HEIGHT, count: 3, color: 0xffd34d, speed: 2, size: 0.07, life: 0.3, glow: 3 })
            break
          }
        }
        const reach = Math.max(0.08, 0.12 + 0.18 * (b.size - 1))
        for (const e of state.enemies) {
          if (e.dead || b.hits.has(e.id)) continue
          const r = e.radius * 1.1 + reach
          if ((e.x - b.x) ** 2 + (e.z - b.z) ** 2 > r * r) continue
          b.hits.add(e.id)
          if (b.splash) {
            done = true
            break
          }
          const killed = hitEnemy(e, b)
          if (killed && f.harvest && b.src === 'bullet') continue // Kills verbrauchen keinen Durchschlag
          if (b.pierce > 0) {
            b.pierce--
            continue
          }
          if (b.bounces > 0 && ricochet(b)) break
          done = true
          break
        }
      }
      if (b.rocket && Math.random() < 0.7) {
        fx.burst({ x: b.x, z: b.z, y: GUN_HEIGHT, count: 1, color: 0x6a6478, speed: 0.4, size: 0.18, life: 0.5, up: 0.6, gravity: -1 })
      }
      if (done) {
        if (b.splash) bulletBlast(b)
        list.splice(i, 1)
      }
    }
  }

  // ---------- Beschwörungen ----------
  // Anzahl der Beschwörungen an den Build anpassen
  function syncSummons() {
    const f = state.base.fx
    const want = { drake: f.drake ?? 0, spirit: f.spirit ?? 0, lens: f.lens ?? 0, blade: f.blade ?? 0, spear: 2 * (f.spear ?? 0), bug: f.sparkBug ?? 0 }
    for (const [kind, n] of Object.entries(want)) {
      const have = state.summons.filter((m) => m.kind === kind)
      for (let i = have.length; i < n; i++) {
        const p = state.player
        state.summons.push({
          kind, x: p.x, z: p.z, y: 1.4, angle: Math.random() * Math.PI * 2, cd: rand(0.3, 1), born: state.runTime,
          mode: 'orbit', tx: 0, tz: 0, t: 0, hits: new Map(), seen: new Set(),
        })
      }
    }
    // Position im Kreis gleichmäßig verteilen
    for (const kind of Object.keys(want)) {
      const list = state.summons.filter((m) => m.kind === kind)
      list.forEach((m, i) => (m.slot = (i / Math.max(1, list.length)) * Math.PI * 2))
    }
  }

  // Treffer einer Beschwörung: Rasereibäume wirken hier
  function summonHit(e, damage, kx = 0, kz = 0) {
    const f = state.stats.fx
    if (f.cull && !e.boss && Math.random() < 0.15) damage = Math.max(damage, e.hp + 1)
    if (damageEnemy(e, damage, kx, kz, 'summon')) return true
    if (f.hellspawn) addBurn(e.st, burnDps(), f.hellspawn)
    if (f.stormspawn && Math.random() < 0.3) lightning(e, lightningDamage(), 'summon')
    return e.dead
  }

  function updateSummons(dt) {
    const p = state.player
    const s = state.stats
    const f = s.fx
    const sd = s.summonDamage * s.allDamage
    for (const m of state.summons) {
      m.angle += dt * (m.kind === 'blade' ? 3.2 : m.kind === 'lens' ? 1.4 : 0.9)
      const a = m.angle + (m.slot ?? 0)
      const follow = (ox, oz, y, k = 5) => {
        m.x += (p.x + ox - m.x) * Math.min(1, dt * k)
        m.z += (p.z + oz - m.z) * Math.min(1, dt * k)
        m.y = y
      }
      switch (m.kind) {
        case 'drake': {
          if (!drakeHatched(m)) {
            follow(Math.sin(a) * 1.3, Math.cos(a) * 1.3, 0.35, 3)
            break
          }
          follow(Math.sin(a) * 1.8, Math.cos(a) * 1.8, 1.9, 3)
          const minutes = Math.floor((state.runTime - m.born) / 60)
          m.cd -= dt * s.summonRate * (1 + 0.1 * minutes * (f.warDrake ?? 0))
          if (m.cd > 0) break
          m.cd = 2
          const target = nearestEnemy(aim.x, aim.z, 6) ?? nearestEnemy(m.x, m.z, 14)
          if (!target) break
          const base = Math.atan2(target.x - m.x, target.z - m.z)
          for (let k = -1; k <= 1; k++) {
            makeBullet(m.x, m.z, base + k * 0.18, {
              damage: drakeDamage(m), speed: 20, pierce: 1, bounces: 0, splash: 0, size: 1.6, burn: 1, proc: 0, summon: true,
              src: 'drake', color: SUMMON_COLORS.fireball, width: 0.2, length: 0.5, range: 16,
            })
          }
          fx.flash(m.x, 1.9, m.z, 0.9, FIRE, 0.06)
          break
        }
        case 'spirit': {
          follow(Math.sin(a) * 1.5, Math.cos(a) * 1.5, 1.7 + Math.sin(time * 3 + m.slot) * 0.15)
          const rate = f.kindred ? s.rate / WEAPONS[build.weapon].rate : 1
          m.cd -= dt * 1.25 * s.summonRate * rate
          if (m.cd > 0) break
          m.cd = 1
          const target = nearestEnemy(m.x, m.z, 14)
          if (!target) break
          const base = Math.atan2(target.x - m.x, target.z - m.z)
          const shots = 1 + (f.spiritVolley ?? 0)
          for (let k = 0; k < shots; k++) {
            makeBullet(m.x, m.z, base + (k - (shots - 1) / 2) * 0.12, {
              damage: 9 * sd, speed: 30, pierce: 999, bounces: 0, splash: 0, size: 0.8, summon: true, src: 'spirit',
              burn: f.hexSpirit ? 2 : 0, proc: f.hexSpirit ? 0.5 : 0, color: SUMMON_COLORS.spirit, width: 0.1, length: 0.7, range: 16,
            })
          }
          break
        }
        case 'lens':
          m.x = p.x + Math.sin(a) * 2.4
          m.z = p.z + Math.cos(a) * 2.4
          m.y = GUN_HEIGHT
          break
        case 'blade': {
          m.x = p.x + Math.sin(a) * 1.9
          m.z = p.z + Math.cos(a) * 1.9
          m.y = 0.9
          let damage = 44 * sd
          if (f.galeEdge) damage *= s.moveFactor
          if (f.bladeMastery) damage *= s.damageFactor
          const every = 0.5 / s.summonRate
          for (const e of state.enemies) {
            if (e.dead || Math.hypot(e.x - m.x, e.z - m.z) > 0.6 + e.radius) continue
            if ((m.hits.get(e.id) ?? 0) > time) continue
            m.hits.set(e.id, time + every)
            const killed = summonHit(e, damage, Math.sin(a + Math.PI / 2) * 3, Math.cos(a + Math.PI / 2) * 3)
            if (!killed && f.shadowEdge) curseEnemy(e)
          }
          if (m.hits.size > 200) m.hits.clear()
          break
        }
        case 'spear':
          updateSpear(m, a, dt, sd)
          break
        case 'bug': {
          follow(Math.sin(-a) * 1.1, Math.cos(-a) * 1.1, 1.4)
          m.cd -= dt * s.summonRate / 3
          if (m.cd > 0) break
          m.cd = 1
          for (const e of enemiesNear(m.x, m.z, 9, 2)) lightning(e, lightningDamage() * s.summonDamage, 'summon')
          break
        }
      }
    }
    // Pulse: alle 2 s Flächenschaden um jede Beschwörung
    if (f.pulse) {
      state.timers.pulse -= dt
      if (state.timers.pulse <= 0) {
        state.timers.pulse = 2
        for (const m of state.summons) {
          if (m.kind === 'drake' && !drakeHatched(m)) continue
          fx.shockwave(m.x, m.z, 1.6, 0xa46bff, 0.3)
          for (const e of enemiesNear(m.x, m.z, 1.6, 999)) summonHit(e, 55 * sd * f.pulse)
        }
      }
    }
  }

  // Speer: kreist am Spieler, fliegt auf einen Gegner und kehrt zurück
  function updateSpear(m, a, dt, sd) {
    const p = state.player
    const s = state.stats
    const f = s.fx
    if (m.mode === 'orbit') {
      m.x += (p.x + Math.sin(a) * 1.2 - m.x) * Math.min(1, dt * 8)
      m.z += (p.z + Math.cos(a) * 1.2 - m.z) * Math.min(1, dt * 8)
      m.y = 1.5
      m.dir = a + Math.PI / 2
      m.cd -= dt * 0.77 * s.summonRate
      if (m.cd > 0) return
      const target = nearestEnemy(m.x, m.z, 10)
      if (!target) return
      m.cd = 1
      m.mode = 'fly'
      m.t = 0.7
      m.tx = target.x
      m.tz = target.z
      m.seen.clear()
      return
    }
    const tx = m.mode === 'fly' ? m.tx : p.x
    const tz = m.mode === 'fly' ? m.tz : p.z
    const dx = tx - m.x
    const dz = tz - m.z
    const d = Math.hypot(dx, dz)
    const step = 22 * dt
    m.dir = Math.atan2(dx, dz)
    m.x += (dx / (d || 1)) * Math.min(d, step)
    m.z += (dz / (d || 1)) * Math.min(d, step)
    m.t -= dt
    if (m.mode === 'fly') {
      const damage = (22 + 11 * s.hearts * (f.hallowedSpear ?? 0) + 16 * state.soul.received * (f.soulLance ?? 0)) * sd
      for (const e of state.enemies) {
        if (e.dead || m.seen.has(e.id) || Math.hypot(e.x - m.x, e.z - m.z) > 0.5 + e.radius) continue
        m.seen.add(e.id)
        summonHit(e, damage, (dx / (d || 1)) * 3, (dz / (d || 1)) * 3)
      }
      if (d < 0.2 || m.t <= 0) m.mode = 'return'
    } else if (d < 0.6) m.mode = 'orbit'
  }

  // ---------- Flächen, Auren und Laufzeit-Boni ----------
  // mode 'burn': setzt jede Sekunde einen Brand-Stapel, 'dps': direkter Schaden
  function addFire(x, z, r, t, mode, dps = 0) {
    if (state.fires.length >= 24) state.fires.shift()
    state.fires.push({ x, z, r, t, mode, dps, tick: 0 })
    fx.decal(x, z, r * 2, FIRE, 1.4)
  }

  function updateFires(dt) {
    for (let i = state.fires.length - 1; i >= 0; i--) {
      const z = state.fires[i]
      z.t -= dt
      z.tick -= dt
      if (Math.random() < dt * 8) fx.burst({ x: z.x + rand(-z.r, z.r) * 0.7, z: z.z + rand(-z.r, z.r) * 0.7, y: 0.1, count: 1, color: FIRE, speed: 0.5, size: 0.12, life: 0.5, glow: 2.5, up: 2, gravity: -1 })
      if (z.tick <= 0) {
        z.tick = z.mode === 'burn' ? 1 : 0.5
        for (const e of enemiesNear(z.x, z.z, z.r, 999)) {
          if (z.mode === 'burn') addBurn(e.st, burnDps(), 1)
          else damageEnemy(e, z.dps * 0.5, 0, 0, 'burn')
        }
      }
      if (z.t <= 0) state.fires.splice(i, 1)
    }
  }

  function gustDamage() {
    const s = state.stats
    const f = s.fx
    let damage = (22 + 6 * (f.eyeStorm ?? 0) + 16 * (f.aeroMastery ?? 0)) * s.allDamage * f.gust
    if (f.windborne) damage *= s.moveFactor
    return damage
  }

  function updateAuras(dt) {
    const p = state.player
    const s = state.stats
    const f = s.fx
    const T = state.timers
    const d = state.buffs
    if (p.dead) return

    // Laufzeit-Boni ablaufen lassen
    for (const k of ['fresh', 'anger', 'angerCd', 'thrill', 'dynamo']) d[k] = Math.max(0, d[k] - dt)
    if (f.tailwind && (d.tailwindT += dt) >= 10) {
      d.tailwindT = 0
      d.tailwind = Math.min(4, d.tailwind + 1)
    }
    if (f.shadowStep && (d.shadowT += dt) >= 10) {
      d.shadowT = 0
      d.shadow = Math.min(4, d.shadow + 1)
    }

    // Heilung, Seelenherzen, Schild
    if (f.regeneration && (state.regenT += dt) >= 90 / f.regeneration) {
      state.regenT = 0
      heal(PLAYER.heart)
    }
    if (f.soulShield && state.soul.hearts < soulMax() && (state.soul.timer += dt) >= 90) {
      state.soul.timer = 0
      grantSoul(1)
    }
    const shield = state.shield
    if (shield.owned && !shield.up) {
      shield.t -= dt
      if (shield.t <= 0) {
        shield.up = true
        message('SCHILD BEREIT', 1.2)
      }
    }
    if (f.wrath && shield.up && (T.wrath -= dt) <= 0) {
      T.wrath = 1
      const target = enemiesNear(p.x, p.z, 7, 1)[0]
      if (target) lightning(target)
    }

    // Blick: Schaden an allem in Sichtweite
    if (f.glare && (T.glare -= dt) <= 0) {
      T.glare = f.saccade ? 0.5 : 1
      const damage = 16 * (f.intenseGlare ? 2 : 1) * f.glare * s.allDamage
      for (const e of state.enemies) {
        if (e.dead || Math.hypot(e.x - p.x, e.z - p.z) > s.vision) continue
        if (!damageEnemy(e, damage, 0, 0, 'glare') && f.sightMagic) onHitEffects(e, damage, 0.5)
      }
    }

    // Wind: Böe in Blickrichtung, Eye of the Storm um den Spieler
    if (f.gust && (T.gust -= dt) <= 0) {
      T.gust = 2
      const speed = 7
      state.gusts.push({ x: p.x, z: p.z, vx: Math.sin(p.yaw) * speed, vz: Math.cos(p.yaw) * speed, angle: p.yaw, t: 3, tick: 0 })
      if (f.eyeStorm) {
        fx.shockwave(p.x, p.z, 2.6, 0xd8f4ff, 0.35)
        for (const e of enemiesNear(p.x, p.z, 2.6, 999)) damageEnemy(e, 2 * gustDamage(), 0, 0, 'gust')
      }
    }

    // Blazing: entzündet beim Laufen (häufiger, je schneller)
    if (f.blazing && state.moveInput && (T.blaze -= dt * s.moveFactor) <= 0) {
      T.blaze = 0.5
      for (const e of enemiesNear(p.x, p.z, 1.9, 999)) addBurn(e.st, burnDps(), f.blazing)
      fx.burst({ x: p.x, z: p.z, y: 0.2, count: 3, color: FIRE, speed: 1.5, size: 0.1, life: 0.4, glow: 2.4, up: 1.5 })
    }
  }

  function updateGusts(dt) {
    for (let i = state.gusts.length - 1; i >= 0; i--) {
      const g = state.gusts[i]
      g.t -= dt
      g.tick -= dt
      g.x += g.vx * dt
      g.z += g.vz * dt
      const ix = cellX(g.x)
      const iz = cellZ(g.z)
      if (g.tick <= 0) {
        g.tick = 0.5
        const damage = gustDamage()
        for (const e of enemiesNear(g.x, g.z, 1.4, 999)) damageEnemy(e, damage, g.vx * 0.4, g.vz * 0.4, 'gust')
      }
      if (Math.random() < dt * 14) fx.burst({ x: g.x + rand(-0.8, 0.8), z: g.z + rand(-0.8, 0.8), y: 0.5, count: 1, color: 0xd8f4ff, speed: 1, size: 0.08, life: 0.4, glow: 1.6, up: 1 })
      if (g.t <= 0 || !inGrid(ix, iz) || solid[cellIndex(ix, iz)] === 1) state.gusts.splice(i, 1)
    }
    for (let i = state.bolts.length - 1; i >= 0; i--) {
      state.bolts[i].t -= dt
      if (state.bolts[i].t <= 0) state.bolts.splice(i, 1)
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

      // Statuseffekte: Brand-Ticks, Fluch, Einfrieren
      const out = tickStatus(e.st, dt)
      if (out.burn) {
        damageEnemy(e, out.burn, 0, 0, 'burn')
        const glow = state.stats.fx.warmGlow
        if (glow && Math.random() < glow / 2000) {
          heal(PLAYER.heart)
          message('WARM GLOW: +1 HERZ', 1.4)
        }
      }
      if (out.curse && !e.dead) {
        fx.burst({ x: e.x, z: e.z, y: 1 * e.scale, count: 10, color: HEX, speed: 4, size: 0.12, life: 0.6, glow: 3 })
        damageEnemy(e, out.curse, 0, 0, 'curse', true)
      }
      if (e.dead) continue
      if (burnStacks(e.st) && Math.random() < dt * (6 + burnStacks(e.st))) {
        fx.burst({ x: e.x, z: e.z, y: 0.6 * e.scale + 0.4, count: 1, color: FIRE, speed: 1, size: 0.12, life: 0.4, glow: 2.5, up: 3, gravity: -2 })
      }
      if (isCursed(e.st) && Math.random() < dt * 8) {
        fx.burst({ x: e.x, z: e.z, y: 1.3 * e.scale, count: 1, color: HEX, speed: 0.6, size: 0.08, life: 0.5, glow: 2.6, up: 1.5, gravity: -1 })
      }
      const frozen = isFrozen(e.st)
      e.palette = frozen && !e.boss ? FROZEN_PALETTES[e.type] : e.basePalette
      if (e.elite && Math.random() < dt * 3) {
        fx.burst({ x: e.x, z: e.z, y: 1.4 * e.scale, count: 1, color: 0xffd23d, speed: 0.6, size: 0.08, life: 0.6, glow: 2.6, up: 1.5, gravity: -1 })
      }

      // Rückstoß abklingen lassen
      e.x += e.knockX * dt
      e.z += e.knockZ * dt
      e.knockX *= Math.max(0, 1 - dt * 8)
      e.knockZ *= Math.max(0, 1 - dt * 8)

      // Gefrorene können sich nicht bewegen und nicht angreifen
      if (frozen) {
        e.vx = e.vz = 0
        e.attacking = false
        e.attack = 0
        e.fuse = 0
        e.charge = e.boss ? 0.3 : 0
        continue
      }

      const dx = p.x - e.x
      const dz = p.z - e.z
      const distance = Math.hypot(dx, dz)
      const reach = e.radius + playerRadius() + 0.35 * e.scale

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
        // Nettobewegung seit dem letzten Takt (inklusive Wegschieben durch Hindernisse und Nachbarn)
        const netMove = Math.hypot(e.x - (e.prevX ?? e.x + 1), e.z - (e.prevZ ?? e.z))
        e.prevX = e.x
        e.prevZ = e.z
        e.x += e.vx * dt
        e.z += e.vz * dt
        e.yaw = angleLerp(e.yaw, Math.atan2(distance < 4 ? dx : tx, distance < 4 ? dz : tz), Math.min(1, dt * 8))

        // Gegen Barrikaden: hängen bleiben und draufhauen.
        // Große Zombies passen nicht durch jede Lücke, die das Flussfeld (1 Zelle) kennt: wer lange
        // feststeckt, darf kurz durch Kisten und Absperrungen (nicht durch Zaun und Barrikaden)
        const ghost = (e.ghost = Math.max(0, (e.ghost ?? 0) - dt)) > 0
        const hit = collide(e, e.radius, ghost ? ghostBlocks : enemyBlocks)
        if (wantMove && !e.attacking && netMove < speed * dt * 0.15) {
          e.stuck = (e.stuck ?? 0) + dt
          if (e.stuck > 1.5 && !dyn.has(hit)) e.ghost = 1.2
        } else e.stuck = 0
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
      const min = a.radius + playerRadius()
      const d = Math.hypot(dx, dz)
      if (d < min && d > 1e-4) {
        a.x -= (dx / d) * (min - d)
        a.z -= (dz / d) * (min - d)
      }
      collide(a, a.radius, a.boss ? bossBlocks : a.ghost > 0 ? ghostBlocks : enemyBlocks)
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
      if (!b.pool && !p.dead && Math.hypot(p.x - b.x, p.z - b.z) < playerRadius() + 0.25 * b.size) {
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
        if (distance < e.radius + playerRadius() + 0.9 && e.attackCd <= 0 && !e.attacking) {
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
        if (!e.hitPlayer && distance < e.radius + playerRadius() + 0.3) {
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
    const g = state.gun
    const s = state.stats
    p.hurt = Math.max(0, p.hurt - dt * 3)
    p.recoil = Math.max(0, p.recoil - dt * 9)
    p.invuln = Math.max(0, p.invuln - dt)
    p.cooldown -= dt
    // Nur bei Dauerfeuer darf der Takt leicht vorauslaufen, sonst gäbe es Salven nach Pausen
    if (!firing || g.reload > 0) p.cooldown = Math.max(0, p.cooldown)
    if (p.dead) return

    // Nachladen: Fortschritt nach dem aktuellen Nachladetempo (Kill Rush, Blessed wirken sofort)
    if (g.reload > 0) {
      g.reload -= dt / s.reloadTime
      if (g.reload <= 0) finishReload()
    } else if (s.fx.overclock && !firing && g.mag < s.mag) {
      g.mag = Math.min(s.mag, g.mag + s.mag * 0.25 * dt) // Tank füllt sich, wenn man nicht schießt
    }

    let mx = 0
    let mz = 0
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1
    let amount = 1
    if (!mx && !mz && moveStick.active) {
      mx = moveStick.x
      mz = moveStick.z
      amount = Math.min(1, Math.hypot(mx, mz))
    }
    state.moveInput = !!(mx || mz)
    const len = Math.hypot(mx, mz) || 1
    // Beim Schießen läuft man langsamer (Run & Gun hebt das auf, Stille hält einen an)
    const maxSpeed = s.moveSpeed * (firing && g.reload <= 0 ? s.walk : 1) * amount
    const tx = (mx / len) * maxSpeed
    const tz = (mz / len) * maxSpeed
    p.vx += (tx - p.vx) * Math.min(1, dt * 14)
    p.vz += (tz - p.vz) * Math.min(1, dt * 14)
    p.x += p.vx * dt
    p.z += p.vz * dt
    collide(p, playerRadius(), playerBlocks)
    const speed = Math.hypot(p.vx, p.vz)
    p.moving = Math.min(1, speed / PLAYER.speed)
    p.phase += dt * speed * 2.4

    if (touchAim) touchAimPoint(mx, mz)
    p.yaw = Math.atan2(aim.x - p.x, aim.z - p.z)
    if (firing) fire()

    // Health-Packs einsammeln
    for (let i = state.pickups.length - 1; i >= 0; i--) {
      const pk = state.pickups[i]
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < PLAYER.pickupRadius * s.charSize && collectHealth(pk)) {
        scene.remove(pk.mesh)
        state.pickups.splice(i, 1)
      }
    }
  }

  // Zielpunkt bei Touch-Steuerung: Richtung des Ziel-Sticks (sonst Laufrichtung), mit Zielhilfe
  function touchAimPoint(mx, mz) {
    const p = state.player
    if (!aimStick.active && (mx || mz)) {
      const l = Math.hypot(mx, mz)
      aimStick.x = mx / l
      aimStick.z = mz / l
    }
    const dir = Math.atan2(aimStick.x, aimStick.z)
    let best = null
    let bestScore = Infinity
    const range = Math.min(state.stats.range, state.stats.vision + 2)
    for (const e of state.enemies) {
      if (e.dead) continue
      const dx = e.x - p.x
      const dz = e.z - p.z
      const d = Math.hypot(dx, dz)
      if (d > range) continue
      const off = angleDiff(dir, Math.atan2(dx, dz))
      if (off > AIM_ASSIST + Math.atan2(e.radius, d)) continue
      const score = off * 6 + d * 0.15
      if (score < bestScore) (bestScore = score), (best = e)
    }
    if (best) aim.set(best.x, GUN_HEIGHT, best.z)
    else aim.set(p.x + aimStick.x * 7, GUN_HEIGHT, p.z + aimStick.z * 7)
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

    updateStats()
    updatePlayer(dt)
    updateAuras(dt)
    updateSummons(dt)
    updateBullets(dt)
    updateFlames(dt)
    updateGusts(dt)
    updateFires(dt)
    updateBlobs(dt)
    updateHazards(dt)
    updateEnemies(dt)
    updateOrbs(dt)

    for (let i = state.pendingBlasts.length - 1; i >= 0; i--) {
      const b = state.pendingBlasts[i]
      b.t -= dt
      if (b.t <= 0) {
        state.pendingBlasts.splice(i, 1)
        explode(b.x, b.z, b.radius, b.damage, b.color, b.selfDamage, { src: b.src ?? 'blast', burn: b.burn ?? 0 })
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

    // Zielpunkt aus der Mausposition (bei Touch setzt ihn updatePlayer)
    if (!touchAim) {
      raycaster.setFromCamera(pointer, camera)
      raycaster.ray.intersectPlane(aimPlane, aim)
    }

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
    drawExtras(p)
    fx.drawTracers(tracers)
    fx.drawBlobs(state.blobs, time)
    fx.drawOrbs(state.orbs, time)
    fx.update(dt, camera)
    arena.update(time, state.player.x, state.player.z)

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

  // Beschwörungen, Böen, Blitze, Schild und Seelenherzen als Leuchtboxen
  function drawExtras(p) {
    const C = SUMMON_COLORS
    const box = (x, y, z, angle, length, width, color) => tracers.push({ x, y, z, angle, length, width, color })
    const f = state.stats.fx
    for (const m of state.summons) {
      switch (m.kind) {
        case 'drake':
          if (!drakeHatched(m)) {
            box(m.x, m.y + Math.abs(Math.sin(time * 6)) * 0.08, m.z, time * 0.5, 0.5, 0.42, C.egg)
          } else {
            const yaw = Math.atan2(aim.x - m.x, aim.z - m.z)
            box(m.x, m.y, m.z, yaw, 0.8, 0.34, C.drake)
            box(m.x, m.y + 0.05 + Math.sin(time * 14) * 0.12, m.z, yaw + Math.PI / 2, 1.3, 0.1, C.wing)
          }
          break
        case 'spirit':
          box(m.x, m.y, m.z, time * 2, 0.3, 0.3, C.spirit)
          break
        case 'lens': {
          const r = f.focal ? 0.34 : 0.68
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + time
            box(m.x + Math.sin(a) * r, m.y, m.z + Math.cos(a) * r, a + Math.PI / 2, 0.28 * r * 1.4, 0.06, C.lens)
          }
          break
        }
        case 'blade':
          box(m.x, m.y, m.z, m.angle + (m.slot ?? 0), 1.1, 0.12, f.shadowEdge ? C.shadow : C.blade)
          break
        case 'spear':
          box(m.x, m.y, m.z, m.dir ?? 0, 1.2, 0.08, C.spear)
          break
        case 'bug':
          box(m.x, m.y + Math.sin(time * 10) * 0.08, m.z, time * 4, 0.2, 0.2, C.bug)
          break
      }
    }
    for (const g of state.gusts) {
      for (let k = 0; k < 3; k++) {
        const a = g.angle + Math.PI / 2
        const o = (k - 1) * 0.6
        box(g.x + Math.sin(a) * o, 0.5 + k * 0.25, g.z + Math.cos(a) * o, g.angle + Math.sin(time * 12 + k) * 0.3, 0.9, 0.12, C.gust)
      }
    }
    // Blitze: Kette kleiner Würfel vom Himmel zum Boden
    for (const b of state.bolts) {
      let x = b.x
      let z = b.z
      for (let k = 0; k < 18; k++) {
        const y = k * 0.4
        x += Math.sin(b.seed + k * 2.3) * 0.12
        z += Math.cos(b.seed + k * 1.7) * 0.12
        box(x, y, z, 0, 0.16, 0.16, C.bolt)
      }
    }
    if (state.shield.up) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + time * 1.5
        const r = 0.85 * state.stats.charSize
        box(p.x + Math.sin(a) * r, 0.9 + Math.sin(time * 3 + k) * 0.1, p.z + Math.cos(a) * r, a + Math.PI / 2, 0.3, 0.05, C.shield)
      }
    }
    for (let k = 0; k < state.soul.hearts; k++) {
      const a = (k / state.soul.hearts) * Math.PI * 2 - time * 2
      box(p.x + Math.sin(a) * 0.6, 2.2 * state.stats.charSize, p.z + Math.cos(a) * 0.6, a, 0.16, 0.16, C.soul)
    }
  }

  // Aktive Laufzeit-Boni für die Anzeige
  function hudBuffs() {
    const d = state.buffs
    const f = state.stats.fx
    const list = []
    if (d.tailwind) list.push(`TAILWIND +${d.tailwind * 10} %`)
    if (d.shadow) list.push(`SHADOW STEP ×${d.shadow}`)
    if (d.anger > 0) list.push(`ANGER ${Math.ceil(d.anger)}s`)
    if (d.fresh > 0) list.push('FRESH MAG')
    if (d.thrill > 0) list.push('THRILL')
    if (d.dynamo > 0) list.push('DYNAMO')
    if (f.killRush && d.killRush) list.push(`KILL RUSH +${d.killRush * 5} %`)
    const egg = state.summons.find((m) => m.kind === 'drake' && !drakeHatched(m))
    if (egg) {
      const left = Math.max(0, Math.ceil(180 - (state.runTime - egg.born)))
      list.push(`DRACHEN-EI ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`)
    }
    return list
  }

  function emitHud() {
    const p = state.player
    const s = state.stats
    const g = state.gun
    const boss = state.boss && !state.boss.dead ? state.boss : null
    const hud = {
      hp: Math.max(0, Math.ceil(p.hp)),
      maxHp: p.maxHp,
      hearts: s.hearts,
      wave: state.wave,
      left: state.roster.length + state.enemies.filter((e) => !e.dead).length + (state.bossTimer > 0 ? 1 : 0),
      score: state.score,
      best: Math.max(best, state.score),
      bestWave: Math.max(bestWave, state.wave),
      level: state.level,
      xp: Math.floor(state.xp),
      xpNext: xpNext(state.level),
      gadget: state.gadget,
      weapon: {
        id: build.weapon,
        name: WEAPONS[build.weapon].name,
        evo: build.evolution ? EVOLUTION_BY_ID[build.evolution].name : null,
        mag: Math.floor(g.mag),
        magSize: s.mag,
        reload: g.reload > 0 ? Math.round((1 - g.reload) * 20) / 20 : null,
      },
      defense: {
        shield: state.shield.owned ? (state.shield.up ? 1 : Math.max(0, 1 - state.shield.t / (s.fx.stalwart ? 60 : 120))) : null,
        soul: state.soul.hearts,
        soulMax: soulMax(),
        dodge: Math.round(s.dodge * 100),
      },
      buffs: state.phase === 'select' ? [] : hudBuffs(),
      select:
        state.phase === 'select'
          ? WEAPON_IDS.map((id) => {
              const w = WEAPONS[id]
              return {
                id, name: w.name, text: w.text, icon: w.icon, damage: w.damage, rate: w.rate, projectiles: w.projectiles, mag: w.mag,
                reload: w.reload, spread: w.spread, pierce: w.flame ? '∞' : w.pierce, last: id === lastWeapon,
              }
            })
          : null,
      overview: state.paused || state.phase === 'over' ? buildOverview(build) : null,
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
            cards: state.choice.cards.map(({ kind, title, text, icon, tag, color, tier }) => ({ kind, title, text, icon, tag, color, tier: tier ?? 0 })),
            more: state.picks.length,
          }
        : null,
      result: state.result,
      skins: SKINS.map((sk) => ({
        id: sk.id, name: sk.name, wave: sk.wave, unlocked: skinsUnlocked.has(sk.id), active: sk.id === skinId,
        color: `#${sk.body.toString(16).padStart(6, '0')}`, rainbow: !!sk.rainbow,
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
    const frozen = state.paused || !!state.choice || state.phase === 'select'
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
      touchAim = false
    },
    // Bewegungs-Stick: x nach rechts, y nach unten, Länge 0..1 (null = losgelassen)
    setMove(x, y) {
      moveStick.active = x != null
      moveStick.x = x ?? 0
      moveStick.z = y ?? 0
    },
    // Ziel-Stick: Richtung in Bildschirmkoordinaten (null = losgelassen, Richtung bleibt)
    setAimStick(x, y) {
      touchAim = true
      aimStick.active = x != null
      if (x != null && (x || y)) {
        const l = Math.hypot(x, y)
        aimStick.x = x / l
        aimStick.z = y / l
      }
    },
    setFiring(value) {
      firing = value && !state.choice && !state.paused && state.phase !== 'select'
    },
    reload() {
      if (state.phase !== 'over') startReload()
    },
    placeBarricade,
    chooseWeapon,
    chooseCard,
    setSkin(id) {
      if (!skinsUnlocked.has(id)) return
      applySkin(id)
      saveSkin(id)
      emitHud()
    },
    togglePause() {
      if (state.phase === 'over' || state.phase === 'select' || state.choice) return
      state.paused = !state.paused
      emitHud()
    },
    pause() {
      keys.clear()
      firing = false
      moveStick.active = aimStick.active = false
      if (state.phase !== 'over' && state.phase !== 'select' && !state.paused && !state.choice) {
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
    // Für Tests im Browser: Zustand lesen, Zeit vorspulen, Karten direkt geben
    debug: {
      state: () => state,
      build: () => build,
      step(seconds, autoChoose = true) {
        for (let t = 0; t < seconds; t += STEP) {
          if (state.phase === 'select' || state.paused) return
          if (state.choice) {
            if (!autoChoose) return
            chooseCard(0)
          }
          update(STEP)
        }
      },
      give(kind, id) {
        const result = applyCard(build, { kind, id })
        refreshStats()
        if (result.soulHearts) grantSoul(result.soulHearts)
      },
      // Zielpunkt direkt in Weltkoordinaten (für Bots, wenn nicht gerendert wird)
      aimAt(x, z) {
        aim.set(x, GUN_HEIGHT, z)
      },
      // Render-Schleife anhalten, nur noch step() treibt das Spiel (Simulationen)
      halt() {
        cancelAnimationFrame(frame)
      },
      // Effekte verwerfen, die ohne Rendern nie ablaufen würden
      clearFx() {
        fx.clear()
      },
      get firing() {
        return firing
      },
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
