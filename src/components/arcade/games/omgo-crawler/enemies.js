// OMGO CRAWLER: Gegner – Aufbau, Animation, Verletzungen.
//
// Jede Figur besteht aus 11 Voxel-Körperteilen (models/characters.js), jedes an einem Gelenk (pivot). Die Vorlage
// eines Typs wird einmal gemesht; erst wenn ein Teil verletzt wird, bekommt die Figur eine eigene Kopie
// (Copy-on-Write) – Schüsse bohren Löcher, Axthiebe schlitzen das Gewebe auf, beides wird neu gemesht.
//
// Abtrennen: Schnitt an der echten Trefferstelle. Bei der Axt liegt die Ebene in der Schlagbahn, bei Kugeln quer
// zur Gliedmaße. split() teilt die Voxel: die Gelenkseite bleibt (Stumpf mit Knochen und Muskel im Querschnitt),
// die andere Seite wird zusammen mit allen Kindteilen jenseits der Ebene (z. B. Unterarm am abgeschlagenen
// Oberarm) zu einem einzigen Voxelmodell gerastert und als Softbody weitergereicht. Aus dem Stumpf pumpt Blut.
//
// Animation (lebend): Schrittzyklus mit Kniebeugung in der Schwungphase, Beckenwippen und -drehung, Gegendrehung
// der Brust, Armpendel mit Ellbogen, Kopf folgt dem Spieler, Atmen; Angriff mit Ausholen/Schlag/Erholung,
// Treffer-Reaktion je Körperteil über Federn; ohne Bein: kriechen, Arme ziehen den Körper.
import * as THREE from 'three'
import { ENEMIES } from './config.js'
import { PART_DEFS, VOXEL, buildCharacterModels } from './models/characters.js'
import { applyBody, buckleDrop, initBody, stepBody } from './bodyphysics.js'
import { carveSlit, carveSphere, cloneModel, countVoxels, crop, mergeModels, meshVoxels, split, stain, disposeMeshSet } from './voxels.js'

const LIMBS = new Set(['head', 'armUL', 'armLL', 'armUR', 'armLR', 'legUL', 'legLL', 'legUR', 'legLR'])
// Anteil der Lebenspunkte je Teil, bevor es abreißt
const PART_SHARE = { head: 0.45, armUL: 0.32, armUR: 0.32, armLL: 0.28, armLR: 0.28, legUL: 0.45, legUR: 0.45, legLL: 0.38, legLR: 0.38, chest: 9, pelvis: 9 }
// Schaden am Körper je Teil
export const BODY_MULT = { head: 1.8, chest: 1, pelvis: 0.9, armUL: 0.5, armUR: 0.5, armLL: 0.4, armLR: 0.4, legUL: 0.6, legUR: 0.6, legLL: 0.5, legLR: 0.5 }

const templates = new Map()
export function enemyTemplate(type) {
  let t = templates.get(type)
  if (t) return t
  const def = ENEMIES[type]
  const models = buildCharacterModels(type)
  const scale = VOXEL * def.scale
  const geos = {}
  for (const p of PART_DEFS) geos[p.name] ??= meshVoxels(models[p.name], scale)
  // Waffe (rechte Hand) und Schild (linker Unterarm), siehe models/characters.js
  const weapon = models.weapon ? { model: models.weapon, geos: meshVoxels(models.weapon, scale) } : null
  const shield = models.shield ? { model: models.shield, geos: meshVoxels(models.shield, scale) } : null
  t = { type, def, models, scale, geos, weapon, shield, joints: models.joints }
  templates.set(type, t)
  return t
}

export function disposeEnemyTemplates() {
  for (const t of templates.values()) {
    for (const g of Object.values(t.geos)) disposeMeshSet(g)
    if (t.weapon) disposeMeshSet(t.weapon.geos)
    if (t.shield) disposeMeshSet(t.shield.geos)
  }
  templates.clear()
}

function partMeshes(part, mats) {
  const g = new THREE.Group()
  for (const [kind, geo] of Object.entries(part.geos)) {
    if (!geo) continue
    const m = new THREE.Mesh(geo, kind === 'solid' ? mats.organic : mats[kind])
    m.castShadow = kind === 'solid'
    m.receiveShadow = kind === 'solid'
    m.userData.part = part.name
    m.userData.enemy = part.enemy
    g.add(m)
  }
  return g
}

