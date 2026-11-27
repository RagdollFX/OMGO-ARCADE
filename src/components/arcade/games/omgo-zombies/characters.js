// OMGO ZOMBIES: Block-Figuren. Die Zombies werden als Horde mit InstancedMesh gezeichnet
// (ein Mesh pro Körperteil für alle Gegner), der Spieler ist eine eigene Figur mit Waffenmodellen.
//
// Alle Figuren haben dasselbe Skelett: Beine, Körper, Arme, Kopf. Jedes Teil dreht sich um ein
// Gelenk (pivot); die Box liegt um offset vom Gelenk verschoben. Blickrichtung ist +z.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// ---------- Skelett der Zombies ----------
const RIG = [
  { name: 'legL', size: [0.24, 0.52, 0.28], pivot: [-0.15, 0.52, 0], offset: [0, -0.26, 0], color: 'pants' },
  { name: 'legR', size: [0.24, 0.52, 0.28], pivot: [0.15, 0.52, 0], offset: [0, -0.26, 0], color: 'pants' },
  { name: 'body', size: [0.6, 0.56, 0.36], pivot: [0, 0.52, 0], offset: [0, 0.28, 0], color: 'shirt' },
  { name: 'armL', size: [0.18, 0.54, 0.2], pivot: [-0.4, 1.0, 0], offset: [0, -0.22, 0], color: 'skin' },
  { name: 'armR', size: [0.18, 0.54, 0.2], pivot: [0.4, 1.0, 0], offset: [0, -0.22, 0], color: 'skin' },
  { name: 'head', size: [0.64, 0.62, 0.62], pivot: [0, 1.08, 0], offset: [0, 0.31, 0], color: 'skin', round: true },
  { name: 'mouth', size: [0.32, 0.12, 0.04], pivot: [0, 1.08, 0], offset: [0, 0.16, 0.315], color: 'mouth' },
  { name: 'eyeL', size: [0.16, 0.1, 0.04], pivot: [0, 1.08, 0], offset: [-0.15, 0.39, 0.315], color: 'eye', glow: true },
  { name: 'eyeR', size: [0.16, 0.1, 0.04], pivot: [0, 1.08, 0], offset: [0.15, 0.39, 0.315], color: 'eye', glow: true },
  // Leuchtende Stacheln auf dem Rücken, nur beim Boss sichtbar
  { name: 'spine1', size: [0.1, 0.34, 0.1], pivot: [-0.18, 0.95, -0.18], offset: [0, 0.12, 0], color: 'eye', glow: true, boss: true },
  { name: 'spine2', size: [0.12, 0.46, 0.12], pivot: [0, 1.02, -0.18], offset: [0, 0.16, 0], color: 'eye', glow: true, boss: true },
  { name: 'spine3', size: [0.1, 0.34, 0.1], pivot: [0.18, 0.95, -0.18], offset: [0, 0.12, 0], color: 'eye', glow: true, boss: true },
]

// Farbsatz eines Gegnertyps, Augen überhell für den Bloom
export function enemyPalette(type) {
  return {
    skin: new THREE.Color(type.skin),
    shirt: new THREE.Color(type.shirt),
    pants: new THREE.Color(type.pants),
    mouth: new THREE.Color(0x2a0710),
    eye: new THREE.Color(type.eye).multiplyScalar(3),
  }
}

const WHITE = new THREE.Color(4, 4, 4)
const CHARGE = new THREE.Color(1.6, 0.15, 0.3)
const tmpColor = new THREE.Color()
const root = new THREE.Matrix4()
const part = new THREE.Matrix4()
const rot = new THREE.Matrix4()
const euler = new THREE.Euler()
const quat = new THREE.Quaternion()
const pos = new THREE.Vector3()
const scl = new THREE.Vector3()
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)

/**
 * Horde: zeichnet bis zu max Gegner. render() bekommt die Liste der Gegner mit
 * x, z, yaw, scale, palette, phase (Laufzyklus), attack (0..1), flash (0..1), dying (0..1), boss.
 */
