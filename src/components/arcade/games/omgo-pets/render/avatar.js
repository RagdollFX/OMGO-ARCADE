// Animiertes Haustier: Modell (je Tierart) + Cosmetics + prozedurale Animation.
//
// Die Verhaltenslogik (behavior/brain.js) schreibt nur Zielwerte in avatar.pose; avatar.update(dt) blendet
// alle Werte weich über und bewegt daraus das Rig. Dadurch gibt es nie harte Animationswechsel, und neue
// Verhaltensweisen entstehen durch Kombination (z. B. liegen + Kopf schief + wedeln).
//
// pose (Zielwerte):
//   walk 0…1, walkSpeed (Schrittfrequenz), lie 0…1, sleep 0…1, back 0…1 (auf dem Rücken), jump (Welt-Höhe),
//   crouch 0…1, squash 0…1, headYaw/headPitch/headTilt (rad), eyeX/eyeY (-1…1), eyes 'auto'|'closed'|'happy',
//   eyeOpen 0…1, mouth 0…1, wag 0…1, wagSpeed, gillsUp -1…1, wave 0…1, lean -1…1, eat 0…1, excite 0…1
//
// Tanzen (behavior/brain.js, Zustand "dance"): dance 0…1 blendet weich ein/aus. Die Tanz-Kanäle folgen dem Takt
// fast ungeglättet, damit Schläge scharf bleiben: dBob 0…1 (in die Knie), dSway -1…1 (seitlich wiegen),
// dNod -1…1 (Kopfnicken, + = runter), dTilt -1…1 (Kopf schief), dTwist -1…1 (Hüftdrehung),
// dStep -1…1 (Füße abwechselnd heben), dPaw 0…1 (rechte Vorderpfote hoch)
import * as THREE from 'three'
import { getSpecies } from '../shared/species.js'
import { ITEM_BY_ID, DEFAULT_EFFECTS } from '../shared/items.js'
import { resolvePalette, disposeObject } from './materials.js'
import { buildAxolotl } from './models/axolotl.js'
import { buildCritter } from './models/critter.js'
import { attachCosmetics } from './cosmetics.js'

export const VOXEL = 1 / 40 // Weltgröße eines Voxels: das Axolotl ist ≈ 1 Einheit lang

const SMOOTH = {
  walk: 6, lie: 2.2, sleep: 1.4, back: 3, crouch: 8, squash: 14, headYaw: 4.5, headPitch: 4.5, headTilt: 3.5,
  eyeX: 7, eyeY: 7, eyeOpen: 8, mouth: 12, wag: 4, gillsUp: 3, wave: 6, lean: 5, eat: 10, excite: 3,
  dance: 3, dBob: 30, dSway: 30, dNod: 30, dTilt: 30, dTwist: 30, dStep: 30, dPaw: 30,
}

// Relative Schrittfrequenz, Beinausschlag und seitliche Gewichtsverlagerung.
const GAITS = {
  axolotl:  { cadence: 0.92, stride: 0.56, sway: 0.085 },
  cat:      { cadence: 1.12, stride: 0.83, sway: 0.035 },
  bunny:    { cadence: 0.83, stride: 0.9,  sway: 0.02 },
  capybara: { cadence: 0.78, stride: 0.55, sway: 0.060 },
  fox:      { cadence: 1.16, stride: 0.91, sway: 0.045 },
  turtle:   { cadence: 0.63, stride: 0.52, sway: 0.095 },
  dragon:   { cadence: 1.00, stride: 0.72, sway: 0.055 },
}

// Tiefster Punkt eines lokalen Quaders nach der Transformation in den Modellraum.
function bottom(box, matrix) {
  const m = matrix.elements
  return m[13] + m[1] * (m[1] < 0 ? box.max.x : box.min.x)
    + m[5] * (m[5] < 0 ? box.max.y : box.min.y) + m[9] * (m[9] < 0 ? box.max.z : box.min.z)
}

