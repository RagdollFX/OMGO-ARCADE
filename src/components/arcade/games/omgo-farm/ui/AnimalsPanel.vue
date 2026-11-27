<!-- Tiere eines Stalls: Zuneigung, Futterstatus, bereitliegende Produkte. -->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { ANIMALS, animalsOf } from '../shared/animals.js'
import { OBJECTS } from '../shared/objects.js'
import { ITEMS } from '../shared/items.js'

const props = defineProps({ uid: { type: Number, default: null } })
const emit = defineEmits(['shop'])
const store = useFarmStore()
const home = computed(() => {
  store.rev
  return store.state.objects.find((o) => o.uid === props.uid) ?? null
})
const cfg = computed(() => (home.value ? OBJECTS[home.value.type].animals : null))
const list = computed(() => {
  store.rev
  if (!home.value) return []
  return animalsOf(store.state, home.value.uid).map((a) => ({
    ...a,
    def: ANIMALS[a.kind],
    icon: store.iconOf(a.kind === 'chicken' ? 'animal:chicken:0' : `animal:${a.kind}`),
  }))
})
</script>

<template>
  <div v-if="home && cfg" class="animals">
    <p class="f-muted">
      {{ OBJECTS[home.type].name }} · {{ list.length }} / {{ cfg.capacity }} Plätze. Füttere deine
      Tiere jeden Tag (Heu oder Weizen dabei, dann Klick/E auf das Tier) – am nächsten Morgen liegt
      ihr Produkt bereit. Streicheln macht sie glücklich.
    </p>
    <div class="f-grid">
      <div v-for="a in list" :key="a.id" class="f-offer">
        <img v-if="a.icon" :src="a.icon" alt="" />
        <div class="f-offer__info">
          <div class="f-offer__name">
            {{ a.name }} <span class="f-chip">{{ a.def.name }}</span>
          </div>
          <div class="animals__love">
            <v-icon
              v-for="k in 5"
              :key="k"
              size="14"
              :color="a.love >= k * 20 ? '#ff6f91' : '#e6d5c5'"
              >mdi-heart</v-icon
            >
          </div>
          <div class="animals__state">
            <span class="f-chip" :style="{ color: a.fed ? '#4f8f45' : '#b06a3b' }">{{
              a.fed ? 'Satt' : 'Hungrig'
            }}</span>
            <span class="f-chip" :style="{ color: a.petted ? '#4f8f45' : '#8f7259' }">{{
              a.petted ? 'Gestreichelt' : 'Will gestreichelt werden'
            }}</span>
            <span v-if="a.product" class="f-chip" style="color: #8a5a12"
              >{{ ITEMS[a.def.product].name }} bereit!</span
            >
          </div>
        </div>
      </div>
    </div>
    <p v-if="!list.length" class="f-muted">Noch niemand eingezogen.</p>
    <button
      v-if="list.length < cfg.capacity"
      type="button"
      class="f-btn f-btn--primary animals__buy"
      @click="emit('shop')"
    >
      Tiere kaufen
    </button>
  </div>
  <p v-else class="f-muted">Dieses Gebäude beherbergt keine Tiere.</p>
</template>

<style scoped>
.animals__love {
  margin: 2px 0;
}
.animals__state {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.animals__buy {
  margin-top: 12px;
}
</style>
