// Der Farmer: Voxel-Rig mit prozeduralen Animationen (Idle-Atmen, Gehen, Rennen, Hacken, Gießen, Pflanzen,
// Ernten, Holz hacken, Steine abbauen, Interagieren, Sitzen) und die Bewegung durch die Welt
// (kamerarelativ, mit Kollisionen und automatischem Hinlaufen zu entfernten Zielen).
import * as THREE from 'three'
import { assetGroup } from '../render/materials.js'
import { PLAYER, VOXEL } from '../shared/config.js'

const ease = (t) => t * t * (3 - 2 * t)
const lerp = (a, b, t) => a + (b - a) * t
// Bildschirmrichtungen der Iso-Kamera in der Welt
const SCREEN_UP = new THREE.Vector2(-Math.SQRT1_2, -Math.SQRT1_2)
const SCREEN_RIGHT = new THREE.Vector2(Math.SQRT1_2, -Math.SQRT1_2)

const ANIMS = {
  hoe: { dur: 0.56, impact: 0.6, tool: 'hoe' },
  chop: { dur: 0.5, impact: 0.6, tool: 'axe' },
  mine: { dur: 0.56, impact: 0.6, tool: 'pickaxe' },
  water: { dur: 0.85, impact: 0.36, tool: 'can' },
  plant: { dur: 0.5, impact: 0.55, tool: 'seeds' },
  harvest: { dur: 0.55, impact: 0.42 },
  interact: { dur: 0.42, impact: 0.45 },
  pet: { dur: 0.7, impact: 0.35 },
}

