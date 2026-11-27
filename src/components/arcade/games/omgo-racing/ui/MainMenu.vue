<script setup>
import { computed, inject } from 'vue'
import { COSMETICS } from '../shared/cosmetics.js'
import keyArt from './art/grid-hero.webp'

defineProps({ fullscreen: Boolean, playerName: { type: String, default: '' } })
const emit = defineEmits(['go', 'exit', 'fullscreen'])
const profile = inject('racingProfile')
const p = profile.state
const owned = computed(() => Object.keys(p.inventory).length)

const modes = [
  { id: 'quick', title: 'Quick Race', sub: 'Ein Rennen gegen Bots', icon: 'mdi-flag-checkered', primary: true },
  { id: 'grandprix', title: 'Grand Prix', sub: 'Drei Läufe um den Voxel Cup', icon: 'mdi-trophy-variant' },
  { id: 'timetrial', title: 'Time Trial', sub: 'Bestzeit gegen deinen Ghost', icon: 'mdi-timer-outline' },
  { id: 'multiplayer', title: 'Multiplayer', sub: 'LAN-Lobby erstellen oder beitreten', icon: 'mdi-account-multiple' },
]
const tools = [
  { id: 'garage', title: 'Garage', icon: 'mdi-garage-variant' },
  { id: 'shop', title: 'Case-Shop', icon: 'mdi-package-variant-closed' },
  { id: 'inventory', title: 'Inventar', icon: 'mdi-treasure-chest-outline' },
  { id: 'settings', title: 'Einstellungen', icon: 'mdi-tune-variant' },
]
</script>