export function createEnemy(type, mats) {
  const tpl = enemyTemplate(type)
  const def = tpl.def
  const root = new THREE.Group()
  const e = {
    type,
    def,
    tpl,
    root,
    parts: {},
    hp: def.hp,
    maxHp: def.hp,
    alive: true,
    state: 'idle',
    radius: 0.32 * def.scale,
    x: 0,
    z: 0,
    yaw: 0,
    vel: new THREE.Vector3(),
    speedSm: 0,
    phase: Math.random() * 10,
    attackT: -1,
    cooldown: 0,
    crawl: 0,
    flinch: {},
    emitters: [],
    rags: [],
    ragdoll: null,
    frameDamage: 0,
    lastDir: new THREE.Vector3(),
    mats,
    lookYaw: 0,
    lookPitch: 0,
    breathe: Math.random() * 10,
  }
  for (const p of PART_DEFS) {
    const j = tpl.joints[p.name]
    const part = {
      name: p.name,
      parentName: p.parent,
      enemy: e,
      model: tpl.models[p.name],
      own: false,
      geos: tpl.geos[p.name],
      scale: tpl.scale,
      hp: def.hp * PART_SHARE[p.name],
      severed: false,
      pivot: new THREE.Group(),
      mesh: null,
      wounds: 0,
    }
    part.pivot.position.set(j[0] * tpl.scale, j[1] * tpl.scale, j[2] * tpl.scale)
    part.mesh = partMeshes(part, mats)
    part.pivot.add(part.mesh)
    e.parts[p.name] = part
    e.flinch[p.name] = { x: { x: 0, v: 0 }, z: { x: 0, v: 0 } }
  }
  for (const p of PART_DEFS) (p.parent ? e.parts[p.parent].pivot : root).add(e.parts[p.name].pivot)
  const attach = (set, solid) => {
    const g = new THREE.Group()
    for (const [kind, geo] of Object.entries(set.geos)) if (geo) g.add(new THREE.Mesh(geo, kind === 'solid' ? solid : mats[kind]))
    return g
  }
  if (tpl.weapon) {
    // in der rechten Faust, Klinge nach vorn-unten
    const g = attach(tpl.weapon, tpl.weapon.model.meta?.wood ? mats.wood : mats.metal)
    g.position.set(0, -14 * tpl.scale, 0.02)
    g.rotation.x = -0.3
    e.parts.armLR.pivot.add(g)
    e.weapon = g
  }
  if (tpl.shield) {
    // außen am linken Unterarm; die Fläche bleibt beim Heben des Arms aufrecht (animateEnemy)
    const g = attach(tpl.shield, mats.wood)
    g.position.set(3.6 * tpl.scale, -8 * tpl.scale, 0.04 * tpl.scale)
    e.parts.armLL.pivot.add(g)
    e.shield = g
  }
  initBody(e)
  return e
}

/** Alle trefferfähigen Meshes (nur feste Gruppen) */
export function hitMeshes(e, out) {
  for (const p of Object.values(e.parts)) {
    if (p.severed || !p.mesh) continue
    for (const m of p.mesh.children) if (m.material && !m.material.isMeshBasicMaterial) out.push(m)
  }
  return out
}

export const has = (e, n) => !e.parts[n].severed
export const legCount = (e) => (has(e, 'legUL') && has(e, 'legLL') ? 1 : 0) + (has(e, 'legUR') && has(e, 'legLR') ? 1 : 0)
export const armCount = (e) => (has(e, 'armUL') ? 1 : 0) + (has(e, 'armUR') ? 1 : 0)

// ---------- Mesh neu bauen (eigene Kopie) ----------
function ensureOwn(part) {
  if (part.own) return
  part.model = cloneModel(part.model)
  part.own = true
}

function remesh(part) {
  const fresh = meshVoxels(part.model, part.scale)
  if (part.own && part.geos !== part.enemy.tpl.geos[part.name]) disposeMeshSet(part.geos)
  part.geos = fresh
  part.pivot.remove(part.mesh)
  part.mesh = partMeshes(part, part.enemy.mats)
  part.pivot.add(part.mesh)
}

// Voxel-Koordinaten eines Teils ↔ Welt
const tmpM = new THREE.Matrix4()
function voxelToWorld(part, out = new THREE.Matrix4()) {
  const s = part.scale
  const o = part.model.origin
  return out.copy(part.pivot.matrixWorld).multiply(tmpM.makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-o[0], -o[1], -o[2]))
}

function worldToVoxel(part, p) {
  return p.clone().applyMatrix4(voxelToWorld(part).invert())
}

function dirToVoxel(part, d) {
  const q = new THREE.Quaternion()
  part.pivot.getWorldQuaternion(q)
  return d.clone().applyQuaternion(q.invert()).normalize()
}

function children(e, name) {
  return Object.values(e.parts).filter((p) => p.parentName === name)
}

function descendants(e, name, out = []) {
  for (const c of children(e, name)) {
    out.push(c)
    descendants(e, c.name, out)
  }
  return out
}

/**
 * Verletzung an einem Teil. kind: 'bullet' | 'axe'. cutNormal (Welt, nur Axt): Normale der Schlagebene.
 * Rückgabe: { severed: [{ name, piece: { model, matrix, bleedAt } }], destroyedHead, bodyDamage }
 * Das Erzeugen der Softbody-Stücke und das Blut übernimmt der Aufrufer (engine.js).
 */
