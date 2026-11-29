<!--
  Steinbruch: Vorrat abholen, Zeit bis zur nächsten Lieferung sehen und auf die nächste Stufe ausbauen.
-->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { OBJECTS } from '../shared/objects.js'
import { ITEMS } from '../shared/items.js'
import { quarryInfo } from '../shared/helpers.js'
import CostLine from './CostLine.vue'

const props = defineProps({ uid: { type: Number, default: null } })
const emit = defineEmits(['changed'])
const store = useFarmStore()

const quarry = computed(() => {
  store.rev
  return store.state.objects.find((o) => o.uid === props.uid) ?? null
})
const info = computed(() => {
  store.rev
  return quarry.value ? quarryInfo(store.state, quarry.value) : null
})
const stoneIcon = computed(() => store.iconOf(ITEMS.stone.icon))
const rate = (q) => (q.yield / q.every).toLocaleString('de-DE', { maximumFractionDigits: 1 })
const cycle = (q) => (q.every === 1 ? 'jeden Tag' : `alle ${q.every} Tage`)
const when = computed(() => {
  const i = info.value
  if (!i) return ''
  if (i.full) return 'Der Vorrat ist voll – der Steinbruch wartet, bis du abholst.'
  return `Nächste Lieferung ${i.days <= 1 ? 'morgen früh' : `in ${i.days} Tagen`} (+${i.yield} Stein).`
})

function collect() {
  if (store.collectQuarry(props.uid).ok) emit('changed', props.uid)
}
function upgrade() {
  if (store.improveQuarry(props.uid).ok) emit('changed', props.uid)
}
</script>

<template>
  <div v-if="quarry && info" class="qry">
    <div class="qry__head">
      <img
        v-if="store.iconOf(`helper:${quarry.type}`)"
        :src="store.iconOf(`helper:${quarry.type}`)"
        alt=""
      />
      <div>
        <div class="qry__name">
          {{ OBJECTS.quarry.name }} <span class="f-chip">Stufe {{ info.tier }}</span>
        </div>
        <div class="f-muted qry__sub">
          {{ info.yield }} Stein {{ cycle(info) }} · ≈ {{ rate(info) }} pro Tag
        </div>
      </div>
    </div>

    <div class="f-offer">
      <img v-if="stoneIcon" :src="stoneIcon" alt="" class="qry__big" />
      <div class="f-offer__info">
        <div class="f-offer__name">Vorrat: {{ info.stored }} / {{ info.capacity }} Stein</div>
        <div class="f-progress qry__bar" :class="{ 'qry__bar--full': info.full }">
          <i :style="{ width: `${(info.stored / info.capacity) * 100}%` }" />
        </div>
        <div class="f-offer__desc">{{ when }}</div>
      </div>
      <button
        type="button"
        class="f-btn f-btn--small f-btn--primary"
        :disabled="!info.stored"
        @click="collect"
      >
        Abholen
      </button>
    </div>

    <div v-if="info.next" class="f-offer" :class="{ 'f-offer--locked': info.next.locked }">
      <v-icon size="40" color="#8d8a8c">mdi-arrow-up-bold-circle-outline</v-icon>
      <div class="f-offer__info">
        <div class="f-offer__name">Ausbau auf Stufe {{ info.next.tier }}</div>
        <div class="f-offer__desc">
          {{ info.next.yield }} Stein {{ cycle(info.next) }} (≈ {{ rate(info.next) }} pro Tag) ·
          Vorrat {{ info.next.capacity }}. Der gesammelte Stein bleibt erhalten.
        </div>
        <CostLine :cost="info.next.cost" />
      </div>
      <span v-if="info.next.locked" class="f-chip"
        ><v-icon size="12">mdi-lock</v-icon>Level {{ info.next.minLevel }}</span
      >
      <button
        v-else
        type="button"
        class="f-btn f-btn--small f-btn--primary"
        :disabled="!info.next.can"
        @click="upgrade"
      >
        Ausbauen
      </button>
    </div>
    <p v-else class="f-muted qry__note">Dieser Steinbruch ist voll ausgebaut.</p>
  </div>
  <p v-else class="f-muted">Diesen Steinbruch gibt es nicht mehr.</p>
</template>

<style scoped>
.qry {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.qry__head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.qry__head img {
  width: 56px;
  height: 56px;
}
.qry__name {
  font-weight: 800;
  font-size: 16px;
}
.qry__sub {
  font-size: 12px;
}
.qry__big {
  width: 48px !important;
  height: 48px !important;
}
.qry__bar {
  margin: 6px 0;
}
.qry__bar--full i {
  background: var(--f-red);
}
.qry__note {
  margin: 0;
  font-size: 12px;
}
</style>
