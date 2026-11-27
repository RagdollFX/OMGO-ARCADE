<!--
  OMGO MEMORY: Memory mit echten Creatives in einer alten Taverne (three.js).
  Jede Runde liegen mehr Karten auf dem Tisch (2×2, 3×3, … bis 6×6, danach spukt es).
  Szene in tavern.js, Lichtschächte in volumetrics.js, Karten in cards.js, Ablauf in engine.js,
  Regeln/Leben/Punkte in rules.js.

  Steuerung: Klick auf eine Karte deckt sie auf, R startet neu.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { createGame } from './engine'

const emit = defineEmits(['exit'])

const canvasRef = ref(null)
const cssRef = ref(null)
const hud = ref(null)
const cursor = ref('default')
let game = null

const hearts = computed(() =>
  hud.value ? Array.from({ length: hud.value.maxLives }, (_, i) => i < hud.value.lives) : [],
)
const showHelp = computed(
  () => hud.value && hud.value.round === 1 && hud.value.phase === 'play' && !hud.value.message,
)

// Ohne Creative-Manager-API: gespielt wird mit den Vorschaubildern aus public/thumbs (siehe cards.js).

function ndc(event) {
  const rect = canvasRef.value.getBoundingClientRect()
  return [((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1]
}

function onPointerMove(event) {
  game?.setPointer(...ndc(event), true)
}

function onPointerLeave() {
  game?.setPointer(0, 0, false)
}

function onPointerDown(event) {
  if (event.button !== 0) return
  game?.click(...ndc(event))
}

function onKeyDown(event) {
  if (event.code === 'KeyR') game?.restart()
  else if ((event.code === 'Space' || event.code === 'Enter') && hud.value?.over) {
    event.preventDefault()
    game?.restart()
  }
}

onMounted(() => {
  game = createGame(canvasRef.value, cssRef.value, {
    creatives: Promise.resolve([]),
    isLive: () => false,
    onHud: (value) => (hud.value = value),
    onCursor: (value) => (cursor.value = value),
  })
  window.addEventListener('keydown', onKeyDown)
})

onBeforeUnmount(() => {
  game?.destroy()
  window.removeEventListener('keydown', onKeyDown)
})

const pad = (n, len = 6) => String(n).padStart(len, '0')
</script>

<template>
  <div class="memory">
    <canvas
      ref="canvasRef"
      class="memory__canvas"
      :style="{ cursor }"
      aria-label="OMGO MEMORY – Spieltisch"
      @pointermove="onPointerMove"
      @pointerleave="onPointerLeave"
      @pointerdown.prevent="onPointerDown"
      @contextmenu.prevent
    />
    <!-- Live-Creatives auf den offenen Karten (CSS3D) -->
    <div ref="cssRef" class="memory__live" aria-hidden="true" />

    <template v-if="hud">
      <!-- Oben links: Leben, Punkte, Kombo -->
      <div class="memory__status">
        <div class="memory__hearts" :aria-label="`${hud.lives} von ${hud.maxLives} Leben`">
          <v-icon
            v-for="(full, i) in hearts"
            :key="i"
            :icon="full ? 'mdi-heart' : 'mdi-heart-outline'"
            :class="{ 'memory__heart--full': full }"
            size="22"
          />
        </div>
        <div class="memory__score">{{ pad(hud.score) }}</div>
        <div v-if="hud.combo > 1" class="memory__combo">KOMBO x{{ hud.factor }}</div>
      </div>

      <!-- Oben Mitte: Runde -->
      <div v-if="hud.phase !== 'loading' && hud.phase !== 'error'" class="memory__round">
        <div class="memory__round-title">
          <v-icon v-if="hud.haunted" icon="mdi-ghost" size="16" />
          RUNDE {{ hud.round }}
        </div>
        <div class="memory__round-sub">{{ hud.size }}×{{ hud.size }} · {{ hud.pairsLeft }} PAARE OFFEN</div>
      </div>

      <!-- Oben rechts: zurück und Highscore -->
      <div class="memory__right">
        <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" class="memory__back" @click="emit('exit')">
          Arcade
        </v-btn>
        <div class="memory__best">HI {{ pad(hud.best) }}</div>
        <div v-if="hud.bestRound" class="memory__best memory__best--round">BESTE RUNDE {{ hud.bestRound }}</div>
      </div>

      <!-- Ansagen -->
      <div
        v-if="hud.banner"
        :key="hud.banner.id"
        class="memory__banner"
        :class="hud.banner.kind && `memory__banner--${hud.banner.kind}`"
      >
        <div class="memory__banner-title">{{ hud.banner.title }}</div>
        <div v-if="hud.banner.sub" class="memory__banner-sub">{{ hud.banner.sub }}</div>
      </div>
      <div
        v-if="hud.message"
        :key="hud.message.id"
        class="memory__message"
        :class="`memory__message--${hud.message.kind}`"
      >
        {{ hud.message.text }}
      </div>
      <div v-else-if="showHelp" class="memory__help">
        Finde die Paare · Pech mit unbekannten Karten ist gratis<br />
        Wer Gesehenes vergisst, verliert ein Leben
      </div>

      <div v-if="hud.hurt" :key="`hurt-${hud.hurt}`" class="memory__hurt" aria-hidden="true" />

      <!-- Laden, Fehler, Game Over -->
      <div v-if="hud.loading" class="memory__overlay">
        <div class="memory__overlay-title">DIE TAVERNE ÖFFNET</div>
        <div class="memory__dots"><span /><span /><span /></div>
      </div>
      <div v-else-if="hud.phase === 'error'" class="memory__overlay memory__overlay--solid">
        <div class="memory__overlay-title memory__overlay-title--over">GESCHLOSSEN</div>
        <div class="memory__overlay-sub">{{ hud.error }}</div>
        <v-btn color="primary" class="memory__again" @click="emit('exit')">Zurück</v-btn>
      </div>
      <div v-else-if="hud.over" class="memory__overlay memory__overlay--over">
        <div class="memory__overlay-title memory__overlay-title--over">GAME OVER</div>
        <div class="memory__stats">
          <span>RUNDE</span><b>{{ hud.round }}</b>
          <span>PUNKTE</span><b>{{ hud.score }}</b>
          <span>HIGHSCORE</span><b>{{ hud.best }}</b>
          <span>BESTE RUNDE</span><b>{{ hud.bestRound }}</b>
        </div>
        <v-btn color="primary" class="memory__again" @click="game?.restart()">Nochmal (R)</v-btn>
      </div>
    </template>
  </div>
</template>

<style scoped>
.memory {
  --m-font: 'Press Start 2P', ui-monospace, monospace;
  --m-gold: var(--color-primary, #ffc547);
  --m-ember: #ff9a48;
  --m-parchment: #f3e2bf;
  --m-blood: #ff4d5a;
  --m-ghost: #9fdcff;

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b0604;
  color: #fff;
  font-family: var(--m-font);
  user-select: none;
}

.memory__canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}

.memory__live {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.memory__status,
.memory__round,
.memory__right,
.memory__banner,
.memory__message,
.memory__help,
.memory__hurt {
  position: absolute;
  pointer-events: none;
}

/* ---------- Oben links ---------- */
.memory__status {
  top: 12px;
  left: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.memory__hearts {
  display: flex;
  gap: 2px;
  color: rgba(255, 255, 255, 0.35);
}

.memory__heart--full {
  color: var(--m-blood);
  filter: drop-shadow(0 0 6px rgba(255, 60, 70, 0.7));
}

.memory__score {
  font-size: clamp(14px, 2vw, 20px);
  color: var(--m-gold);
  text-shadow: 0 0 10px var(--m-gold);
}

.memory__combo {
  font-size: 9px;
  color: var(--m-ember);
  text-shadow: 0 0 8px var(--m-ember);
}

/* ---------- Oben Mitte ---------- */
.memory__round {
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  text-align: center;
}

.memory__round-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: clamp(12px, 1.8vw, 16px);
  color: var(--m-parchment);
  text-shadow: 0 0 10px var(--m-ember);
}

.memory__round-sub {
  margin-top: 8px;
  font-size: 8px;
  opacity: 0.8;
}

.memory__offline {
  margin-top: 6px;
  font-size: 7px;
  color: var(--m-ember);
  opacity: 0.85;
}

/* ---------- Oben rechts ---------- */
.memory__right {
  z-index: 2; /* bleibt über Game Over klickbar */
  top: 8px;
  right: 8px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.memory__back {
  color: var(--m-parchment);
  font-family: var(--m-font);
  font-size: 9px;
  text-shadow: 0 0 6px #000;
}

.memory__right .v-btn {
  pointer-events: auto;
}

.memory__best {
  padding-right: 10px;
  font-size: 9px;
  color: var(--m-gold);
}

.memory__best--round {
  font-size: 7px;
  color: rgba(255, 255, 255, 0.7);
}

/* ---------- Ansagen ---------- */
.memory__banner {
  top: 34%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  white-space: nowrap;
  animation: memory-pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
}

.memory__banner-title {
  font-size: clamp(20px, 4.6vw, 42px);
  color: var(--m-gold);
  text-shadow:
    0 0 14px rgba(255, 170, 60, 0.8),
    4px 4px 0 #2a1406;
}

.memory__banner-sub {
  margin-top: 14px;
  font-size: clamp(9px, 1.4vw, 12px);
  color: var(--m-parchment);
  text-shadow: 0 0 8px #000;
}

.memory__banner--win .memory__banner-title {
  color: #ffe08a;
}

.memory__banner--spook .memory__banner-sub {
  color: var(--m-ghost);
  text-shadow: 0 0 10px var(--m-ghost);
}

.memory__message {
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  padding: 9px 14px;
  background: rgba(10, 5, 2, 0.6);
  font-size: clamp(8px, 1.2vw, 10px);
  line-height: 1.6;
  text-align: center;
  animation: memory-pop 0.3s ease-out;
}

.memory__message--good {
  color: var(--m-gold);
  text-shadow: 0 0 10px var(--m-gold);
}

.memory__message--bad {
  color: var(--m-blood);
  text-shadow: 0 0 10px var(--m-blood);
  animation:
    memory-pop 0.3s ease-out,
    memory-shake 0.1s 3;
}

.memory__message--neutral {
  color: var(--m-parchment);
}

.memory__message--spook {
  color: var(--m-ghost);
  text-shadow: 0 0 12px var(--m-ghost);
}

.memory__help {
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  padding: 8px 14px;
  background: rgba(0, 0, 0, 0.55);
  font-size: 8px;
  line-height: 1.9;
  text-align: center;
}

.memory__hurt {
  inset: 0;
  box-shadow: inset 0 0 120px rgba(255, 30, 40, 0.75);
  animation: memory-hurt 0.8s ease-out forwards;
}

/* ---------- Overlays ---------- */
.memory__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 16px;
  background: rgba(8, 4, 2, 0.55);
  text-align: center;
}

.memory__overlay--solid {
  background: rgba(8, 4, 2, 0.9);
}

.memory__overlay--over {
  background: rgba(24, 4, 6, 0.62);
  backdrop-filter: blur(1px);
}

.memory__overlay-title {
  font-size: clamp(16px, 3.6vw, 32px);
  color: var(--m-gold);
  text-shadow: 0 0 14px rgba(255, 170, 60, 0.8);
}

.memory__overlay-title--over {
  color: var(--m-blood);
  text-shadow:
    0 0 16px var(--m-blood),
    4px 4px 0 #2a0f0f;
}

.memory__overlay-sub {
  max-width: 520px;
  font-size: 9px;
  line-height: 1.8;
  opacity: 0.85;
}

.memory__dots {
  display: flex;
  gap: 10px;
}

.memory__dots span {
  width: 10px;
  height: 10px;
  background: var(--m-ember);
  box-shadow: 0 0 10px var(--m-ember);
  animation: memory-blink 1s steps(1) infinite;
}

.memory__dots span:nth-child(2) {
  animation-delay: 0.33s;
}

.memory__dots span:nth-child(3) {
  animation-delay: 0.66s;
}

.memory__stats {
  display: grid;
  grid-template-columns: auto auto;
  gap: 10px 28px;
  font-size: 11px;
}

.memory__stats b {
  color: var(--m-gold);
  text-align: right;
}

.memory__again {
  font-family: var(--m-font);
  font-size: 10px;
}

@keyframes memory-pop {
  from {
    opacity: 0;
    scale: 0.6;
  }
}

@keyframes memory-shake {
  50% {
    translate: 2px -1px;
  }
}

@keyframes memory-blink {
  50% {
    opacity: 0.2;
  }
}

@keyframes memory-hurt {
  to {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .memory * {
    animation: none !important;
  }
}
</style>
