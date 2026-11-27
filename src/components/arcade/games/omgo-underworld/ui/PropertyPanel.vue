<!--
  Immobilie (an der Tür mit E oder aus der Immobilien-App): Kennzahlen je Ausbaustufe, Kaufen/Mieten,
  Ausbauen, zum Hauptquartier machen, eingestellte Fahrzeuge ausparken, verkaufen bzw. Mietvertrag kündigen.
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'

const props = defineProps({ engine: { type: Object, default: null } })
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const tick = ref(0)
const msg = ref('')
const api = computed(() => props.engine?.property ?? null)
const p = computed(() => {
  void tick.value
  return api.value?.view(store.ui.modalData?.id) ?? null
})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
async function run(res) {
  const r = await res
  msg.value = r?.ok ? (r.back ? `Verkauft für ${money(r.back)}.` : 'Erledigt.') : (r?.error ?? '')
  store.hud.cash = store.state.player.cash
  tick.value++
}
</script>

<template>
  <div v-if="p" class="uw-panel uw-modal uw-confirm uw-modal--wide">
    <div class="uw-logo__small"><i class="mdi" :class="p.icon" /> {{ p.kindName }}</div>
    <h2 style="margin: 2px 0 0">{{ p.name }}</h2>
    <p>
      {{ p.districtName }} · {{ p.area }} m²
      <template v-if="p.owned">
        ·
        {{
          p.mode === 'rent' ? 'gemietet' : `dein Eigentum, Stufe ${p.level}/${p.maxLevel}`
        }}</template
      >
      <template v-if="p.isHq"> · <b style="color: var(--uw-pink)">Hauptquartier</b></template>
    </p>
    <div class="uw-stats">
      <div>
        <span class="uw-label">Lager</span><b>{{ p.storage }} kg</b>
      </div>
      <div>
        <span class="uw-label">Produktionslinien</span><b>{{ p.lines || '–' }}</b>
      </div>
      <div>
        <span class="uw-label">Mitarbeiterplätze</span><b>{{ p.staff || '–' }}</b>
      </div>
      <div>
        <span class="uw-label">Stellplätze</span><b>{{ p.garage || '–' }}</b>
      </div>
      <div>
        <span class="uw-label">Sicherheit</span><b>{{ Math.round(p.security * 100) }} %</b>
      </div>
      <div>
        <span class="uw-label">Entdeckungsrisiko</span
        ><b>{{ p.detect ? `${Math.round(p.detect * 100)} %` : '–' }}</b>
      </div>
      <div>
        <span class="uw-label">Umsatz / Tag</span><b>{{ p.income ? money(p.income) : '–' }}</b>
      </div>
      <div>
        <span class="uw-label">{{ p.mode === 'rent' ? 'Miete' : 'Unterhalt' }} / Tag</span
        ><b>{{ money(p.mode === 'rent' ? p.rent : p.upkeep) }}</b>
      </div>
    </div>
    <p
      v-if="p.next && p.owned && p.level < p.maxLevel"
      class="uw-label"
      style="text-transform: none; letter-spacing: 0"
    >
      Nächste Stufe: Lager {{ p.next.storage }} kg<template v-if="p.next.lines">
        · {{ p.next.lines }} Linien · {{ p.next.staff }} Plätze</template
      >
      · Sicherheit {{ Math.round(p.next.security * 100) }} %
    </p>

    <template v-if="!p.owned">
      <button class="uw-btn uw-btn--primary" @click="run(api.buy(p.id, 'own'))">
        <i class="mdi mdi-key" />Kaufen <small>{{ money(p.price) }}</small>
      </button>
      <button class="uw-btn" @click="run(api.buy(p.id, 'rent'))">
        <i class="mdi mdi-file-sign" />Mieten
        <small>{{ money(p.rent) }}/Tag · Kaution {{ money(p.rent * 3) }}</small>
      </button>
    </template>
    <template v-else>
      <button v-if="p.mode === 'rent'" class="uw-btn" @click="run(api.buy(p.id, 'own'))">
        <i class="mdi mdi-key" />Kaufen statt mieten <small>{{ money(p.price) }}</small>
      </button>
      <button
        v-if="p.mode === 'own' && p.level < p.maxLevel"
        class="uw-btn"
        @click="run(api.upgrade(p.id))"
      >
        <i class="mdi mdi-arrow-up-bold" />Ausbauen auf Stufe {{ p.level + 1 }}
        <small>{{ money(p.upgrade) }}</small>
      </button>
      <button
        v-if="p.hqCapable && !p.isHq && p.mode === 'own'"
        class="uw-btn"
        :disabled="!store.state.gang"
        @click="run(api.setHq(p.id))"
      >
        <i class="mdi mdi-flag" />Zum Hauptquartier machen
        <small>{{
          store.state.gang ? 'Ausbauten in der Business-App' : 'erst eine Gang gründen'
        }}</small>
      </button>
      <template v-if="p.vehicles.length">
        <div class="uw-label">Eingestellte Fahrzeuge</div>
        <div v-for="v in p.vehicles" :key="v.id" class="uw-row">
          <i class="mdi mdi-car" />
          <div class="uw-row__grow">
            {{ v.name }} · {{ v.cls }} <small>Zustand {{ Math.round(v.cond * 100) }} %</small>
          </div>
          <button
            class="uw-btn uw-btn--small"
            @click="run(api.parkOut(v.id)).then(() => emit('close'))"
          >
            Ausparken
          </button>
        </div>
      </template>
      <p v-if="p.lines">
        Producer teilst du im Gang-Menü (Leute → Producer → „Produziert hier“) dieser Stätte zu.
      </p>
      <button class="uw-btn" :disabled="p.isHq" @click="run(api.sell(p.id))">
        <i class="mdi mdi-cash-refund" />{{
          p.mode === 'rent' ? 'Mietvertrag kündigen' : 'Verkaufen (70 %)'
        }}
      </button>
    </template>

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn uw-btn--primary" @click="emit('close')">
      <i class="mdi mdi-close" />Fertig
    </button>
  </div>
</template>
