<!-- Bauen: Gebäude platzieren (Taler + Holz + Stein), Geräte und Hofhelfer kaufen, neue Grundstücke. Deko gibt es im Shop. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { BUILDINGS, buildingStatus } from '../shared/economy.js'
import { OBJECTS } from '../shared/objects.js'
import { REGIONS } from '../shared/world.js'
import CostLine from './CostLine.vue'
import { MACHINES, recipesFor } from '../shared/processing.js'
import { canPay, isAvailable } from '../shared/economy.js'
import { ITEMS } from '../shared/items.js'
import {
  HELPERS,
  QUARRY_LIMITS,
  isQuarry,
  quarriesOwned,
  quarryLimit,
} from '../shared/helperInfo.js'
import { levelOfState } from '../shared/levels.js'

const props = defineProps({
  tab: { type: String, default: 'buildings' },
  region: { type: String, default: null },
})
const emit = defineEmits(['place', 'shop', 'expanded'])
const store = useFarmStore()
const tab = ref(props.tab)
watch(
  () => props.tab,
  (t) => (tab.value = t),
)

const buildings = computed(() => {
  store.rev
  return Object.entries(BUILDINGS).map(([type, b]) => {
    const status = buildingStatus(store.state, type)
    return {
      type,
      ...b,
      name: OBJECTS[type].name,
      size: OBJECTS[type].size,
      status,
      icon: store.iconOf(`building:${type}`),
    }
  })
})
const lands = computed(() => {
  store.rev
  return REGIONS.filter((r) => r.cost > 0).map((r) => ({
    ...r,
    owned: !!store.state.regions[r.id],
    locked: !isAvailable(store.state, r),
    can: store.state.coins >= r.cost && isAvailable(store.state, r),
  }))
})

const workshop = computed(() => {
  store.rev
  return Object.entries(MACHINES).map(([type, m]) => ({
    type,
    ...m,
    name: OBJECTS[type].name,
    locked: !isAvailable(store.state, m),
    can: canPay(store.state, m.cost) && isAvailable(store.state, m),
    icon: store.iconOf(`machine:${type}`),
    outputs: recipesFor(type).map((r) => ({ id: r.out, icon: store.iconOf(ITEMS[r.out].icon) })),
    owned: store.state.objects.filter((o) => o.type === type).length,
  }))
})

const helpers = computed(() => {
  store.rev
  const st = store.state
  return Object.entries(HELPERS)
    .filter(([, h]) => !h.upgradeOf) // Ausbaustufen gibt es nur am aufgestellten Steinbruch
    .map(([type, h]) => {
      const out = {
        type,
        ...h,
        name: OBJECTS[type].name,
        locked: !isAvailable(st, h),
        can: canPay(st, h.cost) && isAvailable(st, h),
        icon: store.iconOf(`helper:${type}`),
        owned: st.objects.filter((o) => o.type === type).length,
        limit: null,
      }
      if (isQuarry(type)) {
        const owned = quarriesOwned(st)
        const limit = quarryLimit(levelOfState(st))
        const more = QUARRY_LIMITS.find(([, k]) => k > owned)
        out.owned = st.objects.filter((o) => isQuarry(o.type)).length
        out.limit = { owned, limit, nextLevel: owned >= limit ? (more?.[0] ?? null) : null }
        if (owned >= limit) out.can = false
      }
      return out
    })
})

function buyLand(id) {
  if (store.expand(id).ok) emit('expanded', id)
}
</script>