export function woundPart(e, name, point, dir, kind, damage, limbMult, cutNormal = null) {
  const part = e.parts[name]
  const res = { severed: [], bodyDamage: damage * (BODY_MULT[name] ?? 1), stump: null }
  if (!part || part.severed) return res
  e.root.updateWorldMatrix(true, true)
  part.pivot.updateWorldMatrix(true, true)
  ensureOwn(part)
  const vp = worldToVoxel(part, point)
  const vd = dirToVoxel(part, dir)
  // Wunde: Schlitz (Klinge), Krater (stumpf), Stichkanal (Spitze) oder Loch (Kugel)
  const cut = kind === 'axe' || kind === 'cut'
  if (cut) {
    const n = cutNormal ? dirToVoxel(part, cutNormal) : new THREE.Vector3(1, 0, 0)
    carveSlit(part.model, [vp.x + vd.x * 2, vp.y + vd.y * 2, vp.z + vd.z * 2], [n.x, n.y, n.z], 4.5 + damage / 25)
    stain(part.model, vp.x, vp.y, vp.z, 5, 0.6)
  } else if (kind === 'blunt') {
    // Aufprall drückt Gewebe ein: flacher, breiter Krater, ringsum zerquetscht und blutig
    const r = 2 + damage / 32
    carveSphere(part.model, vp.x - vd.x * r * 0.4, vp.y - vd.y * r * 0.4, vp.z - vd.z * r * 0.4, r)
    for (let k = 0; k < 4; k++) carveSphere(part.model, vp.x + (Math.random() - 0.5) * r * 2, vp.y + (Math.random() - 0.5) * r * 2, vp.z + (Math.random() - 0.5) * r * 2, 0.9)
    stain(part.model, vp.x, vp.y, vp.z, r * 2.6, 0.75)
  } else if (kind === 'pierce') {
    // Spitze dringt tief ein
    for (let k = 0; k < 7; k++) carveSphere(part.model, vp.x + vd.x * k * 1.6, vp.y + vd.y * k * 1.6, vp.z + vd.z * k * 1.6, 1.3)
    stain(part.model, vp.x, vp.y, vp.z, 4, 0.55)
  } else {
    // Kugel dringt ein Stück ein
    for (let k = 0; k < 3; k++) carveSphere(part.model, vp.x + vd.x * k * 1.5, vp.y + vd.y * k * 1.5, vp.z + vd.z * k * 1.5, 1.1 + damage / 40)
    stain(part.model, vp.x, vp.y, vp.z, 3.5, 0.45)
  }
  part.wounds++
  // Treffer-Reaktion (Feder)
  const f = e.flinch[name]
  if (f) {
    f.x.v += (dir.z * Math.cos(e.yaw) - dir.x * Math.sin(e.yaw) > 0 ? 1 : -1) * damage * 0.25
    f.z.v += (Math.random() - 0.5) * damage * 0.2
  }
  if (LIMBS.has(name)) part.hp -= damage * limbMult * (kind === 'pierce' && name === 'head' ? 1.6 : 1)
  else if (cut) part.hp -= damage * 0.6
  // Stumpfe Wucht auf den Kopf: Schädel zerplatzt (der Aufrufer zerstäubt das Stück)
  if (kind === 'blunt' && name === 'head' && part.hp <= 0) {
    res.crushed = true
    res.severed.push(...sever(e, part, [0, 0, 0], [0, 1, 0], true))
    return res
  }
  // Abtrennen?
  const tooSmall = countVoxels(part.model) < 30
  if ((LIMBS.has(name) && part.hp <= 0) || tooSmall) {
    // Schnittebene: Klinge = Schlagebene, sonst (Kugel, stumpf, Spitze) zerfetzt quer zur Gliedmaße
    let n = cut && cutNormal ? dirToVoxel(part, cutNormal) : new THREE.Vector3(0, 1, 0)
    if (!cut) n = new THREE.Vector3((Math.random() - 0.5) * (kind === 'blunt' ? 1.2 : 0.4), 1, (Math.random() - 0.5) * (kind === 'blunt' ? 1.2 : 0.4)).normalize()
    res.severed.push(...sever(e, part, [vp.x, vp.y, vp.z], [n.x, n.y, n.z], tooSmall))
  } else remesh(part)
  return res
}

/**
 * Teil an Ebene (Voxel-Koordinaten des Teils) abtrennen. whole = komplettes Teil löst sich.
 * Liefert Stücke [{ name, model, matrix, bleedAt }] für die Softbody-Physik.
 */
