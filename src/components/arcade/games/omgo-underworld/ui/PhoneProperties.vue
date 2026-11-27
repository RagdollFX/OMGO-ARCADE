<!--
  Handy · Immobilien: Angebote und Besitz nach Art gefiltert (Preis, Miete, Lager, Linien, Plätze, Sicherheit,
  Entdeckungsrisiko, Einnahmen). Kaufen oder mieten aus der Ferne; Verwaltung (Ausbau, Hauptquartier, Garage)
  per Klick auf „Details“ oder direkt an der Tür.
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'

const props = defineProps({
  engine: { type: Object, default: null },
  tick: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])
const store = useUnderworldStore()
const filter = ref('owned')
const page = ref(0)
const api = computed(() => props.engine?.property ?? null)
const list = computed(() => {
  void props.tick
  return api.value?.list(filter.value) ?? []
})
const shown = computed(() => list.value.slice(page.value * 8, page.value * 8 + 8))
const sum = computed(() => {
  void props.tick
  return api.value?.summary()
})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const FILTERS = [
  ['owned', 'Besitz'],
  ['apartment', 'Wohnungen'],
  ['cellar', 'Keller'],
  ['garage', 'Garagen'],
  ['shop', 'Läden'],
  ['warehouse', 'Lagerhallen'],
  ['factory', 'Industrie'],
  ['office', 'Büros'],
  ['villa', 'Villen'],
]
function setFilter(f) {
  filter.value = f
  page.value = 0
}
function details(p) {
  store.ui.modal = 'property'
  store.ui.modalData = { id: p.id }
}
</script>

<template>
  <div v-if="sum" class="uw-stats">
    <div>
      <span class="uw-label">Immobilien</span><b>{{ sum.count }}</b>
    </div>
    <div>
      <span class="uw-label">Lager gesamt</span><b>{{ sum.storage }} kg</b>
    </div>
    <div>
      <span class="uw-label">Kosten / Tag</span
      ><b style="color: var(--uw-red)">{{ money(sum.upkeep) }}</b>
    </div>
    <div>
      <span class="uw-label">Einnahmen / Tag</span
      ><b style="color: var(--uw-green)">{{ money(sum.income) }}</b>
    </div>
  </div>
  <div class="uw-tabs">
    <button
      v-for="[id, name] in FILTERS"
      :key="id"
      class="uw-btn uw-btn--small"
      :class="{ 'uw-tab--on': filter === id }"
      @click="setFilter(id)"
    >
      {{ name }}
    </button>
  </div>
  <p v-if="!list.length">
    {{
      filter === 'owned' ? 'Du besitzt noch nichts. Schau dir die Angebote an.' : 'Keine Angebote.'
    }}
  </p>
  <div v-for="p in shown" :key="p.id" class="uw-row">
    <i class="mdi" :class="p.icon" :style="{ color: p.owned ? 'var(--uw-green)' : '' }" />
    <div class="uw-row__grow">
      <b>{{ p.name }}</b>
      <span v-if="p.isHq" class="uw-quality" style="color: var(--uw-pink)">HQ</span>
      <span v-if="p.owned" class="uw-quality">{{
        p.mode === 'rent' ? 'gemietet' : `Stufe ${p.level}`
      }}</span>
      <small>
        {{ p.districtName }} · {{ p.area }} m² · Lager {{ p.storage }} kg
        <template v-if="p.lines"> · {{ p.lines }} Linien · {{ p.staff }} Plätze</template>
        <template v-if="p.garage"> · {{ p.garage }} Stellplätze</template>
        <template v-if="p.income"> · Umsatz {{ money(p.income) }}/Tag</template>
        · Sicherheit {{ Math.round(p.security * 100) }} %<template v-if="p.detect">
          · Risiko {{ Math.round(p.detect * 100) }} %</template
        >
      </small>
      <small>
        Kauf {{ money(p.price) }} · Miete {{ money(p.rent) }}/Tag · Unterhalt
        {{ money(p.upkeep) }}/Tag
      </small>
    </div>
    <template v-if="!p.owned">
      <button class="uw-btn uw-btn--small" @click="emit('changed', api.buy(p.id, 'own'))">
        Kaufen
      </button>
      <button class="uw-btn uw-btn--small" @click="emit('changed', api.buy(p.id, 'rent'))">
        Mieten
      </button>
    </template>
    <button class="uw-btn uw-btn--small" @click="details(p)">Details</button>
  </div>
  <div v-if="list.length > 8" class="uw-tabs">
    <button class="uw-btn uw-btn--small" :disabled="page === 0" @click="page--">◀</button>
    <span class="uw-label">Seite {{ page + 1 }} / {{ Math.ceil(list.length / 8) }}</span>
    <button class="uw-btn uw-btn--small" :disabled="(page + 1) * 8 >= list.length" @click="page++">
      ▶
    </button>
  </div>
</template>
