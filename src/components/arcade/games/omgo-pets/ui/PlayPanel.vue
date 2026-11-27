<!--
  Spielen: Ball werfen, Verfolgungsjagd, Minispiel "Leckerli fangen", Streicheln und Tricks
  (Tricks werden mit wachsender Bindung freigeschaltet).
-->
<script setup>
import { computed, inject } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { TRICKS, CATCH_GAME } from '../shared/game.js'

const emit = defineEmits(['toast'])
const store = usePetsStore()
const hub = inject('petsHub')
const mode = inject('petsMode')

const bond = computed(() => store.active?.bond ?? 0)
const tired = computed(() => (store.active?.energy ?? 100) < 12)
const creditsLeft = computed(() => store.catchCreditsLeft)

function toggle(next) {
  if (tired.value && next) return emit('toast', `${store.active?.name} ist zu müde zum Spielen – vielleicht ein Nickerchen?`)
  hub.value.setMode(mode.value === next ? null : next)
}

function trick(t) {
  if (bond.value < t.bond) return
  if (tired.value) return emit('toast', `${store.active?.name} ist zu müde.`)
  hub.value.setMode(null)
  hub.value.pet.brain.trick(t.id)
}

function cuddle() {
  hub.value.pet.brain.cuddle()
}
</script>

<template>
  <div>
    <div class="play">
      <button type="button" class="play__card p-card" :class="{ 'play__card--on': mode === 'ball' }" @click="toggle('ball')">
        <v-icon size="30" color="#ff6b6b">mdi-basketball</v-icon>
        <strong>Ball werfen</strong>
        <small>Klicke auf den Boden – {{ store.active?.name }} holt den Ball zurück.</small>
      </button>
      <button type="button" class="play__card p-card" :class="{ 'play__card--on': mode === 'chase' }" @click="toggle('chase')">
        <v-icon size="30" color="#7ac8ff">mdi-cursor-default-click</v-icon>
        <strong>Fangen spielen</strong>
        <small>20 Sekunden lang jagt dein Tier den Mauszeiger.</small>
      </button>
      <button type="button" class="play__card p-card" :class="{ 'play__card--on': mode === 'catch' }" @click="toggle('catch')">
        <v-icon size="30" color="#ffd166">mdi-fish</v-icon>
        <strong>Leckerli fangen</strong>
        <small>{{ CATCH_GAME.duration }} s: Führe dein Tier mit der Maus unter die fallenden Snacks. Heute noch bis zu {{ creditsLeft }} Credits.</small>
      </button>
      <button type="button" class="play__card p-card" @click="cuddle">
        <v-icon size="30" color="#ff8fb3">mdi-hand-heart</v-icon>
        <strong>Kuscheln</strong>
        <small>Oder streichle selbst: Maus langsam hin und her über Kopf oder Rücken bewegen.</small>
      </button>
    </div>

    <div class="p-section">Tricks</div>
    <div class="tricks">
      <v-btn
        v-for="t in TRICKS"
        :key="t.id"
        size="small"
        :variant="bond >= t.bond ? 'tonal' : 'outlined'"
        :disabled="bond < t.bond"
        :prepend-icon="bond >= t.bond ? t.icon : 'mdi-lock'"
        :title="bond < t.bond ? `Ab Bindung ${t.bond}` : ''"
        @click="trick(t)"
      >
        {{ t.name }}<span v-if="bond < t.bond" class="tricks__req">&nbsp;({{ t.bond }})</span>
      </v-btn>
    </div>
    <div class="p-muted tricks__hint">Neue Tricks lernt dein Tier mit wachsender Bindung – durch Füttern, Spielen und Streicheln.</div>
  </div>
</template>

<style scoped>
.play {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}
.play__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s, border-color 0.12s;
}
.play__card:hover {
  transform: translateY(-2px);
}
.play__card--on {
  border-color: var(--p-mint);
  box-shadow: 0 0 0 1px var(--p-mint), 0 0 20px rgb(126 240 200 / 25%);
}
.play__card small {
  color: var(--p-muted);
  font-size: 12px;
  line-height: 1.35;
}
.tricks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tricks__req {
  opacity: 0.7;
}
.tricks__hint {
  margin-top: 8px;
}
</style>