export function sever(e, part, p, n, whole = false) {
  ensureOwn(part)
  part.pivot.updateWorldMatrix(true, true)
  let near = null
  let far = part.model
  if (!whole) {
    const r = split(part.model, p, n, part.model.origin)
    near = countVoxels(r.near) >= 18 ? r.near : null
    far = r.far
  }
  // Kindteile jenseits der Ebene mitnehmen
  const sideOf = (pt) => (pt[0] - p[0]) * n[0] + (pt[1] - p[1]) * n[1] + (pt[2] - p[2]) * n[2]
  const keepSide = sideOf(part.model.origin) >= 0 ? 1 : -1
  const taken = []
  for (const c of children(e, part.name)) {
    if (c.severed) continue
    const j = e.tpl.joints[c.name]
    const jv = [j[0] + part.model.origin[0], j[1] + part.model.origin[1], j[2] + part.model.origin[2]]
    if (!near || sideOf(jv) * keepSide < 0) taken.push(c, ...descendants(e, c.name).filter((d) => !d.severed))
  }
  const base = voxelToWorld(part)
  const baseInv = base.clone().invert()
  const items = [{ model: far, matrix: new THREE.Matrix4() }]
  for (const c of taken) {
    c.pivot.updateWorldMatrix(true, true)
    items.push({ model: c.model, matrix: baseInv.clone().multiply(voxelToWorld(c)) })
  }
  let merged = taken.length ? mergeModels(items) : crop(far)
  const pieces = []
  if (merged && countVoxels(merged) > 6) {
    // Zuschneiden/Zusammenführen verschiebt nur die Indizes – der Ursprung bleibt derselbe Punkt (das Gelenk),
    // die Weltmatrix des Stücks ist also die des Gelenks
    const shift = [merged.origin[0] - part.model.origin[0], merged.origin[1] - part.model.origin[1], merged.origin[2] - part.model.origin[2]]
    const matrix = part.pivot.matrixWorld.clone()
    pieces.push({ name: part.name, model: merged, matrix, scale: part.scale, bleedAt: whole ? null : [p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]], parts: [part.name, ...taken.map((t) => t.name)] })
  }
  // abgetrennte Kindteile entfernen
  for (const c of taken) {
    c.severed = true
    c.pivot.removeFromParent()
  }
  if (near) {
    part.model = near
    remesh(part)
    // Stumpf blutet entlang der Normalen weg vom Körper
    const dirLocal = new THREE.Vector3(n[0], n[1], n[2]).multiplyScalar(-keepSide)
    const pt = new THREE.Vector3((p[0] - part.model.origin[0]) * part.scale, (p[1] - part.model.origin[1]) * part.scale, (p[2] - part.model.origin[2]) * part.scale)
    e.emitters.push({ part: part.name, local: pt, dir: dirLocal, t: 0, duration: e.alive ? 7 : 4, strength: part.name === 'chest' ? 2 : 1.2 })
  } else {
    part.severed = true
    part.pivot.removeFromParent()
    // Stumpf am Elternteil
    const parent = part.parentName && e.parts[part.parentName]
    if (parent && !parent.severed) {
      const j = e.tpl.joints[part.name]
      const dirLocal = new THREE.Vector3(j[0], j[1], j[2]).normalize()
      e.emitters.push({ part: parent.name, local: new THREE.Vector3(j[0] * part.scale, j[1] * part.scale, j[2] * part.scale), dir: dirLocal.lengthSq() ? dirLocal : new THREE.Vector3(0, 1, 0), t: 0, duration: 6, strength: part.name === 'head' ? 2.2 : 1.3 })
    }
  }
  return pieces
}

/** Teil an einer Weltebene durchtrennen (z. B. Rumpf beim tödlichen Axthieb) */
export function cutPart(e, name, point, normal) {
  const part = e.parts[name]
  if (!part || part.severed) return []
  e.root.updateWorldMatrix(true, true)
  part.pivot.updateWorldMatrix(true, true)
  ensureOwn(part)
  const vp = worldToVoxel(part, point)
  const n = dirToVoxel(part, normal)
  return sever(e, part, [vp.x, vp.y, vp.z], [n.x, n.y, n.z])
}

/** Ganzes Teil lösen (Explosion) */
export function blowOff(e, name) {
  const part = e.parts[name]
  if (!part || part.severed) return []
  return sever(e, part, [0, 0, 0], [0, 1, 0], true)
}

// ---------- Animation ----------
// Gegner-Rig: Skelett aus Becken → Oberschenkel → Knie → Unterschenkel/Fuß (Beine), Brust → Schulter → Ellbogen
// (Arme), Hals → Kopf. Beine laufen über Fußplanung + Zwei-Knochen-IK:
//   • Jeder Fuß steht fest an seiner Weltposition, solange er trägt – kein Gleiten, egal wie schnell der Körper ist.
//   • Entfernt sich der Körper zu weit vom Standfuß, hebt der Fuß ab und setzt in einem Bogen an einer
//     vorausberechneten Stelle wieder auf (Geschwindigkeit × halbe Schrittdauer voraus). Beim Drehen auf der
//     Stelle tippeln die Füße nach.
//   • IK im Beckenraum: Hüfte → Knöchel, Knie zeigt nach vorn (Kosinussatz), Spreizung über die Seitenlage.
// Der Körper folgt den Füßen: Becken hebt sich, wenn ein Fuß in der Luft ist, verlagert sich über den Standfuß,
// dreht mit dem vorderen Bein; die Brust dreht dagegen, Arme pendeln gegengleich mit nachfederndem Ellbogen,
// der Kopf stabilisiert sich und schaut zum Spieler. Gangart je Typ (Ghul hinkt und taumelt, Brutalo stampft,
// Spucker geht gebückt), Idle: Atmen, Gewicht verlagern, Umsehen, Zucken.
const smooth = (t) => t * t * (3 - 2 * t)
function spring(st, k, d, dt) {
  st.v += (-st.x * k - st.v * d) * dt
  st.x += st.v * dt
  return st.x
}
// Feder zu einem Ziel (sekundäre Bewegung: Arme, Kopf)
function follow(st, target, k, d, dt) {
  st.v += ((target - st.x) * k - st.v * d) * dt
  st.x += st.v * dt
  return st.x
}

const GAIT = {
  ghoul: { step: 1, lift: 0.9, limp: 0.35, lurch: 1, hunch: 0.12 },
  spitter: { step: 0.95, lift: 0.8, limp: 0, lurch: 0.4, hunch: 0.38 },
  brute: { step: 1.3, lift: 0.75, limp: 0, lurch: 0.2, hunch: 0.1, heavy: 1 },
  butcher: { step: 1.35, lift: 0.7, limp: 0, lurch: 0.15, hunch: 0.08, heavy: 1 },
}

const _v = new THREE.Vector3()
const _hip = new THREE.Vector3()
const _ideal = new THREE.Vector3()
const LEGS = [
  ['L', 'legUL', 'legLL', 1],
  ['R', 'legUR', 'legLR', -1],
]

