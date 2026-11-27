<!--
  FPS-HUD: Fadenkreuz (dynamisch nach Streuung), Hitmarker, Zielfernrohr, Leben, Munition, Waffen,
  Matchzeit, Kills, Killfeed, Schadensrichtung, Tempo-Anzeige, Todesbildschirm, Ansagen.
-->
<script setup>
import { computed } from 'vue'
import { settings } from '../meta/settings.js'

const props = defineProps({
  hud: { type: Object, required: true },
  session: { type: Object, required: true },
})

const ch = computed(() => settings.crosshair)
const hex = (n) => `#${(n ?? 0xffffff).toString(16).padStart(6, '0')}`

const time = computed(() => {
  const t = Math.max(0, Math.ceil(props.hud.timeLeft))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
})

const gap = computed(() => ch.value.gap + (ch.value.dynamic ? Math.min(60, props.hud.spreadPx) : 0))
const hpRatio = computed(() => Math.max(0, Math.min(1, props.hud.hp / props.hud.maxHp)))
const lowHp = computed(() => props.hud.alive && hpRatio.value < 0.35)
const speedPct = computed(() => Math.min(1, props.hud.speed / 16))

const weaponShort = { ar: 'AR', smg: 'SMG', sniper: 'SNIPER', shotgun: 'SHOTGUN', pistol: 'PISTOL', '': '' }
</script>

