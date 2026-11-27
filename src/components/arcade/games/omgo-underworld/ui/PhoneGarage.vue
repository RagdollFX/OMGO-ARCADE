<!--
  Handy · Garage: eigene Fahrzeuge (in der Stadt bzw. eingestellt, Zustand, Tuning), Lieferung aus der Garage zu
  dir, Autohändler (Neuwagen landen in einer freien Garage – dafür braucht es Stellplätze aus Immobilien).
-->
<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  engine: { type: Object, default: null },
  tick: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])
const api = computed(() => props.engine?.property ?? null)
const g = computed(() => {
  void props.tick
  return api.value?.garage()
})
const paint = ref({})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const tuneText = (t) => (t ? `Motor ${t.engine} · Bremsen ${t.brakes} · Panzerung ${t.armor}` : '')
async function deliver(v) {
  emit('changed', await api.value.deliver(v.id))
}
function buy(d) {
  emit('changed', api.value.buyVehicle(d.type, paint.value[d.type] ?? undefined))
}
</script>

<template>
  <template v-if="g">
    <div class="uw-label">Stellplätze</div>
    <p v-if="!g.slots.length">
      Keine Garage. Garagen, Lagerhallen, Villen und Keller haben Stellplätze (Immobilien-App).
    </p>
    <div class="uw-tabs">
      <span v-for="s in g.slots" :key="s.id" class="uw-quality"
        >{{ s.name }}: {{ s.used }}/{{ s.slots }}</span
      >
    </div>

    <div class="uw-label">Eingestellt</div>
    <p v-if="!g.stored.length">
      Keine Fahrzeuge in deinen Garagen. Fahr vor eine eigene Garage und drück E.
    </p>
    <div v-for="v in g.stored" :key="v.id" class="uw-row">
      <i class="mdi mdi-garage" />
      <div class="uw-row__grow">
        <b>{{ v.name }}</b> · {{ v.cls }}
        <small
          >{{ v.where }} · Zustand {{ Math.round(v.cond * 100) }} % · {{ tuneText(v.tune) }}</small
        >
      </div>
      <button class="uw-btn uw-btn--small" @click="deliver(v)">Liefern ({{ money(g.fee) }})</button>
    </div>

    <div class="uw-label">In der Stadt</div>
    <p v-if="!g.world.length">Keine.</p>
    <div v-for="v in g.world" :key="v.id" class="uw-row">
      <i class="mdi mdi-car" />
      <div class="uw-row__grow">
        <b>{{ v.name }}</b> · {{ v.cls }}
        <small
          >{{ v.where }} · Zustand {{ Math.round((v.cond ?? 1) * 100) }} % ·
          {{ tuneText(v.tune) }}</small
        >
      </div>
    </div>

    <div class="uw-label">Autohändler</div>
    <div v-for="d in g.dealer" :key="d.type" class="uw-row">
      <i class="mdi mdi-car-sports" />
      <div class="uw-row__grow">
        <b>{{ d.name }}</b> · {{ d.class }}
        <small>
          {{ Math.round(d.maxSpeed * 3.6) }} km/h · {{ d.accel }} m/s² · {{ d.weight }} kg ·
          Haltbarkeit
          {{ d.durability }}
        </small>
        <div class="uw-swatches">
          <button
            v-for="c in d.paints"
            :key="c.i"
            class="uw-swatch uw-swatch--small"
            :class="{ on: (paint[d.type] ?? d.paints[0].i) === c.i }"
            :style="{ background: c.hex }"
            :aria-label="c.hex"
            @click="paint = { ...paint, [d.type]: c.i }"
          />
        </div>
      </div>
      <button class="uw-btn uw-btn--small" @click="buy(d)">{{ money(d.price) }}</button>
    </div>
  </template>
</template>
