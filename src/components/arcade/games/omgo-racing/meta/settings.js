// Einstellungen von OMGO RACING (Gameplay, Grafik, Audio, Tasten) – reaktiv, im localStorage gespeichert
// (gleiches Muster wie die Einstellungen von OMGO WARFARE). Der Spielername wird mit Warfare geteilt.
import { reactive, watch, toRaw } from 'vue'

const KEY = 'omg-racing-settings'

export const GRAPHICS_PRESETS = {
  low: { renderScale: 0.7, shadows: 'off', post: false, bloom: false, ao: false, aa: false, motionBlur: false, depthOfField: false, lensEffects: false, maxPixelRatio: 1, particles: 0.4, detail: 0.5 },
  medium: { renderScale: 0.85, shadows: 'low', post: true, bloom: true, ao: false, aa: false, motionBlur: true, depthOfField: false, lensEffects: true, maxPixelRatio: 1, particles: 0.7, detail: 0.75 },
  high: { renderScale: 1, shadows: 'medium', post: true, bloom: true, ao: false, aa: true, motionBlur: true, depthOfField: true, lensEffects: true, maxPixelRatio: 1.5, particles: 1, detail: 1 },
  ultra: { renderScale: 1, shadows: 'high', post: true, bloom: true, ao: true, aa: true, motionBlur: true, depthOfField: true, lensEffects: true, maxPixelRatio: 2, particles: 1, detail: 1 },
}
export const SHADOW_SIZES = { off: 0, low: 1024, medium: 2048, high: 4096 }

export const ACTIONS = [
  { id: 'throttle', label: 'Beschleunigen' },
  { id: 'brake', label: 'Bremsen / Rückwärts' },
  { id: 'left', label: 'Links lenken' },
  { id: 'right', label: 'Rechts lenken' },
  { id: 'drift', label: 'Handbremse / Drift' },
  { id: 'item', label: 'Item benutzen' },
  { id: 'reset', label: 'Kart zurücksetzen' },
  { id: 'camera', label: 'Kamera wechseln' },
  { id: 'lookBack', label: 'Rückblick' },
  { id: 'overview', label: 'Rennübersicht' },
]

// Pfeiltasten sind immer zusätzlich belegt (siehe client/input.js)
export const DEFAULT_KEYS = {
  throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', drift: 'Space', item: 'KeyE',
  reset: 'KeyR', camera: 'KeyC', lookBack: 'KeyQ', overview: 'Tab',
}

export function defaultSettings() {
  return {
    gameplay: { showControls: true, camSensitivity: 1, camEffects: true, steerAssist: false, autoAccel: false, showFps: false, speedUnit: 'kmh', rumble: true, stickDeadzone: 0.15 },
    graphics: { preset: 'high', adaptive: true, ...GRAPHICS_PRESETS.high },
    audio: { master: 0.8, music: 0.45, sfx: 0.8 },
    keys: { ...DEFAULT_KEYS },
    camera: 'chase',
    lastSetup: null,
  }
}

function load() {
  const base = defaultSettings()
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (raw && typeof raw === 'object') {
      Object.assign(base.graphics, GRAPHICS_PRESETS[raw.graphics?.preset] ?? {})
      for (const k of Object.keys(base)) {
        if (base[k] && typeof base[k] === 'object' && raw[k] && typeof raw[k] === 'object') Object.assign(base[k], raw[k])
        else if (raw[k] !== undefined && (base[k] === null || typeof raw[k] === typeof base[k])) base[k] = raw[k]
      }
    }
  } catch {
    // Standardwerte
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
      // nur für diese Sitzung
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
  if (typeof d[section] === 'object') Object.assign(settings[section], d[section])
}

// Spielername: kommt aus dem Arcade-Account (core/account.js → playerName), nicht aus den Einstellungen.

export function keyLabel(code) {
  if (!code) return '–'
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  const names = {
    Space: 'Leertaste', ShiftLeft: 'Shift links', ShiftRight: 'Shift rechts', ControlLeft: 'Strg links',
    ControlRight: 'Strg rechts', AltLeft: 'Alt', Tab: 'Tab', Enter: 'Enter', ArrowUp: '↑', ArrowDown: '↓',
    ArrowLeft: '←', ArrowRight: '→',
  }
  return names[code] ?? code
}
