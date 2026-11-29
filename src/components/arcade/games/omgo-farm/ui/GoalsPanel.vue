<!-- Aufgaben: Farm-Level (XP, nächste Freischaltung), Tagesaufgaben (Credits mit Tageslimit) und einmalige Meilensteine. -->
<script setup>
import { computed } from 'vue'
import { useFarmStore } from '../meta/farmStore.js'
import { MILESTONES, TASK_BY_TYPE, statValue, dateKey } from '../shared/goals.js'
import { CREDITS, GAME_ID } from '../shared/config.js'
import { levelProgress, levelCoins, bedLimit, bedCount } from '../shared/levels.js'
import { nextUnlock } from '../shared/unlocks.js'

const store = useFarmStore()
const level = computed(() => {
  store.rev
  return levelProgress(store.state.xp ?? 0)
})
const beds = computed(() => {
  store.rev
  return { n: bedCount(store.state), max: bedLimit(level.value.level) }
})
const upcoming = computed(() => {
  const n = nextUnlock(level.value.level)
  return n
    ? { ...n, items: n.items.map((u) => ({ ...u, img: u.icon ? store.iconOf(u.icon) : null })) }
    : null
})
const tasks = computed(() => {
  store.rev
  return (store.state.goals.daily?.tasks ?? []).map((t) => ({
    ...t,
    title: TASK_BY_TYPE[t.type]?.title(t.n) ?? t.type,
    coins: TASK_BY_TYPE[t.type]?.coins ?? 0,
  }))
})
const milestones = computed(() => {
  store.rev
  const s = store.state
  return MILESTONES.map((m) => ({
    ...m,
    done: s.goals.done.includes(m.id),
    value: Math.min(m.target, statValue(s, m.stat)),
  }))
})
const creditsToday = computed(() => {
  store.rev
  const s = store.arcade.gameStats(GAME_ID)
  return s.creditsDay === dateKey() ? (s.creditsToday ?? 0) : 0
})
</script>

<template>
  <div class="goals">
    <section class="level">
      <div class="level__badge">{{ level.level }}</div>
      <div class="level__info">
        <h3>
          Farm-Level {{ level.level }}
          <span v-if="level.need" class="f-muted">· {{ level.cur }} / {{ level.need }} XP</span>
        </h3>
        <div class="f-progress level__bar"><i :style="{ width: `${level.frac * 100}%` }" /></div>
        <div class="f-muted level__how">
          XP gibt es für Ernte, Tierprodukte, Hofprodukte und vor allem für Aufträge am Marktstand.
          · <v-icon size="12">mdi-sprout</v-icon> Beete:
          <strong>{{ beds.n }} / {{ beds.max }}</strong>
        </div>
        <div v-if="upcoming" class="level__next">
          <span class="level__next-title"
            >Level {{ upcoming.level }}
            <span class="f-coin"><i />{{ levelCoins(upcoming.level) }}</span> schaltet frei:</span
          >
          <span v-for="u in upcoming.items" :key="u.name" class="f-chip level__unlock">
            <img v-if="u.img" :src="u.img" alt="" />
            <v-icon v-else size="14">{{ u.mdi ?? 'mdi-lock-open-variant' }}</v-icon>
            {{ u.name }}
          </span>
        </div>
      </div>
    </section>
    <section>
      <h3>
        Heute <span class="f-muted">· Tag {{ store.clock.day }}</span>
      </h3>
      <div v-for="(t, k) in tasks" :key="k" class="goal" :class="{ 'goal--done': t.done }">
        <v-icon :color="t.done ? '#6fae55' : '#c9a674'">{{
          t.done ? 'mdi-check-circle' : 'mdi-checkbox-blank-circle-outline'
        }}</v-icon>
        <div class="goal__info">
          <div class="goal__title">
            {{ t.title }} <span class="f-muted">({{ t.p }}/{{ t.n }})</span>
          </div>
          <div class="f-progress"><i :style="{ width: `${(t.p / t.n) * 100}%` }" /></div>
        </div>
        <div class="goal__reward">
          <span class="f-coin"><i />{{ t.coins }}</span>
          <span class="f-chip"
            ><v-icon size="12">mdi-hexagon-multiple-outline</v-icon>{{ CREDITS.taskReward }}</span
          >
        </div>
      </div>
      <p class="f-muted goals__note">
        Arcade-Credits aus Tagesaufgaben und Aufträgen heute:
        <strong>{{ creditsToday }} / {{ CREDITS.dailyCap }}</strong
        >. Das Limit gilt pro Kalendertag – danach gibt es weiterhin Taler.
      </p>
    </section>
    <section>
      <h3>Meilensteine <span class="f-muted">· einmalig, globale Arcade-Credits</span></h3>
      <div class="goals__grid">
        <div
          v-for="m in milestones"
          :key="m.id"
          class="goal goal--small"
          :class="{ 'goal--done': m.done }"
        >
          <v-icon :color="m.done ? '#e7a93b' : '#c9b49a'">{{
            m.done ? 'mdi-trophy' : 'mdi-trophy-outline'
          }}</v-icon>
          <div class="goal__info">
            <div class="goal__title">{{ m.title }}</div>
            <div class="f-muted goal__desc">{{ m.desc }}</div>
            <div v-if="!m.done" class="f-progress">
              <i :style="{ width: `${(m.value / m.target) * 100}%` }" />
            </div>
          </div>
          <span class="f-chip"
            ><v-icon size="12">mdi-hexagon-multiple-outline</v-icon>{{ m.credits }}</span
          >
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.level {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 10px 12px;
  background: #fff3da;
  border: 1px solid var(--f-line);
}
.level__badge {
  display: grid;
  place-items: center;
  flex: none;
  width: 46px;
  height: 46px;
  border: 2px solid #67482d;
  background: radial-gradient(circle at 35% 30%, #ffe8a3, #e5ac45 70%);
  box-shadow: inset -3px -3px #c98a2a;
  color: #3d2a18;
  font: 400 15px/1 var(--f-pixel);
}
.level__info {
  flex: 1;
  min-width: 0;
}
.level__info h3 {
  margin-bottom: 6px;
}
.level__bar {
  height: 10px;
}
.level__bar i {
  background: repeating-linear-gradient(90deg, #4b8ea0 0 8px, #6fb0c0 8px 10px);
}
.level__how {
  margin-top: 4px;
  font-size: 11px;
}
.level__next {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 12px;
}
.level__next-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 800;
}
.level__unlock img {
  width: 18px;
  height: 18px;
}
.goals h3 {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 800;
}
.goals section + section {
  margin-top: 16px;
}
.goal {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  margin-bottom: 6px;
  background: #fff3da;
  border: 1px solid var(--f-line);
}
.goal--done {
  background: #f1f8e9;
}
.goal__info {
  flex: 1;
  min-width: 0;
}
.goal__title {
  font-weight: 800;
  font-size: 13px;
  margin-bottom: 4px;
}
.goal__desc {
  font-size: 11px;
  margin-bottom: 4px;
}
.goal__reward {
  display: flex;
  align-items: center;
  gap: 6px;
}
.goals__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 6px;
}
.goals__note {
  font-size: 12px;
  margin: 6px 0 0;
}
</style>
