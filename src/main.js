// Einstiegspunkt der OMGO-Arcade-Seite (index.html): der Arcade-Automat mit allen Spielen.

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import 'vuetify/styles'
import './styles/overrides.css'
import '@mdi/font/css/materialdesignicons.css'
import { createAppVuetify } from './vuetify.js'
import ArcadeStandalone from './components/arcade/ArcadeStandalone.vue'

const app = createApp(ArcadeStandalone)

app.use(createPinia())
app.use(createAppVuetify())

app.mount('#app')
