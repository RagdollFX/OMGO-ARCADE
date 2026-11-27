<!-- Steuerungsübersicht (nur Belegungen, die im Spiel tatsächlich etwas tun). -->
<script setup>
const groups = [
  {
    title: 'Zu Fuß',
    rows: [
      [['W', 'A', 'S', 'D'], 'Bewegen (relativ zur Kamera)'],
      [['Shift'], 'Sprinten (kostet Ausdauer)'],
      [['Alt'], 'Gehen'],
      [['C'], 'Schleichen an/aus'],
      [['Leertaste'], 'Ausweichrolle'],
      [
        ['E'],
        'Einsteigen/Aufbrechen, Gebäude betreten, Theke/Geräte, Ware anbieten, eigene Leute ansprechen',
      ],
    ],
  },
  {
    title: 'Kampf & Unterwelt',
    rows: [
      [['Rechte Maustaste'], 'Zielen (Figur blickt zum Mauszeiger)'],
      [['Linke Maustaste'], 'Schießen bzw. Schlagen'],
      [['F'], 'Nahkampf'],
      [['R'], 'Nachladen'],
      [['1', '2', '3', '4', '5'], 'Fäuste, Schläger, Pistole, MP, Schrotflinte'],
      [['I', 'Tab'], 'Inventar'],
      [['H'], 'Handy (Aufträge)'],
      [['G'], 'Gang-Menü (Leute, Gebiete, Einsätze, Diplomatie) – auch über das Handy'],
    ],
  },
  {
    title: 'Im Auto',
    rows: [
      [['W'], 'Gas'],
      [['S'], 'Bremsen / Rückwärts'],
      [['A', 'D'], 'Lenken'],
      [['Leertaste'], 'Handbremse (Drift)'],
      [['E'], 'Aussteigen'],
    ],
  },
  {
    title: 'Controller',
    rows: [
      [['Linker Stick'], 'Bewegen (analog) bzw. Lenken'],
      [['RT', 'LT'], 'Gas / Bremse (analog)'],
      [['A'], 'Ausweichrolle bzw. Handbremse'],
      [['Y'], 'Ein- und Aussteigen'],
      [['LB'], 'Sprinten (oder L3)'],
      [['B'], 'Schleichen an/aus'],
      [['Rechter Stick'], 'Kamera drehen und zoomen (beim Zielen: ausrichten)'],
      [['LT', 'RT'], 'Zu Fuß: zielen (weiche Zielerfassung) / schießen'],
      [['X', 'RB'], 'Nahkampf / Nachladen'],
      [['Steuerkreuz ←→'], 'Waffe wechseln'],
      [['Steuerkreuz ↑↓'], 'Handy / Inventar'],
      [['Start', 'Back'], 'Pause / Stadtkarte'],
      [['Steuerkreuz', 'A', 'B'], 'In Menüs: wählen, bestätigen, zurück'],
    ],
  },
  {
    title: 'Kamera & Menüs',
    rows: [
      [['Mausrad'], 'Zoom'],
      [['Q', 'Y'], 'Kamera drehen (oder mittlere Maustaste ziehen)'],
      [['M'], 'Stadtkarte'],
      [['F3'], 'Leistungsanzeige'],
      [['ESC'], 'Pause'],
    ],
  },
]
</script>

<template>
  <div>
    <h2>Steuerung</h2>
    <div class="uw-controls">
      <template v-for="g in groups" :key="g.title">
        <h3>{{ g.title }}</h3>
        <template v-for="[keys, text] in g.rows" :key="text">
          <div class="keys">
            <span v-for="k in keys" :key="k" class="uw-key">{{ k }}</span>
          </div>
          <div>{{ text }}</div>
        </template>
      </template>
    </div>
  </div>
</template>