<template>
  <div class="hud" :class="{ 'hud--low': lowHp }">
    <!-- Zielfernrohr -->
    <div v-if="hud.scoped && hud.alive" class="hud__scope">
      <div class="hud__scope-lens" />
    </div>

    <!-- Fadenkreuz -->
    <div
      v-if="hud.alive && !hud.scoped && hud.aimT < 0.95"
      class="hud__crosshair"
      :class="[`hud__crosshair--${ch.style}`, { 'hud__crosshair--outline': ch.outline }]"
      :style="{
        '--c': ch.color,
        '--size': `${ch.size}px`,
        '--gap': `${gap}px`,
        '--th': `${ch.thickness}px`,
        opacity: 1 - hud.aimT * 0.7,
      }"
    >
      <template v-if="ch.style !== 'dot' && ch.style !== 'circle'">
        <i class="hud__ch hud__ch--t" />
        <i class="hud__ch hud__ch--b" />
        <i class="hud__ch hud__ch--l" />
        <i class="hud__ch hud__ch--r" />
      </template>
      <i v-if="ch.style === 'dot' || ch.style === 'cross-dot'" class="hud__ch-dot" />
      <i v-if="ch.style === 'circle'" class="hud__ch-circle" />
    </div>

    <!-- Hitmarker -->
    <div
      v-if="hud.hitmarker"
      :key="hud.hitmarker.t"
      class="hud__hit"
      :class="{ 'hud__hit--head': hud.hitmarker.head, 'hud__hit--kill': hud.hitmarker.kill }"
    >
      <i /><i /><i /><i />
    </div>

    <!-- Schadensrichtung -->
    <div
      v-for="(d, i) in hud.damage"
      :key="i"
      class="hud__dmg"
      :style="{ transform: `translate(-50%, -50%) rotate(${-d.angle}rad)`, opacity: d.alpha }"
    />

    <!-- Oben: Zeit und Kills -->
    <div class="hud__top">
      <div class="hud__timer">{{ time }}</div>
      <div class="hud__kills">
        <span>{{ hud.kills }}</span>
        <small v-if="hud.killLimit">/ {{ hud.killLimit }}</small>
        <small v-else>KILLS</small>
      </div>
    </div>

    <!-- Oben links: Tempo, FPS, Ping -->
    <div class="hud__meta">
      <div v-if="settings.gameplay.showSpeed" class="hud__speed" :class="{ 'hud__speed--fast': hud.speed > hud.maxGroundSpeed + 0.4 }">
        <div class="hud__speed-val">{{ hud.speed.toFixed(1) }} <small>m/s</small></div>
        <div class="hud__speed-bar"><div :style="{ width: `${speedPct * 100}%` }" /></div>
        <div class="hud__speed-tags">
          <span v-if="hud.airborne">AIR</span>
          <span v-if="hud.sliding">SLIDE</span>
        </div>
      </div>
      <div v-if="settings.gameplay.showFps" class="hud__fps">{{ hud.fps }} FPS</div>
      <div v-if="session.kind === 'net'" class="hud__fps">{{ hud.ping }} ms</div>
    </div>

    <!-- Killfeed -->
    <div class="hud__feed">
      <div v-for="k in hud.killfeed" :key="k.id" class="hud__feed-row" :class="{ 'hud__feed-row--me': k.me }">
        <span v-if="k.killer" :style="{ color: hex(k.killerColor) }">{{ k.killer }}</span>
        <span class="hud__feed-weapon">{{ weaponShort[k.weapon] ?? '' }}<v-icon v-if="k.head" size="14">mdi-head-flash</v-icon></span>
        <span :style="{ color: hex(k.victimColor) }">{{ k.victim }}</span>
      </div>
    </div>

    <!-- Leben -->
    <div v-if="hud.alive" class="hud__hp">
      <div class="hud__hp-num"><img src="./art/sprites/health.png" alt="Leben" width="26" height="20" />{{ hud.hp }}</div>
      <div class="hud__hp-bar">
        <div class="hud__hp-fill" :style="{ width: `${hpRatio * 100}%` }" />
      </div>
      <div v-if="hud.protect" class="hud__protect">SPAWNSCHUTZ</div>
    </div>

    <!-- Munition und Waffen -->
    <div v-if="hud.alive && hud.weapon" class="hud__ammo">
      <div class="hud__ammo-name">{{ hud.weapon.name }}</div>
      <div class="hud__ammo-num" :class="{ 'hud__ammo-num--low': hud.weapon.ammo <= hud.weapon.mag * 0.25 }">
        {{ hud.weapon.ammo }}<small>/ {{ hud.weapon.mag }}</small>
      </div>
      <div v-if="hud.reload !== null" class="hud__reload">
        <span>NACHLADEN</span>
        <div><div :style="{ width: `${hud.reload * 100}%` }" /></div>
      </div>
      <div class="hud__slots">
        <div v-for="w in hud.weapons" :key="w.id" class="hud__slot" :class="{ 'hud__slot--active': w.active }">
          <b>{{ w.slot }}</b>{{ w.short }}
        </div>
      </div>
    </div>

    <!-- Ansagen -->
    <div class="hud__messages">
      <div v-for="m in hud.messages" :key="m.id" class="hud__msg" :class="[`hud__msg--${m.tone}`, { 'hud__msg--small': m.small }]">
        {{ m.text }}
      </div>
    </div>

    <!-- Countdown -->
    <div v-if="hud.phase === 'countdown' && hud.countdown > 0" :key="hud.countdown" class="hud__countdown">{{ hud.countdown }}</div>

    <!-- Tod -->
    <div v-if="!hud.alive && hud.phase === 'playing'" class="hud__dead">
      <div class="hud__dead-title">ELIMINIERT</div>
      <div v-if="hud.killedBy?.name" class="hud__dead-by">
        von <b :style="{ color: hex(hud.killedBy.color) }">{{ hud.killedBy.name }}</b>
        <span v-if="hud.killedBy.weapon"> · {{ weaponShort[hud.killedBy.weapon] }}</span>
        <span v-if="hud.killedBy.head"> · Headshot</span>
      </div>
      <div v-if="hud.respawnIn" class="hud__dead-respawn">Respawn in {{ hud.respawnIn }}</div>
      <div v-else class="hud__dead-respawn">Respawn …</div>
    </div>

    <div v-if="lowHp" class="hud__vignette" />
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: var(--a-body);
  color: #fff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
}

/* ---------- Fadenkreuz ---------- */
.hud__crosshair {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
}

.hud__ch {
  position: absolute;
  background: var(--c);
  transition:
    transform 0.06s linear,
    width 0.06s,
    height 0.06s;
}

.hud__crosshair--outline .hud__ch,
.hud__crosshair--outline .hud__ch-dot {
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.75);
}

.hud__ch--t,
.hud__ch--b {
  width: var(--th);
  height: var(--size);
  left: calc(var(--th) / -2);
}

.hud__ch--t {
  bottom: var(--gap);
}

.hud__ch--b {
  top: var(--gap);
}

.hud__ch--l,
.hud__ch--r {
  height: var(--th);
  width: var(--size);
  top: calc(var(--th) / -2);
}

.hud__ch--l {
  right: var(--gap);
}

.hud__ch--r {
  left: var(--gap);
}

.hud__ch-dot {
  position: absolute;
  width: calc(var(--th) + 2px);
  height: calc(var(--th) + 2px);
  left: calc((var(--th) + 2px) / -2);
  top: calc((var(--th) + 2px) / -2);
  border-radius: 50%;
  background: var(--c);
}

