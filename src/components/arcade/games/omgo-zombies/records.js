// OMGO ZOMBIES: persönliche Bestenliste und freigeschaltete Skins (im Arcade-Account, core/account.js).
// Sortierung: höchste erreichte Welle, bei Gleichstand die Punktzahl.
import { BEST_KEY, BEST_WAVE_KEY, RUNS_KEY, SKINS_KEY, SKIN_KEY, SKINS } from './config.js'
import { progressStorage } from '../../core/account.js'

const MAX_RUNS = 10

function read(key, fallback) {
  try {
    const raw = progressStorage.getItem(key)
    return raw == null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

function write(key, value) {
  try {
    progressStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
  } catch {
    // Ohne Speicher gilt die Bestleistung nur für diese Sitzung
  }
}

export const compareRuns = (a, b) => b.wave - a.wave || b.score - a.score

export function loadRuns() {
  const runs = read(RUNS_KEY, [])
  return Array.isArray(runs) ? runs : []
}

export const loadBest = () => Number(read(BEST_KEY, 0)) || 0
export const loadBestWave = () => Number(read(BEST_WAVE_KEY, 0)) || 0

// Run speichern; liefert { rank (1-basiert oder 0), newBestWave, newBestScore, runs }
export function saveRun(run) {
  const runs = [...loadRuns(), run].sort(compareRuns)
  const rank = runs.indexOf(run) + 1
  const kept = runs.slice(0, MAX_RUNS)
  write(RUNS_KEY, kept)
  const newBestScore = run.score > loadBest()
  const newBestWave = run.wave > loadBestWave()
  if (newBestScore) write(BEST_KEY, String(run.score))
  if (newBestWave) write(BEST_WAVE_KEY, String(run.wave))
  return { rank: rank <= MAX_RUNS ? rank : 0, newBestScore, newBestWave, runs: kept }
}

// ---------- Skins ----------
export function loadSkins() {
  const unlocked = read(SKINS_KEY, [])
  return new Set(['default', ...(Array.isArray(unlocked) ? unlocked : [])])
}

// Nach einer geschafften Welle: neue Skins freischalten, liefert die neu freigeschalteten
export function unlockSkins(survivedWave) {
  const unlocked = loadSkins()
  const fresh = SKINS.filter((s) => s.wave > 0 && survivedWave >= s.wave && !unlocked.has(s.id))
  if (fresh.length) {
    fresh.forEach((s) => unlocked.add(s.id))
    write(SKINS_KEY, [...unlocked].filter((id) => id !== 'default'))
  }
  return fresh
}

export function loadSkin() {
  const id = read(SKIN_KEY, 'default')
  return loadSkins().has(id) ? id : 'default'
}

export const saveSkin = (id) => write(SKIN_KEY, JSON.stringify(id))
