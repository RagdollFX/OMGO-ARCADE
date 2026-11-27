<!--
  Freunde auswählen (unten eingeblendetes Blatt): neue Gruppe, Mitglieder hinzufügen, Freunde zum Anruf holen.
  exclude: IDs, die nicht angeboten werden. withName: zusätzlich ein Feld für den Gruppennamen.
-->
<script setup>
import { ref, computed } from 'vue'
import Avatar from './Avatar.vue'
import { social, MAX_GROUP } from '../../core/social.js'

const props = defineProps({
  title: { type: String, required: true },
  confirm: { type: String, default: 'OK' },
  exclude: { type: Array, default: () => [] },
  max: { type: Number, default: MAX_GROUP - 1 },
  withName: { type: Boolean, default: false },
  onlineFirst: { type: Boolean, default: true },
})
const emit = defineEmits(['done', 'close'])

const picked = ref([])
const name = ref('')
const filter = ref('')

const list = computed(() =>
  social.friends
    .filter((f) => !props.exclude.includes(f.id))
    .filter((f) => f.username.toLowerCase().includes(filter.value.trim().toLowerCase()))
    .sort((a, b) => (props.onlineFirst ? Number(b.online) - Number(a.online) : 0) || a.username.localeCompare(b.username)),
)

function toggle(id) {
  const i = picked.value.indexOf(id)
  if (i > -1) picked.value.splice(i, 1)
  else if (picked.value.length < props.max) picked.value.push(id)
}

function done() {
  if (picked.value.length) emit('done', [...picked.value], name.value.trim())
}
</script>

<template>
  <div class="sheet-wrap" @click.self="emit('close')">
    <div class="sheet sheet--tall">
      <div class="sheet__head">
        <span class="sheet__title">{{ title }}</span>
        <span class="sheet__hint">{{ picked.length }}/{{ max }}</span>
      </div>
      <input v-if="withName" v-model="name" class="field" maxlength="32" placeholder="Gruppenname (optional)" />
      <input v-model="filter" class="field field--search" maxlength="16" placeholder="Freunde suchen …" />
      <div class="pick">
        <p v-if="!list.length" class="pick__empty">Keine passenden Freunde.</p>
        <button
          v-for="f in list"
          :key="f.id"
          type="button"
          class="pick__row"
          :class="{ 'pick__row--on': picked.includes(f.id) }"
          :aria-pressed="picked.includes(f.id)"
          @click="toggle(f.id)"
        >
          <Avatar :name="f.username" :size="34" :status="f.online ? (f.presence?.game ? 'game' : 'online') : 'offline'" />
          <span class="pick__name">{{ f.username }}</span>
          <span class="pick__check"><v-icon v-if="picked.includes(f.id)" icon="mdi-check-bold" size="14" /></span>
        </button>
      </div>
      <button type="button" class="btn btn--primary btn--block" :disabled="!picked.length" @click="done">{{ confirm }}</button>
    </div>
  </div>
</template>
