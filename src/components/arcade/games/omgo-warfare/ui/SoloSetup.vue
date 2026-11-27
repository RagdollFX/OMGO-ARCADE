<!-- Quick Play: Solo-Match gegen Bots einstellen und starten (läuft komplett im Browser). -->
<script setup>
import { ref, watch } from 'vue'
import { MATCH_DEFAULTS } from '../shared/config.js'
import { MAPS } from '../shared/maps/index.js'
import { REWARDS } from '../shared/rewards.js'
import MatchSettingsForm from './MatchSettingsForm.vue'

const emit = defineEmits(['start', 'back'])
const KEY = 'omg-warfare-solo'

function load() {
  try {
    const saved = { ...MATCH_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
    if (!Object.hasOwn(MAPS, saved.map)) saved.map = MATCH_DEFAULTS.map
    return saved
  } catch {
    return { ...MATCH_DEFAULTS }
  }
}
const form = ref(load())
watch(form, (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // egal
  }
})
</script>

<template>
  <div class="a-screen">
    <div class="a-head">
      <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" @click="emit('back')">Menü</v-btn>
      <h2>QUICK PLAY</h2>
      <v-spacer />
    </div>
    <div class="solo a-scroll">
      <div class="a-panel solo__panel">
        <MatchSettingsForm v-model="form" />
      </div>
      <div class="solo__side">
        <div class="a-panel solo__info">
          <div class="a-label">Credits im Solo-Modus</div>
          <p>
            Faktor nach Schwierigkeit:
            <b>Easy ×{{ REWARDS.soloFactor.easy }}</b>, <b>Normal ×{{ REWARDS.soloFactor.normal }}</b>,
            <b>Hard ×{{ REWARDS.soloFactor.hard }}</b>, <b>Insane ×{{ REWARDS.soloFactor.insane }}</b>.
            Nur abgeschlossene Matches zählen.
          </p>
          <div class="a-label">Steuerung</div>
          <p class="solo__keys">
            WASD laufen · Maus zielen · Linksklick schießen · Rechtsklick Visier · Leertaste springen ·
            Shift rennen · Strg sliden/ducken · R nachladen · 1–5 / Mausrad Waffe · Tab Scoreboard · ESC Pause
          </p>
        </div>
        <v-btn color="primary" size="x-large" block prepend-icon="mdi-play" class="solo__start" @click="emit('start', { ...form })">
          Match starten
        </v-btn>
      </div>
    </div>
  </div>
</template>

<style scoped>
.solo {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 16px;
  align-items: start;
}

.solo__panel {
  padding: 18px 20px;
}

.solo__side {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.solo__info {
  padding: 14px 16px;
  font-size: 13px;
}

.solo__info p {
  margin: 6px 0 14px;
  color: var(--a-muted);
  line-height: 1.5;
}

.solo__start {
  font-weight: 800;
  font-size: 16px;
}

@container (max-width: 760px) {
  .solo {
    grid-template-columns: 1fr;
  }
}
</style>