export function createCrowd(scene, max) {
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 })
  const glowMat = new THREE.MeshBasicMaterial({ toneMapped: false })
  const meshes = RIG.map((p) => {
    const geometry = p.round
      ? new RoundedBoxGeometry(...p.size, 2, 0.05)
      : new THREE.BoxGeometry(...p.size)
    geometry.translate(...p.offset)
    const mesh = new THREE.InstancedMesh(geometry, p.glow ? glowMat : bodyMat, max)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.setColorAt(0, WHITE)
    mesh.castShadow = !p.glow
    mesh.receiveShadow = !p.glow
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return mesh
  })

  // Drehung der Gelenke je nach Teil
  function jointRotation(p, e, time) {
    const swing = Math.sin(e.phase) * 0.65
    switch (p.name) {
      case 'legL':
        return [swing, 0, 0]
      case 'legR':
        return [-swing, 0, 0]
      case 'armL':
      case 'armR': {
        // Zombie-Arme nach vorn, beim Angriff ausholen und zuschlagen
        const side = p.name === 'armL' ? 1 : -1
        const strike = Math.sin(e.attack * Math.PI)
        return [-1.45 + Math.sin(e.phase + side) * 0.14 - strike * 0.9, 0, side * 0.08]
      }
      case 'body':
        return [0.08, 0, Math.sin(e.phase) * 0.05]
      default:
        // Kopf und Gesicht wackeln
        return [0.1, Math.sin(time * 1.3 + e.seed) * 0.25, Math.sin(e.phase * 0.5 + e.seed) * 0.12]
    }
  }

  function render(enemies, time) {
    const count = Math.min(max, enemies.length)
    for (let i = 0; i < count; i++) {
      const e = enemies[i]
      const d = e.dying
      const fall = d * d * (3 - 2 * d)
      euler.set(-fall * Math.PI * 0.5 + e.lean, e.yaw, 0, 'YXZ')
      quat.setFromEuler(euler)
      const bob = Math.abs(Math.sin(e.phase)) * 0.06 * e.scale
      pos.set(e.x, bob - fall * 0.25 * e.scale + e.lift, e.z)
      scl.setScalar(e.scale * (1 + e.flash * 0.06))
      root.compose(pos, quat, scl)

      RIG.forEach((p, k) => {
        const mesh = meshes[k]
        if (p.boss && !e.boss) {
          mesh.setMatrixAt(i, HIDDEN)
          return
        }
        const [rx, ry, rz] = jointRotation(p, e, time)
        rot.makeRotationFromEuler(euler.set(rx, ry, rz))
        part.makeTranslation(...p.pivot).multiply(rot)
        mesh.setMatrixAt(i, part.premultiply(root))

        tmpColor.copy(e.palette[p.color])
        if (p.glow) tmpColor.multiplyScalar(1 - d * 0.9 + (e.charge ?? 0) * 1.5)
        else if (e.charge) tmpColor.lerp(CHARGE, e.charge * 0.6)
        if (e.flash > 0) tmpColor.lerp(WHITE, e.flash * 0.7)
        mesh.setColorAt(i, tmpColor)
      })
    }
    for (const mesh of meshes) {
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }

  return {
    render,
    dispose() {
      meshes.forEach((m) => {
        scene.remove(m)
        m.geometry.dispose()
        m.dispose()
      })
      bodyMat.dispose()
      glowMat.dispose()
    },
  }
}

