// Darstellung und Animation einer Voxel-Figur (Rig aus assets/character.js).
//
// Prozedurale Animation statt Keyframes: Jede Haltung ist eine Funktion von Schrittphase, Tempo und Zustand.
// Alle Gelenkwinkel werden weich überblendet, Übergänge (Laufen → Stehen → Einsteigen) wirken dadurch natürlich.
//   idle      Atmen, leichtes Gewichtverlagern, Kopf schaut sich um
//   walk/run/sprint  Beinschwung mit Kniebeugung im Rückschwung, Gegenschwung der Arme, Rumpfneigung, Wippen
//   crouch    tiefe Hocke, kleine Schritte
//   dodge     Hechtrolle (ganzer Körper rotiert, Gliedmaßen angezogen)
//   seated    Fahrhaltung (Hände am Lenkrad)
//   enter/exit  Hinsetzen bzw. Aufstehen beim Ein-/Aussteigen
//   interact  Griff nach vorn (Tür, Gegenstand)
//   aim       Waffe im Anschlag (rechter Arm gestreckt, linker stützt; Langwaffen beidhändig)
//   swing     Nahkampf: Schlag (Fäuste) bzw. Schwung (Schläger), 0 … 1 Fortschritt
//   hands     Hände hoch (Festnahme)
//   reload    Nachladen: Waffe gesenkt und zur Brust gezogen
//   flinch    Treffer: kurzes Zusammenzucken (0 … 1, klingt ab)
// Waffe in der Hand: setWeapon(asset) hängt das Modell an den rechten Unterarm.
// Drehachsen: Rotation um x schwingt ein hängendes Glied mit negativem Winkel nach vorn (+z).
import * as THREE from 'three'

const JOINTS = [
  'hips',
  'torso',
  'head',
  'armL',
  'armR',
  'foreL',
  'foreR',
  'thighL',
  'thighR',
  'shinL',
  'shinR',
]

