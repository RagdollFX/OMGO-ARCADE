// OMGO CRAWLER: Waffen in der Hand (eigene Szene + Kamera, über die Welt gerendert, siehe post.js).
//
// Animation:
//   • Schwung (Feder) folgt der Mausbewegung verzögert, Schritt-Wippen in Achtform, Atmen im Stand
//   • Nahkampf (alle Nahkampfwaffen, Ablauf steuert engine.js): Dreier-Kombo Vorhand → Rückhand → Überkopf
//       Ausholen   die Waffe wird weit hinter die Schulter gezogen, leichtes Überschwingen = Kraft laden
//       Aufladen   Maustaste halten: noch weiter zurück, zitternd vor Anspannung (Wuchtschlag)
//       Schlag     beschleunigt in den Treffer (Klinge am schnellsten im Ziel), Ausfallschritt nach vorn
//       Treffer    im Hitstop steht die Waffe still (steckt im Fleisch), danach Rückprall-Ruck
//       Durchzug   die Waffe schwingt über das Ziel hinaus und kehrt schwer in die Ruhelage zurück
//     Ein Lichtband (Waffen-Schleier) folgt der Schlagfläche während des Schlags.
//   • Doppelflinte: Rückstoß (Feder auf Lage und Drehung), danach Laufbündel abkippen, Hülse fliegt heraus,
//     linke Hand schiebt eine neue Patrone ein, Läufe schnappen zu
//   • Nagler: Laufgruppe dreht hoch, feines Rütteln beim Dauerfeuer
//   • Waffenwechsel: alte Waffe sinkt weg, neue hebt sich
//   • Deckung: Waffe quer vor den Körper (Einhänder: linke Hand stützt den Stiel); Block-Treffer drücken sie als
//     schwere Feder zum Gesicht und in Schlagrichtung, die Parade schlägt blitzschnell nach außen, ein Deckungsbruch
//     schleudert sie nach unten weg, ungedeckte Treffer lassen sie zucken (defend)
// Blut färbt die Schlagfläche der Nahkampfwaffe nach und nach ein (Modell wird neu gemesht).
import * as THREE from 'three'
import { meshVoxels, bounds } from './voxels.js'
import * as Wm from './models/weapons.js'
import { MELEE_MODELS } from './models/melee.js'
import * as Arms from './models/arms.js'
import { MELEE } from './config.js'

const V = Wm.VIEW_VOXEL

function meshGroup(model, mats, scale = V) {
  const g = new THREE.Group()
  const geos = meshVoxels(model, scale)
  for (const [kind, geo] of Object.entries(geos)) {
    if (!geo) continue
    const m = new THREE.Mesh(geo, kind === 'solid' ? mats[model.meta?.set ?? 'metal'] : mats[kind])
    m.frustumCulled = false
    g.add(m)
  }
  g.userData.geos = geos
  return g
}

function disposeGroup(g) {
  for (const geo of Object.values(g.userData.geos ?? {})) geo?.dispose()
}

// ---------- Nahkampf-Posen ----------
// Jede Pose = Lage des Griffs (pos, Kameraraum) + Richtung des Stiels (h: vom Griff zum Kopf) + Richtung der
// Schneide (e). Daraus wird eine exakte Orientierung gebaut: Die Schneide zeigt immer in Schlagrichtung, egal
// wie der Stiel geneigt ist (Euler-Winkel können das nicht garantieren). Zwischen Posen wird per Slerp geblendet.
export const MELEE_REST = [0.33, -0.34, -0.67, -0.16, 0.91, 0.04] // [pos, Euler] der Ruhelage
export const MELEE_POSES = {
  // Vorhand: hoch über die rechte Schulter ausholen, diagonal nach links unten durchziehen
  fore: {
    windup: { pos: [0.42, 0.0, -0.47], h: [0.42, 0.72, 0.56], e: [-0.25, 0.35, -0.9] },
    mid: { pos: [0.14, -0.16, -0.72], h: [-0.25, 0.45, -0.85], e: [-0.85, -0.5, 0] },
    end: { pos: [-0.16, -0.3, -0.66], h: [-0.75, -0.12, -0.65], e: [-0.4, -0.85, 0.3] },
  },
  // Rückhand: über die linke Schulter ausholen, nach rechts unten – Schneide führt nach rechts
  back: {
    windup: { pos: [-0.27, -0.02, -0.48], h: [-0.42, 0.78, 0.48], e: [0.25, 0.35, -0.9] },
    mid: { pos: [0.16, -0.16, -0.72], h: [0.25, 0.45, -0.85], e: [0.85, -0.45, 0] },
    end: { pos: [0.33, -0.3, -0.66], h: [0.75, -0.12, -0.65], e: [0.4, -0.85, 0.3] },
  },
  // Überkopf: Kopf weit hinter den Kopf, senkrecht herunter
  over: {
    windup: { pos: [0.17, 0.02, -0.45], h: [0.06, 0.56, 0.83], e: [0, 0, -1] },
    mid: { pos: [0.16, -0.12, -0.72], h: [0, 0.35, -0.94], e: [0, -1, 0] },
    end: { pos: [0.1, -0.33, -0.68], h: [0, -0.3, -0.95], e: [0, -0.95, 0.3] },
  },
}
const _ox = new THREE.Vector3()
const _oy = new THREE.Vector3()
const _oz = new THREE.Vector3()
const _om = new THREE.Matrix4()
/** Orientierung aus Stiel- und Schneidenrichtung. edgeX: Klinge liegt entlang x (Schwert), sonst -z (Axt, Beil …) */
function orient(h, e, edgeX, out = new THREE.Quaternion()) {
  _oy.set(h[0], h[1], h[2]).normalize()
  _ox.set(e[0], e[1], e[2])
  _ox.addScaledVector(_oy, -_ox.dot(_oy)).normalize() // Schneide senkrecht zum Stiel
  if (edgeX) {
    _ox.negate() // Modell -x = Schneide
    _oz.crossVectors(_ox, _oy)
  } else {
    _oz.copy(_ox).negate() // Modell -z = Schneide
    _ox.crossVectors(_oy, _oz)
  }
  _om.makeBasis(_ox, _oy, _oz)
  return out.setFromRotationMatrix(_om)
}
// Deckung (rechte Maustaste): Waffe quer vor dem Körper, Kopf oben links, Schneide zum Gegner.
// Einhänder: linke Hand stützt den Stiel unter dem Kopf. Zweihänder: beide Hände weit auseinander am Stiel.
export const GUARD_POSES = {
  one: { pos: [0.22, -0.15, -0.52], h: [-0.68, 0.68, -0.25], e: [0.05, 0.25, -1] },
  two: { pos: [0.3, -0.19, -0.5], h: [-0.85, 0.48, -0.2], e: [0, 0.3, -1] },
}
// Parade: Zielpose des Konterschwungs – die Klinge steht aufrecht auf der Seite des Angriffs, Schneide nach außen
// (left: Hieb kommt von links, right: von rechts, up: Überkopf → Waffe quer nach oben gestoßen)
export const PARRY_POSES = {
  left: { pos: [0.08, -0.2, -0.56], h: [-0.5, 0.55, -0.67], e: [-0.85, -0.1, 0.5] },
  right: { pos: [0.3, -0.2, -0.56], h: [0.4, 0.55, -0.73], e: [0.85, -0.1, 0.5] },
  up: { pos: [0.18, -0.02, -0.62], h: [-0.9, 0.3, -0.3], e: [0, 1, -0.3] },
}

