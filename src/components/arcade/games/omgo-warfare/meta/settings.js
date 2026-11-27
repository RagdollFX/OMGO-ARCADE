// Einstellungen (Gameplay, Grafik, Steuerung) – reaktiv für die Oberfläche, gespeichert im localStorage.
import { reactive, watch, toRaw } from 'vue'

const KEY = 'omg-warfare-settings'

/** Grafik-Presets. Einzelne Werte lassen sich danach im Menü überschreiben (Preset wird dann "custom"). */
export const GRAPHICS_PRESETS = {
  low: { renderScale: 0.7, shadows: 'off', bloom: false, ao: false, aa: false, maxPixelRatio: 1, volumetric: false, particles: false, grade: false },
  medium: { renderScale: 0.9, shadows: 'low', bloom: true, ao: false, aa: true, maxPixelRatio: 1, volumetric: false, particles: true, grade: true },
  high: { renderScale: 1, shadows: 'medium', bloom: true, ao: false, aa: true, maxPixelRatio: 1.5, volumetric: true, particles: true, grade: true },
  ultra: { renderScale: 1, shadows: 'high', bloom: true, ao: true, aa: true, maxPixelRatio: 2, volumetric: true, particles: true, grade: true },
}
export const SHADOW_SIZES = { off: 0, low: 1024, medium: 2048, high: 4096 }

export const ACTIONS = [
  { id: 'forward', label: 'Vorwärts' },
  { id: 'back', label: 'Rückwärts' },
  { id: 'left', label: 'Links' },
  { id: 'right', label: 'Rechts' },
  { id: 'jump', label: 'Springen' },
  { id: 'sprint', label: 'Sprinten' },
  { id: 'slide', label: 'Sliden / Ducken' },
  { id: 'reload', label: 'Nachladen' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'w1', label: 'Assault Rifle' },
  { id: 'w2', label: 'SMG' },
  { id: 'w3', label: 'Sniper Rifle' },
  { id: 'w4', label: 'Shotgun' },
  { id: 'w5', label: 'Pistol' },
]

export const DEFAULT_KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', sprint: 'ShiftLeft', slide: 'ControlLeft',
  reload: 'KeyR', scoreboard: 'Tab', w1: 'Digit1', w2: 'Digit2', w3: 'Digit3', w4: 'Digit4', w5: 'Digit5',
}

export function defaultSettings() {
  return {
    // Kein Spielername mehr: der Name ist der Benutzername des Arcade-Accounts (core/account.js)
    gameplay: {
      sensitivity: 1,
      adsSensitivity: 0.8,
      invertY: false,
      fov: 100,
      showSpeed: true,
      showFps: false,
      volume: 0.7,
      viewBob: true,
    },
    crosshair: { style: 'cross', color: '#5ef0ff', size: 7, gap: 4, thickness: 2, dynamic: true, outline: true },
    graphics: { preset: 'high', ...GRAPHICS_PRESETS.high },
    keys: { ...DEFAULT_KEYS },
  }
}

function load() {
  const base = defaultSettings()
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (raw && typeof raw === 'object') {
      // Fill new effects from the saved preset, including older low-end profiles.
      const savedPreset = GRAPHICS_PRESETS[raw.graphics?.preset]
      Object.assign(base.graphics, savedPreset ?? (raw.graphics?.shadows === 'off' ? GRAPHICS_PRESETS.low : {}))
      for (const k of Object.keys(base)) {
        if (typeof base[k] === 'object' && raw[k] && typeof raw[k] === 'object') Object.assign(base[k], raw[k])
        else if (raw[k] !== undefined && typeof raw[k] === typeof base[k]) base[k] = raw[k]
      }
      // Alte Belegung (Shift = Sliden, kein Sprint): auf Shift = Sprinten, Strg = Sliden umstellen
      if (raw.keys && typeof raw.keys === 'object' && !raw.keys.sprint && base.keys.slide === DEFAULT_KEYS.sprint) {
        base.keys.slide = DEFAULT_KEYS.slide
      }
    }
  } catch {
    // Kaputte oder fehlende Einstellungen: Standardwerte
  }
  return base
}

export const settings = reactive(load())

watch(
  settings,
  () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(toRaw(settings)))
    } catch {
      // ohne Speicher gelten die Einstellungen nur für diese Sitzung
    }
  },
  { deep: true },
)

export function applyPreset(name) {
  if (!GRAPHICS_PRESETS[name]) return
  Object.assign(settings.graphics, GRAPHICS_PRESETS[name], { preset: name })
}

export function resetSection(section) {
  const d = defaultSettings()
  Object.assign(settings[section], d[section])
}

/** Lesbarer Name einer Taste. */
export function keyLabel(code) {
  if (!code) return '–'
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  const names = {
    Space: 'Leertaste', ShiftLeft: 'Shift links', ShiftRight: 'Shift rechts', ControlLeft: 'Strg links',
    ControlRight: 'Strg rechts', AltLeft: 'Alt', Tab: 'Tab', CapsLock: 'Feststell', Enter: 'Enter',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '^',
  }
  return names[code] ?? code
}
