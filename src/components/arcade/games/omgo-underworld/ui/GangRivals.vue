<!--
  Gang-Menü · Gangs: die vier KI-Gangs mit Beziehung (Krieg, Rivalisierend, Neutral, Freundlich, Verbündet),
  Stärke, Gebieten, Mitgliedern, Vermögen, Zielen – und Diplomatie: Tribut, Bündnis, Krieg, Waffenstillstand.
-->
<script setup>
defineProps({ api: { type: Object, required: true }, info: { type: Object, required: true } })
const emit = defineEmits(['changed'])
const money = (v) => `$${Math.round(v).toLocaleString('de-DE')}`
</script>

<template>
  <div
    v-for="r in info.rivals"
    :key="r.id"
    class="uw-row uw-rival"
    :style="{ borderColor: r.color }"
  >
    <div class="uw-row__grow">
      <b :style="{ color: r.color }">{{ r.name }}</b>
      <span class="uw-quality" :style="{ color: r.stance.color }">{{ r.stance.name }}</span>
      <small>{{ r.desc }} Ziel: {{ r.goal }}</small>
      <small>
        Gebiete {{ r.territories }} · Mitglieder {{ r.members }} · Stärke {{ r.strength }} ·
        Vermögen {{ money(r.bank) }} · Hauptquartier {{ r.hqName }}
      </small>
      <div class="uw-bar">
        <span class="uw-dot" :style="{ background: r.stance.color }" />
        <div class="uw-bar__track uw-bar__track--mid">
          <div
            class="uw-bar__fill"
            :style="{
              marginLeft: r.relation < 0 ? `${50 + r.relation / 2}%` : '50%',
              width: `${Math.abs(r.relation) / 2}%`,
              background: r.stance.color,
            }"
          />
        </div>
        <small>{{ r.relation }}</small>
      </div>
      <div class="uw-tabs">
        <button
          v-if="r.stance.id !== 'war'"
          class="uw-btn uw-btn--small"
          @click="emit('changed', api.diplomacy(r.id, 'tribute'))"
        >
          Tribut {{ money(r.tribute) }}
        </button>
        <button
          v-if="r.stance.id !== 'allied'"
          class="uw-btn uw-btn--small"
          :disabled="!!info.gang.alliance || r.relation < 40"
          @click="emit('changed', api.diplomacy(r.id, 'alliance'))"
        >
          Bündnis anbieten
        </button>
        <button
          v-else
          class="uw-btn uw-btn--small"
          @click="emit('changed', api.diplomacy(r.id, 'breakAlliance'))"
        >
          Bündnis lösen
        </button>
        <button
          v-if="r.stance.id === 'war'"
          class="uw-btn uw-btn--small"
          @click="emit('changed', api.diplomacy(r.id, 'truce'))"
        >
          Waffenstillstand {{ money(r.truce) }}
        </button>
        <button
          v-else
          class="uw-btn uw-btn--small"
          @click="emit('changed', api.diplomacy(r.id, 'war'))"
        >
          Krieg erklären
        </button>
      </div>
    </div>
  </div>
</template>
