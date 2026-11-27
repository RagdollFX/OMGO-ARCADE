<!-- Rennansicht: Canvas + HUD, Pause (ESC), Rennübersicht (Tab), Steuerungshinweise. -->
<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, inject } from 'vue'
import { createGame } from '../client/game.js'
import { createInput, PAD_HELP } from '../client/input.js'
import { getAudio } from '../client/audio.js'
import { settings, keyLabel } from '../meta/settings.js'
import { TRACK_DEFS } from '../shared/tracks/index.js'
import RaceHud from './RaceHud.vue'
import './raceInstruments.css'

const props = defineProps({ session: { type: Object, required: true }, fullscreen: Boolean, gpInfo: { type: Object, default: null } })
const emit = defineEmits(['end', 'leave', 'fullscreen', 'restart'])
const profile = inject('racingProfile')

const canvasRef = ref(null)
const paused = ref(false)
const overview = ref(false)
const showHelp = ref(settings.gameplay.showControls)
const error = ref(null)
const device = ref(navigator.getGamepads?.().some((g) => g?.connected) ? 'gamepad' : 'keyboard')
const hud = reactive({ phase: 'intro', timer: 0, time: 0, place: 1, racers: 1, lap: 1, laps: 3, speed: 0, item: null, itemCount: 0, roulette: false, charge: 0, tier: 0, drift: 0, message: null, standings: [], dots: [], trackName: TRACK_DEFS[props.session.track.id].name })
let game = null
let input = null

function onKey(e) {
  if (e.code === 'Escape') {
    e.preventDefault()
    togglePause()
  } else if (e.code === settings.keys.overview) {
    e.preventDefault()
    overview.value = e.type === 'keydown'
  } else if (e.type === 'keydown' && showHelp.value && hud.phase !== 'intro') showHelp.value = false
}

function togglePause() {
  paused.value = !paused.value
  props.session.setPaused(paused.value)
  input?.setEnabled(!paused.value)
  if (paused.value) getAudio().music.stop()
  else getAudio().music.start(props.session.track.id)
}

function quit() {
  props.session.abort?.()
  emit('leave')
}

// Gamepad: Menu = Pause / weiterfahren, View = Übersicht (halten)
function onPad(action, down) {
  if (action === 'pause' && down) togglePause()
  else if (action === 'overview') overview.value = down
  else if (down && showHelp.value && hud.phase !== 'intro') showHelp.value = false
}

