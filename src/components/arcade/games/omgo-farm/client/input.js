// Eingaben: Tastatur (WASD, Shift, E, Leertaste, 1–9, R, I/Tab, B, J, ESC), Maus (Zeigen, Linksklick,
// Rechtsklick, Rad). Tastatur wird im Capture-Modus abgefangen, damit ESC im Spiel nicht den
// Arcade-Dialog schließt. Eingaben in Textfeldern (Menüs) werden nicht als Spielsteuerung gewertet.
export function createInput(canvas, handlers) {
  const keys = new Set()
  const mouse = { x: 0, y: 0, ndcX: 0, ndcY: 0, inside: false, moved: false, down: false }

  const typing = (e) => {
    const t = e.target
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
  }

  function onKeyDown(e) {
    if (e.code === 'Escape') {
      e.stopImmediatePropagation()
      e.preventDefault()
      handlers.escape?.()
      return
    }
    if (typing(e)) return
    const code = e.code
    if (
      [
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
      ].includes(code)
    )
      e.preventDefault()
    if (keys.has(code)) return
    keys.add(code)
    if (/^Digit[1-9]$/.test(code)) handlers.slot?.(Number(code.slice(5)) - 1)
    else if (code === 'KeyE') handlers.interact?.()
    else if (code === 'Space') handlers.use?.()
    else if (code === 'KeyR') handlers.rotate?.()
    else if (code === 'KeyI' || code === 'Tab') handlers.panel?.('inventory')
    else if (code === 'KeyB') handlers.panel?.('build')
    else if (code === 'KeyJ') handlers.panel?.('goals')
    else if (code === 'KeyQ') handlers.cycle?.(-1)
    handlers.anyKey?.()
  }
  function onKeyUp(e) {
    keys.delete(e.code)
  }
  function onBlur() {
    keys.clear()
    mouse.down = false
  }

  function updateMouse(e) {
    const r = canvas.getBoundingClientRect()
    mouse.x = e.clientX - r.left
    mouse.y = e.clientY - r.top
    mouse.ndcX = (mouse.x / r.width) * 2 - 1
    mouse.ndcY = -(mouse.y / r.height) * 2 + 1
    mouse.moved = true
  }
  function onMove(e) {
    updateMouse(e)
    mouse.inside = true
  }
  function onDown(e) {
    updateMouse(e)
    handlers.anyKey?.()
    if (e.button === 0) {
      mouse.down = true
      handlers.click?.()
    } else if (e.button === 2) handlers.secondary?.()
  }
  function onUp(e) {
    if (e.button === 0) mouse.down = false
  }
  function onWheel(e) {
    e.preventDefault()
    handlers.zoom?.(Math.sign(e.deltaY))
  }
  const onContext = (e) => e.preventDefault()
  const onLeave = () => (mouse.inside = false)

  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keyup', onKeyUp, true)
  window.addEventListener('blur', onBlur)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerdown', onDown)
  window.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('contextmenu', onContext)

  /** Bewegungsvektor in Bildschirmrichtung (x rechts, y oben) */
  function axis() {
    let x = 0
    let y = 0
    if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1
    const l = Math.hypot(x, y)
    return l ? { x: x / l, y: y / l } : { x: 0, y: 0 }
  }

  return {
    keys,
    mouse,
    axis,
    running: () => keys.has('ShiftLeft') || keys.has('ShiftRight'),
    clear: () => keys.clear(),
    dispose() {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onBlur)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('contextmenu', onContext)
    },
  }
}
