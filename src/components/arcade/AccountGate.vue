<!--
  OMGO ARCADE: Anmelden bzw. Account erstellen (Benutzername + Passwort), im Look des Automaten-Bildschirms.
  Mit Account liegt der Fortschritt in der Datenbank des Arena-Servers (core/account.js, server/accounts.mjs);
  als Gast nur im localStorage dieses Browsers. Danach lädt die Seite neu und öffnet den Automaten wieder.
-->
<script setup>
import { ref, computed, nextTick, onMounted } from 'vue'
import { account, login, register, retryConnection, loginAsGuest, connectToServer } from './core/account.js'
import { CAN_CHOOSE_SERVER, arenaServer, normalizeServer } from './core/hosting.js'
import SynthwaveBackdrop from './SynthwaveBackdrop.vue'

const mode = ref('login') // login | register
const username = ref('')
const password = ref('')
const password2 = ref('')
const busy = ref(false)
const error = ref('')
const nameRef = ref(null)
const serverRef = ref(null)

// Nur GitHub Pages: Adresse des Arena-Servers (z. B. der Cloudflare-Link aus OMGO-Arena-online.bat)
const currentServer = arenaServer()
const server = ref(currentServer ? `https://${new URL(currentServer).host}` : '')
const serverValid = computed(() => !CAN_CHOOSE_SERVER || !!normalizeServer(server.value))
const serverHint = computed(() => {
  if (!CAN_CHOOSE_SERVER) return ''
  if (!server.value.trim()) return 'Für Login und Multiplayer: Server-Link eintragen (z. B. https://…trycloudflare.com)'
  if (!normalizeServer(server.value)) return 'Ungültige Server-Adresse'
  if (location.protocol === 'https:' && normalizeServer(server.value).startsWith('ws:')) return 'Die Seite läuft über HTTPS – der Server-Link muss mit https:// beginnen'
  return ''
})
const serverArg = () => (CAN_CHOOSE_SERVER ? server.value : undefined)

function playAsGuest() {
  loginAsGuest(CAN_CHOOSE_SERVER && server.value.trim() ? server.value : undefined)
}

function reconnect() {
  if (CAN_CHOOSE_SERVER && serverValid.value) connectToServer(server.value)
  else retryConnection()
}

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,16}$/
const PASSWORD_MIN = 8

const canSubmit = computed(() => {
  if (busy.value || !username.value.trim() || !password.value || !serverValid.value) return false
  if (mode.value === 'register') return USERNAME_RE.test(username.value.trim()) && password.value.length >= PASSWORD_MIN && password.value === password2.value
  return true
})

const hint = computed(() => {
  if (serverHint.value) return serverHint.value
  if (mode.value !== 'register') return ''
  const name = username.value.trim()
  if (name && !USERNAME_RE.test(name)) return 'Name: 3–16 Zeichen (A–Z, 0–9, . _ -)'
  if (password.value && password.value.length < PASSWORD_MIN) return `Passwort: mindestens ${PASSWORD_MIN} Zeichen`
  if (password2.value && password.value !== password2.value) return 'Die Passwörter stimmen nicht überein'
  return ''
})

function switchMode(next) {
  mode.value = next
  error.value = ''
  password.value = ''
  password2.value = ''
  nextTick(() => nameRef.value?.focus())
}

async function submit() {
  if (!canSubmit.value) return
  busy.value = true
  error.value = ''
  try {
    if (mode.value === 'register') await register(username.value.trim(), password.value, serverArg())
    else await login(username.value.trim(), password.value, serverArg())
    // Erfolg: die Seite lädt neu
  } catch (err) {
    error.value = err.message
    busy.value = false
  }
}

onMounted(() => (CAN_CHOOSE_SERVER && !server.value ? serverRef.value : nameRef.value)?.focus())
</script>

