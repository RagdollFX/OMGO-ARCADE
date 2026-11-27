// Eingabe: Tastatur + Gamepad → Eingabe-Bits und Lenkwert.
//
// Tastatur: Pfeiltasten sind immer zusätzlich zu WASD aktiv. Digitale Lenkung wird schnell auf- und abgebaut
// (Rampe), damit kurze Tipper feine Korrekturen erlauben.
// Gamepad (Standard-Mapping: Xbox, PlayStation, Switch Pro im Browser): linker Stick lenkt analog mit Deadzone und
// leichter Kennlinie (feine Korrekturen um die Mitte, voller Einschlag am Anschlag), Trigger und Tasten wie unten.
// Beide Geräte gelten gleichzeitig; das zuletzt benutzte bestimmt die angezeigten Steuerungshinweise.
import { BTN } from '../shared/physics.js'
import { settings } from '../meta/settings.js'

const ARROWS = { ArrowUp: 'throttle', ArrowDown: 'brake', ArrowLeft: 'left', ArrowRight: 'right' }

/** Gamepad-Belegung (Index im Standard-Mapping → Aktion). Mehrere Tasten dürfen dieselbe Aktion auslösen. */
export const PAD_MAP = {
  0: 'throttle', // A / ✕
  1: 'drift', // B / ○
  2: 'brake', // X / □
  3: 'item', // Y / △
  4: 'item', // LB / L1
  5: 'drift', // RB / R1
  6: 'brake', // LT / L2
  7: 'throttle', // RT / R2
  8: 'overview', // View / Share
  9: 'pause', // Menu / Options
  10: 'reset', // L3
  11: 'lookBack', // R3
  12: 'camera', // Steuerkreuz hoch
  13: 'lookBack', // Steuerkreuz runter
  14: 'left', // Steuerkreuz links
  15: 'right', // Steuerkreuz rechts
}

/** Anzeige der Gamepad-Belegung (Steuerungshinweise im Rennen, Einstellungen). */
export const PAD_HELP = [
  ['RT / A', 'Gas'],
  ['LT / X', 'Bremse / Rückwärts'],
  ['Linker Stick', 'Lenken'],
  ['RB / B', 'Handbremse (antippen = Drift)'],
  ['LB / Y', 'Item'],
  ['L3', 'Zurücksetzen'],
  ['↑ Steuerkreuz', 'Kamera'],
  ['↓ / R3', 'Rückblick'],
  ['View', 'Übersicht'],
  ['Menu', 'Pause'],
]

const TRIGGER_ON = 0.3 // analoge Trigger gelten ab diesem Wert als gedrückt
const STICK_OUTER = 0.94 // ab hier voller Einschlag (viele Sticks erreichen 1.0 nicht ganz)
const STICK_CURVE = 1.35 // >1: feiner um die Mitte

function shapeStick(x, deadzone) {
  const a = Math.abs(x)
  if (a <= deadzone) return 0
  const n = Math.min(1, (a - deadzone) / Math.max(0.01, STICK_OUTER - deadzone))
  return Math.sign(x) * Math.pow(n, STICK_CURVE)
}

/**
 * @param target  Element/Fenster für Tastatur-Events
 * @param o       { onPad(action, down): Gamepad-Taste gedrückt/losgelassen (auch während Pause),
 *                  onDevice(kind): 'keyboard' | 'gamepad' – zuletzt benutztes Gerät }
 */
