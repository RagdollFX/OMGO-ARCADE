<!--
  HUD des Minispiels "INPUT TEST" (Flucht vor der Polizei) über dem Hintergrund der Spielauswahl:
  Zeit, Münzen, Polizei, Lebensbalken, Countdown, Treffer-Blitz, Steuerungshinweise und das Ergebnis nach dem Aus.
  ESC beendet das Spiel (ohne den Automaten zu schließen), Enter startet nach dem Aus neu.
-->
<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { chaseGame, startChaseGame, exitChaseGame } from './chaseGame.js'

const active = computed(() => chaseGame.mode !== 'menu')
const fmt = (t) => {
  const m = Math.floor(t / 60)
  const s = (t % 60).toFixed(1).padStart(4, '0')
  return `${String(m).padStart(2, '0')}:${s}`
}
const hpPct = computed(() => Math.max(0, (chaseGame.hp / chaseGame.hpMax) * 100))
const powerPct = computed(() => Math.max(0, Math.min(100, chaseGame.power)))

// Power reicht nicht für einen Dash: Anzeige blinkt kurz
const powerFail = ref(false)
let failTimer = 0
watch(
  () => chaseGame.powerFail,
  () => {
    powerFail.value = true
    clearTimeout(failTimer)
    failTimer = setTimeout(() => (powerFail.value = false), 450)
  },
)

// Im Spiel nachfragen, bevor der Tab geschlossen wird (Strg+W beim Nitro mit Strg + W-Gas)
function onBeforeUnload(e) {
  if (chaseGame.mode !== 'play' && chaseGame.mode !== 'countdown') return
  e.preventDefault()
  e.returnValue = ''
}
const countText = computed(() => {
  if (chaseGame.mode === 'intro') return 'GET READY'
  if (chaseGame.mode !== 'countdown') return ''
  return String(Math.ceil(chaseGame.countdown) || 1)
})
// "GO!" kurz nach dem Start
const go = ref(false)
let goTimer = 0
watch(
  () => chaseGame.mode,
  (m, old) => {
    if (m === 'play' && old === 'countdown') {
      go.value = true
      clearTimeout(goTimer)
      goTimer = setTimeout(() => (go.value = false), 900)
    }
  },
)

// Roter Rand bei Treffern
const flash = ref(false)
let flashTimer = 0
watch(
  () => chaseGame.hit,
  () => {
    flash.value = true
    clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (flash.value = false), 160)
  },
)

function onKey(e) {
  if (!active.value) return
  if (e.key === 'Escape') {
    // vor dem Dialog abfangen: ESC beendet das Spiel, nicht den Automaten
    e.stopPropagation()
    e.preventDefault()
    exitChaseGame()
  } else if (chaseGame.mode === 'over' && (e.code === 'Enter' || e.code === 'NumpadEnter')) {
    e.preventDefault()
    startChaseGame()
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearTimeout(failTimer)
  clearTimeout(goTimer)
  clearTimeout(flashTimer)
  // Automat geschlossen oder Spiel gestartet: Lauf beenden und Münzen gutschreiben
  if (active.value) exitChaseGame()
})
</script>