<template>
  <div class="build">
    <div class="f-tabs">
      <button
        type="button"
        class="f-tab"
        :class="{ 'f-tab--on': tab === 'buildings' }"
        @click="tab = 'buildings'"
      >
        <v-icon size="16">mdi-home-plus</v-icon>Gebäude
      </button>
      <button
        type="button"
        class="f-tab"
        :class="{ 'f-tab--on': tab === 'land' }"
        @click="tab = 'land'"
      >
        <v-icon size="16">mdi-map-plus</v-icon>Grundstücke
      </button>
      <button
        type="button"
        class="f-tab"
        :class="{ 'f-tab--on': tab === 'workshop' }"
        @click="tab = 'workshop'"
      >
        <v-icon size="16">mdi-pot-steam</v-icon>Werkstatt
      </button>
      <button
        type="button"
        class="f-tab"
        :class="{ 'f-tab--on': tab === 'helpers' }"
        @click="tab = 'helpers'"
      >
        <v-icon size="16">mdi-robot-industrial</v-icon>Hofhelfer
      </button>
      <button type="button" class="f-tab" @click="emit('shop')">
        <v-icon size="16">mdi-flower</v-icon>Dekorationen
      </button>
    </div>
    <div class="build__body">
      <div v-if="tab === 'buildings'" class="f-grid">
        <div
          v-for="b in buildings"
          :key="b.type"
          class="f-offer"
          :class="{ 'f-offer--locked': b.status.built || b.status.locked }"
        >
          <img v-if="b.icon" :src="b.icon" alt="" class="build__icon" />
          <div class="f-offer__info">
            <div class="f-offer__name">
              {{ b.name }} <span class="f-chip">{{ b.size[0] }}×{{ b.size[1] }}</span>
            </div>
            <div class="f-offer__desc">{{ b.desc }}</div>
            <CostLine v-if="!b.status.built" :cost="b.cost" />
          </div>
          <span v-if="b.status.built" class="f-chip">Gebaut</span>
          <span v-else-if="b.status.locked" class="f-chip build__lock"
            ><v-icon size="12">mdi-lock</v-icon>Level {{ b.minLevel }}</span
          >
          <button
            v-else
            type="button"
            class="f-btn f-btn--small f-btn--primary"
            :disabled="!b.status.ok"
            @click="emit('place', b.type)"
          >
            Platzieren
          </button>
        </div>
      </div>
      <div v-else-if="tab === 'workshop'" class="f-grid">
        <div
          v-for="m in workshop"
          :key="m.type"
          class="f-offer"
          :class="{ 'f-offer--locked': m.locked }"
        >
          <img v-if="m.icon" :src="m.icon" alt="" class="build__icon" />
          <div class="f-offer__info">
            <div class="f-offer__name">
              {{ m.name }} <span v-if="m.owned" class="f-chip">{{ m.owned }}× aufgestellt</span>
            </div>
            <div class="f-offer__desc">{{ m.desc }}</div>
            <div class="build__outputs">
              <v-icon size="14">mdi-arrow-right</v-icon>
              <img v-for="o in m.outputs" :key="o.id" :src="o.icon" :alt="o.id" />
            </div>
            <CostLine :cost="m.cost" />
          </div>
          <span v-if="m.locked" class="f-chip build__lock"
            ><v-icon size="12">mdi-lock</v-icon>Level {{ m.minLevel }}</span
          >
          <button
            v-else
            type="button"
            class="f-btn f-btn--small f-btn--primary"
            :disabled="!m.can"
            @click="store.buyDevice(m.type)"
          >
            Kaufen
          </button>
        </div>
      </div>
      <div v-else-if="tab === 'helpers'" class="f-grid">
        <div
          v-for="h in helpers"
          :key="h.type"
          class="f-offer"
          :class="{ 'f-offer--locked': h.locked }"
        >
          <img v-if="h.icon" :src="h.icon" alt="" class="build__icon" />
          <div class="f-offer__info">
            <div class="f-offer__name">
              {{ h.name }}
              <span v-if="h.limit" class="f-chip">{{ h.limit.owned }}/{{ h.limit.limit }}</span>
              <span v-else-if="h.owned" class="f-chip">{{ h.owned }}× aufgestellt</span>
            </div>
            <div class="f-offer__desc">{{ h.desc }}</div>
            <div v-if="h.limit?.nextLevel" class="f-offer__desc">
              Weitere Steinbrüche ab Farm-Level {{ h.limit.nextLevel }}.
            </div>
            <CostLine :cost="h.cost" />
          </div>
          <span v-if="h.locked" class="f-chip build__lock"
            ><v-icon size="12">mdi-lock</v-icon>Level {{ h.minLevel }}</span
          >
          <button
            v-else
            type="button"
            class="f-btn f-btn--small f-btn--primary"
            :disabled="!h.can"
            @click="store.buyHelperItem(h.type)"
          >
            Kaufen
          </button>
        </div>
      </div>
      <div v-else class="f-grid">
        <div
          v-for="r in lands"
          :key="r.id"
          class="f-offer"
          :class="{ 'build__land--focus': r.id === region }"
        >
          <v-icon size="40" color="#6fae55">mdi-pine-tree</v-icon>
          <div class="f-offer__info">
            <div class="f-offer__name">{{ r.name }}</div>
            <div class="f-offer__desc">{{ r.desc }}</div>
            <div v-if="!r.owned" class="build__price">
              <span class="f-coin"><i />{{ r.cost.toLocaleString('de-DE') }}</span>
            </div>
          </div>
          <span v-if="r.owned" class="f-chip">Gehört dir</span>
          <span v-else-if="r.locked" class="f-chip build__lock"
            ><v-icon size="12">mdi-lock</v-icon>Level {{ r.minLevel }}</span
          >
          <button
            v-else
            type="button"
            class="f-btn f-btn--small f-btn--gold"
            :disabled="!r.can"
            @click="buyLand(r.id)"
          >
            Kaufen
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.build__body {
  padding: 12px 16px 16px;
  background: var(--f-panel-2);
  min-height: 240px;
}
.build__icon {
  width: 64px !important;
  height: 64px !important;
}
.build__outputs {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 2px 0 4px;
}
.build__outputs img {
  width: 26px;
  height: 26px;
}
.build__lock {
  flex: none;
  color: #7d5834;
}
.build__price {
  margin-top: 4px;
}
.build__land--focus {
  border-color: var(--f-gold);
  box-shadow: 0 0 0 2px rgb(231 169 59 / 35%);
}
</style>