function hipGround(e, sgn, out) {
  // Hüfte auf den Boden projiziert (Weltraum), etwas breiter als die Hüftgelenke
  const s = e.def.scale
  const right = sgn * 0.12 * s
  return out.set(e.x + Math.cos(e.yaw) * right, 0, e.z - Math.sin(e.yaw) * right)
}

function initFeet(e) {
  e.feet = {}
  for (const [side, , , sgn] of LEGS) {
    const pos = hipGround(e, sgn, new THREE.Vector3())
    e.feet[side] = { pos, from: pos.clone(), to: pos.clone(), t: -1, last: 0 }
  }
  e.gaitClock = 0
  e.arm = { L: { x: 0, v: 0 }, R: { x: 0, v: 0 }, eL: { x: -0.3, v: 0 }, eR: { x: -0.3, v: 0 }, head: { x: 0, v: 0 } }
  e.idle = { look: 0, lookT: 0, twitchT: 2 + Math.random() * 4 }
}

/**
 * Fußplanung als Gangzyklus: Phase läuft mit Tempo / Schrittlänge. Jeder Fuß hat eine Standphase (steht fest an
 * seiner Weltposition) und eine Schwungphase (Bogen zum Landepunkt). Landepunkt = Hüfte zum Landezeitpunkt plus
 * halbe Standstrecke voraus – so pendelt der Fuß während des Stehens gleichmäßig von vorn nach hinten unter dem
 * Körper durch. Beim Gehen stehen die Füße länger (Doppelstand), beim Rennen kürzer (Flugphase).
 * Im Stand tippeln die Füße nur nach, wenn sich der Körper dreht oder verschoben wurde.
 */
function updateFeet(e, dt) {
  const g = GAIT[e.type] ?? GAIT.ghoul
  const s = e.def.scale
  const v = e.speedSm > 0.12 ? Math.hypot(e.vel.x, e.vel.z) : 0
  const dirX = v > 0 ? e.vel.x / v : 0
  const dirZ = v > 0 ? e.vel.z / v : 0
  e.gaitClock += dt
  const run = Math.min(1, Math.max(0, (v / s - 1.6) / 2.4))
  const strideLen = Math.min(2.5, 0.95 + 0.36 * (v / s)) * s * g.step
  const duty = 0.62 - 0.24 * run
  const lift = (0.07 + 0.1 * run) * s * g.lift
  const moving = v > 0.15
  if (moving) e.gaitPhase = (e.gaitPhase ?? 0) + (dt * v) / strideLen
  for (const [side, , , sgn] of LEGS) {
    const f = e.feet[side]
    const limp = side === 'L' ? g.limp : 0
    const footDuty = Math.min(0.8, duty + limp * 0.25)
    hipGround(e, sgn, _hip)
    if (moving) {
      const p = (((e.gaitPhase + (side === 'L' ? 0 : 0.5 + limp * 0.08)) % 1) + 1) % 1
      const swing = p >= footDuty
      if (swing) {
        const st = (p - footDuty) / (1 - footDuty)
        if (f.t < 0 || f.mode !== 'gait') {
          // Abheben: Landepunkt vorausberechnen
          f.from.copy(f.pos).setY(0)
          f.mode = 'gait'
        }
        const remaining = ((1 - st) * (1 - footDuty) * strideLen) / v // Sekunden bis zur Landung
        f.to.set(_hip.x + dirX * (v * remaining + (footDuty * strideLen) / 2), 0, _hip.z + dirZ * (v * remaining + (footDuty * strideLen) / 2))
        f.t = st
        f.pos.lerpVectors(f.from, f.to, smooth(st))
        f.pos.y = Math.sin(Math.PI * st) * lift * (1 - limp * 0.6)
      } else if (f.t >= 0) {
        // Aufsetzen
        f.t = -1
        f.pos.y = 0
        f.last = e.gaitClock
        e.stepped = (e.stepped ?? 0) + 1
      }
      // stark verschobener Körper (Rückstoß): Fuß nachziehen
      if (f.t < 0 && Math.hypot(f.pos.x - _hip.x, f.pos.z - _hip.z) > strideLen * 0.9 + 0.3 * s) f.pos.set(_hip.x, 0, _hip.z)
      continue
    }
    // Stand: laufende Schritte zu Ende führen, sonst bei Bedarf nachtippeln
    const other = e.feet[side === 'L' ? 'R' : 'L']
    if (f.t >= 0) {
      if (f.mode === 'gait') {
        f.mode = 'settle'
        f.from.copy(f.pos).setY(0)
        f.to.copy(_hip)
        f.t = 0
      }
      f.t = Math.min(1, f.t + dt / 0.22)
      f.pos.lerpVectors(f.from, f.to, smooth(f.t))
      f.pos.y = Math.sin(Math.PI * f.t) * 0.06 * s
      if (f.t >= 1) {
        f.t = -1
        f.pos.y = 0
        f.last = e.gaitClock
      }
      continue
    }
    const err = Math.hypot(f.pos.x - _hip.x, f.pos.z - _hip.z)
    if (err > 2 * s) f.pos.set(_hip.x, 0, _hip.z)
    else if (err > 0.13 * s && other.t < 0 && e.gaitClock - f.last > 0.25 && e.gaitClock - other.last > 0.12) {
      f.mode = 'settle'
      f.from.copy(f.pos).setY(0)
      f.to.copy(_hip)
      f.t = 0
    }
  }
}