<template>
  <Transition name="hud">
    <div v-if="active" class="hud" :class="{ 'hud--flash': flash }">
      <div class="hud__top">
        <div class="hud__block">
          <span class="hud__label">ZEIT</span>
          <span class="hud__value">{{ fmt(chaseGame.time) }}</span>
          <span class="hud__sub">BEST {{ fmt(chaseGame.best) }}</span>
        </div>
        <div class="hud__block hud__block--center">
          <span class="hud__label">POLIZEI</span>
          <span class="hud__value hud__value--siren">{{ chaseGame.police }}</span>
          <span class="hud__sub">{{ chaseGame.wrecked }} ZERSTÖRT</span>
        </div>
        <div class="hud__block hud__block--right">
          <span class="hud__label">MÜNZEN</span>
          <span class="hud__value hud__value--gold">
            <v-icon icon="mdi-circle-multiple" size="0.9em" />
            {{ chaseGame.mode === 'over' ? chaseGame.runCoins : chaseGame.coins }}
          </span>
          <span class="hud__sub">1 MÜNZE = 1 CREDIT</span>
        </div>
      </div>

      <div class="hud__hp">
        <span class="hud__label">HP</span>
        <div class="hud__hp-bar" :class="{ 'hud__hp-bar--low': hpPct < 35 }">
          <i :style="{ width: hpPct + '%' }" />
        </div>
        <span class="hud__hp-num">{{ chaseGame.hp }}</span>
      </div>

      <div class="hud__power" :class="{ 'hud__power--nitro': chaseGame.nitro, 'hud__power--fail': powerFail }">
        <span class="hud__label">POWER</span>
        <div class="hud__power-bar"><i :style="{ width: powerPct + '%' }" /></div>
        <span class="hud__power-tag">
          <template v-if="chaseGame.nitro">NITRO!</template>
          <template v-else-if="chaseGame.drifting && chaseGame.mode === 'play'">DRIFT LÄDT</template>
        </span>
      </div>

      <div class="hud__help">
        <template v-if="chaseGame.device === 'gamepad'">RT GAS · LT BREMSE · STICK LENKEN · RB HANDBREMSE · X ANTIPPEN + LENKEN DASH · X HALTEN NITRO</template>
        <template v-else>W/↑ GAS · S/↓ BREMSE · A D LENKEN · LEERTASTE HANDBREMSE · SHIFT/STRG ANTIPPEN + LENKEN DASH · HALTEN NITRO</template>
        · ESC MENÜ
      </div>

      <Transition name="count" mode="out-in">
        <div v-if="countText" :key="countText" class="hud__count">{{ countText }}</div>
        <div v-else-if="go" key="go" class="hud__count hud__count--go">GO!</div>
      </Transition>

      <Transition name="over">
        <div v-if="chaseGame.mode === 'over'" class="hud__over">
          <div class="hud__over-title">BUSTED</div>
          <div class="hud__over-row">
            <span>ÜBERLEBT</span><b>{{ fmt(chaseGame.time) }}</b>
          </div>
          <div v-if="chaseGame.newBest" class="hud__over-best">NEUE BESTZEIT!</div>
          <div class="hud__over-row">
            <span>MÜNZEN</span><b class="hud__value--gold">+{{ chaseGame.runCoins }} CREDITS</b>
          </div>
          <div class="hud__over-row">
            <span>STREIFENWAGEN ZERSTÖRT</span><b>{{ chaseGame.wrecked }}</b>
          </div>
          <div class="hud__over-actions">
            <button type="button" class="hud__btn hud__btn--go" @click="startChaseGame">NOCHMAL</button>
            <button type="button" class="hud__btn" @click="exitChaseGame">MENÜ</button>
          </div>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 3;
  padding: 3cqh 2.2cqw;
  font-family: var(--arcade-font, 'Press Start 2P', monospace);
  color: #fff;
  pointer-events: none;
  text-shadow: 0 0 8px rgba(0, 0, 0, 0.8);
}

/* Treffer: kurzer roter Rand */
.hud::before {
  content: '';
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 12cqh rgba(255, 20, 50, 0.85);
  opacity: 0;
  transition: opacity 0.25s;
}

.hud--flash::before {
  opacity: 1;
  transition: none;
}

.hud__top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.hud__block {
  display: flex;
  flex-direction: column;
  gap: 0.8cqh;
}

.hud__block--center {
  align-items: center;
}

.hud__block--right {
  align-items: flex-end;
}

.hud__label {
  font-size: clamp(7px, 1.8cqh, 11px);
  letter-spacing: 2px;
  color: var(--arcade-blue, #8fd8ff);
}

.hud__value {
  font-size: clamp(12px, 4.2cqh, 26px);
}

.hud__value--gold {
  color: #ffcf3d;
  text-shadow: 0 0 10px rgba(255, 190, 40, 0.7);
}

.hud__value--siren {
  animation: hud-siren 0.6s steps(2) infinite;
}

@keyframes hud-siren {
  0% {
    color: #ff3048;
    text-shadow: 0 0 10px #ff3048;
  }
  50% {
    color: #4f7dff;
    text-shadow: 0 0 10px #4f7dff;
  }
}

.hud__sub {
  font-size: clamp(6px, 1.5cqh, 9px);
  opacity: 0.7;
}

.hud__hp {
  position: absolute;
  left: 2.2cqw;
  bottom: 8.4cqh;
  display: flex;
  align-items: center;
  gap: 1.2cqw;
}

.hud__hp-bar {
  width: 32cqw;
  height: 2.6cqh;
  min-height: 8px;
  padding: 2px;
  border: 2px solid rgba(255, 255, 255, 0.7);
  border-radius: 3px;
  background: rgba(5, 2, 15, 0.75);
  box-shadow: 0 0 12px rgba(57, 245, 176, 0.45);
}

.hud__hp-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #39f5b0, #2fd3ff);
  transition: width 0.25s;
}

.hud__hp-bar--low {
  box-shadow: 0 0 14px rgba(255, 40, 70, 0.8);
}

