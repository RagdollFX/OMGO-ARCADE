// Meilensteine mit einmaliger Belohnung in globalen Arcade-Credits (gemeinsames Credit-System, ArcadeStore).
//
// Ingame-Dollar werden nie in Credits umgetauscht. Credits gibt es nur, wenn eine Bedingung im Spielstand erfüllt ist;
// die Auszahlung wird zusätzlich im ArcadeStore vermerkt (Statistik "ms:<id>"), damit ein neues Spiel dieselben
// Meilensteine nicht erneut auszahlt (meta/store.js).
//
// Die Bedingungen lesen Bereiche des Spielstands: Gang, Mitarbeiter, automatisierte Produktion und Territorien
// (Milestone 4), Immobilien (Milestone 5 – bis dahin schlicht nicht erfüllt).
export const MILESTONES = [
  {
    id: 'first-property',
    title: 'Erste eigene Immobilie',
    credits: 15,
    when: (s) => (s.properties?.length ?? 0) >= 1,
  },
  {
    id: 'first-dealer',
    title: 'Erster eigener Dealer',
    credits: 15,
    when: (s) => (s.crew ?? []).some((m) => m.role === 'dealer'),
  },
  { id: 'gang-founded', title: 'Eigene Gang gegründet', credits: 30, when: (s) => !!s.gang },
  {
    id: 'first-automation',
    title: 'Erste automatisierte Produktion',
    credits: 25,
    when: (s) => !!s.gang?.automated,
  },
  {
    id: 'first-territory',
    title: 'Erstes Territorium erobert',
    credits: 35,
    when: (s) => (s.territories ?? []).some((t) => t.owner === 'player'),
  },
  {
    id: 'net-100k',
    title: '100.000 $ verdient',
    credits: 25,
    when: (s) => (s.stats?.cashEarned ?? 0) >= 100000,
  },
  {
    id: 'kingpin',
    title: 'Kingpin: die halbe Stadt kontrolliert',
    credits: 100,
    when: (s) => (s.territories ?? []).filter((t) => t.owner === 'player').length >= 12,
  },
]
export const MILESTONE_BY_ID = Object.fromEntries(MILESTONES.map((m) => [m.id, m]))

/** Neu erfüllte Meilensteine (noch nicht im Spielstand vermerkt) */
export function newMilestones(state) {
  const done = new Set(state.milestones)
  return MILESTONES.filter((m) => !done.has(m.id) && m.when(state))
}
