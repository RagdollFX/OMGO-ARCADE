<!-- Einstellungen: Gameplay, Fadenkreuz, Grafik, Steuerung (Tasten frei belegbar). Wird lokal gespeichert. -->
<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { settings, applyPreset, resetSection, ACTIONS, keyLabel, GRAPHICS_PRESETS } from '../meta/settings.js'

defineProps({ compact: Boolean })
const emit = defineEmits(['back'])

const tab = ref('gameplay')
const g = settings.gameplay
const gfx = settings.graphics
const ch = settings.crosshair

// Grafikwert ändern → Preset wird "custom"
function setGfx(key, value) {
  gfx[key] = value
  const match = Object.entries(GRAPHICS_PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))
  gfx.preset = match ? match[0] : 'custom'
}

// ---------- Tastenbelegung ----------
const listening = ref(null)
function listen(action) {
  window.removeEventListener('keydown', capture, true)
  if (listening.value === action) {
    listening.value = null // nochmal klicken = abbrechen
    return
  }
  listening.value = action
  window.addEventListener('keydown', capture, true)
}
function capture(e) {
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.code === 'Escape') return // ESC bleibt für Pause/Menü reserviert
  {
    // Taste war schon belegt → tauschen
    const other = Object.keys(settings.keys).find((k) => settings.keys[k] === e.code)
    if (other && other !== listening.value) settings.keys[other] = settings.keys[listening.value]
    settings.keys[listening.value] = e.code
  }
  listening.value = null
  window.removeEventListener('keydown', capture, true)
}
onBeforeUnmount(() => window.removeEventListener('keydown', capture, true))

const chStyles = [
  { value: 'cross', title: 'Kreuz' },
  { value: 'cross-dot', title: 'Kreuz + Punkt' },
  { value: 'dot', title: 'Punkt' },
  { value: 'circle', title: 'Kreis' },
]
const chColors = ['#5ef0ff', '#ffc547', '#7dff6a', '#ff3dd8', '#ffffff', '#ff4d5a']
const preview = computed(() => ({ '--c': ch.color, '--size': `${ch.size}px`, '--gap': `${ch.gap}px`, '--th': `${ch.thickness}px` }))
</script>

