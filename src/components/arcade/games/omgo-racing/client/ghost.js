// Ghost-System fürs Zeitfahren: Fahrdaten der Bestzeit aufzeichnen, speichern und als transparentes
// Kart abspielen (ohne Kollision). Kompakt als Int16 (5 cm Auflösung, 20 Hz) im Arcade-Account (core/account.js) –
// bewusst nicht im ArcadeStore, da es reine Wiedergabedaten (mehrere KB je Strecke) sind.
import { progressStorage } from '../../../core/account.js'

const KEY = 'omg-racing-ghosts'
const STEP = 3 // alle 3 Physik-Ticks (20 Hz)
const POS = 0.05
const YAW = 10000

function readAll() {
  try {
    const raw = JSON.parse(progressStorage.getItem(KEY) || '{}')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export function createGhostRecorder() {
  const frames = []
  let tick = 0
  return {
    record(p) {
      if (tick++ % STEP === 0) frames.push(Math.round(p.x / POS), Math.round(p.y / POS), Math.round(p.z / POS), Math.round(p.yaw * YAW))
    },
    encode() {
      const a = new Int16Array(frames.map((v) => Math.max(-32768, Math.min(32767, v))))
      let s = ''
      const bytes = new Uint8Array(a.buffer)
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
      return btoa(s)
    },
  }
}

export function loadGhost(trackId, laps) {
  const g = readAll()[trackId]
  if (!g || g.laps !== laps || typeof g.data !== 'string') return null
  try {
    const bin = atob(g.data)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const a = new Int16Array(bytes.buffer)
    return { time: g.time, frames: a, name: g.name ?? 'Bestzeit' }
  } catch {
    return null
  }
}

export function saveGhost(trackId, laps, time, recorder, name) {
  const all = readAll()
  const cur = all[trackId]
  if (cur && cur.laps === laps && cur.time <= time) return false
  all[trackId] = { laps, time, data: recorder.encode(), name, at: Date.now() }
  try {
    progressStorage.setItem(KEY, JSON.stringify(all))
    return true
  } catch {
    return false
  }
}

/** Pose des Ghosts zur Rennzeit t (Sekunden seit GO). */
export function ghostPose(ghost, t, out = {}) {
  const f = (t * 60) / STEP
  const n = ghost.frames.length / 4
  if (n < 2) return null
  const i = Math.max(0, Math.min(n - 2, Math.floor(f)))
  const w = Math.max(0, Math.min(1, f - i))
  const a = i * 4
  const b = a + 4
  const F = ghost.frames
  out.x = (F[a] + (F[b] - F[a]) * w) * POS
  out.y = (F[a + 1] + (F[b + 1] - F[a + 1]) * w) * POS
  out.z = (F[a + 2] + (F[b + 2] - F[a + 2]) * w) * POS
  let dy = (F[b + 3] - F[a + 3]) / YAW
  if (dy > Math.PI) dy -= Math.PI * 2
  if (dy < -Math.PI) dy += Math.PI * 2
  out.yaw = F[a + 3] / YAW + dy * w
  out.done = f >= n - 1
  return out
}