<template>
  <div class="gate">
    <!-- Derselbe Synthwave-Canyon wie in der Spielauswahl -->
    <SynthwaveBackdrop />

    <div v-if="account.status === 'offline'" class="gate__panel">
      <div class="gate__title">SERVER OFFLINE</div>
      <p class="gate__text">
        Der Arcade-Server ist gerade nicht erreichbar. Dein Fortschritt liegt dort – ohne Server kann nicht gespielt werden.
        <template v-if="CAN_CHOOSE_SERVER">Hat sich der Link geändert? Trag den neuen ein.</template>
      </p>
      <label v-if="CAN_CHOOSE_SERVER" class="gate__field" @keydown.stop>
        <span>SERVER</span>
        <input v-model="server" name="server" placeholder="https://….trycloudflare.com" spellcheck="false" autocapitalize="off" @keydown.enter="reconnect" />
      </label>
      <button type="button" class="gate__btn" :disabled="!serverValid" @click="reconnect">
        {{ CAN_CHOOSE_SERVER && server.trim() && normalizeServer(server) !== currentServer ? 'VERBINDEN' : 'ERNEUT VERSUCHEN' }}
      </button>
      <button type="button" class="gate__link" @click="loginAsGuest()">Als Gast spielen (Fortschritt nur in diesem Browser)</button>
    </div>

    <form v-else class="gate__panel" autocomplete="on" @submit.prevent="submit" @keydown.stop>
      <div class="gate__title">{{ mode === 'login' ? 'PLAYER LOGIN' : 'NEW PLAYER' }}</div>
      <p class="gate__text">
        {{
          mode === 'login'
            ? 'Melde dich mit deinem Arcade-Account an. Credits, Items und Spielstände werden auf dem Server gespeichert.'
            : 'Erstelle deinen Account. Der Benutzername ist auch dein Name im Multiplayer.'
        }}
      </p>

      <label v-if="CAN_CHOOSE_SERVER" class="gate__field">
        <span>SERVER</span>
        <input
          ref="serverRef"
          v-model="server"
          name="server"
          placeholder="https://….trycloudflare.com"
          spellcheck="false"
          autocapitalize="off"
        />
      </label>
      <label class="gate__field">
        <span>BENUTZERNAME</span>
        <input
          ref="nameRef"
          v-model="username"
          name="username"
          autocomplete="username"
          maxlength="16"
          spellcheck="false"
          autocapitalize="off"
        />
      </label>
      <label class="gate__field">
        <span>PASSWORT</span>
        <input
          v-model="password"
          type="password"
          name="password"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          maxlength="128"
        />
      </label>
      <label v-if="mode === 'register'" class="gate__field">
        <span>PASSWORT WIEDERHOLEN</span>
        <input v-model="password2" type="password" name="password2" autocomplete="new-password" maxlength="128" />
      </label>

      <p v-if="error" class="gate__error" role="alert">{{ error }}</p>
      <p v-else-if="hint" class="gate__hint">{{ hint }}</p>

      <button type="submit" class="gate__btn" :disabled="!canSubmit">
        {{ busy ? 'BITTE WARTEN …' : mode === 'login' ? 'PRESS START' : 'ACCOUNT ERSTELLEN' }}
      </button>

      <button v-if="mode === 'login'" type="button" class="gate__link" @click="switchMode('register')">
        Noch keinen Account? Jetzt erstellen
      </button>
      <button v-else type="button" class="gate__link" @click="switchMode('login')">Schon registriert? Anmelden</button>

      <div class="gate__or">ODER</div>
      <button type="button" class="gate__btn gate__btn--guest" :disabled="busy" @click="playAsGuest">ALS GAST SPIELEN</button>
      <p class="gate__hint">Als Gast wird dein Fortschritt nur in diesem Browser gespeichert.</p>
    </form>
  </div>
</template>

<style scoped>
.gate {
  position: relative;
  display: grid;
  place-items: safe center;
  height: 100%;
  padding: 10px 16px;
  overflow-y: auto;
  background: #160a4a;
  font-family: var(--arcade-font);
}

.gate__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: min(420px, 100%);
  padding: 16px 20px 12px;
  border: 2px solid var(--arcade-blue);
  border-radius: 6px;
  background: rgba(5, 8, 24, 0.82);
  backdrop-filter: blur(4px);
  box-shadow:
    0 0 18px color-mix(in srgb, var(--arcade-blue) 45%, transparent),
    inset 0 0 24px rgba(0, 0, 0, 0.6);
}

.gate__title {
  text-align: center;
  font-size: 16px;
  color: var(--arcade-gold);
  text-shadow: 0 0 10px var(--arcade-gold-glow);
}

.gate__text {
  margin: 0;
  font-family: 'Arcade Sans', sans-serif;
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  color: rgba(255, 255, 255, 0.75);
}

.gate__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 9px;
  color: var(--arcade-blue);
}

.gate__field input {
  padding: 7px 10px;
  border: 2px solid color-mix(in srgb, var(--arcade-blue) 55%, transparent);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-family: var(--arcade-font);
  font-size: 12px;
  letter-spacing: 0.06em;
  outline: none;
  user-select: text;
}

.gate__field input:focus {
  border-color: var(--arcade-gold);
  box-shadow: 0 0 10px var(--arcade-gold-glow);
}

.gate__error,
.gate__hint {
  margin: 0;
  font-family: 'Arcade Sans', sans-serif;
  font-size: 13px;
  text-align: center;
}

.gate__error {
  color: #ff5a7a;
}

.gate__hint {
  color: rgba(255, 255, 255, 0.6);
}

.gate__btn {
  margin-top: 2px;
  padding: 10px;
  border: 0;
  border-radius: 4px;
  background: var(--arcade-gold);
  color: #1a1030;
  font-family: var(--arcade-font);
  font-size: 12px;
  cursor: pointer;
  box-shadow: 0 0 14px var(--arcade-gold-glow);
}

.gate__btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.gate__btn:not(:disabled):hover {
  filter: brightness(1.1);
}

.gate__link {
  border: 0;
  background: none;
  color: var(--arcade-blue);
  font-family: 'Arcade Sans', sans-serif;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

.gate__or {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 9px;
  color: rgba(255, 255, 255, 0.5);
}

.gate__or::before,
.gate__or::after {
  content: '';
  flex: 1;
  border-top: 1px solid rgba(255, 255, 255, 0.2);
}

.gate__btn--guest {
  margin-top: 0;
  border: 2px solid var(--arcade-blue);
  background: transparent;
  color: var(--arcade-blue);
  box-shadow: 0 0 10px color-mix(in srgb, var(--arcade-blue) 40%, transparent);
}
</style>