export function defaultPose() {
  return {
    walk: 0, walkSpeed: 7, lie: 0, sleep: 0, back: 0, jump: 0, crouch: 0, squash: 0,
    headYaw: 0, headPitch: 0, headTilt: 0, eyeX: 0, eyeY: 0, eyes: 'auto', eyeOpen: 1, mouth: 0,
    wag: 0, wagSpeed: 9, gillsUp: 0, wave: 0, lean: 0, eat: 0, excite: 0,
    dance: 0, dBob: 0, dSway: 0, dNod: 0, dTilt: 0, dTwist: 0, dStep: 0, dPaw: 0,
  }
}

function buildModel(species, look) {
  const pal = resolvePalette(species, look.skin)
  const rig = species.model === 'axolotl' ? buildAxolotl(pal) : buildCritter(pal, species)
  rig.cosmetics = attachCosmetics(rig, look)
  return rig
}

/** Effekt-Stile eines Looks (Freude-, Schlaf-, Idle-Partikel). */
export function resolveEffects(look) {
  const pick = (slot) => {
    const item = ITEM_BY_ID[look[slot]]
    return item ? { particle: item.particle, colors: item.colors, rate: item.rate ?? 1, glow: !!item.glow } : DEFAULT_EFFECTS[slot]
  }
  return { love: pick('love'), sleep: pick('sleep'), aura: pick('aura') }
}

