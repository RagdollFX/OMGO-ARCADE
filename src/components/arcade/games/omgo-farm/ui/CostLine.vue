<!-- Kostenanzeige (Taler, Holz, Stein) – fehlende Mengen werden rot markiert. -->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { countItem } from '../shared/inventory.js'

const props = defineProps({ cost: { type: Object, required: true } })
const store = useFarmStore()
const parts = computed(() => {
  store.rev
  const st = store.state
  const out = []
  if (props.cost.coins)
    out.push({ k: 'coins', n: props.cost.coins, ok: st.coins >= props.cost.coins })
  if (props.cost.wood)
    out.push({
      k: 'wood',
      n: props.cost.wood,
      ok: countItem(st.inventory, 'wood') >= props.cost.wood,
      icon: store.iconOf('item:wood'),
    })
  if (props.cost.stone)
    out.push({
      k: 'stone',
      n: props.cost.stone,
      ok: countItem(st.inventory, 'stone') >= props.cost.stone,
      icon: store.iconOf('item:stone'),
    })
  return out
})
</script>

<template>
  <div class="cost">
    <span v-for="p in parts" :key="p.k" class="cost__part" :class="{ 'cost__part--miss': !p.ok }">
      <span v-if="p.k === 'coins'" class="f-coin"><i />{{ p.n.toLocaleString('de-DE') }}</span>
      <template v-else
        ><img v-if="p.icon" :src="p.icon" alt="" />{{ p.n }}
        {{ p.k === 'wood' ? 'Holz' : 'Stein' }}</template
      >
    </span>
  </div>
</template>

<style scoped>
.cost {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
  font-size: 12px;
  font-weight: 700;
}
.cost__part {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.cost__part img {
  width: 18px;
  height: 18px;
}
.cost__part--miss,
.cost__part--miss .f-coin {
  color: var(--f-red);
}
</style>
