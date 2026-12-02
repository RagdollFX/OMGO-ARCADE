// OMGO CRAWLER: Spielschleife – verbindet Welt, Gegner, Physik (Ragdolls, Softbodies, Stoff, Blut-Flüssigkeit),
// Ego-Waffen, Licht und Nachbearbeitung.
import * as THREE from 'three'
import { AMMO_DROP_CHANCE, AMMO_MAX, DEFAULT_MELEE, EXIT_RATIO, MELEE, OVERKILL, PICKUPS, PLAYER, SCORE, START_AMMO, SWING, TILE, WALL_H, weaponSet } from './config.js'
import { bfs, castRay, generateDungeon, isWall, lineOfSight, moveCircle } from './dungeon.js'
import { createMaterialSet, disposePbrTextures, sharedUniforms } from './pbr.js'
import { buildWorld, preloadWorld, disposeWorldLibrary } from './world.js'
import { animateEnemy, armCount, blowOff, createEnemy, cutPart, detachToScene, disposeEnemy, disposeEnemyTemplates, emitterWorld, enemyTemplate, hitMeshes, legCount, woundPart } from './enemies.js'
import { createPhysics } from './physics.js'
import { hitReact } from './bodyphysics.js'
import { createFragments, organModels } from './fragments.js'
import { createSoftPieces } from './softpieces.js'
import { createBlood } from './blood.js'
import { createCloth, disposeClothMaterials } from './cloth.js'
import { createLife, disposeCritterAssets } from './life.js'
import { createPost, LENS, RENDER_FOV } from './post.js'
import { createViewmodel, MELEE_SWEEP, strikeCurve } from './viewmodel.js'
import { createAudio } from './audio.js'
import { cloneModel } from './voxels.js'
import { rat } from './models/world.js'
import { computeStats, unlockedItems } from './items.js'
import { createItemSystem } from './itemsys.js'
import { createRunLog, enemySource } from './telemetry.js'
import { createBodyRig } from './bodyrig.js'
import { advanceAttack, ATTACKS, attackPose, buildAttack, chooseAttack, COMBAT, createInputBuffer, enemyGuards, GUARD_RULES, guardCost, guardMax, interrupts, isParryable, isUnblockable, PATTERNS, planDelay, postureDamage, postureFor, regenGuard, regenStamina, resolveHit, swingCost } from './combat.js'

const MAX_CORPSES = 26
const CRATE_TYPES = new Set(['health', 'shells', 'nails', 'nailgun'])
const TORCH_LIGHTS = 6
const SHADOW_LIGHTS = 2
const LIMB_LABEL = { head: 'KOPF', armUL: 'ARM', armUR: 'ARM', armLL: 'UNTERARM', armLR: 'UNTERARM', legUL: 'BEIN', legUR: 'BEIN', legLL: 'UNTERSCHENKEL', legLR: 'UNTERSCHENKEL', chest: 'OBERKÖRPER', pelvis: 'BECKEN' }