// ---------- Spielfigur ----------
// Gelber Würfelkopf mit leuchtenden Augen, roter Schal, dunkle Rüstung – wie auf dem Icon.
export function createPlayerModel(scene) {
  const disposables = []
  const keep = (x) => (disposables.push(x), x)
  const std = (color, extra = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra }))

  const yellow = keep(
    new THREE.MeshPhysicalMaterial({ color: 0xffbe1a, roughness: 0.35, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.15 }),
  )
  const armor = std(0x2a2d44, { metalness: 0.5, roughness: 0.4 })
  const pants = std(0x3a2e2a)
  const boot = std(0x1c1a22)
  const scarf = std(0xe0232f, { roughness: 0.7 })
  const dark = std(0x16141e)
  const gunMetal = std(0x3a3d52, { metalness: 0.85, roughness: 0.3 })
  const eyeGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7ff4ff).multiplyScalar(3), toneMapped: false }))
  const orangeGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa020).multiplyScalar(2.5), toneMapped: false }))
  const cyanGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x45f0ff).multiplyScalar(2.5), toneMapped: false }))
  const barrelRed = std(0xc0262b, { metalness: 0.6, roughness: 0.35 })
  const wood = std(0x6b4a2a, { roughness: 0.8 })

  const box = (w, h, d, mat, x = 0, y = 0, z = 0, round = 0) => {
    const geometry = keep(round ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d))
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    return mesh
  }
  const joint = (x, y, z, ...children) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    if (children.length) g.add(...children)
    return g
  }

  const model = new THREE.Group()
  const body = new THREE.Group()
  model.add(body)

  const legL = joint(-0.15, 0.52, 0, box(0.25, 0.4, 0.28, pants, 0, -0.2, 0), box(0.27, 0.16, 0.34, boot, 0, -0.44, 0.03))
  const legR = joint(0.15, 0.52, 0, box(0.25, 0.4, 0.28, pants, 0, -0.2, 0), box(0.27, 0.16, 0.34, boot, 0, -0.44, 0.03))
  const torso = joint(
    0, 0.52, 0,
    box(0.62, 0.56, 0.38, armor, 0, 0.28, 0, 0.04),
    box(0.66, 0.1, 0.42, wood, 0, 0.05, 0), // Gürtel
    box(0.12, 0.6, 0.06, dark, 0.12, 0.3, 0.2), // Gurt
  )
  const armL = joint(-0.42, 1.0, 0, box(0.2, 0.5, 0.22, armor, 0, -0.2, 0), box(0.22, 0.16, 0.24, yellow, 0, -0.06, 0))
  const armR = joint(0.42, 1.0, 0, box(0.2, 0.5, 0.22, armor, 0, -0.2, 0), box(0.22, 0.16, 0.24, yellow, 0, -0.06, 0))

  // Kopf mit Gesicht
  const head = joint(
    0, 1.1, 0,
    box(0.72, 0.68, 0.68, yellow, 0, 0.34, 0, 0.07),
    box(0.17, 0.12, 0.04, eyeGlow, -0.16, 0.4, 0.34),
    box(0.17, 0.12, 0.04, eyeGlow, 0.16, 0.4, 0.34),
    box(0.3, 0.12, 0.03, dark, 0, 0.17, 0.34),
  )
  const browL = box(0.22, 0.06, 0.04, dark, -0.16, 0.52, 0.35)
  browL.rotation.z = -0.35
  const browR = box(0.22, 0.06, 0.04, dark, 0.16, 0.52, 0.35)
  browR.rotation.z = 0.35
  head.add(browL, browR)

  // Schal: Kragen und zwei flatternde Enden
  const collar = box(0.7, 0.14, 0.46, scarf, 0, 1.1, 0)
  const tail1 = joint(0.1, 1.12, -0.22, box(0.2, 0.08, 0.55, scarf, 0, 0, -0.27))
  const tail2 = joint(-0.08, 1.08, -0.22, box(0.16, 0.07, 0.45, scarf, 0, 0, -0.22))
  body.add(legL, legR, torso, armL, armR, head, collar, tail1, tail2)

  // Waffenmodelle, je Waffe eine Gruppe; vorne in Brusthöhe gehalten
  const gunMount = joint(0.08, 0.86, 0.42)
  body.add(gunMount)
  const muzzles = {}
  const gun = (id, length, ...parts) => {
    const g = new THREE.Group()
    g.add(...parts)
    g.visible = false
    gunMount.add(g)
    muzzles[id] = length
    return g
  }
  const redGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a1a).multiplyScalar(2.5), toneMapped: false }))
  const pinkGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3dd8).multiplyScalar(2.5), toneMapped: false }))
  const yellowGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe14d).multiplyScalar(2.5), toneMapped: false }))
  const guns = {
    pistol: gun('pistol', 0.4, box(0.12, 0.14, 0.38, gunMetal, 0, 0, 0.12), box(0.1, 0.18, 0.1, dark, 0, -0.12, 0)),
    smg: gun(
      'smg', 0.52,
      box(0.14, 0.16, 0.5, gunMetal, 0, 0, 0.16),
      box(0.08, 0.28, 0.08, dark, 0, -0.18, 0.1),
      box(0.15, 0.04, 0.16, orangeGlow, 0, 0.09, 0.12),
    ),
    shotgun: gun(
      'shotgun', 0.82,
      box(0.12, 0.12, 0.62, gunMetal, 0, 0.02, 0.36),
      box(0.14, 0.16, 0.32, wood, 0, -0.03, -0.04),
      box(0.13, 0.08, 0.22, wood, 0, -0.08, 0.38),
    ),
    dragon: gun(
      'dragon', 0.86,
      box(0.14, 0.14, 0.66, gunMetal, 0, 0.02, 0.38),
      box(0.15, 0.16, 0.32, dark, 0, -0.03, -0.04),
      box(0.16, 0.05, 0.5, redGlow, 0, 0.1, 0.36),
      box(0.17, 0.17, 0.06, orangeGlow, 0, 0.02, 0.7),
    ),
    rifle: gun(
      'rifle', 0.86,
      box(0.12, 0.15, 0.78, gunMetal, 0, 0.02, 0.34),
      box(0.1, 0.24, 0.1, dark, 0, -0.16, 0.2),
      box(0.13, 0.15, 0.24, dark, 0, -0.02, -0.12),
      box(0.13, 0.04, 0.3, yellowGlow, 0, 0.1, 0.3),
    ),
    minigun: gun(
      'minigun', 0.95,
      box(0.26, 0.26, 0.4, gunMetal, 0, 0, 0.04, 0.05),
      box(0.07, 0.07, 0.8, gunMetal, -0.06, 0.05, 0.5),
      box(0.07, 0.07, 0.8, gunMetal, 0.06, 0.05, 0.5),
      box(0.07, 0.07, 0.8, gunMetal, 0, -0.06, 0.5),
      box(0.24, 0.24, 0.05, yellowGlow, 0, 0, 0.82),
    ),
    sniper: gun(
      'sniper', 1.1,
      box(0.1, 0.12, 1.1, gunMetal, 0, 0.02, 0.48),
      box(0.14, 0.18, 0.3, wood, 0, -0.03, -0.1),
      box(0.08, 0.08, 0.32, dark, 0, 0.14, 0.22),
      box(0.09, 0.09, 0.04, cyanGlow, 0, 0.14, 0.39),
    ),
    flamer: gun(
      'flamer', 0.8,
      box(0.16, 0.16, 0.7, gunMetal, 0, 0, 0.3, 0.03),
      box(0.22, 0.3, 0.22, barrelRed, 0, -0.12, -0.06, 0.05),
      box(0.18, 0.18, 0.06, orangeGlow, 0, 0, 0.66),
    ),
    rocket: gun(
      'rocket', 0.9,
      box(0.24, 0.24, 1.0, gunMetal, 0, 0.12, 0.3, 0.04),
      box(0.26, 0.26, 0.08, orangeGlow, 0, 0.12, 0.8),
      box(0.08, 0.18, 0.1, dark, 0, -0.06, 0.1),
    ),
    cluster: gun(
      'cluster', 0.95,
      box(0.3, 0.3, 1.0, gunMetal, 0, 0.14, 0.3, 0.05),
      box(0.32, 0.32, 0.08, pinkGlow, 0, 0.14, 0.8),
      box(0.32, 0.06, 0.6, pinkGlow, 0, 0.3, 0.3),
      box(0.08, 0.18, 0.1, dark, 0, -0.06, 0.1),
    ),
  }

  model.traverse((o) => (o.castShadow = true))
  scene.add(model)

  let current = null
  let skin = { glow: 0, rainbow: false }
  const skinColor = new THREE.Color()
  return {
    model,
    // Kosmetischer Skin: { body, armor, eye, scarf, metal, glow, rainbow }
    setSkin(next) {
      skin = next
      yellow.color.set(next.body)
      yellow.metalness = next.metal ? 0.85 : 0.05
      yellow.roughness = next.metal ? 0.2 : 0.35
      armor.color.set(next.armor)
      scarf.color.set(next.scarf)
      eyeGlow.color.set(next.eye).multiplyScalar(3)
    },
    setWeapon(id) {
      if (current) guns[current].visible = false
      current = id
      guns[id].visible = true
    },
    // Weltposition der Mündung
    muzzle(target) {
      return gunMount.localToWorld(target.set(0, 0.02, muzzles[current] ?? 0.4))
    },
    // phase = Laufzyklus, moving = 0..1, recoil = 0..1, hurt = 0..1
    animate({ x, z, yaw, phase, moving, recoil, hurt, time, dead, blink = false }) {
      model.visible = !blink
      model.position.set(x, Math.abs(Math.sin(phase)) * 0.07 * moving, z)
      model.rotation.y = yaw
      const swing = Math.sin(phase) * 0.7 * moving
      legL.rotation.x = swing
      legR.rotation.x = -swing
      armL.rotation.set(-1.42, 0, 0.32)
      armR.rotation.set(-1.5, 0, -0.08)
      gunMount.position.z = 0.42 - recoil * 0.12
      torso.rotation.x = 0.05 + recoil * -0.06
      head.rotation.set(0, 0, 0)
      tail1.rotation.set(0.25 + Math.sin(time * 14) * 0.25 * (0.3 + moving), Math.sin(time * 9) * 0.3, 0)
      tail2.rotation.set(0.35 + Math.sin(time * 12 + 1) * 0.3 * (0.3 + moving), Math.sin(time * 8 + 2) * 0.35, 0)
      if (skin.rainbow) {
        yellow.color.setHSL((time * 0.15) % 1, 0.9, 0.55)
        scarf.color.setHSL((time * 0.15 + 0.5) % 1, 0.9, 0.5)
      }
      if (skin.glow) skinColor.copy(yellow.color).multiplyScalar(skin.glow * (0.8 + Math.sin(time * 4) * 0.2))
      else skinColor.setRGB(0, 0, 0)
      yellow.emissive.setRGB(skinColor.r + hurt * 0.9, skinColor.g, skinColor.b)
      if (dead) {
        body.rotation.x = -Math.PI / 2
        body.position.y = 0.2
      } else {
        body.rotation.x = 0
        body.position.y = 0
      }
    },
    dispose() {
      scene.remove(model)
      disposables.forEach((d) => d.dispose())
    },
  }
}
