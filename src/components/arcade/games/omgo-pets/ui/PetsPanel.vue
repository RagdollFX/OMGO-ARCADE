<!--
  Haustier-Auswahl: freigeschaltete Tiere (je eigener Zustand mit Bedürfnissen und Look), aktives Tier wählen,
  umbenennen. Noch nicht freigeschaltete Tierarten erscheinen als Silhouette (aus der Pet Case).
  Es ist immer genau ein Tier aktiv (Desktop Pet und Hub); die übrigen ruhen und behalten ihren Zustand.
-->
<script setup>
import { ref, computed, watch } from 'vue'
import { usePetsStore } from '../meta/petStore.js'
import { AVAILABLE_SPECIES, petItemId } from '../shared/species.js'
import { RARITIES } from '../../../core/rarities.js'
import { bondLevel, moodOf, MOOD_LABELS } from '../shared/needs.js'
import { itemThumb } from '../client/thumbs.js'

const emit = defineEmits(['open', 'toast'])
const store = usePetsStore()
const name = ref(store.active?.name ?? '')
watch(() => store.activeId, () => (name.value = store.active?.name ?? ''))

const list = computed(() =>
  AVAILABLE_SPECIES.map((s) => {
    const pet = store.pets[s.id]
    const owned = store.ownsSpecies(s.id)
    return { s, pet, owned, active: store.activeId === s.id, mood: pet ? MOOD_LABELS[moodOf(pet)] : '', bond: pet ? bondLevel(pet.bond) : null }
  }),
)

function rename() {
  if (store.rename(store.activeId, name.value)) emit('toast', `Hallo ${name.value}!`)
}
function activate(id) {
  if (store.setActive(id)) emit('toast', `${store.active.name} ist jetzt dein Begleiter.`)
}
</script>

<template>
  <div>
    <div class="pets-rename">
      <v-text-field v-model="name" label="Name des aktiven Tiers" density="compact" hide-details maxlength="18" variant="outlined" @keydown.enter="rename" />
      <v-btn size="small" variant="tonal" :disabled="!name.trim() || name === store.active?.name" @click="rename">Umbenennen</v-btn>
    </div>

    <div class="p-grid pets-list">
      <div
        v-for="e in list"
        :key="e.s.id"
        class="p-item pets-card"
        :class="[`rarity-${e.s.rarity}`, { 'p-item--on': e.active, 'pets-card--locked': !e.owned }]"
      >
        <img v-if="e.owned" :src="itemThumb(petItemId(e.s.id))" alt="" />
        <div v-else class="pets-card__unknown"><img :src="itemThumb(petItemId(e.s.id))" alt="" /><span>?</span></div>
        <strong>{{ e.owned ? e.pet?.name || e.s.name : e.s.name }}</strong>
        <span class="p-muted">{{ e.s.name }}</span>
        <template v-if="e.owned && e.pet">
          <span class="pets-card__mood">{{ e.mood }} · {{ e.bond.name }}</span>
          <v-btn v-if="!e.active" size="x-small" color="primary" variant="tonal" @click="activate(e.s.id)">Begleiter</v-btn>
          <v-chip v-else size="x-small" color="primary">Aktiv</v-chip>
        </template>
        <template v-else>
          <span class="p-rarity">{{ RARITIES[e.s.rarity].name }}</span>
          <v-btn size="x-small" variant="text" @click="emit('open', 'shop')">Pet Case</v-btn>
        </template>
      </div>
    </div>
    <div class="p-muted pets-note">Weitere Tierarten (z. B. Pinguin) sind bereits vorgemerkt und erscheinen, sobald ihr Modell fertig ist.</div>
  </div>
</template>

<style scoped>
.pets-rename {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 12px;
}
.pets-list {
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
}
.pets-card {
  cursor: default;
  gap: 4px;
  padding: 8px;
}
.pets-card strong {
  font-size: 13px;
}
.pets-card__mood {
  font-size: 11px;
  color: var(--p-mint);
}
.pets-card__unknown {
  position: relative;
  width: 100%;
}
.pets-card__unknown img {
  filter: brightness(0) opacity(0.45);
}
.pets-card__unknown span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--p-pixel);
  font-size: 22px;
  color: var(--p-muted);
}
.pets-note {
  margin-top: 10px;
  font-size: 12px;
}
</style>
