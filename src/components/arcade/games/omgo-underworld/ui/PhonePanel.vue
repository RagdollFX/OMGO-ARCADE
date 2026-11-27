<!--
  Smartphone (H / Steuerkreuz oben): Startbildschirm mit Apps
    Kontakte    Auftragsangebote und laufender Auftrag
    Gang        Gang-Menü (Leute, Gebiete, Einsätze, Diplomatie)
    Immobilien  Angebote, Besitz, Kauf/Miete (PhoneProperties)
    Business    Produktionsstätten, Produkte, Marktlage, Hauptquartier, Bestechung (PhoneBusiness)
    Karte       Stadtkarte mit Ebenen
    Missionen   Verlauf erledigter und gescheiterter Aufträge
    Garage      eigene Fahrzeuge, Lieferung, Autohändler (PhoneGarage)
    Statistik   Fortschritt und Finanzen
    Überfall    Banküberfall planen (PhoneHeist)
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import PhoneProperties from './PhoneProperties.vue'
import PhoneBusiness from './PhoneBusiness.vue'
import PhoneGarage from './PhoneGarage.vue'
import PhoneHeist from './PhoneHeist.vue'

const props = defineProps({ engine: { type: Object, default: null } })
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const tick = ref(0)
const msg = ref('')
const app = ref(store.ui.modalData?.app ?? 'home')
const api = computed(() => props.engine?.crime ?? null)
const active = computed(() => {
  void tick.value
  return api.value?.mission ?? null
})
const offers = computed(() => {
  void tick.value
  return active.value ? [] : (api.value?.offers() ?? [])
})
const st = computed(() => {
  void tick.value
  return store.state
})
const rep = computed(() => Math.floor(st.value.player.rep ?? 0))
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`

const APPS = [
  ['contacts', 'Kontakte', 'mdi-account-box-multiple', '#38e1ff'],
  ['gang', 'Gang', 'mdi-account-group', '#ff3fa4'],
  ['properties', 'Immobilien', 'mdi-home-city', '#8cf06a'],
  ['business', 'Business', 'mdi-chart-line', '#ffd23f'],
  ['map', 'Karte', 'mdi-map', '#5aa8ff'],
  ['missions', 'Missionen', 'mdi-briefcase-check', '#b36bff'],
  ['garage', 'Garage', 'mdi-car-sports', '#ff7a2f'],
  ['stats', 'Statistik', 'mdi-chart-box', '#9aa7b8'],
  ['heist', 'Überfall', 'mdi-bank', '#ff4d5a'],
]

function open(id) {
  msg.value = ''
  if (id === 'gang') store.ui.modal = 'gang'
  else if (id === 'map') {
    store.ui.modal = null
    store.ui.map = true
  } else app.value = id
}
function changed(res) {
  msg.value = res && !res.ok ? (res.error ?? '') : (res?.text ?? '')
  store.hud.cash = store.state.player.cash
  tick.value++
}
function accept(o) {
  const res = api.value?.accept(o.id)
  changed(res)
  if (res?.ok) emit('close')
}
function abandon() {
  api.value?.abandon()
  tick.value++
}
const time = (m) => (m >= 1440 ? 'bis morgen' : `${Math.floor(m / 60)} h ${m % 60} min`)
const stats = computed(() => {
  const s = st.value.stats
  const g = st.value.gang
  return [
    ['Spieltage', st.value.clock.day],
    [
      'Spielzeit',
      `${Math.floor(st.value.playTime / 3600)} h ${Math.floor((st.value.playTime % 3600) / 60)} min`,
    ],
    ['Bargeld', money(st.value.player.cash)],
    ['Gangkasse', g ? money(g.bank) : '–'],
    ['Verdient gesamt', money(s.cashEarned ?? 0)],
    ['Ausgegeben gesamt', money(s.cashSpent ?? 0)],
    ['Ruf', rep.value],
    [
      'Aufträge erledigt / gescheitert',
      `${st.value.missions?.done ?? 0} / ${st.value.missions?.failed ?? 0}`,
    ],
    ['Einheiten verkauft', s.unitsSold ?? 0],
    ['Chargen produziert', s.batches ?? 0],
    ['Autos gestohlen / verkauft', `${s.carsStolen ?? 0} / ${s.carsSold ?? 0}`],
    ['Überfälle (Läden / Bank)', `${s.robberies ?? 0} / ${s.heists ?? 0}`],
    ['Immobilien', (st.value.properties ?? []).length],
    ['Gebiete', (st.value.territories ?? []).filter((t) => t.owner === 'player').length],
    ['Festnahmen / K.O.', `${s.busted ?? 0} / ${s.knockouts ?? 0}`],
    ['Gefahren (km)', ((s.driven ?? 0) / 1000).toFixed(1)],
  ]
})
</script>

<template>
  <div class="uw-panel uw-modal uw-confirm uw-modal--wide uw-phone">
    <div class="uw-phone__bar">
      <button v-if="app !== 'home'" class="uw-btn uw-btn--small" @click="app = 'home'">
        <i class="mdi mdi-chevron-left" />Apps
      </button>
      <div class="uw-logo__small"><i class="mdi mdi-cellphone" /> HANDY</div>
      <span class="uw-label">Ruf {{ rep }} · {{ money(st.player.cash) }}</span>
    </div>

    <div v-if="app === 'home'" class="uw-apps">
      <button v-for="[id, name, icon, color] in APPS" :key="id" class="uw-app" @click="open(id)">
        <i class="mdi" :class="icon" :style="{ color }" />
        <span>{{ name }}</span>
      </button>
    </div>

    <template v-else-if="app === 'contacts'">
      <template v-if="active">
        <div class="uw-row" style="border-color: #b36bff">
          <i class="mdi" :class="active.icon" style="color: #b36bff" />
          <div class="uw-row__grow">
            <b>{{ active.title }}</b> <small>von {{ active.giver }}</small>
            <div style="margin-top: 4px">{{ active.text }}</div>
            <small>Lohn {{ money(active.reward) }} · Ruf +{{ active.rep }}</small>
          </div>
        </div>
        <button class="uw-btn" @click="abandon">
          <i class="mdi mdi-cancel" />Auftrag abbrechen
        </button>
      </template>
      <template v-else>
        <p v-if="!offers.length">Gerade keine Angebote – morgen wieder.</p>
        <div v-for="o in offers" :key="o.id" class="uw-row">
          <i class="mdi" :class="o.icon" />
          <div class="uw-row__grow">
            <b>{{ o.title }}</b> <small>von {{ o.giver }} · Zeit: {{ time(o.minutes) }}</small>
            <div style="margin-top: 4px">{{ o.text }}</div>
            <small>Lohn {{ money(o.reward) }} · Ruf +{{ o.rep }}</small>
          </div>
          <button class="uw-btn uw-btn--small" @click="accept(o)">Annehmen</button>
        </div>
      </template>
    </template>

    <template v-else-if="app === 'missions'">
      <p v-if="!st.missions?.history?.length">Noch keine abgeschlossenen Aufträge.</p>
      <div v-for="(h, n) in st.missions?.history ?? []" :key="n" class="uw-row">
        <i
          class="mdi"
          :class="h.icon"
          :style="{ color: h.ok ? 'var(--uw-green)' : 'var(--uw-red)' }"
        />
        <div class="uw-row__grow">
          <b>{{ h.title }}</b> <small>Tag {{ h.day }} · {{ h.text }}</small>
        </div>
        <span class="uw-quality">{{ h.ok ? money(h.reward) : 'gescheitert' }}</span>
      </div>
    </template>

    <template v-else-if="app === 'stats'">
      <div class="uw-stats uw-stats--2">
        <div v-for="[k, v] in stats" :key="k">
          <span class="uw-label">{{ k }}</span
          ><b>{{ v }}</b>
        </div>
      </div>
    </template>

    <PhoneProperties
      v-else-if="app === 'properties'"
      :engine="engine"
      :tick="tick"
      @changed="changed"
    />
    <PhoneBusiness
      v-else-if="app === 'business'"
      :engine="engine"
      :tick="tick"
      @changed="changed"
    />
    <PhoneGarage v-else-if="app === 'garage'" :engine="engine" :tick="tick" @changed="changed" />
    <PhoneHeist
      v-else-if="app === 'heist'"
      :engine="engine"
      :tick="tick"
      @changed="changed"
      @close="emit('close')"
    />

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn uw-btn--primary" @click="emit('close')">
      <i class="mdi mdi-close" />Handy weg
    </button>
  </div>
</template>
