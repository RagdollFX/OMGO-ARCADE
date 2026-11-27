<!--
  Modale Fenster im Spiel (halten die Simulation an, mit Controller bedienbar):
    shop       Theke im Laden: Essen und Getränke kaufen (Bargeld, Gesundheit, Ausdauer)
    sleep      Bett im Apartment: bis zum Morgen schlafen (Spielstand wird danach gesichert)
    ko         bewusstlos: Krankenhausrechnung, Aufwachen vor der Haustür
    busted     festgenommen: Strafe, Beschlagnahme, Entlassung vor dem Revier
    wholesale, pawn, garage   Handel (TradePanel)
    mixer, packer             Produktion im Apartment (ProductionPanel)
    phone                     Aufträge (PhonePanel)
    inventory                 Inventar (InventoryPanel)
    gang                      Gang-Menü (GangPanel, Milestone 4)
    property                  Immobilie verwalten/kaufen (PropertyPanel, Milestone 5)
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { SHOP_ITEMS } from '../shared/interiors.js'
import { clockText } from '../shared/state.js'
import { WEAPONS } from '../shared/weapons.js'
import TradePanel from './TradePanel.vue'
import ProductionPanel from './ProductionPanel.vue'
import PhonePanel from './PhonePanel.vue'
import InventoryPanel from './InventoryPanel.vue'
import GangPanel from './GangPanel.vue'
import PropertyPanel from './PropertyPanel.vue'

const props = defineProps({ engine: { type: Object, default: null } })
const emit = defineEmits(['close', 'slept'])
const store = useUnderworldStore()
const msg = ref('')
const kind = computed(() => store.ui.modal)
const cash = computed(() => store.hud.cash)
const data = computed(() => store.ui.modalData ?? {})

function buy(item) {
  const res = props.engine?.buy(item.id)
  if (!res) return
  msg.value = res.ok ? `${item.name} gekauft.` : res.error
  store.hud.cash = store.state.player.cash
  store.hud.health = store.state.player.health
}
function sleep() {
  const minutes = props.engine?.sleep() ?? 0
  emit('slept', minutes)
}
</script>

<template>
  <div class="uw-overlay">
    <TradePanel
      v-if="['wholesale', 'pawn', 'garage'].includes(kind)"
      :engine="engine"
      :kind="kind"
      @close="emit('close')"
    />
    <ProductionPanel
      v-else-if="kind === 'mixer' || kind === 'packer'"
      :engine="engine"
      :kind="kind"
      @close="emit('close')"
    />
    <PhonePanel v-else-if="kind === 'phone'" :engine="engine" @close="emit('close')" />
    <InventoryPanel v-else-if="kind === 'inventory'" :engine="engine" @close="emit('close')" />
    <GangPanel v-else-if="kind === 'gang'" :engine="engine" @close="emit('close')" />
    <PropertyPanel v-else-if="kind === 'property'" :engine="engine" @close="emit('close')" />
    <div v-else class="uw-panel uw-modal uw-confirm">
      <template v-if="kind === 'shop'">
        <div class="uw-logo__small">{{ data.name ?? 'LADEN' }}</div>
        <h2 style="margin: 2px 0 4px">An der Theke</h2>
        <p>
          Bargeld
          <b style="color: var(--uw-gold)">${{ Math.floor(cash).toLocaleString('de-DE') }}</b> ·
          Gesundheit {{ Math.round(store.state.player.health) }}
        </p>
        <button v-for="item in SHOP_ITEMS" :key="item.id" class="uw-btn" @click="buy(item)">
          <i class="mdi mdi-food" />{{ item.name }}
          <small>{{ item.desc }} · ${{ item.price }}</small>
        </button>
        <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
        <button class="uw-btn uw-btn--primary" @click="emit('close')">
          <i class="mdi mdi-close" />Fertig
        </button>
      </template>
      <template v-else-if="kind === 'sleep'">
        <div class="uw-logo__small">APARTMENT</div>
        <h2 style="margin: 2px 0 4px">Schlafen?</h2>
        <p>
          Es ist {{ clockText(store.state.clock.minute) }}. Du schläfst bis 8:00 Uhr, wachst mit
          voller Gesundheit auf, und das Spiel wird gespeichert.
        </p>
        <button class="uw-btn uw-btn--primary" @click="sleep">
          <i class="mdi mdi-bed" />Bis zum Morgen schlafen
        </button>
        <button class="uw-btn" @click="emit('close')">
          <i class="mdi mdi-close" />Wach bleiben
        </button>
      </template>
      <template v-else-if="kind === 'ko'">
        <div class="uw-logo__small" style="color: var(--uw-red)">BEWUSSTLOS</div>
        <h2 style="margin: 2px 0 4px">Das war knapp.</h2>
        <p>
          Du wachst zwei Stunden später vor deiner Haustür auf. Die Krankenhausrechnung:
          <b style="color: var(--uw-gold)">${{ data.fee ?? 0 }}</b>
        </p>
        <p v-if="data.goods">
          Die Polizei hat im Krankenhaus deine Taschen durchsucht – illegale Ware ist weg.
        </p>
        <button class="uw-btn uw-btn--primary" @click="emit('close')">
          <i class="mdi mdi-play" />Weiter
        </button>
      </template>
      <template v-else-if="kind === 'busted'">
        <div class="uw-logo__small" style="color: var(--uw-cyan)">FESTGENOMMEN</div>
        <h2 style="margin: 2px 0 4px">Sechs Stunden Verhör.</h2>
        <p>
          Geldstrafe <b style="color: var(--uw-gold)">${{ data.fine ?? 0 }}</b>
          <template v-if="data.goods">
            · {{ data.goods }} illegale Gegenstände beschlagnahmt</template
          >
        </p>
        <p v-if="data.weapons?.length">
          Eingezogen: {{ data.weapons.map((w) => WEAPONS[w].name).join(', ') }}
        </p>
        <p>Du stehst vor dem Polizeirevier Downtown. Die Akte bleibt – die Fahndung ist vorbei.</p>
        <button class="uw-btn uw-btn--primary" @click="emit('close')">
          <i class="mdi mdi-play" />Weiter
        </button>
      </template>
    </div>
  </div>
</template>
