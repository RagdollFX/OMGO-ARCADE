<!-- Marktstand: Auftragsbrett, Saatgut, Tiere, Dekorationen, Werkzeug-Upgrades und Verkauf. Bezahlt wird in Farm-Talern. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { ITEMS, CATEGORY_NAMES } from '../shared/items.js'
import { SHOP_TABS, SHOP_ITEMS, TOOL_UPGRADES, isAvailable, canPay } from '../shared/economy.js'
import { ANIMALS, homesWithRoom, suggestName } from '../shared/animals.js'
import { countItem } from '../shared/inventory.js'
import CostLine from './CostLine.vue'
import OrdersBoard from './OrdersBoard.vue'
import { canDeliver } from '../shared/orders.js'

const props = defineProps({ tab: { type: String, default: 'orders' } })
const store = useFarmStore()
const tab = ref(props.tab)
watch(
  () => props.tab,
  (t) => (tab.value = t),
)

const st = computed(() => {
  store.rev
  return store.state
})
const icon = (id) => store.iconOf(ITEMS[id]?.icon)
const readyOrders = computed(
  () => (st.value.orders?.slots ?? []).filter((o) => canDeliver(st.value, o)).length,
)

const offers = computed(() =>
  (SHOP_ITEMS[tab.value] ?? []).map((e) => ({
    ...ITEMS[e.id],
    available: isAvailable(st.value, e),
    minLevel: e.minLevel,
    owned: countItem(st.value.inventory, e.id),
  })),
)

// ---------- Tiere ----------
const names = ref(
  Object.fromEntries(Object.keys(ANIMALS).map((k) => [k, suggestName(store.state, k)])),
)
const animalOffers = computed(() =>
  Object.values(ANIMALS).map((a) => {
    const homes = homesWithRoom(st.value, a.id)
    return {
      ...a,
      homes: homes.length,
      icon: store.iconOf(a.id === 'chicken' ? 'animal:chicken:0' : `animal:${a.id}`),
      owned: st.value.animals.filter((x) => x.kind === a.id).length,
    }
  }),
)
function adopt(kind) {
  const res = store.adopt(kind, names.value[kind])
  if (res.ok) names.value[kind] = suggestName(st.value, kind)
}

// ---------- Werkzeuge ----------
const tools = computed(() =>
  Object.entries(TOOL_UPGRADES).map(([id, u]) => {
    const lvl = st.value.tools[id]
    const cost = u.levels[lvl] ?? null
    return {
      id,
      name: u.name,
      lvl,
      max: u.levels.length,
      cost,
      info: u.info,
      can: cost ? canPay(st.value, cost) : false,
      icon: store.iconOf(ITEMS[id].icon),
    }
  }),
)

// ---------- Verkaufen ----------
const sellable = computed(() =>
  st.value.inventory.slots
    .map((s, i) =>
      s && ITEMS[s.id]?.sell && ITEMS[s.id].cat !== 'tool'
        ? { ...s, index: i, def: ITEMS[s.id] }
        : null,
    )
    .filter(Boolean),
)
const produceValue = computed(() =>
  sellable.value
    .filter((s) => ['produce', 'animal', 'forage', 'artisan'].includes(s.def.cat))
    .reduce((sum, s) => sum + s.def.sell * s.n, 0),
)
</script>