export function createInput(target = window, o = {}) {
  const keys = new Set()
  const pad = new Set()
  const pressedOnce = new Set()
  let digital = 0 // gerampter Lenkwert von Tasten / Steuerkreuz
  let analog = 0 // Stick
  let enabled = true
  let device = null
  let padIndex = -1
  let lastPoll = 0
  let raf = 0
  let rumbleUntil = 0
  let rumbleLevel = 0

  const has = (a) => keys.has(a) || pad.has(a)

  function setDevice(kind) {
    if (device === kind) return
    device = kind
    o.onDevice?.(kind)
  }

  function actionOf(code) {
    if (ARROWS[code]) return ARROWS[code]
    for (const [action, key] of Object.entries(settings.keys)) if (key === code) return action
    return null
  }

  function onDown(e) {
    if (!enabled) return
    if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return
    const a = actionOf(e.code)
    if (!a) return
    e.preventDefault()
    if (!keys.has(a)) pressedOnce.add(a)
    keys.add(a)
    setDevice('keyboard')
  }
  function onUp(e) {
    const a = actionOf(e.code)
    if (a) keys.delete(a)
  }
  function onBlur() {
    keys.clear()
  }

  // ---------- Gamepad ----------
  const nextPad = new Set()
  function poll() {
    const now = performance.now()
    if (now - lastPoll < 4) return
    lastPoll = now
    const list = navigator.getGamepads?.() ?? []
    nextPad.clear()
    let stick = 0
    let active = -1
    for (const gp of list) {
      if (!gp || !gp.connected) continue
      let used = false
      const n = Math.min(gp.buttons.length, 16)
      for (let i = 0; i < n; i++) {
        const b = gp.buttons[i]
        const on = i === 6 || i === 7 ? b.value > TRIGGER_ON || b.pressed : b.pressed
        if (on && PAD_MAP[i]) {
          nextPad.add(PAD_MAP[i])
          used = true
        }
      }
      const s = shapeStick(gp.axes[0] ?? 0, settings.gameplay.stickDeadzone ?? 0.15)
      if (s !== 0) used = true
      if (Math.abs(s) > Math.abs(stick)) stick = s
      if (used && (active < 0 || gp.index === padIndex)) active = gp.index
    }
    if (active >= 0) {
      padIndex = active
      setDevice('gamepad')
    }
    analog = stick
    for (const a of nextPad) {
      if (pad.has(a)) continue
      pad.add(a)
      if (enabled) pressedOnce.add(a)
      o.onPad?.(a, true)
    }
    for (const a of pad) {
      if (nextPad.has(a)) continue
      pad.delete(a)
      o.onPad?.(a, false)
    }
  }
  function loop() {
    raf = requestAnimationFrame(loop)
    poll()
  }

  function onPadConnect(e) {
    if (padIndex < 0) padIndex = e.gamepad.index
  }
  function onPadDisconnect(e) {
    if (e.gamepad.index === padIndex) padIndex = -1
    pad.clear()
    analog = 0
  }

  target.addEventListener('keydown', onDown)
  target.addEventListener('keyup', onUp)
  window.addEventListener('blur', onBlur)
  window.addEventListener('gamepadconnected', onPadConnect)
  window.addEventListener('gamepaddisconnected', onPadDisconnect)
  loop()

  return {
    /** Eingabe für den nächsten Physikschritt (dt in s). */
    sample(dt) {
      poll()
      let btn = 0
      if (has('throttle') || settings.gameplay.autoAccel) btn |= BTN.throttle
      if (has('brake')) {
        btn |= BTN.brake
        if (settings.gameplay.autoAccel) btn &= ~BTN.throttle
      }
      if (has('drift')) btn |= BTN.drift
      if (has('item')) btn |= BTN.item
      if (has('reset')) btn |= BTN.reset

      // Digitale Lenkung: zügiger Aufbau, schnelles Zurückstellen, Richtungswechsel sofort
      const want = (has('right') ? 1 : 0) - (has('left') ? 1 : 0)
      if (want === 0) digital += Math.max(-16 * dt, Math.min(16 * dt, -digital))
      else if (Math.sign(want) !== Math.sign(digital) && digital !== 0) digital = want * 0.35
      else digital += Math.max(-10 * dt, Math.min(10 * dt, want - digital))
      if (Math.abs(digital) < 0.01 && want === 0) digital = 0
      const steer = Math.abs(digital) > Math.abs(analog) ? digital : analog
      return { btn, steer }
    },
    held: (a) => {
      poll()
      return has(a)
    },
    /** Einmaliges Drücken (z. B. Kamera wechseln) abholen. */
    consume(a) {
      poll()
      const had = pressedOnce.has(a)
      pressedOnce.delete(a)
      return had
    },
    get device() {
      return device
    },
    /**
     * Vibration am zuletzt benutzten Gamepad (falls unterstützt und in den Einstellungen aktiv).
     * Ein laufender stärkerer Effekt wird nicht von einem schwächeren unterbrochen.
     */
    rumble(strong, weak, ms) {
      if (!settings.gameplay.rumble || device !== 'gamepad' || padIndex < 0) return
      const now = performance.now()
      const level = Math.max(strong, weak)
      if (now < rumbleUntil && level < rumbleLevel) return
      const gp = navigator.getGamepads?.()[padIndex]
      const act = gp?.vibrationActuator
      if (!act?.playEffect) return
      rumbleUntil = now + ms
      rumbleLevel = level
      act
        .playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })
        .catch(() => {})
    },
    setEnabled(v) {
      enabled = v
      if (!v) {
        keys.clear()
        pressedOnce.clear()
      }
    },
    dispose() {
      cancelAnimationFrame(raf)
      target.removeEventListener('keydown', onDown)
      target.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('gamepadconnected', onPadConnect)
      window.removeEventListener('gamepaddisconnected', onPadDisconnect)
    },
  }
}
