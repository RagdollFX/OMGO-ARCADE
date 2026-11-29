<!--
  Admin-Panel der Arcade: Cheats für Credits und alle Spiele (core/admin.js). Nur für Admin-Accounts sichtbar,
  geöffnet über den ADMIN-Knopf oder F9 – auch mitten im Spiel. Tastatureingaben im Panel erreichen das Spiel nicht.
-->
<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { games } from './games'
import { useArcadeStore } from '../../stores/arcade.js'
import { GLOBAL_ACTIONS, GAME_ACTIONS } from './core/admin.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  gameId: { type: String, default: null }, // laufendes Spiel: steht oben und ist aufgeklappt
})
const emit = defineEmits(['close'])

const arcade = useArcadeStore()
const inputs = reactive({})
const busy = ref(null)
const log = ref([])
const expanded = reactive({})

const sections = computed(() => {
  const list = games.filter((g) => GAME_ACTIONS[g.id]).map((g) => ({ id: g.id, title: g.title, actions: GAME_ACTIONS[g.id] }))
  const i = list.findIndex((s) => s.id === props.gameId)
  if (i > 0) list.unshift(...list.splice(i, 1))
  return list
})

watch(
  () => [props.open, props.gameId],
  ([open, id]) => {
    if (!open) return
    if (id) expanded[id] = true
    if (document.pointerLockElement) document.exitPointerLock() // Shooter: Maus wieder freigeben
  },
  { immediate: true },
)

const keyOf = (sectionId, action) => `${sectionId}:${action.id}`
function inputValue(sectionId, action) {
  const k = keyOf(sectionId, action)
  return inputs[k] ?? String(action.input.value)
}

// Gefährliche Aktionen (Fortschritt löschen): erst nach einem zweiten Klick innerhalb von 4 s
const armed = ref(null)
let armTimer = null
const blocked = (sectionId, action) => action.notWhileRunning && sectionId === props.gameId

function label(sectionId, action) {
  if (blocked(sectionId, action)) return `${action.label} (erst Spiel verlassen)`
  return armed.value === keyOf(sectionId, action) ? 'Wirklich? Nochmal klicken' : action.label
}

