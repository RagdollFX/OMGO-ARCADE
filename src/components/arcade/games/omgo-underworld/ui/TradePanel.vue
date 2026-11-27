<!--
  Handel: Großhändler am Pier 8 (Grundstoffe, Geräte), Pfandhaus (Waffen, Munition, Weste) und Rusty's Garage
  (gefahrenes Auto verkaufen, reparieren, umlackieren). Alle Aktionen laufen über engine.crime (client/crime.js).
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { VENDORS } from '../shared/economy.js'

const props = defineProps({
  engine: { type: Object, default: null },
  kind: { type: String, required: true },
})
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const tick = ref(0)
const msg = ref('')
const api = computed(() => props.engine?.crime ?? null)
const title = computed(() =>
  props.kind === 'garage' ? 'Rusty’s Garage' : (VENDORS[props.kind]?.name ?? 'Händler'),
)
const items = computed(() => {
  void tick.value
  return props.kind === 'garage' ? [] : (api.value?.vendor(props.kind) ?? [])
})
const car = computed(() => {
  void tick.value
  return props.kind === 'garage' ? api.value?.car() : null
})
const cash = computed(() => {
  void tick.value
  return Math.floor(store.state.player.cash)
})
const rep = computed(() => Math.floor(store.state.player.rep ?? 0))

function sync() {
  store.hud.cash = store.state.player.cash
  store.hud.armor = store.state.player.armor
  tick.value++
}
function buy(it, n = 1) {
  const res = api.value?.buy(props.kind, it.id, n)
  if (!res) return
  msg.value = res.ok ? `${it.name}${n > 1 ? ` ×${n}` : ''} gekauft.` : res.error
  sync()
}
function sellCar() {
  const res = api.value?.sellCar()
  if (!res) return
  if (res.ok) {
    store.toast(`Auto verkauft: $${res.price}`, 'success')
    sync()
    emit('close')
  } else msg.value = res.error
}
function repair() {
  const res = api.value?.repairCar()
  msg.value = res?.ok ? 'Repariert – läuft wie neu.' : res?.error
  sync()
}
function respray() {
  const res = api.value?.respray()
  msg.value = res?.ok
    ? res.cleared
      ? 'Neu lackiert. Die Polizei sucht jetzt ein anderes Auto.'
      : 'Neu lackiert.'
    : res?.error
  sync()
}
// Tuning und individuelle Lackierung (Milestone 5)
const prop = computed(() => props.engine?.property ?? null)
const tuning = computed(() => {
  void tick.value
  return props.kind === 'garage' ? prop.value?.tuning() : null
})
function doTune(key) {
  const res = prop.value?.tune(key)
  msg.value = res?.ok ? 'Eingebaut.' : res?.error
  sync()
}
async function doPaint(i) {
  const res = await prop.value?.paint(i)
  msg.value = res?.ok ? 'Neu lackiert.' : res?.error
  sync()
}
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const bulk = (it) => it.cat === 'ingredient'
const label = (it) => {
  if (it.owned) return it.cat === 'equipment' ? 'steht im Apartment' : 'im Besitz'
  if (it.rep > rep.value) return `ab Ruf ${it.rep}`
  return `$${it.price}`
}
</script>

<template>
  <div class="uw-panel uw-modal uw-confirm uw-modal--wide">
    <div class="uw-logo__small">{{ title }}</div>
    <p>
      Bargeld <b style="color: var(--uw-gold)">${{ cash.toLocaleString('de-DE') }}</b> · Ruf
      {{ rep }}
    </p>

    <template v-if="kind === 'garage'">
      <template v-if="car">
        <div class="uw-row">
          <i class="mdi mdi-car-side" />
          <div class="uw-row__grow">
            <b>{{ car.name }}</b>
            <small>{{ car.cls }} · Zustand {{ Math.round(car.cond * 100) }} %</small>
          </div>
        </div>
        <button class="uw-btn" @click="sellCar">
          <i class="mdi mdi-cash" />Verkaufen (keine Fragen)
          <small>${{ car.sell.toLocaleString('de-DE') }}</small>
        </button>
        <button class="uw-btn" :disabled="!car.repair" @click="repair">
          <i class="mdi mdi-wrench" />Reparieren
          <small>{{ car.repair ? `$${car.repair}` : 'nicht nötig' }}</small>
        </button>
        <button class="uw-btn" :disabled="!car.respray" @click="respray">
          <i class="mdi mdi-spray" />Umlackieren
          <small>{{
            car.respray ? '$200 · hängt die Polizei ab (bis 3 Sterne)' : 'nicht möglich'
          }}</small>
        </button>
      </template>
      <template v-if="car && tuning">
        <div class="uw-label">Tuning</div>
        <div v-for="t in tuning.tune" :key="t.key" class="uw-row">
          <i class="mdi mdi-wrench-cog" />
          <div class="uw-row__grow">
            {{ t.name }} · Stufe {{ t.level }}/{{ t.max }}
            <small>{{ t.desc }}</small>
          </div>
          <button class="uw-btn uw-btn--small" :disabled="t.level >= t.max" @click="doTune(t.key)">
            {{ t.level >= t.max ? 'Max' : money(t.next) }}
          </button>
        </div>
        <template v-if="tuning.paints.length">
          <div class="uw-label">Lackierung ({{ money(tuning.paintCost) }})</div>
          <div class="uw-swatches">
            <button
              v-for="c in tuning.paints"
              :key="c.i"
              class="uw-swatch"
              :class="{ on: tuning.paint === c.i }"
              :style="{ background: c.hex }"
              :aria-label="c.hex"
              @click="doPaint(c.i)"
            />
          </div>
        </template>
      </template>
      <p v-if="!car">Fahr mit einem Auto in die Garage, dann reden wir.</p>
    </template>

    <template v-else>
      <div class="uw-grid2">
        <div v-for="it in items" :key="it.id" class="uw-row">
          <i class="mdi" :class="it.icon" />
          <div class="uw-row__grow">
            {{ it.name }}
            <small>{{ label(it) }}</small>
          </div>
          <button
            class="uw-btn uw-btn--small"
            :disabled="it.owned || it.rep > rep || cash < it.price"
            @click="buy(it)"
          >
            Kaufen
          </button>
          <button
            v-if="bulk(it)"
            class="uw-btn uw-btn--small"
            :disabled="cash < it.price * 5"
            @click="buy(it, 5)"
          >
            ×5
          </button>
        </div>
      </div>
      <p
        v-if="kind === 'wholesale'"
        class="uw-label"
        style="text-transform: none; letter-spacing: 0"
      >
        Geräte werden in dein Apartment geliefert. Rezepte und Mischen an der Mischstation.
      </p>
    </template>

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn uw-btn--primary" @click="emit('close')">
      <i class="mdi mdi-close" />Fertig
    </button>
  </div>
</template>