export function createPetAvatar({ speciesId, look = {} }) {
  let species = getSpecies(speciesId)
  let currentLook = { ...look }
  const object = new THREE.Group() // Position + Blickrichtung (yaw) in der Welt
  const pose = defaultPose()
  const cur = defaultPose()
  let rig = null
  let t = Math.random() * 10
  let phase = 0
  let wagPhase = 0
  let wingPhase = 0
  let breathPhase = Math.random() * Math.PI * 2
  let blinkT = 1 + Math.random() * 3
  let blinkPhase = 0
  let earTwitch = 1 + Math.random() * 4
  let twitchSide = 1
  const bodyMatrix = new THREE.Matrix4()
  const partMatrix = new THREE.Matrix4()
  const effects = { value: resolveEffects(currentLook) }

  function mount() {
    rig = buildModel(species, currentLook)
    rig.neckRest = rig.neck.position.clone()
    for (const leg of rig.legs) {
      leg.restY = leg.obj.position.y
      leg.box = leg.obj.children[0].userData.mainMesh.geometry.boundingBox
    }
    for (const seg of rig.tail) seg.userData.baseX = seg.rotation.x
    rig.root.scale.setScalar(VOXEL * (species.size ?? 1))
    object.add(rig.root)
    object.updateMatrixWorld(true)
  }
  mount()

  function setLook(nextLook, nextSpecies = species.id) {
    const n = { ...nextLook }
    const sameModel = nextSpecies === species.id && n.skin === currentLook.skin
    currentLook = n
    effects.value = resolveEffects(n)
    if (sameModel) {
      for (const c of rig.cosmetics) {
        c.parent?.remove(c)
        disposeObject(c)
      }
      rig.cosmetics = attachCosmetics(rig, n)
      return
    }
    species = getSpecies(nextSpecies)
    object.remove(rig.root)
    disposeObject(rig.root)
    mount()
  }

  const scale = () => VOXEL * (species.size ?? 1)

  function update(dt) {
    t += dt
    for (const [k, rate] of Object.entries(SMOOTH)) cur[k] += (pose[k] - cur[k]) * -Math.expm1(-dt * rate)
    cur.jump += (pose.jump - cur.jump) * -Math.expm1(-dt * 20)
    const r = rig
    const bodyY = r.dims.bodyY
    const legLen = r.dims.legLen

    // ---------- Gehen ----------
    const lie = Math.max(cur.lie, cur.sleep)
    const walk = cur.walk * (1 - lie) * (1 - cur.back)
    const gait = GAITS[species.id] ?? GAITS.cat
    phase += dt * pose.walkSpeed * gait.cadence * (0.35 + walk)
    const hop = species.hop
    const cycle = (phase / (Math.PI * 2)) % 1
    const flight = THREE.MathUtils.clamp((cycle - 0.28) / 0.6, 0, 1)
    const bound = hop ? 4 * flight * (1 - flight) * walk : 0
    const load = hop && cycle < 0.28 ? Math.sin(Math.PI * cycle / 0.28) * walk : 0
    const airborne = Math.min(1, cur.jump / (8 * scale()))
    let liftRotX = hop ? -Math.sin(2 * Math.PI * flight) * 0.15 * walk : Math.cos(2 * phase) * 0.022 * walk
    const liftRotZ = Math.sin(phase) * gait.sway * walk

    // ---------- Tanzen (Kanäle mit der Hüllkurve gewichtet) ----------
    const dn = cur.dance
    const dBob = cur.dBob * dn
    const dSway = cur.dSway * dn
    const dNod = cur.dNod * dn
    const dStep = cur.dStep * dn
    const dPaw = cur.dPaw * dn

    // ---------- Liegen / Schlafen / Rücken ----------
    liftRotX += cur.crouch * 0.1 - cur.wave * 0.18 + dNod * 0.05 - dPaw * 0.12

    // Rolle auf den Rücken (leicht seitlich, Bauch nach oben): Drehung um die Körpermitte,
    // die Körpermitte sinkt dabei auf Liegehöhe ab
    const roll = cur.back * Math.PI * 0.8
    const centerY = bodyY + (bodyY * 0.72 - bodyY) * cur.back
    const rollX = bodyY * Math.sin(roll)
    const rollY = centerY - bodyY * Math.cos(roll)

    r.lift.position.set(rollX, rollY, 0)
    r.lift.rotation.set(liftRotX, cur.dTwist * dn * 0.3, liftRotZ + roll + cur.lean * 0.1 + dSway * 0.17)
    const sq = cur.squash + load * 0.45
    r.lift.scale.set(1 + sq * 0.07, 1 - sq * 0.12, 1 + sq * 0.05)

    // Atmen (im Schlaf langsamer und tiefer)
    breathPhase += dt * (2.4 - cur.sleep)
    const breathe = Math.sin(breathPhase)
    r.body.scale.set(1 + 0.005 * breathe, 1 + (0.011 + cur.sleep * 0.013) * breathe, 1)

    // ---------- Beine ----------
    for (let i = 0; i < r.legs.length; i++) {
      const leg = r.legs[i]
      const diag = (leg.front ? 0 : Math.PI) + (leg.side > 0 ? Math.PI : 0)
      const step = phase + diag + (leg.front ? 0.24 : 0)
      const swing = Math.max(0, Math.cos(step))
      let rx = -Math.sin(step) * gait.stride * walk
      if (hop) rx = walk * Math.sin(2 * Math.PI * flight) * (leg.front ? 0.65 : -1.05) + load * (leg.front ? -0.25 : 0.55)
      // Tanzen: in die Knie gehen (alle Beine) und Füße abwechselnd heben (eine Seite bleibt am Boden)
      const lift = Math.max(0, dStep * leg.side)
      leg.obj.position.y = leg.restY + (hop ? bound * 0.4 : swing * swing * walk * 0.85)
        + cur.crouch * legLen * 0.42 + lie * legLen * 0.32 + load * 0.65 + dBob * legLen * 0.38 + lift * legLen * 0.3
      rx += airborne * (leg.front ? -0.48 : 0.72) + (leg.front ? -1 : 1) * lift * 0.3
      let rz = 0
      // Liegen: Beine seitlich nach vorne/hinten ausstrecken
      rx += (leg.front ? -1 : 1) * lie * 0.95
      rz += leg.side * lie * 0.9
      // Auf dem Rücken: in der Luft strampeln
      rx += Math.sin(t * 7 + i * 1.7) * 0.45 * cur.back
      // Winken: rechtes Vorderbein
      if (leg.front && leg.side > 0 && cur.wave > 0.01) {
        rx = rx * (1 - cur.wave) - cur.wave * (1.9 + Math.sin(t * 11) * 0.35)
        rz -= cur.wave * 0.35
      }
      // Tanzen: Pfote im Takt hochreißen
      if (leg.front && leg.side > 0 && dPaw > 0.01) {
        rx = rx * (1 - dPaw) - dPaw * 1.7
        rz -= dPaw * 0.3
      }
      leg.obj.rotation.set(rx, 0, rz)
    }

    // ---------- Kopf ----------
    const yaw = THREE.MathUtils.clamp(cur.headYaw, -1.0, 1.0)
    r.neck.rotation.y = yaw * 0.6
    const chew = (1 - Math.cos(t * 12)) / 2
    const eatBob = cur.eat * (0.10 + chew * chew * 0.38)
    r.neck.position.copy(r.neckRest)
    if (species.critter?.shell) r.neck.position.z -= lie * 3.2
    r.neck.position.y += cur.eat * (0.1 - 0.35 * chew)
    const sleepHead = cur.sleep * 0.22
    r.head.rotation.set(-THREE.MathUtils.clamp(cur.headPitch, -0.6, 0.7) + lie * 0.12 + sleepHead + eatBob + cur.crouch * 0.15 - liftRotX * 0.45 + dNod * 0.5,
      yaw * 0.4, cur.headTilt + cur.lean * 0.2 + cur.sleep * 0.18 - cur.back * 0.45 - liftRotZ * 0.4 + cur.dTilt * dn * 0.32)

    // Erst die Kontaktpose auf den Boden setzen, dann die tatsächliche Sprunghöhe addieren.
    r.lift.updateMatrix()
    r.body.updateMatrix()
    bodyMatrix.multiplyMatrices(r.lift.matrix, r.body.matrix)
    r.neck.updateMatrix()
    r.head.updateMatrix()
    partMatrix.copy(bodyMatrix).multiply(r.neck.matrix).multiply(r.head.matrix)
    let floor = Infinity
    for (const hp of r.hitParts) floor = Math.min(floor, bottom(hp.box, hp.part === 'head' ? partMatrix : bodyMatrix))
    for (const leg of r.legs) {
      leg.obj.updateMatrix()
      floor = Math.min(floor, bottom(leg.box, partMatrix.multiplyMatrices(bodyMatrix, leg.obj.matrix)))
    }
    r.lift.position.y += bound * 2.8 + cur.jump / scale() - floor

    // ---------- Augen ----------
    blinkT -= dt
    if (blinkT <= 0) {
      blinkPhase = 0.16
      blinkT = 2 + Math.random() * 4.5
      if (Math.random() < 0.2) blinkT = 0.3 // Doppelblinzeln
    }
    let open = cur.eyeOpen
    if (blinkPhase > 0) {
      blinkPhase -= dt
      open = Math.min(open, Math.abs(blinkPhase - 0.08) / 0.08)
    }
    const mode = pose.eyes === 'auto' && cur.sleep > 0.6 ? 'closed' : pose.eyes
    for (const eye of r.eyes) {
      const happy = mode === 'happy'
      const closed = mode === 'closed' || (!happy && open < 0.18)
      eye.open.visible = !happy && !closed
      eye.closed.visible = closed && !happy
      eye.happy.visible = happy
      eye.open.scale.y = Math.max(0.15, open)
      eye.open.position.set(cur.eyeX * 0.35, cur.eyeY * 0.3, 0)
    }

    // ---------- Mäulchen ----------
    const mouthOpen = Math.max(cur.mouth, cur.eat * (1 - chew))
    r.mouth.visible = mouthOpen > 0.06
    r.mouth.scale.set(0.7 + mouthOpen * 0.4, Math.max(0.01, mouthOpen * 1.6), 1)

    // ---------- Schwanz ----------
    const wagAmp = cur.wag
    wagPhase += dt * pose.wagSpeed
    for (let i = 0; i < r.tail.length; i++) {
      const seg = r.tail[i]
      const k = i + 1
      const idle = Math.sin(t * 1.4 - i * 0.7) * 0.07
      const wag = Math.sin(wagPhase - i * 0.85) * wagAmp * (0.22 + i * 0.07)
      const wave = Math.sin(phase - i * 0.8) * (species.model === 'axolotl' ? 0.28 : 0.12) * walk
      const curl = cur.sleep * 0.32 + lie * 0.08
      seg.rotation.y = idle + wag + wave + curl
      seg.rotation.x = seg.userData.baseX + Math.sin(t * 0.9 + k) * 0.03 - cur.back * 0.1 + (bound + airborne) * 0.09
    }

    // ---------- Kiemen / Ohren / Flügel ----------
    earTwitch -= dt
    if (earTwitch < 0) {
      earTwitch = 3 + Math.random() * 5
      twitchSide = -twitchSide
    }
    const twitch = earTwitch < 0.3 ? Math.sin(earTwitch / 0.3 * Math.PI * 2) * Math.sin(earTwitch / 0.3 * Math.PI) * 0.24 : 0
    wingPhase += dt * (3 + cur.excite * 5 + airborne * 5)
    for (const f of r.flaps) {
      const excite = 1 + cur.excite * 1.5
      const s = Math.sin((f.kind === 'wing' ? wingPhase : breathPhase * f.speed / 2.4) + f.phase)
      if (f.kind === 'gill') {
        f.obj.rotation.set(f.base.x + s * f.amp * 0.5, f.base.y, f.base.z + f.side * (s * f.amp * excite - cur.gillsUp * 0.22 + cur.sleep * 0.15))
      } else if (f.kind === 'ear') {
        f.obj.rotation.set(f.base.x + s * f.amp * 0.3 - cur.gillsUp * 0.15 - cur.sleep * 0.35 - bound * 0.36 - airborne * 0.25 + dNod * 0.25,
          f.base.y, f.base.z + f.side * ((f.side === twitchSide ? twitch * (1 - lie) : 0) - cur.gillsUp * 0.1))
      } else if (f.kind === 'wing') {
        f.obj.rotation.set(f.base.x, f.base.y, f.base.z + f.side * (s * f.amp * (0.35 + cur.excite + airborne) + lie * 0.55))
      }
    }

    // ---------- Animierte Cosmetics ----------
    for (const c of r.cosmetics) {
      c.traverse((o) => {
        const a = o.userData.anim
        if (!a) return
        if (a === 'flap') o.rotation.z = o.userData.base.z + o.userData.side * Math.sin(t * (4 + cur.excite * 6)) * 0.22
        else if (a === 'sway') o.rotation.x = Math.sin(t * 2.2) * 0.05 + walk * 0.3 + cur.jump * 2
        else if (a === 'float') o.position.y = 4 + Math.sin(t * 2) * 0.45
      })
    }
  }

  const tmp = new THREE.Vector3()
  /** Weltposition eines Ankers bzw. markanter Punkte (für Partikel, Futter, Kamera). */
  function point(name, out = new THREE.Vector3()) {
    object.updateMatrixWorld(true)
    if (name === 'headTop') {
      rig.anchors.hat.getWorldPosition(out)
      out.y += 4 * scale()
      return out
    }
    if (name === 'center') return rig.body.getWorldPosition(out)
    const a = rig.anchors[name]
    return a ? a.getWorldPosition(out) : object.getWorldPosition(out)
  }

  const inv = new THREE.Matrix4()
  const localRay = new THREE.Ray()
  /** Trefferprüfung gegen einfache Hüllquader (Kopf, Körper) – billig genug für jede Mausbewegung. */
  function hit(ray) {
    object.updateMatrixWorld(true)
    let best = null
    for (const hp of rig.hitParts) {
      inv.copy(hp.obj.matrixWorld).invert()
      localRay.copy(ray).applyMatrix4(inv)
      const p = localRay.intersectBox(hp.box, tmp)
      if (!p) continue
      p.applyMatrix4(hp.obj.matrixWorld)
      const d = p.distanceTo(ray.origin)
      if (!best || d < best.distance) best = { part: hp.part, distance: d, point: p.clone() }
    }
    return best
  }

  /** Bildschirmrechteck (für die Klickfläche des Desktop Pets). */
  const box = new THREE.Box3()
  function worldBox(out = box) {
    out.makeEmpty()
    object.updateMatrixWorld(true)
    for (const hp of rig.hitParts) {
      const b = hp.box.clone().applyMatrix4(hp.obj.matrixWorld)
      out.union(b)
    }
    return out
  }

  function dispose() {
    object.remove(rig.root)
    disposeObject(rig.root)
  }

  return {
    object,
    pose,
    current: cur,
    update,
    setLook,
    point,
    hit,
    worldBox,
    dispose,
    get species() {
      return species
    },
    get effects() {
      return effects.value
    },
    get length() {
      return rig.dims.length * scale()
    },
    get height() {
      return rig.dims.height * scale()
    },
  }
}
