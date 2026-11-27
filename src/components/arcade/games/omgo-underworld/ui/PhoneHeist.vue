<!--
  Handy · Überfall: Banküberfall planen – Voraussetzungen (Gang, Ruf, Abklingzeit, Einbruchsausrüstung),
  Crew aus 2–4 Kämpfern wählen (ein Fahrer in der Crew erleichtert die Flucht), Beuteanteile, Ablauf.
-->
<script setup>
import { computed, ref } from 'vue'
import { useUnderworldStore } from '../meta/store.js'
import { BANK, PHASE_TEXT } from '../shared/heists.js'
import { OP_ROLES } from '../shared/operations.js'
import { ROLES } from '../shared/crew.js'

const props = defineProps({
  engine: { type: Object, default: null },
  tick: { type: Number, default: 0 },
})
const emit = defineEmits(['changed', 'close'])
const store = useUnderworldStore()
const api = computed(() => props.engine?.heist ?? null)
const team = ref(new Set())
const check = computed(() => {
  void props.tick
  return api.value?.check() ?? { ok: false }
})
const active = computed(() => {
  void props.tick
  return api.value?.active ?? null
})
const fighters = computed(() => {
  void props.tick
  return (store.state.crew ?? []).filter(
    (m) => OP_ROLES.has(m.role) && m.status === 'ok' && !['op', 'heist'].includes(m.task.kind),
  )
})
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const shareOf = (m) => Math.round((BANK.share[m.role] ?? BANK.share.default) * 100)
function toggle(id) {
  const s = new Set(team.value)
  if (s.has(id)) s.delete(id)
  else if (s.size < BANK.crew[1]) s.add(id)
  team.value = s
}
function plan() {
  const res = api.value.plan([...team.value])
  emit('changed', res)
  if (res?.ok) emit('close')
}
</script>

<template>
  <div class="uw-row" style="border-color: var(--uw-red)">
    <i class="mdi mdi-bank" style="color: var(--uw-red)" />
    <div class="uw-row__grow">
      <b>{{ BANK.name }}</b>
      <small>
        Beute {{ money(BANK.loot[0]) }}–{{ money(BANK.loot[1]) }} in Säcken à $5.000 (je 3 kg –
        Platz in den Taschen schaffen!) · Ruf {{ BANK.rep }} · Abklingzeit {{ BANK.cooldown }} Tage
        · Einbruchsausrüstung aus dem Pfandhaus
      </small>
      <small>
        Ablauf: Halle mit der Waffe im Anschlag unter Kontrolle bringen (sonst steigt die Bedrohung
        bis zum Alarm), Tresor knacken (am Tresor E, dort bleiben), raus und die Polizei abhängen –
        dann wird geteilt.
      </small>
    </div>
  </div>

  <template v-if="active">
    <p>
      Läuft: <b>{{ PHASE_TEXT[active.phase] }}</b>
    </p>
  </template>
  <template v-else>
    <p v-if="!check.ok" style="color: var(--uw-red)">{{ check.error }}</p>
    <div class="uw-label">
      Crew ({{ team.size }}/{{ BANK.crew[1] }}, mindestens {{ BANK.crew[0] }})
    </div>
    <p v-if="!fighters.length">Keine freien Kämpfer (Enforcer, Hitmen, Lieutenants, Fahrer).</p>
    <div class="uw-tabs">
      <button
        v-for="m in fighters"
        :key="m.id"
        class="uw-btn uw-btn--small"
        :class="{ 'uw-tab--on': team.has(m.id) }"
        @click="toggle(m.id)"
      >
        {{ m.name }} ({{ ROLES[m.role].name }}, {{ shareOf(m) }} %)
      </button>
    </div>
    <button
      class="uw-btn uw-btn--primary"
      :disabled="!check.ok || team.size < BANK.crew[0]"
      @click="plan"
    >
      <i class="mdi mdi-bank" />Überfall starten
    </button>
  </template>
</template>
