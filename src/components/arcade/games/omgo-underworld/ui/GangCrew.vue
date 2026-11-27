<!--
  Gang-Menü · Leute: Mitglieder mit Attributen (Stufe, Kampf, Effizienz, Loyalität, Moral, Gesundheit, Gehalt,
  Ausrüstung, Aufgabe) – auswählen, dann Aufgabe/Gebiet zuweisen, ausrüsten, befördern, entlassen. Darunter die
  Bewerber des Tages. Alles mit Schaltflächen (Controller-tauglich, keine Auswahllisten).
-->
<script setup>
import { computed, ref } from 'vue'
import { TASK_NAMES, TERRITORY_TASKS } from '../shared/crew.js'

const props = defineProps({
  api: { type: Object, required: true },
  info: { type: Object, required: true },
})
const emit = defineEmits(['changed'])
const sel = ref(null)
const terrIdx = ref(0)
const member = computed(() => props.info.crew.find((m) => m.id === sel.value) ?? null)
const territories = computed(() => {
  void props.info
  return props.api.territories()
})
// sinnvolle Gebiete zuerst: eigene, dann Grenzgebiete, dann Heimat
const terrList = computed(() =>
  [...territories.value].sort(
    (a, b) =>
      (b.owner === 'player') - (a.owner === 'player') || b.border - a.border || b.mine - a.mine,
  ),
)
const terr = computed(() => terrList.value[terrIdx.value % terrList.value.length])
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
const statusText = { ok: '', injured: 'verletzt', jailed: 'U-Haft' }

function pick(m) {
  sel.value = sel.value === m.id ? null : m.id
  const cur = terrList.value.findIndex((t) => t.id === m.task.territory)
  terrIdx.value = cur >= 0 ? cur : 0
}
function assign(kind, property = null) {
  emit(
    'changed',
    props.api.assign(
      member.value.id,
      kind,
      TERRITORY_TASKS.has(kind) ? terr.value.id : null,
      property,
    ),
  )
}
const cycle = (d) =>
  (terrIdx.value = (terrIdx.value + d + terrList.value.length) % terrList.value.length)
</script>

<template>
  <div class="uw-label">
    Mitglieder ({{ info.crew.length }}/{{ info.capacity }}) · Löhne
    {{ money(info.summary.payroll) }} pro Tag
  </div>
  <p v-if="!info.crew.length">Noch niemand dabei – unten warten Bewerber.</p>
  <div v-for="m in info.crew" :key="m.id">
    <button class="uw-row uw-row--btn" :class="{ 'uw-row--sel': sel === m.id }" @click="pick(m)">
      <i class="mdi" :class="m.roleIcon" />
      <div class="uw-row__grow">
        <b>{{ m.name }}</b> · {{ m.roleName }} · Stufe {{ m.level }}
        <small>
          Kampf {{ m.combat }} · Effizienz {{ m.efficiency }} · Loyalität
          {{ Math.round(m.loyalty) }} · Moral {{ Math.round(m.morale) }} · HP
          {{ Math.round(m.health) }} · {{ money(m.salary) }}/Tag
          {{ m.gear ? `· ${info.gear[m.gear].name}` : '' }}{{ m.vest ? ' + Weste' : '' }}
        </small>
      </div>
      <span class="uw-quality" :style="{ color: m.status === 'ok' ? '' : 'var(--uw-red)' }">
        {{ statusText[m.status] || m.taskName }}{{ m.territoryName ? ` · ${m.territoryName}` : '' }}
      </span>
    </button>
    <div v-if="sel === m.id" class="uw-detail">
      <div class="uw-tabs">
        <span class="uw-label">Gebiet</span>
        <button class="uw-btn uw-btn--small" @click="cycle(-1)">◀</button>
        <b :style="{ color: terr.ownerInfo.color }">{{ terr.name }}</b>
        <small>{{ terr.ownerInfo.name }} · dein Einfluss {{ terr.mine }}</small>
        <button class="uw-btn uw-btn--small" @click="cycle(1)">▶</button>
      </div>
      <div class="uw-tabs">
        <button
          v-for="k in m.tasks"
          :key="k"
          class="uw-btn uw-btn--small"
          :class="{
            'uw-tab--on': m.task.kind === k && (!m.task.territory || m.task.territory === terr.id),
          }"
          :disabled="m.status !== 'ok' && k !== 'idle'"
          @click="assign(k)"
        >
          {{ TASK_NAMES[k] }}{{ TERRITORY_TASKS.has(k) ? ' hier' : '' }}
        </button>
      </div>
      <!-- Producer: Mischstation im Apartment oder eine eigene Produktionsstätte -->
      <div v-if="m.role === 'producer' && info.facilities.length" class="uw-tabs">
        <span class="uw-label">Produziert in</span>
        <button
          v-for="f in info.facilities"
          :key="f.id"
          class="uw-btn uw-btn--small"
          :class="{ 'uw-tab--on': m.task.kind === 'produce' && m.task.property === f.id }"
          :disabled="m.status !== 'ok'"
          @click="assign('produce', f.id)"
        >
          {{ f.name }} ({{ f.workers }}/{{ f.staff }})
        </button>
      </div>
      <div class="uw-tabs">
        <button
          v-for="g in ['pistol', 'shotgun', 'smg', 'vest']"
          :key="g"
          class="uw-btn uw-btn--small"
          :disabled="g === 'vest' ? m.vest : m.gear === g"
          @click="emit('changed', api.equip(m.id, g))"
        >
          {{ info.gear[g].name }} {{ money(info.gear[g].price) }}
        </button>
        <button
          class="uw-btn uw-btn--small"
          :disabled="!m.canPromote"
          @click="emit('changed', api.promote(m.id))"
        >
          Zum Lieutenant
        </button>
        <button
          class="uw-btn uw-btn--small"
          @click="(emit('changed', api.fire(m.id)), (sel = null))"
        >
          Entlassen
        </button>
      </div>
    </div>
  </div>

  <div class="uw-label">Bewerber heute</div>
  <p v-if="!info.candidates.length">Heute niemand mehr – morgen kommen neue.</p>
  <div v-for="c in info.candidates" :key="c.id" class="uw-row">
    <i class="mdi" :class="c.roleIcon" />
    <div class="uw-row__grow">
      <b>{{ c.name }}</b> · {{ c.roleName }}
      <small>
        Kampf {{ c.combat }} · Effizienz {{ c.efficiency }} · Loyalität {{ c.loyalty }} ·
        {{ money(c.salary) }}/Tag · Handgeld
        {{ money(c.fee) }}
      </small>
      <small>{{ c.desc }}</small>
    </div>
    <button
      class="uw-btn uw-btn--small"
      :disabled="info.crew.length >= info.capacity"
      @click="emit('changed', api.hire(c.id))"
    >
      Einstellen
    </button>
  </div>
</template>
