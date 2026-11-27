<!-- Renneinstellungen: Strecke, Runden, Bots, Schwierigkeit, Items. Für Quick Race, Grand Prix, Time Trial und Lobby. -->
<script setup>
import { computed } from 'vue'
import { TRACK_DEFS, TRACK_ORDER, GP_TRACKS } from '../shared/tracks/index.js'
import { BOT_DIFFICULTY, DIFFICULTY_ORDER, ITEM_FREQUENCY, RACE_LIMITS } from '../shared/config.js'
import { formatTime } from '../shared/math.js'
import TrackOutline from './TrackOutline.vue'
import valleyPreview from './art/voxel-valley.webp'

const props = defineProps({
  modelValue: { type: Object, required: true },
  mode: { type: String, default: 'quick' }, // quick | grandprix | timetrial | lobby
  disabled: Boolean,
  maxBots: { type: Number, default: RACE_LIMITS.bots[1] },
  bestTimes: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue'])

const set = (k, v) => !props.disabled && emit('update:modelValue', { ...props.modelValue, [k]: v })
const showTrack = computed(() => props.mode !== 'grandprix')
const showOpponents = computed(() => props.mode !== 'timetrial')
const lapsOptions = [1, 2, 3, 4, 5, 7]
const botOptions = computed(() => [0, 1, 3, 5, 7].filter((n) => n <= props.maxBots).concat(props.maxBots < 7 && ![0, 1, 3, 5].includes(props.maxBots) ? [props.maxBots] : []))
const DIFF_COLORS = { Einfach: '#7dff5a', Mittel: '#ffcf3a', Schwer: '#ff5a6a' }
</script>

<template>
  <div class="rform" :class="{ 'rform--disabled': disabled }">
    <section v-if="showTrack">
      <div class="r-label">Strecke</div>
      <div class="rform__tracks">
        <button
          v-for="id in TRACK_ORDER"
          :key="id"
          type="button"
          class="rform__track"
          :class="{ 'rform__track--on': modelValue.track === id }"
          :aria-pressed="modelValue.track === id"
          :disabled="disabled"
          @click="set('track', id)"
        >
          <img v-if="id === 'valley'" :src="valleyPreview" class="rform__art" alt="" />
          <div class="rform__outline"><TrackOutline :track-id="id" color="#adeee5" /></div>
          <strong>{{ TRACK_DEFS[id].name }}</strong>
          <small :style="{ color: DIFF_COLORS[TRACK_DEFS[id].difficulty] }">{{ TRACK_DEFS[id].difficulty }}</small>
          <small v-if="bestTimes[id]" class="rform__best"><v-icon size="12">mdi-timer-outline</v-icon> {{ formatTime(bestTimes[id]) }}</small>
        </button>
      </div>
      <p class="rform__desc">{{ TRACK_DEFS[modelValue.track]?.description }}</p>
    </section>
    <section v-else class="rform__cup r-panel">
      <img :src="valleyPreview" class="rform__cup-art" alt="" />
      <v-icon size="30" color="#ffcf3a">mdi-trophy-variant</v-icon>
      <div>
        <strong>Voxel Cup</strong>
        <p>{{ GP_TRACKS.length }} Läufe auf {{ TRACK_DEFS[GP_TRACKS[0]].name }} · Punkte nach Platz, Meister bekommt den Pokal.</p>
      </div>
    </section>

    <div class="rform__grid">
      <section v-if="mode !== 'timetrial'">
        <div class="r-label">Runden</div>
        <v-btn-group density="comfortable">
          <v-btn v-for="n in lapsOptions" :key="n" :active="modelValue.laps === n" :disabled="disabled" @click="set('laps', n)">{{ n }}</v-btn>
        </v-btn-group>
      </section>
      <section v-if="showOpponents">
        <div class="r-label">{{ mode === 'lobby' ? 'Bots auffüllen' : 'Gegner' }}</div>
        <v-btn-group density="comfortable">
          <v-btn v-for="n in botOptions" :key="n" :active="modelValue.bots === n" :disabled="disabled" @click="set('bots', n)">{{ n }}</v-btn>
        </v-btn-group>
      </section>
      <section v-if="showOpponents">
        <div class="r-label">KI-Schwierigkeit</div>
        <v-btn-group density="comfortable">
          <v-btn v-for="d in DIFFICULTY_ORDER" :key="d" :active="modelValue.difficulty === d" :disabled="disabled" @click="set('difficulty', d)">{{ BOT_DIFFICULTY[d].name }}</v-btn>
        </v-btn-group>
      </section>
      <section v-if="showOpponents">
        <div class="r-label">Items</div>
        <v-btn-group density="comfortable">
          <v-btn v-for="(f, id) in ITEM_FREQUENCY" :key="id" :active="modelValue.items === id" :disabled="disabled" @click="set('items', id)">{{ f.name }}</v-btn>
        </v-btn-group>
      </section>
    </div>
  </div>
</template>

<style scoped>
.rform { display: flex; flex-direction: column; gap: 14px; }
.rform__tracks { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px,100%),1fr)); gap: 10px; margin-top: 6px; }
.rform__track {
  position:relative; isolation:isolate; overflow:hidden; min-height:clamp(138px,18cqw,245px); display: flex; flex-direction: column; justify-content:flex-end; align-items: flex-start; gap: 2px; padding: 16px 20px; cursor: pointer; text-align: left;
  background: var(--r-panel); color: var(--r-text); border: 1px solid var(--r-line); border-radius: var(--r-radius); box-shadow: 0 3px 0 #0a0820; font: inherit;
  transition: transform 0.1s, border-color 0.12s;
}
.rform__track:hover:not(:disabled) { transform: translateY(-2px); }
.rform__track--on { border-color: var(--r-cyan); box-shadow: 0 0 0 2px var(--r-cyan), 0 3px 0 #0a0820; background: var(--r-panel2); }
.rform__art,.rform__track::before { position:absolute; inset:0; width:100%; height:100%; z-index:-2; }
.rform__art { object-fit:cover; object-position:50% 48%; }
.rform__track::before { content:''; z-index:-1; background:linear-gradient(0deg,#061018d9,transparent 80%),linear-gradient(90deg,#10202b73,transparent 62%); }
.rform__track strong { font:italic 800 clamp(24px,3.4cqw,45px)/1.04 var(--r-title); color:#fff6e8; }
.rform__track small { font-size: 12px; font-weight: 700; }
.rform__best { color: var(--r-muted) !important; font-weight: 600 !important; }
.rform__outline { position:absolute; right:14px; bottom:12px; width:clamp(64px,9cqw,112px); aspect-ratio:1; padding:6px; border:1px solid #6e8e91; background:#0a1a22dd; border-radius:4px; }
.rform__desc { margin: 6px 0 0; color: var(--r-muted); font-size: 13px; }
.rform__cup { position:relative; overflow:hidden; isolation:isolate; display:flex; gap:12px; align-items:flex-end; padding:20px; min-height:clamp(140px,18cqw,230px); }
.rform__cup-art { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:center 46%; z-index:-2; }
.rform__cup::before { content:''; position:absolute; inset:0; background:linear-gradient(0deg,#061118ec,transparent); z-index:-1; }
.rform__cup strong { font:italic 800 30px var(--r-title); }
.rform__cup p { margin: 2px 0 0; font-size: 13px; color: var(--r-muted); }
.rform__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
.rform__grid section { display: flex; flex-direction: column; gap: 6px; }
.rform--disabled { opacity: 0.85; }
@container (max-width: 560px) { .rform__tracks { grid-template-columns: 1fr; } }
</style>