.hud__ch-circle {
  position: absolute;
  width: calc(var(--gap) * 2 + 6px);
  height: calc(var(--gap) * 2 + 6px);
  left: calc(var(--gap) * -1 - 3px);
  top: calc(var(--gap) * -1 - 3px);
  border: var(--th) solid var(--c);
  border-radius: 50%;
  box-sizing: border-box;
}

/* ---------- Hitmarker ---------- */
.hud__hit {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  animation: hud-hit 0.3s ease-out forwards;
}

.hud__hit i {
  position: absolute;
  width: 10px;
  height: 2px;
  background: #fff;
  box-shadow: 0 0 2px #000;
}

.hud__hit i:nth-child(1) { transform: translate(5px, 5px) rotate(45deg); }
.hud__hit i:nth-child(2) { transform: translate(-15px, 5px) rotate(-45deg); }
.hud__hit i:nth-child(3) { transform: translate(5px, -7px) rotate(-45deg); }
.hud__hit i:nth-child(4) { transform: translate(-15px, -7px) rotate(45deg); }

.hud__hit--head i {
  background: var(--a-gold);
}

.hud__hit--kill i {
  background: var(--a-red);
  width: 14px;
  height: 3px;
}

@keyframes hud-hit {
  from {
    scale: 1.5;
  }
  to {
    scale: 1;
    opacity: 0;
  }
}

