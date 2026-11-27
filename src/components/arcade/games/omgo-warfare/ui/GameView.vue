<!--
  Laufendes Match: Canvas, HUD, Scoreboard (Tab) und Pausenmenü (ESC bzw. Verlassen des Pointer Locks).
-->
<script setup>
import { ref, shallowRef, inject, computed, onMounted, onBeforeUnmount } from 'vue'
import { settings } from '../meta/settings.js'
import { createArenaGame } from '../client/game.js'
import GameHud from './GameHud.vue'
import ScoreBoard from './ScoreBoard.vue'
import SettingsView from './SettingsView.vue'

const props = defineProps({
  session: { type: Object, required: true },
  fullscreen: Boolean,
})
const emit = defineEmits(['end', 'leave', 'fullscreen'])
const profile = inject('arenaProfile')

const canvasRef = ref(null)
const hud = shallowRef(null)
const locked = ref(false)
const started = ref(false) // einmal gesperrt → danach zeigt Entsperren das Pausenmenü
const showSettings = ref(false)
const showBoard = ref(false)
const lockFailed = ref(false)
const confirmLeave = ref(false)
const error = ref(null)
let game = null

const isNet = computed(() => props.session.kind === 'net')

async function play() {
  if (!game) return
  showSettings.value = false
  lockFailed.value = false
  const ok = await game.lock()
  if (!ok) lockFailed.value = true // Browser sperrt kurz nach dem Verlassen (~1 s)
}

function onKey(e) {
  if (e.code === settings.keys.scoreboard) {
    e.preventDefault()
    showBoard.value = e.type === 'keydown'
  }
  if (e.type === 'keydown' && e.key === 'Escape' && game?.locked) game.unlock()
}

onMounted(() => {
  try {
    game = createArenaGame({
      canvas: canvasRef.value,
      session: props.session,
      settings,
      skins: profile.equippedSkins(),
      onHud: (h) => (hud.value = h),
      onEnd: (info) => emit('end', info),
      onLock: (v) => {
        locked.value = v
        if (v) started.value = true
        else showBoard.value = false
      },
    })
  } catch (err) {
    console.error(err)
    error.value = 'WebGL konnte nicht gestartet werden. Bitte Hardwarebeschleunigung im Browser aktivieren.'
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  game?.destroy()
  game = null
})

function leave() {
  if (!isNet.value && hud.value?.phase !== 'ended') {
    // Solo vorzeitig verlassen: kein Ergebnis, keine Credits
    props.session.endMatch()
  }
  emit('leave')
}

function endForAll() {
  props.session.endMatch()
}
</script>

<template>
  <div class="game" :class="{ 'game--locked': locked }">
    <canvas ref="canvasRef" class="game__canvas" @click="locked || play()" />

    <GameHud v-if="hud && hud.phase !== 'ended'" :hud="hud" :session="session" />

    <ScoreBoard
      v-if="hud && showBoard"
      :list="hud.scoreboard"
      :local-id="hud.localId"
      :roster="session.roster"
      :time-left="hud.timeLeft"
      :ping="session.kind === 'net' ? hud.ping : null"
    />

    <div v-if="error" class="game__overlay">
      <div class="a-panel game__card">
        <p>{{ error }}</p>
        <v-btn color="primary" @click="emit('leave')">Zurück</v-btn>
      </div>
    </div>

    <!-- Start / Pause -->
    <div v-else-if="!locked && hud?.phase !== 'ended'" class="game__overlay" @click.self="play">
      <div class="a-panel game__card" :class="{ 'game__card--wide': showSettings }">
        <template v-if="!showSettings">
          <div class="a-title game__card-title">{{ started ? 'PAUSE' : 'BEREIT?' }}</div>
          <p v-if="!started" class="game__hint">
            Klicke, um die Maus zu sperren. WASD laufen · Shift rennen · Leertaste springen · Strg sliden/ducken ·
            Linksklick schießen · Rechtsklick zielen · R nachladen · 1–5 Waffen · Tab Scoreboard · ESC Pause
          </p>
          <p v-if="isNet" class="game__hint">Das Spiel läuft im Multiplayer weiter, während du pausierst.</p>
          <p v-if="lockFailed" class="game__warn">Der Browser hat die Maus noch nicht freigegeben – bitte gleich noch einmal klicken.</p>
          <div class="game__actions">
            <v-btn color="primary" size="large" prepend-icon="mdi-play" @click="play">{{ started ? 'Weiter' : 'Spielen' }}</v-btn>
            <v-btn variant="tonal" prepend-icon="mdi-tune-variant" @click="showSettings = true">Einstellungen</v-btn>
            <v-btn variant="tonal" :prepend-icon="fullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" @click="emit('fullscreen')">
              {{ fullscreen ? 'Vollbild aus' : 'Vollbild' }}
            </v-btn>
            <v-btn v-if="isNet && session.isHost" variant="tonal" prepend-icon="mdi-flag-checkered" @click="endForAll">Match für alle beenden</v-btn>
            <v-btn variant="text" color="error" prepend-icon="mdi-exit-run" @click="confirmLeave = true">
              {{ isNet ? 'Lobby verlassen' : 'Match verlassen' }}
            </v-btn>
          </div>
          <div v-if="confirmLeave" class="game__confirm">
            <span>{{ isNet ? 'Lobby wirklich verlassen?' : 'Match abbrechen? Ohne Abschluss gibt es keine Credits.' }}</span>
            <v-btn size="small" color="error" @click="leave">Verlassen</v-btn>
            <v-btn size="small" variant="text" @click="confirmLeave = false">Abbrechen</v-btn>
          </div>
        </template>
        <template v-else>
          <SettingsView compact @back="showSettings = false" />
        </template>
      </div>
    </div>

    <div v-else-if="hud?.phase === 'ended'" class="game__overlay">
      <div class="a-title game__card-title">MATCH VORBEI</div>
    </div>
  </div>
</template>

<style scoped>
.game {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: #000;
}

.game__canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: pointer;
}

.game--locked .game__canvas {
  cursor: none;
}

.game__overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(17 26 33 / 66%);
  backdrop-filter: blur(3px);
}

.game__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  max-width: min(560px, calc(100% - 24px));
  overflow-y: auto;
  max-height: calc(100% - 32px);
  padding: 24px 28px;
  text-align: center;
}

.game__card--wide {
  width: min(900px, calc(100% - 32px));
  max-width: none;
  height: calc(100% - 32px);
  padding: 0;
  position: relative;
  overflow: hidden;
}

.game__card-title {
  font-size: 32px;
  color: var(--a-gold);
}

.game__hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--a-muted);
}

.game__warn {
  margin: 0;
  font-size: 13px;
  color: var(--a-gold);
}

.game__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
}

.game__confirm {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
  padding: 10px 14px;
  border-radius: 8px;
  background: rgba(255, 77, 90, 0.12);
  font-size: 13px;
}
</style>
