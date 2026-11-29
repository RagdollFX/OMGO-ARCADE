<!-- Auftragsbrett am Marktstand: Kundenwünsche erfüllen für Taler, XP und Arcade-Credits (Tageslimit). -->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { ITEMS } from '../shared/items.js'
import { countItem } from '../shared/inventory.js'
import { CUSTOMER_BY_ID, canDeliver } from '../shared/orders.js'
import { CREDITS, GAME_ID, TIME } from '../shared/config.js'
import { dateKey } from '../shared/goals.js'

const store = useFarmStore()

const clockOf = (minute) => {
  const t = minute % (24 * 60)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`
}

const slots = computed(() => {
  store.rev
  const s = store.state
  return (s.orders?.slots ?? []).map((o, k) => {
    if (!o.items) {
      // Wartezeit als Uhrzeit: Während das Menü offen ist, steht die Zeit still
      const minute = o.wait - s.day * 24 * 60
      const when =
        minute <= s.time
          ? 'gleich'
          : minute >= TIME.dayEnd
            ? 'morgen früh'
            : `gegen ${clockOf(minute)} Uhr`
      return { k, waiting: true, when }
    }
    const c = CUSTOMER_BY_ID[o.who]
    return {
      k,
      ...o,
      name: c?.name ?? 'Kunde',
      icon: c?.icon ?? 'mdi-account',
      say: c?.say ?? '',
      ready: canDeliver(s, o),
      rows: o.items.map(([id, n]) => {
        const have = countItem(s.inventory, id)
        return { id, n, have, ok: have >= n, name: ITEMS[id]?.name ?? id }
      }),
    }
  })
})
const creditsToday = computed(() => {
  store.rev
  const st = store.arcade.gameStats(GAME_ID)
  return st.creditsDay === dateKey() ? (st.creditsToday ?? 0) : 0
})
const capped = computed(() => creditsToday.value >= CREDITS.dailyCap)
const icon = (id) => store.iconOf(ITEMS[id]?.icon)
</script>

<template>
  <div class="orders">
    <p class="orders__intro">
      Kunden aus dem Dorf zahlen für ihre Wünsche <strong>deutlich mehr</strong> als der
      Direktverkauf – dazu gibt es XP und Arcade-Credits.
      <span class="f-chip" :class="{ 'orders__cap--full': capped }"
        ><v-icon size="12">mdi-hexagon-multiple-outline</v-icon>heute {{ creditsToday }} /
        {{ CREDITS.dailyCap }}</span
      >
    </p>
    <div class="orders__grid">
      <template v-for="o in slots" :key="o.waiting ? `w${o.k}` : o.id">
        <div v-if="o.waiting" class="order order--wait">
          <v-icon size="30" color="#b39b76">mdi-account-clock-outline</v-icon>
          <div class="order__wait-text">Ein neuer Kunde kommt {{ o.when }}.</div>
        </div>
        <div v-else class="order" :class="{ 'order--ready': o.ready }">
          <header class="order__head">
            <v-icon size="22" color="#7d5834">{{ o.icon }}</v-icon>
            <div class="order__who">
              <strong>{{ o.name }}</strong>
              <span class="f-muted">„{{ o.say }}“</span>
            </div>
            <button
              type="button"
              class="order__trash"
              title="Auftrag ablehnen"
              aria-label="Auftrag ablehnen"
              @click="store.discard(o.k)"
            >
              <v-icon size="16">mdi-trash-can-outline</v-icon>
            </button>
          </header>
          <ul class="order__items">
            <li
              v-for="r in o.rows"
              :key="r.id"
              :class="{ 'order__item--ok': r.ok }"
              :title="r.name"
            >
              <img v-if="icon(r.id)" :src="icon(r.id)" :alt="r.name" />
              <span class="order__count">{{ Math.min(r.have, r.n) }}/{{ r.n }}</span>
              <v-icon v-if="r.ok" size="13" color="#4f8a4d" class="order__check"
                >mdi-check-bold</v-icon
              >
            </li>
          </ul>
          <div class="order__reward">
            <span class="f-coin"><i />{{ o.coins }}</span>
            <span class="order__xp"><v-icon size="14">mdi-star-four-points</v-icon>{{ o.xp }}</span>
            <span class="order__credits" :class="{ 'order__credits--off': capped }"
              ><v-icon size="13">mdi-hexagon-multiple-outline</v-icon>{{ o.credits }}</span
            >
          </div>
          <button
            type="button"
            class="f-btn f-btn--small f-btn--primary order__go"
            :disabled="!o.ready"
            @click="store.deliver(o.k)"
          >
            <v-icon size="16">mdi-truck-delivery-outline</v-icon>
            {{ o.ready ? 'Liefern' : 'Es fehlen noch Waren' }}
          </button>
        </div>
      </template>
    </div>
    <p v-if="capped" class="f-muted orders__note">
      Das Credit-Limit für heute ist erreicht – Aufträge zahlen weiterhin Taler und XP.
    </p>
  </div>
</template>

<style scoped>
.orders__intro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--f-muted);
}
.orders__intro .f-chip {
  margin-left: auto;
  color: #6b5a98;
}
.orders__cap--full {
  opacity: 0.6;
}
.orders__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr));
  gap: 10px;
}
.order {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  background: #fff8e6;
  border: 1px solid var(--f-line);
  box-shadow: 0 2px #c6ad83;
}
/* Pinnnadel */
.order::before {
  content: '';
  position: absolute;
  top: -5px;
  left: 50%;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  background: #c4553f;
  border: 1px solid #6e2c20;
  box-shadow: inset -2px -2px #8d3526;
}
.order--ready {
  background: #f1f8e3;
  border-color: #86b26c;
  box-shadow:
    0 2px #8fb276,
    0 0 0 2px rgb(111 174 85 / 25%);
}
.order--wait {
  align-items: center;
  justify-content: center;
  min-height: 150px;
  background: transparent;
  border: 2px dashed #c7ae86;
  box-shadow: none;
  text-align: center;
}
.order--wait::before {
  display: none;
}
.order__wait-text {
  font-size: 12px;
  color: var(--f-muted);
}
.order__head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.order__who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-size: 13px;
  line-height: 1.25;
}
.order__who .f-muted {
  font-size: 11px;
  font-style: italic;
}
.order__trash {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid transparent;
  background: none;
  color: #8f7756;
  cursor: pointer;
}
.order__trash:hover {
  border-color: var(--f-line);
  color: var(--f-red);
}
.order__items {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.order__items li {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 56px;
  padding: 4px 2px 3px;
  background: #f4e4c4;
  border: 1px solid var(--f-line);
}
.order__items li.order__item--ok {
  background: #e4f0d2;
  border-color: #9cc383;
}
.order__items img {
  width: 36px;
  height: 36px;
}
.order__count {
  font-size: 11px;
  font-weight: 800;
}
.order__check {
  position: absolute;
  top: 1px;
  right: 2px;
}
.order__reward {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  font-weight: 800;
}
.order__xp {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #3f7d8c;
}
.order__credits {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #7a6aa8;
}
.order__credits--off {
  opacity: 0.45;
  text-decoration: line-through;
}
.order__go {
  margin-top: auto;
}
.orders__note {
  margin: 10px 0 0;
  font-size: 12px;
}
</style>
