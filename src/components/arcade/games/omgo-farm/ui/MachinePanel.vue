<!--
  Gerät benutzen: Rezept wählen, Portionen (1–5) einstellen und Zutaten einlegen. Arbeitet das Gerät
  schon, zeigt das Fenster den Fortschritt (Nächte) und erlaubt das Abbrechen (Zutaten zurück).
-->
<script setup>
import { computed, reactive } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { OBJECTS } from '../shared/objects.js'
import { ITEMS } from '../shared/items.js'
import { countItem } from '../shared/inventory.js'
import { RECIPES, recipesFor, maxBatches, jobReady, MAX_BATCH } from '../shared/processing.js'

const props = defineProps({ uid: { type: Number, default: null } })
const emit = defineEmits(['processed'])
const store = useFarmStore()
const amount = reactive({})

const machine = computed(() => {
  store.rev
  return store.state.objects.find((o) => o.uid === props.uid) ?? null
})
const def = computed(() => (machine.value ? OBJECTS[machine.value.type] : null))
const icon = (id) => store.iconOf(ITEMS[id]?.icon)

const job = computed(() => {
  store.rev
  const o = machine.value
  if (!o?.job) return null
  const r = RECIPES[o.job.r]
  return {
    ...o.job,
    recipe: r,
    ready: jobReady(o),
    progress: (r.nights - o.job.d) / r.nights,
    value: ITEMS[r.out].sell * o.job.n,
  }
})

const recipes = computed(() => {
  store.rev
  if (!machine.value) return []
  return recipesFor(machine.value.type).map((r) => {
    const max = maxBatches(store.state, r.id)
    const n = Math.min(Math.max(1, amount[r.id] ?? 1), Math.max(1, max))
    const inValue = r.in.reduce((sum, [id, k]) => sum + (ITEMS[id].sell ?? 0) * k, 0)
    return {
      ...r,
      max,
      n,
      gain: ITEMS[r.out].sell - inValue,
      inputs: r.in.map(([id, k]) => ({
        id,
        k,
        have: countItem(store.state.inventory, id),
        name: ITEMS[id].name,
      })),
    }
  })
})

function setAmount(id, n) {
  amount[id] = Math.max(1, Math.min(MAX_BATCH, n))
}
function start(r) {
  if (store.process(props.uid, r.id, r.n).ok) emit('processed', props.uid)
}
function cancel() {
  if (store.cancelProcess(props.uid).ok) emit('processed', props.uid)
}
</script>

<template>
  <div v-if="machine && def" class="mach">
    <div class="mach__head">
      <img
        v-if="store.iconOf(`machine:${machine.type}`)"
        :src="store.iconOf(`machine:${machine.type}`)"
        alt=""
      />
      <div>
        <div class="mach__name">{{ def.name }}</div>
        <div class="f-muted mach__sub">
          Zutaten einlegen – über Nacht entsteht daraus ein wertvolles Hofprodukt.
        </div>
      </div>
    </div>

    <div v-if="job" class="mach__job f-offer">
      <img v-if="icon(job.recipe.out)" :src="icon(job.recipe.out)" alt="" class="mach__big" />
      <div class="f-offer__info">
        <div class="f-offer__name">{{ job.n }}× {{ job.recipe.name }}</div>
        <div class="f-progress mach__bar"><i :style="{ width: `${job.progress * 100}%` }" /></div>
        <div class="f-offer__desc">
          <template v-if="job.ready">Fertig! Am Gerät abholen (Klick / E).</template>
          <template v-else>
            Fertig in {{ job.d }} {{ job.d === 1 ? 'Nacht' : 'Nächten' }} · Wert
            <span class="f-coin"><i />{{ job.value }}</span>
          </template>
        </div>
      </div>
      <button v-if="!job.ready" type="button" class="f-btn f-btn--small" @click="cancel">
        Abbrechen
      </button>
    </div>

    <div v-else class="f-grid">
      <div v-for="r in recipes" :key="r.id" class="f-offer" :class="{ 'f-offer--locked': !r.max }">
        <img v-if="icon(r.out)" :src="icon(r.out)" alt="" class="mach__big" />
        <div class="f-offer__info">
          <div class="f-offer__name">
            {{ r.name }}
            <span class="f-chip">{{ r.nights }} {{ r.nights === 1 ? 'Nacht' : 'Nächte' }}</span>
          </div>
          <div class="mach__recipe">
            <span
              v-for="inp in r.inputs"
              :key="inp.id"
              class="mach__in"
              :class="{ 'mach__in--miss': inp.have < inp.k * r.n }"
              :title="inp.name"
            >
              <img v-if="icon(inp.id)" :src="icon(inp.id)" alt="" />{{ inp.k * r.n }}
              <small>({{ inp.have }})</small>
            </span>
            <v-icon size="16">mdi-arrow-right</v-icon>
            <span class="mach__in">
              <img v-if="icon(r.out)" :src="icon(r.out)" alt="" />{{ r.n }}
            </span>
          </div>
          <div class="f-offer__desc">
            Verkaufswert <span class="f-coin"><i />{{ ITEMS[r.out].sell }}</span> je Stück
            <span v-if="r.gain > 0" class="mach__gain">(+{{ r.gain }} gegenüber den Zutaten)</span>
          </div>
        </div>
        <div class="mach__actions">
          <div class="mach__qty">
            <button
              type="button"
              class="f-btn f-btn--small"
              :disabled="r.n <= 1"
              @click="setAmount(r.id, r.n - 1)"
            >
              −
            </button>
            <span>{{ r.n }}</span>
            <button
              type="button"
              class="f-btn f-btn--small"
              :disabled="r.n >= Math.max(1, r.max)"
              @click="setAmount(r.id, r.n + 1)"
            >
              +
            </button>
          </div>
          <button
            type="button"
            class="f-btn f-btn--small f-btn--primary"
            :disabled="r.max < r.n || !r.max"
            @click="start(r)"
          >
            Einlegen
          </button>
        </div>
      </div>
    </div>
    <p class="f-muted mach__note">
      Bis zu {{ MAX_BATCH }} Portionen auf einmal. Hofprodukte verkaufst du am Marktstand.
    </p>
  </div>
  <p v-else class="f-muted">Dieses Gerät gibt es nicht mehr.</p>
</template>

<style scoped>
.mach__head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}
.mach__head img {
  width: 56px;
  height: 56px;
}
.mach__name {
  font-weight: 800;
  font-size: 16px;
}
.mach__sub {
  font-size: 12px;
}
.mach__big {
  width: 48px !important;
  height: 48px !important;
}
.mach__bar {
  margin: 6px 0;
}
.mach__recipe {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 4px 0;
  font-weight: 800;
  font-size: 13px;
}
.mach__in {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.mach__in img {
  width: 24px;
  height: 24px;
}
.mach__in small {
  font-weight: 600;
  opacity: 0.6;
}
.mach__in--miss {
  color: var(--f-red);
}
.mach__gain {
  color: #4f8f45;
  font-weight: 700;
}
.mach__actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}
.mach__qty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-weight: 800;
}
.mach__note {
  margin: 10px 0 0;
  font-size: 12px;
}
</style>
