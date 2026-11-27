<!-- Hauptmenü über der Kamerafahrt durch die Stadt: Fortsetzen, Neues Spiel, Einstellungen, Steuerung, Arcade. -->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import SettingsPanel from './SettingsPanel.vue'
import ControlsPanel from './ControlsPanel.vue'

const emit = defineEmits(['continue', 'new', 'exit', 'settings'])
const store = useUnderworldStore()
const panel = ref(null)
const confirmNew = ref(false)
const info = computed(() => {
  const s = store.save
  if (!s.exists) return null
  const h = Math.floor(s.playTime / 3600)
  const m = Math.floor((s.playTime % 3600) / 60)
  return `Tag ${s.day} · $${s.cash.toLocaleString('de-DE')} · ${h} h ${String(m).padStart(2, '0')} min gespielt`
})
function startNew() {
  if (store.save.exists && !confirmNew.value) {
    confirmNew.value = true
    return
  }
  confirmNew.value = false
  emit('new')
}
</script>

<template>
  <div class="uw-title">
    <div class="uw-title__col">
      <div class="uw-logo">
        <div class="uw-logo__small">OMGO</div>
        <div class="uw-logo__big">UNDERWORLD</div>
        <div class="uw-logo__tag">Vom Kleinkriminellen zum mächtigsten Boss der Stadt.</div>
      </div>
      <div v-if="store.save.notice" class="uw-title__notice">{{ store.save.notice }}</div>
      <div class="uw-title__menu">
        <button v-if="store.save.exists" class="uw-btn uw-btn--primary" @click="emit('continue')">
          <i class="mdi mdi-play" />Fortsetzen
        </button>
        <div v-if="info" class="uw-title__info" style="margin: -2px 0 6px 4px">{{ info }}</div>
        <button class="uw-btn" :class="{ 'uw-btn--primary': !store.save.exists }" @click="startNew">
          <i class="mdi mdi-plus" />{{
            confirmNew ? 'Wirklich neu beginnen? Spielstand wird ersetzt' : 'Neues Spiel'
          }}
        </button>
        <button class="uw-btn" @click="panel = panel === 'settings' ? null : 'settings'">
          <i class="mdi mdi-tune-vertical" />Einstellungen
        </button>
        <button class="uw-btn" @click="panel = panel === 'controls' ? null : 'controls'">
          <i class="mdi mdi-keyboard-outline" />Steuerung
        </button>
        <button class="uw-btn" @click="emit('exit')">
          <i class="mdi mdi-exit-to-app" />Zurück zum Arcade
        </button>
      </div>
      <div class="uw-label">Singleplayer · Spielstand im Browser gespeichert</div>
    </div>
    <div style="display: grid; place-items: center end; padding-right: 40px">
      <div
        v-if="panel"
        class="uw-panel"
        style="width: min(560px, 100%); padding: 22px 26px; max-height: 80%; overflow: auto"
      >
        <SettingsPanel v-if="panel === 'settings'" @change="emit('settings')" />
        <ControlsPanel v-else />
      </div>
    </div>
  </div>
</template>