export function createGame(canvas, { onHud, onGameOver, onLoading, onDiscover, onRunLog, getClientId = () => 'anon', getLoadout = () => DEFAULT_MELEE, getUnlocked = () => unlockedItems({}), best = { score: 0, floor: 0 } } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  let resScale = Math.min(1, window.devicePixelRatio || 1)
  renderer.setPixelRatio(resScale)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x030204)
  scene.fog = new THREE.FogExp2(0x050307, 0.028)
  const camera = new THREE.PerspectiveCamera(RENDER_FOV, 16 / 9, 0.04, 60)
  camera.rotation.order = 'YXZ'
  scene.add(camera)

  const mats = createMaterialSet()
  // dunkle, warme Umgebung für die PBR-Spiegelungen
  {
    const env = new THREE.Scene()
    env.background = new THREE.Color(0x0a0608)
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.32, 0.22) }))
    glow.position.set(4, 2, 0)
    env.add(glow)
    const pm = new THREE.PMREMGenerator(renderer)
    scene.environment = pm.fromScene(env, 0.05).texture
    scene.environmentIntensity = 0.25
    pm.dispose()
    glow.geometry.dispose()
    glow.material.dispose()
  }

  // ---------- Licht ----------
  scene.add(new THREE.HemisphereLight(0x85bbef, 0x48282b, 2.05))
  const lantern = new THREE.PointLight(0x40bfff, 3.8, 9, 1.2)
  scene.add(lantern)
  const flashlight = new THREE.SpotLight(0xffeed1, 7.5, 22, 0.46, 0.74, 1.45)
  flashlight.position.set(0.18, -0.15, -0.1)
  flashlight.target.position.set(0, 0, -8)
  camera.add(flashlight, flashlight.target)
  const torchLights = Array.from({ length: TORCH_LIGHTS }, (_, i) => {
    const l = new THREE.PointLight(0xff8a3a, 0, 12, 1.3)
    if (i < SHADOW_LIGHTS) {
      l.castShadow = true
      l.shadow.mapSize.set(512, 512)
      l.shadow.camera.near = 0.08
      l.shadow.camera.far = 11
      l.shadow.bias = -0.002
      l.shadow.normalBias = 0.02
      l.shadow.radius = 3
    }
    scene.add(l)
    return l
  })
  const exitLight = new THREE.PointLight(0xff2a14, 0, 9, 1.4)
  scene.add(exitLight)
  const muzzleLight = new THREE.PointLight(0xffc070, 0, 9, 1.6)
  scene.add(muzzleLight)

  // ---------- Systeme ----------
  const audio = createAudio()
  let dungeon = null
  const getDungeon = () => dungeon
  const physics = createPhysics()
  const fragments = createFragments(scene)
  const organs = organModels()
  const blood = createBlood(scene)
  const cloth = createCloth(scene, { getDungeon })
  const tmpV = new THREE.Vector3()
  const tmpV2 = new THREE.Vector3()
  const pieces = createSoftPieces(scene, mats, {
    getDungeon,
    onBleed: (w, k) => {
      if (Math.random() < k * 0.6) blood.spray(tmpV.set(w[0], w[1], w[2]), tmpV2.set(0, -0.3, 0), 1, 0.6, 0.6)
    },
    onImpact: (c, speed) => {
      blood.spray(tmpV.set(c[0], Math.max(0.05, c[1]), c[2]), tmpV2.set(0, 1, 0), Math.min(25, Math.round(speed * 3)), 1.8, 0.8)
      audio.splat(Math.min(0.6, speed * 0.06))
    },
  })
  const life = createLife(scene, mats, {
    getDungeon,
    onCritterDeath: (c, pos, dir) => {
      blood.spray(pos, dir, 40, 3, 0.6)
      blood.mist(pos, dir, 0.6)
      audio.splat(0.5)
      if (c.kind === 'rat') pieces.add({ model: cloneModel(rat()), scale: 1 / 80, matrix: c.root.matrixWorld.clone(), velocity: dir.clone().multiplyScalar(4).add(new THREE.Vector3(0, 2, 0)), angular: new THREE.Vector3(5, 3, 2), stiffness: 2.5 })
      addFeed('UNGEZIEFER +5', '#c8b8b8')
      run.score += 5
    },
  })
  const viewmodel = createViewmodel(mats)
  const post = createPost(renderer, scene, camera, viewmodel.scene, viewmodel.camera)

  // ---------- Zustand ----------
  const keys = new Set()
  let firing = false
  let mode = 'loading' // loading | title | play | paused | dead | fade
  let seed = (Math.random() * 1e9) >>> 0
  let world = null
  let enemies = []
  let flow = null
  let flowTimer = 0
  let lightTimer = 0
  let time = 0
  let hudTimer = 0
  let fadeT = 0
  let fadeLoaded = false
  let growlBudget = 0
  let kick = 0
  let kickVelocity = 0
  let shake = 0
  let hurtFlash = 0
  let hurtDir = null
  let message = null
  const feed = []
  let result = null
  let deathT = 0
  let lookDX = 0
  let lookDY = 0
  let hudBoss = null
  const projectiles = []
  const globs = []
  let crates = []
  let fogLights = []
  const player = { x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, hp: PLAYER.hp, maxHp: PLAYER.hp, armor: 0, dashT: 0, dashCd: 0 }
  // Kampf (combat.js): Ausdauer, Ausweichen, Block/Parade, Wehrlosigkeit, Blutphiole
  const guard = { held: false, active: false, start: -99, lastRelease: null }
  function resetCombatState() {
    player.stamina = COMBAT.stamina.max
    player.staminaUse = 99
    player.stunT = 0
    player.dodgeT = -1
    player.drinkT = -1
    player.healT = 0
    guard.held = guard.active = false
    guard.start = -99
    guard.lastRelease = guard.prevRelease = null
  }
  resetCombatState()
  player.flask = { charges: COMBAT.flask.charges, max: COMBAT.flask.max, fill: 0 }
  const spendStamina = (n) => {
    player.stamina = Math.max(0, player.stamina - n)
    player.staminaUse = 0
  }
  // Waffen des Runs: Slot 1 = Nahkampfwaffe aus dem Loadout
  let meleeId = MELEE[getLoadout()] ? getLoadout() : DEFAULT_MELEE
  let WEAPONS = weaponSet(meleeId)
  const weapon = { cur: 0, owned: new Set([meleeId, 'shotgun']), ammo: { ...START_AMMO }, nextFire: 0, blood: 0 }
  let run = null
  // Spielanalyse (telemetry.js): ein Protokoll je Run, abgeschlossen beim Tod oder Abbruch
  let runLog = null
  let runStarted = false
  let lastHitSource = null
  function finishRunLog(reason) {
    if (!runLog || !runStarted) return
    const inv = items.inventory
    const data = runLog.finish({
      reason,
      floor: run.floor,
      score: run.score,
      time: run.time,
      cause: reason === 'death' ? lastHitSource : null,
      hp: player.hp,
      maxHp: player.maxHp,
      items: [...(inv?.passives ?? []), ...(inv?.active ? [inv.active.id] : []), ...(inv?.talisman ? [inv.talisman] : [])],
      sets: items.hud()?.sets.map((s) => s.name) ?? [],
      kills: run.kills,
      severs: run.severs,
      decaps: run.decaps,
      explodes: run.explodes,
    })
    runLog = null
    runStarted = false
    try {
      onRunLog?.(data)
    } catch {
      // Analyse ist Beiwerk
    }
  }
  let stride = 0
  let gait = 0
  let travelSpeed = 0
  let lateralSpeed = 0
  let impactTime = 0
  let slideBlend = 0
  let sprintBlend = 0
  // unsichtbarer Körper (bodyrig.js): Schritte, Becken, Knie, Rumpf und ein träger Kopf – die Kamera sitzt im Kopf
  const bodyRig = createBodyRig()
  const rigAcc = { f: 0, l: 0, pf: 0, pl: 0 }
  let head = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, yaw: 0, phase: 0, gait: 0 }
  let sprinting = false
  let slideTime = 0

  // Endwerte aus Waffe + Items (items.js computeStats); WEAPONS[0] trägt die veränderten Nahkampfwerte
  const BASE_PLAYER = { speed: PLAYER.speed, dashCooldown: PLAYER.dashCooldown, comboWindow: SWING.comboWindow }
  let stats = computeStats(MELEE[meleeId], BASE_PLAYER)
  function applyStats() {
    stats = computeStats(MELEE[meleeId], BASE_PLAYER, items.statSources())
    const set = weaponSet(meleeId)
    set[0] = { ...set[0], damage: stats.damage, speed: stats.speed, range: stats.range, weight: stats.weight, cleave: stats.cleave, limbMult: stats.limbMult, lifesteal: stats.lifesteal }
    for (let i = 1; i < set.length; i++) set[i] = { ...set[i], damage: set[i].damage * stats.damageMul }
    WEAPONS = set
  }

  const capacity = { shotgun: 2, nailgun: 24 }
  const loaded = { ...capacity }
  let reloadRemaining = 0

  function newRun() {
    Object.assign(loaded, capacity)
    reloadRemaining = 0
    resetMelee()
    weapon.nextFire = 0
    meleeId = MELEE[getLoadout()] ? getLoadout() : DEFAULT_MELEE
    WEAPONS = weaponSet(meleeId)
    run = { floor: 1, score: 0, kills: 0, severs: 0, decaps: 0, explodes: 0, time: 0, killedFloor: 0, totalFloor: 0 }
    flashlight.visible = true
    player.hp = player.maxHp = PLAYER.hp
    player.armor = 0
    resetCombatState()
    player.flask = { charges: COMBAT.flask.charges, max: COMBAT.flask.max, fill: 0 }
    weapon.cur = 0
    weapon.owned = new Set([meleeId, 'shotgun'])
    weapon.ammo = { ...START_AMMO }
    weapon.blood = 0
    viewmodel.setMelee(meleeId)
    viewmodel.setWeapon('melee')
    result = null
    feed.length = 0
    const unlocked = getUnlocked()
    items.newRun({ unlocked, kind: MELEE[meleeId].kind, seed })
    runLog = createRunLog({ client: getClientId(), seed, weapon: meleeId, unlocked: unlocked.size })
    runStarted = false
    lastHitSource = null
  }

  const say = (text, duration = 2.2) => (message = { text, until: time + duration })
  function addFeed(text, color = '#ff4a4a') {
    feed.unshift({ text, color, until: time + 2.6, id: Math.random() })
    if (feed.length > 6) feed.length = 6
  }

  // ---------- Ebene ----------
  function clearFloor() {
    for (const e of enemies) {
      for (const r of e.rags) cloth.remove(r)
      disposeEnemy(e)
    }
    enemies = []
    physics.clear()
    pieces.clear()
    fragments.clear()
    cloth.clear()
    blood.clear()
    life.clear()
    for (const p of projectiles) p.mesh.removeFromParent()
    projectiles.length = 0
    for (const g of globs) g.mesh.removeFromParent()
    globs.length = 0
    for (const c of crates) c.mesh.removeFromParent()
    crates = []
    items.clearFloor()
    world?.dispose()
    world = null
  }

  const crateGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42)
  const crateMats = {
    health: new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.6, emissive: 0x3a0004 }),
    shells: new THREE.MeshStandardMaterial({ color: 0x8a1a14, roughness: 0.5, emissive: 0x200402 }),
    nails: new THREE.MeshStandardMaterial({ color: 0x4a5562, metalness: 0.7, roughness: 0.35, emissive: 0x101010 }),
    nailgun: new THREE.MeshStandardMaterial({ color: 0xe2b21c, metalness: 0.4, roughness: 0.4, emissive: 0x3a2a00 }),
  }
  const crossGeo = new THREE.BoxGeometry(0.44, 0.1, 0.12)
  const crossMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.1) })
  function makeCrate(type, x, z) {
    const mesh = new THREE.Mesh(crateGeo, crateMats[type])
    mesh.castShadow = true
    if (type === 'health') {
      const a = new THREE.Mesh(crossGeo, crossMat)
      const b = a.clone()
      b.rotation.y = Math.PI / 2
      const c = a.clone()
      c.rotation.z = Math.PI / 2
      mesh.add(a, b, c)
    }
    mesh.position.set(x, 0.4, z)
    scene.add(mesh)
    return { type, mesh, x, z, taken: false }
  }

  function spawnEnemy(s) {
    const e = createEnemy(s.type, mats)
    e.x = (s.x + 0.3 + Math.random() * 0.4) * TILE
    e.z = (s.y + 0.3 + Math.random() * 0.4) * TILE
    e.yaw = Math.random() * Math.PI * 2
    e.root.position.set(e.x, 0, e.z)
    e.root.rotation.y = e.yaw
    scene.add(e.root)
    e.root.updateWorldMatrix(true, true)
    // Lumpen vorne und hinten am Becken
    const pelvis = e.parts.pelvis
    const sc = e.def.scale
    for (const side of [1, -1]) {
      const local = (u, out) => out.set((u - 0.5) * 0.26 * sc, -0.06 * sc, side * 0.13 * sc).applyMatrix4(pelvis.pivot.matrixWorld)
      const rag = cloth.rag({
        width: 0.26 * sc,
        length: (side > 0 ? 0.36 : 0.3) * sc,
        anchor: (u, out) => local(u, out),
        start: (u, down) => local(u, new THREE.Vector3()).add(new THREE.Vector3(0, -down, 0)),
      })
      e.rags.push(rag)
    }
    if (s.elite) {
      // Elite: mehr Leben, härtere Schläge, roter Ring am Boden (itemsys.js), Boss-Item als Beute
      e.elite = true
      e.maxHp = e.hp = e.def.hp * 2.5
      for (const p of Object.values(e.parts)) p.hp *= 2
      e.dmgMul = 1.35
    }
    // Schwierigkeit (combat.js): mehr Leben, mehr Schaden
    e.maxHp *= COMBAT.enemyHealth
    e.hp = e.maxHp
    for (const p of Object.values(e.parts)) p.hp *= COMBAT.enemyHealth
    e.dmgMul = (e.dmgMul ?? 1) * COMBAT.enemyDamage
    // Kampf: Haltung statt Dauerbetäubung, feste Angriffsmuster (combat.js)
    const ps = postureFor(s.type, e.elite)
    e.postureMax = e.posture = ps.max
    e.postureRegen = ps.regen
    e.armor = ps.armor
    e.lastHurtT = -99
    e.broken = false
    e.pat = { idx: 0, cool: {}, phase2: false }
    // Deckung in Punkten (combat.js GUARD): blockt Schläge von vorn, solange sie oben ist
    e.guardMax = e.guard = e.guardAfter = guardMax(s.type, !!e.elite)
    e.guardBlockT = -99
    e.openUntil = -99
    e.blockedStreak = 0
    e.answerAt = null
    e.atk = null
    e.lull = 0.4 + Math.random() * 0.6
    enemies.push(e)
    return e
  }

  function loadFloor(n) {
    clearFloor()
    dungeon = generateDungeon(seed, n)
    physics.setLevel(dungeon)
    blood.setLevel(dungeon, TILE, WALL_H)
    world = buildWorld(dungeon, mats, { cloth, seed })
    scene.add(world.group)
    life.setFlames(world.flames)
    life.spawnCritters(world.critterSpots, seed + n)
    crates = dungeon.pickups.filter((p) => CRATE_TYPES.has(p.type)).map((p) => makeCrate(p.type, (p.x + 0.5) * TILE, (p.y + 0.5) * TILE))
    for (const s of dungeon.enemies) spawnEnemy(s)
    items.setupFloor()
    runLog?.floorStart(n, { hp: player.hp, maxHp: player.maxHp, rooms: dungeon.special.map((r) => r.role) })
    run.killedFloor = 0
    run.totalFloor = enemies.length
    flow = new Int16Array(dungeon.w * dungeon.h)
    player.x = (dungeon.start.x + 0.5) * TILE
    player.z = (dungeon.start.y + 0.5) * TILE
    player.vx = player.vz = 0
    player.dashT = player.dashCd = slideTime = slideBlend = sprintBlend = stride = 0
    bodyRig.reset()
    Object.assign(rigAcc, { f: 0, l: 0, pf: 0, pl: 0 })
    player.stunT = player.healT = 0
    player.dodgeT = player.drinkT = -1
    // jede neue Ebene füllt die Blutphiole um eine Ladung
    if (n > 1) player.flask.charges = Math.min(player.flask.max, player.flask.charges + 1)
    sprinting = false
    gait = travelSpeed = lateralSpeed = impactTime = shake = 0
    viewmodel.resetMotion()
    post.resetHistory()
    let bestYaw = 0
    let bestLen = -1
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2
      const len = castRay(dungeon, player.x, player.z, -Math.sin(yaw), -Math.cos(yaw), 40)
      if (len > bestLen) (bestLen = len), (bestYaw = yaw)
    }
    player.yaw = bestYaw
    player.pitch = 0
    kick = kickVelocity = 0
    exitLight.position.set(world.exit.x, 1.4, world.exit.z)
    world.exit.setOpen(false)
    lightTimer = 0
    flowTimer = 0
    say(n % 5 === 0 ? `EBENE ${n} – DER SCHLÄCHTER WARTET` : `EBENE ${n}`)
    emitHud(true)
  }

  // ---------- Treffer ----------
  const raycaster = new THREE.Raycaster()
  const overkill = new Set()
  const up = new THREE.Vector3(0, 1, 0)

  function hittables() {
    const list = []
    for (const e of enemies) if (!e.removed) hitMeshes(e, list)
    for (const m of life.hittables) list.push(m)
    for (const p of pieces.pieces) for (const m of p.meshes) ((m.mesh.userData.piece = p), list.push(m.mesh))
    return list
  }

  function spawnPieces(e, list, dir, power = 1, quiet = false) {
    for (const pc of list) {
      fragments.burst(pc, dir, power)
      if (e.ragdoll) for (const n of pc.parts) physics.detach(e.ragdoll, n)
      if (pc.parts.includes('pelvis')) for (const r of e.rags) cloth.release(r)
      if (quiet) continue
      run.severs++
      const main = pc.parts[0]
      if (main === 'head' || pc.parts.includes('head')) {
        run.decaps++
        run.score += SCORE.decap
        addFeed(`ENTHAUPTET +${SCORE.decap}`, '#ff2a2a')
        items.onDecap(e, false)
      } else {
        run.score += SCORE.sever
        addFeed(`${LIMB_LABEL[main] ?? 'TEIL'} AB +${SCORE.sever}`, '#ff7a4a')
      }
      items.onSever(e, main)
      audio.sever()
    }
  }

  function bleedWound(e, partName, point, dir, strength = 0.4) {
    const part = e.parts[partName]
    if (!part || part.severed) return
    const local = part.pivot.worldToLocal(point.clone())
    const q = new THREE.Quaternion()
    part.pivot.getWorldQuaternion(q)
    const d = dir.clone().negate().add(new THREE.Vector3(0, -0.4, 0)).normalize().applyQuaternion(q.invert())
    e.emitters.push({ part: partName, local, dir: d, t: 0, duration: 2 + Math.random() * 2, strength })
    if (e.emitters.length > 14) e.emitters.splice(0, e.emitters.length - 14)
  }

  function hitEnemy(e, partName, dmg, dir, point, w, cutNormal) {
    if (e.removed) return
    dmg = items.modifyDamage(e, dmg)
    // Todesstoß: Haltung gebrochen → der nächste Nahkampftreffer zählt dreifach
    const deathblow = e.broken && e.alive && w?.melee
    if (deathblow) {
      dmg *= COMBAT.posture.deathblow
      e.broken = false
      e.stun = Math.min(e.stun ?? 0, 0.3)
      addFeed('TODESSTOSS', '#ffd84a')
      audio.deathblow()
      hitstop = Math.max(hitstop, 0.16)
      slowmo = Math.max(slowmo, 0.3)
      shake = Math.max(shake, 0.4)
    }
    const kind = w.melee ? w.kind : 'bullet'
    if (e.ragdoll) {
      e.ragdoll = physics.wake(e.ragdoll)
      physics.impulse(e.ragdoll, partName, dir, w.melee ? 5 * (w.weight ?? 1) : 1.5 + dmg * 0.06, point)
    }
    if (e.alive) e.state = 'chase'
    // physikalische Treffer-Reaktion: Kraftstoß am Trefferpunkt (Drehmoment durch die Kette, Gleichgewicht)
    if (e.alive) hitReact(e, partName, point, dir, w.melee ? 2.4 * (w.weight ?? 1) : 0.35 + dmg * 0.035)
    // Schwere Gegner (Brutalo, Elite, Boss) verlieren den Kopf nur per Todesstoß oder schwer verwundet – sonst endete
    // jeder Kampf nach zwei, drei Kopftreffern, egal wie viel Leben sie haben (Simulator: Hammer-Spam tötete Brutalos in 3 s)
    const heavy = e.def.boss || e.elite || e.type === 'brute'
    const limbMult = partName === 'head' && heavy && !deathblow && e.hp > e.maxHp * COMBAT.headGuard ? w.limbMult * 0.3 : w.limbMult
    const res = woundPart(e, partName, point, dir, kind, dmg, limbMult, cutNormal)
    // Blut: Austritt nach hinten, Rückspritzer, Nebel
    blood.spray(point, dir, Math.round(10 + dmg * 0.9), 3.6, 0.35)
    blood.spray(point, tmpV.copy(dir).negate().add(up).normalize(), Math.round(5 + dmg * 0.3), 2.2, 0.55)
    if (dmg > 20) blood.mist(point, dir, dmg / 40)
    bleedWound(e, partName, point, dir, w.melee ? 0.9 : 0.4)
    audio.splat(0.3 + Math.min(0.4, dmg / 100))
    if (res.crushed) {
      // Schädel zerschmettert: Stück zerstäubt, viel Blut, Hirnmasse
      spawnPieces(e, res.severed, dir, 2.6, true)
      run.decaps++
      run.score += SCORE.decap
      addFeed(`SCHÄDEL ZERTRÜMMERT +${SCORE.decap}`, '#ff2a2a')
      items.onDecap(e, true)
      blood.spray(point, tmpV.copy(dir).add(up).normalize(), 60, 4.5, 0.6)
      blood.mist(point, dir, 2)
    } else if (res.severed.length) spawnPieces(e, res.severed, dir, w.melee ? 1.2 + 0.25 * (w.weight ?? 1) : 1)
    e.frameDamage += dmg
    if (w.melee) e.frameMelee = Math.max(e.frameMelee ?? 0, melee.power ? 1.15 : 2.1)
    e.lastDir.copy(dir)
    e.lastPart = partName
    e.lastPoint = point.clone()
    e.lastCut = cutNormal
    overkill.add(e)
    items.onHit(e, partName, dmg, dir, point, w)
    if (e.alive) {
      e.hp -= res.bodyDamage
      const headGone = e.parts.head.severed
      if (headGone || e.hp <= 0) kill(e, dir, w, partName, point, cutNormal)
    }
  }

  function kill(e, dir, w, partName, point, cutNormal) {
    if (!e.alive) return
    e.alive = false
    cancelEnemyAttack(e)
    e.corpseAt = time
    run.kills++
    run.killedFloor++
    const points = e.def.boss ? SCORE.kill * 15 : SCORE.kill
    run.score += points
    addFeed(e.def.boss ? `${e.def.name} BESIEGT +${points}` : `KILL +${points}`, '#ffd84a')
    // tödlicher Axthieb in den Rumpf: durchtrennt ihn entlang der Klinge
    if (w?.melee && w.kind === 'cut' && cutNormal && (partName === 'chest' || partName === 'pelvis') && Math.random() < 0.45 + 0.12 * (w.weight ?? 1)) {
      const list = cutPart(e, partName, point, cutNormal)
      spawnPieces(e, list, dir, 1.2)
      blood.spray(point, cutNormal, 80, 3.2, 0.5)
      blood.mist(point, dir, 1.5)
    }
    detachToScene(e, scene)
    // Tote sacken zusammen statt wegzufliegen: kaum Startschwung, nur ein leichter Stoß in Trefferrichtung
    const vel = e.vel.clone().multiplyScalar(0.4).add(dir.clone().setY(0).multiplyScalar(w?.melee ? 0.5 + 0.25 * (w.weight ?? 1) : 0.6))
    e.ragdoll = physics.createRagdoll(e, e.parts, vel)
    if (partName) physics.impulse(e.ragdoll, partName, dir, w?.melee ? 5 * (w.weight ?? 1) : 4, point)
    e.poolT = 0
    // Belohnung
    const globsN = w?.melee ? 2 : Math.random() < 0.3 ? 1 : 0
    for (let i = 0; i < globsN + (e.def.boss ? 8 : 0); i++) spawnGlob(e.x, 1, e.z)
    items.onKill(e, w)
    runLog?.kill(enemySource(e), w?.id ?? 'effekt')
    if (Math.random() < AMMO_DROP_CHANCE + items.ammoDropBonus) crates.push(makeCrate(weapon.owned.has('nailgun') && Math.random() < 0.5 ? 'nails' : 'shells', e.x, e.z))
    checkExit()
    const corpses = enemies.filter((c) => !c.alive && !c.removed)
    if (corpses.length > MAX_CORPSES) removeEnemy(corpses.sort((a, b) => a.corpseAt - b.corpseAt)[0])
  }

  function removeEnemy(e) {
    e.removed = true
    physics.removeRagdoll(e.ragdoll)
    for (const r of e.rags) cloth.remove(r)
    disposeEnemy(e)
  }

  function explode(e, dir) {
    if (e.removed) return
    if (e.alive) {
      e.alive = false
      run.kills++
      run.killedFloor++
      run.score += SCORE.kill
      items.onKill(e, null)
      runLog?.kill(enemySource(e), 'zerfetzt')
      checkExit()
    }
    if (e.ragdoll) e.ragdoll = physics.wake(e.ragdoll)
    const center = new THREE.Vector3()
    const ch = e.parts.chest
    if (!ch.severed) ch.pivot.getWorldPosition(center)
    else e.parts.pelvis.pivot.getWorldPosition(center)
    const all = []
    for (const n of ['head', 'armLL', 'armLR', 'armUL', 'armUR', 'legLL', 'legLR', 'legUL', 'legUR']) all.push(...blowOff(e, n))
    // Rumpf in Stücke
    for (const n of ['chest', 'pelvis']) {
      if (e.parts[n].severed) continue
      const nrm = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
      e.parts[n].pivot.getWorldPosition(tmpV)
      all.push(...cutPart(e, n, tmpV.clone(), nrm))
      all.push(...blowOff(e, n))
    }
    // Einzelteile zählen nicht extra – es zählt "ZERFETZT"
    spawnPieces(e, all, dir, 2.2, true)
    for (const [i, model] of organs.entries()) {
      const side = i ? 1 : -1
      const matrix = new THREE.Matrix4().makeTranslation(center.x + side * 0.09, Math.max(0.22, center.y), center.z)
      const velocity = new THREE.Vector3(side * 2, 2.5 + Math.random(), Math.random() - 0.5).addScaledVector(dir, 2)
      pieces.add({ model, scale: 0.024 * e.def.scale, matrix, velocity, angular: new THREE.Vector3(3, -4 * side, 5), stiffness: 1.9 })
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      blood.spray(center, tmpV.set(Math.cos(a), 0.7, Math.sin(a)), 45, 5, 0.45)
    }
    blood.spray(center, dir, 160, 7, 0.35)
    blood.mist(center, dir, 4)
    for (let i = 0; i < 6; i++) blood.pool(e.x + (Math.random() - 0.5) * 2.4, e.z + (Math.random() - 0.5) * 2.4, 0.3)
    audio.explode()
    shake = Math.max(shake, 0.4)
    run.explodes++
    run.score += SCORE.explode
    addFeed(`ZERFETZT +${SCORE.explode}`, '#ff1a3a')
    spawnGlob(e.x, 1, e.z)
    spawnGlob(e.x, 1, e.z)
    life.addSwarm(e.x, e.z)
    items.onExplode(e, center)
    removeEnemy(e)
  }

  /** Kopf ab (Gnadenstoß der Schlachterehre) */
  function decapitate(e, dir, point) {
    if (e.removed || e.parts.head.severed) return
    const list = blowOff(e, 'head')
    spawnPieces(e, list, dir, 1.4)
    blood.spray(point, tmpV.copy(dir).add(up).normalize(), 50, 4, 0.5)
    if (e.alive) kill(e, dir, null, 'head', point, null)
  }

  function resolveOverkill() {
    for (const e of overkill) {
      if (!e.alive) e.corpseDamage = (e.corpseDamage || 0) + e.frameDamage
      const fresh = e.corpseAt === time
      // Nahkampf zerfetzt erst bei deutlich mehr Wucht (sonst sauber trennen/zermalmen), Wuchtschläge leichter
      const mul = e.frameMelee || 1
      const limit = (e.alive || fresh ? e.maxHp * OVERKILL : Math.min(e.maxHp * OVERKILL, 95)) * mul
      if (!e.removed && (e.frameDamage >= limit || (!e.alive && e.corpseDamage >= e.maxHp * OVERKILL))) explode(e, e.lastDir)
      e.frameDamage = 0
      e.frameMelee = 0
    }
    overkill.clear()
  }

  function traceRay(origin, dir, range, list) {
    const hl = Math.hypot(dir.x, dir.z)
    let max = range
    if (hl > 1e-4) max = Math.min(max, castRay(dungeon, origin.x, origin.z, dir.x / hl, dir.z / hl, range * hl) / hl)
    if (dir.y < -1e-4) max = Math.min(max, origin.y / -dir.y)
    if (dir.y > 1e-4) max = Math.min(max, (WALL_H - origin.y) / dir.y)
    raycaster.set(origin, dir)
    raycaster.far = max
    const hits = raycaster.intersectObjects(list, false)
    return { hit: hits[0] ?? null, max }
  }

  function forward(yawOff = 0, pitchOff = 0, out = new THREE.Vector3()) {
    const yaw = player.yaw + yawOff
    const pitch = player.pitch + kick + pitchOff
    return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
  }

  function alert(radius) {
    for (const e of enemies) if (e.alive && e.state === 'idle' && Math.hypot(e.x - player.x, e.z - player.z) < radius) e.state = 'chase'
  }

  function applyHit(hit, dir, dmg, w, cutNormal) {
    const o = hit.object
    if (o.userData.critter) return life.killCritter(o.userData.critter, dir)
    if (o.userData.piece) {
      pieces.kick(o.userData.piece, dir, w.melee ? 4 : 2)
      blood.spray(hit.point, dir, 10, 2.5, 0.5)
      return
    }
    if (o.userData.enemy) hitEnemy(o.userData.enemy, o.userData.part, dmg, dir, hit.point, w, cutNormal)
  }

  // ---------- Waffen ----------
  const currentWeapon = () => WEAPONS[weapon.cur]

  function reload() {
    const w = currentWeapon()
    if (mode === 'play' && w.melee) return drinkFlask()
    if (mode !== 'play' || !w.ammo || reloadRemaining > 0 || viewmodel.switching || viewmodel.current !== vmId(w)) return
    if (loaded[w.id] >= Math.min(capacity[w.id], weapon.ammo[w.ammo])) return
    reloadRemaining = viewmodel.startReload(Math.min(capacity[w.id], weapon.ammo[w.ammo]) - loaded[w.id])
  }

  function fire() {
    const w = currentWeapon()
    if (w.melee) return // Nahkampf läuft über meleePress/meleeRelease
    if (time < weapon.nextFire || viewmodel.switching || viewmodel.reloading || viewmodel.current !== vmId(w)) return
    if (w.ammo && weapon.ammo[w.ammo] <= 0) {
      audio.empty()
      weapon.nextFire = time + 0.3
      selectSlot(1)
      return
    }
    if (w.ammo && loaded[w.id] === 0) {
      reload()
      return
    }
    if (reloadRemaining > 0) return
    weapon.nextFire = time + w.rate
    loaded[w.id]--
    weapon.ammo[w.ammo]--
    viewmodel.fire(w.id)
    muzzleT = 0.06
    if (w.id === 'shotgun') {
      audio.shotgun()
      items.onShotgun()
      kickVelocity += 2.7
      camFx.pitch.v += 7
      camFx.roll.v += (Math.random() - 0.5) * 7
      camFx.yaw.v += (Math.random() - 0.5) * 3.5
      shake = Math.max(shake, 0.22)
      jolt(0.9)
    } else {
      audio.nail()
      kickVelocity += 0.62
      camFx.pitch.v += 1.1
      camFx.roll.v += (Math.random() - 0.5) * 1.6
      jolt(0.14)
    }
    scene.updateMatrixWorld()
    const origin = camera.position.clone()
    const list = hittables()
    for (let i = 0; i < w.pellets; i++) {
      const dir = forward((Math.random() - 0.5) * 2 * w.spread, (Math.random() - 0.5) * 2 * w.spread * 0.7)
      const { hit, max } = traceRay(origin, dir, w.range, list)
      if (hit) {
        const falloff = w.id === 'shotgun' ? Math.max(0.35, Math.min(1.3, 1.35 - hit.distance / 12)) : 1
        applyHit(hit, dir, w.damage * falloff, w, null)
      } else if (max < w.range) {
        // Einschlag in Stein: Staub
        audio.wall()
      }
    }
    resolveOverkill()
    alert(22)
  }

  // ---------- Nahkampf ----------
  // Ablauf je Schlag: windup (Ausholen) → [charge (Maustaste gehalten: Wuchtschlag)] → strike → recover.
  // Während strike überstreicht die Klinge einen Fächer vor der Kamera (MELEE_SWEEP); jedes Ziel wird genau dann
  // getroffen, wenn die Klinge es erreicht. Treffer lösen Hitstop (Welt friert kurz ein), Kamera-Ruck,
  // FOV-Punch, Rückstoß und Taumeln des Ziels aus; Kills mit Nahkampf eine kurze Zeitlupe.
  const COMBO = ['fore', 'back', 'over']
  const melee = { phase: 'idle', t: 0, dur: 1, attack: 'fore', combo: -1, comboT: 0, held: false, heldT: 0, queued: false, charge: 0, power: false, serial: 0, lastP: 0, hits: new Set(), hitCount: 0, connected: false, clothCut: false }
  const camFx = { roll: { x: 0, v: 0 }, yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, fov: { x: 0, v: 0 } }
  let hitstop = 0
  let slowmo = 0
  const shutter = { x: 0, y: 0 }
  const HEAD_DROP = 0.04 // Kamera im Kopf: knapp unter der Augenhöhe-Konstante (Nasenwurzel) …
  const HEAD_FWD = 0.05 // … und etwas vor der Körpermitte
  let impactFx = 0
  const meleeWeapon = () => WEAPONS[0]
  const vmId = (w) => (w.melee ? 'melee' : w.id)

  function resetMelee() {
    Object.assign(melee, { phase: 'idle', t: 0, combo: -1, comboT: 0, held: false, queued: false, charge: 0, power: false, connected: false })
    melee.serial++
    hitstop = slowmo = impactFx = 0
    for (const s of Object.values(camFx)) s.x = s.v = 0
    for (const s of Object.values(torso)) s.x = s.v = 0
    torsoKick = null
  }

  function phaseTime(phase) {
    const sp = meleeWeapon().speed ?? 1
    const base = phase === 'windup' ? SWING.windup * (melee.attack === 'over' ? 1.25 : 1) : phase === 'strike' ? SWING.strike : SWING.recover
    return base / sp
  }

  function setPhase(phase, dur = phaseTime(phase)) {
    melee.phase = phase
    melee.t = 0
    melee.dur = dur
    melee.serial++
  }

  /** afterIFrames: Schläge dürfen das Ende einer Ausweichrolle abbrechen (nach der Unverwundbarkeit) */
  function canAct(afterIFrames = false) {
    return player.stunT <= 0 && player.drinkT < 0 && !(player.dodgeT >= 0 && player.dodgeT < (afterIFrames ? COMBAT.dodge.iEnd : COMBAT.dodge.duration)) && !guard.active
  }

  // Eingabepuffer: zu früh gedrückte Schläge und Ausweichrollen gehen nicht verloren (COMBAT.buffer)
  const inputBuf = createInputBuffer()
  const attackReady = () => mode === 'play' && currentWeapon().melee && !viewmodel.switching && canAct(true) && player.stamina > 0 && (melee.phase === 'idle' || (melee.phase === 'recover' && melee.t / melee.dur > 0.3))
  // Ein Schlag bindet: in der Erholung erst nach einem Anteil wieder ausweichen/blocken (nach einem Fehlschlag später)
  const recoverFree = (kind) => melee.phase !== 'recover' || melee.clashed || melee.t / melee.dur >= (melee.connected ? COMBAT.commit[kind] : COMBAT.commit[kind === 'guard' ? 'whiffGuard' : 'whiffDodge'])
  const dodgeReady = () =>
    mode === 'play' && slideTime <= 0 && player.stunT <= 0 && player.stamina > 0 && !(player.dodgeT >= 0 && player.dodgeT < COMBAT.dodge.duration) && melee.phase !== 'strike' && melee.phase !== 'charge' && !(melee.phase === 'windup' && melee.t / melee.dur > COMBAT.cancelWindup) && recoverFree('dodge')
  function updateInputBuffer() {
    const intent = inputBuf.peek(time)
    if (intent === 'dodge' && dodgeReady()) {
      inputBuf.clear()
      dodge()
    } else if (intent === 'attack' && attackReady()) {
      inputBuf.clear()
      startAttack()
    }
  }

  function startAttack() {
    if (!canAct(true) || player.stamina <= 0) {
      melee.queued = false
      return
    }
    melee.combo = melee.comboT > 0 || melee.phase === 'recover' ? (melee.combo + 1) % COMBO.length : 0
    melee.attack = COMBO[melee.combo]
    melee.power = false
    melee.charge = 0
    melee.queued = false
    melee.swingStart = time
    melee.clashed = false
    setPhase('windup')
  }

  function meleePress() {
    if (mode !== 'play' || !currentWeapon().melee || viewmodel.switching) return
    melee.held = true
    melee.heldT = 0
    if (attackReady()) {
      inputBuf.clear()
      startAttack()
    } else inputBuf.push('attack', time)
  }

  function meleeRelease() {
    melee.held = false
    if (melee.phase === 'charge') startStrike()
  }

  // Wer ausholt, läuft langsam: das Gewicht der Waffe bremst (Aufladen am stärksten)
  function meleeMoveMul() {
    const heavy = Math.min(1, ((meleeWeapon().weight ?? 1) - 0.7) / 1.6)
    switch (melee.phase) {
      case 'windup':
        return 0.42 - 0.1 * heavy
      case 'charge':
        return 0.3 - 0.08 * heavy
      case 'strike':
        return 0.55
      case 'recover':
        return 0.75
      default:
        return 1
    }
  }

  const meleeSide = () => (melee.attack === 'back' ? -1 : melee.attack === 'fore' ? 1 : 0)

  function startStrike() {
    const w = meleeWeapon()
    melee.power = melee.phase === 'charge' && melee.charge >= 0.25
    melee.hits.clear()
    melee.hitCount = 0
    melee.connected = false
    melee.clothCut = false
    melee.lastP = 0
    setPhase('strike', phaseTime('strike') * (melee.power ? 0.85 : 1))
    spendStamina(swingCost(w.weight, melee.power))
    audio.whoosh(w.weight, melee.power)
    items.onStrike(melee.power, melee.charge)
    // der Körper wirft sich in den Schlag
    const side = meleeSide()
    const k = (0.6 + 0.4 * w.weight) * (melee.power ? 1.4 : 1)
    camFx.roll.v -= side * 1.5 * k
    camFx.yaw.v += side * 0.8 * k
    if (melee.attack === 'over') camFx.pitch.v -= 2.4 * k
    camFx.fov.v += 26 * k
    jolt(0.12 * k)
  }

  function updateMelee(dt) {
    melee.comboT = Math.max(0, melee.comboT - dt)
    if (melee.held) melee.heldT += dt
    if (melee.phase === 'idle') return
    melee.t += dt
    const p = melee.t / melee.dur
    if (melee.phase === 'windup') {
      if (p >= 1) {
        if (melee.held && melee.heldT >= SWING.chargeMin) {
          setPhase('charge', 99)
          audio.charge(0)
        } else startStrike()
      }
    } else if (melee.phase === 'charge') {
      const before = melee.charge
      melee.charge = Math.min(1, melee.t / SWING.chargeFull)
      if (Math.floor(before * 4) !== Math.floor(melee.charge * 4)) audio.charge(melee.charge)
      if (!melee.held) startStrike()
    } else if (melee.phase === 'strike') {
      sweepMelee(Math.min(1, p))
      if (p >= 1) {
        items.onStrikeEnd(melee.power, meleeWeapon().kind, meleeWeapon().range)
        if (!melee.connected) whiff()
        setPhase('recover', phaseTime('recover') * (melee.connected ? 1 : COMBAT.commit.whiff) * (melee.power ? 1.25 : 1))
      }
    } else if (melee.phase === 'recover') {
      if (p >= 1) {
        melee.phase = 'idle'
        melee.serial++
        melee.comboT = stats.comboWindow
        melee.charge = 0
        if (melee.held) startAttack()
      }
    }
  }

  const camQ = new THREE.Quaternion()
  const camEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  function sweepMelee(p) {
    const w = meleeWeapon()
    const sw = MELEE_SWEEP[melee.attack]
    const s0 = strikeCurve(melee.lastP)
    const s1 = strikeCurve(p)
    melee.lastP = p
    if (s1 <= s0) return
    scene.updateMatrixWorld()
    const origin = camera.position.clone()
    const list = hittables()
    camQ.setFromEuler(camEuler.set(player.pitch, player.yaw, 0))
    const fwd = forward()
    const cutNormal = new THREE.Vector3().crossVectors(sw.path.clone().applyQuaternion(camQ), fwd).normalize()
    const range = w.range * (melee.power ? 1.12 : 1)
    // Normale Hiebe sind schwach, der Kombo-Abschluss (Überkopf) etwas stärker, der aufgeladene Wuchtschlag hart
    const mult = melee.power ? 1.5 + melee.charge * 0.9 : melee.attack === 'over' ? 0.75 : 0.5
    const hitW = { ...w, weight: w.weight * (melee.power ? 1.5 : 1), limbMult: w.limbMult * (melee.power ? 1.4 : melee.attack === 'over' ? 0.8 : 0.6) }
    for (let k = 1; k <= 3; k++) {
      const s = s0 + ((s1 - s0) * k) / 3
      const yaw = sw.yaw[0] + (sw.yaw[1] - sw.yaw[0]) * s
      const pitch = sw.pitch[0] + (sw.pitch[1] - sw.pitch[0]) * s
      for (const low of [0, -0.38, -0.75]) {
        const dir = forward(yaw + torso.yaw.x * 0.85, pitch + low + torso.pitch.x * 0.85)
        const { hit } = traceRay(origin, dir, range, list)
        if (!hit) continue
        const ud = hit.object.userData
        const target = ud.enemy ?? ud.critter ?? ud.piece
        if (!target || melee.hits.has(target)) continue
        if (ud.enemy && melee.hitCount >= w.cleave) continue
        melee.hits.add(target)
        // Gegner mit Waffe: Klingen treffen (er holte zuerst aus) oder Block in die Deckung
        if (ud.enemy?.alive) {
          const e = ud.enemy
          if (clashes(e)) {
            melee.hitCount++
            onClash(e, hit)
            break
          }
          if (guardsNow(e)) {
            melee.hitCount++
            if (!onMeleeBlocked(e, hit, dir, w)) continue
            // Deckung gebrochen: die Hälfte des Schlags kommt durch
            applyHit(hit, dir, w.damage * mult * GUARD_RULES.through, hitW, cutNormal)
            onMeleeHit(hitW, e, hit, dir, !e.alive, w.damage * mult * GUARD_RULES.through)
            continue
          }
        }
        const wasAlive = !!ud.enemy?.alive
        let critMul = 1
        if (ud.enemy?.critNext) {
          ud.enemy.critNext = false
          critMul = GUARD_RULES.crit
          addFeed('KRITISCH', '#ffd84a')
        }
        applyHit(hit, dir, w.damage * mult * critMul, hitW, cutNormal)
        if (ud.enemy) {
          melee.hitCount++
          const killed = wasAlive && !ud.enemy.alive
          onMeleeHit(hitW, ud.enemy, hit, dir, killed, w.damage * mult * critMul)
          items.onMeleeHit(ud.enemy, { hit, dir, killed, w: hitW, dmg: w.damage * mult * critMul, cutNormal, power: melee.power, attack: melee.attack })
        }
      }
    }
    resolveOverkill()
    // Stoff (Banner) in der Bahn zerschneiden
    if (!melee.clothCut && s1 > 0.5 && w.kind !== 'blunt') {
      melee.clothCut = true
      if (cloth.cut(origin.clone().addScaledVector(fwd, 1.4), cutNormal, 0.8)) audio.swing()
    }
  }

  function onMeleeHit(w, e, hit, dir, killed, dmg = w.damage) {
    melee.connected = true
    const wt = w.weight
    hitstop = Math.max(hitstop, Math.min(0.2, 0.05 + 0.035 * wt + (killed ? 0.04 : 0)))
    if (killed) slowmo = Math.max(slowmo, 0.14 + 0.05 * wt)
    impactFx = Math.min(1, impactFx + 0.45 + 0.2 * wt)
    shake = Math.max(shake, 0.12 + 0.08 * wt)
    const side = meleeSide()
    // Rückprall: die Kamera ruckt gegen die Schlagrichtung, FOV zieht kurz zusammen
    camFx.roll.v += side * 2.4 * wt
    camFx.yaw.v -= side * 1.1 * wt
    camFx.pitch.v += (melee.attack === 'over' ? 2.8 : 1.3) * wt
    camFx.fov.v -= 48 * wt
    jolt(0.35 + 0.3 * wt)
    // Der Körper wird vom Ziel gestoppt: Rumpf steht während des Hitstops still, prellt danach zurück
    for (const s of Object.values(torso)) s.v = 0
    const over = melee.attack === 'over'
    torsoKick = { yaw: -side * 2.4 * wt, roll: side * 1.3 * wt, pitch: (over ? 2.6 : 0.7) * wt, fwd: -0.9 * wt, drop: -0.25 * wt, side: side * 0.3 * wt }
    viewmodel.impact(wt, side || 1)
    audio.impact(w.kind, wt, killed)
    // Blut zur Kamera hin
    blood.spray(hit.point, tmpV.copy(dir).negate().add(up).normalize(), Math.round(8 + 6 * wt), 2.4, 0.6)
    if (killed && w.lifesteal) {
      player.hp = Math.min(player.maxHp, player.hp + w.lifesteal)
      addFeed(`+${Math.round(w.lifesteal)} LEBEN`, '#ff6a3a')
    }
    // Blut auf der Waffe
    const before = weapon.blood
    weapon.blood = Math.min(1, weapon.blood + 0.1)
    if (Math.floor(weapon.blood * 6) !== Math.floor(before * 6)) viewmodel.setMeleeBlood(weapon.blood)
    // Haltung: Treffer zehren an ihr. Nur Gegner ohne Hyper-Armor werden unterbrochen (kein Dauerbetäuben mehr).
    if (e.alive) {
      e.lastHurtT = time
      if (!e.broken) {
        e.posture -= postureDamage(dmg, wt, melee.power)
        const spitting = !!e.atk?.hits.some((h) => h.projectile)
        // Gegenwehr: mehrere Treffer kurz hintereinander → der Gegner schlägt sofort zurück (kein Festprügeln)
        e.hitLog = (e.hitLog ?? []).filter((t) => time - t < COMBAT.counter.window)
        e.hitLog.push(time)
        if (e.hitLog.length >= COMBAT.counter.hits && !e.atk?.counter) e.counterAt = time
        if (e.posture <= 0) breakPosture(e)
        else if (interrupts(e.armor, { winding: !!e.atk, spitting, windK: e.atkPose?.wind ?? 0 }) && !e.atk?.counter && time >= (e.flinchUntil ?? 0)) {
          // Taumeln – danach eine Weile nicht erneut unterbrechbar: kein Festprügeln, der Gegner schlägt zurück
          e.push = (e.push ?? new THREE.Vector3()).addScaledVector(tmpV.set(dir.x, 0, dir.z).normalize(), 1.4 + 1.2 * wt)
          e.stun = Math.max(e.stun ?? 0, 0.18 + 0.1 * wt)
          e.flinchUntil = time + COMBAT.flinchCooldown
          cancelEnemyAttack(e)
        } else e.push = (e.push ?? new THREE.Vector3()).addScaledVector(tmpV.set(dir.x, 0, dir.z).normalize(), 0.3 * wt)
      }
    }
    alert(9)
  }

  // ---------- Deckung der Gegner (combat.js GUARD) ----------
  const intact = (e, ...names) => names.every((n) => e.parts[n] && !e.parts[n].severed)
  function guardsNow(e) {
    if (!e.guardMax) return false
    const dx = player.x - e.x
    const dz = player.z - e.z
    const d = Math.hypot(dx, dz) || 1
    return enemyGuards({
      pips: e.guard,
      aware: e.state !== 'idle',
      broken: e.broken || e.fear > 0,
      stunned: e.stun > 0,
      attacking: !!e.atk,
      crawling: legCount(e) < 2,
      armed: intact(e, 'armUR', 'armLR') || (!!e.shield && intact(e, 'armUL', 'armLL')),
      openUntil: e.openUntil,
      now: time,
      facingCos: (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d,
    })
  }

  /**
   * Vorrang: Holt der Gegner schon zu einem Nahkampfhieb aus, bevor du ausgeholt hast, treffen sich die Klingen. Dein
   * Schlag prallt ab, seiner kommt weiter – du kannst sofort blocken. (Gegenwehr hat ohnehin Hyper-Armor.)
   */
  function clashes(e) {
    const a = e.atk
    if (!a || a.counter || a.lunge || a.hits.some((h) => h.projectile) || !intact(e, 'armUR', 'armLR')) return false
    if (!(e.atkStartT < (melee.swingStart ?? -1))) return false
    const next = a.hits.findIndex((h, i) => !e.atkDone.has(i) && e.atkT < h.t)
    return next >= 0
  }

  function bounceBack(wt, side) {
    hitstop = Math.max(hitstop, 0.07)
    shake = Math.max(shake, 0.1 + 0.05 * wt)
    camFx.pitch.v += 1.8 * wt
    camFx.roll.v -= side * 2.2
    camFx.fov.v -= 20
    for (const k of Object.values(torso)) k.v = 0
    torsoKick = { yaw: side * 1.6 * wt, roll: -side * 0.9, pitch: 1.2 * wt, fwd: -0.8 * wt, drop: -0.1, side: side * 0.2 }
    viewmodel.impact(0.9 * wt, -side || 1)
    jolt(0.3)
  }

  function onClash(e, hit) {
    const w = meleeWeapon()
    const side = meleeSide() || 1
    audio.block(1.2)
    audio.impact('blunt', 0.8, false)
    sparksAt(hit.point, 16, 0xfff0c0)
    bounceBack(w.weight, side)
    addFeed('KLINGEN TREFFEN – SEIN HIEB KOMMT', '#ff9a4a')
    runLog?.event('eguard', { type: e.type, result: 'clash' })
    // dein Schlag ist verloren, aber die Deckung geht sofort hoch
    melee.connected = true
    melee.clashed = true
    setPhase('recover', phaseTime('recover'))
    melee.t = melee.dur * COMBAT.commit.guard
  }

  /** Schlag in die Deckung: kostet Punkte; true = Deckung gebrochen (Rest des Treffers wird angewandt) */
  function onMeleeBlocked(e, hit, dir, w) {
    const cost = guardCost({ power: melee.power, weight: w.weight })
    e.guard = Math.max(0, e.guard - cost)
    e.guardAfter = e.guard
    e.guardBlockT = time
    e.lastHurtT = time
    const side = meleeSide() || 1
    melee.connected = true
    if (e.guard <= 0) {
      const tough = !!(e.elite || e.def.boss)
      cancelEnemyAttack(e)
      e.stun = Math.max(e.stun ?? 0, tough ? GUARD_RULES.brokenTough : GUARD_RULES.broken)
      e.guardBroken = true
      e.critNext = true
      e.answerAt = null
      e.push = (e.push ?? new THREE.Vector3()).addScaledVector(tmpV.set(dir.x, 0, dir.z).normalize(), 2.2)
      player.stamina = Math.min(COMBAT.stamina.max, player.stamina + GUARD_RULES.breath)
      audio.guardBreak()
      sparksAt(hit.point, 20, 0xffc070)
      addFeed('DECKUNG GEBROCHEN – ZUSCHLAGEN', '#ffd84a')
      runLog?.event('eguard', { type: e.type, result: 'break' })
      return true
    }
    // geblockt: Waffe prallt ab, Funken, der Gegner antwortet gleich
    audio.block(0.8 + 0.3 * w.weight)
    sparksAt(hit.point, Math.round(8 + 5 * w.weight), 0xffd090)
    bounceBack(w.weight * 0.8, side)
    if (e.flinch?.armUR) e.flinch.armUR.x.v += 9
    if (e.flinch?.armLL) e.flinch.armLL.x.v += 7
    e.push = (e.push ?? new THREE.Vector3()).addScaledVector(tmpV.set(dir.x, 0, dir.z).normalize(), 0.5 + 0.3 * w.weight)
    e.answerAt = time + GUARD_RULES.answer
    addFeed(`GEBLOCKT ${'●'.repeat(Math.ceil(e.guard))}${'○'.repeat(Math.max(0, e.guardMax - Math.ceil(e.guard)))}`, '#c8c8c8')
    runLog?.event('eguard', { type: e.type, result: 'block' })
    return false
  }

  function whiff() {
    const w = meleeWeapon()
    const f = forward()
    const hl = Math.hypot(f.x, f.z)
    if (hl > 0.1 && castRay(dungeon, player.x, player.z, f.x / hl, f.z / hl, w.range) < w.range - 0.4) {
      // gegen die Wand: Funken-Klirren und ein kleiner Prellschlag
      audio.wall()
      audio.impact('blunt', 0.4, false)
      shake = Math.max(shake, 0.1)
      camFx.pitch.v += 1.2
      viewmodel.impact(0.6, meleeSide() || 1)
    }
  }

  // ---------- Oberkörper (Schlagbewegung des Rumpfes) ----------
  // Die Kamera sitzt im Kopf (bodyrig.js) und dreht sich mit dem Rumpf. Beim Schlag arbeitet der ganze Körper: Ausholen
  // dreht den Oberkörper weit zur Schlagseite, lehnt zurück und verlagert das Gewicht auf das hintere Bein; der Schlag
  // peitscht den Rumpf über die Mitte hinaus, wirft das Gewicht nach vorn und in die Knie. Ein Treffer stoppt den
  // Körper hart (Hitstop), danach prellt er zurück. Alles als Feder-Masse-System: schwer, mit Nachschwingen.
  //   yaw/pitch/roll (rad), fwd/side (m, Ausfallschritt/Gewichtsverlagerung), drop (m, in die Knie)
  const torso = { yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, roll: { x: 0, v: 0 }, fwd: { x: 0, v: 0 }, drop: { x: 0, v: 0 }, side: { x: 0, v: 0 } }
  const torsoTarget = { yaw: 0, pitch: 0, roll: 0, fwd: 0, drop: 0, side: 0 }
  let torsoKick = null
  function updateTorso(rawDt) {
    const T = torsoTarget
    for (const k in T) T[k] = 0
    let w = 8 // Kreisfrequenz der Feder (rad/s): wie schnell der Körper dem Ziel folgt
    let z = 0.72 // Dämpfung (< 1 schwingt über)
    if (melee.phase !== 'idle' && mode === 'play' && currentWeapon().melee) {
      const heavy = Math.min(1.5, 0.75 + 0.3 * (meleeWeapon().weight ?? 1))
      const side = meleeSide()
      const over = melee.attack === 'over'
      const t = Math.min(1, melee.t / melee.dur)
      const wind = (k) => {
        T.yaw = -side * 0.27 * heavy * k
        T.roll = side * 0.11 * k
        T.pitch = (over ? 0.21 : 0.075) * k
        T.fwd = -0.1 * k
        T.drop = (over ? -0.035 : 0.025) * k
        T.side = side * 0.07 * k
      }
      const through = (k) => {
        T.yaw = side * 0.32 * heavy * k
        T.roll = -side * 0.16 * k
        T.pitch = (over ? -0.32 : -0.11) * k
        T.fwd = 0.2 * k
        T.drop = (over ? 0.1 : 0.065) * k
        T.side = -side * 0.08 * k
      }
      if (melee.phase === 'windup') {
        wind(1)
        w = 10
        z = 0.85
      } else if (melee.phase === 'charge') {
        // Spannung: noch weiter aufdrehen, der Körper zittert
        const c = melee.charge
        wind(1 + 0.3 * c)
        T.yaw += vnoise(time * 31) * 0.012 * c
        T.pitch += vnoise(time * 37 + 9) * 0.01 * c
        w = 12
        z = 0.9
      } else if (melee.phase === 'strike') {
        through(melee.power ? 1.25 : 1)
        w = 30
        z = 0.38
      } else if (t < 0.22) {
        // Durchzug – ohne Treffer reißt der Schwung den Körper weiter
        through(melee.connected ? 0.5 : 1.15)
        w = 16
        z = 0.5
      } else {
        w = 7
        z = 0.72
      }
    }
    // Deckung: in die Knie, Gewicht leicht zurück
    if (guard.active) {
      T.drop += 0.035
      T.fwd -= 0.04
    }
    if (hitstop > 0) {
      // eingeschlagen: der Körper steht still
      for (const k in torso) torso[k].v = 0
      return
    }
    if (torsoKick) {
      for (const k in torsoKick) torso[k].v += torsoKick[k]
      torsoKick = null
    }
    const n = Math.max(1, Math.ceil((rawDt * w) / 0.3))
    const h = rawDt / n
    for (let i = 0; i < n; i++)
      for (const k in torso) {
        const s = torso[k]
        s.v += (w * w * (T[k] - s.x) - 2 * z * w * s.v) * h
        s.x += s.v * h
      }
  }

  // ---------- Bodycam ----------
  // Die Kamera sitzt wie eine Bodycam am Körper: Handkamera-Wackeln je nach Tempo (beim Rennen kräftig),
  // Stöße bei jedem Schritt (abwechselnd links/rechts), beim schnellen Umsehen hängt sie nach und schwingt
  // über, Schüsse/Schläge/Treffer lassen sie rucken und kurz hochfrequent zittern (jolt).
  // Kamera und Zielrichtung sind getrennt: Maus = Arme/Waffe (Ziel), die Kopfkamera hängt am trägen Rumpf, der dem
  // Ziel als gedämpfte Feder folgt (nachziehen, beim Stoppen überschwingen). Die Waffe zeigt immer aufs Ziel.
  const bodycam = { jolt: 0, lagYaw: { x: 0, v: 0 }, lagPitch: { x: 0, v: 0 }, step: 0, side: 1, yaw: { x: 0, v: 0 }, pitch: { x: 0, v: 0 }, init: false, adapt: 0.4, exposure: 1, lastYaw: 0, lastPitch: 0 }
  const jolt = (k) => (bodycam.jolt = Math.min(1.6, bodycam.jolt + k))
  // geglättetes Zufallsrauschen (Value Noise, mehrere Oktaven): unregelmäßig wie eine echte Bodycam, aber ohne
  // Flimmern von Frame zu Frame
  const NOISE = Float32Array.from({ length: 512 }, () => Math.random() * 2 - 1)
  const vnoise = (t) => {
    const i = Math.floor(t)
    const f = t - i
    const a = NOISE[i & 511]
    const b = NOISE[(i + 1) & 511]
    return a + (b - a) * f * f * (3 - 2 * f)
  }
  const fbm = (t, seed) => vnoise(t + seed) * 0.55 + vnoise(t * 2.17 + seed * 1.7) * 0.3 + vnoise(t * 4.9 + seed * 3.1) * 0.15

  function updateCamFx(rawDt) {
    for (const [key, s] of Object.entries(camFx)) {
      const k = key === 'fov' ? 170 : 150
      s.v += (-k * s.x - 2 * Math.sqrt(k) * 0.55 * s.v) * rawDt
      s.x += s.v * rawDt
    }
    impactFx = Math.max(0, impactFx - rawDt * 4.5)
    bodycam.jolt = Math.max(0, bodycam.jolt - rawDt * 2.6)
    // Rumpf folgt dem Ziel (Feder), die Kamera sitzt am Rumpf
    if (!bodycam.init) {
      bodycam.yaw.x = player.yaw
      bodycam.pitch.x = player.pitch
      bodycam.yaw.v = bodycam.pitch.v = 0
      bodycam.init = true
    }
    if (rawDt > 0) {
      const n = Math.max(1, Math.ceil(rawDt / 0.008))
      const h = rawDt / n
      for (const [st, aim, w, z, max, out] of [
        [bodycam.yaw, player.yaw, 11, 0.62, 0.09, bodycam.lagYaw],
        [bodycam.pitch, player.pitch, 12, 0.68, 0.05, bodycam.lagPitch],
      ]) {
        for (let i = 0; i < n; i++) {
          st.v += (w * w * (aim - st.x) - 2 * z * w * st.v) * h
          st.x += st.v * h
        }
        // weich begrenzen: die Kamera hängt höchstens ein paar Grad hinter dem Ziel
        const lag = st.x - aim
        if (Math.abs(lag) > max * 2.5) st.x = aim + Math.sign(lag) * max * 2.5
        out.x = max * Math.tanh((st.x - aim) / max)
      }
    }
  }

  let debugView = null
  let debugCam = null
  function meleeView() {
    if (debugView) return debugView
    const t = melee.phase === 'charge' ? melee.t : melee.t / melee.dur
    return {
      phase: melee.phase,
      attack: melee.attack,
      t,
      charge: melee.charge,
      serial: melee.serial,
      connected: melee.connected,
      trail: melee.phase === 'strike' || (melee.phase === 'recover' && melee.t / melee.dur < 0.2),
    }
  }

  function selectSlot(slot) {
    const idx = WEAPONS.findIndex((w) => w.slot === slot)
    if (idx < 0 || idx === weapon.cur || !weapon.owned.has(WEAPONS[idx].id)) return
    reloadRemaining = 0
    weapon.cur = idx
    resetMelee()
    viewmodel.setWeapon(vmId(WEAPONS[idx]))
    emitHud(true)
  }

  function cycleWeapon(step) {
    const owned = WEAPONS.filter((w) => weapon.owned.has(w.id))
    const i = owned.findIndex((w) => w.id === currentWeapon().id)
    selectSlot(owned[(i + step + owned.length) % owned.length].slot)
  }

  // ---------- Gegenstände ----------
  const globGeo = new THREE.IcosahedronGeometry(0.09, 0)
  const globMat = new THREE.MeshStandardMaterial({ color: 0xff2a3a, emissive: 0xff1020, emissiveIntensity: 1.2, roughness: 0.2 })
  function spawnGlob(x, y, z) {
    const mesh = new THREE.Mesh(globGeo, globMat)
    mesh.position.set(x, y, z)
    scene.add(mesh)
    globs.push({ mesh, vel: new THREE.Vector3((Math.random() - 0.5) * 4, 3 + Math.random() * 2, (Math.random() - 0.5) * 4), age: 0 })
  }

  function checkExit() {
    if (!world || world.exit.open) return
    if (run.killedFloor >= Math.ceil(run.totalFloor * EXIT_RATIO)) {
      world.exit.setOpen(true)
      audio.open()
      say('DAS HÖLLENTOR IST OFFEN', 3)
      items.onExitOpen()
    }
  }

  // ---------- Itemsystem ----------
  const items = createItemSystem({
    scene,
    audio,
    player,
    blood,
    get camFx() {
      return camFx
    },
    get time() {
      return time
    },
    get run() {
      return run
    },
    get dungeon() {
      return dungeon
    },
    get world() {
      return world
    },
    get enemies() {
      return enemies
    },
    mode: () => mode,
    flashlightOn: () => flashlight.visible,
    dashing: () => player.dashT > 0,
    sliding: () => slideTime > 0,
    luck: () => stats.luck,
    forward: () => forward(),
    say,
    addFeed,
    hurtPlayer,
    hitEnemy,
    kill,
    explodeEnemy: explode,
    removeEnemy,
    resolveOverkill,
    spawnGlob,
    spawnEnemy,
    decapitate,
    shake: (k) => (shake = Math.max(shake, k)),
    jolt: (k) => jolt(k),
    setSlowmo: (k) => (slowmo = Math.max(slowmo, k)),
    recompute: () => applyStats(),
    track: (type, data) => runLog?.event(type, data),
    onDiscover: (id) => onDiscover?.(id),
  })

  // ---------- Spieler ----------
  /**
   * Richtung der Wucht im Blickraum: side +1 = schiebt nach rechts, −1 = nach links, 0 = frontal/von oben.
   * Seitliche Hiebe schieben in Schlagrichtung (style 'side' = rechter Arm des Gegners, kommt von links),
   * alles andere drückt weg von der Quelle. front: 1 = genau von vorn, −1 = von hinten.
   */
  function hitDirection(fromX, fromZ, style = null) {
    const dx = fromX - player.x
    const dz = fromZ - player.z
    const dl = Math.hypot(dx, dz)
    if (dl < 1e-3) return { side: 0, front: 1, lateral: 0, dx: 0, dz: 0 }
    const lateral = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / dl // + = Quelle rechts
    const front = (-Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz) / dl
    const side = style === 'side' ? 1 : style === 'left' ? -1 : Math.abs(lateral) < 0.35 ? 0 : -Math.sign(lateral)
    return { side, front, lateral, dx: dx / dl, dz: dz / dl }
  }

  function hurtPlayer(dmg, fromX, fromZ, attacker = null, source = null, { chip = false, style = null } = {}) {
    if (mode !== 'play') return
    if (player.drinkT >= 0) {
      player.drinkT = -1
      addFeed('PHIOLE VERSCHÜTTET', '#ff4a4a')
    }
    lastHitSource = source ?? (attacker ? enemySource(attacker) : 'unbekannt')
    runLog?.damage(lastHitSource, dmg)
    // Panzer fängt zuerst ab
    if (player.armor > 0) {
      const a = Math.min(player.armor, dmg)
      player.armor -= a
      dmg -= a
    }
    player.hp = Math.max(0, player.hp - dmg)
    const k = chip ? 0.35 : 1
    hurtFlash = Math.min(1, hurtFlash + (0.5 + dmg / 40) * k)
    // Wucht: Kopf und Rumpf werden weg vom Einschlag gerissen, schwere Treffer frieren kurz ein und stoßen zurück
    const d = hitDirection(fromX, fromZ, style)
    const heavy = Math.min(2, 0.5 + dmg / 18) * k
    const away = d.side || (Math.random() < 0.5 ? -1 : 1)
    camFx.roll.v += -away * (5 + dmg * 0.35) * k
    camFx.pitch.v += (3 + dmg * 0.22) * k * (0.4 + 0.6 * Math.max(0, d.front))
    jolt((0.7 + dmg / 30) * k)
    shake = Math.max(shake, (0.25 + dmg / 70) * k)
    // Durchschlag durch die Deckung (chip): die Block-Reaktion in enemyHitsPlayer trägt Körper und Waffe
    if (!chip) {
      camFx.yaw.v += away * (3 + dmg * 0.2) * (1 - 0.6 * Math.max(0, d.front))
      camFx.fov.v += 30 * heavy
      torsoKick = {
        yaw: away * 1.6 * heavy,
        roll: -away * 1.1 * heavy,
        pitch: 1.8 * heavy * Math.max(0.3, d.front),
        fwd: -1.1 * heavy * Math.max(0.2, d.front),
        drop: -0.35 * heavy,
        side: away * 0.45 * heavy,
      }
      viewmodel.defend('hit', { side: away, weight: heavy })
      impactFx = Math.min(1, impactFx + 0.25 + dmg / 60)
      if (dmg >= 10) hitstop = Math.max(hitstop, Math.min(0.1, 0.03 + dmg * 0.002))
      // Rückstoß weg von der Quelle (Rückstoß des Hitstuns kommt in enemyHitsPlayer dazu)
      player.vx -= d.dx * (1.2 + dmg * 0.06)
      player.vz -= d.dz * (1.2 + dmg * 0.06)
      audio.hurt(dmg)
    }
    const a = Math.atan2(fromX - player.x, fromZ - player.z)
    hurtDir = { angle: -(a - (player.yaw + Math.PI)), until: time + 0.8 }
    items.onHurt(dmg, attacker)
    if (player.hp <= 0 && !items.tryRevive()) die()
  }

  function die() {
    mode = 'dead'
    deathT = 0
    firing = false
    audio.death()
    finishRunLog('death')
    result = onGameOver?.({ floor: run.floor, score: run.score, kills: run.kills, severs: run.severs, decaps: run.decaps, explodes: run.explodes, time: Math.round(run.time), ...items.runStats, items: items.inventory?.passives.length ?? 0 }) ?? null
    if (result?.best != null) best = { score: result.best, floor: result.bestFloor ?? best.floor }
    emitHud(true)
  }

  function blockedObstacle(x, z, r) {
    if (!world) return false
    for (const o of world.obstacles) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (r + o.r) ** 2) return true
    return false
  }

  function moveWithProps(x, z, nx, nz, r) {
    let [mx, mz] = moveCircle(dungeon, x, z, nx, nz, r)
    if (blockedObstacle(mx, z, r)) mx = x
    if (blockedObstacle(mx, mz, r)) mz = z
    return [mx, mz]
  }

  function inputDir() {
    let fx = 0
    let fz = 0
    if (keys.has('KeyW') || keys.has('ArrowUp')) fz -= 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) fz += 1
    if (keys.has('KeyA')) fx -= 1
    if (keys.has('KeyD')) fx += 1
    return [fx, fz]
  }

  function updatePlayer(dt) {
    let [fx, fz] = inputDir()
    if (keys.has('ArrowLeft')) player.yaw += dt * 2.6
    if (keys.has('ArrowRight')) player.yaw -= dt * 2.6
    const len = Math.hypot(fx, fz) || 1
    fx /= len
    fz /= len
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    const wx = fx * cos + fz * sin
    const wz = -fx * sin + fz * cos
    player.dashCd -= dt
    updateCombatState(dt)
    sprinting = fz < 0 && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !firing && melee.phase === 'idle' && !viewmodel.reloading && slideTime <= 0 && canAct() && player.stamina > 0
    if (sprinting) spendStamina(COMBAT.stamina.sprint * dt)
    const combatMul = player.stunT > 0 ? 0.3 : guard.active ? COMBAT.block.move : player.drinkT >= 0 ? COMBAT.flask.move : 1
    // rückwärts und seitwärts langsamer (COMBAT.move): Laufen ersetzt kein Ausweichen
    const dirMul = fz > 0.1 ? COMBAT.move.back : Math.abs(fx) > 0.5 && fz > -0.4 ? COMBAT.move.strafe : 1
    const speed = stats.move * (sprinting ? PLAYER.sprint : 1) * meleeMoveMul() * combatMul * dirMul
    if (slideTime > 0) {
      slideTime = Math.max(0, slideTime - dt)
      const drag = Math.exp(-2.1 * dt)
      player.vx *= drag
      player.vz *= drag
    } else if (player.dashT > 0) {
      // Ausweichen: Schwung baut sich ab
      player.dashT -= dt
      const drag = Math.exp(-2.6 * dt)
      player.vx *= drag
      player.vz *= drag
    } else {
      const a = Math.min(1, PLAYER.accel * dt * 0.1)
      player.vx += (wx * speed - player.vx) * a
      player.vz += (wz * speed - player.vz) * a
    }
    const [x,z] = moveWithProps(player.x, player.z, player.x + player.vx * dt, player.z + player.vz * dt, PLAYER.radius)
    const dx = x - player.x
    const dz = z - player.z
    travelSpeed = Math.hypot(dx, dz) / Math.max(dt, 0.001)
    lateralSpeed = (dx * cos - dz * sin) / Math.max(dt, 0.001)
    player.x = x
    player.z = z
  }

  function slide() {
    if (mode !== 'play' || !sprinting || slideTime > 0 || player.dashT > 0 || player.stamina <= 0) return
    const speed = Math.hypot(player.vx, player.vz)
    if (speed < PLAYER.speed) return
    spendStamina(COMBAT.stamina.slide)
    player.vx *= PLAYER.slideSpeed / speed
    player.vz *= PLAYER.slideSpeed / speed
    slideTime = 0.72
    sprinting = false
    audio.dash()
  }

  // ---------- Kampf: Ausweichen, Blocken, Parieren, Blutphiole ----------
  // Ausweichen (Leertaste): Rolle in WASD-Richtung, ohne Richtung ein kurzer Schritt zurück. Unverwundbar im
  // Fenster COMBAT.dodge.iStart–iEnd. Ein Schlag lässt sich nur in den ersten 40 % des Ausholens abbrechen.
  function dodge() {
    if (mode !== 'play') return
    if (!dodgeReady()) return inputBuf.push('dodge', time)
    inputBuf.clear()
    if (melee.phase !== 'idle') resetMelee()
    if (player.drinkT >= 0) player.drinkT = -1
    let [fx, fz] = inputDir()
    const back = !fx && !fz
    if (back) fz = 1
    const len = Math.hypot(fx, fz)
    const sin = Math.sin(player.yaw)
    const cos = Math.cos(player.yaw)
    const sp = back ? COMBAT.dodge.backSpeed : COMBAT.dodge.speed
    player.vx = ((fx * cos + fz * sin) / len) * sp
    player.vz = ((-fx * sin + fz * cos) / len) * sp
    player.dashT = COMBAT.dodge.move
    player.dodgeT = 0
    spendStamina(COMBAT.dodge.cost * stats.dodgeCost)
    audio.dash()
    jolt(0.15)
  }

  /** Rechte Maustaste: halten = blocken, rechtzeitig drücken = parieren (nur mit Nahkampfwaffe) */
  function setGuard(down) {
    if (down && (mode !== 'play' || !currentWeapon().melee)) return
    guard.held = down
    if (!down && guard.active) {
      guard.active = false
      guard.lastRelease = time
    }
  }

  function drinkFlask() {
    const f = player.flask
    if (f.charges <= 0) {
      audio.deny?.()
      return say('BLUTPHIOLE LEER', 1.2)
    }
    if (!canAct() || melee.phase !== 'idle') return
    f.charges--
    player.drinkT = 0
    audio.drink()
  }

  function updateCombatState(dt) {
    player.staminaUse += dt
    player.stamina = regenStamina(player.stamina, player.staminaUse, dt, { blocking: guard.active })
    if (player.stunT > 0) player.stunT = Math.max(0, player.stunT - dt)
    if (player.dodgeT >= 0) {
      player.dodgeT += dt
      if (player.dodgeT >= COMBAT.dodge.duration) player.dodgeT = -1
    }
    // Block wird wirksam, sobald nichts anderes läuft; der Zeitpunkt zählt für die Parade
    const canGuard = guard.held && currentWeapon().melee && player.stunT <= 0 && player.drinkT < 0 && !(player.dodgeT >= 0) && (melee.phase === 'idle' || (melee.phase === 'recover' && recoverFree('guard')))
    if (canGuard && !guard.active) {
      if (melee.phase === 'recover') resetMelee()
      guard.active = true
      guard.prevRelease = guard.lastRelease
      guard.start = time
    } else if (!canGuard && guard.active) {
      guard.active = false
      guard.lastRelease = time
    }
    // Blutphiole: trinken, dann über kurze Zeit heilen
    if (player.drinkT >= 0) {
      player.drinkT += dt
      if (player.drinkT >= COMBAT.flask.drink) {
        player.drinkT = -1
        player.healT = COMBAT.flask.healTime
        addFeed(`+${COMBAT.flask.heal} LEBEN`, '#ff4a5a')
      }
    }
    if (player.healT > 0) {
      const h = Math.min(player.healT, dt)
      player.healT -= h
      player.hp = Math.min(player.maxHp, player.hp + (COMBAT.flask.heal / COMBAT.flask.healTime) * h)
    }
    updateInputBuffer()
  }

  function addFlaskFill(n) {
    const f = player.flask
    if (f.charges >= f.max) return
    f.fill += n
    while (f.fill >= 1 && f.charges < f.max) {
      f.fill -= 1
      f.charges++
      addFeed('+1 BLUTPHIOLE', '#ff4a5a')
    }
    if (f.charges >= f.max) f.fill = 0
  }

  // ---------- Gegnerangriffe (combat.js) ----------
  function cancelEnemyAttack(e) {
    e.atk = null
    e.atkDelay = null
    e.atkPose = null
    e.attackT = -1
    if (e.glow) e.glow.visible = false
    if (e.hopY) {
      e.hopY = 0
      e.feet = null
    }
  }

  function startEnemyAttack(e, id) {
    const atk = buildAttack(e.type, id, { elite: !!e.elite, phase2: !!e.pat.phase2, crawling: legCount(e) < 2 })
    if (!atk) return
    e.atk = atk
    e.atkT = 0
    e.atkStartT = time
    e.atkLanded = false
    // verzögerter Schlag? (combat.js DELAY: je verwundeter, desto öfter)
    e.atkDelay = planDelay(e.type, atk, e.hp / e.maxHp, !!e.pat.phase2)
    e.atkDone = new Set()
    e.atkWarned = new Set()
    e.attackT = 0
    if (id === 'roar') {
      audio.roar()
      shake = Math.max(shake, 0.35)
      say('DER SCHLÄCHTER RASET', 2)
    }
  }

  function endEnemyAttack(e) {
    // Kette ohne Treffer (geblockt, pariert, ausgewichen): kurz offen
    if (e.atk?.hits.length && !e.atkLanded) e.openUntil = time + GUARD_RULES.openChain
    cancelEnemyAttack(e)
    const [a, b] = COMBAT.lull
    e.lull = Math.random() < COMBAT.followUp ? 0.05 : (a + Math.random() * (b - a)) * (e.def.boss ? 0.6 : 1)
  }

  const telegraphGeo = new THREE.SphereGeometry(0.13, 12, 8)
  const telegraphMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.15, 0.05), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
  const parryGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.25, 0.2), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending })
  function setTelegraph(e, on, k = 1, gold = false) {
    if (!on && !e.glow) return
    if (!e.glow) {
      const head = e.parts.head
      if (!head || head.severed) return
      e.glow = new THREE.Mesh(telegraphGeo, telegraphMat)
      e.glow.position.set(0, 0.14 * e.def.scale, 0.04 * e.def.scale)
      head.pivot.add(e.glow)
    }
    e.glow.visible = on
    e.glow.material = gold ? parryGlowMat : telegraphMat
    // klein halten: der Bloom macht es ohnehin größer
    if (on) e.glow.scale.setScalar((gold ? 0.55 : 0.5 + 0.7 * k) + Math.sin(time * 40) * 0.08)
  }

  /** liegt der Spieler im Treffer-Kegel des Gegners? */
  function inHitCone(e, h) {
    const dx = player.x - e.x
    const dz = player.z - e.z
    const d = Math.hypot(dx, dz)
    if (d > h.range + PLAYER.radius) return false
    if (h.cone < 360 && d > 0.3) {
      const c = (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d
      if (c < Math.cos(((h.cone / 2) * Math.PI) / 180)) return false
    }
    return lineOfSight(dungeon, e.x, e.z, player.x, player.z)
  }

  const defenseState = () => ({
    now: time,
    dodgeT: player.dodgeT,
    blocking: guard.active,
    blockStart: guard.start,
    // Release vor dem aktuellen Drücken (Spam-Erkennung); losgelassen im Parier-Fenster zählt noch für die Parade
    lastBlockRelease: guard.prevRelease ?? null,
    latched: !guard.active && guard.lastRelease != null && guard.lastRelease >= guard.start && player.stunT <= 0 && !(player.dodgeT >= 0) && time - guard.start <= COMBAT.parry.window * COMBAT.windowScale,
    stamina: player.stamina,
    twoHanded: !!meleeWeapon().twoHanded,
  })

  /** ein Gegnertreffer erreicht den Spieler: ausweichen, parieren, blocken oder getroffen */
  function enemyHitsPlayer(e, atk, h, fromX = e.x, fromZ = e.z, dmgMul = 1) {
    const dx = fromX - player.x
    const dz = fromZ - player.z
    const dl = Math.hypot(dx, dz) || 1
    const facingCos = (-Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz) / dl
    const hit = { ...h, dmg: Math.round(h.dmg * dmgMul) }
    const r = resolveHit({ ...defenseState(), facingCos }, atk, hit)
    runLog?.event('defense', { atk: `${e.type}.${atk.id}`, result: r.result })
    // für die Angriffswahl: geblockte Treffer in Folge (Deckungsbrecher); ein Treffer zählt als „gelandet“
    if (e.alive) {
      if (r.result === 'block') e.blockedStreak = (e.blockedStreak ?? 0) + 1
      else e.blockedStreak = 0
      if ((r.result === 'hit' || r.result === 'guardbreak') && e.atk === atk) e.atkLanded = true
    }
    const src = enemySource(e, h.projectile ? 'spit' : null)
    const dir = hitDirection(fromX, fromZ, h.style)
    const wt = Math.min(1.8, Math.max(0.5, hit.dmg / 18)) // Wucht des Schlags auf die Deckung
    switch (r.result) {
      case 'dodge':
        if (r.close) {
          slowmo = Math.max(slowmo, 0.12)
          player.stamina = Math.min(COMBAT.stamina.max, player.stamina + 10)
          addFeed('KNAPP AUSGEWICHEN', '#8ae8ff')
        }
        return 'dodge'
      case 'parry':
        onParry(e, atk, h, dir)
        return 'parry'
      case 'block':
        player.stamina = r.stamina
        player.staminaUse = 0
        audio.block(wt)
        // Aufprall auf der Deckung: kurzer Stillstand, Waffe wird zurückgedrückt, Körper weicht einen halben Schritt
        hitstop = Math.max(hitstop, 0.035 + 0.03 * wt)
        viewmodel.defend('block', { side: dir.side, weight: wt })
        camFx.pitch.v += 2.6 * wt
        camFx.roll.v += dir.side * 2.2 * wt
        camFx.fov.v += 18 * wt
        torsoKick = { yaw: dir.side * 0.9 * wt, roll: -dir.side * 0.6 * wt, pitch: 0.9 * wt, fwd: -0.75 * wt, drop: -0.22 * wt, side: dir.side * 0.25 * wt }
        player.vx -= dir.dx * 1.6 * wt
        player.vz -= dir.dz * 1.6 * wt
        jolt(0.35 * wt)
        shake = Math.max(shake, 0.12 + 0.08 * wt)
        sparksAt(guardPoint(), Math.round(6 + 6 * wt), 0xffc070)
        if (r.dmg > 0) hurtPlayer(r.dmg, fromX, fromZ, h.projectile ? null : e, src, { chip: true, style: h.style })
        return 'block'
      case 'guardbreak':
        player.stamina = 0
        player.staminaUse = 0
        player.stunT = COMBAT.block.breakStun
        guard.active = false
        guard.lastRelease = time
        audio.guardBreak()
        addFeed('DECKUNG GEBROCHEN', '#ff4a4a')
        hitstop = Math.max(hitstop, 0.1)
        viewmodel.defend('break', { side: dir.side })
        camFx.roll.v += (dir.side || 1) * 6
        torsoKick = { yaw: (dir.side || 1) * 2.2, roll: -(dir.side || 1) * 1.6, pitch: 2.4, fwd: -1.6, drop: -0.5, side: (dir.side || 1) * 0.5 }
        sparksAt(guardPoint(), 14, 0xff9040)
        hurtPlayer(r.dmg, fromX, fromZ, h.projectile ? null : e, src, { style: h.style })
        return 'guardbreak'
      default:
        hurtPlayer(r.dmg, fromX, fromZ, h.projectile ? null : e, src, { style: h.style })
        if (r.dmg >= COMBAT.hitstun.threshold) {
          player.stunT = Math.max(player.stunT, COMBAT.hitstun.time)
          player.vx -= (dx / dl) * 4
          player.vz -= (dz / dl) * 4
        }
        if (h.pull) {
          // Haken-Wurf: zieht dich vor den Gegner
          const tx = e.x - (dx / dl) * -h.pull
          const tz = e.z - (dz / dl) * -h.pull
          ;[player.x, player.z] = moveWithProps(player.x, player.z, e.x + ((player.x - e.x) / dl) * h.pull, e.z + ((player.z - e.z) / dl) * h.pull, PLAYER.radius)
          player.stunT = Math.max(player.stunT, 0.5)
          void tx
          void tz
        }
        return 'hit'
    }
  }

  const guardPoint = () => camera.position.clone().addScaledVector(forward(), 0.8).add(tmpV2.set(0, -0.15, 0))

  function onParry(e, atk, h, dir = hitDirection(e.x, e.z, h?.style)) {
    audio.parry()
    hitstop = Math.max(hitstop, 0.12)
    slowmo = Math.max(slowmo, 0.18)
    impactFx = Math.min(1, impactFx + 0.8)
    camFx.fov.v -= 40
    camFx.pitch.v -= 1.5
    // Konterschwung: Waffe schlägt den Hieb weg, der Körper dreht kraftvoll mit (nach vorn, gegen die Schlagrichtung)
    viewmodel.defend('parry', { side: dir.side })
    camFx.roll.v -= dir.side * 3
    camFx.yaw.v -= dir.side * 2
    torsoKick = { yaw: -dir.side * 1.4, roll: dir.side * 0.7, pitch: dir.side ? -0.4 : -1.4, fwd: 0.55, drop: 0.12, side: -dir.side * 0.2 }
    jolt(0.5)
    sparksAt(guardPoint(), 22, 0xfff0a0)
    addFeed('PARIERT', '#ffd84a')
    items.onParry?.()
    if (!e.alive) return
    e.lastHurtT = time
    e.openUntil = time + GUARD_RULES.openParry
    e.posture -= e.postureMax * COMBAT.parry.posture
    if (e.posture <= 0) return breakPosture(e)
    // Fernkampf-Geschosse lassen sich nicht parieren; Nahkampf: der Gegner prallt zurück (Bosse halten stand)
    if (e.armor !== 'always') {
      cancelEnemyAttack(e)
      e.stun = Math.max(e.stun ?? 0, COMBAT.parry.stagger)
      e.push = (e.push ?? new THREE.Vector3()).add(tmpV.set(e.x - player.x, 0, e.z - player.z).normalize().multiplyScalar(3))
    }
  }

  function breakPosture(e) {
    e.posture = 0
    e.broken = true
    cancelEnemyAttack(e)
    e.stun = Math.max(e.stun ?? 0, COMBAT.posture.breakTime)
    audio.postureBreak()
    addFeed('HALTUNG GEBROCHEN', '#ffd84a')
    runLog?.event('posture', {})
  }

  // ---------- Funken (Parade, Block) ----------
  const sparkGeo = new THREE.BoxGeometry(0.025, 0.025, 0.07)
  const sparkMats = new Map()
  const sparks = []
  function sparksAt(pos, n, color) {
    let mat = sparkMats.get(color)
    if (!mat) sparkMats.set(color, (mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })))
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(sparkGeo, mat)
      m.position.copy(pos)
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6)
      m.lookAt(pos.clone().add(v))
      scene.add(m)
      sparks.push({ m, v, life: 0.25 + Math.random() * 0.2 })
    }
  }
  function updateSparks(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i]
      sp.life -= dt
      sp.v.y -= 12 * dt
      sp.m.position.addScaledVector(sp.v, dt)
      if (sp.life <= 0) {
        sp.m.removeFromParent()
        sparks.splice(i, 1)
      }
    }
  }

  // ---------- Gegner-KI ----------
  const NEIGH = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  const emitPos = new THREE.Vector3()
  const emitDir = new THREE.Vector3()

  function updateEnemies(dt) {
    flowTimer -= dt
    if (flowTimer <= 0) {
      flowTimer = 0.2
      bfs(dungeon, Math.floor(player.x / TILE), Math.floor(player.z / TILE), flow)
    }
    growlBudget = Math.max(0, growlBudget - dt)
    let bossInfo = null
    for (const e of enemies) {
      if (e.removed) continue
      // Blut aus Wunden und Stümpfen (pulsierend wie ein Herzschlag)
      for (let i = e.emitters.length - 1; i >= 0; i--) {
        const em = e.emitters[i]
        em.t += dt
        if (em.t >= em.duration) {
          e.emitters.splice(i, 1)
          continue
        }
        if (!emitterWorld(e, em, emitPos, emitDir)) continue
        const fade = 1 - em.t / em.duration
        const pulse = 0.25 + 0.75 * Math.max(0, Math.sin(em.t * 7.5)) ** 2
        const rate = em.strength * fade * pulse * 70 * dt
        const n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0)
        if (n) blood.spray(emitPos, emitDir, n, (1.6 + pulse * 2.4) * em.strength * (0.5 + fade * 0.5), 0.18)
      }
      if (!e.alive) {
        // Lache unter der Leiche
        if (e.poolT !== undefined && e.poolT < 6) {
          e.poolT += dt
          const p = e.parts.pelvis.severed ? e.parts.chest : e.parts.pelvis
          if (p && !p.severed && Math.random() < dt * 3) {
            p.pivot.getWorldPosition(emitPos)
            blood.pool(emitPos.x, emitPos.z, 0.03)
          }
          if (e.poolT >= 4 && !e.swarm) {
            e.swarm = true
            life.addSwarm(e.x, e.z)
          }
        }
        continue
      }
      const def = e.def
      const dx = player.x - e.x
      const dz = player.z - e.z
      const dist = Math.hypot(dx, dz)
      const sees = dist < 24 && lineOfSight(dungeon, e.x, e.z, player.x, player.z)
      if (def.boss && e.state !== 'idle') bossInfo = { name: def.name, hp: Math.max(0, e.hp / e.maxHp), posture: e.posture / e.postureMax, broken: e.broken, boss: true, guard: Math.ceil(e.guard), guardMax: e.guardMax, guardUp: !!e.guardUp }
      else if (e.elite && e.state !== 'idle' && !bossInfo?.boss) bossInfo = { name: `ELITE-${def.name}`, hp: Math.max(0, e.hp / e.maxHp), posture: e.posture / e.postureMax, broken: e.broken, guard: Math.ceil(e.guard), guardMax: e.guardMax, guardUp: !!e.guardUp }
      const toPlayer = {
        yaw: Math.atan2(Math.sin(Math.atan2(dx, dz) - e.yaw), Math.cos(Math.atan2(dx, dz) - e.yaw)),
        pitch: Math.atan2(PLAYER.eye - 1.7 * def.scale, Math.max(0.5, dist)) * -1,
      }
      if (e.state === 'idle') {
        if ((sees && dist < 15) || dist < 3) {
          e.state = 'chase'
          if (growlBudget <= 0) {
            audio.growl(Math.sin(Math.atan2(dx, dz) - player.yaw), def.boss ? 0.6 : 1 / def.scale)
            growlBudget = 0.5
          }
        }
        animateEnemy(e, dt, 0, sees ? toPlayer : { yaw: 0, pitch: 0 })
        continue
      }
      // Rückstoß eines Nahkampftreffers, Taumeln (keine Angriffe, kein Laufen)
      if (e.push && e.push.lengthSq() > 1e-4) {
        ;[e.x, e.z] = moveWithProps(e.x, e.z, e.x + e.push.x * dt, e.z + e.push.z * dt, e.radius * 0.8)
        e.push.multiplyScalar(Math.exp(-7 * dt))
        e.root.position.set(e.x, 0, e.z)
      }
      // Stolpern aus dem Gleichgewichtsmodell (Ausgleichsschritte)
      if (e.stumble && e.stumble.lengthSq() > 1e-6) {
        ;[e.x, e.z] = moveWithProps(e.x, e.z, e.x + e.stumble.x * dt, e.z + e.stumble.z * dt, e.radius * 0.8)
        e.root.position.set(e.x, 0, e.z)
      }
      // Haltung erholt sich, wenn der Gegner eine Weile nicht getroffen wurde
      if (!e.broken && time - e.lastHurtT > COMBAT.posture.regenDelay) e.posture = Math.min(e.postureMax, e.posture + e.postureRegen * dt)
      // Deckung: Punkte kommen langsam zurück; nach gebrochener Deckung wieder voll, sobald das Taumeln vorbei ist
      if (e.guardMax) {
        if (e.guardBroken && !(e.stun > 0)) {
          e.guardBroken = false
          e.guard = e.guardAfter = e.guardMax
          e.guardBlockT = -99
        } else if (!e.guardBroken) e.guard = regenGuard(e.guardAfter, e.guardMax, time - e.guardBlockT, e.hp / e.maxHp)
        e.guardUp = guardsNow(e)
      }
      // Angst (Kreischglocke, Schürze des Schlächters): weg vom Spieler, keine Angriffe
      if (e.fear > 0 && !(e.stun > 0)) {
        e.fear -= dt
        cancelEnemyAttack(e)
        const fl = Math.max(0.001, dist)
        const fs = def.speed * 1.1 * dt
        const ox = e.x
        const oz = e.z
        ;[e.x, e.z] = moveWithProps(e.x, e.z, e.x - (dx / fl) * fs, e.z - (dz / fl) * fs, e.radius * 0.8)
        const moved = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 1e-4)
        e.vel.set((e.x - ox) / Math.max(dt, 1e-4), 0, (e.z - oz) / Math.max(dt, 1e-4))
        let diff = Math.atan2(-dx, -dz) - e.yaw
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        e.yaw += diff * Math.min(1, dt * 7)
        e.root.position.set(e.x, 0, e.z)
        e.root.rotation.y = e.yaw
        animateEnemy(e, dt, moved, toPlayer)
        continue
      }
      if (e.stun > 0) {
        e.vel.copy(e.stumble ?? e.vel.set(0, 0, 0))
        if (e.push) e.vel.add(e.push)
        e.stun -= dt
        cancelEnemyAttack(e)
        // Haltung gebrochen: nach dem Taumeln wieder gefasst
        if (e.stun <= 0 && e.broken) {
          e.broken = false
          e.posture = e.postureMax * 0.6
        }
        animateEnemy(e, dt, 0, toPlayer)
        continue
      }
      const legs = legCount(e)
      const speed = def.speed * (legs === 2 ? 1 : legs === 1 ? 0.36 : 0.24)
      const reach = def.reach + PLAYER.radius
      // Schlächter Phase 2 (unter 50 %): Wutschrei, danach schneller und neue Kombo
      if (def.boss && !e.pat.phase2 && e.hp < e.maxHp * 0.5 && !e.atk) {
        e.pat.phase2 = true
        startEnemyAttack(e, 'roar')
      }
      if (e.atk) {
        updateEnemyAttack(e, dt, dx, dz, dist, toPlayer, legs)
        continue
      }
      // Gegenwehr nach mehreren Treffern: sofort, mit Hyper-Armor (combat.js COMBAT.counter)
      const counterId = PATTERNS[e.type]?.counter
      if (counterId && e.counterAt != null && time - e.counterAt < COMBAT.counter.expire && dist < ATTACKS[e.type][counterId].reach) {
        e.counterAt = null
        e.hitLog = []
        startEnemyAttack(e, counterId)
        updateEnemyAttack(e, dt, dx, dz, dist, toPlayer, legs)
        continue
      }
      e.lull -= dt
      // Antwort auf einen geblockten Schlag: kommt nach GUARD_RULES.answer, egal was du tust
      const answering = e.answerAt != null && time >= e.answerAt
      if (e.answerAt != null && time - e.answerAt > 1.5) e.answerAt = null
      // Nicht in deinen Hieb hinein: solange deine Waffe ausholt oder fliegt, halten sie Deckung (ihr Moment ist deine Erholung)
      const intoSwing = !answering && e.guardUp && dist < (meleeWeapon().range ?? 2.7) + 0.8 && (melee.phase === 'windup' || melee.phase === 'charge' || melee.phase === 'strike')
      if ((e.lull <= 0 || answering) && !intoSwing && sees && !(def.ranged && e.parts.head.severed)) {
        // Angriffswahl per Bewertung (combat.js AI): Abstand, Abklingzeit, Wiederholung, Lage des Spielers
        let side = Math.atan2(dx, dz) - e.yaw
        side = Math.abs(Math.atan2(Math.sin(side), Math.cos(side)))
        const id = chooseAttack(e.type, e.pat, { dist, angle: side, phase2: !!e.pat.phase2, vulnerable: playerVulnerable(), guardFor: guard.active ? time - guard.start : 0, blocked: e.blockedStreak ?? 0, now: time })
        if (id) {
          if (answering) e.answerAt = null
          startEnemyAttack(e, id)
          if (answering) e.atk.answer = true
          updateEnemyAttack(e, dt, dx, dz, dist, toPlayer, legs)
          continue
        }
      }
      let tx = player.x
      let tz = player.z
      if (!sees) {
        const cx = Math.floor(e.x / TILE)
        const cz = Math.floor(e.z / TILE)
        const here = flow[cz * dungeon.w + cx]
        let bestV = here >= 0 ? here : Infinity
        for (const [ox, oz] of NEIGH) {
          const nx = cx + ox
          const nz = cz + oz
          if (isWall(dungeon, nx, nz)) continue
          if (ox && oz && (isWall(dungeon, cx + ox, cz) || isWall(dungeon, cx, cz + oz))) continue
          const v = flow[nz * dungeon.w + nx]
          if (v >= 0 && v < bestV) {
            bestV = v
            tx = (nx + 0.5) * TILE
            tz = (nz + 0.5) * TILE
          }
        }
      }
      let mx = tx - e.x
      let mz = tz - e.z
      const ml = Math.hypot(mx, mz)
      const ox = e.x
      const oz = e.z
      const keepAway = def.ranged && sees && dist < def.keepDistance && dist > reach
      if (ml > 0.05 && dist > reach * 0.8 && !keepAway) {
        mx /= ml
        mz /= ml
        ;[e.x, e.z] = moveWithProps(e.x, e.z, e.x + mx * speed * dt, e.z + mz * speed * dt, e.radius * 0.8)
      } else if (keepAway && dist < (ATTACKS[e.type].spit?.min ?? 0) + 0.3 && dist > 0.05) {
        // zu nah zum Spucken, zu weit für den Abwehrschlag: zurückweichen, bis wieder Platz zum Spucken ist
        ;[e.x, e.z] = moveWithProps(e.x, e.z, e.x - (dx / dist) * speed * 0.7 * dt, e.z - (dz / dist) * speed * 0.7 * dt, e.radius * 0.8)
      }
      for (const o of enemies) {
        if (o === e || !o.alive || o.removed) continue
        const sx = e.x - o.x
        const sz = e.z - o.z
        const d = Math.hypot(sx, sz)
        const min = (e.radius + o.radius) * 0.9
        if (d > 0.001 && d < min) {
          const push = ((min - d) / d) * 0.5
          ;[e.x, e.z] = moveCircle(dungeon, e.x, e.z, e.x + sx * push, e.z + sz * push, e.radius * 0.8)
        }
      }
      const moved = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 1e-4)
      e.vel.set((e.x - ox) / Math.max(dt, 1e-4), 0, (e.z - oz) / Math.max(dt, 1e-4))
      if (e.stumble) e.vel.add(e.stumble)
      const faceYaw = sees || moved < 0.2 ? Math.atan2(dx, dz) : Math.atan2(mx, mz)
      let diff = faceYaw - e.yaw
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      e.yaw += diff * Math.min(1, dt * 7)
      e.root.position.set(e.x, 0, e.z)
      e.root.rotation.y = e.yaw
      animateEnemy(e, dt, moved, toPlayer)
      if (e.glow?.visible) e.glow.visible = false
      if (growlBudget <= 0 && dist < 14 && Math.random() < dt * 0.25) {
        audio.growl(Math.sin(Math.atan2(dx, dz) - player.yaw), def.boss ? 0.6 : 1 / def.scale)
        growlBudget = 1.2
      }
    }
    return bossInfo
  }

  /** Spieler gerade wehrlos? Dann bevorzugen Gegner ihre Strafangriffe (combat.js AI) */
  function playerVulnerable() {
    return player.drinkT >= 0 || player.stunT > 0 || player.stamina < 15 || (melee.phase === 'recover' && !melee.connected)
  }

  /** ein laufender Angriff: Nachdrehen, Vorstoß, Treffer zur festen Zeit, Erholung */
  function updateEnemyAttack(e, dt, dx, dz, dist, toPlayer, legs) {
    const a = e.atk
    const before = e.atkT
    // Angriffsuhr: steht am Scheitel still, solange ein verzögerter Schlag hängt
    e.atkT = advanceAttack(e.atkT, dt, e.atkDelay)
    const holding = !!e.atkDelay?.holding
    const t = e.atkT
    // bis track dreht sich der Gegner noch zum Spieler, danach ist die Richtung fest; beim Hängen verfolgt er dich
    if (t <= a.track || holding) {
      let diff = Math.atan2(dx, dz) - e.yaw
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      e.yaw += diff * Math.min(1, dt * COMBAT.enemyTrack.turn)
    }
    const ox = e.x
    const oz = e.z
    // vor dem Spieler stoppen statt durch ihn hindurch (sonst landet der Gegner hinter ihm)
    const stopBefore = (step) => {
      const pdx = player.x - e.x
      const pdz = player.z - e.z
      const along = pdx * Math.sin(e.yaw) + pdz * Math.cos(e.yaw)
      const across = Math.abs(pdx * Math.cos(e.yaw) - pdz * Math.sin(e.yaw))
      const minD = e.radius + PLAYER.radius + 0.25
      return along > 0 && across < minD + 0.3 ? Math.min(step, Math.max(0, along - minD)) : step
    }
    // Nachrücken beim Ausholen: wer nur rückwärts läuft, wird trotzdem erreicht
    // weicht der Spieler zurück, rückt der Gegner weiter nach (bis COMBAT.enemyTrack.chase-fach)
    const nextSwing = a.hits.find((h, i) => !e.atkDone.has(i) && t < h.t && !h.projectile)
    const gap = nextSwing ? dist - (nextSwing.range + PLAYER.radius) * 0.75 : 0
    const stepLeft = (a.steps ?? []).filter((st) => t < st.to).reduce((sum, st) => sum + st.dist * (st.to - Math.max(t, st.from)) / (st.to - st.from), 0)
    const chase = stepLeft > 0.05 ? Math.min(COMBAT.enemyTrack.chase, Math.max(1, gap / stepLeft)) : 1
    for (const st of a.steps ?? []) {
      if (!(t > st.from && before < st.to)) continue
      const k = (Math.min(t, st.to) - Math.max(before, st.from)) / (st.to - st.from)
      const step = stopBefore(st.dist * k * (legs < 2 ? 0.4 : 1) * chase)
      if (step > 0.001) [e.x, e.z] = moveWithProps(e.x, e.z, e.x + Math.sin(e.yaw) * step, e.z + Math.cos(e.yaw) * step, e.radius * 0.8)
    }
    if (a.lunge && t > a.lunge.from && before < a.lunge.to) {
      const k = (Math.min(t, a.lunge.to) - Math.max(before, a.lunge.from)) / (a.lunge.to - a.lunge.from)
      const step = stopBefore(a.lunge.dist * k)
      // Sprungbogen: Körper hebt ab, die Füße planen nach der Landung neu (kein Nachrutschen)
      if (a.lunge.hop) {
        const p = Math.min(1, Math.max(0, (t - a.lunge.from) / (a.lunge.to - a.lunge.from)))
        e.hopY = Math.sin(Math.PI * p) * a.lunge.hop * e.def.scale
        e.feet = null
        if (t >= a.lunge.to) e.hopY = 0
      }
      const nx = e.x + Math.sin(e.yaw) * step
      const nz = e.z + Math.cos(e.yaw) * step
      ;[e.x, e.z] = moveWithProps(e.x, e.z, nx, nz, e.radius * 0.8)
      // Ansturm gegen die Wand: prallt ab und taumelt lange (großes Bestrafungsfenster)
      if (a.id === 'charge' && Math.hypot(e.x - nx, e.z - nz) > step * 0.6 && step > 0.02) {
        audio.impact('blunt', 2, false)
        shake = Math.max(shake, 0.3)
        endEnemyAttack(e)
        e.stun = 1.6
        e.root.position.set(e.x, 0, e.z)
        animateEnemy(e, dt, 0, toPlayer)
        return
      }
    }
    // Treffer
    const arms = armCount(e)
    const dmgMul = (e.dmgMul ?? 1) * (arms || a.hits.every((h) => h.projectile) ? 1 : 0.5) * (legs < 2 ? 0.7 : 1)
    for (let i = 0; i < a.hits.length && e.atk; i++) {
      const h = a.hits[i]
      if (e.atkDone.has(i)) continue
      const live = h.until != null ? t >= h.t && before <= h.until : before < h.t && t >= h.t
      if (!live) continue
      if (h.projectile) {
        e.atkDone.add(i)
        for (const sp of h.projectile.spread) spit(e, { atk: a, hit: h, speed: h.projectile.speed, angle: sp, dmgMul })
      } else if (inHitCone(e, h)) {
        e.atkDone.add(i)
        enemyHitsPlayer(e, a, h, e.x, e.z, dmgMul)
        if (h.cone >= 360) {
          shake = Math.max(shake, 0.35)
          blood.mist(tmpV.set(e.x, 0.2, e.z), up, 1.2)
        }
      } else if (h.until == null || t > h.until) {
        e.atkDone.add(i)
        if (h.cone >= 360) shake = Math.max(shake, 0.25)
      }
    }
    if (!e.atk) return
    // Pose; Augen glühen rot vor unblockbaren Treffern und golden im Parier-Fenster
    const pose = attackPose(a, t, e.atkDelay)
    e.atkPose = pose
    const nextHit = a.hits.find((h, i) => !e.atkDone.has(i) && t < h.t)
    const parryNow = !holding && !!nextHit && isParryable(a, nextHit) && nextHit.t - t <= COMBAT.parry.window * COMBAT.windowScale
    setTelegraph(e, pose.danger || parryNow, parryNow ? 1 : pose.wind, parryNow)
    if (pose.danger) {
      const idx = a.hits.findIndex((h) => t < h.t)
      if (idx >= 0 && !e.atkWarned.has(idx)) {
        e.atkWarned.add(idx)
        audio.warn()
      }
    }
    if (t >= a.end) endEnemyAttack(e)
    const moved = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 1e-4)
    e.vel.set((e.x - ox) / Math.max(dt, 1e-4), 0, (e.z - oz) / Math.max(dt, 1e-4))
    e.root.position.set(e.x, e.hopY ?? 0, e.z)
    e.root.rotation.y = e.yaw
    animateEnemy(e, dt, moved, toPlayer)
  }

  // ---------- Parier-Marker ----------
  // Ring ums Fadenkreuz für den nächsten Treffer, der dich erreichen kann: läuft bis zum Treffer zusammen, im
  // Parier-Fenster golden; rot bei unblockbaren Angriffen (ausweichen), weiß bei nur blockbaren (Spucke, Ansturm).
  // Ein Pfeil zeigt die Richtung des Angreifers. Wird jedes Frame über CSS-Variablen gesetzt (wie das Fadenkreuz).
  const PM_LEAD = 0.9
  function incomingThreat() {
    let best = null
    const ws = Math.max(0.2, items.worldScale)
    for (const e of enemies) {
      if (!e.alive || e.removed || !e.atk || e.atkDelay?.holding) continue // hängt am Scheitel: kein Zeitring
      const a = e.atk
      const i = a.hits.findIndex((h, k) => !e.atkDone.has(k) && e.atkT < h.t)
      if (i < 0) continue
      const h = a.hits[i]
      const dx = player.x - e.x
      const dz = player.z - e.z
      const d = Math.hypot(dx, dz)
      let tt = (h.t - e.atkT) / ws
      if (h.projectile) tt += Math.max(0, d - 0.5) / h.projectile.speed / ws
      else {
        const lungeReach = (a.lunge ? a.lunge.dist : 0) + (a.steps ?? []).reduce((s, st) => s + (st.from >= e.atkT || st.to > e.atkT ? st.dist : 0), 0)
        if (d > h.range + PLAYER.radius + lungeReach + 1.2) continue
        if (h.cone < 360 && d > 0.3 && (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d < Math.cos(Math.min(Math.PI, ((h.cone / 2 + 25) * Math.PI) / 180))) continue
      }
      if (tt > PM_LEAD || (best && tt >= best.tt)) continue
      best = { tt, kind: isUnblockable(a, h) ? 'danger' : isParryable(a, h) ? 'parry' : 'block', x: e.x, z: e.z }
    }
    // Geschosse im Flug
    for (const p of projectiles) {
      if (p.dodged || !p.atk) continue
      const pos = p.mesh.position
      const dx = player.x - pos.x
      const dz = player.z - pos.z
      const d = Math.hypot(dx, dz)
      const sp = Math.hypot(p.vel.x, p.vel.z) || 1
      if ((dx * p.vel.x + dz * p.vel.z) / (d * sp) < 0.9) continue
      const tt = d / sp
      if (tt <= PM_LEAD && (!best || tt < best.tt)) best = { tt, kind: 'block', x: pos.x, z: pos.z }
    }
    return best
  }
  function updateParryMark() {
    if (!aimEl) return
    const th = mode === 'play' ? incomingThreat() : null
    if (!th) {
      if (aimEl.dataset.pm) {
        aimEl.dataset.pm = ''
        aimEl.style.setProperty('--pm-on', '0')
      }
      return
    }
    const win = th.kind === 'parry' ? COMBAT.parry.window * COMBAT.windowScale : th.kind === 'danger' ? (COMBAT.dodge.iEnd - COMBAT.dodge.iStart) * 0.8 : 0.25
    aimEl.dataset.pm = th.kind
    aimEl.style.setProperty('--pm-on', '1')
    aimEl.style.setProperty('--pm-k', (1 - Math.min(1, th.tt / PM_LEAD)).toFixed(3))
    aimEl.style.setProperty('--pm-win', th.tt <= win ? '1' : '0')
    const ang = Math.atan2(th.x - player.x, th.z - player.z)
    aimEl.style.setProperty('--pm-ang', `${(-(ang - (player.yaw + Math.PI))).toFixed(3)}rad`)
  }

  // Galle des Spuckers
  const bileGeo = new THREE.IcosahedronGeometry(0.1, 1)
  const bileMat = new THREE.MeshStandardMaterial({ color: 0x8aff3a, emissive: 0x4aa010, emissiveIntensity: 2, roughness: 0.15 })
  function spit(e, { atk, hit, speed = 10, angle = 0, dmgMul = 1 }) {
    const head = e.parts.head
    if (head.severed) return
    head.pivot.getWorldPosition(tmpV)
    tmpV.y += 0.15 * e.def.scale
    // auf die Stelle zielen, an der der Spieler beim Ausholen war (kein Vorhalten: seitlich ausweichen hilft)
    const target = new THREE.Vector3(player.x, 1.3 - slideBlend * 0.75, player.z)
    const v = target.sub(tmpV).normalize().applyAxisAngle(up, angle).multiplyScalar(speed)
    const mesh = new THREE.Mesh(bileGeo, bileMat)
    mesh.position.copy(tmpV)
    scene.add(mesh)
    projectiles.push({ mesh, vel: v, life: 3, from: e, atk, hit, dmgMul })
    audio.spit()
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i]
      p.life -= dt
      p.mesh.position.addScaledVector(p.vel, dt)
      p.mesh.rotation.x += dt * 10
      const pos = p.mesh.position
      let done = p.life <= 0
      if (!p.dodged && Math.hypot(pos.x - player.x, pos.z - player.z) < 0.5 && pos.y > 0.2 && pos.y < 2 - slideBlend * 0.75) {
        const r = enemyHitsPlayer(p.from, p.atk, p.hit, pos.x - p.vel.x * 0.05, pos.z - p.vel.z * 0.05, p.dmgMul)
        if (r === 'dodge') p.dodged = true
        else done = true
      } else if (pos.y <= 0.05 || pos.y >= WALL_H || isWall(dungeon, Math.floor(pos.x / TILE), Math.floor(pos.z / TILE))) done = true
      if (done) {
        p.mesh.removeFromParent()
        projectiles.splice(i, 1)
      }
    }
  }

  function updatePickups(dt) {
    for (const c of crates) {
      if (c.taken) continue
      c.mesh.rotation.y += dt * 1.5
      c.mesh.position.y = 0.4 + Math.sin(time * 3 + c.x) * 0.06
      if (Math.hypot(c.x - player.x, c.z - player.z) > 1.1) continue
      if (c.type === 'health') {
        // Health-Kiste: eine Ladung für die Blutphiole; ist sie voll, heilt die Kiste direkt (Fresslust: nur direkt, halb)
        const f = player.flask
        if (items.crateHealMul >= 1 && f.charges < f.max) {
          f.charges++
          addFeed('+1 BLUTPHIOLE', '#ff4a5a')
        } else {
          if (player.hp >= player.maxHp) continue
          const heal = Math.round(PICKUPS.health.amount * items.crateHealMul)
          player.hp = Math.min(player.maxHp, player.hp + heal)
          addFeed(`+${heal} LEBEN`, '#5aff7a')
        }
      } else if (c.type === 'nailgun') {
        weapon.owned.add('nailgun')
        weapon.ammo.nails = Math.min(AMMO_MAX.nails, weapon.ammo.nails + 40)
        say('NAGLER GEFUNDEN – TASTE 3', 3)
      } else {
        const key = c.type
        if (key === 'nails' && !weapon.owned.has('nailgun')) continue
        if (weapon.ammo[key] >= AMMO_MAX[key]) continue
        const amount = Math.round(PICKUPS[key].amount * items.crateAmmoMul)
        weapon.ammo[key] = Math.min(AMMO_MAX[key], weapon.ammo[key] + amount)
        addFeed(`+${amount} ${key === 'shells' ? 'PATRONEN' : 'NÄGEL'}`, '#ffd84a')
      }
      c.taken = true
      c.mesh.removeFromParent()
      audio.pickup()
    }
    crates = crates.filter((c) => !c.taken)
    for (let i = globs.length - 1; i >= 0; i--) {
      const g = globs[i]
      g.age += dt
      const m = g.mesh
      const dx = player.x - m.position.x
      const dz = player.z - m.position.z
      const d = Math.hypot(dx, dz)
      const wantsGlob = player.flask.charges < player.flask.max
      if (g.age > 0.4 && d < items.globRadius && wantsGlob) {
        g.vel.x += (dx / d) * 40 * dt
        g.vel.z += (dz / d) * 40 * dt
        g.vel.y += (1.1 - m.position.y) * 10 * dt
      }
      g.vel.y -= 14 * dt
      g.vel.multiplyScalar(1 - dt * 1.5)
      const [nx, nz] = moveCircle(dungeon, m.position.x, m.position.z, m.position.x + g.vel.x * dt, m.position.z + g.vel.z * dt, 0.1)
      m.position.x = nx
      m.position.z = nz
      m.position.y += g.vel.y * dt
      if (m.position.y < 0.1) {
        m.position.y = 0.1
        g.vel.y = Math.abs(g.vel.y) * 0.3
      }
      m.rotation.y += dt * 4
      if (d < 0.7 && g.age > 0.3 && wantsGlob) {
        // Globs heilen nicht mehr direkt, sie füllen die Blutphiole
        addFlaskFill(items.globMul / COMBAT.flask.globs)
        audio.glob()
        m.removeFromParent()
        globs.splice(i, 1)
      } else if (g.age > 25) {
        m.removeFromParent()
        globs.splice(i, 1)
      }
    }
  }

  // ---------- Licht ----------
  let muzzleT = 0
  function updateLights(dt) {
    if (!world) return
    lightTimer -= dt
    const torches = world.flames.filter((f) => f.kind === 'torch')
    if (lightTimer <= 0) {
      lightTimer = 0.2
      const byDist = (a, b) => (a.x - player.x) ** 2 + (a.z - player.z) ** 2 - ((b.x - player.x) ** 2 + (b.z - player.z) ** 2)
      const sorted = [...torches].sort(byDist)
      torchLights.forEach((l, i) => {
        l.userData.f = sorted[i] ?? null
        if (sorted[i]) l.position.set(sorted[i].x, sorted[i].y + 0.05, sorted[i].z)
      })
      fogLights = [...world.flames].sort(byDist).slice(0, 7)
    }
    for (const l of torchLights) {
      const f = l.userData.f
      l.intensity = f ? 20 + Math.sin(time * 11 + f.phase) * 2 + Math.sin(time * 23 + f.phase * 3) * 1.5 : 0
      if (f) l.position.y = f.y + 0.05 + Math.sin(time * 7 + f.phase) * 0.02
    }
    lantern.position.set(player.x, 2.6, player.z)
    if (lightTimer === 0.2) world.updateLod(player.x, player.z)
    world.exit.update(dt, time)
    exitLight.intensity = world.exit.open ? 28 + Math.sin(time * 5) * 8 : 3
    muzzleT = Math.max(0, muzzleT - dt)
    muzzleLight.intensity = muzzleT > 0 ? 90 : 0
    if (muzzleT > 0) muzzleLight.position.copy(camera.position).addScaledVector(forward(), 0.8)
    // Waffe wird vom nächsten Licht gefärbt
    const near = torchLights[0].userData.f
    if (near) {
      const d = Math.hypot(near.x - player.x, near.z - player.z)
      viewmodel.setLight(torchLights[0].color, Math.max(0, 1 - d / 9))
    }
  }

  const fogLightList = []
  const flameColor = new THREE.Color(1.0, 0.45, 0.14)
  const candleColor = new THREE.Color(1.0, 0.6, 0.25)
  const exitColor = new THREE.Color(1.0, 0.08, 0.03)
  const muzzleColor = new THREE.Color(1.0, 0.75, 0.4)
  function collectFogLights() {
    fogLightList.length = 0
    for (const f of fogLights) {
      const torch = f.kind === 'torch'
      fogLightList.push({ position: f, color: torch ? flameColor : candleColor, intensity: (torch ? 1.3 : 0.25) * (0.9 + Math.sin(time * 11 + f.phase) * 0.1), range: torch ? 7 : 2.5, halo: torch ? 1 : 0.4 })
    }
    if (world) {
      fogLightList.push({ position: { x: world.exit.x, y: 1.2, z: world.exit.z }, color: exitColor, intensity: world.exit.open ? 1.6 : 0.2, range: 6, halo: 0 })
    }
    if (muzzleT > 0) fogLightList.unshift({ position: muzzleLight.position, color: muzzleColor, intensity: 3, range: 6, halo: 0 })
    return fogLightList
  }

  // Belichtungsautomatik der Bodycam: misst grob das Licht an der Kamera und regelt träge nach – an Fackeln und beim
  // Mündungsfeuer ist das Bild kurz überbelichtet, im Dunkeln dauert es, bis das Bild wieder hell genug ist
  function updateExposure(lights, rawDt) {
    let b = 0
    for (const l of lights) {
      const dx = l.position.x - camera.position.x
      const dy = l.position.y - camera.position.y
      const dz = l.position.z - camera.position.z
      const d2 = dx * dx + dy * dy + dz * dz
      const r2 = l.range * l.range
      if (d2 < r2) b += (l.intensity * (1 - d2 / r2) ** 2) / (1 + d2 * 0.35)
    }
    const k = 1 - Math.exp(-rawDt * (b > bodycam.adapt ? 1.8 : 0.9))
    bodycam.adapt += (b - bodycam.adapt) * k
    bodycam.exposure = THREE.MathUtils.clamp(((b + 0.35) / (bodycam.adapt + 0.35)) ** 0.4, 0.8, 1.5)
  }

  // Fadenkreuz zeigt das echte Ziel (Waffe), nicht die Bildmitte der nachziehenden Kopfkamera – inkl. Objektiv
  const aimV = new THREE.Vector3()
  const tmpAim = new THREE.Vector3()
  let aimEl = null
  function updateAimMark() {
    aimEl ??= canvas.parentElement
    if (!aimEl) return
    camera.updateMatrixWorld()
    aimV.copy(camera.position).add(forward(0, 0, tmpAim)).project(camera)
    const sx = aimV.x * 0.5
    const sy = aimV.y * 0.5
    // Objektiv umkehren: Ausgabepunkt u mit lens(u) = s (Fixpunkt-Iteration)
    const asp = camera.aspect
    let ux = sx
    let uy = sy
    for (let i = 0; i < 4; i++) {
      const r2 = (ux * ux * asp * asp + uy * uy) / (0.25 * (asp * asp + 1))
      const f = (1 + LENS * r2) / (1 + LENS)
      ux = sx / f
      uy = sy / f
    }
    aimEl.style.setProperty('--aim-x', (ux * aimEl.clientWidth).toFixed(1) + 'px')
    aimEl.style.setProperty('--aim-y', (-uy * aimEl.clientHeight).toFixed(1) + 'px')
  }

  // ---------- Schleife ----------
  let raf = 0
  let last = performance.now()
  let slowFrames = 0

  function frame(now) {
    raf = requestAnimationFrame(frame)
    const rawDt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (mode === 'loading') return
    // Hitstop friert die Welt beim Einschlag ein, Kills mit Nahkampf laufen kurz in Zeitlupe
    const dt = rawDt * (hitstop > 0 ? 0.03 : slowmo > 0 ? 0.38 : 1)
    hitstop = Math.max(0, hitstop - rawDt)
    slowmo = Math.max(0, slowmo - rawDt)
    updateCamFx(rawDt)
    time += dt
    sharedUniforms.uTime.value = time

    if (mode === 'play') {
      run.time += dt
      if (reloadRemaining > 0) {
        reloadRemaining = Math.max(0, reloadRemaining - dt)
        const w = currentWeapon()
        if (!reloadRemaining && w.ammo) loaded[w.id] = Math.min(capacity[w.id], weapon.ammo[w.ammo])
      }
      // Analytic spring, so camera climb and aim recover identically at low frame rates.
      const impulse = kickVelocity + 13 * kick
      const decay = Math.exp(-13 * dt)
      kick = (kick + impulse * dt) * decay
      kickVelocity = (kickVelocity - 13 * impulse * dt) * decay
      updatePlayer(dt)
      if (firing) fire()
      // Zeitgerinnsel: die Welt wird zäh, der Spieler bleibt schnell
      const edt = dt * items.worldScale
      hudBoss = updateEnemies(edt)
      updateProjectiles(edt)
      updatePickups(dt)
      updateMelee(dt)
      updateSparks(dt)
      items.update(dt, rawDt)
      runLog?.tick(dt)
      if (mode === 'play' && world?.exit.open && Math.hypot(world.exit.x - player.x, world.exit.z - player.z) < 1.0) {
        items.onFloorLeave()
        runLog?.floorEnd({ hp: player.hp, maxHp: player.maxHp, exit: true })
        mode = 'fade'
        fadeT = 0
        fadeLoaded = false
        audio.portal()
        run.score += SCORE.floor * run.floor
        addFeed(`EBENE GESCHAFFT +${SCORE.floor * run.floor}`, '#ff8a3a')
      }
    } else if (mode === 'fade') {
      fadeT += dt / 1.4
      if (fadeT >= 0.5 && !fadeLoaded) {
        fadeLoaded = true
        run.floor++
        loadFloor(run.floor)
      }
      if (fadeT >= 1) mode = 'play'
    } else if (mode === 'dead') {
      deathT += dt
      updateEnemies(dt)
    } else if (mode === 'title') {
      player.yaw += dt * 0.12
      updateEnemies(0)
    }

    if (mode !== 'paused') {
      scene.updateMatrixWorld()
      // Stoff: Kugeln an den Oberschenkeln der Figuren, Lumpen weit weg schlafen
      for (const e of enemies) {
        if (e.removed) continue
        const far = Math.hypot(e.x - player.x, e.z - player.z) > 18
        for (const r of e.rags) {
          if (!r.anchor) continue
          r.asleep = far
          r.spheres.length = 0
          for (const n of ['legUL', 'legUR']) {
            const p = e.parts[n]
            if (p.severed) continue
            p.pivot.localToWorld(tmpV.set(0, -0.2 * e.def.scale, 0))
            r.spheres.push({ x: tmpV.x, y: tmpV.y, z: tmpV.z, r: 0.1 * e.def.scale })
          }
        }
      }
      physics.step(dt)
      fragments.update(dt, dungeon)
      pieces.update(dt)
      cloth.update(dt, time)
      blood.update(dt, time)
      updateLights(dt)
      life.update(dt, time, player, torchLights.map((l) => (l.userData.f ? l : null)).filter(Boolean))
    }

    // Kamera
    const motionDt = mode === 'paused' ? 0 : dt
    shake = Math.max(0, shake - motionDt * 1.6)
    impactTime += motionDt
    hurtFlash = Math.max(0, hurtFlash - dt * 1.8)
    const speed = mode === 'play' || mode === 'paused' ? travelSpeed : 0
    const ease = 1 - Math.exp(-motionDt * 12)
    slideBlend += ((slideTime > 0 ? 1 : 0) - slideBlend) * ease
    const running = sprinting && speed > 1 && slideTime <= 0 && time >= weapon.nextFire && !viewmodel.switching && reloadRemaining <= 0
    // weich in den Sprint hinein (kein Ruck beim Anlaufen), zügig wieder heraus
    sprintBlend = THREE.MathUtils.damp(sprintBlend, running ? 1 : 0, running ? 3.5 : 9, motionDt)
    const turnRate = lookDX / Math.max(dt, 0.001)
    // Körper-Rig: Beschleunigung nach vorn/zur Seite aus der Geschwindigkeit, dann Kopfbewegung
    const fwdV = -(player.vx * Math.sin(player.yaw) + player.vz * Math.cos(player.yaw))
    const latV = player.vx * Math.cos(player.yaw) - player.vz * Math.sin(player.yaw)
    if (motionDt > 0) {
      const k = Math.min(1, motionDt * 8)
      rigAcc.f += ((fwdV - rigAcc.pf) / motionDt - rigAcc.f) * k
      rigAcc.l += ((latV - rigAcc.pl) / motionDt - rigAcc.l) * k
      rigAcc.pf = fwdV
      rigAcc.pl = latV
      const grounded = (mode === 'play' || mode === 'paused' || mode === 'fade') && slideTime <= 0 && player.dashT <= 0
      head = bodyRig.update(motionDt, { speed: grounded ? speed : 0, accel: rigAcc.f, lateral: rigAcc.l, turn: turnRate * 0.0024, sprint: sprintBlend, grounded })
    }
    // Schrittphase und Gangstärke auch für die Ego-Waffe (Wippen im selben Takt wie der Kopf)
    stride = head.phase
    gait = head.gait * (0.4 + 0.6 * Math.min(1, speed / PLAYER.speed))
    updateTorso(rawDt)
    const tw = torso
    // nur noch Atmen und kurzes Zittern bei Stößen (Jolt) – das Laufen kommt aus dem Körper-Rig
    const tt = time
    const hand = mode === 'play' || mode === 'paused' ? 0.0022 + 0.012 * slideBlend : 0.003
    const rate = 0.9
    const fast = bodycam.jolt * 0.04
    const bcPitch = fbm(tt * rate, 11) * hand + vnoise(tt * 27 + 5) * fast + bodycam.lagPitch.x
    const bcYaw = fbm(tt * rate * 0.8, 37) * hand * 0.9 + vnoise(tt * 23 + 61) * fast * 0.8 + bodycam.lagYaw.x
    const bcRoll = fbm(tt * rate * 0.7, 83) * hand * 1.5 + vnoise(tt * 19 + 97) * fast * 1.3 - bodycam.lagYaw.x * 0.4
    // Kopf: Augenhöhe + Wippen/Schwanken des Körpers; beim Schlag arbeitet der Rumpf (torso) mit
    let eye = PLAYER.eye - HEAD_DROP - slideBlend * 0.72 + head.y - tw.drop.x
    let roll = head.roll + slideBlend * 0.035 + tw.roll.x + camFx.roll.x * 0.2 + bcRoll
    const side = head.x + tw.side.x
    const pitchBob = head.pitch
    // Ausfallschritt nur, soweit vor dem Kopf Platz ist
    const room = castRay(dungeon, player.x, player.z, -Math.sin(player.yaw), -Math.cos(player.yaw), 1.2) - 0.32 - HEAD_FWD
    const lunge = Math.min(tw.fwd.x + head.z, Math.max(0, room)) + HEAD_FWD
    if (mode === 'dead') {
      const k = Math.min(1, deathT * 1.6)
      eye = PLAYER.eye - k * k * 1.35
      roll = k * 0.6
    }
    const fx = -Math.sin(player.yaw)
    const fz = -Math.cos(player.yaw)
    camera.position.set(player.x + Math.cos(player.yaw) * side + fx * lunge + Math.sin(impactTime * 38) * shake * 0.036, eye + Math.sin(impactTime * 51) * shake * 0.044, player.z - Math.sin(player.yaw) * side + fz * lunge)
    camera.rotation.set(player.pitch + kick + pitchBob + tw.pitch.x + camFx.pitch.x * 0.2 + bcPitch + shake * 0.035 * Math.cos(impactTime * 47), player.yaw + head.yaw + tw.yaw.x + camFx.yaw.x * 0.16 + bcYaw, roll)
    if (debugCam) {
      camera.position.copy(debugCam.pos())
      camera.lookAt(debugCam.target())
    }
    // Rolling Shutter aus der tatsächlichen Drehgeschwindigkeit der Kamera (auch der Rumpfdrehung beim Schlag)
    if (rawDt > 0) {
      let dy = camera.rotation.y - bodycam.lastYaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      const dp = camera.rotation.x - bodycam.lastPitch
      shutter.x = THREE.MathUtils.clamp((-dy / rawDt) * 0.0085, -0.045, 0.045)
      shutter.y = THREE.MathUtils.clamp((dp / rawDt) * 0.0085, -0.03, 0.03)
    }
    bodycam.lastYaw = camera.rotation.y
    bodycam.lastPitch = camera.rotation.x
    // FOV: Schlag reißt das Bild auf, Treffer zieht zusammen, Aufladen verengt den Blick
    const fov = RENDER_FOV + camFx.fov.x * 0.05 - melee.charge * 5
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }

    // Probe from the neutral grip so folding the model cannot clear its own wall test.
    const reach = currentWeapon().melee ? 1.15 + 0.12 * (currentWeapon().weight ?? 1) : weapon.cur === 1 ? 1.35 : 0.96
    const horizontal = Math.max(0.3, Math.cos(player.pitch))
    const probe = (off, len) => castRay(dungeon, player.x + 0.15 * Math.cos(player.yaw), player.z - 0.15 * Math.sin(player.yaw), -Math.sin(player.yaw + off), -Math.cos(player.yaw + off), len * horizontal) / horizontal
    const clearance = Math.min(probe(0, reach), probe(-0.55, reach * 0.8) / 0.8)
    const tuck = firing || melee.phase !== 'idle' || reloadRemaining > 0 || time < weapon.nextFire ? 0 : 1 - THREE.MathUtils.smoothstep(clearance, 0.34, reach)
    viewmodel.update(motionDt, { lookDX, lookDY, speed, firing, sprint: sprintBlend, slide: slideBlend, stride, gait, tuck, melee: meleeView(), lead: { yaw: -bodycam.lagYaw.x, pitch: -bodycam.lagPitch.x }, guard: guard.active && mode === 'play', realDt: mode === 'paused' ? 0 : rawDt })
    viewmodel.scene.visible = mode === 'play' || mode === 'fade' || mode === 'paused'
    lookDX = 0
    lookDY = 0

    const lights = collectFogLights()
    updateExposure(lights, rawDt)
    updateAimMark()
    updateParryMark()
    post.update(time, lights, { windows: world?.nearbyWindows, hurt: hurtFlash, lowHp: mode === 'play' && player.hp < Math.min(30, player.maxHp * 0.3) ? 1 : 0, death: mode === 'dead' ? Math.min(1, deathT) : 0, impact: impactFx, shutter, exposure: bodycam.exposure })
    post.render()

    // dynamische Auflösung
    if (rawDt > 0.024) slowFrames++
    else slowFrames = Math.max(0, slowFrames - 1)
    if (slowFrames > 40 && resScale > 0.55) {
      resScale = Math.max(0.55, resScale - 0.1)
      slowFrames = 0
      resize()
    }

    hudTimer -= rawDt
    if (hudTimer <= 0) emitHud()
  }

  /** Gegner unter dem Fadenkreuz (nicht Boss/Elite, die haben die große Leiste) */
  function hudTarget() {
    if (mode !== 'play') return null
    const fx = -Math.sin(player.yaw)
    const fz = -Math.cos(player.yaw)
    let best = null
    let bestCos = 0.97
    for (const e of enemies) {
      if (!e.alive || e.removed || e.def.boss || e.elite) continue
      const dx = e.x - player.x
      const dz = e.z - player.z
      const d = Math.hypot(dx, dz)
      if (d > 12 || d < 0.1) continue
      const c = (dx * fx + dz * fz) / d
      if (c > bestCos && lineOfSight(dungeon, player.x, player.z, e.x, e.z)) {
        best = e
        bestCos = c
      }
    }
    return best ? { name: best.def.name, hp: Math.max(0, best.hp / best.maxHp), posture: best.posture / best.postureMax, broken: best.broken, guard: Math.ceil(best.guard), guardMax: best.guardMax, guardUp: !!best.guardUp } : null
  }

  function emitHud() {
    hudTimer = 0.07
    if (!run) return
    const w = currentWeapon()
    while (feed.length && feed[feed.length - 1].until < time) feed.pop()
    onHud?.({
      mode,
      hp: Math.ceil(player.hp),
      maxHp: player.maxHp,
      armor: Math.ceil(player.armor),
      inv: items.hud(),
      stats: { damage: stats.damage, speed: stats.speed, range: stats.range, weight: stats.weight, cleave: stats.cleave, move: stats.move, luck: stats.luck, lifesteal: stats.lifesteal },
      floor: run.floor,
      score: run.score,
      kills: run.kills,
      severs: run.severs,
      decaps: run.decaps,
      explodes: run.explodes,
      time: Math.round(run.time),
      left: enemies.filter((e) => e.alive && !e.removed).length,
      need: Math.max(0, Math.ceil(run.totalFloor * EXIT_RATIO) - run.killedFloor),
      exitOpen: !!world?.exit.open,
      weapon: { id: w.id, name: w.name, ammo: w.ammo ? loaded[w.id] : null, reserve: w.ammo ? weapon.ammo[w.ammo] - loaded[w.id] : 0, max: w.ammo ? AMMO_MAX[w.ammo] : null },
      weapons: WEAPONS.map((x) => ({ id: x.id, slot: x.slot, name: x.name, owned: weapon.owned.has(x.id), active: x.id === w.id })),
      feed: feed.map((f) => ({ text: f.text, color: f.color, id: f.id })),
      message: message && message.until > time ? message.text : null,
      hurt: hurtFlash,
      hurtDir: hurtDir && hurtDir.until > time ? hurtDir.angle : null,
      dashReady: player.stamina >= COMBAT.dodge.cost,
      movement: slideTime > 0 ? 'SLIDE' : sprinting ? 'SPRINT' : guard.active ? 'BLOCK' : player.stunT > 0 ? 'WEHRLOS' : '',
      stamina: player.stamina / COMBAT.stamina.max,
      flask: { ...player.flask, drinking: player.drinkT >= 0 },
      guard: guard.active,
      stunned: player.stunT > 0,
      target: hudTarget(),
      charge: melee.phase === 'charge' ? melee.charge : 0,
      meleeId,
      boss: hudBoss,
      fade: mode === 'fade' ? 1 - Math.abs(fadeT - 0.5) * 2 : 0,
      best: best.score,
      bestFloor: best.floor,
      result,
    })
  }

  // ---------- Größe ----------
  function resize() {
    const parent = canvas.parentElement
    const cw = Math.max(1, parent?.clientWidth || canvas.clientWidth || 800)
    const ch = Math.max(1, parent?.clientHeight || canvas.clientHeight || 450)
    renderer.setPixelRatio(resScale)
    renderer.setSize(cw, ch, false)
    post.composer.setPixelRatio(resScale)
    post.setSize(cw, ch)
    camera.aspect = cw / ch
    camera.updateProjectionMatrix()
    viewmodel.camera.aspect = cw / ch
    viewmodel.camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  if (canvas.parentElement) ro.observe(canvas.parentElement)
  resize()

  // ---------- Laden ----------
  let destroyed = false
  ;(async () => {
    onLoading?.(0)
    await preloadWorld((p) => onLoading?.(p * 0.7))
    let i = 0
    for (const type of ['ghoul', 'spitter', 'brute', 'butcher']) {
      enemyTemplate(type)
      onLoading?.(0.7 + (++i / 4) * 0.25)
      await new Promise((r) => setTimeout(r, 0))
    }
    if (destroyed) return
    viewmodel.prepareEnv(renderer)
    newRun()
    loadFloor(1)
    // Shader vorab übersetzen (kein Ruckeln beim ersten Treffer)
    renderer.compile(scene, camera)
    onLoading?.(1)
    mode = 'title'
    emitHud(true)
  })()
  raf = requestAnimationFrame(frame)

  return {
    start() {
      audio.unlock()
      if (mode === 'title') {
        mode = 'play'
        runStarted = true
        say('EBENE 1 – SCHLACHTE DICH DURCH', 2.5)
      } else if (mode === 'paused') mode = 'play'
      emitHud(true)
    },
    restart() {
      if (mode === 'loading') return
      audio.unlock()
      seed = (Math.random() * 1e9) >>> 0
      newRun()
      loadFloor(1)
      mode = 'play'
      runStarted = true
      emitHud(true)
    },
    pause() {
      if (mode === 'play') {
        mode = 'paused'
        firing = false
        setGuard(false)
        keys.clear()
        emitHud(true)
      }
    },
    togglePause() {
      if (mode === 'play') this.pause()
      else if (mode === 'paused') this.start()
    },
    get mode() {
      return mode
    },
    setKey(code, down) {
      if (down) keys.add(code)
      else keys.delete(code)
    },
    look(dx, dy) {
      if (mode !== 'play' && mode !== 'fade') return
      player.yaw -= dx * 0.0024
      player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - dy * 0.0024))
      lookDX += dx
      lookDY += dy
    },
    setFiring(v) {
      if (currentWeapon().melee) {
        firing = false
        if (v) meleePress()
        else meleeRelease()
        return
      }
      firing = v && mode === 'play'
      if (firing) fire()
    },
    /** Nahkampfwaffe aus dem Loadout übernehmen (wirkt sofort im Titel, sonst beim nächsten Run) */
    setLoadout(id) {
      if (!MELEE[id] || (mode !== 'title' && mode !== 'dead')) return
      meleeId = id
      WEAPONS = weaponSet(id)
      weapon.owned.delete(WEAPONS[0].id)
      for (const k of Object.keys(MELEE)) weapon.owned.delete(k)
      weapon.owned.add(id)
      weapon.cur = 0
      weapon.blood = 0
      viewmodel.setMelee(id)
      viewmodel.setWeapon('melee')
      applyStats()
      emitHud(true)
    },
    dash: dodge,
    dodge,
    slide,
    reload,
    setGuard,
    useActive() {
      if (mode === 'play') items.useActive()
    },
    useAmpulle() {
      if (mode === 'play') items.useAmpulle()
    },
    toggleLight() { if (mode === 'play') flashlight.visible = !flashlight.visible },
    selectSlot,
    cycleWeapon,
    debug: {
      player,
      weapon,
      melee,
      torso,
      bodycam,
      get dungeon() {
        return dungeon
      },
      setCam(v) {
        debugCam = v
      },
      setPose(v) {
        debugView = v
      },
      meleePress,
      meleeRelease,
      fire,
      get enemies() {
        return enemies
      },
      get projectiles() {
        return projectiles
      },
      get world() {
        return world
      },
      cloth,
      life,
      get time() {
        return time
      },
      /** nächster Treffer laut Parier-Marker (für Tests und den Kampf-Simulator) */
      threat: incomingThreat,
      items,
      hitEnemy,
      resolveOverkill,
      guard,
      get runLog() {
        return runLog
      },
      /** Test: neuer Run mit festem Seed, optional direkt auf Ebene n */
      restart(s, n = 1) {
        seed = s >>> 0
        newRun()
        run.floor = n
        loadFloor(n)
        mode = 'play'
        runStarted = true
      },
      get stats() {
        return stats
      },
      get pieces() {
        return pieces
      },
      renderer,
      scene,
      camera,
      post,
      viewmodel,
    },
    destroy() {
      // Spiel verlassen mitten im Run: als Abbruch protokollieren
      if (mode === 'play' || mode === 'paused' || mode === 'fade') finishRunLog('quit')
      destroyed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearFloor()
      fragments.dispose()
      blood.dispose()
      life.dispose()
      post.dispose()
      viewmodel.dispose()
      items.dispose()
      audio.dispose()
      for (const g of [globGeo, bileGeo, crateGeo, crossGeo, telegraphGeo, sparkGeo]) g.dispose()
      telegraphMat.dispose()
      parryGlowMat.dispose()
      for (const m of sparkMats.values()) m.dispose()
      for (const m of [globMat, bileMat, crossMat, ...Object.values(crateMats)]) m.dispose()
      for (const m of Object.values(mats)) m.dispose()
      scene.environment?.dispose()
      disposeWorldLibrary()
      disposeEnemyTemplates()
      disposeCritterAssets()
      disposeClothMaterials()
      disposePbrTextures()
      renderer.dispose()
    },
  }
}