async function run(sectionId, action) {
  const k = keyOf(sectionId, action)
  if (busy.value || blocked(sectionId, action)) return
  clearTimeout(armTimer)
  if (action.danger && armed.value !== k) {
    armed.value = k
    armTimer = setTimeout(() => (armed.value = null), 4000)
    return
  }
  armed.value = null
  busy.value = k
  try {
    const msg = await action.run(action.input ? inputValue(sectionId, action) : undefined)
    log.value = [{ id: Date.now() + Math.random(), ok: true, text: `${action.label}: ${msg}` }, ...log.value].slice(0, 6)
  } catch (err) {
    console.error('[admin]', err)
    log.value = [{ id: Date.now() + Math.random(), ok: false, text: `${action.label}: Fehler – ${err.message}` }, ...log.value].slice(0, 6)
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="admin-fade">
      <div
        v-if="open"
        class="admin"
        role="dialog"
        aria-label="Admin-Panel"
        @keydown.stop="(e) => e.key === 'Escape' && emit('close')"
        @keyup.stop
        @keypress.stop
        @pointerdown.stop
        @wheel.stop
      >
        <header class="admin__head">
          <span class="admin__title">ADMIN</span>
          <span class="admin__credits">{{ arcade.credits.toLocaleString('de-DE') }} CREDITS</span>
          <button type="button" class="admin__close" aria-label="Admin-Panel schließen" title="Schließen (F9)" @click="emit('close')">
            <v-icon icon="mdi-close" size="16" />
          </button>
        </header>

        <div class="admin__body">
          <section class="admin__section">
            <h3 class="admin__h">ARCADE</h3>
            <div class="admin__actions">
              <template v-for="a in GLOBAL_ACTIONS" :key="a.id">
                <form v-if="a.input" class="admin__row" @submit.prevent="run('arcade', a)">
                  <input
                    class="admin__input"
                    inputmode="numeric"
                    :value="inputValue('arcade', a)"
                    :aria-label="a.label"
                    @input="inputs[keyOf('arcade', a)] = $event.target.value"
                  />
                  <button type="submit" class="admin__btn" :disabled="!!busy">{{ a.label }}</button>
                </form>
                <button v-else type="button" class="admin__btn" :title="a.hint" :disabled="!!busy" @click="run('arcade', a)">{{ a.label }}</button>
              </template>
            </div>
          </section>

          <section v-for="s in sections" :key="s.id" class="admin__section" :class="{ 'admin__section--current': s.id === gameId }">
            <button type="button" class="admin__h admin__h--toggle" :aria-expanded="!!expanded[s.id]" @click="expanded[s.id] = !expanded[s.id]">
              <v-icon :icon="expanded[s.id] ? 'mdi-chevron-down' : 'mdi-chevron-right'" size="14" />
              {{ s.title }}
              <span v-if="s.id === gameId" class="admin__live">LÄUFT</span>
            </button>
            <div v-if="expanded[s.id]" class="admin__actions">
              <template v-for="a in s.actions" :key="a.id">
                <form v-if="a.input" class="admin__row" @submit.prevent="run(s.id, a)">
                  <input
                    class="admin__input"
                    inputmode="numeric"
                    :value="inputValue(s.id, a)"
                    :aria-label="a.label"
                    @input="inputs[keyOf(s.id, a)] = $event.target.value"
                  />
                  <button type="submit" class="admin__btn" :disabled="!!busy">{{ a.label }}</button>
                </form>
                <button
                  v-else
                  type="button"
                  class="admin__btn"
                  :class="{ 'admin__btn--danger': a.danger, 'admin__btn--armed': armed === keyOf(s.id, a) }"
                  :title="a.hint"
                  :disabled="!!busy || blocked(s.id, a)"
                  @click="run(s.id, a)"
                >
                  {{ label(s.id, a) }}
                </button>
              </template>
            </div>
          </section>
        </div>

        <ul class="admin__log" aria-live="polite">
          <li v-for="e in log" :key="e.id" :class="{ 'admin__log--err': !e.ok }">{{ e.text }}</li>
        </ul>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.admin {
  position: fixed;
  top: 64px;
  right: 14px;
  z-index: 10000;
  display: flex;
  flex-direction: column;
  width: min(360px, calc(100vw - 28px));
  max-height: calc(100vh - 80px);
  border: 2px solid #ff3fa4;
  border-radius: 8px;
  background: rgba(10, 4, 20, 0.94);
  box-shadow: 0 0 18px rgba(255, 63, 164, 0.55);
  color: #f4ecff;
  font-family: 'Arcade Sans', sans-serif;
  font-size: 13px;
}

.admin__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(255, 63, 164, 0.4);
}

.admin__title {
  color: #ff3fa4;
  font-family: 'Press Start Compact', monospace;
  font-size: 11px;
  letter-spacing: 1px;
}

.admin__credits {
  flex: 1;
  color: #ffd84a;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.admin__close {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid currentColor;
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
}

.admin__body {
  overflow-y: auto;
  padding: 6px 12px 10px;
}

.admin__section {
  padding: 8px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.admin__section--current .admin__h {
  color: #ffd84a;
}

.admin__h {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin: 0 0 6px;
  padding: 0;
  border: none;
  background: none;
  color: #9ff0ff;
  font: inherit;
  font-family: 'Press Start Compact', monospace;
  font-size: 9px;
  letter-spacing: 1px;
  text-align: left;
}

.admin__h--toggle {
  cursor: pointer;
}

.admin__live {
  margin-left: auto;
  padding: 1px 5px;
  border-radius: 3px;
  background: #ffd84a;
  color: #140a24;
  font-size: 7px;
}

.admin__actions {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.admin__row {
  display: flex;
  gap: 5px;
}

.admin__input {
  flex: 0 0 110px;
  min-width: 0;
  padding: 5px 7px;
  border: 1px solid rgba(159, 240, 255, 0.45);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
}

.admin__input:focus-visible {
  border-color: #9ff0ff;
  outline: none;
}

.admin__btn {
  flex: 1;
  padding: 6px 9px;
  border: 1px solid rgba(255, 63, 164, 0.6);
  border-radius: 4px;
  background: rgba(255, 63, 164, 0.12);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.admin__btn:hover:not(:disabled) {
  background: rgba(255, 63, 164, 0.3);
}

.admin__btn:focus-visible {
  outline: 2px solid #ffd84a;
  outline-offset: 1px;
}

.admin__btn--danger {
  margin-top: 4px;
  border-color: rgba(255, 90, 90, 0.7);
  background: rgba(255, 60, 60, 0.1);
  color: #ffb0b0;
}

.admin__btn--danger:hover:not(:disabled) {
  background: rgba(255, 60, 60, 0.25);
}

.admin__btn--armed,
.admin__btn--armed:hover:not(:disabled) {
  background: #ff4a4a;
  color: #140a24;
}

.admin__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.admin__log {
  margin: 0;
  padding: 0 12px;
  list-style: none;
  font-size: 12px;
}

.admin__log:not(:empty) {
  padding: 8px 12px;
  border-top: 1px solid rgba(255, 63, 164, 0.4);
}

.admin__log li {
  color: #b6ff3a;
}

.admin__log li + li {
  opacity: 0.6;
}

.admin__log .admin__log--err {
  color: #ff6a6a;
}

.admin-fade-enter-active,
.admin-fade-leave-active {
  transition: opacity 0.15s, transform 0.15s;
}

.admin-fade-enter-from,
.admin-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .admin-fade-enter-active,
  .admin-fade-leave-active {
    transition: none;
  }
}
</style>
