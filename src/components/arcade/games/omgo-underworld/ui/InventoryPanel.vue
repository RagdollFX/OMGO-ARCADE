<!--
  Inventar (I / Tab / Steuerkreuz unten): getragene Gegenstände mit Gewicht und Qualität (wegwerfen möglich),
  Waffen mit Magazin/Vorrat (ausrüsten), Schutzweste, Ruf. Illegales ist markiert (geht bei Festnahme verloren).
-->
<script setup>
import { computed, ref } from 'vue'
import { WEAPONS } from '../shared/weapons.js'
import { isIllegal } from '../shared/items.js'

const props = defineProps({ engine: { type: Object, default: null } })
const emit = defineEmits(['close'])
const tick = ref(0)
const msg = ref('')
const api = computed(() => props.engine?.crime ?? null)
const inv = computed(() => {
  void tick.value
  return api.value?.inventory() ?? null
})

function drop(s) {
  const res = api.value?.drop(s.id, s.q ?? null)
  msg.value = res?.ok ? `${s.name} weggeworfen.` : (res?.error ?? '')
  tick.value++
}
function equip(id) {
  api.value?.equip(id)
  tick.value++
}
const ammoText = (id, inv) => {
  const w = WEAPONS[id]
  if (w.kind !== 'gun') return 'Nahkampf'
  return `${inv.mag[id] ?? 0} / ${inv.ammo[w.ammo] ?? 0} Schuss`
}
</script>

<template>
  <div v-if="inv" class="uw-panel uw-modal uw-confirm uw-modal--wide">
    <div class="uw-logo__small"><i class="mdi mdi-bag-personal" /> INVENTAR</div>
    <div class="uw-bar">
      <i class="mdi mdi-weight-kilogram" style="color: var(--uw-cyan)" />
      <div class="uw-bar__track">
        <div
          class="uw-bar__fill"
          :style="{ width: `${(inv.weight / inv.carry) * 100}%`, background: 'var(--uw-cyan)' }"
        />
      </div>
    </div>
    <p>
      {{ inv.weight.toFixed(1) }} / {{ inv.carry }} kg · Ruf {{ inv.rep }} · Weste
      {{ Math.round(inv.armor) }} %
    </p>

    <div class="uw-label">Waffen</div>
    <div class="uw-grid2">
      <div v-for="id in inv.weapons" :key="id" class="uw-row">
        <i class="mdi" :class="WEAPONS[id].icon" />
        <div class="uw-row__grow">
          {{ WEAPONS[id].name }}
          <small>{{ ammoText(id, inv) }}</small>
        </div>
        <button class="uw-btn uw-btn--small" :disabled="inv.current === id" @click="equip(id)">
          {{ inv.current === id ? 'In der Hand' : 'Nehmen' }}
        </button>
      </div>
    </div>

    <div class="uw-label">Taschen</div>
    <p v-if="!inv.items.length">Leer.</p>
    <div v-for="s in inv.items" :key="s.key" class="uw-row">
      <i class="mdi" :class="s.icon" :style="s.color ? { color: s.color } : null" />
      <div class="uw-row__grow">
        {{ s.n }}× {{ s.name }}
        <span v-if="s.q != null" class="uw-quality">Q {{ Math.round(s.q * 100) }} %</span>
        <small>
          {{ (s.weight * s.n).toFixed(1) }} kg<span
            v-if="isIllegal(s.id)"
            style="color: var(--uw-red)"
          >
            · illegal</span
          >
        </small>
      </div>
      <button class="uw-btn uw-btn--small" @click="drop(s)">Wegwerfen</button>
    </div>

    <p v-if="msg" style="color: var(--uw-text)">{{ msg }}</p>
    <button class="uw-btn uw-btn--primary" @click="emit('close')">
      <i class="mdi mdi-close" />Schließen
    </button>
  </div>
</template>
