// Vuetify-Konfiguration (Komponenten, Standardwerte, Hausfarben). Gemeinsam genutzt von der
// Creative-Manager-App (main.js) und der eigenständigen Arcade-Seite (arcade-main.js).
// Die CSS-Variablen aus styles/overrides.css müssen vorher importiert sein.

import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'

const themeColor = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim()

export function createAppVuetify() {
  return createVuetify({
    components,
    directives,
    // Einheitliche runde Checkbox-Icons für alle Checkboxen
    defaults: {
      VCheckbox: {
        falseIcon: 'mdi-checkbox-blank-circle-outline',
        trueIcon: 'mdi-checkbox-marked-circle',
      },
      VCheckboxBtn: {
        falseIcon: 'mdi-checkbox-blank-circle-outline',
        trueIcon: 'mdi-checkbox-marked-circle',
      },
    },
    // Das Theme wird aus den zentral definierten CSS-Variablen geladen.
    // Vuetify braucht aufgeloeste Farbwerte statt var(--color-*).
    theme: {
      defaultTheme: 'omgTheme',
      themes: {
        omgTheme: {
          dark: false,
          colors: {
            primary: themeColor('primary'),
            'on-primary': themeColor('on-primary'),
            secondary: themeColor('secondary'),
            'on-secondary': themeColor('on-secondary'),
            info: themeColor('info'),
            'on-info': themeColor('on-info'),
            background: themeColor('background'),
            surface: themeColor('surface'),
          },
        },
        // Dunkle Variante mit denselben Hausfarben, für die Arcade-Spiele (v-theme-provider theme="omgDark")
        omgDark: {
          dark: true,
          colors: {
            primary: themeColor('primary'),
            'on-primary': themeColor('on-primary'),
            secondary: themeColor('secondary'),
            'on-secondary': themeColor('on-secondary'),
            info: themeColor('info'),
            'on-info': themeColor('on-info'),
            background: '#0b1022',
            surface: '#131a33',
          },
        },
      },
    },
  })
}
