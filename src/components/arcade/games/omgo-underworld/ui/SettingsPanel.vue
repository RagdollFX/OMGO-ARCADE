<!-- Einstellungen: Grafik-Preset, automatische Qualität, Sichtweite, Lautstärken, Tageslänge, Kamera, Debug. -->
<script setup>
import { useUnderworldStore } from '../meta/store.js'
import { QUALITY_NAMES, VIEW_NAMES } from '../render/quality.js'
import { TIME } from '../shared/config.js'

const emit = defineEmits(['change'])
const store = useUnderworldStore()
const s = store.settings
function set(patch) {
  store.updateSettings(patch)
  emit('change')
}
</script>

<template>
  <div>
    <h2>Einstellungen</h2>
    <div class="uw-row">
      <span>Grafik</span>
      <div class="uw-seg">
        <button
          v-for="(name, id) in QUALITY_NAMES"
          :key="id"
          :class="{ on: s.quality === id }"
          @click="set({ quality: id })"
        >
          {{ name }}
        </button>
      </div>
    </div>
    <div class="uw-row">
      <span>Automatisch anpassen</span>
      <div class="uw-seg">
        <button :class="{ on: s.autoQuality }" @click="set({ autoQuality: true })">An</button>
        <button :class="{ on: !s.autoQuality }" @click="set({ autoQuality: false })">Aus</button>
      </div>
    </div>
    <div class="uw-row">
      <span>Sichtweite</span>
      <div class="uw-seg">
        <button
          v-for="(name, id) in VIEW_NAMES"
          :key="id"
          :class="{ on: s.viewDistance === id }"
          @click="set({ viewDistance: id })"
        >
          {{ name }}
        </button>
      </div>
    </div>
    <div class="uw-row">
      <span>Gesamtlautstärke</span>
      <input
        class="uw-range"
        type="range"
        min="0"
        max="1"
        step="0.05"
        :value="s.master"
        @input="set({ master: Number($event.target.value) })"
      />
    </div>
    <div class="uw-row">
      <span>Effekte</span>
      <input
        class="uw-range"
        type="range"
        min="0"
        max="1"
        step="0.05"
        :value="s.sfx"
        @input="set({ sfx: Number($event.target.value) })"
      />
    </div>
    <div class="uw-row">
      <span>Stadtgeräusche</span>
      <input
        class="uw-range"
        type="range"
        min="0"
        max="1"
        step="0.05"
        :value="s.ambient"
        @input="set({ ambient: Number($event.target.value) })"
      />
    </div>
    <div class="uw-row">
      <span>Tageslänge</span>
      <div class="uw-seg">
        <button
          v-for="m in TIME.dayLengths"
          :key="m"
          :class="{ on: s.dayLength === m }"
          @click="set({ dayLength: m })"
        >
          {{ m }} min
        </button>
      </div>
    </div>
    <div class="uw-row">
      <span>Kamera folgt dem Auto</span>
      <div class="uw-seg">
        <button :class="{ on: s.cameraFollow }" @click="set({ cameraFollow: true })">An</button>
        <button :class="{ on: !s.cameraFollow }" @click="set({ cameraFollow: false })">Aus</button>
      </div>
    </div>
    <div class="uw-row">
      <span>Kamera-Erschütterung</span>
      <div class="uw-seg">
        <button :class="{ on: s.cameraShake }" @click="set({ cameraShake: true })">An</button>
        <button :class="{ on: !s.cameraShake }" @click="set({ cameraShake: false })">Aus</button>
      </div>
    </div>
    <div class="uw-row">
      <span>Leistungsanzeige (F3)</span>
      <div class="uw-seg">
        <button :class="{ on: s.debug }" @click="set({ debug: true })">An</button>
        <button :class="{ on: !s.debug }" @click="set({ debug: false })">Aus</button>
      </div>
    </div>
  </div>
</template>
