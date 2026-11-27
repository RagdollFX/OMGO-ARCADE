<!--
  OMGO-DASH: 3D-Jump-'n'-Run mit dem OMG-Logo als Spielfigur. Startet direkt im Endlos-Modus.
  Spiellogik und three.js-Darstellung stehen in engine.js, prozedurale PBR-Texturen in textures.js,
  der Generator der Strecke in endless.js. (engine.js kann mit mode: 'level' auch das feste Level
  aus level.js spielen, das ist im Arcade aktuell nicht verknüpft.)
  Steuerung: Klick/Touch, Leertaste, Pfeil hoch oder W (gedrückt halten springt immer wieder), R = Neustart.
-->
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createGame } from './engine'

const emit = defineEmits(['exit'])

const canvasRef = ref(null)
const hud = ref({ score: 0, best: 0, attempts: 1 })
let game = null

const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW'])

function onKeyDown(event) {
  if (JUMP_KEYS.has(event.code)) {
    event.preventDefault()
    game?.setInput(true)
  } else if (event.code === 'KeyR') {
    game?.restart()
  }
}

function onKeyUp(event) {
  if (JUMP_KEYS.has(event.code)) game?.setInput(false)
}

function press(event) {
  event.currentTarget.setPointerCapture?.(event.pointerId)
  game?.setInput(true)
}

function release() {
  game?.setInput(false)
}

onMounted(() => {
  game = createGame(canvasRef.value, {
    mode: 'endless',
    onHud: (stats) => (hud.value = stats),
  })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', release)
})

onBeforeUnmount(() => {
  game?.destroy()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', release)
})
</script>

<template>
  <div class="omgo-dash">
    <canvas
      ref="canvasRef"
      class="omgo-dash__canvas"
      aria-label="OMGO-DASH – Spielfeld"
      @pointerdown.prevent="press"
      @pointerup="release"
      @pointercancel="release"
      @contextmenu.prevent
    />

    <!-- Kopfzeile: Titel, Versuch, Strecke, Bestleistung -->
    <div class="omgo-dash__hud">
      <div class="omgo-dash__title">
        OMGO-DASH
        <span class="omgo-dash__attempt">Versuch {{ hud.attempts }}</span>
      </div>
      <div class="omgo-dash__distance">{{ hud.score }} m</div>
      <div class="omgo-dash__best">Highscore {{ hud.best }} m</div>
    </div>

    <v-btn
      class="omgo-dash__exit"
      prepend-icon="mdi-arrow-left"
      variant="text"
      color="white"
      size="small"
      @click="emit('exit')"
    >
      Arcade
    </v-btn>

    <div v-if="hud.attempts === 1 && hud.score < 16" class="omgo-dash__hint">
      Klicken, Leertaste oder ↑ zum Springen – gedrückt halten geht auch
    </div>
  </div>
</template>

<style scoped>
.omgo-dash {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #0b1230;
  user-select: none;
}

.omgo-dash__canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: pointer;
}

.omgo-dash__hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 110px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 24px;
  padding: 14px 20px;
  color: #fff;
  font-weight: 700;
  pointer-events: none;
}

.omgo-dash__title {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-family: 'Press Start 2P', monospace;
  font-size: 14px;
}

.omgo-dash__attempt {
  font-family: inherit;
  font-size: 9px;
  opacity: 0.75;
}

.omgo-dash__distance {
  font-family: 'Press Start 2P', monospace;
  font-size: 18px;
  text-shadow: 0 0 12px var(--color-primary);
}

.omgo-dash__best {
  font-family: 'Press Start 2P', monospace;
  font-size: 10px;
  color: var(--color-primary);
}

.omgo-dash__exit {
  position: absolute;
  top: 8px;
  right: 8px;
}

.omgo-dash__hint {
  position: absolute;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  max-width: calc(100% - 32px);
  padding: 8px 16px;
  border-radius: 20px;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  font-size: 14px;
  text-align: center;
  pointer-events: none;
}
</style>