<template>
  <div class="shop">
    <div class="f-tabs">
      <button
        v-for="t in SHOP_TABS"
        :key="t.id"
        type="button"
        class="f-tab"
        :class="{ 'f-tab--on': tab === t.id }"
        @click="tab = t.id"
      >
        <v-icon size="16">{{ t.icon }}</v-icon
        >{{ t.name }}
        <i v-if="t.id === 'orders' && readyOrders" class="shop__dot">{{ readyOrders }}</i>
      </button>
    </div>
    <div class="shop__body">
      <OrdersBoard v-if="tab === 'orders'" />

      <!-- Saatgut & Deko -->
      <div v-else-if="tab === 'seeds' || tab === 'decor'" class="f-grid">
        <div
          v-for="o in offers"
          :key="o.id"
          class="f-offer"
          :class="{ 'f-offer--locked': !o.available }"
        >
          <img v-if="icon(o.id)" :src="icon(o.id)" alt="" />
          <div class="f-offer__info">
            <div class="f-offer__name">{{ o.name }}</div>
            <div class="f-offer__desc">
              {{ o.available ? o.desc : `Ab Farm-Level ${o.minLevel} im Angebot` }}
            </div>
            <div class="shop__row">
              <span class="f-coin"><i />{{ o.price }}</span>
              <span v-if="o.owned" class="f-chip">{{ o.owned }} im Inventar</span>
            </div>
          </div>
          <div class="shop__buy">
            <button
              type="button"
              class="f-btn f-btn--small f-btn--primary"
              :disabled="!o.available || st.coins < o.price"
              @click="store.buy(o.id, 1)"
            >
              1×
            </button>
            <button
              type="button"
              class="f-btn f-btn--small"
              :disabled="!o.available || st.coins < o.price * 5"
              @click="store.buy(o.id, 5)"
            >
              5×
            </button>
          </div>
        </div>
      </div>

      <!-- Tiere -->
      <div v-else-if="tab === 'animals'" class="f-grid shop__animals">
        <div
          v-for="a in animalOffers"
          :key="a.id"
          class="f-offer"
          :class="{ 'f-offer--locked': !a.homes }"
        >
          <img v-if="a.icon" :src="a.icon" alt="" />
          <div class="f-offer__info">
            <div class="f-offer__name">
              {{ a.name }} <span v-if="a.owned" class="f-chip">{{ a.owned }} auf der Farm</span>
            </div>
            <div class="f-offer__desc">
              {{
                a.homes
                  ? `Gibt ${ITEMS[a.product].name}${a.every > 1 ? ' alle 2 Tage' : ' jeden Tag'}, wenn du es fütterst.`
                  : `Braucht ${a.home === 'coop' ? 'einen Hühnerstall' : 'eine Scheune'} mit freiem Platz (Bauen).`
              }}
            </div>
            <div class="shop__row">
              <input
                v-model="names[a.id]"
                class="f-input shop__name"
                maxlength="16"
                :disabled="!a.homes"
                aria-label="Name"
              />
              <span class="f-coin"><i />{{ a.price }}</span>
            </div>
          </div>
          <button
            type="button"
            class="f-btn f-btn--small f-btn--primary"
            :disabled="!a.homes || st.coins < a.price"
            @click="adopt(a.id)"
          >
            Kaufen
          </button>
        </div>
      </div>

      <!-- Werkzeuge -->
      <div v-else-if="tab === 'tools'" class="f-grid">
        <div v-for="t in tools" :key="t.id" class="f-offer">
          <img v-if="t.icon" :src="t.icon" alt="" />
          <div class="f-offer__info">
            <div class="f-offer__name">
              {{ t.name }} <span class="f-chip">Stufe {{ t.lvl }}/{{ t.max }}</span>
            </div>
            <div class="f-offer__desc">
              Jetzt: {{ t.info[t.lvl - 1]
              }}<template v-if="t.cost"><br />Nächste Stufe: {{ t.info[t.lvl] }}</template>
            </div>
            <CostLine v-if="t.cost" :cost="t.cost" />
          </div>
          <button
            v-if="t.cost"
            type="button"
            class="f-btn f-btn--small f-btn--gold"
            :disabled="!t.can"
            @click="store.upgrade(t.id)"
          >
            Verbessern
          </button>
          <span v-else class="f-chip">Max</span>
        </div>
      </div>

      <!-- Verkaufen -->
      <div v-else-if="tab === 'sell'">
        <div class="shop__sellall">
          <span
            >Ernte, Tierprodukte &amp; Fundstücke:
            <span class="f-coin"><i />{{ produceValue }}</span></span
          >
          <button
            type="button"
            class="f-btn f-btn--gold"
            :disabled="!produceValue"
            @click="store.sellAll()"
          >
            Alles verkaufen
          </button>
        </div>
        <p v-if="!sellable.length" class="f-muted">
          Nichts zu verkaufen. Ernte etwas oder sammle Tierprodukte!
        </p>
        <div class="f-grid">
          <div v-for="s in sellable" :key="s.index" class="f-offer">
            <img v-if="icon(s.id)" :src="icon(s.id)" alt="" />
            <div class="f-offer__info">
              <div class="f-offer__name">
                {{ s.def.name }} <span class="f-chip">×{{ s.n }}</span>
              </div>
              <div class="f-offer__desc">
                {{ CATEGORY_NAMES[s.def.cat] }} · je
                <span class="f-coin"><i />{{ s.def.sell }}</span>
              </div>
            </div>
            <div class="shop__buy">
              <button type="button" class="f-btn f-btn--small" @click="store.sell(s.index, 1)">
                1
              </button>
              <button
                type="button"
                class="f-btn f-btn--small f-btn--gold"
                @click="store.sell(s.index)"
              >
                Alle
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.shop {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.shop__body {
  padding: 12px 16px 16px;
  background: var(--f-panel-2);
  min-height: 260px;
}
.shop__row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}
.shop__buy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.shop__name {
  min-height: 26px;
  max-width: 120px;
  font-size: 12px;
}
.shop__dot {
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  border: 1px solid #67482d;
  background: #9fd27f;
  color: #2c3f22;
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
  line-height: 14px;
  text-align: center;
}
.shop__sellall {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #fff3da;
  border: 1px solid var(--f-line);
  font-weight: 700;
}
</style>
