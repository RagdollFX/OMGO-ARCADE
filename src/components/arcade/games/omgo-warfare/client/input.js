// Eingabe: Tastatur (frei belegbar), Maus mit Pointer Lock, Blickwinkel.
// Liefert pro Simulationsschritt eine Eingabe { fwd, right, yaw, pitch, buttons, weapon }.
import { BTN } from '../shared/movement.js'
import { WEAPON_ORDER } from '../shared/config.js'

const PITCH_LIMIT = (89 * Math.PI) / 180
const BASE_SENS = 0.0022 // Radiant pro Pixel bei Sensitivität 1

export function createInput(element, settings) {
  const keys = new Set()
  const mouse = { left: false, right: false }
  let yaw = 0
  let pitch = 0
  let locked = false
  let weaponRequest = 0
  let reloadPressed = false
  let wheel = 0
  const look = { x: 0, y: 0 } // Mausbewegung seit dem letzten Frame (für das Waffenschwanken)
  const listeners = { lock: [], key: [] }
  let zoom = 1
  let currentWeapon = 0
  let enabled = true

  const bound = (action) => settings.keys[action]

  function onKeyDown(e) {
    if (!locked) return
    // Spieltasten nicht an den Browser weitergeben (Tab, Leertaste, Ziffern …)
    if (e.code !== 'Escape' && e.code !== 'F11' && e.code !== 'F5' && e.code !== 'F12') e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    for (let i = 0; i < WEAPON_ORDER.length; i++) if (e.code === bound(`w${i + 1}`)) weaponRequest = i + 1
    if (e.code === bound('reload')) reloadPressed = true
    for (const cb of listeners.key) cb(e.code, true)
  }
  function onKeyUp(e) {
    keys.delete(e.code)
    for (const cb of listeners.key) cb(e.code, false)
  }
  function onMouseDown(e) {
    if (!locked) return
    if (e.button === 0) mouse.left = true
    if (e.button === 2) mouse.right = true
  }
  function onMouseUp(e) {
    if (e.button === 0) mouse.left = false
    if (e.button === 2) mouse.right = false
  }
  function onMouseMove(e) {
    if (!locked || !enabled) return
    // Ausreißer (Browser-Bug beim Sperren) ignorieren
    if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return
    const g = settings.gameplay
    const sens = BASE_SENS * g.sensitivity * (zoom > 1.05 ? g.adsSensitivity / zoom : 1)
    yaw -= e.movementX * sens
    pitch -= e.movementY * sens * (g.invertY ? -1 : 1)
    pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch))
    look.x += e.movementX
    look.y += e.movementY
  }
  function onWheel(e) {
    if (!locked) return
    wheel += Math.sign(e.deltaY)
  }
  function onLockChange() {
    locked = document.pointerLockElement === element
    if (!locked) {
      keys.clear()
      mouse.left = mouse.right = false
    }
    for (const cb of listeners.lock) cb(locked)
  }
  function onBlur() {
    keys.clear()
    mouse.left = mouse.right = false
  }
  const onContext = (e) => e.preventDefault()

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('mousedown', onMouseDown)
  window.addEventListener('mouseup', onMouseUp)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('wheel', onWheel, { passive: true })
  window.addEventListener('blur', onBlur)
  document.addEventListener('pointerlockchange', onLockChange)
  element.addEventListener('contextmenu', onContext)

  return {
    get locked() {
      return locked
    },
    get yaw() {
      return yaw
    },
    get pitch() {
      return pitch
    },
    setView(y, p) {
      yaw = y
      pitch = p
    },
    setZoom(z) {
      zoom = z
    },
    setCurrentWeapon(i) {
      currentWeapon = i
    },
    setEnabled(v) {
      enabled = v
    },
    isDown: (action) => keys.has(bound(action)),
    async lock() {
      if (locked) return true
      try {
        // Rohe Mausdaten ohne Betriebssystem-Beschleunigung, wenn verfügbar
        await element.requestPointerLock({ unadjustedMovement: true })
      } catch {
        try {
          await element.requestPointerLock()
        } catch {
          return false // z. B. zu schnell nach dem Verlassen (Browser-Sperre ~1 s)
        }
      }
      return true
    },
    unlock() {
      if (document.pointerLockElement === element) document.exitPointerLock()
    },
    onLockChange(cb) {
      listeners.lock.push(cb)
    },
    onKey(cb) {
      listeners.key.push(cb)
    },
    /** Mausbewegung seit dem letzten Aufruf (für Animationen). */
    takeLook() {
      const l = { x: look.x, y: look.y }
      look.x = look.y = 0
      return l
    },
    /** Eingabe für einen Simulationsschritt. */
    command() {
      const k = (a) => (keys.has(bound(a)) ? 1 : 0)
      const active = locked && enabled
      let buttons = 0
      if (active) {
        if (k('jump')) buttons |= BTN.JUMP
        if (k('slide')) buttons |= BTN.SLIDE
        if (k('sprint')) buttons |= BTN.SPRINT
        if (mouse.left) buttons |= BTN.FIRE
        if (mouse.right) buttons |= BTN.AIM
        if (reloadPressed || k('reload')) buttons |= BTN.RELOAD
      }
      reloadPressed = false
      let weapon = weaponRequest
      weaponRequest = 0
      if (wheel !== 0) {
        const n = WEAPON_ORDER.length
        weapon = ((((currentWeapon + Math.sign(wheel)) % n) + n) % n) + 1
        wheel = 0
      }
      return {
        fwd: active ? k('forward') - k('back') : 0,
        right: active ? k('right') - k('left') : 0,
        yaw,
        pitch,
        buttons,
        weapon,
      }
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('pointerlockchange', onLockChange)
      element.removeEventListener('contextmenu', onContext)
      if (document.pointerLockElement === element) document.exitPointerLock()
    },
  }
}
