<!-- Match-Einstellungen: Spielmodus, Map, Bots, Schwierigkeit, Dauer, Kill-Limit. Für Solo und Lobby. -->
<script setup>
import { computed } from 'vue'
import { MODES, BOT_DIFFICULTY, MATCH_LIMITS } from '../shared/config.js'
import { MAP_LIST } from '../shared/maps/index.js'
import maple from './art/sprites/maple.png'

const mapArt = { maple }

const props = defineProps({
  modelValue: { type: Object, required: true },
  disabled: Boolean,
  maxBots: { type: Number, default: MATCH_LIMITS.bots[1] },
})
const emit = defineEmits(['update:modelValue'])

const set = (key, value) => emit('update:modelValue', { ...props.modelValue, [key]: value })
const v = computed(() => props.modelValue)

const durations = [
  { value: 120, title: '2 min' },
  { value: 300, title: '5 min' },
  { value: 480, title: '8 min' },
  { value: 600, title: '10 min' },
]
const difficultyInfo = {
  easy: 'Langsame Reaktion, ungenau, kaum Movement',
  normal: 'Solide, nutzt Deckung, springt und slidet gelegentlich',
  hard: 'Schnell und treffsicher, strafet, bhopt und flankiert',
  insane: 'Sehr schnell, Bhop + Slides, aggressive Flanken',
}
</script>

<template>
  <div class="msf" :class="{ 'msf--disabled': disabled }">
    <div class="msf__row">
      <div class="a-label">Spielmodus</div>
      <v-btn-toggle :model-value="v.mode" mandatory density="comfortable" color="primary" :disabled="disabled" @update:model-value="set('mode', $event)">
        <v-btn v-for="m in Object.values(MODES)" :key="m.id" :value="m.id" :disabled="!m.available">{{ m.name }}</v-btn>
      </v-btn-toggle>
      <span class="msf__hint">Team Deathmatch und Gun Game sind vorbereitet, aber noch nicht umgesetzt.</span>
    </div>

    <div class="msf__row">
      <div class="a-label">Map</div>
      <div class="msf__maps">
        <button
          v-for="m in MAP_LIST"
          :key="m.id"
          type="button"
          class="msf__map"
          :aria-pressed="v.map === m.id"
          :class="{ 'msf__map--active': v.map === m.id }"
          :disabled="disabled"
          @click="set('map', m.id)"
        >
          <span v-if="mapArt[m.id]" class="msf__map-preview" aria-hidden="true">
            <img :src="mapArt[m.id]" alt="" width="136" height="96" />
          </span>
          <span class="msf__map-name">{{ m.name }}</span>
          <span class="msf__map-desc">{{ m.description }}</span>
        </button>
      </div>
    </div>

    <div class="msf__grid">
      <div class="msf__row">
        <div class="a-label">Bots: <b class="a-gold">{{ v.bots }}</b></div>
        <v-slider
          :model-value="v.bots"
          :min="0"
          :max="maxBots"
          :step="1"
          color="primary"
          hide-details
          :disabled="disabled"
          @update:model-value="set('bots', $event)"
        />
      </div>
      <div class="msf__row">
        <div class="a-label">Kill-Limit: <b class="a-gold">{{ v.killLimit }}</b></div>
        <v-slider
          :model-value="v.killLimit"
          :min="MATCH_LIMITS.killLimit[0]"
          :max="50"
          :step="5"
          color="primary"
          hide-details
          :disabled="disabled"
          @update:model-value="set('killLimit', $event)"
        />
      </div>
    </div>

    <div class="msf__row">
      <div class="a-label">Bot-Schwierigkeit</div>
      <v-btn-toggle :model-value="v.difficulty" mandatory density="comfortable" color="primary" :disabled="disabled" @update:model-value="set('difficulty', $event)">
        <v-btn v-for="(d, id) in BOT_DIFFICULTY" :key="id" :value="id">{{ d.name }}</v-btn>
      </v-btn-toggle>
      <span class="msf__hint">{{ difficultyInfo[v.difficulty] }}</span>
    </div>

    <div class="msf__row">
      <div class="a-label">Matchdauer</div>
      <v-btn-toggle :model-value="v.duration" mandatory density="comfortable" color="primary" :disabled="disabled" @update:model-value="set('duration', $event)">
        <v-btn v-for="d in durations" :key="d.value" :value="d.value">{{ d.title }}</v-btn>
      </v-btn-toggle>
    </div>
  </div>
</template>

<style scoped>
.msf {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.msf__row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.msf__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
}

.msf__grid .msf__row {
  align-items: stretch;
}

.msf__hint {
  font-size: 12px;
  color: var(--a-muted);
}

.msf__maps {
  display: grid;
  width: 100%;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(min(190px, 100%), 1fr));
}

.msf__map {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border-radius: var(--a-radius);
  border: 2px solid var(--a-line);
  background: var(--a-panel-2);
  color: var(--a-text);
  text-align: left;
  cursor: pointer;
}

.msf__map-preview {
  display: grid;
  place-items: center;
  margin: -12px -14px 5px;
  background: radial-gradient(ellipse at center, #34475a, #1e2a39 85%);
  border-bottom: 2px solid var(--a-line);
}
.arena .msf__map-preview img { image-rendering: pixelated; max-width: 100%; object-fit: contain; }
.msf__map--active .msf__map-preview { border-color: var(--a-gold); }
.msf__map:hover:enabled { border-color: var(--a-muted); }
.msf__map--active:hover:enabled { border-color: var(--a-gold); }

.msf__map--active {
  border-color: var(--a-gold);
  box-shadow: inset 3px 0 var(--a-gold);
}

.msf__map-name {
  font-family: var(--a-font);
  font-size: 19px;
}

.msf__map-desc {
  font-size: 12px;
  color: var(--a-muted);
}

.msf--disabled .msf__map {
  cursor: default;
}
@container (max-width: 500px) {
  .msf__grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
}
</style>
