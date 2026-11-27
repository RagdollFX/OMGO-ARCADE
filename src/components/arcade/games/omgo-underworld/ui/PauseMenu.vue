<!-- Pause: Weiter, Speichern, Einstellungen, Steuerung, Hauptmenü, zurück zum Arcade. Statistik des Spielstands. -->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import SettingsPanel from './SettingsPanel.vue'
import ControlsPanel from './ControlsPanel.vue'

const emit = defineEmits(['resume', 'save', 'title', 'exit', 'settings'])
const store = useUnderworldStore()
const tab = ref('game')
const st = computed(() => store.state)
const fmtTime = (s) =>
  `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`
const savedAt = computed(() =>
  store.save.savedAt
    ? new Date(store.save.savedAt).toLocaleString('de-DE', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '–',
)
</script>

<template>
  <div class="uw-overlay">
    <div class="uw-panel uw-pause">
      <nav class="uw-pause__nav">
        <div class="uw-logo__small" style="margin: 4px 0 14px 4px">PAUSE</div>
        <button class="uw-btn uw-btn--primary" @click="emit('resume')">
          <i class="mdi mdi-play" />Weiter
        </button>
        <button class="uw-btn" :disabled="store.save.busy" @click="emit('save')">
          <i class="mdi mdi-content-save" />Speichern
        </button>
        <button class="uw-btn" @click="tab = 'game'">
          <i class="mdi mdi-chart-box-outline" />Spielstand
        </button>
        <button class="uw-btn" @click="tab = 'settings'">
          <i class="mdi mdi-tune-vertical" />Einstellungen
        </button>
        <button class="uw-btn" @click="tab = 'controls'">
          <i class="mdi mdi-keyboard-outline" />Steuerung
        </button>
        <div style="flex: 1" />
        <button class="uw-btn" @click="emit('title')">
          <i class="mdi mdi-home-city-outline" />Hauptmenü
        </button>
        <button class="uw-btn" @click="emit('exit')">
          <i class="mdi mdi-exit-to-app" />Zurück zum Arcade
        </button>
      </nav>
      <section class="uw-pause__body">
        <SettingsPanel v-if="tab === 'settings'" @change="emit('settings')" />
        <ControlsPanel v-else-if="tab === 'controls'" />
        <div v-else>
          <h2>Spielstand</h2>
          <div class="uw-row">
            <span>Tag</span><b>{{ st.clock.day }}</b>
          </div>
          <div class="uw-row">
            <span>Bargeld</span
            ><b style="color: var(--uw-gold)">${{ st.player.cash.toLocaleString('de-DE') }}</b>
          </div>
          <div class="uw-row">
            <span>Spielzeit</span><span>{{ fmtTime(st.playTime) }}</span>
          </div>
          <div class="uw-row">
            <span>Zu Fuß</span><span>{{ (st.stats.walked / 1000).toFixed(2) }} km</span>
          </div>
          <div class="uw-row">
            <span>Gefahren</span
            ><span
              >{{ (st.stats.driven / 1000).toFixed(2) }} km · Spitze
              {{ Math.round(st.stats.maxSpeed * 3.6) }} km/h</span
            >
          </div>
          <div class="uw-row">
            <span>Autos benutzt</span><span>{{ st.stats.carsEntered }}</span>
          </div>
          <div class="uw-row">
            <span>Zuletzt gespeichert</span
            ><span
              >{{ savedAt }} <span class="uw-label">({{ store.save.kind }})</span></span
            >
          </div>
          <p class="uw-label" style="margin-top: 18px; line-height: 1.6">
            Automatisches Speichern alle 45 Sekunden, beim Pausieren und beim Verlassen.
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
