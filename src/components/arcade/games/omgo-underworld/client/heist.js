// Banküberfall in der Welt (Regeln: shared/heists.js).
//
//   approach  Markierung an der Bank; nur jetzt lässt sie sich betreten. Die Crew begleitet dich (gangWorld).
//   lobby     In der Halle: solange du zielst, wächst die Kontrolle und die Bedrohung sinkt (alle Hände hoch);
//             ohne Waffe im Anschlag steigt die Bedrohung – bei 100 % löst jemand den Alarm aus.
//   vault     Am Tresor E: Bohren läuft, solange du in der Nähe bleibst; spätestens jetzt Alarm (3 Sterne).
//             Die Crew sichert die Halle. Beutesäcke landen in deinen Taschen (Gewicht!).
//   escape    Beim Verlassen 4 Sterne (mit Fahrer in der Crew 3). Polizei abhängen → Aufteilung der Beute.
// Festnahme/K.O. lassen den Überfall scheitern (client/crime.js ruft fail()).
import { LANDMARK_BY_ID } from '../shared/districts.js'
import { INTERIORS } from '../shared/interiors.js'
import {
  heistOf,
  drill,
  finishHeist,
  failHeist,
  bagsCarried,
  PHASE_TEXT,
  BANK,
} from '../shared/heists.js'
import { commitCrime } from '../shared/wanted.js'

export function createHeistRuntime({
  store,
  city,
  interiors,
  life,
  audio,
  onEvent,
  getActors,
  wanted,
  combat,
}) {
  const st = () => store.state
  const lm = LANDMARK_BY_ID.bank
  const bankB = city.get(lm.cell[0], lm.cell[1]).buildings.find((b) => b.landmark === 'bank')
  const door = { x: bankB.door.x + bankB.door.nx * 2.2, z: bankB.door.z + bankB.door.nz * 2.2 }
  let drilling = false
  let exited = false

  const inBank = () => interiors.current?.kind === 'bank'

  function alarm(reason) {
    const h = heistOf(st())
    if (!h || h.alarm) return
    h.alarm = true
    commitCrime(wanted, 'robbery', door.x, door.z)
    commitCrime(wanted, 'robbery', door.x, door.z)
    audio.play('alarm')
    onEvent('crime', { name: reason, level: wanted.level })
  }

  /** Darf das Gebäude betreten werden? (Bank nur während eines Überfalls) */
  function canEnter(b) {
    if (b.enter !== 'bank') return true
    const h = heistOf(st())
    return !!h && ['approach', 'lobby', 'vault'].includes(h.phase)
  }

  function startDrill() {
    const h = heistOf(st())
    if (!h || !inBank()) return
    if (h.phase === 'lobby') {
      onEvent('toast', { text: 'Erst die Halle unter Kontrolle bringen (zielen).', kind: 'warn' })
      return
    }
    if (h.phase !== 'vault') return
    drilling = true
    alarm('Banküberfall – Alarm ausgelöst!')
    audio.play('mix')
  }

  function update(dt) {
    const s = st()
    const h = heistOf(s)
    if (!h) return
    const inside = inBank()
    const sim = getActors().player.sim
    if (h.phase === 'approach' && inside) {
      h.phase = 'lobby'
      onEvent('toast', {
        text: 'Alle runter! – Halte die Halle mit der Waffe in Schach.',
        kind: 'warn',
      })
    }
    if (h.phase === 'lobby') {
      if (!inside) return void fail('Abgebrochen – ohne Beute verschwunden.')
      const clerks = life.crowd.peds.filter((p) => p.mode === 'clerk')
      if (combat.pose.aim) {
        h.control = Math.min(1, h.control + dt / 4)
        h.threat = Math.max(0, h.threat - dt * 20)
        for (const p of clerks) p.hands = true
      } else h.threat = Math.min(100, h.threat + dt * 14)
      if (h.threat >= 100) alarm('Jemand hat den stillen Alarm gedrückt!')
      if (h.control >= 1) {
        h.phase = 'vault'
        onEvent('toast', { text: 'Halle unter Kontrolle – an den Tresor (E)!', kind: 'success' })
      }
    }
    if (h.phase === 'vault') {
      if (!inside) {
        h.phase = 'escape'
        drilling = false
      } else if (drilling) {
        const o = interiors.current.origin
        const v = INTERIORS.bank.spots.find((x) => x.id === 'vault')
        if (Math.hypot(o[0] + v.x - sim.x, o[2] + v.z - sim.z) < 2.6) {
          const n = drill(s, dt, Math.random)
          if (n) audio.play('cash')
          if (h.lost && !h.lostWarned) {
            h.lostWarned = true
            onEvent('toast', {
              text: 'Deine Taschen sind voll – mehr Säcke passen nicht.',
              kind: 'warn',
            })
          }
          if (h.drilled >= 1) {
            h.phase = 'escape'
            drilling = false
            onEvent('toast', {
              text: `Tresor leer: ${bagsCarried(s)} Säcke. Raus hier!`,
              kind: 'success',
            })
          }
        }
      }
    }
    if (h.phase === 'escape') {
      if (!inside && !exited) {
        exited = true
        alarm('Banküberfall!')
        // Polizei wartet draußen: mindestens 4 Sterne (mit Fahrer in der Crew 3)
        const target = h.driver ? 3 : 4
        while (wanted.level < target) commitCrime(wanted, 'copAssault', door.x, door.z)
        wanted.lastSeen = { x: door.x, z: door.z }
        onEvent('toast', {
          text: h.driver
            ? 'Der Fahrer wartet – hängt sie ab!'
            : 'Die ganze Stadt sucht dich – hängt sie ab!',
          kind: 'warn',
        })
      }
      if (exited && !inside && wanted.level === 0) {
        if (!bagsCarried(s)) return void fail('Ohne Beute entkommen.')
        const r = finishHeist(s)
        exited = false
        audio.play('missionDone')
        onEvent('heistDone', r)
      }
    }
  }

  function fail(reason) {
    if (!heistOf(st())) return
    failHeist(st(), reason)
    drilling = false
    exited = false
    audio.play('missionFail')
    onEvent('toast', { text: `Banküberfall gescheitert: ${reason}`, kind: 'warn' })
  }

  /** Daten fürs HUD (Auftragsfeld, Fortschritt, Markierung) */
  function hud() {
    const h = heistOf(st())
    if (!h) return null
    const progress =
      h.phase === 'lobby'
        ? {
            label: `Kontrolle ${Math.round(h.control * 100)} % · Bedrohung ${Math.round(h.threat)} %`,
            t: h.control,
            warn: h.threat > 60,
          }
        : h.phase === 'vault' && drilling
          ? { label: `Tresor knacken … ${bagsCarried(st())} Säcke`, t: h.drilled }
          : null
    return {
      mission: {
        title: 'Banküberfall',
        text: PHASE_TEXT[h.phase],
        left: 9999,
        target: h.phase === 'approach' ? { ...door, label: BANK.name } : null,
        icon: 'mdi-bank',
      },
      progress,
    }
  }

  return { update, canEnter, startDrill, fail, hud, door }
}