/** Posen (pos + Quaternion) für eine Waffe vorberechnen */
function buildPoseSet(edgeX) {
  const rest = { pos: new THREE.Vector3(...MELEE_REST.slice(0, 3)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...MELEE_REST.slice(3))) }
  const set = { rest }
  for (const [k, p] of Object.entries(GUARD_POSES)) set[`guard_${k}`] = { pos: new THREE.Vector3(...p.pos), q: orient(p.h, p.e, edgeX) }
  for (const [k, p] of Object.entries(PARRY_POSES)) set[`parry_${k}`] = { pos: new THREE.Vector3(...p.pos), q: orient(p.h, p.e, edgeX) }
  for (const [atk, keys] of Object.entries(MELEE_POSES)) {
    set[atk] = {}
    for (const [k, p] of Object.entries(keys)) set[atk][k] = { pos: new THREE.Vector3(...p.pos), q: orient(p.h, p.e, edgeX) }
  }
  return set
}
// Bahn der Klinge im Kameraraum (Schnittebene) und Blickwinkel-Fächer, den die Klinge überstreicht:
// yaw/pitch von Beginn bis Ende des Schlags (rad, relativ zur Blickrichtung; +yaw = links)
export const MELEE_SWEEP = {
  fore: { yaw: [-0.85, 0.95], pitch: [0.28, -0.32], path: new THREE.Vector3(-0.85, -0.5, 0).normalize() },
  back: { yaw: [0.85, -0.95], pitch: [0.24, -0.34], path: new THREE.Vector3(0.85, -0.45, 0).normalize() },
  over: { yaw: [0.06, -0.06], pitch: [0.85, -0.85], path: new THREE.Vector3(0.05, -1, 0).normalize() },
}

/** Fortschritt der Klinge im Schlag: beschleunigt (am schnellsten im Ziel), läuft am Ende aus */
export const strikeCurve = (t) => {
  t = Math.min(1, Math.max(0, t))
  return t < 0.7 ? 0.8 * (t / 0.7) ** 1.7 : 0.8 + 0.2 * (1 - (1 - (t - 0.7) / 0.3) ** 2)
}
const smooth = (t) => t * t * (3 - 2 * t)
const WIND_APEX = 0.78 // Anteil des Ausholens bis zum Scheitel; der Rest ist das Halten oben
const easeOutBack = (t, k = 1.4) => 1 + (k + 1) * (t - 1) ** 3 + k * (t - 1) ** 2
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

// Ruhelage der Feuerwaffen im Kameraraum: [px, py, pz, rx, ry, rz]
export const REST = {
  shotgun: [0.205, -0.23, -0.65, 0.03, -0.06, 0.04],
  nailgun: [0.2, -0.27, -0.62, -0.06, 0.16, 0.06],
}

// Closed-form response to a moving target; mouse inertia stays stable across frame rates.
function spring(state, target, rate, dt) {
  const offset = state.x - target
  const impulse = state.v + rate * offset
  const decay = Math.exp(-rate * dt)
  state.x = target + (offset + impulse * dt) * decay
  state.v = (state.v - rate * impulse * dt) * decay
}

