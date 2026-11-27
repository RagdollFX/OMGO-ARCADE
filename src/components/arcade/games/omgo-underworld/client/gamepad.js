// Controller (Gamepad-API, Standard-Belegung wie Xbox/PlayStation): wird einmal pro Bild abgefragt.
//
// Liefert Sticks (mit radialer Totzone), Trigger (analog), gehaltene und gerade gedrückte Tasten sowie Vibration.
// Benutzt wird der Controller, an dem zuletzt etwas bewegt wurde. Belegung (Index der Standard-Belegung):
//   0 A · 1 B · 2 X · 3 Y · 4 LB · 5 RB · 6 LT · 7 RT · 8 Back/View · 9 Start/Menu · 10 L3 · 11 R3
//   12 Steuerkreuz hoch · 13 runter · 14 links · 15 rechts
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
}

const DEAD = 0.18
const TRIGGER = 0.12

/** Stick mit radialer Totzone und weicher Kurve (feine Bewegungen bleiben fein) */
function stick(x, y) {
  const len = Math.hypot(x, y)
  if (len < DEAD) return [0, 0]
  const k = Math.min(1, (len - DEAD) / (1 - DEAD))
  const s = (k * (0.35 + 0.65 * k)) / len
  return [x * s, y * s]
}

export function createGamepad() {
  let index = -1
  const held = new Set()
  const pressed = new Set()
  const state = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, connected: false, lastInput: 0 }
  let rumbleUntil = 0

  function poll() {
    pressed.clear()
    const list = globalThis.navigator?.getGamepads?.() ?? []
    let gp = null
    state.connected = false
    for (const g of list) {
      if (!g?.connected) continue
      state.connected = true
      const active =
        g.buttons.some((b) => b.pressed || b.value > 0.3) || g.axes.some((a) => Math.abs(a) > 0.4)
      if (active) index = g.index
      if (g.index === index || !gp) gp = g
    }
    if (!gp) {
      held.clear()
      state.lx = state.ly = state.rx = state.ry = state.lt = state.rt = 0
      return state
    }
    const now = new Set()
    gp.buttons.forEach((b, i) => {
      const on = i === PAD.LT || i === PAD.RT ? b.value > TRIGGER || b.pressed : b.pressed
      if (on) now.add(i)
    })
    for (const i of now) if (!held.has(i)) pressed.add(i)
    held.clear()
    for (const i of now) held.add(i)
    ;[state.lx, state.ly] = stick(gp.axes[0] ?? 0, gp.axes[1] ?? 0)
    ;[state.rx, state.ry] = stick(gp.axes[2] ?? 0, gp.axes[3] ?? 0)
    const trig = (i) => {
      const v = gp.buttons[i]?.value ?? 0
      return v > TRIGGER ? (v - TRIGGER) / (1 - TRIGGER) : gp.buttons[i]?.pressed ? 1 : 0
    }
    state.lt = trig(PAD.LT)
    state.rt = trig(PAD.RT)
    if (now.size || state.lx || state.ly || state.rx || state.ry)
      state.lastInput = performance.now()
    return state
  }

  /** Vibration (falls vom Controller unterstützt); ein stärkerer laufender Effekt wird nicht überschrieben */
  function rumble(strong, weak, ms) {
    const gp = globalThis.navigator?.getGamepads?.()[index]
    const act = gp?.vibrationActuator
    if (!act?.playEffect) return
    const t = performance.now()
    if (t < rumbleUntil && strong < 0.5) return
    rumbleUntil = t + ms
    act
      .playEffect('dual-rumble', {
        startDelay: 0,
        duration: ms,
        strongMagnitude: Math.min(1, strong),
        weakMagnitude: Math.min(1, weak),
      })
      .catch(() => {})
  }

  return {
    state,
    poll,
    held: (b) => held.has(b),
    pressed: (b) => pressed.has(b),
    rumble,
  }
}