export function createPlayer({
  scene,
  library,
  materials,
  collision,
  particles,
  audio,
  getState,
  surfaceAt,
}) {
  const root = new THREE.Group()
  const rig = assetGroup(library.get('farmer'), materials)
  const body = new THREE.Group() // wippt beim Gehen (Rumpf, Arme, Kopf)
  const p = rig.parts
  for (const name of ['torso', 'armL', 'armR', 'head']) body.add(p[name])
  root.add(p.legL, p.legR, body)
  scene.add(root)
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  // Werkzeuge in der rechten Hand
  const tools = {}
  for (const t of ['hoe', 'axe', 'pickaxe', 'can', 'seeds']) {
    const asset = library.get(`tool:${t}`)
    if (!asset) continue
    const g = assetGroup(asset, materials).root
    g.position.set(0, -10.5 * VOXEL, 0.5 * VOXEL)
    g.visible = false
    g.traverse((o) => o.isMesh && (o.castShadow = true))
    p.armR.add(g)
    tools[t] = g
  }

  const state = getState()
  const me = {
    root,
    x: state.player.x,
    z: state.player.z,
    yaw: state.player.dir ?? 0,
    vx: 0,
    vz: 0,
    moving: false,
    running: false,
    phase: 0,
    idleT: 0,
    action: null,
    walk: null,
    sitting: null,
    headYaw: 0,
    headGoal: 0,
    headTimer: 2,
  }
  const fixed = collision.unstuck(me.x, me.z, PLAYER.radius)
  me.x = fixed.x
  me.z = fixed.z

  function faceTo(x, z) {
    const dx = x - me.x
    const dz = z - me.z
    if (Math.hypot(dx, dz) > 0.05) me.yaw = Math.atan2(dx, dz)
  }

  /** Aktion mit Animation starten; onImpact wird im Moment des Treffers aufgerufen. */
  function startAction(anim, onImpact, target) {
    if (me.action || me.sitting) return false
    const a = ANIMS[anim] ?? ANIMS.interact
    if (target) faceTo(target.x, target.z)
    me.walk = null
    me.action = { anim, t: 0, ...a, onImpact, fired: false, target }
    if (a.tool && tools[a.tool]) tools[a.tool].visible = true
    return true
  }

  /** Zu einem Ziel laufen, bis es in Reichweite ist */
  function walkTo(target, reach, onArrive) {
    if (me.sitting) stand()
    me.walk = { x: target.x, z: target.z, reach, onArrive, stuck: 0, last: Infinity }
  }

  function sit(bench) {
    me.walk = null
    me.sitting = { x: bench.x, z: bench.z, yaw: bench.yaw }
    me.x = bench.x
    me.z = bench.z
    me.yaw = bench.yaw
  }
  function stand() {
    if (!me.sitting) return
    const back = collision.unstuck(
      me.x + Math.sin(me.yaw) * 0.45,
      me.z + Math.cos(me.yaw) * 0.45,
      PLAYER.radius,
    )
    me.x = back.x
    me.z = back.z
    me.sitting = null
  }

  let stepAcc = 0
  function update(dt, input, time, locked) {
    const ax = locked ? { x: 0, y: 0 } : input.axis()
    me.running = !locked && input.running()
    let dir = new THREE.Vector2()
    if (ax.x || ax.y) {
      me.walk = null
      if (me.sitting) stand()
      dir.copy(SCREEN_RIGHT).multiplyScalar(ax.x).addScaledVector(SCREEN_UP, ax.y)
    } else if (me.walk && !me.action) {
      const dx = me.walk.x - me.x
      const dz = me.walk.z - me.z
      const d = Math.hypot(dx, dz)
      if (d <= me.walk.reach) {
        const cb = me.walk.onArrive
        me.walk = null
        cb?.()
      } else {
        dir.set(dx / d, dz / d)
        // festgefahren? → aufgeben
        if (d > me.walk.last - 0.002) me.walk.stuck += dt
        else me.walk.stuck = Math.max(0, me.walk.stuck - dt)
        me.walk.last = d
        if (me.walk.stuck > 0.5) me.walk = null
      }
    }
    if (me.action) dir.set(0, 0)
    const speed = me.running ? PLAYER.run : PLAYER.walk
    me.moving = dir.lengthSq() > 0
    if (me.moving) {
      const res = collision.move(me.x, me.z, dir.x * speed * dt, dir.y * speed * dt, PLAYER.radius)
      me.x = res.x
      me.z = res.z
      const target = Math.atan2(dir.x, dir.y)
      let dy = target - me.yaw
      dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      me.yaw += dy * Math.min(1, dt * 14)
      me.phase += dt * (me.running ? 15 : 10.5)
      stepAcc += dt * (me.running ? 15 : 10.5)
      if (stepAcc > Math.PI) {
        stepAcc -= Math.PI
        const surface = surfaceAt(me.x, me.z)
        audio.play('step', { surface })
        if (me.running || Math.random() < 0.4) particles.emit('dust', { x: me.x, y: 0.03, z: me.z })
      }
    } else {
      me.phase = lerp(me.phase, Math.round(me.phase / Math.PI) * Math.PI, Math.min(1, dt * 10))
    }

    // ---------- Aktion ----------
    if (me.action) {
      const a = me.action
      a.t += dt
      const k = a.t / a.dur
      if (!a.fired && k >= a.impact) {
        a.fired = true
        a.onImpact?.()
      }
      if (k >= 1) {
        for (const t of Object.values(tools)) t.visible = false
        me.action = null
      }
    }

    animate(dt, time)
    root.position.set(me.x, 0, me.z)
    root.rotation.y = me.yaw
    state.player.x = me.x
    state.player.z = me.z
    state.player.dir = me.yaw
  }

  // ---------- Animation ----------
  const V = VOXEL
  function animate(dt, time) {
    let legL = 0
    let legR = 0
    let armL = 0
    let armR = 0
    let armRz = 0
    let armLz = 0
    let bodyY = 0
    let lean = 0
    let twist = 0
    let headX = 0
    let crouch = 0
    const swing = Math.sin(me.phase)
    if (me.moving) {
      const amp = me.running ? 0.95 : 0.7
      legL = swing * amp
      legR = -swing * amp
      armL = -swing * amp * 0.8
      armR = swing * amp * 0.8
      bodyY = Math.abs(Math.cos(me.phase)) * (me.running ? 1.6 : 1) * V
      lean = me.running ? 0.14 : 0.04
    } else {
      me.idleT += dt
      bodyY = Math.sin(time * 2.2) * 0.25 * V
      armL = Math.sin(time * 1.1) * 0.04
      armR = -Math.sin(time * 1.1) * 0.04
      armLz = -0.06
      armRz = 0.06
    }
    if (me.sitting) {
      legL = legR = -1.45
      bodyY = -5.5 * V
      armL = armR = -0.35
    }
    const a = me.action
    if (a) {
      const k = Math.min(1, a.t / a.dur)
      switch (a.anim) {
        case 'hoe':
        case 'chop':
        case 'mine': {
          // Ausholen – Zuschlagen – Zurücknehmen
          let r
          if (k < 0.45) r = lerp(-0.2, -2.75, ease(k / 0.45))
          else if (k < a.impact) r = lerp(-2.75, -0.35, ease((k - 0.45) / (a.impact - 0.45)))
          else r = lerp(-0.35, 0, ease((k - a.impact) / (1 - a.impact)))
          armR = armL = r
          armLz = 0.25
          armRz = -0.25
          lean = k > 0.45 && k < 0.85 ? 0.2 : 0.02
          if (a.anim === 'chop') twist = Math.sin(k * Math.PI) * 0.35
          crouch = k > 0.5 && k < 0.8 ? 1.2 : 0
          break
        }
        case 'water': {
          const up = ease(Math.min(1, k / 0.25))
          const down = k > 0.8 ? ease((k - 0.8) / 0.2) : 0
          armR = lerp(0, -1.2, up) * (1 - down)
          const tilt =
            k > 0.25 && k < 0.8
              ? 0.75
              : k <= 0.25
                ? lerp(0, 0.75, k / 0.25) * 0.3
                : lerp(0.75, 0, down)
          if (tools.can) tools.can.rotation.x = 1.2 * (1 - down) * up + tilt
          break
        }
        case 'plant':
        case 'harvest': {
          const c = Math.sin(Math.min(1, k) * Math.PI)
          crouch = c * 4
          legL = legR = -c * 0.5
          lean = c * 0.35
          if (a.anim === 'harvest')
            armR = armL =
              k < 0.42
                ? lerp(0, -1, ease(k / 0.42))
                : lerp(-1, -2.4, ease(Math.min(1, (k - 0.42) / 0.25))) *
                  (1 - ease(Math.max(0, (k - 0.7) / 0.3)))
          else {
            armR = -c * 1.1
            if (tools.seeds) tools.seeds.rotation.x = 1.1 * c
          }
          break
        }
        case 'pet': {
          const c = Math.sin(Math.min(1, k) * Math.PI)
          crouch = c * 3
          lean = c * 0.3
          armR = -c * 1.3 + Math.sin(k * 30) * 0.15 * c
          break
        }
        default: {
          const c = Math.sin(Math.min(1, k) * Math.PI)
          armR = -c * 1.4
          lean = c * 0.08
        }
      }
    }
    // Tool-Ausrichtung: Stiel verlängert den Arm, Kopf zeigt nach vorne
    for (const t of ['hoe', 'axe', 'pickaxe']) if (tools[t]) tools[t].rotation.set(0, 0, Math.PI)
    // Kopf schaut sich im Stehen gelegentlich um
    me.headTimer -= dt
    if (me.headTimer <= 0) {
      me.headTimer = 2 + Math.random() * 4
      me.headGoal = !me.moving && !a && Math.random() < 0.6 ? (Math.random() - 0.5) * 0.9 : 0
    }
    me.headYaw = lerp(me.headYaw, me.moving || a ? 0 : me.headGoal, Math.min(1, dt * 3))
    headX = me.moving ? Math.sin(me.phase * 2) * 0.03 : Math.sin(time * 1.3) * 0.02

    const s = Math.min(1, dt * 18)
    p.legL.rotation.x = lerp(p.legL.rotation.x, legL, s)
    p.legR.rotation.x = lerp(p.legR.rotation.x, legR, s)
    p.armL.rotation.x = lerp(p.armL.rotation.x, armL, s)
    p.armR.rotation.x = lerp(p.armR.rotation.x, armR, s)
    p.armL.rotation.z = lerp(p.armL.rotation.z, armLz, s)
    p.armR.rotation.z = lerp(p.armR.rotation.z, armRz, s)
    body.position.y = lerp(body.position.y, bodyY - crouch * V, s)
    body.rotation.x = lerp(body.rotation.x, lean, s)
    body.rotation.y = lerp(body.rotation.y, twist, s)
    p.head.rotation.y = me.headYaw
    p.head.rotation.x = headX
    // Beine beim Hocken etwas einknicken: Hüfte sinkt mit
    p.legL.position.y = p.legR.position.y = 10 * V - crouch * V * 0.5
  }

  /** Punkt vor dem Farmer (für Leertaste) */
  function front(dist = 0.8) {
    return { x: me.x + Math.sin(me.yaw) * dist, z: me.z + Math.cos(me.yaw) * dist }
  }

  return {
    me,
    root,
    update,
    startAction,
    walkTo,
    faceTo,
    sit,
    stand,
    front,
    get busy() {
      return !!me.action
    },
    dispose() {
      scene.remove(root)
    },
  }
}
