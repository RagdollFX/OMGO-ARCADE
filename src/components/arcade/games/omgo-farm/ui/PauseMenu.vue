<!-- Pause (ESC): Weiterspielen, Einstellungen (Grafik, Ton, Tageslänge), Steuerung, zurück zum Arcade. -->
<script setup>
import { ref } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { DAY_LENGTHS } from '../shared/config.js'
import FarmBanner from './FarmBanner.vue'

const emit = defineEmits(['resume', 'exit', 'reset', 'changed'])
const store = useFarmStore()
const view = ref('main')
const confirmReset = ref(false)

function set(key, value) {
  store.updateSettings({ [key]: value })
  emit('changed')
}

const VOLUMES = [
  { k: 'master', label: 'Gesamt' },
  { k: 'music', label: 'Musik' },
  { k: 'sfx', label: 'Effekte' },
  { k: 'ambient', label: 'Umgebung' },
]
const CONTROLS = [
  ['WASD / Pfeile', 'Laufen (Shift: rennen)'],
  ['Maus + Linksklick', 'Werkzeug benutzen / ernten / Tiere'],
  ['Leertaste', 'Werkzeug auf das Feld vor dir'],
  ['E', 'Interagieren (Haus, Marktstand, Brunnen, Bank, Tiere)'],
  ['1 – 9 / Q', 'Hotbar-Platz wählen'],
  ['Mausrad', 'Zoomen'],
  ['I / Tab', 'Inventar'],
  ['B', 'Bauen'],
  ['J', 'Aufgaben'],
  ['R', 'Dekoration drehen'],
  ['ESC', 'Pause / Menü schließen'],
]
</script>

<template>
  <div class="pause f-card f-window">
    <template v-if="view === 'main'">
      <FarmBanner />
      <h2>Pause</h2>
      <button type="button" class="f-btn f-btn--primary" @click="emit('resume')">
        <v-icon size="16">mdi-play</v-icon>Weiterspielen
      </button>
      <button type="button" class="f-btn" @click="view = 'settings'">
        <v-icon size="16">mdi-cog</v-icon>Einstellungen
      </button>
      <button type="button" class="f-btn" @click="view = 'controls'">
        <v-icon size="16">mdi-keyboard</v-icon>Steuerung
      </button>
      <button type="button" class="f-btn" @click="emit('exit')">
        <v-icon size="16">mdi-arrow-left</v-icon>Speichern &amp; zurück zum Arcade
      </button>
      <p class="f-muted pause__note">Dein Hof wird automatisch gespeichert.</p>
    </template>

    <template v-else-if="view === 'settings'">
      <h2>Einstellungen</h2>
      <div class="pause__group">
        <div class="pause__label">Grafik</div>
        <div class="pause__seg">
          <button
            v-for="q in [
              ['low', 'Leicht'],
              ['medium', 'Mittel'],
              ['high', 'Schön'],
            ]"
            :key="q[0]"
            type="button"
            class="f-btn f-btn--small"
            :class="{ 'f-btn--primary': store.settings.quality === q[0] }"
            @click="set('quality', q[0])"
          >
            {{ q[1] }}
          </button>
        </div>
        <div class="f-muted pause__hint">
          „Schön“: weiche Schatten, Leuchten (Bloom) und volle Auflösung. „Leicht“ für ältere
          Rechner.
        </div>
      </div>
      <div class="pause__group">
        <div class="pause__label">Tageslänge (Echtzeit)</div>
        <div class="pause__seg">
          <button
            v-for="m in DAY_LENGTHS"
            :key="m"
            type="button"
            class="f-btn f-btn--small"
            :class="{ 'f-btn--primary': store.settings.dayLength === m }"
            @click="set('dayLength', m)"
          >
            {{ m }} min
          </button>
        </div>
      </div>
      <div class="pause__group">
        <div class="pause__label">Lautstärke</div>
        <label v-for="v in VOLUMES" :key="v.k" class="pause__slider">
          <span>{{ v.label }}</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            :value="store.settings[v.k]"
            @input="set(v.k, Number($event.target.value))"
          />
        </label>
      </div>
      <div class="pause__group">
        <div class="pause__label">Spielstand</div>
        <button
          v-if="!confirmReset"
          type="button"
          class="f-btn f-btn--small"
          @click="confirmReset = true"
        >
          <v-icon size="14">mdi-restart</v-icon>Neue Farm beginnen …
        </button>
        <div v-else class="pause__danger">
          <span>Wirklich? Der aktuelle Hof geht verloren (Arcade-Credits bleiben).</span>
          <button type="button" class="f-btn f-btn--small" @click="confirmReset = false">
            Abbrechen
          </button>
          <button type="button" class="f-btn f-btn--small pause__red" @click="emit('reset')">
            Neue Farm
          </button>
        </div>
      </div>
      <button type="button" class="f-btn" @click="view = 'main'">
        <v-icon size="16">mdi-arrow-left</v-icon>Zurück
      </button>
    </template>

    <template v-else>
      <h2>Steuerung</h2>
      <table class="pause__keys">
        <tr v-for="c in CONTROLS" :key="c[0]">
          <td>
            <kbd>{{ c[0] }}</kbd>
          </td>
          <td>{{ c[1] }}</td>
        </tr>
      </table>
      <button type="button" class="f-btn" @click="view = 'main'">
        <v-icon size="16">mdi-arrow-left</v-icon>Zurück
      </button>
    </template>
  </div>
</template>

<style scoped>
.pause {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(440px, calc(100% - 32px));
  max-height: calc(100% - 40px);
  overflow: auto;
  padding: 20px;
}
.pause h2 {
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 800;
}
.pause .farm-banner {
  margin: -20px -20px 6px;
}
.pause__note {
  margin: 4px 0 0;
  font-size: 12px;
  text-align: center;
}
.pause__group {
  padding: 10px 12px;
  background: #fff3da;
  border: 1px solid var(--f-line);
}
.pause__label {
  font-size: 12px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 6px;
}
.pause__seg {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.pause__hint {
  font-size: 11px;
  margin-top: 6px;
}
.pause__slider {
  display: grid;
  grid-template-columns: 80px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.pause__danger {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.pause__red {
  border-image: none;
  background: var(--f-red);
  border-color: #b24540;
  color: #fff;
}
.pause__keys {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.pause__keys td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--f-line);
}
.pause__keys kbd {
  display: inline-block;
  padding: 1px 7px;
  border: 1px solid var(--f-line-2);
  background: #fff3da;
  font: inherit;
  font-weight: 800;
  font-size: 12px;
  white-space: nowrap;
}
</style>
