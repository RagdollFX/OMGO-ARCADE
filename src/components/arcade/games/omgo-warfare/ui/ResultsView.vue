<!-- Ergebnisbildschirm: Platzierung, K/D, Trefferquote, verdiente Credits, Statistik aller Spieler. -->
<script setup>
import { computed, onMounted } from 'vue'
import { getAudio } from '../client/audio.js'

const props = defineProps({
  results: { type: Object, required: true }, // { list, me, reward, localId }
  mode: { type: String, default: 'solo' },
})
const emit = defineEmits(['next'])

const me = computed(() => props.results.me)
const reward = computed(() => props.results.reward ?? { total: 0, items: [] })
const placeText = computed(() => (me.value ? `${me.value.place}.` : '–'))
const hex = (n) => `#${(n ?? 0xffffff).toString(16).padStart(6, '0')}`

onMounted(() => {
  if (me.value?.place === 1) getAudio().play('reveal', null, 1, 3)
})
</script>

<template>
  <div class="a-screen results">
    <div class="results__hero">
      <div class="results__place a-title" :class="{ 'results__place--win': me?.place === 1 }">
        {{ me?.place === 1 ? 'SIEG!' : `PLATZ ${placeText}` }}
      </div>
      <div class="results__sub">von {{ results.list.length }} Spielern · Free-for-All</div>
    </div>

    <div class="results__grid">
      <div class="a-panel results__mine">
        <div class="results__stat"><b>{{ me?.kills ?? 0 }}</b><span>Kills</span></div>
        <div class="results__stat"><b>{{ me?.deaths ?? 0 }}</b><span>Tode</span></div>
        <div class="results__stat"><b>{{ me?.kd ?? 0 }}</b><span>K/D</span></div>
        <div class="results__stat"><b>{{ me?.accuracy ?? 0 }} %</b><span>Trefferquote</span></div>
        <div class="results__stat"><b>{{ me?.headshots ?? 0 }}</b><span>Headshots</span></div>
        <div class="results__stat"><b>{{ me?.damage ?? 0 }}</b><span>Schaden</span></div>
        <div class="results__stat"><b>{{ me?.bestStreak ?? 0 }}</b><span>Beste Serie</span></div>
        <div class="results__stat"><b>{{ me?.shots ?? 0 }}</b><span>Schüsse</span></div>
      </div>

      <div class="a-panel results__credits">
        <div class="a-label">Verdiente Credits</div>
        <div class="results__total"><img class="a-coin" src="./art/sprites/credit.png" width="24" height="20" alt="" />+{{ reward.total }}</div>
        <ul>
          <li v-for="(i, n) in reward.items" :key="n">
            <span>{{ i.label }}</span><b v-if="i.amount">+{{ i.amount }}</b>
          </li>
          <li v-if="!reward.items.length"><span>Keine Credits (Match nicht abgeschlossen)</span></li>
        </ul>
        <div v-if="mode === 'multiplayer'" class="results__note">Vom Server berechnet.</div>
      </div>

      <div class="a-panel results__table a-scroll">
        <table>
          <thead>
            <tr><th>#</th><th class="l">Spieler</th><th>K</th><th>T</th><th>K/D</th><th>Treffer</th><th>HS</th><th>Schaden</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in results.list" :key="r.id" :class="{ me: r.id === results.localId }">
              <td>{{ r.place }}</td>
              <td class="l"><i :style="{ background: hex(r.color) }" />{{ r.name }}</td>
              <td>{{ r.kills }}</td>
              <td>{{ r.deaths }}</td>
              <td>{{ r.kd }}</td>
              <td>{{ r.accuracy }} %</td>
              <td>{{ r.headshots }}</td>
              <td>{{ r.damage }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="results__actions">
      <v-btn v-if="mode === 'solo'" color="primary" size="large" prepend-icon="mdi-replay" @click="emit('next', 'again')">Nochmal</v-btn>
      <v-btn v-if="mode === 'multiplayer'" color="primary" size="large" prepend-icon="mdi-account-group" @click="emit('next', 'lobby')">Zur Lobby</v-btn>
      <v-btn variant="tonal" size="large" prepend-icon="mdi-home" @click="emit('next', 'menu')">Hauptmenü</v-btn>
    </div>
  </div>
</template>

<style scoped>
.results {
  align-items: center;
}

.results__hero {
  text-align: center;
}

.results__place {
  font-size: clamp(22px, 4vw, 40px);
  color: #fff;
}

.results__place--win {
  color: var(--a-gold);
  animation: results-pop .24s ease-out;
}

@keyframes results-pop {
  from {
    transform: translateY(5px);
  }
}

.results__sub {
  margin-top: 8px;
  font-size: 13px;
  color: var(--a-muted);
}

.results__grid {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 1050px;
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  gap: 12px;
}

.results__mine {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  padding: 14px;
}

.results__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.results__stat b {
  font-family: var(--a-font);
  font-size: 15px;
  font-weight: 400;
}

.results__stat span {
  font-size: 12px;
  color: var(--a-muted);
}

.results__credits {
  grid-row: span 2;
  padding: 14px 16px;
}

.results__total {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0 12px;
  font-family: var(--a-font);
  font-size: 24px;
  color: var(--a-gold);
}

.results__credits ul {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}

.results__credits li {
  display: flex;
  justify-content: space-between;
  padding: 5px 0;
  border-bottom: 1px solid var(--a-line);
}

.results__credits li b {
  color: var(--a-gold);
}

.results__note {
  margin-top: 10px;
  font-size: 12px;
  color: var(--a-muted);
}

.results__table {
  padding: 8px 12px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

th,
td {
  padding: 5px 6px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

th {
  color: var(--a-muted);
  font-weight: 700;
  border-bottom: 1px solid var(--a-line);
}

.l {
  text-align: left;
}

td i {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 2px;
}

tr.me td {
  background: color-mix(in srgb, var(--a-gold) 14%, transparent);
  font-weight: 700;
}

.results__actions {
  display: flex;
  gap: 12px;
}
@container (max-width: 710px) {
  .results__grid { flex: none; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto; }
  .results__credits { grid-row: auto; }
  .results__mine { grid-template-columns: repeat(2, 1fr); }
  .results__actions { justify-content: center; flex-wrap: wrap; }
}
</style>
