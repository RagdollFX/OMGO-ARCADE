// Verbindet Avatar (Darstellung), Gehirn (Verhalten), Partikel, Futter und Laute mit dem Pet-Store.
// Wird vom Desktop Pet und vom Pet Hub gleich verwendet – nur die "world" (Bodenfläche, Mauszeiger) unterscheidet sich.
import * as THREE from 'three'
import { createPetAvatar, VOXEL } from '../render/avatar.js'
import { createBrain } from '../behavior/brain.js'
import { createParticles } from '../render/particles.js'
import { buildProp } from '../render/props.js'
import { disposeObject } from '../render/materials.js'
import { FOOD_BY_ID } from '../shared/items.js'
import { GAME_ID } from '../shared/game.js'
import { playSound } from './audio.js'

const NOTE_COLORS = ['#ff6fae', '#7c5cff', '#4fb3ff', '#2ee6a6', '#ffd166']

/**
 * @param scene     three.js-Szene (oder Gruppe), in die Tier, Futter und Partikel kommen
 * @param store     usePetsStore()
 * @param world     siehe behavior/brain.js
 * @param options() { particles: bool, volume: 0…1 }
 */
export function createPetController({ scene, store, world, options }) {
  const avatar = createPetAvatar({ speciesId: store.active?.species ?? store.activeId, look: store.activeLook })
  scene.add(avatar.object)
  const particles = createParticles(scene, { max: 56 })
  let food = null // { id, obj, x, z, t, eating }
  let iconCooldown = 0

  const petApi = {
    needs: () => store.active ?? { hunger: 80, happiness: 80, energy: 80, bond: 0, sleeping: false },
    setSleeping: (s) => store.setSleeping(s),
    interact: (kind) => store.interact(kind),
    spendEnergy: (n) => store.spendEnergy(n),
  }

  const sound = (kind, extra) => {
    const v = options().volume
    if (v > 0) playSound(kind, avatar.species.sound, v, extra)
  }

  const tmp = new THREE.Vector3()
  function onEvent(type, data) {
    const fxOn = options().particles
    const fx = avatar.effects
    const L = avatar.length
    switch (type) {
      case 'love':
        if (fxOn) {
          avatar.point('headTop', tmp)
          particles.emit(fx.love.particle, { pos: tmp, count: data.count ?? 2, colors: fx.love.colors, size: 0.16 * L, spread: 0.35 * L, vel: [0, 0.45 * L, 0], life: 1.5, drift: 0.12 * L, glow: fx.love.glow })
        }
        break
      case 'sleepfx':
        if (fxOn) {
          avatar.point('headTop', tmp)
          const zzz = fx.sleep.particle === 'zzz'
          particles.emit(fx.sleep.particle, { pos: tmp, count: 1, colors: fx.sleep.colors, size: (zzz ? 0.15 : 0.12) * L, spread: 0.05, vel: [0.12 * L, 0.22 * L, 0], life: 2.6, drift: 0.06 * L, grow: zzz ? 0.8 : 0.3, rotate: 0.6, glow: fx.sleep.glow })
        }
        break
      case 'aura':
        if (fxOn && fx.aura) {
          avatar.point('center', tmp)
          particles.emit(fx.aura.particle, { pos: tmp, count: 1, colors: fx.aura.colors, size: 0.07 * L, spread: 0.9 * L, vel: [0, 0.18 * L, 0], life: 1.8, drift: 0.05 * L, glow: fx.aura.glow })
        }
        break
      case 'crumbs':
        if (fxOn && food) {
          avatar.point('mouth', tmp)
          particles.emit('crumb', { pos: tmp, count: 2, colors: [FOOD_BY_ID[food.id]?.color ?? '#fff'], size: 0.035 * L, spread: 0.1 * L, vel: [0, 0.35 * L, 0.15 * L], velJitter: 0.4 * L, gravity: 2.5 * L, life: 0.6 })
        }
        break
      case 'caught':
        sound('caught')
        if (fxOn) {
          avatar.point('mouth', tmp)
          particles.emit('sparkle', { pos: tmp, count: 6, colors: ['#ffffff', '#ffd166'], size: 0.09 * L, spread: 0.2 * L, vel: [0, 0.4 * L, 0], velJitter: 0.8 * L, life: 0.8 })
        }
        break
      case 'icon':
        if (iconCooldown <= 0) {
          iconCooldown = 4
          avatar.point('headTop', tmp)
          particles.emit(data.type, { pos: tmp, count: 1, colors: ['#ffffff'], size: 0.2 * L, spread: 0, vel: [0, 0.12 * L, 0], velJitter: 0, life: 1.4, rotate: 0 })
        }
        break
      case 'dancefx':
        // Musiknoten beim Tanzen (bei einem Drop ein ganzer Schwall mit Funkeln)
        if (fxOn) {
          avatar.point('headTop', tmp)
          const big = !!data.big
          particles.emit('note', { pos: tmp, count: big ? 5 : 1, colors: NOTE_COLORS, size: 0.15 * L, spread: (big ? 0.7 : 0.3) * L, vel: [0, 0.42 * L, 0], velJitter: (big ? 0.6 : 0.25) * L, life: 1.7, drift: 0.12 * L, rotate: 0.6 })
          if (big) particles.emit('sparkle', { pos: tmp, count: 6, colors: ['#ffffff', '#ffd166'], size: 0.09 * L, spread: 0.5 * L, vel: [0, 0.4 * L, 0], velJitter: 0.8 * L, life: 0.9 })
        }
        break
      case 'status':
        particles.setStatus(data.icon)
        break
      case 'sound':
        sound(data.kind)
        break
      case 'trickDone':
        store.interact('trick')
        break
      default:
        break
    }
    hooks.onEvent?.(type, data)
  }

  const brain = createBrain({ avatar, world, pet: petApi, onEvent })
  const hooks = {}

  // ---------- Füttern ----------
  /**
   * Futter anbieten: erscheint als 3D-Objekt, das Tier läuft hin und frisst. Verbraucht wird erst beim Fressen
   * (store.feed prüft den Vorrat im ArcadeStore). Gibt false zurück, wenn kein Vorrat da ist oder schon Futter liegt.
   */
  function offerFood(foodId, at = null) {
    if (food) return { ok: false, error: 'Es liegt schon Futter bereit' }
    if (store.arcade.itemCount(GAME_ID, foodId) <= 0) return { ok: false, error: 'Kein Vorrat mehr' }
    const def = FOOD_BY_ID[foodId]
    if (!def) return { ok: false, error: 'Unbekanntes Futter' }
    const L = avatar.length
    const b = world.bounds()
    const side = Math.random() < 0.5 ? -1 : 1
    let x = at?.x ?? avatar.object.position.x + side * 0.9 * L
    if (x < b.minX || x > b.maxX) x = avatar.object.position.x - side * 0.9 * L
    x = THREE.MathUtils.clamp(x, b.minX, b.maxX)
    const z = at?.z ?? (world.mode === 'desktop' ? 0.12 * L : avatar.object.position.z + 0.4 * L)
    const obj = buildProp(foodId)
    obj.scale.setScalar(VOXEL * 1.1 * (avatar.species.size ?? 1))
    obj.position.set(x, 0.6 * L, z)
    scene.add(obj)
    food = { id: foodId, obj, x, z, t: 0, vy: 0, landed: false, progress: 0, floor: world.groundAt?.(x, z) ?? 0 }
    sound('pop')
    brain.feed({
      food: { x, z, y: 0.03 },
      special: def.rarity === 'epic' || def.rarity === 'legendary',
      onProgress: (p) => (food ? (food.progress = p) : null),
      onEaten: () => {
        const res = store.feed(foodId)
        hooks.onFed?.(res, def)
        if (res.ok && def.fx && options().particles) {
          avatar.point('headTop', tmp)
          const type = { bubbles: 'bubble', sparkle: 'sparkle', stars: 'star', gold: 'sparkle' }[def.fx]
          particles.emit(type, { pos: tmp, count: 6, colors: [def.color, '#ffffff'], size: 0.09 * L, spread: 0.6 * L, vel: [0, 0.4 * L, 0], life: 1.6 })
        }
        removeFood()
      },
    })
    return { ok: true }
  }

  function removeFood() {
    if (!food) return
    scene.remove(food.obj)
    disposeObject(food.obj)
    food = null
  }

  function updateFood(dt) {
    if (!food) return
    food.t += dt
    // Fällt herunter und hüpft kurz auf
    if (!food.landed) {
      food.vy -= 9.8 * avatar.length * 0.6 * dt
      food.obj.position.y += food.vy * dt
      if (food.obj.position.y <= food.floor) {
        food.obj.position.y = food.floor
        if (food.vy < -0.3 * avatar.length) food.vy = -food.vy * 0.35
        else food.landed = true
      }
    }
    food.obj.rotation.y += dt * 0.6
    const s = 1 - food.progress * 0.85
    food.obj.scale.setScalar(VOXEL * 1.1 * (avatar.species.size ?? 1) * Math.max(0.1, s))
    // Tier wurde unterbrochen (z. B. Pet gewechselt) → Futter liegt nicht ewig herum
    if (food.t > 20 && brain.state !== 'eat') removeFood()
  }

  // ---------- Synchronisation mit dem Store ----------
  function sync() {
    avatar.setLook(store.activeLook, store.active?.species ?? store.activeId)
  }

  function update(dt) {
    iconCooldown -= dt
    brain.update(dt)
    avatar.update(dt)
    updateFood(dt)
    avatar.point('headTop', tmp)
    tmp.y += 0.12 * avatar.length
    particles.update(dt, tmp, 0.32 * avatar.length)
  }

  /** Effekt-Vorschau (Garderobe): Partikel des Slots kurz abspielen, ohne Werte zu verändern. */
  function demo(slot) {
    const type = { love: 'love', sleep: 'sleepfx', aura: 'aura' }[slot]
    if (!type) return
    for (let i = 0; i < (slot === 'aura' ? 6 : 3); i++) setTimeout(() => onEvent(type, { count: 2 }), i * 260)
  }

  function dispose() {
    removeFood()
    particles.dispose()
    scene.remove(avatar.object)
    avatar.dispose()
  }

  return {
    avatar,
    brain,
    particles,
    hooks,
    update,
    sync,
    offerFood,
    demo,
    dispose,
    get hasFood() {
      return !!food
    },
    get busy() {
      return brain.busy || !!food
    },
    /** true, wenn gerade etwas Sichtbares passiert (für die adaptive Bildrate). */
    get lively() {
      return particles.active || !['idle', 'rest', 'sleep'].includes(brain.state) || brain.petting || !!food
    },
  }
}