export function createCharacterView(asset, materials) {
  let weapon = null
  const root = new THREE.Group()
  const body = new THREE.Group() // für Rolle/Neigung des ganzen Körpers
  root.add(body)
  const pivots = {}
  // Teile in Hierarchie (Eltern zuerst)
  const order = [...asset.parts].sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0))
  const pending = new Map(order.map((p) => [p.name, p]))
  while (pending.size) {
    for (const [name, p] of pending) {
      if (p.parent && !pivots[p.parent]) continue
      const g = new THREE.Group()
      g.position.copy(p.pos)
      for (const [group, geo] of Object.entries(p.geometries)) {
        if (!geo) continue
        const m = new THREE.Mesh(geo, materials.forGroup(group, { actorMode: true }))
        m.castShadow = group !== 'emissive'
        m.receiveShadow = true
        g.add(m)
      }
      ;(p.parent ? pivots[p.parent] : body).add(g)
      pivots[name] = g
      pending.delete(name)
    }
  }
  const base = Object.fromEntries(JOINTS.map((j) => [j, pivots[j].position.clone()]))
  // aktuelle Winkel (x-Drehung) + Hüfthöhe/-neigung, werden überblendet
  const cur = { hipsY: 0, lean: 0, roll: 0, twist: 0, headYaw: 0, side: 0, fall: 0 }
  for (const j of JOINTS) cur[j] = 0
  const tgt = { ...cur }
  let phase = 0
  let idleT = 0
  let lookT = 0
  let lookGoal = 0

  /**
   * a: { gait, speed, crouch, dodge (0 … 1 Fortschritt), seated, enter (0 … 1), interact (0 … 1), turn (Drehrate) }
   */
  function animate(a, dt) {
    const sp = a.speed ?? 0
    const g = a.gait
    // Schrittphase: Schrittlänge je Gangart
    const stride = g === 'sprint' ? 2.3 : g === 'run' ? 1.75 : g === 'crouch' ? 0.75 : 1.15
    phase += (sp / stride) * Math.PI * dt
    idleT += dt
    for (const k of Object.keys(tgt)) tgt[k] = 0
    const s = Math.sin(phase)
    const c = Math.cos(phase)
    if (a.down) {
      // angefahren: liegt auf dem Rücken, Arme und Beine locker
      tgt.fall = -1.5
      tgt.armL = -2.4
      tgt.armR = -2.0
      tgt.foreL = -0.4
      tgt.thighL = -0.3
      tgt.thighR = 0.15
      tgt.shinL = 0.5
      tgt.headYaw = 0.4
    } else if (a.seated || a.enter > 0) {
      const k = a.seated ? 1 : a.enter
      tgt.thighL = tgt.thighR = -1.45 * k
      tgt.shinL = tgt.shinR = 1.35 * k
      tgt.armL = tgt.armR = -1.05 * k
      tgt.foreL = tgt.foreR = -0.45 * k
      tgt.hipsY = -0.5 * k
      tgt.lean = -0.08 * k
      tgt.torso = 0.06 * k
      tgt.headYaw = a.seated ? Math.sin(idleT * 0.4) * 0.15 : 0
    } else if (g === 'dodge') {
      const t = a.dodge ?? 0
      tgt.roll = t * Math.PI * 2
      const tuck = Math.sin(Math.min(1, t * 1.2) * Math.PI)
      tgt.thighL = tgt.thighR = -1.7 * tuck
      tgt.shinL = tgt.shinR = 2.0 * tuck
      tgt.armL = tgt.armR = -1.2 * tuck
      tgt.foreL = tgt.foreR = -1.4 * tuck
      tgt.torso = 0.5 * tuck
      tgt.hipsY = -0.45 * tuck
    } else if (g === 'idle' || g === 'crouch-idle') {
      const br = Math.sin(idleT * 1.6)
      tgt.torso = br * 0.02
      tgt.armL = 0.04 + br * 0.03
      tgt.armR = 0.04 - br * 0.03
      tgt.foreL = tgt.foreR = -0.12
      tgt.side = Math.sin(idleT * 0.35) * 0.02
      lookT -= dt
      if (lookT <= 0) {
        lookT = 2 + Math.random() * 3
        lookGoal = (Math.random() - 0.5) * 0.9
      }
      tgt.headYaw = lookGoal
    } else {
      const amp = g === 'sprint' ? 1.05 : g === 'run' ? 0.78 : g === 'crouch' ? 0.35 : 0.45
      const knee = g === 'sprint' ? 1.6 : g === 'run' ? 1.25 : 0.7
      tgt.thighL = -s * amp
      tgt.thighR = s * amp
      // Knie beugt im Rückschwung und beim Durchschwingen
      tgt.shinL = Math.max(0, -c) * knee * 0.8 + Math.max(0, s) * knee * 0.35 + 0.08
      tgt.shinR = Math.max(0, c) * knee * 0.8 + Math.max(0, -s) * knee * 0.35 + 0.08
      const arm = g === 'sprint' ? 0.95 : g === 'run' ? 0.7 : 0.32
      tgt.armL = s * arm
      tgt.armR = -s * arm
      const elbow = g === 'sprint' ? -1.45 : g === 'run' ? -1.15 : -0.25
      tgt.foreL = elbow + Math.max(0, -s) * 0.25
      tgt.foreR = elbow + Math.max(0, s) * 0.25
      tgt.lean = g === 'sprint' ? 0.28 : g === 'run' ? 0.14 : 0.04
      tgt.hipsY = -Math.abs(c) * (g === 'sprint' ? 0.06 : g === 'run' ? 0.05 : 0.025)
      tgt.twist = s * (g === 'walk' ? 0.08 : 0.12)
      tgt.side = (a.turn ?? 0) * -0.04
    }
    if (a.crouch && !a.seated && g !== 'dodge') {
      tgt.hipsY += -0.34
      tgt.thighL += -0.95
      tgt.thighR += -0.95
      tgt.shinL += 1.5
      tgt.shinR += 1.5
      tgt.lean += 0.32
      tgt.armL += -0.25
      tgt.armR += -0.25
    }
    if (a.aim && !a.seated && !a.down && g !== 'dodge') {
      tgt.armR = -1.52
      tgt.foreR = 0
      tgt.armL = a.twoHand ? -1.35 : -1.1
      tgt.foreL = a.twoHand ? -0.2 : -0.5
      tgt.twist = 0
      tgt.lean = Math.min(tgt.lean, 0.06)
    }
    if (a.swing > 0 && !a.seated && !a.down) {
      const t = a.swing
      if (a.swingKind === 'bat') {
        // Ausholen über die Schulter, dann kräftig nach vorn durchziehen
        const k = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65
        tgt.armR = t < 0.35 ? -2.6 * k : -2.6 + ((t - 0.35) / 0.65) * 2.2
        tgt.armL = tgt.armR * 0.8
        tgt.foreR = tgt.foreL = -0.3
        tgt.twist = t < 0.35 ? 0.5 * k : 0.5 - ((t - 0.35) / 0.65) * 1.1
      } else {
        // Gerade: Faust schnellt nach vorn und zurück
        const k = Math.sin(Math.min(1, t) * Math.PI)
        tgt.armR = -1.45 * k + tgt.armR * (1 - k)
        tgt.foreR = -1.4 * (1 - k)
        tgt.armL = -0.5
        tgt.foreL = -1.6
        tgt.twist = -0.35 * k
      }
    }
    if (a.reload > 0 && !a.seated && !a.down) {
      const k = Math.sin(Math.min(1, a.reload) * Math.PI)
      tgt.armR = -0.7 * k
      tgt.foreR = -1.5 * k
      tgt.armL = -0.9 * k
      tgt.foreL = -1.3 * k
      tgt.headYaw = 0
      tgt.lean = Math.max(tgt.lean, 0.15 * k)
    }
    if (a.flinch > 0 && !a.seated) {
      tgt.lean += -0.35 * a.flinch
      tgt.side += (Math.sin(idleT * 40) > 0 ? 0.08 : -0.08) * a.flinch
    }
    if (a.hands) {
      tgt.armL = tgt.armR = -2.95
      tgt.foreL = tgt.foreR = -0.35
    }
    if (a.interact > 0) {
      const k = Math.sin(Math.min(1, a.interact) * Math.PI)
      tgt.armR = -1.3 * k + tgt.armR * (1 - k)
      tgt.foreR = -0.3 * k + tgt.foreR * (1 - k)
    }
    // überblenden
    const rate = g === 'dodge' ? 30 : 14
    const f = 1 - Math.exp(-rate * dt)
    for (const k of Object.keys(cur)) cur[k] += (tgt[k] - cur[k]) * (k === 'roll' ? 1 : f)
    if (g !== 'dodge') cur.roll = 0
    // anwenden
    const P = pivots
    P.hips.position.y = base.hips.y + cur.hipsY
    P.hips.rotation.y = cur.twist * 0.5
    P.torso.rotation.set(cur.lean + cur.torso, -cur.twist, cur.side)
    P.head.rotation.set(-cur.lean * 0.6, cur.headYaw, 0)
    for (const j of ['armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR'])
      P[j].rotation.x = cur[j]
    P.armL.rotation.z = 0.06
    P.armR.rotation.z = -0.06
    body.rotation.x = cur.roll + cur.fall
    body.position.y =
      (g === 'dodge' ? Math.sin((a.dodge ?? 0) * Math.PI) * 0.25 : 0) - cur.fall * 0.1
    return phase
  }

  /** Waffe in die rechte Hand (asset = Bibliothekseintrag 'item:…' oder null) */
  function setWeapon(item) {
    if (weapon) {
      pivots.foreR.remove(weapon)
      weapon = null
    }
    if (!item) return
    weapon = new THREE.Group()
    for (const p of item.parts)
      for (const [group, geo] of Object.entries(p.geometries)) {
        if (!geo) continue
        const m = new THREE.Mesh(geo, materials.forGroup(group, { actorMode: true }))
        m.castShadow = true
        weapon.add(m)
      }
    // Griff in der Hand (Unterarm 11 Voxel à 1/32 m, Hand unten)
    weapon.position.set(0, -9 / 32, 0)
    pivots.foreR.add(weapon)
  }

  return {
    root,
    pivots,
    animate,
    setWeapon,
    /** Füße setzen gerade auf (für Schrittgeräusche): gibt die Phase zurück */
    get phase() {
      return phase
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
