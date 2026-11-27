// Eingaben: Tastatur (Capture-Modus, damit ESC im Spiel nicht den Arcade-Dialog schließt), Maus, Mausrad.
//
//   WASD / Pfeile   bewegen bzw. Gas, Bremse, Lenkung      Shift   sprinten       Alt  gehen
//   Leertaste       ausweichen bzw. Handbremse              C       schleichen     E    Einsteigen/Interagieren
//   Q / Y (Z)       Kamera drehen                           M       Stadtkarte     F3   Debug-Anzeige
//   Mausrad         Zoom          mittlere Maustaste ziehen = Kamera drehen         ESC  Pause
//   rechte Maustaste zielen, linke schießen/schlagen (client/combat.js), 1–5 Waffe, R, F, I/Tab, H
// Eingaben in Textfeldern zählen nicht als Steuerung. Beim Verlassen des Fensters werden alle Tasten gelöst.
const BLOCK = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
  'Tab',
  'AltLeft',
  'AltRight',
  'F3',
])

export function createInput(canvas, handlers = {}) {
  const keys = new Set()
  const pressed = new Set() // seit dem letzten consume() gedrückt
  const mouse = { x: 0, y: 0, nx: 0, ny: 0, inside: false, buttons: 0, dragX: 0 }
  let enabled = true

  const typing = (e) => {
    const t = e.target
    return (
      t &&
      (t.tagName === 'INPUT' ||
        t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' ||
        t.isContentEditable)
    )
  }

  function onKeyDown(e) {
    if (e.code === 'Escape') {
      e.stopImmediatePropagation()
      e.preventDefault()
      handlers.escape?.()
      return
    }
    if (typing(e)) return
    if (BLOCK.has(e.code)) e.preventDefault()
    if (e.repeat || keys.has(e.code)) return
    keys.add(e.code)
    pressed.add(e.code)
    // Karte und Leistungsanzeige auch bei gesperrter Steuerung (z. B. um die offene Karte zu schließen)
    if (e.code === 'KeyM') handlers.map?.()
    else if (e.code === 'F3') handlers.debug?.()
    if (enabled) handlers.any?.()
  }
  function onKeyUp(e) {
    keys.delete(e.code)
  }
  function onBlur() {
    keys.clear()
    mouse.buttons = 0
  }
  function updateMouse(e) {
    const r = canvas.getBoundingClientRect()
    mouse.x = e.clientX - r.left
    mouse.y = e.clientY - r.top
    mouse.nx = (mouse.x / r.width) * 2 - 1
    mouse.ny = -(mouse.y / r.height) * 2 + 1
  }
  function onPointerMove(e) {
    // weitere Tasten bei bereits gedrückter Taste (z. B. Zielen + Schießen) melden sich nur über pointermove
    mouse.buttons = e.buttons
    if (mouse.buttons & 4) {
      const r = canvas.getBoundingClientRect()
      mouse.dragX += (e.movementX || 0) / Math.max(1, r.width)
    }
    updateMouse(e)
    mouse.inside = true
  }
  function onPointerDown(e) {
    updateMouse(e)
    mouse.buttons = e.buttons
    if (e.button === 1) e.preventDefault()
    canvas.focus?.()
    handlers.any?.()
  }
  function onPointerUp(e) {
    mouse.buttons = e.buttons
  }
  // Tasten, die außerhalb der Zeichenfläche losgelassen werden
  function onWindowMove(e) {
    if (mouse.buttons && e.target !== canvas) mouse.buttons = e.buttons
  }
  function onWheel(e) {
    e.preventDefault()
    if (!enabled) return
    handlers.zoom?.(Math.sign(e.deltaY) * Math.min(2, Math.abs(e.deltaY) / 100 + 0.4))
  }
  const onContext = (e) => e.preventDefault()
  const onLeave = () => (mouse.inside = false)

  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('blur', onBlur)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointermove', onWindowMove)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContext)

  const down = (...codes) => enabled && codes.some((c) => keys.has(c))

  return {
    keys,
    mouse,
    down,
    /** Wurde die Taste seit dem letzten Aufruf gedrückt? (einmalig) */
    hit(code) {
      if (!pressed.has(code)) return false
      pressed.delete(code)
      return enabled
    },
    /** Bewegungsachsen (-1 … 1): x = rechts, y = vorwärts */
    axes() {
      return {
        x: (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0),
        y: (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0),
      }
    },
    takeDrag() {
      const d = mouse.dragX
      mouse.dragX = 0
      return d
    },
    setEnabled(v) {
      enabled = v
      if (!v) pressed.clear()
    },
    clearPressed: () => pressed.clear(),
    dispose() {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onBlur)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointermove', onWindowMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContext)
    },
  }
}
