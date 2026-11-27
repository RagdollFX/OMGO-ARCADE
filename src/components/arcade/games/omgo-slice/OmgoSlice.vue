<!--
  OMGO SLICE: Obst schneiden an der Smoothie-Bar (three.js), im Look des Werbebanners (banner.webp).
  Früchte werden genau dort geteilt, wo die Klinge sie trifft; Saft spritzt aus der Schnittfläche
  und bleibt als Fleck auf dem Stoffbanner oder der Theke. Ablauf in engine.js, Voxel und Schnitt in
  voxels.js, Früchte in fruits.js, Effekte in fx.js, Kulisse in scenery.js, Stoffbanner in cloth.js,
  Regeln und Wellen in rules.js.

  Steuerung: Maustaste (oder Finger) halten und durch die Früchte ziehen. Bomben nicht treffen.
  R startet neu.
-->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { createGame } from './engine'

const emit = defineEmits(['exit'])

const canvasRef = ref(null)
const hud = ref(null)
const popups = ref([])
let game = null

const strikeMarks = computed(() =>
  hud.value ? Array.from({ length: hud.value.maxStrikes }, (_, i) => i < hud.value.strikes) : [],
)

function ndc(event) {
  const rect = canvasRef.value?.getBoundingClientRect()
  if (!rect?.width || !rect.height) return null
  return [((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1]
}

function send(event, isDown) {
  const p = ndc(event)
  if (p) game?.pointer(p[0], p[1], isDown)
}

let down = false

function onPointerDown(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  down = true
  try {
    // Klinge bleibt aktiv, auch wenn der Zeiger kurz den Bildschirm verlässt
    canvasRef.value.setPointerCapture(event.pointerId)
  } catch {
    // ohne aktiven Zeiger (z. B. synthetische Events) geht es auch ohne Capture
  }
  send(event, true)
}

function onPointerMove(event) {
  // Hohe Mausraten: alle Zwischenpositionen mitnehmen, damit schnelle Schnitte nichts überspringen
  const events = event.getCoalescedEvents?.() ?? []
  for (const e of events.length ? events : [event]) send(e, down)
}

function onPointerUp(event) {
  if (!down) return
  down = false
  send(event, false)
}

function onKeyDown(event) {
  if (event.code === 'KeyR') game?.restart()
  else if ((event.code === 'Space' || event.code === 'Enter') && hud.value?.over) {
    event.preventDefault()
    game?.restart()
  }
}

function addPopup(popup) {
  popups.value.push(popup)
  setTimeout(() => {
    popups.value = popups.value.filter((p) => p.id !== popup.id)
  }, 1200)
}

onMounted(() => {
  game = createGame(canvasRef.value, {
    onHud: (value) => (hud.value = value),
    onPopup: addPopup,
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
  <div class="slice">
    <canvas
      ref="canvasRef"
      class="slice__canvas"
      aria-label="OMGO SLICE – Spielfläche"
      @pointerdown.prevent="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @lostpointercapture="onPointerUp"
      @contextmenu.prevent
    />

    <template v-if="hud">
      <!-- Oben links: Punkte -->
      <div class="slice__status">
        <div class="slice__score">{{ pad(hud.score) }}</div>
        <div class="slice__best">HI {{ pad(hud.best) }}</div>
      </div>

      <!-- Oben rechts: zurück und Fehler -->
      <div class="slice__right">
        <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" class="slice__back" @click="emit('exit')">
          Arcade
        </v-btn>
        <div
          v-if="hud.phase === 'play' || hud.phase === 'over-pending'"
          class="slice__strikes"
          :aria-label="`${hud.strikes} von ${hud.maxStrikes} Fehlern`"
        >
          <span v-for="(hit, i) in strikeMarks" :key="i" :class="{ 'slice__strike--hit': hit }">✕</span>
        </div>
      </div>

      <!-- Schwebende Anzeigen (Kombo, verpasste Frucht) -->
      <div
        v-for="p in popups"
        :key="p.id"
        class="slice__popup"
        :class="`slice__popup--${p.kind}`"
        :style="{ left: `${p.x}%`, top: `${p.y}%` }"
      >
        {{ p.text }}
      </div>

      <div
        v-if="hud.banner"
        :key="hud.banner.id"
        class="slice__banner"
        :class="hud.banner.kind && `slice__banner--${hud.banner.kind}`"
      >
        <div class="slice__banner-title">{{ hud.banner.title }}</div>
        <div v-if="hud.banner.sub" class="slice__banner-sub">{{ hud.banner.sub }}</div>
      </div>

      <div v-if="hud.phase === 'title'" class="slice__title">
        <div class="slice__hint">Melone durchschneiden zum Starten</div>
        <div class="slice__help">Maustaste halten und ziehen · Bomben meiden · R = Neustart</div>
      </div>

      <div v-if="hud.loading" class="slice__overlay">
        <div class="slice__overlay-title">KLINGE WIRD GESCHLIFFEN</div>
        <div class="slice__dots"><span /><span /><span /></div>
      </div>
      <div v-else-if="hud.over" class="slice__overlay slice__overlay--over">
        <div class="slice__overlay-title slice__overlay-title--over">GAME OVER</div>
        <div class="slice__stats">
          <span>PUNKTE</span><b>{{ hud.score }}</b>
          <span>FRÜCHTE</span><b>{{ hud.sliced }}</b>
          <span>HIGHSCORE</span><b>{{ hud.best }}</b>
          <span>BESTE KOMBO</span><b>{{ hud.bestCombo }}</b>
        </div>
        <v-btn color="primary" class="slice__again" @click="game?.restart()">Nochmal (R)</v-btn>
      </div>
    </template>
  </div>
</template>

<style scoped>
.slice {
  --s-font: 'Press Start 2P', ui-monospace, monospace;
  --s-gold: #ffd23a;
  --s-juice: #ff3b5c;
  --s-leaf: #8de03a;
  --s-cream: #ffffff;
  --s-neon: #c43cff;
  --s-ink: #3a0a66;

  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #3f9bff;
  color: #fff;
  font-family: var(--s-font);
  user-select: none;
  container-type: size;
}

.slice__canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: crosshair;
}

.slice__status,
.slice__right,
.slice__popup,
.slice__banner,
.slice__title {
  position: absolute;
  pointer-events: none;
}

.slice__status {
  top: 14px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.slice__score {
  font-size: clamp(14px, 4.5cqh, 26px);
  color: var(--s-gold);
  text-shadow:
    0 0 12px rgba(196, 60, 255, 0.8),
    3px 3px 0 var(--s-ink);
}

.slice__best {
  font-size: 9px;
  color: var(--s-cream);
  text-shadow: 2px 2px 0 var(--s-ink);
}

.slice__right {
  z-index: 2;
  top: 8px;
  right: 8px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.slice__right .v-btn {
  pointer-events: auto;
}

.slice__back {
  color: var(--s-cream);
  font-family: var(--s-font);
  font-size: 9px;
  text-shadow: 2px 2px 0 var(--s-ink);
}

.slice__strikes {
  display: flex;
  gap: 6px;
  padding-right: 10px;
  font-size: clamp(14px, 4.2cqh, 24px);
  color: rgba(255, 255, 255, 0.45);
  text-shadow: 2px 2px 0 rgba(58, 10, 102, 0.5);
}

.slice__strike--hit {
  color: var(--s-juice);
  text-shadow: 0 0 10px var(--s-juice);
  animation: slice-pop 0.35s cubic-bezier(0.2, 1.6, 0.4, 1);
}

.slice__popup {
  transform: translate(-50%, -50%);
  white-space: nowrap;
  animation: slice-float 1.2s ease-out forwards;
}

.slice__popup--combo {
  font-size: clamp(11px, 4cqh, 20px);
  color: var(--s-gold);
  text-shadow:
    0 0 12px rgba(196, 60, 255, 0.9),
    3px 3px 0 var(--s-ink);
}

.slice__popup--miss {
  font-size: 26px;
  color: var(--s-juice);
  text-shadow: 0 0 14px var(--s-juice);
}

.slice__banner {
  top: 34%;
  left: 50%;
  transform: translate(-50%, -50%);
  text-align: center;
  white-space: nowrap;
  animation: slice-pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1);
}

.slice__banner-title {
  font-size: clamp(18px, 9cqh, 48px);
  color: var(--s-gold);
  text-shadow:
    0 0 16px rgba(196, 60, 255, 0.9),
    4px 4px 0 var(--s-ink);
}

.slice__banner--bad .slice__banner-title {
  color: var(--s-juice);
  text-shadow:
    0 0 16px var(--s-juice),
    4px 4px 0 var(--s-ink);
}

.slice__banner-sub {
  margin-top: 14px;
  font-size: clamp(7px, 2.2cqh, 11px);
  color: var(--s-cream);
  text-shadow: 2px 2px 0 var(--s-ink);
}

.slice__title {
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  padding: 6cqh 16px 5cqh;
  text-align: center;
}

.slice__hint {
  margin-top: auto;
  margin-bottom: 18px;
  font-size: clamp(8px, 2.6cqh, 13px);
  color: var(--s-gold);
  text-shadow:
    0 0 10px rgba(196, 60, 255, 0.9),
    2px 2px 0 var(--s-ink);
  animation: slice-blink 1.4s ease-in-out infinite;
}

.slice__help {
  font-size: 8px;
  color: var(--s-cream);
  text-shadow: 2px 2px 0 var(--s-ink);
}

.slice__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 16px;
  background: radial-gradient(circle, rgba(90, 20, 150, 0.72), rgba(30, 6, 60, 0.88));
  text-align: center;
}

.slice__overlay--over {
  background: rgba(40, 8, 70, 0.62);
  backdrop-filter: blur(2px);
}

.slice__overlay-title {
  font-size: clamp(13px, 6cqh, 30px);
  color: var(--s-gold);
  text-shadow:
    0 0 14px rgba(196, 60, 255, 0.9),
    3px 3px 0 var(--s-ink);
}

.slice__overlay-title--over {
  color: var(--s-juice);
  text-shadow:
    0 0 16px var(--s-juice),
    4px 4px 0 var(--s-ink);
}

.slice__stats {
  display: grid;
  grid-template-columns: auto auto;
  gap: 10px 28px;
  font-size: 11px;
}

.slice__stats b {
  color: var(--s-gold);
  text-align: right;
}

.slice__again {
  font-family: var(--s-font);
  font-size: 10px;
}

.slice__dots {
  display: flex;
  gap: 10px;
}

.slice__dots span {
  width: 10px;
  height: 10px;
  background: var(--s-juice);
  box-shadow: 0 0 10px var(--s-juice);
  animation: slice-blink 1s steps(1) infinite;
}

.slice__dots span:nth-child(2) {
  animation-delay: 0.33s;
}

.slice__dots span:nth-child(3) {
  animation-delay: 0.66s;
}

@keyframes slice-pop {
  from {
    opacity: 0;
    scale: 0.6;
  }
}

@keyframes slice-float {
  0% {
    opacity: 0;
    scale: 0.6;
  }
  15% {
    opacity: 1;
    scale: 1.1;
  }
  100% {
    opacity: 0;
    translate: 0 -40px;
  }
}

@keyframes slice-blink {
  50% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .slice * {
    animation: none !important;
  }
}
</style>
