<!--
  Einstellungen im Pet Hub: Ton und Grafikqualität des Hubs.
-->
<script setup>
import { computed } from 'vue'
import { usePetsStore } from '../meta/petStore.js'

const store = usePetsStore()
const hub = computed(() => store.settings.hub)
const qualities = [
  { value: 'low', title: 'Niedrig (ohne Schatten)' },
  { value: 'medium', title: 'Mittel' },
  { value: 'high', title: 'Hoch' },
]
</script>

<template>
  <div>
    <div class="p-section">Pet Hub</div>
    <v-switch v-model="hub.sound" color="primary" density="compact" hide-details inset label="Tierlaute und Effekte" />
    <div class="hub-set__row">
      <span>Lautstärke</span>
      <v-slider v-model="hub.volume" :min="0" :max="1" :step="0.05" :disabled="!hub.sound" hide-details density="compact" color="primary" />
    </div>
    <v-select v-model="hub.quality" :items="qualities" label="Grafikqualität" density="compact" variant="outlined" hide-details class="hub-set__q" />
  </div>
</template>

<style scoped>
.hub-set__row {
  display: grid;
  grid-template-columns: 90px 1fr;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.hub-set__q {
  margin-top: 10px;
  max-width: 280px;
}
</style>