<template>
  <div class="a-screen settings" :class="{ 'settings--compact': compact }">
    <div class="a-head">
      <v-btn prepend-icon="mdi-arrow-left" variant="text" size="small" @click="emit('back')">{{ compact ? 'Zurück' : 'Menü' }}</v-btn>
      <h2>EINSTELLUNGEN</h2>
      <v-spacer />
      <v-btn-toggle v-model="tab" mandatory density="compact" color="primary">
        <v-btn value="gameplay">Gameplay</v-btn>
        <v-btn value="crosshair">Fadenkreuz</v-btn>
        <v-btn value="graphics">Grafik</v-btn>
        <v-btn value="controls">Steuerung</v-btn>
      </v-btn-toggle>
    </div>

    <div class="settings__body a-scroll">
      <!-- Gameplay -->
      <div v-if="tab === 'gameplay'" class="a-panel settings__panel">
        <div class="settings__row">
          <label>Maus-Sensitivität <b>{{ g.sensitivity.toFixed(2) }}</b></label>
          <v-slider v-model="g.sensitivity" :min="0.1" :max="4" :step="0.05" color="primary" hide-details />
        </div>
        <div class="settings__row">
          <label>Sensitivität beim Zielen <b>×{{ g.adsSensitivity.toFixed(2) }}</b></label>
          <v-slider v-model="g.adsSensitivity" :min="0.3" :max="1.5" :step="0.05" color="primary" hide-details />
        </div>
        <div class="settings__row">
          <label>Sichtfeld (FOV) <b>{{ g.fov }}°</b></label>
          <v-slider v-model="g.fov" :min="70" :max="120" :step="1" color="primary" hide-details />
        </div>
        <div class="settings__row">
          <label>Lautstärke <b>{{ Math.round(g.volume * 100) }} %</b></label>
          <v-slider v-model="g.volume" :min="0" :max="1" :step="0.05" color="primary" hide-details />
        </div>
        <div class="settings__switches">
          <v-switch v-model="g.showSpeed" color="primary" hide-details label="Geschwindigkeitsanzeige" />
          <v-switch v-model="g.showFps" color="primary" hide-details label="FPS anzeigen" />
          <v-switch v-model="g.viewBob" color="primary" hide-details label="Schrittbewegung von Kamera und Waffe" />
          <v-switch v-model="g.invertY" color="primary" hide-details label="Maus-Y invertieren" />
        </div>
        <v-btn variant="text" size="small" @click="resetSection('gameplay')">Standardwerte</v-btn>
      </div>

      <!-- Fadenkreuz -->
      <div v-else-if="tab === 'crosshair'" class="a-panel settings__panel settings__cross">
        <div class="settings__cross-preview">
          <div class="xh" :class="`xh--${ch.style}`" :style="preview">
            <template v-if="ch.style !== 'dot' && ch.style !== 'circle'"><i /><i /><i /><i /></template>
            <b v-if="ch.style === 'dot' || ch.style === 'cross-dot'" />
            <u v-if="ch.style === 'circle'" />
          </div>
        </div>
        <div class="settings__cross-form">
          <v-btn-toggle v-model="ch.style" mandatory density="comfortable" color="primary">
            <v-btn v-for="s in chStyles" :key="s.value" :value="s.value">{{ s.title }}</v-btn>
          </v-btn-toggle>
          <div class="settings__colors">
            <button
              v-for="c in chColors"
              :key="c"
              type="button"
              :style="{ background: c }"
              :class="{ active: ch.color === c }"
              :aria-label="`Farbe ${c}`"
              :aria-pressed="ch.color === c"
              @click="ch.color = c"
            />
          </div>
          <div class="settings__row">
            <label>Länge <b>{{ ch.size }}</b></label>
            <v-slider v-model="ch.size" :min="2" :max="20" :step="1" color="primary" hide-details />
          </div>
          <div class="settings__row">
            <label>Abstand <b>{{ ch.gap }}</b></label>
            <v-slider v-model="ch.gap" :min="0" :max="16" :step="1" color="primary" hide-details />
          </div>
          <div class="settings__row">
            <label>Stärke <b>{{ ch.thickness }}</b></label>
            <v-slider v-model="ch.thickness" :min="1" :max="5" :step="1" color="primary" hide-details />
          </div>
          <v-switch v-model="ch.dynamic" color="primary" hide-details label="Dynamisch (zeigt die aktuelle Streuung)" />
          <v-switch v-model="ch.outline" color="primary" hide-details label="Dunkle Kontur" />
        </div>
      </div>

      <!-- Grafik -->
      <div v-else-if="tab === 'graphics'" class="a-panel settings__panel">
        <div class="settings__row">
          <label>Preset <b>{{ gfx.preset === 'custom' ? 'Benutzerdefiniert' : gfx.preset }}</b></label>
          <v-btn-toggle :model-value="gfx.preset" density="comfortable" color="primary" @update:model-value="applyPreset">
            <v-btn value="low">Low</v-btn>
            <v-btn value="medium">Medium</v-btn>
            <v-btn value="high">High</v-btn>
            <v-btn value="ultra">Ultra</v-btn>
          </v-btn-toggle>
        </div>
        <div class="settings__row">
          <label>Render Scale <b>{{ Math.round(gfx.renderScale * 100) }} %</b></label>
          <v-slider :model-value="gfx.renderScale" :min="0.5" :max="1" :step="0.05" color="primary" hide-details @update:model-value="setGfx('renderScale', $event)" />
        </div>
        <div class="settings__row">
          <label>Schatten</label>
          <v-btn-toggle :model-value="gfx.shadows" mandatory density="comfortable" color="primary" @update:model-value="setGfx('shadows', $event)">
            <v-btn value="off">Aus</v-btn>
            <v-btn value="low">Niedrig</v-btn>
            <v-btn value="medium">Mittel</v-btn>
            <v-btn value="high">Hoch</v-btn>
          </v-btn-toggle>
        </div>
        <div class="settings__row">
          <label>Maximale Pixeldichte <b>{{ gfx.maxPixelRatio }}×</b></label>
          <v-btn-toggle :model-value="gfx.maxPixelRatio" mandatory density="comfortable" color="primary" @update:model-value="setGfx('maxPixelRatio', $event)">
            <v-btn :value="1">1×</v-btn>
            <v-btn :value="1.5">1,5×</v-btn>
            <v-btn :value="2">2×</v-btn>
          </v-btn-toggle>
        </div>
        <div class="settings__switches">
          <v-switch :model-value="gfx.volumetric && gfx.shadows !== 'off'" :disabled="gfx.shadows === 'off'" color="primary" hide-details label="Volumetrisches Sonnenlicht (mit Schatten)" @update:model-value="setGfx('volumetric', $event)" />
          <v-switch :model-value="gfx.particles" color="primary" hide-details label="Staubpartikel in der Luft" @update:model-value="setGfx('particles', $event)" />
          <v-switch :model-value="gfx.grade" color="primary" hide-details label="Filmische Farbkorrektur und Vignette" @update:model-value="setGfx('grade', $event)" />
          <v-switch :model-value="gfx.bloom" color="primary" hide-details label="Postprocessing: Bloom (Leuchten)" @update:model-value="setGfx('bloom', $event)" />
          <v-switch :model-value="gfx.ao" color="primary" hide-details label="Ambient Occlusion (GTAO, aufwendig)" @update:model-value="setGfx('ao', $event)" />
          <v-switch :model-value="gfx.aa" color="primary" hide-details label="Antialiasing (MSAA)" @update:model-value="setGfx('aa', $event)" />
        </div>
        <p class="settings__note">Für Büro-PCs ohne eigene Grafikkarte empfiehlt sich Medium oder Low.</p>
      </div>

      <!-- Steuerung -->
      <div v-else class="a-panel settings__panel">
        <p class="settings__note">Auf eine Taste klicken und dann die neue Taste drücken (nochmal klicken bricht ab). Maus: Links schießen, Rechts zielen, Rad wechselt die Waffe.</p>
        <div class="settings__keys">
          <div v-for="a in ACTIONS" :key="a.id" class="settings__key">
            <span>{{ a.label }}</span>
            <v-btn
              size="small"
              :variant="listening === a.id ? 'flat' : 'tonal'"
              :color="listening === a.id ? 'primary' : undefined"
              min-width="120"
              @click="listen(a.id)"
            >
              {{ listening === a.id ? 'Taste drücken …' : keyLabel(settings.keys[a.id]) }}
            </v-btn>
          </div>
        </div>
        <v-btn variant="text" size="small" @click="resetSection('keys')">Standardbelegung</v-btn>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings--compact {
  position: absolute;
}