export function createViewmodel(mats) {
  const scene = new THREE.Scene()
  // etwas weiter als früher: das Bodycam-Objektiv (post.js) vergrößert die Bildmitte
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.01, 10)
  scene.add(camera)
  const ambient = new THREE.HemisphereLight(0xc8b8d0, 0x3a2420, 2.4)
  scene.add(ambient)
  const key = new THREE.PointLight(0xffa860, 10, 4, 1)
  key.position.set(0.6, 0.5, 0.2)
  camera.add(key)
  const rim = new THREE.DirectionalLight(0x39cfff, 2.8)
  rim.position.set(-1, 0.6, -0.5)
  camera.add(rim)
  const flashLight = new THREE.PointLight(0xffc070, 0, 3, 1.5)
  flashLight.position.set(0.1, -0.1, -0.9)
  camera.add(flashLight)
  // Umgebung für die PBR-Spiegelungen auf Metall (dunkles, warmes Verlies)
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color(0x8a7a76)
  const envLight1 = new THREE.Mesh(new THREE.SphereGeometry(0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.5, 1.6) }))
  envLight1.position.set(2, 1, -1)
  envScene.add(envLight1)
  const envLight2 = new THREE.Mesh(new THREE.SphereGeometry(0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.5, 1.2) }))
  envLight2.position.set(-2, 2, 2)
  envScene.add(envLight2)
  let envTexture = null

  const rig = new THREE.Group()
  camera.add(rig)

  // ---------- Waffen ----------
  const weapons = {}
  // Nahkampfwaffe (aus dem Loadout, setMelee tauscht das Modell)
  {
    const root = new THREE.Group()
    const hand = meshGroup(Wm.hand('fist', 1, false), mats)
    const hand2 = meshGroup(Wm.hand('fist', -1, false), mats)
    root.add(hand, hand2)
    const melee = { root, hand, hand2, right: hand, left2: hand2, mesh: null, id: null, blood: 0, meta: null, length: 1, scale: 0.69 }
    melee.build = (id, blood = 0) => {
      const model = (MELEE_MODELS[id] ?? MELEE_MODELS.axe)(blood)
      if (melee.mesh) {
        root.remove(melee.mesh)
        disposeGroup(melee.mesh)
      }
      melee.mesh = meshGroup(model, mats)
      root.add(melee.mesh)
      melee.id = id
      melee.blood = blood
      melee.meta = model.meta
      melee.origin = model.origin
      const b = bounds(model)
      melee.length = ((b.max[1] - b.min[1] + 1) * V) || 0.9
      // Lange Waffen etwas kleiner, damit sie im Bild bleiben – aber spürbar größer als die Axt
      melee.scale = 0.69 * Math.sqrt(0.92 / melee.length)
      root.scale.setScalar(melee.scale)
      hand.position.set(0, 0.07, 0.03)
      hand.rotation.set(Math.PI / 2, 0, 0)
      const h2 = model.meta.hand2
      melee.twoHanded = !!h2 && !!MELEE[id]?.twoHanded
      hand2.visible = melee.twoHanded
      if (h2) {
        hand2.position.set((h2[0] - model.origin[0]) * V, (h2[1] - model.origin[1]) * V + 0.07, (h2[2] - model.origin[2]) * V + 0.03)
        // wie die rechte Hand ausgerichtet: Handgelenk zeigt den Stiel hinab zum Körper
        hand2.rotation.set(Math.PI / 2, 0, 0)
      }
    }
    melee.setBlood = (level) => melee.build(melee.id, level)
    // Punkte der Schlagfläche (Meter im Modell) für den Waffen-Schleier
    melee.edge = (which, out) => {
      const p = melee.meta?.[which] ?? [0, 0, 0]
      return out.set((p[0] - melee.origin[0]) * V, (p[1] - melee.origin[1]) * V, (p[2] - melee.origin[2]) * V)
    }
    melee.build('axe')
    weapons.melee = melee
  }
  // Waffen-Schleier: Band aus den letzten Positionen von Spitze und Ansatz der Schlagfläche
  const TRAIL = 18
  const trailPos = new Float32Array(TRAIL * 2 * 3)
  const trailAlpha = new Float32Array(TRAIL * 2)
  const trailGeo = new THREE.BufferGeometry()
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage))
  trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailAlpha, 1).setUsage(THREE.DynamicDrawUsage))
  const trailIdx = []
  for (let i = 0; i < TRAIL - 1; i++) trailIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  trailGeo.setIndex(trailIdx)
  const trailMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1.6, 1.4, 1.25) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'attribute float aAlpha; varying float vA; void main(){ vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * vA, 1.0); }',
  })
  const trail = new THREE.Mesh(trailGeo, trailMat)
  trail.frustumCulled = false
  trail.renderOrder = 5
  scene.add(trail)
  const trailSamples = [] // { tip, base, age }
  // Doppelflinte
  {
    const root = new THREE.Group()
    const stock = meshGroup(Wm.shotgunStock(), mats)
    root.add(stock)
    const hinge = new THREE.Group()
    hinge.position.set(0, -0.055, -0.32)
    const barrels = meshGroup(Wm.shotgunBarrels(), mats)
    barrels.position.set(0, 0.045, 0.16)
    hinge.add(barrels)
    root.add(hinge)
    const right = meshGroup(Wm.hand('fist', 1, false), mats)
    right.position.set(0, 0.0, 0.06)
    right.rotation.set(-0.2, 0, 0)
    root.add(right)
    const left = meshGroup(Wm.hand('fist', -1, false), mats)
    left.position.set(-0.02, -0.04, -0.5)
    left.rotation.set(-0.1, 0.4, 0)
    root.add(left)
    const flash = meshGroup(Wm.muzzleFlash(), mats)
    flash.position.set(0, 0.06, -1.06)
    flash.visible = false
    barrels.add(flash)
    const shellHand = meshGroup(Wm.shell(), mats)
    shellHand.visible = false
    root.add(shellHand)
    root.scale.setScalar(0.78)
    weapons.shotgun = { root, hinge, left, right, left2: left, flash, shellHand, muzzle: new THREE.Vector3(0, 0.06, -1.06) }
  }
  // Nagler
  {
    const root = new THREE.Group()
    root.add(meshGroup(Wm.nailgunBody(), mats))
    const barrels = meshGroup(Wm.nailgunBarrels(), mats)
    const spin = new THREE.Group()
    spin.position.set(0, -0.06, -0.34)
    spin.add(barrels)
    root.add(spin)
    const right = meshGroup(Wm.hand('fist', 1, false), mats)
    right.position.set(0, -0.12, 0.17)
    right.rotation.set(-0.35, 0, 0)
    root.add(right)
    const left = meshGroup(Wm.hand('fist', -1, false), mats)
    left.position.set(-0.11, -0.02, -0.1)
    left.rotation.set(0, 0.6, 1.2)
    root.add(left)
    const flash = meshGroup(Wm.muzzleFlash(), mats)
    flash.scale.setScalar(0.5)
    flash.position.set(0, -0.06, -0.78)
    flash.visible = false
    root.add(flash)
    root.scale.setScalar(0.85)
    const clip = meshGroup(Wm.nailStrip(), mats)
    root.add(clip)
    weapons.nailgun = { root, spin, flash, left, right, left2: left, clip }
  }
  for (const w of Object.values(weapons)) {
    w.root.visible = false
    rig.add(w.root)
  }

  // ---------- Ego-Rig: Arme mit Knochen und Gelenken ----------
  // Skelett je Arm: Schulter (fest unter/hinter der Kamera) → Oberarm → Ellbogen → Unterarm → Handgelenk → Hand.
  // Die Hand sitzt fest am Griff der Waffe; das Handgelenk ist ihr Endpunkt. Den Ellbogen löst eine
  // Zwei-Knochen-IK (Kosinussatz) in der Ebene, die der Pol-Vektor vorgibt: normal zeigt der Ellbogen nach
  // unten außen, beim Ausholen über die Schulter wandert er hoch. Liegt eine Pose außerhalb der Armlänge,
  // wird die Waffe zur Schulter gezogen – die Hand löst sich nie vom Körper.
  const SHOULDER = { r: new THREE.Vector3(0.27, -0.56, 0.12), l: new THREE.Vector3(-0.27, -0.56, 0.12) }
  const UPPER = 0.43
  const FORE = 0.41
  const REACH = UPPER + FORE - 0.004
  const WRIST = new THREE.Vector3(0, 0, (13 - 8) * V) // Handgelenk im Handmodell (Beginn der Stulpe)
  const armModels = { r: [Arms.upperArm(1), Arms.forearm(1)], l: [Arms.upperArm(-1), Arms.forearm(-1)] }
  const arms = {}
  for (const side of ['r', 'l']) {
    const upper = new THREE.Group()
    const fore = new THREE.Group()
    upper.add(meshGroup(armModels[side][0], mats))
    fore.add(meshGroup(armModels[side][1], mats))
    camera.add(upper, fore)
    arms[side] = { upper, fore, upperLen: (Arms.UPPER_LEN * V), foreLen: (Arms.FORE_LEN * V) }
  }
  const ik = { d: new THREE.Vector3(), p: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4(), pole: new THREE.Vector3() }

  // Segment von a nach b ausrichten (+y entlang des Knochens, +z zur Pol-Seite), Länge auf den Abstand strecken
  function placeBone(obj, a, b, hint, modelLen) {
    ik.y.subVectors(b, a)
    const len = ik.y.length()
    ik.y.divideScalar(len || 1)
    ik.z.copy(hint).addScaledVector(ik.y, -hint.dot(ik.y)).normalize()
    ik.x.crossVectors(ik.y, ik.z)
    ik.m.makeBasis(ik.x, ik.y, ik.z)
    obj.quaternion.setFromRotationMatrix(ik.m)
    obj.position.copy(a)
    obj.scale.set(1, len / modelLen, 1)
  }

  function wristOf(hand, out) {
    hand.updateWorldMatrix(true, false)
    return out.copy(WRIST).applyMatrix4(hand.matrixWorld) // Kamera = Ursprung der Ego-Szene
  }

  /** Zwei-Knochen-IK: Schulter S, Handgelenk W, Pol-Richtung pole → Ober-/Unterarm platzieren */
  function solveArm(arm, S, W, pole) {
    ik.d.subVectors(W, S)
    let len = ik.d.length()
    ik.d.divideScalar(len || 1)
    len = Math.min(REACH, Math.max(Math.abs(UPPER - FORE) + 0.02, len))
    const cosA = (UPPER * UPPER + len * len - FORE * FORE) / (2 * UPPER * len)
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))
    ik.p.copy(pole).addScaledVector(ik.d, -pole.dot(ik.d)).normalize()
    ik.e.copy(S).addScaledVector(ik.d, UPPER * cosA).addScaledVector(ik.p, UPPER * sinA)
    ik.w.copy(S).addScaledVector(ik.d, len)
    placeBone(arm.upper, S, ik.e, ik.p, arm.upperLen)
    // Unterarm: Pol-Seite folgt der Ellbogenspitze (vom Unterarm weg nach außen)
    placeBone(arm.fore, ik.e, ik.w, ik.p, arm.foreLen)
    arm.upper.visible = arm.fore.visible = true
  }

  // Pol: Ellbogen unten außen; je höher die Hand, desto weiter wandert er nach oben/außen
  function poleFor(side, wrist, out) {
    const s = side === 'r' ? 1 : -1
    const raise = Math.min(1, Math.max(0, (wrist.y + 0.28) / 0.32))
    return out.set(s * (0.8 + raise * 0.4), -1 + raise * 1.9, 0.25 + raise * 0.3).normalize()
  }

  const tmpW = new THREE.Vector3()
  const tmpPole = new THREE.Vector3()
  function updateRig() {
    const w = weapons[current]
    const right = w.right
    const left = w.left2 ?? null
    if (!right || !w.root.visible) {
      arms.r.upper.visible = arms.r.fore.visible = arms.l.upper.visible = arms.l.fore.visible = false
      return
    }
    // Reichweite: liegt ein Handgelenk außerhalb der Armlänge, wird die Waffe zur jeweiligen Schulter gezogen –
    // bei beidhändigen Waffen abwechselnd für beide Arme, bis beide Hände greifen können
    const both = left && left.visible !== false
    for (let it = 0; it < (both ? 4 : 1); it++) {
      let moved = false
      for (const [hand, S] of both ? [[right, SHOULDER.r], [left, SHOULDER.l]] : [[right, SHOULDER.r]]) {
        w.root.updateMatrixWorld(true)
        wristOf(hand, tmpW)
        const over = tmpW.distanceTo(S) - REACH * 0.985
        if (over > 0) {
          ik.d.subVectors(tmpW, S).normalize()
          w.root.position.addScaledVector(ik.d, -over)
          moved = true
        }
      }
      if (!moved) break
    }
    w.root.updateMatrixWorld(true)
    wristOf(right, tmpW)
    solveArm(arms.r, SHOULDER.r, tmpW, poleFor('r', tmpW, tmpPole))
    if (both) {
      wristOf(left, tmpW)
      solveArm(arms.l, SHOULDER.l, tmpW, poleFor('l', tmpW, tmpPole))
    } else arms.l.upper.visible = arms.l.fore.visible = false
  }

  // Hülsen (fliegen beim Nachladen heraus)
  const shellModel = Wm.shell()
  const shells = []

  // ---------- Zustand ----------
  let current = 'melee'
  let pending = null
  let switchT = 0 // 0 = oben, 1 = ganz unten
  // Nahkampf-Pose
  const IDLE = { phase: 'idle' }
  let poseSet = buildPoseSet(false)
  const poseCur = { pos: poseSet.rest.pos.clone(), q: poseSet.rest.q.clone() }
  const poseOut = { pos: poseCur.pos.clone(), q: poseCur.q.clone() } // sichtbare Lage (inkl. Deckung)
  const poseFrom = { pos: poseCur.pos.clone(), q: poseCur.q.clone() }
  const poseFrom2 = { pos: poseCur.pos.clone(), q: poseCur.q.clone() }
  let recoverCaptured = false
  const tmpQ = new THREE.Quaternion()
  const tmpV3 = new THREE.Vector3()
  const AXIS_X = new THREE.Vector3(1, 0, 0)
  const AXIS_Z = new THREE.Vector3(0, 0, 1)
  let lastMeleeKey = ''
  let meleeActive = false
  let trailOn = false
  let joltSide = 1
  const tipV = new THREE.Vector3()
  const baseV = new THREE.Vector3()
  let reload = -1
  const handRest = new THREE.Vector3(-0.02, -0.04, -0.5)
  const pouch = new THREE.Vector3(-0.23, -0.28, 0.085)
  const seat = new THREE.Vector3()
  const handOffset = new THREE.Vector3(-0.025, -0.045, 0.055)
  let reloadRounds = 1
  let ejected = 0
  const sway = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, roll: { x: 0, v: 0 } }
  const recoil = { z: { x: 0, v: 0 }, rx: { x: 0, v: 0 }, y: { x: 0, v: 0 } }
  // Abwehr: Deckung heben (guardK 0…1), Wucht eingehender Treffer als schwere Feder auf Lage und Drehung,
  // Parade als eigener Konterschwung (läuft in Echtzeit, damit der Ausschlag im Hitstop steht)
  let guardK = 0
  const defense = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 }, z: { x: 0, v: 0 }, roll: { x: 0, v: 0 }, pitch: { x: 0, v: 0 } }
  const parry = { t: -1, side: 0 }
  const PARRY_SNAP = 0.06
  const PARRY_DUR = 0.36
  let fold = 0
  let carryWeight = 0
  let flashT = 0
  let spinSpeed = 0
  let spinAngle = 0
  let time = 0
  let shakeT = 0
  const pose = [0, 0, 0, 0, 0, 0]
  weapons.melee.root.visible = true

  function resetMotion() {
    fold = carryWeight = shakeT = flashT = spinSpeed = guardK = 0
    parry.t = -1
    for (const state of [...Object.values(sway), ...Object.values(recoil), ...Object.values(defense)]) state.x = state.v = 0
  }

  /**
   * Abwehr-Animation auslösen.
   *   block  Schlag prallt auf die Deckung: Waffe wird zum Gesicht und in Schlagrichtung gedrückt, Arme federn zurück
   *   parry  Konterschwung schlägt den Angriff weg (Richtung entgegen side, bei side 0 nach oben)
   *   break  Deckung gebrochen: Waffe fliegt nach unten außen weg
   *   hit    ungedeckter Treffer: Waffe zuckt weg vom Einschlag
   * side: aus welcher Richtung die Wucht schiebt (+1 = nach rechts, −1 = nach links, 0 = von oben/vorn), weight ≈ 0,5…2
   */
  function defend(kind, { side = 0, weight = 1 } = {}) {
    const D = defense
    const w = weight
    joltSide = side || 1
    if (kind === 'block') {
      D.z.v += 2.6 * w
      D.y.v -= (side ? 0.9 : 2.2) * w
      D.x.v += side * 1.5 * w
      D.roll.v += side * 5.5 * w
      D.pitch.v += (side ? 2.5 : -4.5) * w
      shakeT = Math.max(shakeT, 0.12 + 0.06 * w)
    } else if (kind === 'parry') {
      parry.t = 0
      parry.side = side
      shakeT = Math.max(shakeT, 0.1)
    } else if (kind === 'break') {
      const s = side || 1
      D.z.v += 2.2
      D.y.v -= 5.5
      D.x.v += s * 2.6
      D.roll.v += s * 13
      D.pitch.v -= 8
      shakeT = 0.3
    } else {
      D.z.v += 1.4 * w
      D.y.v -= 1.8 * w
      D.x.v -= side * 1.3 * w
      D.roll.v -= side * 4.5 * w
      D.pitch.v += 2.2 * w
      shakeT = Math.max(shakeT, 0.1 + 0.05 * w)
    }
  }

  function setWeapon(id) {
    if (id === current && !pending) return
    reload = -1
    pending = id
  }

  /** Nahkampfwaffe aus dem Loadout einsetzen */
  function setMelee(id) {
    const m = weapons.melee
    m.build(id, 0)
    // Schwerter tragen die Schneide entlang x, alle anderen nach -z
    poseSet = buildPoseSet(!!m.meta?.edgeX)
    const kind = MELEE[id]?.kind
    trailMat.uniforms.uColor.value.setRGB(...(id === 'executioner' ? [2.4, 0.55, 0.18] : kind === 'blunt' ? [0.9, 0.82, 0.72] : [1.6, 1.4, 1.25]))
  }

  function fire(id) {
    if (id === 'shotgun') {
      recoil.z.v += 3.0
      recoil.rx.v += 6.0
      recoil.y.v += 0.6
      flashT = 0.06

    } else if (id === 'nailgun') {
      recoil.z.v += 0.7
      recoil.rx.v += 1.2
      flashT = 0.03
      spinSpeed = Math.min(40, spinSpeed + 14)
    }
  }

  const reloadDuration = () => current === 'shotgun' ? 0.78 + 0.54 * reloadRounds : 1.05
  function startReload(rounds = 1) {
    reloadRounds = rounds
    reload = 0
    ejected = 0
    return reloadDuration()
  }

  /** Treffer: Rückprall-Ruck der Waffe, stärker je schwerer die Waffe. side: Schlagrichtung (±1) */
  function impact(weight = 1, side = 1) {
    joltSide = side
    shakeT = 0.12 + 0.05 * weight
    recoil.rx.v -= 2.6 * weight
    recoil.z.v += 1.3 * weight
    recoil.y.v -= 0.5 * weight
  }

  function update(dt, { lookDX = 0, lookDY = 0, firing = false, sprint = 0, slide = 0, stride = 0, gait = 0, tuck = 0, melee = null, lead = null, guard = false, realDt = dt }) {
    if (dt <= 0) return
    time += dt
    // Deckung hoch: schnell (Reflex), runter etwas langsamer; Parade läuft in Echtzeit weiter
    guardK = THREE.MathUtils.damp(guardK, guard && current === 'melee' && !pending ? 1 : 0, guard ? 20 : 11, dt)
    if (parry.t >= 0) {
      parry.t += realDt
      if (parry.t > PARRY_DUR) parry.t = -1
    }
    for (const s of Object.values(defense)) {
      const rate = 12
      const impulse = s.v + rate * s.x
      const decay = Math.exp(-rate * dt)
      s.v = (s.v - rate * impulse * dt) * decay
      s.x = (s.x + impulse * dt) * decay
    }
    // Brustkamera hängt hinter dem Ziel: Arme und Waffe zeigen schon dorthin (Schultern bleiben am Körper)
    rig.rotation.set(lead?.pitch ?? 0, lead?.yaw ?? 0, 0)
    // Wechsel
    if (pending) {
      switchT = Math.min(1, switchT + dt * 6)
      if (switchT >= 1) {
        weapons[current].root.visible = false
        current = pending
        pending = null
        weapons[current].root.visible = true
        reload = -1
      }
    } else switchT = Math.max(0, switchT - dt * 4.5)

    // Schwung aus der Mausbewegung (Waffe hängt etwas nach)
    spring(sway.x, Math.max(-0.04, Math.min(0.04, -lookDX * 0.000006 / dt)), 16, dt)
    spring(sway.y, Math.max(-0.03, Math.min(0.03, lookDY * 0.000006 / dt)), 16, dt)
    spring(sway.roll, Math.max(-0.2, Math.min(0.2, -lookDX * 0.000028 / dt)), 13, dt)
    for (const r of Object.values(recoil)) {
      const rate = 18
      const impulse = r.v + rate * r.x
      const decay = Math.exp(-rate * dt)
      r.v = (r.v - rate * impulse * dt) * decay
      r.x = (r.x + impulse * dt) * decay
    }
    const step = Math.sin(stride)
    const footfall = Math.cos(2 * stride)
    const bobX = Math.sin(stride - 0.22) * 0.014 * gait
    const bobY = Math.cos(2 * stride - 0.35) * 0.013 * gait + Math.sin(time * 1.6) * 0.003 * (1 - gait)
    shakeT = Math.max(0, shakeT - dt)
    const shake = Math.sin((0.2 - shakeT) * 62) * shakeT * 0.12 * joltSide

    const w = weapons[current]
    const lower = smooth(switchT)
    fold = THREE.MathUtils.damp(fold, tuck, tuck > fold ? 17 : 23, dt)
    const carryTarget = !(current === 'melee' && meleeActive) && reload < 0 && !pending && !firing ? sprint : 0
    carryWeight = THREE.MathUtils.damp(carryWeight, carryTarget, 22, dt)
    const carry = smooth(carryWeight) * (1 - fold)
    if (reload >= 0) reload = Math.min(1, reload + dt / reloadDuration())
    if (current === 'melee') {
      // Phase und Fortschritt kommen aus der Engine (Treffer, Hitstop und Kombos werden dort entschieden)
      const m = melee ?? IDLE
      const key = `${m.phase}|${m.attack}|${m.serial}`
      if (key !== lastMeleeKey) {
        // neuer Abschnitt startet an der sichtbaren Lage (auch aus der Deckung heraus)
        poseFrom.pos.copy(poseOut.pos)
        poseFrom.q.copy(poseOut.q)
        recoverCaptured = false
        lastMeleeKey = key
      }
      const PS = poseSet[m.attack] ?? poseSet.fore
      const t = Math.min(1, Math.max(0, m.t ?? 0))
      const blend = (a, b, k) => {
        poseCur.pos.lerpVectors(a.pos, b.pos, k)
        poseCur.q.slerpQuaternions(a.q, b.q, Math.min(1.25, k))
      }
      if (m.phase === 'windup') {
        // bis zum Scheitel ausholen, dort kurz halten und noch ein wenig weiter spannen – dann erst der Schlag
        blend(poseFrom, PS.windup, easeOutBack(Math.min(1, t / WIND_APEX), 1.25))
        if (t > WIND_APEX) {
          const h = smooth((t - WIND_APEX) / (1 - WIND_APEX))
          poseCur.pos.y += 0.012 * h
          poseCur.pos.z += 0.018 * h
          poseCur.q.premultiply(tmpQ.setFromAxisAngle(AXIS_X, 0.07 * h))
        }
      } else if (m.phase === 'charge') {
        // Anspannung: noch weiter zurück (Kopf kippt nach hinten), Griff zittert
        const c = m.charge ?? 0
        blend(poseFrom, PS.windup, smooth(Math.min(1, t * 3)))
        poseCur.pos.y += 0.03 * c
        poseCur.pos.z += 0.04 * c
        poseCur.q.premultiply(tmpQ.setFromAxisAngle(AXIS_X, 0.22 * c))
        const tr = 0.005 * c
        poseCur.pos.x += Math.sin(time * 63) * tr
        poseCur.pos.y += Math.sin(time * 51 + 1) * tr
        poseCur.q.premultiply(tmpQ.setFromAxisAngle(AXIS_Z, Math.sin(time * 57) * tr * 3))
      } else if (m.phase === 'strike') {
        const s = strikeCurve(t)
        if (s < 0.5) blend(poseFrom, PS.mid, s / 0.5)
        else blend(PS.mid, PS.end, (s - 0.5) / 0.5)
        poseCur.pos.z -= 0.14 * Math.sin(Math.PI * s) // Arme strecken sich in den Schlag
      } else if (m.phase === 'recover') {
        // Durchzug über das Ziel hinaus, dann schwer zurück in die Ruhelage
        if (t < 0.24) {
          const over = (m.connected ? 0.1 : 0.28) * Math.sin(Math.PI * (t / 0.24))
          poseCur.pos.copy(poseFrom.pos).addScaledVector(tmpV3.subVectors(PS.end.pos, PS.mid.pos), over)
          poseCur.q.slerpQuaternions(poseFrom.q, PS.end.q, 0).premultiply(tmpQ.setFromAxisAngle(AXIS_X, -over * 0.5))
        } else {
          if (!recoverCaptured) {
            poseFrom2.pos.copy(poseCur.pos)
            poseFrom2.q.copy(poseCur.q)
            recoverCaptured = true
          }
          blend(poseFrom2, poseSet.rest, easeInOut((t - 0.24) / 0.76))
        }
      } else {
        const k = 1 - Math.exp(-9 * dt)
        poseCur.pos.lerp(poseSet.rest.pos, k)
        poseCur.q.slerp(poseSet.rest.q, k)
      }
      meleeActive = m.phase !== 'idle'
      // Deckung über die Schlag-/Ruhepose legen
      const g = smooth(guardK)
      const GP = w.twoHanded ? poseSet.guard_two : poseSet.guard_one
      poseOut.pos.lerpVectors(poseCur.pos, GP.pos, g)
      poseOut.q.slerpQuaternions(poseCur.q, GP.q, g)
      // Einhänder: linke Hand gleitet beim Heben den Stiel hinauf und stützt ihn unter dem Kopf
      if (!w.twoHanded) {
        w.hand2.visible = g > 0.2
        w.hand2.position.set(0, 0.07 + (0.28 + 0.3 * g) * w.length, 0.03)
      }
      // Parade: blitzschnell (mit Überschwingen) in die Konterpose, dann schwer zurück
      if (parry.t >= 0) {
        const t = parry.t
        const k = t < PARRY_SNAP ? easeOutBack(t / PARRY_SNAP, 1.6) : 1 - easeInOut(Math.min(1, (t - PARRY_SNAP) / (PARRY_DUR - PARRY_SNAP)))
        // Hieb von links (schiebt nach rechts, side +1) wird nach links weggeschlagen
        const PP = parry.side > 0 ? poseSet.parry_left : parry.side < 0 ? poseSet.parry_right : poseSet.parry_up
        poseOut.pos.lerp(PP.pos, k)
        poseOut.q.slerp(PP.q, Math.min(1.2, k))
        // Einhänder schlagen einhändig: die Stützhand lässt los (sonst zieht ihre Armlänge die Waffe zum Körper)
        if (!w.twoHanded && k > 0.15) w.hand2.visible = false
      }
      // Zweihänder werden mittiger vor dem Körper geführt
      const center = w.twoHanded ? -0.09 : 0
      w.root.position.set(poseOut.pos.x + center + bobX + sway.x.x + shake, poseOut.pos.y - bobY + sway.y.x - lower * 0.6 - recoil.y.x * 0.3, poseOut.pos.z + recoil.z.x * 0.5)
      w.root.quaternion.copy(poseOut.q)
      w.root.rotation.x += sway.y.x * 2 + recoil.rx.x * 0.6
      w.root.rotation.y += sway.x.x * 2
      w.root.rotation.z += sway.roll.x
      trailOn = !!m.trail || (parry.t >= 0 && parry.t < 0.24)
    } else if (current === 'shotgun') {
      // Nachladen: 0–0.25 abkippen + Hülse raus, 0.25–0.7 Patrone rein, 0.7–1 zuschnappen
      let tilt = 0
      w.left.position.copy(handRest)
      w.shellHand.visible = false
      w.hinge.rotation.x = 0
      if (reload >= 0) {

        const r = reload
        tilt = r < 0.22 ? smooth(r / 0.22) : r < 0.72 ? 1 : 1 - smooth(Math.min(1, (r - 0.72) / 0.18))
        w.hinge.rotation.x = -tilt * 0.77
        w.hinge.updateMatrix()
        if (ejected < reloadRounds && r > 0.16 + ejected * 0.05) {
          ejectShell()
          ejected++
        }
        const progress = THREE.MathUtils.clamp((r - 0.23) / 0.49, 0, 1) * reloadRounds
        const chamber = Math.min(reloadRounds - 1, Math.floor(progress))
        const phase = progress - chamber
        const ramp = (a,b,t) => smooth(THREE.MathUtils.clamp((t-a)/(b-a),0,1))
        seat.set((reloadRounds === 1 || chamber === 1 ? 1 : -1) * 0.046, 0.068, 0.24 - 0.13 * ramp(0.43,0.69,phase)).applyMatrix4(w.hinge.matrix)
        const reach = ramp(0,0.43,phase) * (1-ramp(0.69,1,phase))
        w.shellHand.position.copy(pouch).lerp(seat,reach)
        w.shellHand.rotation.x = w.hinge.rotation.x
        w.shellHand.visible = r >= 0.23 && r < 0.72 && phase < 0.69
        w.left.position.copy(w.shellHand.position).add(handOffset)
        if (r < 0.23) w.left.position.lerp(handRest,1-ramp(0.05,0.23,r))
        if (r > 0.72) w.left.position.lerp(handRest,ramp(0.72,0.94,r))

      }
      w.left.rotation.z = -tilt * 0.27
      const R = REST.shotgun
      w.root.position.set(R[0] + bobX + sway.x.x, R[1] - bobY + sway.y.x - lower * 0.6 - recoil.y.x * 0.6 + tilt * 0.03, R[2] + recoil.z.x)
      w.root.rotation.set(R[3] + recoil.rx.x + sway.y.x * 2 + tilt * 0.12, R[4] + sway.x.x * 2 - tilt * 0.26, R[5] + sway.roll.x + tilt * 0.3)
      w.flash.visible = flashT > 0
      w.flash.rotation.z = Math.random() * 6.28
    } else {
      const pull = reload >= 0 ? Math.sin(Math.PI * smooth(reload)) : 0
      w.clip.position.set(-0.03 * pull, -0.24 * pull, 0.07 * pull)
      w.left.position.set(-0.11 + 0.12 * pull, -0.02 - 0.23 * pull, -0.1 + 0.08 * pull)
      w.left.rotation.x = pull * 0.75
      spinSpeed = Math.max(firing ? 22 : 0, spinSpeed - dt * 30)
      spinAngle += spinSpeed * dt
      w.spin.rotation.z = spinAngle
      const jitter = firing ? Math.sin(spinAngle * 4) * 0.002 : 0
      const R = REST.nailgun
      w.root.position.set(R[0] + bobX + sway.x.x + jitter, R[1] - bobY + sway.y.x - lower * 0.6, R[2] + recoil.z.x)
      w.root.rotation.set(R[3] + recoil.rx.x + sway.y.x * 2, R[4] + sway.x.x * 2, R[5] + sway.roll.x - pull * 0.52)
      w.flash.visible = flashT > 0
      w.flash.rotation.z = Math.random() * 6.28
    }
    // Apply carry at the gripping hand. Rotating its parent at the camera
    // origin would swing the entire gun through the frame during transitions.
    const axe = current === 'melee'
    // An der Wand: Feuerwaffen werden hochgeklappt, Nahkampfwaffen an den Körper gezogen (Kopf zur Schulter)
    w.root.position.x += carry * (0.035 - 0.012 * step) + (axe ? 0.05 : 0.025) * fold
    w.root.position.y += carry * (-0.046 + 0.012 * footfall) + (axe ? 0.03 : -0.047) * fold
    w.root.position.z += fold * (axe ? 0.17 : 0.095) - carry * 0.04
    w.root.rotation.x -= 0.43 * lower
    w.root.rotation.z += 0.13 * lower
    w.root.rotation.x += carry * ((axe ? 0.25 : 0.94) + 0.055 * step) + fold * (axe ? 0.5 : 1.1)
    w.root.rotation.y -= carry * 0.19 + fold * 0.18
    w.root.rotation.z += slide * 0.28 + carry * (-0.19 + 0.05 * step) - fold * (axe ? 0.4 : 0.31) + bobX * 2
    // Wucht eingehender Treffer (Kameraraum, Drehpunkt = Griff)
    w.root.position.x += defense.x.x
    w.root.position.y += defense.y.x
    w.root.position.z += defense.z.x
    w.root.quaternion.premultiply(tmpQ.setFromAxisAngle(AXIS_Z, defense.roll.x))
    w.root.quaternion.premultiply(tmpQ.setFromAxisAngle(AXIS_X, defense.pitch.x))
    if (reload >= 1) reload = -1
    updateRig()
    updateTrail(dt)
    flashT = Math.max(0, flashT - dt)
    flashLight.intensity = flashT > 0 ? 25 : 0

    // Hülsen
    for (let i = shells.length - 1; i >= 0; i--) {
      const s = shells[i]
      s.t += dt
      s.vel.y -= 6 * dt
      s.mesh.position.addScaledVector(s.vel, dt)
      s.mesh.rotation.x += dt * 14
      s.mesh.rotation.z += dt * 9
      if (s.t > 1.2) {
        camera.remove(s.mesh)
        disposeGroup(s.mesh)
        shells.splice(i, 1)
      }
    }
  }

  // Waffen-Schleier: Spitze und Ansatz der Schlagfläche im Kameraraum sammeln, alte Proben verblassen
  function updateTrail(dt) {
    for (const p of trailSamples) p.age += dt
    while (trailSamples.length && trailSamples[0].age > 0.13) trailSamples.shift()
    if (trailOn && current === 'melee' && weapons.melee.mesh) {
      const m = weapons.melee
      m.root.updateMatrixWorld(true)
      m.edge('tip', tipV).applyMatrix4(m.mesh.matrixWorld)
      m.edge('base', baseV).applyMatrix4(m.mesh.matrixWorld)
      camera.worldToLocal(tipV)
      camera.worldToLocal(baseV)
      trailSamples.push({ tip: tipV.clone(), base: baseV.clone(), age: 0 })
      while (trailSamples.length > TRAIL) trailSamples.shift()
    }
    const n = trailSamples.length
    trail.visible = n >= 2
    if (n < 2) return
    for (let i = 0; i < TRAIL; i++) {
      const p = trailSamples[Math.min(n - 1, i)]
      // Kamera ist der Ursprung der Ego-Szene: Positionen im Kameraraum = Szene (Kamera ohne Lage)
      trailPos.set([p.tip.x, p.tip.y, p.tip.z], i * 6)
      trailPos.set([p.base.x, p.base.y, p.base.z], i * 6 + 3)
      const a = i < n ? Math.max(0, 1 - p.age / 0.13) * (i / (n - 1)) ** 1.3 * 0.5 : 0
      trailAlpha[i * 2] = a
      trailAlpha[i * 2 + 1] = a * 0.15
    }
    trailGeo.attributes.position.needsUpdate = true
    trailGeo.attributes.aAlpha.needsUpdate = true
  }

  function ejectShell() {
    const mesh = meshGroup(shellModel, mats, V * 0.58)
    mesh.position.set((ejected || reloadRounds === 1 ? 0.046 : -0.046), 0.068, 0.18)
    weapons.shotgun.hinge.localToWorld(mesh.position)
    camera.worldToLocal(mesh.position)
    camera.add(mesh)
    shells.push({ mesh, vel: new THREE.Vector3(-0.9 - Math.random() * 0.25, 0.72, 0.05), t: 0 })
  }

  /** Lichtstimmung an die Umgebung anpassen (Farbe/Stärke des nächsten Lichts) */
  function setLight(color, intensity) {
    key.color.copy(color)
    key.intensity = 4.5 + intensity * 8
  }

  function prepareEnv(renderer) {
    if (envTexture) return
    const pm = new THREE.PMREMGenerator(renderer)
    envTexture = pm.fromScene(envScene, 0.04).texture
    scene.environment = envTexture
    scene.environmentIntensity = 0.8
    pm.dispose()
  }

  return {
    scene,
    camera,
    setWeapon,
    setMelee,
    startReload,
    fire,
    impact,
    defend,
    update,
    setLight,
    prepareEnv,
    resetMotion,
    setMeleeBlood: (l) => weapons.melee.setBlood(l),
    tune: { REST, MELEE_POSES, MELEE_REST, GUARD_POSES, PARRY_POSES, weapons },
    get guardK() {
      return guardK
    },
    get current() {
      return current
    },
    get switching() {
      return !!pending || switchT > 0.4
    },
    get reloading() {
      return reload >= 0
    },
    dispose() {
      for (const w of Object.values(weapons)) w.root.traverse((o) => o.userData.geos && disposeGroup(o))
      for (const s of shells) disposeGroup(s.mesh)
      trailGeo.dispose()
      trailMat.dispose()
      envTexture?.dispose()
    },
  }
}
