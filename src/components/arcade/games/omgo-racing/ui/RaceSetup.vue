<!-- Setup für Quick Race, Grand Prix und Time Trial (Offline – kein Server nötig). -->
<script setup>
import { ref, computed, inject, watch } from 'vue'
import { RACE_DEFAULTS } from '../shared/config.js'
import { TRACK_ORDER } from '../shared/tracks/index.js'
import { formatTime } from '../shared/math.js'
import { loadGhost } from '../client/ghost.js'
import { settings } from '../meta/settings.js'
import RaceSettingsForm from './RaceSettingsForm.vue'

const props = defineProps({ mode: { type: String, required: true } }) // quick | grandprix | timetrial
const emit = defineEmits(['start', 'back'])
const profile = inject('racingProfile')

const TITLES = { quick: 'QUICK RACE', grandprix: 'GRAND PRIX', timetrial: 'TIME TRIAL' }
const saved = settings.lastSetup?.[props.mode] ?? {}
const form = ref({ ...RACE_DEFAULTS, ...saved, mode: props.mode === 'timetrial' ? 'timetrial' : 'race' })
if (!TRACK_ORDER.includes(form.value.track)) form.value.track = TRACK_ORDER[0]
if (props.mode === 'timetrial') form.value.laps = 3
watch(form, (v) => (settings.lastSetup = { ...(settings.lastSetup ?? {}), [props.mode]: { ...v } }), { deep: true })

const bestTimes = computed(() => Object.fromEntries(TRACK_ORDER.map((id) => [id, profile.bestTime(id)]).filter(([, t]) => t)))
const ghost = computed(() => (props.mode === 'timetrial' ? loadGhost(form.value.track, 3) : null))

function start() {
  emit('start', { ...form.value })
}
</script>

<template>
  <div class="r-screen">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>{{ TITLES[mode] }}</h2>
      <v-spacer />
      <span class="r-credits"><v-icon size="16">mdi-hexagon-multiple-outline</v-icon>{{ profile.state.credits }}</span>
    </div>

    <RaceSettingsForm v-model="form" :mode="mode" :best-times="bestTimes" />

    <div v-if="mode === 'timetrial'" class="setup__tt r-panel">
      <v-icon color="#3ef0ff">mdi-ghost-outline</v-icon>
      <span v-if="ghost">Ghost deiner Bestzeit fährt mit: <strong>{{ formatTime(ghost.time) }}</strong></span>
      <span v-else>Noch keine Bestzeit auf dieser Strecke – deine erste Fahrt wird zum Ghost.</span>
      <span class="setup__muted">3 Runden · keine Gegner · 3 Turbo Canister</span>
    </div>

    <div class="setup__actions">
      <v-btn color="primary" size="x-large" prepend-icon="mdi-flag-checkered" @click="start">
        {{ mode === 'grandprix' ? 'Grand Prix starten' : 'Rennen starten' }}
      </v-btn>
    </div>
  </div>
</template>

<style scoped>
.setup__tt { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 14px; font-size: 14px; }
.setup__muted { color: var(--r-muted); margin-left: auto; font-size: 12px; }
.setup__actions { display: flex; justify-content: flex-end; margin-top: auto; }
</style>
