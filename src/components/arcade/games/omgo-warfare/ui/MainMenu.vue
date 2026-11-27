<script setup>
import { computed, inject } from 'vue'
import { account } from '../../../core/account.js'
import { SKINS } from '../shared/skins.js'
import keyArt from './warfare-menu.webp'
import wordmark from './art/sprites/warfare.png'
import helmet from './art/sprites/helmet.png'
import squad from './art/sprites/squad.png'
import pack from './art/sprites/pack.png'
import supplyCase from './art/sprites/case.png'
import wrench from './art/sprites/settings.png'
import credit from './art/sprites/credit.png'

defineProps({ fullscreen: Boolean })
const emit = defineEmits(['go', 'exit', 'fullscreen'])
const p = inject('arenaProfile').state
const owned = computed(() => Object.keys(p.inventory).length)
const kd = computed(() => (p.stats.deaths ? p.stats.kills / p.stats.deaths : p.stats.kills).toFixed(2))
const tools = [
  { id: 'inventory', title: 'Inventar', icon: pack },
  { id: 'shop', title: 'Case-Shop', icon: supplyCase },
  { id: 'settings', title: 'Einstellungen', icon: wrench },
]
</script>

<template>
  <main class="war-menu">
    <div class="war-menu__layout">
      <div class="war-menu__stage">
        <img class="war-menu__art" :src="keyArt" alt="" fetchpriority="high" draggable="false" />
        <header class="war-menu__header">
          <button type="button" class="war-menu__utility" @click="emit('exit')">
            <v-icon size="18">mdi-arrow-left</v-icon> Arcade
          </button>
          <div class="war-menu__account">
            <!-- Name = Benutzername des Arcade-Accounts (nicht änderbar) -->
            <span class="war-menu__player" title="Dein Arcade-Account – der Name gilt auch im Multiplayer">
              <img class="war-menu__avatar" :src="helmet" alt="" />
              <span class="war-menu__player-text">
                <span>Spieler</span>
                <strong class="war-menu__player-name">{{ account.user?.username }}</strong>
              </span>
            </span>
            <span class="war-menu__credits" :aria-label="p.credits + ' Credits'" title="Credits">
              <img :src="credit" width="24" height="20" alt="" />{{ p.credits }}
            </span>
            <button type="button" class="war-menu__utility war-menu__fullscreen" :aria-label="fullscreen ? 'Vollbild beenden' : 'Vollbild'" @click="emit('fullscreen')">
              <v-icon size="22">{{ fullscreen ? 'mdi-fullscreen-exit' : 'mdi-fullscreen' }}</v-icon>
            </button>
          </div>
        </header>
        <div class="war-menu__hero">
          <h1><span class="war-menu__brand">OMGO</span><img class="war-menu__title" :src="wordmark" alt="Warfare" /></h1>
          <nav class="war-menu__modes" aria-label="Spielmodus">
            <button class="war-menu__mode war-menu__mode--solo" type="button" @click="emit('go', 'solo')">
              <span class="war-menu__mode-icon"><img :src="helmet" width="36" height="30" alt="" /></span>
              <span><strong>Quick Play</strong><small>Solo gegen Bots</small></span>
              <v-icon size="22" class="war-menu__chevron">mdi-chevron-right</v-icon>
            </button>
            <button class="war-menu__mode" type="button" @click="emit('go', 'multiplayer')">
              <span class="war-menu__mode-icon"><img :src="squad" width="56" height="40" alt="" /></span>
              <span><strong>Multiplayer</strong><small>LAN-Lobby erstellen oder beitreten</small></span>
              <v-icon size="22" class="war-menu__chevron">mdi-chevron-right</v-icon>
            </button>
          </nav>
        </div>
      </div>
      <footer class="war-menu__dock">
        <nav class="war-menu__tools" aria-label="Ausrüstung und Optionen">
          <button v-for="item in tools" :key="item.id" class="war-menu__tool" type="button" @click="emit('go', item.id)">
            <img :src="item.icon" height="30" alt="" /><span>{{ item.title }}</span>
          </button>
        </nav>
        <dl class="war-menu__stats" aria-label="Spielerstatistik">
          <div><dt>Matches</dt><dd>{{ p.stats.matches }}</dd></div>
          <div><dt>Siege</dt><dd>{{ p.stats.wins }}</dd></div>
          <div><dt>K/D</dt><dd>{{ kd }}</dd></div>
          <div><dt>Skins</dt><dd>{{ owned }}<small> / {{ SKINS.length }}</small></dd></div>
        </dl>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.war-menu {
  position: absolute;
  inset: 0;
  overflow: auto;
  container-type: size;
  text-align: left;
  color: var(--a-text);
  background: var(--a-ink);
  scrollbar-width: thin;
}
.war-menu__layout { min-height: 100%; display: flex; flex-direction: column; }
.war-menu__stage { position: relative; isolation: isolate; flex: 1; display: flex; flex-direction: column; }
.war-menu__art, .war-menu__stage::after { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.war-menu__art { object-fit: cover; object-position: 68% 35%; z-index: -2; }
.war-menu__stage::after {
  content: ''; z-index: -1;
  background: linear-gradient(90deg, #131e2dc9, #15213359 38%, transparent 62%),
    linear-gradient(0deg, #131e2d85, transparent 24%);
}
.war-menu img:not(.war-menu__art) { image-rendering: pixelated; display: block; object-fit: contain; }
.war-menu__header { display: flex; align-items: start; justify-content: space-between; padding: clamp(12px, 2.2cqw, 30px); gap: 10px; }
.war-menu button, .war-menu__account {
  color: var(--a-text); background: var(--a-panel-2);
  border: 6px solid transparent; border-image: var(--a-key-frame) 4 stretch;
  image-rendering: pixelated;
}
.war-menu button { font: 700 14px/1.25 var(--a-body); cursor: pointer; }
.war-menu button:hover { filter: brightness(1.15); }
.war-menu button:active { transform: translateY(2px); }
.war-menu button:focus-visible, .war-menu__player:focus-within { outline: 3px solid white; outline-offset: 2px; }
.war-menu__utility, .war-menu__account, .war-menu__player, .war-menu__credits { display: inline-flex; align-items: center; }
.war-menu__utility { gap: 6px; padding: 5px 10px; min-height: 40px; }
.war-menu__account { background: var(--a-panel); border-image-source: var(--a-window-frame); }
.war-menu__player { gap: 8px; padding: 2px 10px 2px 4px; }
.war-menu__avatar { width: 32px; }
.war-menu__player-text { display: grid; gap: 1px; }
.war-menu__player-text > span { color: var(--a-muted); font-size: 10px; line-height: 1; }
.war-menu__player-name { font: 700 14px/1.25 var(--a-body); color: white; max-width: 16ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.war-menu__credits { gap: 6px; padding: 0 10px; color: var(--a-gold); font-weight: 800; border-inline: 2px solid var(--a-line); }
.war-menu button.war-menu__fullscreen { min-height: 32px; border: 0; padding: 0 8px; background: transparent; }
.war-menu__hero { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: start; padding: 15px 5cqw clamp(24px, 7cqh, 78px); }
.war-menu h1 { display: grid; justify-items: start; gap: 6px; margin: 0 0 clamp(18px, 4cqh, 40px); line-height: 1; }
.war-menu__brand { display: inline-flex; align-items: center; gap: 10px; margin-left: 4px; color: var(--a-gold); font: 400 clamp(13px, 1.55cqw, 24px)/1 var(--a-pixel); text-shadow: 2px 2px #121b29; letter-spacing: .08em; }
.war-menu__brand::before { content: ''; width: 22px; height: 12px; background: currentColor; clip-path: polygon(0 0, 35% 0, 35% 24%, 60% 24%, 60% 0, 100% 0, 100% 50%, 75% 50%, 75% 75%, 60% 75%, 60% 100%, 35% 100%, 35% 75%, 18% 75%, 18% 50%, 0 50%); }
.war-menu__title { width: clamp(225px, 43cqw, 612px); max-width: 100%; height: auto; }
.war-menu__modes { display: grid; gap: 8px; width: clamp(275px, 32cqw, 430px); max-width: 100%; }
.war-menu button.war-menu__mode {
  display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 3px 12px 4px 5px;
  border-width: 8px; text-align: left;
}
.war-menu button.war-menu__mode--solo { color: #2e241e; background: var(--a-gold); border-image-source: var(--a-amber-frame); }
.war-menu__mode-icon { flex: 0 0 60px; min-height: 38px; display: grid; place-items: center; border-right: 2px solid #a2b8cc36; }
.war-menu__mode--solo .war-menu__mode-icon { border-color: #85592e5c; }
.war-menu__mode strong, .war-menu__mode small { display: block; }
.war-menu__mode strong { font-size: clamp(17px, 1.7cqw, 23px); font-weight: 850; line-height: 1.12; }
.war-menu__mode small { font-size: 12px; font-weight: 500; line-height: 1.4; }
.war-menu__chevron { margin-left: auto; }
.war-menu__dock {
  display: flex; align-items: center; justify-content: space-between; gap: 20px;
  padding: clamp(12px, 2cqw, 25px) clamp(14px, 2.8cqw, 42px);
  background: var(--a-panel); border-top: 4px solid #101722; box-shadow: inset 0 2px #566c81;
}
.war-menu__tools, .war-menu__stats { display: flex; align-items: center; gap: 8px; }
.war-menu button.war-menu__tool { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; padding: 2px 9px; }
.war-menu__tool img { width: auto; }
.war-menu__stats { margin: 0; gap: clamp(12px, 2cqw, 30px); }
.war-menu__stats div { display: flex; flex-direction: column-reverse; gap: 5px; }
.war-menu__stats dt { font-size: 11px; color: var(--a-muted); }
.war-menu__stats dd { margin: 0; font: 400 13px/1.2 var(--a-pixel); }
.war-menu__stats small { font: 600 12px var(--a-body); color: var(--a-muted); }
@container (max-width: 860px) {
  .war-menu__dock { align-items: stretch; flex-direction: column; gap: 12px; }
  .war-menu__tools > button { flex: 1; }
  .war-menu__stats { justify-content: space-around; }
  .war-menu__stats div { flex-direction: row; align-items: baseline; gap: 6px; }
  .war-menu__stats dd { font-size: 11px; }
}
@container (max-width: 520px) {
  .war-menu__header { padding: 8px; gap: 4px; }
  .war-menu__player { gap: 4px; padding-inline: 3px; }
  .war-menu__avatar { width: 21px; }
  .war-menu__player-name { max-width: 9ch; }
  .war-menu__credits { padding: 0 5px; }
  .war-menu__player > .v-icon:last-child { display: none; }
  .war-menu__art { object-position: 70% 22%; }
  .war-menu__stage::after { background: linear-gradient(0deg,#141e2c, #141e2c9c 44%, transparent 78%); }
  .war-menu__hero { justify-content: flex-end; padding: clamp(70px, 21cqh, 180px) 16px 18px; }
  .war-menu__modes { width: 100%; }
  .war-menu__title { width: min(73cqw, 306px); }
  .war-menu button.war-menu__tool { flex-direction: column; gap: 4px; padding: 3px; font-size: 12px; }
  .war-menu__stats { gap: 4px; }
  .war-menu__stats div { flex-direction: column-reverse; gap: 3px; }
}
@container (max-width: 330px) {
  .war-menu__header { flex-wrap: wrap; }
  .war-menu__account { margin-left: auto; }
}
@media (max-width: 700px) {
  /* The arcade cabinet puts its close button in the lower left at this width. */
  .war-menu__stats { padding-left: 48px; }
}
</style>
