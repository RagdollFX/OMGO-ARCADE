<script setup>
// OMGO-Arcade-Seite (index.html): Der Automat ist immer offen. "Schließen" führt zurück zur
// Spielauswahl. Einladungslinks (#warfare?lobby=CODE, #racing?lobby=CODE)
// öffnen direkt das Spiel.
import { onMounted, ref, shallowRef } from 'vue'
import { initAccount } from './core/account.js'

const invite = /^#(arena|warfare|racing)\?lobby=([A-Za-z0-9]{4,8})/.exec(window.location.hash)
const initialGame = ref(invite ? (invite[1] === 'racing' ? 'omgo-racing' : 'omgo-warfare') : null)
const launch = ref(invite ? { lobby: invite[2].toUpperCase() } : null)
const dialogKey = ref(0)
const ArcadeDialog = shallowRef(null)
const loadError = ref('')

onMounted(() => {
  Promise.all([initAccount(), import('./ArcadeDialog.vue')])
    .then(([, module]) => {
      ArcadeDialog.value = module.default
    })
    .catch((error) => {
      loadError.value = error instanceof Error ? error.message : String(error)
    })
})

function backToMenu() {
  initialGame.value = null
  launch.value = null
  if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search)
  dialogKey.value++
}
</script>

<template>
  <v-app class="arcade-standalone">
    <v-dialog
      :model-value="true"
      class="arcade-dialog"
      width="auto"
      max-width="none"
      persistent
      no-click-animation
    >
      <component
        :is="ArcadeDialog"
        v-if="ArcadeDialog"
        :key="dialogKey"
        :initial-game="initialGame"
        :launch="launch"
        @close="backToMenu"
      />
      <v-card v-else min-width="280" class="pa-6 text-center">
        <v-progress-circular v-if="!loadError" indeterminate color="primary" />
        <div v-if="!loadError" class="mt-3">OMGO Arcade wird geladen …</div>
        <v-alert v-else type="error" class="text-left">{{ loadError }}</v-alert>
      </v-card>
    </v-dialog>
  </v-app>
</template>

<style>
.arcade-standalone {
  background: #0a0414 !important;
}
</style>
