// Spiele im OMG Arcade. Ein neues Spiel bekommt hier einen Eintrag:
//   id        – eindeutiger Name
//   title     – Anzeige unter dem Icon
//   icon      – quadratisches Bild (wird als Automaten-Karte angezeigt)
//   component – Vue-Komponente des Spiels, per Import erst beim Start geladen.
//               Sie füllt den Bildschirm des Automaten und meldet mit emit('exit') "zurück zum Arcade".
//   highscore – liest den persönlichen Highscore, unit = Einheit dazu
//   minHeight – optional: Höhe in px, für die die Oberfläche des Spiels gebaut ist. Ist der Bildschirm
//               des Automaten niedriger, wird das Spiel in dieser Höhe gerendert und verkleinert
//               (wie ein echter Automat mit fester Auflösung) – so passt alles ohne Scrollen.
// Einträge mit comingSoon: true sind Platzhalter, bis echte Spiele dazukommen.
// Credits, Cases und Inventar laufen bei jedem Spiel über den gemeinsamen ArcadeStore (stores/arcade.js):
// Das Spiel meldet sich beim Start mit store.registerGame(...) an (Beispiel: omgo-warfare/meta/profile.js).
import { defineAsyncComponent } from 'vue'
import { useArcadeStore } from '../../stores/arcade.js'
import { progressStorage } from './core/account.js'
import omgoDashIcon from './games/omgo-dash/icon.png'
import omgoZombiesIcon from './games/omgo-zombies/icon.png'
import omgoMemoryIcon from './games/omgo-memory/icon.png'
import omgoWarfareIcon from './games/omgo-warfare/icon.png'
import omgoRacingIcon from './games/omgo-racing/icon.png'
import omgoPetsIcon from './games/omgo-pets/icon.png'
import omgoFarmIcon from './games/omgo-farm/icon.png'
import omgoUnderworldIcon from './games/omgo-underworld/icon.png'
import omgoSliceIcon from './games/omgo-slice/icon.png'
import omgoCrawlerIcon from './games/omgo-crawler/icon-crawler.png'

function readNumber(key) {
  try {
    return Number(progressStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

export const games = [
  {
    id: 'omgo-dash',
    title: 'OMGO-DASH',
    icon: omgoDashIcon,
    component: defineAsyncComponent(() => import('./games/omgo-dash/OmgoDash.vue')),
    highscore: () => readNumber('omg-run-best-endless'),
    unit: 'm',
  },
  {
    id: 'omgo-zombies',
    title: 'OMGO ZOMBIES',
    icon: omgoZombiesIcon,
    component: defineAsyncComponent(() => import('./games/omgo-zombies/OmgoZombies.vue')),
    highscore: () => readNumber('omg-zombies-best'),
    unit: 'PTS',
  },
  {
    // Memory mit Creative-Vorschaubildern aus public/thumbs (ohne Creative-Manager-API).
    // Die Artifact-Version enthält nur eine Auswahl davon (scripts/build-artifact.mjs).
    id: 'omgo-memory',
    title: 'OMGO MEMORY',
    icon: omgoMemoryIcon,
    component: defineAsyncComponent(() => import('./games/omgo-memory/OmgoMemory.vue')),
    highscore: () => readNumber('omg-memory-best'),
    unit: 'PTS',
  },
  {
    // Obst schneiden vor einer Holzwand: exakte Schnitte an der Klinge, Saft und nasse Flecken auf dem Holz
    id: 'omgo-slice',
    title: 'OMGO SLICE',
    icon: omgoSliceIcon,
    component: defineAsyncComponent(() => import('./games/omgo-slice/OmgoSlice.vue')),
    highscore: () => readNumber('omg-slice-best'),
    unit: 'PTS',
  },
  {
    // 3D-Arena-Shooter: Solo gegen Bots oder LAN-Multiplayer (server/warfare-server.mjs)
    id: 'omgo-warfare',
    title: 'OMGO WARFARE',
    icon: omgoWarfareIcon,
    component: defineAsyncComponent(() => import('./games/omgo-warfare/OmgoWarfare.vue')),
    // Statistiken liegen im gemeinsamen ArcadeStore
    highscore: () => useArcadeStore().gameStats('omgo-warfare').bestKills ?? 0,
    unit: 'KILLS',
    minHeight: 720,
  },
  {
    // 3D-Kart-Racer: offline gegen Bots (Quick Race, Grand Prix, Time Trial) oder LAN-Multiplayer
    // über denselben Arena-Server wie OMGO WARFARE (server/racing-lobby.mjs)
    id: 'omgo-racing',
    title: 'OMGO RACING',
    icon: omgoRacingIcon,
    component: defineAsyncComponent(() => import('./games/omgo-racing/OmgoRacing.vue')),
    highscore: () => useArcadeStore().gameStats('omgo-racing').wins ?? 0,
    unit: 'WINS',
    minHeight: 760,
  },
  {
    // Virtuelles Haustier: Pet Hub im Arcade. Credits/Cases/Inventar über den ArcadeStore.
    id: 'omgo-pets',
    title: 'OMGO PETS',
    icon: omgoPetsIcon,
    component: defineAsyncComponent(() => import('./games/omgo-pets/OmgoPets.vue')),
    highscore: () => useArcadeStore().gameStats('omgo-pets').bestCatch ?? 0,
    unit: 'TREATS',
    minHeight: 560,
  },
  {
    // Gemütliches isometrisches Micro-Voxel-Farming: Beete, Pflanzen, Tiere, Tag-Nacht, Wetter und Ausbau.
    // Langfristiger Spielstand (eigener Speicherschlüssel), Farm-Taler als eigene Währung; globale Credits
    // nur über Meilensteine und gedeckelte Tagesaufgaben (games/omgo-farm/meta/farmStore.js).
    id: 'omgo-farm',
    title: 'OMGO FARM',
    icon: omgoFarmIcon,
    component: defineAsyncComponent(() => import('./games/omgo-farm/OmgoFarm.vue')),
    highscore: () => useArcadeStore().gameStats('omgo-farm').bestDay ?? 0,
    unit: 'DAYS',
    minHeight: 620,
  },
  {
    // First-Person-Dungeon-Slayer im Pixel-Look: Gegner mit abtrennbaren Körperteilen, viel Blut, Ebene um Ebene
    // tiefer (alle 5 Ebenen ein Boss). Rekord im Arcade-Account, Credits nach jedem Run (gedeckelt).
    id: 'omgo-crawler',
    title: 'OMGO CRAWLER',
    icon: omgoCrawlerIcon,
    component: defineAsyncComponent(() => import('./games/omgo-crawler/OmgoCrawler.vue')),
    highscore: () => readNumber('omg-crawler-best'),
    unit: 'PTS',
  },
]