onMounted(() => {
  input = createInput(window, { onPad, onDevice: (kind) => (device.value = kind) })
  try {
    game = createGame(canvasRef.value, props.session, hud, {
      input,
      inputEnabled: () => !paused.value,
      localLook: profile.look(),
      onEnd: (results) => emit('end', results),
    })
  } catch (err) {
    console.error(err)
    error.value = 'WebGL konnte nicht gestartet werden. Bitte Grafikeinstellungen oder Browser prüfen.'
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  // Nur im Entwicklungsmodus: Zugriff für Browser-Tests und Debugging
  if (import.meta.env?.DEV) window.__omgoRacing = { session: props.session, hud, stats: () => game?.stats() }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  game?.dispose()
  input?.dispose()
  props.session.dispose?.()
  if (import.meta.env?.DEV) delete window.__omgoRacing
})

const controls = [
  ['throttle', 'Gas'], ['brake', 'Bremse'], ['left', 'Lenken'], ['drift', 'Handbremse (antippen = Drift)'], ['item', 'Item'], ['reset', 'Zurücksetzen'], ['camera', 'Kamera'], ['lookBack', 'Rückblick'], ['overview', 'Übersicht'],
]
const startControls = computed(() => device.value === 'gamepad'
  ? PAD_HELP.slice(0, 3)
  : [[keyLabel(settings.keys.throttle), 'Gas'], [keyLabel(settings.keys.left) + ' / ' + keyLabel(settings.keys.right), 'Lenken'], [keyLabel(settings.keys.drift), 'Drift']])
</script>

<template>
  <div class="gv">
    <canvas ref="canvasRef" class="gv__canvas" />
    <RaceHud v-if="!error" :hud="hud" :track-id="session.track.id" :overview="overview" />

    <div v-if="gpInfo && hud.phase === 'intro'" class="gv__gp race-strip">GRAND PRIX · RENNEN {{ gpInfo.index + 1 }}/{{ gpInfo.total }}</div>

    <div v-if="showHelp && !paused && (hud.phase === 'intro' || hud.phase === 'countdown')" class="gv__help race-strip">
      <div class="r-label">Steuerung</div>
      <template v-for="[key, label] in startControls" :key="key">
        <span class="gv__start-key"><kbd class="race-key">{{ key }}</kbd> {{ label }}</span>
      </template>

    </div>

    <div v-if="session.kind === 'net' && session.spectator" class="gv__spectate race-strip">Zuschauer – du fährst beim nächsten Rennen mit</div>

    <div v-if="paused" class="gv__pause">
      <div class="gv__pause-card race-panel">
        <h3>PAUSE</h3>
        <p v-if="device === 'gamepad'" class="gv__muted">Menu-Taste = weiterfahren</p>
        <p v-if="session.kind === 'net'" class="gv__muted">Im Multiplayer läuft das Rennen weiter.</p>
        <v-btn color="primary" block @click="togglePause"><i aria-hidden="true" class="race-icon race-icon--play" />Weiterfahren</v-btn>
        <v-btn v-if="session.kind === 'local'" block @click="emit('restart')"><i aria-hidden="true" class="race-icon race-icon--replay" />Neu starten</v-btn>
        <v-btn block @click="emit('fullscreen')"><i aria-hidden="true" class="race-icon race-icon--expand" />Vollbild</v-btn>
        <details class="gv__guide"><summary>Steuerung und Drift-Technik</summary>
      <template v-if="device === 'gamepad'">
        <div v-for="[btn, label] in PAD_HELP" :key="btn" class="gv__help-row">
          <kbd class="race-key">{{ btn }}</kbd><span>{{ label }}</span>
        </div>
      </template>
      <template v-else>
        <div v-for="[id, label] in controls" :key="id" class="gv__help-row">
          <kbd class="race-key">{{ id === 'left' ? `${keyLabel(settings.keys.left)} / ${keyLabel(settings.keys.right)}` : keyLabel(settings.keys[id]) }}</kbd><span>{{ label }}</span>
        </div>
      </template>
      <div class="gv__help-tip">Echtes Fahrzeug-Rig mit Heckantrieb (Karosserie, Federbeine, Reifenreibung – cannon-es): In den Drift kommst du durch Einlenken und Handbremse antippen – die Hinterräder blockieren und rutschen weg. Den Winkel steuerst du mit dem Gas: Vollgas = mehr Winkel, Gas lupfen = weniger; weiter in die Kurve lenken öffnet ihn zusätzlich. Zu viel Winkel (rote Zone) dreht dich langsam ein. Die Drift-Anzeige wertet Winkel × Tempo, der Multiplikator steigt mit Driftzeit und Richtungswechseln – Wandkontakt kostet die Combo. Abfangen: Lenkung loslassen und Gas lösen – die Vorderräder stellen sich in Fahrtrichtung, die Hinterreifen greifen wieder, dann zündet der Mini-Turbo (Funken blau → orange → lila). Gegenlenken beschleunigt das Abfangen, lange gehalten schwingt das Auto in einen Drift zur anderen Seite. Beim Countdown kurz nach „2“ Gas geben = Start-Boost.</div>
        </details>
        <div class="gv__vol">
          <span class="r-label">Musik</span>
          <v-slider v-model="settings.audio.music" :min="0" :max="1" :step="0.05" hide-details density="compact" @update:model-value="getAudio().applyVolumes()" />
          <span class="r-label">Effekte</span>
          <v-slider v-model="settings.audio.sfx" :min="0" :max="1" :step="0.05" hide-details density="compact" @update:model-value="getAudio().applyVolumes()" />
        </div>
        <v-btn block class="gv__quit" @click="quit"><i aria-hidden="true" class="race-icon race-icon--exit" />{{ session.kind === 'net' ? 'Zur Lobby' : 'Rennen verlassen' }}</v-btn>
      </div>
    </div>

    <div v-if="error" class="gv__pause"><div class="gv__pause-card race-panel"><p>{{ error }}</p><v-btn @click="emit('leave')">Zurück</v-btn></div></div>
  </div>
</template>

<style scoped>
.gv { position: absolute; inset: 0; background: #000; container-type: size; }
.gv__canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.gv__gp { position:absolute; left:50%; top:34%; transform:translateX(-50%); font:clamp(7px,1cqw,12px)/1.5 var(--r-pixel); color:#ffe195; white-space:nowrap; }
.gv__help,.gv__spectate { position:absolute; bottom:10px; left:50%; transform:translateX(-50%); max-width:60%; width:max-content; display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:4px 9px; color:#def0e6; font-size:12px; }
.gv__help .r-label,.gv__pause-card .r-label { color:#94d8cc; font:8px/1.5 var(--r-pixel); }
.gv__start-key { white-space:nowrap; }.gv kbd { display:inline-block; min-width:22px; text-align:center; font:700 11px/1.2 'Press Start Compact',monospace; color:#ffe08a; }
.gv__pause { position:absolute; inset:0; display:grid; place-items:center; background:#071019b8; }
.gv__pause-card { display:flex; flex-direction:column; gap:8px; width:min(375px,94%); max-height:94%; overflow:auto; }
.gv__pause-card h3 { margin:3px 0 6px; font:clamp(16px,2.3cqw,27px)/1.45 var(--r-pixel); color:#ffda82; }
.gv__pause-card .v-btn { flex-shrink:0; }.gv__guide { font-size:13px; color:var(--r-muted); }.gv__guide summary { color:#d8ebe0; cursor:pointer; }
.gv__help-row { display:flex; gap:8px; align-items:center; margin-top:3px; }.gv__help-row kbd { min-width:64px; }
.gv__help-tip,.gv__muted { color:var(--r-muted); font-size:12px; line-height:1.5; }.gv__help-tip { margin-top:6px; }.gv__muted { margin:0; }
.gv__vol { display:grid; grid-template-columns:auto 1fr; align-items:center; gap:2px 10px; }
.gv__spectate { font:clamp(8px,.9cqw,11px)/1.5 var(--r-pixel); text-align:center; }
@container (max-width:680px) { .gv__help,.gv__spectate { bottom:32%; max-width:89%; }.gv__help .r-label { display:none; } }
</style>