.settings__body {
  flex: 1;
  min-height: 0;
}

.settings__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 760px;
  margin: 0 auto;
  padding: 18px 22px;
  text-align: left;
}

.settings__row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.settings__row label {
  font-size: 13px;
}

.settings__row label b {
  margin-left: 6px;
  color: var(--a-gold);
}

/* Schalter zweispaltig, damit alles ohne Scrollen auf den Automaten-Bildschirm passt */
.settings__switches {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  column-gap: 16px;
}

.settings__note {
  margin: 0;
  font-size: 12px;
  color: var(--a-muted);
}

.settings__keys {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 24px;
}

.settings__key {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 13px;
}

.settings__cross {
  flex-direction: row;
  gap: 24px;
}

.settings__cross-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 200px;
  height: 200px;
  flex-shrink: 0;
  border-radius: var(--a-radius);
  background: linear-gradient(180deg, #6a7690, #3c4459 60%, #2b2a2f);
}

.settings__cross-form {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
}

.settings__colors {
  display: flex;
  gap: 8px;
}

.settings__colors button {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid rgba(0, 0, 0, 0.4);
  cursor: pointer;
}

.settings__colors button.active {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

.xh {
  position: relative;
  width: 0;
  height: 0;
}

.xh i {
  position: absolute;
  background: var(--c);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.7);
}

.xh i:nth-child(1),
.xh i:nth-child(2) {
  width: var(--th);
  height: var(--size);
  left: calc(var(--th) / -2);
}

.xh i:nth-child(1) {
  bottom: var(--gap);
}

.xh i:nth-child(2) {
  top: var(--gap);
}

.xh i:nth-child(3),
.xh i:nth-child(4) {
  height: var(--th);
  width: var(--size);
  top: calc(var(--th) / -2);
}

.xh i:nth-child(3) {
  right: var(--gap);
}

.xh i:nth-child(4) {
  left: var(--gap);
}

.xh b {
  position: absolute;
  width: calc(var(--th) + 2px);
  height: calc(var(--th) + 2px);
  left: calc((var(--th) + 2px) / -2);
  top: calc((var(--th) + 2px) / -2);
  border-radius: 50%;
  background: var(--c);
}

.xh u {
  position: absolute;
  width: calc(var(--gap) * 2 + 6px);
  height: calc(var(--gap) * 2 + 6px);
  left: calc(var(--gap) * -1 - 3px);
  top: calc(var(--gap) * -1 - 3px);
  border: var(--th) solid var(--c);
  border-radius: 50%;
}

@container (max-width: 720px) {
  .settings__keys {
    grid-template-columns: 1fr;
  }

  .settings__cross {
    flex-direction: column;
  }
}
.settings__colors { flex-wrap: wrap; }
.settings__panel > .v-btn { align-self: flex-start; }
@container (max-width: 540px) {
  .settings__panel { padding: 14px; }
  .settings__cross-preview { width: 100%; height: 116px; }
  .settings .a-head .v-btn-group {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .settings__panel :deep(.v-btn-group .v-btn) { min-width: 52px; padding-inline: 8px; }
}
</style>