/* ---------- Zielfernrohr ---------- */
.hud__scope {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.hud__scope-lens {
  width: min(86vh, 86%);
  aspect-ratio: 1;
  border-radius: 50%;
  box-shadow: 0 0 0 200vmax #000;
  background:
    linear-gradient(#000, #000) center / 1px 100% no-repeat,
    linear-gradient(#000, #000) center / 100% 1px no-repeat,
    radial-gradient(circle, transparent 60%, rgba(0, 0, 0, 0.45) 100%);
}

/* ---------- Schaden ---------- */
.hud__dmg {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 200px;
  height: 200px;
  border-radius: 50%;
  border-top: 6px solid rgba(255, 60, 70, 0.85);
  mask-image: linear-gradient(90deg, transparent 30%, #000 45%, #000 55%, transparent 70%);
}

.hud__vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse at center, transparent 55%, rgba(200, 0, 20, 0.45));
  animation: hud-pulse 1s ease-in-out infinite;
}

@keyframes hud-pulse {
  50% {
    opacity: 0.6;
  }
}

/* ---------- Oben ---------- */
.hud__top {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: stretch;
  gap: 2px;
  font-family: var(--a-font);
}

.hud__timer,
.hud__kills {
  padding: 4px 8px;
  border: 5px solid transparent;
  border-image: var(--a-window-frame) 4 stretch;
  image-rendering: pixelated;
  background: #1d2939e8;
  font-size: 14px;
}

.hud__kills {
  color: var(--a-gold);
}

.hud__kills small {
  margin-left: 6px;
  font-size: 9px;
  color: rgba(255, 255, 255, 0.6);
}

.hud__meta {
  position: absolute;
  top: 12px;
  left: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.hud__speed {
  width: 150px;
  padding: 8px 10px;
  border-left: 3px solid var(--a-line);
  background: #1d2939d6;
}

.hud__speed-val {
  font-family: var(--a-font);
  font-size: 13px;
}

.hud__speed-val small {
  font-size: 8px;
  opacity: 0.6;
}

.hud__speed--fast .hud__speed-val {
  color: var(--a-cyan);
}

.hud__speed-bar {
  height: 4px;
  margin-top: 6px;
  background: rgba(255, 255, 255, 0.15);
}

.hud__speed-bar div {
  height: 100%;
  background: linear-gradient(90deg, var(--a-cyan), var(--a-gold));
}

.hud__speed-tags {
  display: flex;
  gap: 6px;
  min-height: 14px;
  margin-top: 4px;
  font-size: 10px;
  font-weight: 700;
  color: var(--a-cyan);
}

.hud__fps {
  font-size: 11px;
  opacity: 0.75;
}

/* ---------- Killfeed ---------- */
.hud__feed {
  position: absolute;
  top: 12px;
  right: 14px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.hud__feed-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 0;
  background: rgba(11, 16, 34, 0.7);
  font-size: 13px;
  font-weight: 700;
  animation: hud-in 0.2s ease-out;
}

.hud__feed-row--me {
  box-shadow: inset 0 0 0 1px var(--a-gold);
}

.hud__feed-weapon {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.65);
}

@keyframes hud-in {
  from {
    opacity: 0;
    translate: 20px 0;
  }
}

/* ---------- Leben ---------- */
.hud__hp {
  position: absolute;
  left: 16px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.hud__hp-num {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 64px;
  font-family: var(--a-font);
  font-size: 24px;
}
.hud__hp-num img { image-rendering: pixelated; }

.hud__hp-bar {
  width: clamp(60px, 15cqw, 200px);
  height: 12px;
  outline: 2px solid #152031;
  background: rgba(0, 0, 0, 0.5);
  overflow: hidden;
}

.hud__hp-fill {
  height: 100%;
  background: repeating-linear-gradient(90deg, transparent 0 10px, #1e3048 10px 12px),
    linear-gradient(#caf2ab 0 25%, #8dd69d 25% 75%, #549c78 75%);
  transition: width 0.12s;
}

.hud--low .hud__hp-fill {
  background: repeating-linear-gradient(90deg, transparent 0 10px, #40282f 10px 12px),
    linear-gradient(#ffc0a4 0 25%, #f77970 25% 75%, #cd534e 75%);
}

.hud__protect {
  font-size: 10px;
  font-weight: 700;
  color: var(--a-cyan);
}

/* ---------- Munition ---------- */
.hud__ammo {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.hud__ammo-name {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.8;
}

.hud__ammo-num {
  font-family: var(--a-font);
  font-size: 28px;
}

.hud__ammo-num small {
  margin-left: 6px;
  font-size: 12px;
  opacity: 0.6;
}

.hud__ammo-num--low {
  color: var(--a-red);
}

.hud__reload {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  font-weight: 700;
  color: var(--a-gold);
}

.hud__reload > div {
  width: 100px;
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
}

.hud__reload > div > div {
  height: 100%;
  background: var(--a-gold);
}

.hud__slots {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}

.hud__slot {
  padding: 3px 7px;
  border-bottom: 2px solid #536880;
  background: rgba(11, 16, 34, 0.6);
  font-size: 10px;
  font-weight: 700;
  opacity: 0.6;
}

.hud__slot b {
  margin-right: 4px;
  color: var(--a-gold);
}

.hud__slot--active {
  opacity: 1;
  box-shadow: inset 0 0 0 1px var(--a-gold);
}

/* ---------- Ansagen ---------- */
.hud__messages {
  position: absolute;
  top: 26%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.hud__msg {
  font-family: var(--a-font);
  font-size: clamp(16px, 2.6vw, 26px);
  animation: hud-pop 0.35s cubic-bezier(0.2, 1.4, 0.4, 1);
}

.hud__msg--small {
  font-size: 11px;
}

.hud__msg--gold {
  color: var(--a-gold);
  text-shadow: 0 0 14px color-mix(in srgb, var(--a-gold) 60%, transparent);
}

.hud__msg--pink {
  color: var(--a-pink);
  text-shadow: 0 0 14px color-mix(in srgb, var(--a-pink) 60%, transparent);
}

.hud__msg--cyan {
  color: var(--a-cyan);
}

@keyframes hud-pop {
  from {
    opacity: 0;
    scale: 0.6;
  }
}

.hud__countdown {
  position: absolute;
  top: 40%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-family: var(--a-font);
  font-size: 72px;
  color: var(--a-gold);
  text-shadow: 0 0 24px color-mix(in srgb, var(--a-gold) 60%, transparent);
  animation: hud-pop 0.4s cubic-bezier(0.2, 1.4, 0.4, 1);
}

/* ---------- Tod ---------- */
.hud__dead {
  position: absolute;
  left: 50%;
  bottom: 22%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px 28px;
  border: 6px solid transparent;
  border-image: var(--a-window-frame) 4 stretch;
  image-rendering: pixelated;
  background: rgba(11, 16, 34, 0.75);
}

.hud__dead-title {
  font-family: var(--a-font);
  font-size: 20px;
  color: var(--a-red);
}

.hud__dead-by {
  font-size: 14px;
}

.hud__dead-respawn {
  font-size: 12px;
  opacity: 0.7;
}
@container (max-width: 640px) {
  .hud__hp { flex-wrap: wrap; max-width: 120px; gap: 4px; left: 8px; bottom: 8px; }
  .hud__hp-num { font-size: 16px; }
  .hud__ammo { right: 8px; bottom: 8px; }
  .hud__ammo-num { font-size: 20px; }
  .hud__slots { flex-wrap: wrap; justify-content: end; max-width: 52cqw; }
  .hud__speed { width: 85px; }
  .hud__feed { top: 54px; }
}
</style>