.hud__hp-bar--low i {
  background: linear-gradient(90deg, #ff2846, #ff6a3d);
  animation: hud-low 0.5s steps(2) infinite;
}

@keyframes hud-low {
  50% {
    opacity: 0.4;
  }
}

.hud__hp-num {
  font-size: clamp(9px, 2.6cqh, 15px);
}

.hud__power {
  position: absolute;
  left: 2.2cqw;
  bottom: 3.6cqh;
  display: flex;
  align-items: center;
  gap: 1.2cqw;
}

.hud__power-bar {
  width: 22cqw;
  height: 1.8cqh;
  min-height: 6px;
  padding: 2px;
  border: 2px solid rgba(255, 255, 255, 0.6);
  border-radius: 3px;
  position: relative;
  background: rgba(5, 2, 15, 0.75);
  box-shadow: 0 0 10px rgba(120, 90, 255, 0.5);
}

/* Trennstriche für die vier Dashes */
.hud__power-bar::after {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(90deg, transparent 0 calc(25% - 1px), rgba(255, 255, 255, 0.55) calc(25% - 1px) 25%);
  pointer-events: none;
}

.hud__power-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #6a5bff, #ff3fd0);
  transition: width 0.12s;
}

.hud__power-tag {
  min-width: 10cqw;
  font-size: clamp(6px, 1.6cqh, 10px);
  color: #ff8af0;
}

.hud__power--nitro .hud__power-bar {
  box-shadow: 0 0 16px rgba(47, 211, 255, 0.9);
}

.hud__power--nitro .hud__power-bar i {
  background: linear-gradient(90deg, #2fd3ff, #ffffff);
}

.hud__power--nitro .hud__power-tag {
  color: #2fd3ff;
  animation: hud-low 0.25s steps(2) infinite;
}

.hud__power--fail .hud__power-bar {
  border-color: #ff3048;
  animation: hud-low 0.15s steps(2) 3;
}

.hud__help {
  position: absolute;
  right: 2.2cqw;
  bottom: 3.6cqh;
  max-width: 48cqw;
  line-height: 1.7;
  text-align: right;
  font-size: clamp(6px, 1.4cqh, 9px);
  opacity: 0.65;
}

.hud__count {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: clamp(28px, 16cqh, 110px);
  color: #ffcf3d;
  text-shadow:
    0 0 20px rgba(255, 190, 40, 0.9),
    6px 6px 0 #b3157a;
}

.hud__count--go {
  color: #39f5b0;
  text-shadow:
    0 0 24px rgba(57, 245, 176, 0.9),
    6px 6px 0 #1d4a9e;
}

.hud__over {
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  flex-direction: column;
  gap: 2cqh;
  min-width: 46cqw;
  padding: 4cqh 3cqw;
  border: 2px solid #ff3048;
  border-radius: 10px;
  background: rgba(10, 4, 20, 0.9);
  box-shadow:
    0 0 30px rgba(255, 48, 72, 0.6),
    inset 0 0 20px rgba(255, 48, 72, 0.25);
  transform: translate(-50%, -50%);
  pointer-events: auto;
}

.hud__over-title {
  text-align: center;
  font-size: clamp(18px, 8cqh, 54px);
  color: #ff3048;
  text-shadow:
    0 0 18px #ff3048,
    4px 4px 0 #1d1060;
  animation: hud-siren 0.6s steps(2) infinite;
}

.hud__over-row {
  display: flex;
  justify-content: space-between;
  gap: 3cqw;
  font-size: clamp(7px, 2cqh, 12px);
}

.hud__over-best {
  text-align: center;
  font-size: clamp(8px, 2.2cqh, 13px);
  color: #39f5b0;
  animation: hud-low 0.6s steps(2) infinite;
}

.hud__over-actions {
  display: flex;
  justify-content: center;
  gap: 2cqw;
  margin-top: 1cqh;
}

.hud__btn {
  padding: 1.4cqh 2cqw;
  border: 2px solid currentColor;
  border-radius: 4px;
  background: none;
  color: var(--arcade-blue, #8fd8ff);
  font: inherit;
  font-size: clamp(8px, 2cqh, 12px);
  cursor: pointer;
}

.hud__btn--go {
  color: #ffcf3d;
}

.hud__btn:hover {
  background: rgba(255, 255, 255, 0.08);
}

.hud-enter-active,
.hud-leave-active {
  transition: opacity 0.5s;
}

.hud-enter-from,
.hud-leave-to {
  opacity: 0;
}

.count-enter-active {
  transition:
    transform 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.5),
    opacity 0.25s;
}

.count-leave-active {
  transition:
    transform 0.2s,
    opacity 0.2s;
}

.count-enter-from {
  transform: scale(2.2);
  opacity: 0;
}

.count-leave-to {
  transform: scale(0.6);
  opacity: 0;
}

.over-enter-active {
  transition:
    transform 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3),
    opacity 0.3s;
}

.over-enter-from {
  transform: translate(-50%, -50%) scale(0.7);
  opacity: 0;
}
</style>
