// OMGO ZOMBIES: Statuseffekte auf Gegnern – Brennen (stapelt, jeder Stapel läuft einzeln ab),
// Einfrieren (Bosse kurz und danach kurz immun) und Fluch (Schadensstoß nach kurzer Verzögerung).
// Reine Datenlogik ohne three.js; engine.js wendet den gelieferten Schaden an.
import { STATUS } from './config.js'

export function createStatus() {
  return { burns: [], burnTick: 0, burnAcc: 0, frozen: 0, freezeImmune: 0, curse: null }
}

// stacks Brand-Stapel mit je dps Schaden pro Sekunde. Bei vollem Stapel fällt der älteste weg.
export function addBurn(st, dps, stacks = 1, duration = STATUS.burn.duration) {
  for (let i = 0; i < stacks; i++) {
    if (st.burns.length >= STATUS.burn.max) st.burns.shift()
    st.burns.push({ dps, t: duration })
  }
}

export const burnStacks = (st) => st.burns.length
export const burnDps = (st) => st.burns.reduce((sum, b) => sum + b.dps, 0)
export const isFrozen = (st) => st.frozen > 0
export const isCursed = (st) => !!st.curse

// Einfrieren. Liefert true, wenn der Gegner dadurch neu eingefroren wurde.
export function applyFreeze(st, duration, boss = false) {
  if (boss) {
    if (st.freezeImmune > 0) return false
    const fresh = st.frozen <= 0
    st.frozen = Math.max(st.frozen, duration * (STATUS.freeze.boss / STATUS.freeze.duration))
    st.freezeImmune = st.frozen + STATUS.freeze.bossImmune
    return fresh
  }
  const fresh = st.frozen <= 0
  st.frozen = Math.max(st.frozen, duration)
  return fresh
}

// Fluch: wirkt einmal nach STATUS.curse.delay. Ein laufender Fluch wird nicht ersetzt.
export function applyCurse(st, damage) {
  if (st.curse) return false
  st.curse = { t: STATUS.curse.delay, damage }
  return true
}

// Ein Zeitschritt. Liefert den fälligen Schaden { burn, curse } (0, wenn nichts fällig ist).
export function tickStatus(st, dt) {
  const out = { burn: 0, curse: 0 }
  st.frozen = Math.max(0, st.frozen - dt)
  st.freezeImmune = Math.max(0, st.freezeImmune - dt)
  if (st.burns.length) {
    // Schaden laufend sammeln, ausgezahlt wird alle STATUS.burn.tick Sekunden und beim Erlöschen
    for (let i = st.burns.length - 1; i >= 0; i--) {
      const b = st.burns[i]
      const live = Math.min(dt, b.t)
      st.burnAcc = (st.burnAcc ?? 0) + b.dps * live
      b.t -= dt
      if (b.t <= 0) st.burns.splice(i, 1)
    }
    st.burnTick += dt
    if (st.burnTick >= STATUS.burn.tick || !st.burns.length) {
      out.burn = st.burnAcc
      st.burnAcc = 0
      st.burnTick = 0
    }
  }
  if (st.curse) {
    st.curse.t -= dt
    if (st.curse.t <= 0) {
      out.curse = st.curse.damage
      st.curse = null
    }
  }
  return out
}

export function clearStatus(st) {
  st.burns.length = 0
  st.burnAcc = 0
  st.burnTick = 0
  st.frozen = 0
  st.curse = null
}