/** Zwei-Knochen-IK eines Beins im Beckenraum */
function solveLeg(e, upper, lower, foot) {
  const P = e.parts
  const S = e.tpl.scale
  const L1 = 18 * S
  const L2 = 16 * S
  const ankleH = 4 * S
  _v.copy(foot.pos)
  _v.y += ankleH
  P.pelvis.pivot.worldToLocal(_v)
  _v.sub(P[upper].pivot.position)
  let len = _v.length()
  len = Math.min(L1 + L2 - 1e-4, Math.max(0.35 * (L1 + L2), len))
  const beta = Math.atan2(-_v.z, -_v.y) // Winkel von „senkrecht nach unten“ (positiv = nach hinten)
  const gamma = Math.max(-0.45, Math.min(0.45, Math.atan2(_v.x, Math.hypot(_v.y, _v.z)))) // Spreizung
  const A = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + len * len - L2 * L2) / (2 * L1 * len))))
  const C = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - len * len) / (2 * L1 * L2))))
  P[upper].pivot.rotation.set(beta - A, 0, gamma)
  P[lower].pivot.rotation.set(Math.PI - C, 0, 0)
}

/**
 * Pose für eine lebende Figur. moveSpeed: tatsächliche Geschwindigkeit (m/s), toPlayer: { yaw, pitch } relativ.
 */
