<!--
  Handy · Business: Produktionsstätten (Linien, Producer, laufende Chargen, Razzia-Sperre), Produkte (Seltenheit,
  Herstellungskosten, Preise, bester/schlechtester Bezirk, Zeit, Risiko), Marktlage (laufende Ereignisse),
  Hauptquartier (Ausbauten) und Bestechung der Polizei (tägliche Kosten, weniger Razzien und Festnahmen).
-->
<script setup>
import { computed } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { productInfo } from '../shared/market.js'
import { streetPrice } from '../shared/economy.js'
import { RECIPES } from '../shared/production.js'

const props = defineProps({
  engine: { type: Object, default: null },
  tick: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])
const store = useUnderworldStore()
const api = computed(() => props.engine?.property ?? null)
const sum = computed(() => {
  void props.tick
  return api.value?.summary()
})
const hq = computed(() => {
  void props.tick
  return api.value?.hq()
})
const products = computed(() => {
  void props.tick
  const s = store.state
  return productInfo(s, (d, id, q) => streetPrice(s, d, id, q))
})
const events = computed(() => {
  void props.tick
  return store.state.marketEvents ?? []
})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const now = computed(() => store.state.clock.day * 1440 + store.state.clock.minute)
const jobText = (j) => {
  if (!j) return 'frei'
  const left = Math.max(0, Math.ceil(j.start + j.minutes - now.value))
  return `${RECIPES[j.recipe].name} · Q ${Math.round(j.q * 100)} % · ${left ? `${left} min` : 'fertig'}`
}
</script>

<template>
  <template v-if="sum">
    <div class="uw-label">Produktionsstätten</div>
    <p v-if="!sum.facilities.length">
      Noch keine eigene Produktion außer dem Apartment. Keller, Lagerhallen und Industriegebäude
      gibt es in der Immobilien-App. Producer teilst du im Gang-Menü einer Stätte zu.
    </p>
    <div v-for="f in sum.facilities" :key="f.id" class="uw-row">
      <i class="mdi mdi-factory" />
      <div class="uw-row__grow">
        <b>{{ f.name }}</b>
        <span v-if="f.closed" class="uw-quality" style="color: var(--uw-red)"
          >nach Razzia geschlossen</span
        >
        <small
          >{{ f.workers }}/{{ f.staff }} Producer · {{ f.lines }} Linien · Sicherheit
          {{ Math.round(f.security * 100) }} %</small
        >
        <small
          v-for="(j, n) in Array.from({ length: f.lines }, (_, k) => f.lineJobs[k] ?? null)"
          :key="n"
        >
          Linie {{ n + 1 }}: {{ n < f.workers ? jobText(j) : 'kein Producer' }}
        </small>
      </div>
    </div>

    <div class="uw-label">Polizei schmieren</div>
    <div class="uw-row">
      <i class="mdi mdi-police-badge" />
      <div class="uw-row__grow">
        Bestechung: {{ sum.bribe ? 'aktiv' : 'aus' }}
        <small
          >{{ money(sum.bribeCost) }} pro Tag aus der Gangkasse · Razzien −60 %, Festnahmen von
          Dealern −50 %, Fahndung schneller abgehängt</small
        >
      </div>
      <button class="uw-btn uw-btn--small" @click="emit('changed', api.setBribe(!sum.bribe))">
        {{ sum.bribe ? 'Beenden' : 'Starten' }}
      </button>
    </div>
  </template>

  <div class="uw-label">Produkte</div>
  <div v-for="p in products" :key="p.id" class="uw-row">
    <i class="mdi mdi-star-four-points" :style="{ color: p.color }" />
    <div class="uw-row__grow">
      <b>{{ p.name }}</b> <span class="uw-quality">{{ p.rarity }}</span>
      <small>
        Herstellung {{ money(p.cost) }}/Einheit · Marktwert ~{{ money(p.market) }} ·
        {{ p.minutes }} min je Charge · Risiko {{ p.risk }}
      </small>
      <small
        >Am besten: {{ p.best.name }} ({{ money(p.best.price) }}) · am schwächsten:
        {{ p.worst.name }} ({{ money(p.worst.price) }})</small
      >
    </div>
  </div>

  <div class="uw-label">Marktlage</div>
  <p v-if="!events.length">Ruhige Lage – keine besonderen Ereignisse.</p>
  <div v-for="e in events" :key="e.id" class="uw-row">
    <i
      class="mdi"
      :class="e.factor > 1 ? 'mdi-trending-up' : 'mdi-trending-down'"
      :style="{ color: e.factor > 1 ? 'var(--uw-green)' : 'var(--uw-red)' }"
    />
    <div class="uw-row__grow">
      {{ e.text }}
      <small>Preise ×{{ e.factor.toFixed(2) }} · bis Tag {{ e.until }}</small>
    </div>
  </div>

  <template v-if="hq">
    <div class="uw-label">Hauptquartier</div>
    <p v-if="!hq.building">
      Dein HQ ist das Apartment. Kauf ein Büro, eine Lagerhalle oder Villa und mach sie in den
      Details zum Hauptquartier – dann sind Ausbauten möglich.
    </p>
    <template v-else>
      <p>{{ hq.building.name }}</p>
      <div v-for="u in hq.upgrades" :key="u.key" class="uw-row">
        <i class="mdi" :class="u.icon" />
        <div class="uw-row__grow">
          {{ u.name }} · Stufe {{ u.level }}/{{ u.max }}
          <small>{{ u.desc }}</small>
        </div>
        <button
          class="uw-btn uw-btn--small"
          :disabled="u.level >= u.max"
          @click="emit('changed', api.upgradeHq(u.key))"
        >
          {{ u.level >= u.max ? 'Voll' : money(u.next) }}
        </button>
      </div>
    </template>
  </template>
</template>