<template>
  <main class="rmenu">
    <img class="rmenu__art" :src="keyArt" alt="" draggable="false" />
    <div class="rmenu__shade" aria-hidden="true" />
    <header class="rmenu__header">
      <button type="button" class="rmenu__chip" @click="emit('exit')"><v-icon size="18">mdi-arrow-left</v-icon> Arcade</button>
      <div class="rmenu__account">
        <!-- Name = Benutzername des Arcade-Accounts (nicht änderbar) -->
        <span class="rmenu__name" title="Dein Arcade-Account – der Name gilt auch im Multiplayer">
          <v-icon size="18">mdi-account-outline</v-icon>
          <span class="rmenu__name-text">{{ playerName }}</span>
        </span>
        <span class="rmenu__credits" :aria-label="`${p.credits} Credits`" title="Credits (gemeinsam für alle Arcade-Spiele)">
          <v-icon size="18">mdi-hexagon-multiple-outline</v-icon>{{ p.credits }}
        </span>
        <button type="button" class="rmenu__chip rmenu__fs" :aria-label="fullscreen ? 'Vollbild beenden' : 'Vollbild'" @click="emit('fullscreen')">
          <v-icon size="22">{{ fullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen' }}</v-icon>
        </button>
      </div>
    </header>

    <section class="rmenu__hero">
      <h1><span class="rmenu__omgo">OMGO</span><span class="rmenu__racing">RACING</span></h1>
      <nav class="rmenu__modes" aria-label="Spielmodus">
        <button
          v-for="m in modes"
          :key="m.id"
          type="button"
          class="rmenu__mode"
          :class="{ 'rmenu__mode--primary': m.primary }"
          @click="emit('go', m.id)"
        >
          <v-icon class="rmenu__mode-icon">{{ m.icon }}</v-icon>
          <span><strong>{{ m.title }}</strong><small>{{ m.sub }}</small></span>
          <v-icon size="20" class="rmenu__chev">mdi-chevron-right</v-icon>
        </button>
      </nav>
    </section>

    <footer class="rmenu__dock">
      <nav class="rmenu__tools" aria-label="Garage und Optionen">
        <button v-for="t in tools" :key="t.id" type="button" class="rmenu__tool" @click="emit('go', t.id)">
          <v-icon size="20">{{ t.icon }}</v-icon><span>{{ t.title }}</span>
        </button>
      </nav>
      <dl class="rmenu__stats">
        <div><dt>Rennen</dt><dd>{{ p.stats.races ?? 0 }}</dd></div>
        <div><dt>Siege</dt><dd>{{ p.stats.wins ?? 0 }}</dd></div>
        <div><dt>GP-Pokale</dt><dd>{{ p.stats.grandPrixWins ?? 0 }}</dd></div>
        <div><dt>Cosmetics</dt><dd>{{ owned }}<small> / {{ COSMETICS.length }}</small></dd></div>
      </dl>
    </footer>
  </main>
</template>

<style scoped>
.rmenu { position:absolute; inset:0; display:flex; flex-direction:column; isolation:isolate; overflow:auto; background:#101a20; container-type:size; }
.rmenu__art,.rmenu__shade { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:-2; }
.rmenu__art { object-fit:cover; object-position:63% 45%; }
.rmenu__shade { z-index:-1; background:linear-gradient(90deg,rgba(4,14,20,.89) 0%,rgba(4,14,20,.69) 21%,transparent 59%),linear-gradient(0deg,rgba(4,13,20,.76),transparent 30%); }
.rmenu__header,.rmenu__account,.rmenu__chip,.rmenu__name,.rmenu__credits,.rmenu__tools,.rmenu__tool { display:flex; align-items:center; }
.rmenu__header { justify-content:space-between; gap:10px; padding:clamp(10px,2.2cqw,28px) clamp(14px,3.3cqw,48px); }
.rmenu button { color:inherit; font-family:inherit; cursor:pointer; }
.rmenu__account,.rmenu__chip { background:#0c1a22ed; border:1px solid #657679; border-radius:3px; color:#fff4d9; }
.rmenu__chip,.rmenu__name,.rmenu__credits { min-height:36px; padding:0 11px; gap:7px; font-weight:700; }
.rmenu__credits { color:#ffcf61; border-inline:1px solid #415157; font-variant-numeric:tabular-nums; }
.rmenu__name-text { max-width:16ch; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#f4f5eb; }
.rmenu__fs { border:0; background:transparent; }
.rmenu__hero { flex:1; display:flex; min-height:min-content; flex-direction:column; align-items:flex-start; justify-content:center; padding:4px clamp(18px,5.1cqw,76px) clamp(14px,3cqh,35px); }
.rmenu h1 { margin:0 0 clamp(10px,3cqh,30px); font:italic 900 clamp(44px,min(7.6cqw,11.5cqh),118px)/.86 var(--r-title); letter-spacing:-.035em; color:#fff4df; filter:drop-shadow(0 4px 0 #122029); }
.rmenu__omgo,.rmenu__racing { display:block; }
.rmenu__omgo { font-size:.5em; line-height:1.16; letter-spacing:.13em; }
.rmenu__omgo::after { content:''; display:inline-block; width:1.18em; height:.55em; margin-left:.26em; background:repeating-linear-gradient(108deg,#ffbc4b 0 .17em,transparent .18em .28em); }
.rmenu__modes { display:grid; width:clamp(245px,30cqw,392px); max-width:100%; gap:clamp(4px,1cqh,10px); }
.rmenu__mode { display:flex; align-items:center; isolation:isolate; position:relative; min-height:clamp(40px,7.5cqh,63px); gap:13px; padding:7px 9% 7px 10%; text-align:left; border:0; background:transparent; transition:transform .15s; }
.rmenu__mode::before { content:''; position:absolute; z-index:-1; inset:0; background:url('./art/mode-key.webp') center/100% 100% no-repeat; }
.rmenu__mode:hover,.rmenu__mode:focus-visible { transform:translateX(4px); }
.rmenu__mode:hover::before,.rmenu__mode:focus-visible::before { filter:brightness(1.45); }
.rmenu__mode--primary::before { background-image:url('./art/launch-key.webp'); }
.rmenu .rmenu__mode--primary { color:#201b15; }
.rmenu__mode-icon { font-size:23px; }
.rmenu__mode strong,.rmenu__mode small { display:block; }
.rmenu__mode strong { font:italic 800 clamp(17px,2cqw,25px)/1.08 var(--r-title); letter-spacing:.02em; }
.rmenu__mode small { font-size:clamp(10px,1.05cqw,13px); opacity:.83; }
.rmenu__chev { margin-left:auto; }
.rmenu__dock { display:flex; justify-content:space-between; align-items:center; gap:12px; padding:10px clamp(12px,3.2cqw,48px); background:#0b161ef5; border-top:2px solid #738489; }
.rmenu__tools { flex-wrap:wrap; gap:4px; }
.rmenu__tool { min-height:39px; gap:6px; border:0; padding:0 10px; background:transparent; font-weight:700; font-size:14px; }
.rmenu__tool .v-icon { color:#8fd3ce; }
.rmenu button.rmenu__tool:hover,.rmenu__chip:hover { background:#233840; }
.rmenu__stats { display:flex; gap:clamp(9px,1.6cqw,25px); font-variant-numeric:tabular-nums; }
.rmenu__stats div { display:flex; flex-direction:column-reverse; }
.rmenu__stats dt { font-size:11px; color:var(--r-muted); }
.rmenu__stats dd { margin:0; font:italic 800 20px/1.1 var(--r-title); }
.rmenu__stats small { font:600 11px 'Press Start Compact',monospace; color:var(--r-muted); }
@container (max-width:780px) {
  .rmenu__dock { flex-wrap:wrap; }.rmenu__tools { justify-content:space-between; flex:1 1 100%; }.rmenu__stats { width:100%; justify-content:space-around; }
}
@container (max-width:540px) and (min-height:450px) {
  .rmenu__art { height:49%; object-position:69% 45%; }.rmenu__shade { height:50%; background:linear-gradient(0deg,#101a20 0%,transparent 48%); }
  .rmenu__hero { justify-content:flex-end; padding:21cqh 16px 14px; }.rmenu__modes { width:100%; grid-template-columns:repeat(2,minmax(0,1fr)); }
  .rmenu__mode { gap:6px; padding:11px 12px; }.rmenu__mode small,.rmenu__chev { display:none; }.rmenu__tool { font-size:12px; padding:0 4px; }
}
@container (max-height:450px) {
  .rmenu__header { padding-block:5px; }.rmenu__mode { min-height:32px; padding-block:4px; }.rmenu__mode small { display:none; }.rmenu__dock { padding-block:3px; }.rmenu__stats { display:none; }
}
@media (prefers-reduced-motion:reduce) { .rmenu__mode { transition:none; }.rmenu__mode:hover { transform:none; } }
</style>