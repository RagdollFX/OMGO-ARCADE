<!-- Einstellungen: Gameplay, Grafik (Presets + Einzelwerte), Audio, Tastaturbelegung. -->
<script setup>
import { ref, onBeforeUnmount } from 'vue'
import { settings, applyPreset, resetSection, keyLabel, ACTIONS, GRAPHICS_PRESETS, DEFAULT_KEYS } from '../meta/settings.js'
import { getAudio } from '../client/audio.js'
import { PAD_HELP } from '../client/input.js'

const emit = defineEmits(['back'])
const tab = ref('gameplay')
const binding = ref(null)
const audio = getAudio()

function custom() {
  settings.graphics.preset = 'custom'
}
function bind(action) {
  binding.value = action
}
function onKey(e) {
  if (!binding.value) return
  e.preventDefault()
  e.stopPropagation()
  if (e.code !== 'Escape') {
    // Taste ggf. von einer anderen Aktion lösen
    for (const [a, k] of Object.entries(settings.keys)) if (k === e.code && a !== binding.value) settings.keys[a] = settings.keys[binding.value]
    settings.keys[binding.value] = e.code
  }
  binding.value = null
}
window.addEventListener('keydown', onKey, true)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
const vol = () => audio.applyVolumes()
</script>

<template>
  <div class="r-screen set">
    <div class="r-head">
      <v-btn prepend-icon="mdi-arrow-left" size="small" @click="emit('back')">Menü</v-btn>
      <h2>EINSTELLUNGEN</h2>
      <v-spacer />
      <v-btn-group density="comfortable">
        <v-btn :active="tab === 'gameplay'" @click="tab = 'gameplay'">Gameplay</v-btn>
        <v-btn :active="tab === 'graphics'" @click="tab = 'graphics'">Grafik</v-btn>
        <v-btn :active="tab === 'audio'" @click="tab = 'audio'">Audio</v-btn>
        <v-btn :active="tab === 'keys'" @click="tab = 'keys'">Tasten</v-btn>
      </v-btn-group>
    </div>

    <div v-if="tab === 'gameplay'" class="set__panel r-panel">
      <v-switch v-model="settings.gameplay.showControls" label="Steuerung beim Rennstart anzeigen" color="#3ef0ff" hide-details density="compact" />
      <v-switch v-model="settings.gameplay.camEffects" label="Kameraeffekte (FOV bei Boost, Drift-Neigung, Wackeln, Speedlines)" color="#3ef0ff" hide-details density="compact" />
      <v-switch v-model="settings.gameplay.autoAccel" label="Fahrhilfe: automatisch Gas geben" color="#3ef0ff" hide-details density="compact" />
      <v-switch v-model="settings.gameplay.showFps" label="FPS anzeigen" color="#3ef0ff" hide-details density="compact" />
      <v-switch v-model="settings.gameplay.rumble" label="Controller-Vibration (Drift-Stufen, Boosts, Treffer, Landungen)" color="#3ef0ff" hide-details density="compact" />
      <div class="set__row"><span>Stick-Deadzone</span><v-slider v-model="settings.gameplay.stickDeadzone" :min="0.04" :max="0.35" :step="0.01" hide-details thumb-label /></div>
      <div class="set__row"><span>Kameraempfindlichkeit</span><v-slider v-model="settings.gameplay.camSensitivity" :min="0.5" :max="1.8" :step="0.05" hide-details thumb-label /></div>
      <div class="set__row"><span>Kamera</span>
        <v-btn-group density="comfortable">
          <v-btn v-for="m in [['chase', 'Nah'], ['far', 'Weit'], ['hood', 'Cockpit']]" :key="m[0]" :active="settings.camera === m[0]" @click="settings.camera = m[0]">{{ m[1] }}</v-btn>
        </v-btn-group>
      </div>
      <v-btn variant="text" size="small" @click="resetSection('gameplay')">Zurücksetzen</v-btn>
    </div>

    <div v-if="tab === 'graphics'" class="set__panel r-panel">
      <div class="set__row"><span>Preset</span>
        <v-btn-group density="comfortable">
          <v-btn v-for="(p, id) in GRAPHICS_PRESETS" :key="id" :active="settings.graphics.preset === id" @click="applyPreset(id)">{{ id[0].toUpperCase() + id.slice(1) }}</v-btn>
        </v-btn-group>
      </div>
      <div class="set__row"><span>Render Scale</span><v-slider v-model="settings.graphics.renderScale" :min="0.5" :max="1" :step="0.05" hide-details thumb-label @update:model-value="custom" /></div>
      <div class="set__row"><span>Schatten</span>
        <v-btn-group density="comfortable">
          <v-btn v-for="s in ['off', 'low', 'medium', 'high']" :key="s" :active="settings.graphics.shadows === s" @click="(settings.graphics.shadows = s), custom()">{{ { off: 'Aus', low: 'Niedrig', medium: 'Mittel', high: 'Hoch' }[s] }}</v-btn>
        </v-btn-group>
      </div>
      <v-switch v-model="settings.graphics.post" label="Postprocessing" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.bloom" label="Bloom (Leuchten bei Boosts und Neon)" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.ao" label="Ambient Occlusion" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.motionBlur" label="Bewegungsunschärfe" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.depthOfField" label="Tiefenschärfe mit Autofokus" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.lensEffects" label="Linsenreflexe und Vignette" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.aa" label="Antialiasing (MSAA)" :disabled="!settings.graphics.post" color="#3ef0ff" hide-details density="compact" @update:model-value="custom" />
      <v-switch v-model="settings.graphics.adaptive" label="Adaptive Auflösung (hält die Bildrate stabil)" color="#3ef0ff" hide-details density="compact" />
      <div class="set__row"><span>Partikel</span><v-slider v-model="settings.graphics.particles" :min="0.2" :max="1" :step="0.1" hide-details thumb-label @update:model-value="custom" /></div>
      <div class="set__row"><span>Detail (Deko)</span><v-slider v-model="settings.graphics.detail" :min="0.4" :max="1" :step="0.1" hide-details thumb-label @update:model-value="custom" /></div>
      <p class="set__hint">Partikel und Detail gelten ab dem nächsten Rennen.</p>
    </div>

    <div v-if="tab === 'audio'" class="set__panel r-panel">
      <div class="set__row"><span>Gesamt</span><v-slider v-model="settings.audio.master" :min="0" :max="1" :step="0.05" hide-details thumb-label @update:model-value="vol" /></div>
      <div class="set__row"><span>Musik</span><v-slider v-model="settings.audio.music" :min="0" :max="1" :step="0.05" hide-details thumb-label @update:model-value="vol" /></div>
      <div class="set__row"><span>Effekte</span><v-slider v-model="settings.audio.sfx" :min="0" :max="1" :step="0.05" hide-details thumb-label @update:model-value="vol" /></div>
      <v-btn size="small" prepend-icon="mdi-volume-high" @click="audio.resume(), audio.play('miniTurbo', null, 1, 3)">Testton</v-btn>
    </div>

    <div v-if="tab === 'keys'" class="set__panel r-panel">
      <p class="set__hint">Klicke eine Aktion und drücke die neue Taste (ESC bricht ab). Pfeiltasten funktionieren immer zusätzlich.</p>
      <div v-for="a in ACTIONS" :key="a.id" class="set__key">
        <span>{{ a.label }}</span>
        <v-btn size="small" :color="binding === a.id ? 'primary' : undefined" @click="bind(a.id)">{{ binding === a.id ? 'Taste drücken …' : keyLabel(settings.keys[a.id]) }}</v-btn>
      </div>
      <v-btn variant="text" size="small" @click="Object.assign(settings.keys, DEFAULT_KEYS)">Standardbelegung</v-btn>
      <p class="set__hint">Controller (Xbox / PlayStation / Switch Pro) – wird automatisch erkannt, sobald eine Taste gedrückt wird:</p>
      <div v-for="[btn, label] in PAD_HELP" :key="btn" class="set__key">
        <span>{{ label }}</span>
        <kbd class="set__pad">{{ btn }}</kbd>
      </div>
    </div>
  </div>
</template>

<style scoped>
.set__panel { display: flex; flex-direction: column; gap: 10px; padding: 16px; max-width: 760px; }
.set__row { display: grid; grid-template-columns: 180px 1fr; align-items: center; gap: 12px; }
.set__hint { margin: 0; color: var(--r-muted); font-size: 13px; }
.set__pad { padding: 2px 8px; border-radius: 4px; background: var(--r-panel2); border: 1px solid var(--r-line); font: 700 12px 'Press Start Compact',monospace; }
.set__key { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px solid rgb(70 60 134 / 40%); }
@container (max-width: 560px) { .set__row { grid-template-columns: 1fr; } }
</style>
