<!-- Scoreboard (Tab gedrückt halten): Rangliste mit Kills, Toden und Status. -->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  list: { type: Array, required: true },
  localId: { type: Number, required: true },
  roster: { type: Map, required: true },
  timeLeft: { type: Number, default: 0 },
  ping: { type: Number, default: null },
})

const time = computed(() => {
  const t = Math.max(0, Math.ceil(props.timeLeft))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
})
const hex = (n) => `#${(n ?? 0xffffff).toString(16).padStart(6, '0')}`
</script>

<template>
  <div class="board a-panel">
    <div class="board__head">
      <span class="a-title">SCOREBOARD</span>
      <span class="board__mode">Free-for-All · {{ time }}</span>
      <span v-if="ping !== null" class="board__mode">Ping {{ ping }} ms</span>
    </div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th class="board__name">Spieler</th>
          <th>Kills</th>
          <th>Tode</th>
          <th>K/D</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(p, i) in list" :key="p.id" :class="{ 'board__me': p.id === localId, 'board__dead': !p.alive }">
          <td>{{ i + 1 }}</td>
          <td class="board__name">
            <i class="board__dot" :style="{ background: hex(p.color) }" />
            {{ p.name }}
            <span v-if="p.isBot" class="board__tag">BOT</span>
          </td>
          <td>{{ p.kills }}</td>
          <td>{{ p.deaths }}</td>
          <td>{{ p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.board {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(640px, calc(100% - 40px));
  max-height: calc(100% - 80px);
  overflow: auto;
  padding: 16px 18px;
  pointer-events: none;
}

.board__head {
  display: flex;
  align-items: baseline;
  gap: 16px;
  margin-bottom: 10px;
}

.board__head .a-title {
  font-size: 22px;
  color: var(--a-gold);
}

.board__mode {
  font-size: 12px;
  color: var(--a-muted);
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

th {
  padding: 6px 8px;
  text-align: right;
  font-size: 12px;
  font-weight: 700;
  color: var(--a-muted);
  border-bottom: 1px solid var(--a-line);
}

td {
  padding: 6px 8px;
  text-align: right;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  font-variant-numeric: tabular-nums;
}

th:first-child,
td:first-child {
  width: 30px;
  text-align: left;
}

.board__name {
  text-align: left;
}

.board__me td {
  background: color-mix(in srgb, var(--a-gold) 14%, transparent);
  font-weight: 700;
}

.board__dead td {
  color: var(--a-muted);
}

.board__dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 6px;
  border-radius: 2px;
}

.board__tag {
  margin-left: 6px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 11px;
  font-weight: 700;
}
</style>
