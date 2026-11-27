<!--
  Gang-Menü (G, oder über das Handy): Gründung (Name, Farbe, Logo, Hauptquartier), danach Reiter
    Übersicht   Kasse, Mitglieder, Einnahmen/Ausgaben/Netto, Gebiete, Konflikte, Einsätze, Protokoll, Lager
    Leute       Mitglieder (Aufgaben, Ausrüstung, Beförderung, Entlassung) und Bewerber
    Gebiete     Stadtkarte der Gebiete mit Einfluss, Einsätze planen
    Gangs       KI-Gangs und Diplomatie
  Alle Aktionen laufen über engine.gang (client/gangApi.js); nach jeder Aktion wird neu gelesen.
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import GangCrew from './GangCrew.vue'
import GangTerritories from './GangTerritories.vue'
import GangRivals from './GangRivals.vue'

const props = defineProps({ engine: { type: Object, default: null } })
const emit = defineEmits(['close'])
const store = useUnderworldStore()
const tick = ref(0)
const msg = ref('')
const tab = ref('overview')
const api = computed(() => props.engine?.gang ?? null)
const info = computed(() => {
  void tick.value
  return api.value?.info() ?? null
})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`

function changed(res) {
  if (res && !res.ok && res.error) msg.value = res.error
  else if (res?.text) msg.value = res.text
  else msg.value = ''
  store.hud.cash = store.state.player.cash
  tick.value++
}

// Gründung
const name = ref('')
const color = ref(null)
const logo = ref(null)
function found() {
  const i = info.value
  const res = api.value?.found({
    name: name.value,
    color: color.value ?? i.colors[0],
    logo: logo.value ?? i.logos[0],
  })
  changed(res)
}
function bank(kind, amount) {
  changed(kind === 'in' ? api.value.deposit(amount) : api.value.withdraw(amount))
}
function move(toStash, s, n) {
  changed(
    toStash ? api.value.toStash(s.id, s.q ?? null, n) : api.value.fromStash(s.id, s.q ?? null, n),
  )
}
const eta = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)
const tabs = [
  ['overview', 'Übersicht', 'mdi-view-dashboard'],
  ['crew', 'Leute', 'mdi-account-group'],
  ['territories', 'Gebiete', 'mdi-map'],
  ['rivals', 'Gangs', 'mdi-handshake'],
]
</script>

<template>
  <div v-if="info" class="uw-panel uw-modal uw-confirm uw-modal--wide uw-gang">
    <!-- Gründung -->
    <template v-if="!info.founded">
      <div class="uw-logo__small"><i class="mdi mdi-crown" /> EIGENE GANG GRÜNDEN</div>
      <p>
        Ab Ruf {{ info.needRep }} kannst du eine eigene Organisation gründen (Gebühr
        {{ money(info.cost) }}). Dein Ruf: <b>{{ info.rep }}</b> · Bargeld
        <b style="color: var(--uw-gold)">{{ money(info.cash) }}</b>
      </p>
      <label class="uw-label">Name</label>
      <input v-model="name" class="uw-input" maxlength="22" placeholder="z. B. Night Owls" />
      <label class="uw-label">Farbe</label>
      <div class="uw-swatches">
        <button
          v-for="c in info.colors"
          :key="c"
          class="uw-swatch"
          :class="{ on: (color ?? info.colors[0]) === c }"
          :style="{ background: c }"
          :aria-label="c"
          @click="color = c"
        />
      </div>
      <label class="uw-label">Logo</label>
      <div class="uw-swatches">
        <button
          v-for="l in info.logos"
          :key="l"
          class="uw-swatch uw-swatch--logo"
          :class="{ on: (logo ?? info.logos[0]) === l }"
          :style="{ color: color ?? info.colors[0] }"
          @click="logo = l"
        >
          <i class="mdi" :class="l" />
        </button>
      </div>
      <p>Hauptquartier: <b>dein Apartment</b> (eigene Immobilien folgen später).</p>
      <button class="uw-btn uw-btn--primary" :disabled="info.rep < info.needRep" @click="found">
        <i class="mdi mdi-flag" />Gang gründen
        <small>{{
          info.rep < info.needRep ? `Ruf ${info.needRep} nötig` : money(info.cost)
        }}</small>
      </button>
    </template>

    <template v-else>
      <div class="uw-gang__head">
        <i class="mdi" :class="info.gang.logo" :style="{ color: info.gang.color }" />
        <div>
          <div class="uw-logo__small" :style="{ color: info.gang.color }">{{ info.gang.name }}</div>
          <span class="uw-label"
            >Kasse {{ money(info.summary.bank) }} · {{ info.summary.members }}/{{
              info.capacity
            }}
            Leute · Ruf {{ info.rep }}</span
          >
        </div>
      </div>
      <div class="uw-tabs">
        <button
          v-for="[id, label, icon] in tabs"
          :key="id"
          class="uw-btn uw-btn--small"
          :class="{ 'uw-tab--on': tab === id }"
          @click="tab = id"
        >
          <i class="mdi" :class="icon" />{{ label }}
        </button>
      </div>

      <template v-if="tab === 'overview'">
        <div class="uw-stats">
          <div>
            <span class="uw-label">Kasse</span><b>{{ money(info.summary.bank) }}</b>
          </div>
          <div>
            <span class="uw-label">Einnahmen</span
            ><b style="color: var(--uw-green)">{{ money(info.summary.earned) }}</b>
          </div>
          <div>
            <span class="uw-label">Ausgaben</span
            ><b style="color: var(--uw-red)">{{ money(info.summary.spent) }}</b>
          </div>
          <div>
            <span class="uw-label">Netto</span><b>{{ money(info.summary.net) }}</b>
          </div>
          <div>
            <span class="uw-label">Löhne / Tag</span><b>{{ money(info.summary.payroll) }}</b>
          </div>
          <div>
            <span class="uw-label">Gebiete</span><b>{{ info.summary.territories }}</b>
          </div>
          <div>
            <span class="uw-label">Schutzgeld / h</span><b>{{ money(info.summary.protection) }}</b>
          </div>
          <div>
            <span class="uw-label">Bargeld</span
            ><b style="color: var(--uw-gold)">{{ money(info.cash) }}</b>
          </div>
        </div>
        <div class="uw-tabs">
          <button class="uw-btn uw-btn--small" @click="bank('in', 1000)">+$1.000 einzahlen</button>
          <button class="uw-btn uw-btn--small" @click="bank('in', 1e9)">Alles einzahlen</button>
          <button class="uw-btn uw-btn--small" @click="bank('out', 1000)">$1.000 abheben</button>
        </div>

        <div class="uw-label">Konflikte</div>
        <p v-if="!info.threats.length && !info.ops.length">
          Ruhig – gerade keine Angriffe oder Einsätze.
        </p>
        <div
          v-for="t in info.threats"
          :key="t.id"
          class="uw-row"
          style="border-color: var(--uw-red)"
        >
          <i class="mdi mdi-alert" style="color: var(--uw-red)" />
          <div class="uw-row__grow">
            {{ t.gangName }} greifen <b>{{ t.name }}</b> an ({{ t.count }} Leute)
            <small>{{
              t.live
                ? 'Kampf läuft!'
                : t.eta
                  ? `in ${eta(t.eta)} – fahr hin und verteidige`
                  : 'jetzt'
            }}</small>
          </div>
        </div>
        <div v-for="o in info.ops" :key="o.id" class="uw-row">
          <i class="mdi mdi-run-fast" />
          <div class="uw-row__grow">
            Einsatz in <b>{{ o.name }}</b> ({{ o.members.length }} Leute)
            <small>{{
              o.live ? 'Kampf läuft!' : o.eta ? `Ankunft in ${eta(o.eta)}` : 'Kampf beginnt'
            }}</small>
          </div>
        </div>

        <div class="uw-label">Lager im Hauptquartier · Produktion</div>
        <div class="uw-tabs">
          <button
            v-for="r in info.recipes"
            :key="r.id"
            class="uw-btn uw-btn--small"
            :class="{ 'uw-tab--on': info.gang.recipe === r.id }"
            :disabled="r.locked"
            @click="changed(api.setRecipe(r.id))"
          >
            {{ r.name }}
          </button>
        </div>
        <p v-if="!info.atHq">
          Waren ein- und auslagern kannst du im Hauptquartier (dein Apartment).
        </p>
        <div class="uw-grid2">
          <div>
            <div class="uw-label">Lager</div>
            <p v-if="!info.stash.length">leer</p>
            <div v-for="s in info.stash" :key="s.key" class="uw-row">
              <div class="uw-row__grow">
                {{ s.n }}× {{ s.name }}
                <span v-if="s.q != null" class="uw-quality">Q {{ Math.round(s.q * 100) }} %</span>
              </div>
              <button class="uw-btn uw-btn--small" :disabled="!info.atHq" @click="move(false, s)">
                Nehmen
              </button>
            </div>
          </div>
          <div>
            <div class="uw-label">Deine Taschen</div>
            <p v-if="!info.inventory.length">leer</p>
            <div v-for="s in info.inventory" :key="s.key" class="uw-row">
              <div class="uw-row__grow">
                {{ s.n }}× {{ s.name }}
                <span v-if="s.q != null" class="uw-quality">Q {{ Math.round(s.q * 100) }} %</span>
              </div>
              <button class="uw-btn uw-btn--small" :disabled="!info.atHq" @click="move(true, s)">
                Einlagern
              </button>
            </div>
          </div>
        </div>

        <div class="uw-label">Protokoll</div>
        <div class="uw-log">
          <div v-for="(l, n) in info.log" :key="n" :class="`uw-log--${l.kind}`">{{ l.text }}</div>
        </div>
      </template>

      <GangCrew v-else-if="tab === 'crew'" :api="api" :info="info" @changed="changed" />
      <GangTerritories
        v-else-if="tab === 'territories'"
        :api="api"
        :info="info"
        @changed="changed"
      />
      <GangRivals v-else-if="tab === 'rivals'" :api="api" :info="info" @changed="changed" />
    </template>

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn uw-btn--primary" @click="emit('close')">
      <i class="mdi mdi-close" />Schließen
    </button>
  </div>
</template>