export function animateEnemy(e, dt, moveSpeed, toPlayer) {
  const P = e.parts
  const def = e.def
  const g = GAIT[e.type] ?? GAIT.ghoul
  const s = def.scale
  const legs = legCount(e)
  const wantCrawl = legs < 2 ? 1 : 0
  if (!e.feet) initFeet(e)
  stepBody(e, dt)
  e.crawl += (wantCrawl - e.crawl) * Math.min(1, dt * 3)
  e.speedSm += (moveSpeed - e.speedSm) * Math.min(1, dt * 6)
  e.breathe += dt
  const amp = Math.min(1, e.speedSm / s / 2.6)
  for (const f of Object.values(e.flinch)) (spring(f.x, 160, 13, dt), spring(f.z, 160, 13, dt))
  const fl = (n) => e.flinch[n]
  const set = (n, x, y, z) => {
    const p = P[n]
    if (!p || p.severed) return
    p.pivot.rotation.set(x + (fl(n)?.x.x ?? 0), y, z + (fl(n)?.z.x ?? 0))
  }

  // Angriff: Pose aus dem Kampfsystem (combat.js attackPose: wind = Ausholen, strike = Schlag, style = Art)
  //   side/left  seitlicher Hieb mit dem rechten/linken Arm · over  beidhändig über Kopf · stomp  Stampfer
  //   lunge  Sprung/Ansturm (vorgebeugt, Arme voraus) · throw  Wurf · spit  Spucken · roar  Wutschrei
  let wind = 0
  let strike = 0
  let style = 'side'
  if (e.atkPose) {
    wind = e.atkPose.wind
    strike = e.atkPose.strike
    style = e.atkPose.style ?? 'side'
  } else if (e.attackT >= 0) {
    const t = e.attackT
    wind = t < 0.45 ? smooth(t / 0.45) : t < 0.62 ? 1 - smooth((t - 0.45) / 0.17) : 0
    strike = t < 0.45 ? 0 : t < 0.62 ? smooth((t - 0.45) / 0.17) : 1 - smooth((t - 0.62) / 0.38)
  }
  // Deckung (combat.js GUARD): Waffe quer vor dem Körper, Schild vor der Brust; ein Block lässt den Arm zurückprellen
  e.guardK = (e.guardK ?? 0) + ((e.guardUp && !e.atkPose ? 1 : 0) - (e.guardK ?? 0)) * Math.min(1, dt * 12)
  const gk = e.guardK
  const both = style === 'over' || style === 'stomp' || style === 'roar' || style === 'lunge'
  // Rumpf je Art: über Kopf weit zurück und kräftig nach vorn, Sprung geduckt nach vorn, Schrei aufgerichtet
  const chestWind = style === 'over' || style === 'stomp' ? -0.6 : style === 'lunge' ? 0.45 : style === 'roar' ? -0.5 : -0.35
  const chestStrike = style === 'over' ? 0.85 : style === 'stomp' ? 0.6 : style === 'lunge' ? 0.3 : style === 'roar' ? 0 : 0.5
  const twist = both ? 0 : style === 'left' ? -1 : 1

  // Idle: Umsehen, Zucken
  const idle = e.idle
  idle.lookT -= dt
  if (idle.lookT <= 0) {
    idle.look = (Math.random() - 0.5) * 1.2
    idle.lookT = 1.5 + Math.random() * 3
  }
  idle.twitchT -= dt
  if (idle.twitchT <= 0 && e.type === 'ghoul') {
    // Ghul: plötzliches Zucken von Kopf/Schulter
    e.flinch.head.z.v += (Math.random() - 0.5) * 14
    e.flinch.chest.x.v += (Math.random() - 0.5) * 6
    idle.twitchT = 1.5 + Math.random() * 4
  }

  const j = e.tpl.joints.pelvis
  const pelvisH = j[1] * e.tpl.scale
  if (e.crawl < 0.5) {
    e.root.updateMatrixWorld()
    updateFeet(e, dt)
    const fL = e.feet.L
    const fR = e.feet.R
    // Fußlage relativ zum Körper (vor/zurück) für Becken, Arme und Brust
    const fwdOf = (f) => (f.pos.x - e.x) * Math.sin(e.yaw) + (f.pos.z - e.z) * Math.cos(e.yaw)
    const zL = fwdOf(fL) / s
    const zR = fwdOf(fR) / s
    const swingL = fL.t >= 0 ? Math.sin(Math.PI * fL.t) : 0
    const swingR = fR.t >= 0 ? Math.sin(Math.PI * fR.t) : 0
    // Becken: Höhe (hebt sich im Schwung, tiefer bei schnellem Gang, nie höher als die Beine reichen)
    const bob = Math.max(swingL, swingR) * 0.028 * s * (g.heavy ? 0.7 : 1)
    let y = pelvisH - 0.035 * amp * s + bob - (g.heavy ? 0.02 * s : 0) - buckleDrop(e)
    const S = e.tpl.scale
    const reach = (18 + 16) * S * 0.985
    for (const f of [fL, fR]) {
      const horiz = Math.hypot(f.pos.x - e.x, f.pos.z - e.z)
      const maxY = Math.sqrt(Math.max(0, reach * reach - horiz * horiz)) + 4 * S + 3 * S + f.pos.y
      y = Math.min(y, maxY)
    }
    // Stampfer und Sprung: der ganze Körper sackt beim Aufprall bzw. duckt sich zum Absprung
    if (style === 'stomp') y -= strike * 0.12 * s
    else if (style === 'lunge') y -= wind * 0.08 * s
    P.pelvis.pivot.position.y += (y - P.pelvis.pivot.position.y) * Math.min(1, dt * 14)
    // über den Standfuß verlagern, mit dem vorderen Bein mitdrehen, Hüfte senkt sich zum Schwungbein
    const shift = (swingL - swingR) * -0.03 * s * (0.6 + amp + g.lurch * 0.4)
    P.pelvis.pivot.position.x += (shift - P.pelvis.pivot.position.x) * Math.min(1, dt * 10)
    const pelvisYaw = Math.max(-0.3, Math.min(0.3, -(zL - zR) * 0.55))
    const lurch = g.lurch * Math.sin(e.gaitClock * 2.1) * 0.05 * (0.3 + amp)
    set('pelvis', 0.04 * amp - strike * 0.1, pelvisYaw, (swingR - swingL) * 0.06 + lurch)
    // physikalische Abweichung des Beckens vor dem IK, damit die Füße stehen bleiben
    const pj = e.body.joints.pelvis
    P.pelvis.pivot.rotation.x += pj.x.a
    P.pelvis.pivot.rotation.y += pj.y.a
    P.pelvis.pivot.rotation.z += pj.z.a
    P.pelvis.pivot.updateMatrixWorld()
    // Beine per IK
    for (const [side, upper, lower] of LEGS) if (!P[upper].severed && !P[lower].severed) solveLeg(e, upper, lower, e.feet[side])
    // Brust: Vorlage nach Tempo und Typ, Gegendrehung zum Becken, Atmen, Angriff
    const breath = Math.sin(e.breathe * (amp > 0.3 ? 3.2 : 1.6)) * (amp > 0.3 ? 0.03 : 0.022)
    const lean = 0.06 + amp * 0.2 + g.hunch + (def.pose === 'reach' ? 0.1 : 0)
    set('chest', lean + wind * chestWind + strike * chestStrike + breath, -pelvisYaw * 1.25 + (wind * 0.4 - strike * 0.5) * twist, -(swingR - swingL) * 0.04 - lurch * 0.8)
    // Arme: pendeln gegengleich zum Bein der anderen Seite, Ellbogen federt nach
    for (const [side, u, l, sgn] of [
      ['L', 'armUL', 'armLL', 1],
      ['R', 'armUR', 'armLR', -1],
    ]) {
      const opp = side === 'L' ? zR : zL
      let target = Math.max(-0.9, Math.min(0.9, -opp * 2.4)) * (0.35 + amp)
      let elbow = -0.2 - Math.max(0, -target) * 0.55 - amp * 0.25
      let uz = 0.1 * sgn + amp * 0.05 * sgn
      if (def.pose === 'reach') {
        // Ghul: Arme nach vorn gestreckt, Hände greifen ins Leere, wippen mit dem Gang
        target = -1.2 + opp * 0.5 + Math.sin(e.breathe * 1.3 + sgn) * 0.08
        elbow = -0.35 + Math.sin(e.breathe * 2.2 + sgn * 2) * 0.12
      }
      const ux = follow(e.arm[side], target, 55, 9, dt)
      let lx = follow(e.arm['e' + side], elbow, 70, 8, dt)
      let fx = ux
      if ((wind > 0 || strike > 0) && style !== 'spit') {
        const main = both || (style === 'left' ? sgn > 0 : sgn < 0 || def.pose === 'reach')
        if (main && style === 'roar') {
          // Arme weit ausbreiten
          fx = ux * (1 - wind) - 1.3 * wind
          uz += wind * 1.1 * sgn
        } else if (main && style === 'lunge') {
          // Arme voraus, Krallen greifen
          const k = Math.max(wind, strike)
          fx = ux * (1 - k) - 1.55 * k
          lx = lx * (1 - k) - 0.25 * k
        } else if (main) {
          const up = style === 'over' || style === 'stomp' ? -3.1 : -2.8
          fx = ux * (1 - wind) + up * wind + strike * -0.5 + (1 - wind) * strike * 1.6
          lx = lx * (1 - wind) - 0.9 * wind - strike * 0.1
          uz += wind * (both ? 0.15 : 0.3) * sgn
        }
      }
      if (gk > 0.01 && !(wind > 0 || strike > 0)) {
        // rechts: Waffe hoch und quer, links: Schild (oder freie Hand) vor die Brust
        const shieldArm = sgn > 0
        const gx = shieldArm ? (e.shield ? -1.25 : -0.9) : -1.55
        const gl = shieldArm ? (e.shield ? -1.0 : -1.2) : -1.35
        fx = fx * (1 - gk) + gx * gk
        lx = lx * (1 - gk) + gl * gk
        uz = uz * (1 - gk) + (shieldArm ? 0.25 : -0.35) * gk
      }
      set(u, fx, 0, uz)
      set(l, lx, 0, 0)
    }
    // Schild bleibt aufrecht und blickt nach vorn, egal wie der Arm steht
    if (e.shield && !P.armLL.severed && !P.armUL.severed) e.shield.rotation.x = -(P.armUL.pivot.rotation.x + P.armLL.pivot.rotation.x + (P.chest.pivot?.rotation.x ?? 0))
  } else {
    // Kriechen: Bauch nach unten, Arme ziehen im Wechsel
    const stride = 0.5 * s
    e.phase += (e.speedSm / stride) * Math.PI * 2 * dt
    const ph = e.phase
    P.pelvis.pivot.position.y = 0.24 * s
    P.pelvis.pivot.position.x = 0
    set('pelvis', 1.38, Math.sin(ph) * 0.12, Math.sin(ph) * 0.1)
    set('chest', 0.08 + Math.sin(ph) * 0.05, Math.sin(ph) * 0.15, 0)
    for (const [u, l, sgn] of [
      ['armUL', 'armLL', 1],
      ['armUR', 'armLR', -1],
    ]) {
      const a = Math.sin(ph + (sgn > 0 ? 0 : Math.PI))
      set(u, -2.6 + a * 0.55, 0, 0.25 * sgn)
      set(l, -0.4 - Math.max(0, -a) * 0.9, 0, 0)
    }
    for (const [u, l] of [
      ['legUL', 'legLL'],
      ['legUR', 'legLR'],
    ]) {
      set(u, 0.12 + Math.sin(ph * 0.5) * 0.05, 0, 0)
      set(l, 0.25, 0, 0)
    }
    e.feet = null // nach dem Aufstehen (gibt es nicht) neu planen
  }
  // Kopf: schaut zum Spieler (sonst umher), gleicht die Beckendrehung aus, Spucker reißt ihn beim Angriff vor
  const sees = Math.abs(toPlayer.yaw) + Math.abs(toPlayer.pitch) > 1e-4
  const yawT = sees ? Math.max(-0.9, Math.min(0.9, toPlayer.yaw)) : idle.look
  e.lookYaw += (yawT - e.lookYaw) * Math.min(1, dt * (sees ? 6 : 2))
  e.lookPitch += (Math.max(-0.5, Math.min(0.6, sees ? toPlayer.pitch : 0)) - e.lookPitch) * Math.min(1, dt * 5)
  const spitLunge = style === 'spit' || (def.ranged && !e.atkPose && e.attackT >= 0) ? -wind * 0.5 + strike * 0.7 : style === 'roar' ? -wind * 0.6 : 0
  const stab = -(P.pelvis.pivot.rotation.y + (P.chest.pivot?.rotation.y ?? 0)) * 0.6
  const headBob = Math.sin(e.breathe * 0.7) * 0.05
  set('head', e.lookPitch + spitLunge - g.hunch * 0.6 - (e.crawl > 0.5 ? 1.1 : 0), e.lookYaw + stab, headBob)
  applyBody(e)
}

/** Weltposition/-richtung eines Blut-Emitters */
export function emitterWorld(e, em, pos, dir) {
  const part = e.parts[em.part]
  if (!part || part.severed) return false
  part.pivot.updateWorldMatrix(true, false)
  pos.copy(em.local).applyMatrix4(part.pivot.matrixWorld)
  const q = new THREE.Quaternion()
  part.pivot.getWorldQuaternion(q)
  dir.copy(em.dir).applyQuaternion(q)
  return true
}

/** Für die Ragdoll: alle Teil-Gelenke direkt unter die Szene hängen (Weltlage bleibt) */
export function detachToScene(e, scene) {
  e.root.updateWorldMatrix(true, true)
  const list = Object.values(e.parts).filter((p) => !p.severed)
  for (const p of list) scene.attach(p.pivot)
}

export function disposeEnemy(e) {
  for (const p of Object.values(e.parts)) {
    p.pivot.removeFromParent()
    if (p.own && p.geos !== e.tpl.geos[p.name]) disposeMeshSet(p.geos)
  }
  e.root.removeFromParent()
}
