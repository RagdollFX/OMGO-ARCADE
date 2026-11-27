// Menüsteuerung mit dem Controller: räumliche Navigation zwischen Schaltflächen des obersten Menüs.
//   Richtung  Fokus springt zum nächstgelegenen Element in dieser Richtung (Schieberegler: links/rechts ändert den Wert)
//   accept    fokussiertes Element auslösen (ohne Fokus: erstes Element fokussieren)
// Der Fokus wird zusätzlich als data-padfocus markiert (sichtbar unabhängig von :focus-visible).
const MENUS = ['.uw-error', '.uw-modal', '.uw-pause', '.uw-map', '.uw-title']
const FOCUSABLE = 'button:not([disabled]), input:not([disabled])'

export function activeMenu(root) {
  for (const sel of MENUS) {
    const el = root.querySelector(sel)
    if (el && el.offsetParent !== null) return el
  }
  return null
}

function items(menu) {
  return [...menu.querySelectorAll(FOCUSABLE)].filter(
    (el) => el.offsetParent !== null && el.getClientRects().length,
  )
}

function setFocus(root, el) {
  for (const o of root.querySelectorAll('[data-padfocus]')) o.removeAttribute('data-padfocus')
  if (!el) return
  el.setAttribute('data-padfocus', '')
  el.focus({ preventScroll: false })
  el.scrollIntoView?.({ block: 'nearest' })
}

const center = (r) => [r.left + r.width / 2, r.top + r.height / 2]

/** Aktion ausführen. Gibt true zurück, wenn ein Menü die Aktion verarbeitet hat. */
export function padNavigate(root, action) {
  const menu = activeMenu(root)
  if (!menu) return false
  const list = items(menu)
  if (!list.length) return false
  const cur = list.includes(document.activeElement) ? document.activeElement : null
  if (action === 'accept') {
    if (!cur) setFocus(root, list[0])
    else cur.click()
    return true
  }
  if (!['up', 'down', 'left', 'right'].includes(action)) return false
  if (!cur) {
    setFocus(root, list[0])
    return true
  }
  if (cur.type === 'range' && (action === 'left' || action === 'right')) {
    const step = Number(cur.step) || 0.05
    const v = Math.min(
      Number(cur.max),
      Math.max(Number(cur.min), Number(cur.value) + (action === 'left' ? -step : step)),
    )
    cur.value = String(v)
    cur.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  const [cx, cy] = center(cur.getBoundingClientRect())
  const dir = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[action]
  let best = null
  let bestScore = Infinity
  for (const el of list) {
    if (el === cur) continue
    const [x, y] = center(el.getBoundingClientRect())
    const dx = x - cx
    const dy = y - cy
    const along = dx * dir[0] + dy * dir[1]
    if (along <= 2) continue
    const across = Math.abs(dx * dir[1] - dy * dir[0])
    const score = along + across * 2.5
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  if (best) setFocus(root, best)
  return true
}

/** Primäre Schaltfläche des Menüs auslösen (Start auf dem Titelbildschirm) */
export function padPrimary(root) {
  const menu = activeMenu(root)
  const el = menu?.querySelector('.uw-btn--primary')
  if (!el) return false
  el.click()
  return true
}
