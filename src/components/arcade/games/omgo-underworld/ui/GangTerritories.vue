<!--
  Gang-Menü · Gebiete: 5 × 5 Gebiete als Karte (Farbe = Besitzer, Balken = dein Einfluss), Details zum gewählten
  Gebiet (Bezirk, Bevölkerung, Nachfrage, Wert, Sicherheit, Bedeutung, Einfluss aller Gangs) und Einsatzplanung:
  Kämpfer auswählen, optional ein eigenes Fahrzeug (mit Fahrer schnellere Anfahrt), starten.
-->
<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  api: { type: Object, required: true },
  info: { type: Object, required: true },
})
const emit = defineEmits(['changed'])
const list = computed(() => {
  void props.info
  return props.api.territories()
})
const sel = ref(null)
const t = computed(() => list.value.find((x) => x.id === sel.value) ?? null)
const team = ref(new Set())
const vehicle = ref(-1)
const fighters = computed(() =>
  props.info.crew.filter((m) => m.fighter && m.status === 'ok' && m.task.kind !== 'op'),
)
const vehicles = computed(() => props.info.vehicles)
const car = computed(() => vehicles.value[vehicle.value] ?? null)
const fast = computed(
  () => !!car.value && fighters.value.some((m) => team.value.has(m.id) && m.role === 'driver'),
)
const travel = computed(() => (t.value ? props.api.travel(t.value.id, fast.value) : 0))
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`

function toggle(id) {
  const s = new Set(team.value)
  s.has(id) ? s.delete(id) : s.add(id)
  team.value = s
}
function start() {
  const res = props.api.startOp(t.value.id, [...team.value], car.value?.id ?? null)
  if (res?.ok) team.value = new Set()
  emit('changed', res)
}
const cellStyle = (x) => ({
  background: `color-mix(in srgb, ${x.ownerInfo.color} ${x.owner ? 55 : 18}%, #0d1016)`,
  outline: sel.value === x.id ? '2px solid #fff' : '',
})
</script>

<template>
  <div class="uw-terr">
    <div class="uw-terr__map">
      <button
        v-for="x in list"
        :key="x.id"
        class="uw-terr__cell"
        :style="cellStyle(x)"
        :title="x.name"
        @click="sel = x.id"
      >
        <span>{{ x.name }}</span>
        <i
          v-if="x.mine"
          class="uw-terr__bar"
          :style="{ width: `${x.mine}%`, background: info.gang.color }"
        />
      </button>
    </div>
    <div class="uw-terr__info">
      <p v-if="!t">
        Wähle ein Gebiet. Grenzgebiete (an deine angrenzend) sind am leichtesten zu halten.
      </p>
      <template v-else>
        <h3 :style="{ color: t.ownerInfo.color }">{{ t.name }}</h3>
        <small>{{ t.district }} · Besitzer: {{ t.ownerInfo.name }}</small>
        <small>
          Bevölkerung {{ t.population.toLocaleString('de-DE') }} · Nachfrage {{ t.demand }} · Wert
          {{ money(t.value) }}/h · Polizei {{ Math.round(t.security * 100) }} % · Bedeutung
          {{ t.strategic }}
        </small>
        <div v-for="i in t.inf" :key="i.g" class="uw-bar">
          <span class="uw-dot" :style="{ background: i.color }" />
          <div class="uw-bar__track">
            <div class="uw-bar__fill" :style="{ width: `${i.v}%`, background: i.color }" />
          </div>
          <small>{{ i.name }} {{ i.v }}</small>
        </div>
        <small v-if="t.owner !== 'player'">Verteidiger: etwa {{ t.defenders }}</small>

        <template v-if="t.owner !== 'player'">
          <div class="uw-label">Einsatz planen</div>
          <p v-if="!fighters.length">Keine Kämpfer frei (Enforcer, Hitmen, Lieutenants, Fahrer).</p>
          <div class="uw-tabs">
            <button
              v-for="m in fighters"
              :key="m.id"
              class="uw-btn uw-btn--small"
              :class="{ 'uw-tab--on': team.has(m.id) }"
              @click="toggle(m.id)"
            >
              {{ m.name }} ({{ m.roleName }})
            </button>
          </div>
          <div class="uw-tabs">
            <button
              class="uw-btn uw-btn--small"
              @click="vehicle = vehicle + 1 >= vehicles.length ? -1 : vehicle + 1"
            >
              Fahrzeug: {{ car ? car.name : 'zu Fuß' }}
            </button>
            <small
              >Anfahrt ~{{ travel }} min{{ car && !fast ? ' (ohne Fahrer zu Fuß)' : '' }}</small
            >
          </div>
          <button class="uw-btn uw-btn--primary" :disabled="!team.size" @click="start">
            <i class="mdi mdi-sword-cross" />Einsatz starten ({{ team.size }})
          </button>
          <small
            >Bist du in der Nähe, wird der Kampf vor Ort ausgetragen – du kannst mitkämpfen.</small
          >
        </template>
      </template>
    </div>
  </div>
</template>
