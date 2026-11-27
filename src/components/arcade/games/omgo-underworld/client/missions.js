// Laufzeit der Aufträge (shared/missions.js): Ankunft an Zielpunkten, Gegner für Abrechnungen, Zeitlimit,
// Abschluss/Fehlschlag. Die Spiellogik bleibt in shared/missions.js – hier nur die Verbindung zur Welt.
// Milestone 5: Sabotage (vor Ort ausharren), Lieutenant (Leibwächter einer KI-Gang), Eskorte (Kontaktmann folgt,
// Hinterhalt unterwegs), Konvoi (Gang-Transporter fährt eine Route, zerschießen, Besatzung ausschalten).
import {
  missionsOf,
  missionEvent,
  missionTarget,
  missionText,
  missionLeft,
  ensureOffers,
  acceptOffer,
  abandonMission,
} from '../shared/missions.js'
import { RIVAL_BY_ID } from '../shared/gangs.js'

export function createMissionRuntime({ store, city, forces, audio, onEvent, consumeVehicle }) {
  const st = () => store.state
  let checkT = 0
  let targetUnit = null
  let vip = null
  let convoy = null
  let holdT = 0
  const alarm = new Set() // alarmierte Gruppen (Wachen einer Abrechnung)
  const gangSkin = (gang, heavy) =>
    `char:gang:${RIVAL_BY_ID[gang].color.replace('#', '')}:${heavy ? 1 : 0}:1`

  function result(res) {
    if (!res) return
    if (res.note) onEvent('toast', { text: res.note, kind: 'info' })
    if (res.done) {
      audio.play('missionDone')
      onEvent('mission', { done: true, title: res.mission.title, reward: res.reward, rep: res.rep })
      cleanup()
    } else if (res.fail) {
      audio.play('missionFail')
      onEvent('mission', { fail: res.fail, title: res.mission.title })
      cleanup()
    }
    if (res.consumeVehicle) consumeVehicle()
  }

  function cleanup() {
    targetUnit = null
    alarm.clear()
    holdT = 0
    if (vip) {
      const n = forces.units.indexOf(vip)
      if (n >= 0 && vip.mode !== 'dead') forces.units.splice(n, 1)
      vip = null
    }
    if (convoy) {
      if (forces.cars.includes(convoy)) forces.removeCar(convoy)
      convoy = null
    }
  }

  /** Abrechnung: Boss und Wachen am Zielpunkt aufstellen */
  function spawnHit(m) {
    const t = m.data.spot
    const group = m.id
    // Lieutenant einer KI-Gang: ihre Leute in Gangfarben, sofort feindlich
    const rival = m.data.rival
      ? { gang: m.data.gang, hostile: true, fightHostile: true, aggro: false }
      : null
    targetUnit = rival
      ? forces.spawnUnit('rivalHeavy', t.x, t.z, {
          ...rival,
          group,
          target: true,
          hp: 170,
          skin: gangSkin(m.data.gang, true),
          mode: 'guard',
        })
      : forces.spawnUnit('boss', t.x, t.z, { group, target: true, yaw: Math.random() * 6 })
    for (let n = 0; n < m.data.guards; n++) {
      const a = (n / m.data.guards) * Math.PI * 2
      const x = t.x + Math.sin(a) * 3.2
      const z = t.z + Math.cos(a) * 3.2
      if (rival)
        forces.spawnUnit('rival', x, z, {
          ...rival,
          group,
          yaw: a,
          skin: gangSkin(m.data.gang, false),
          mode: 'guard',
        })
      else forces.spawnUnit('thug', x, z, { group, yaw: a })
    }
    m.data.spawned = true
  }

  /** Konvoi: Transporter der KI-Gang auf seiner Route */
  function spawnConvoy(m) {
    const [gx, gz] = m.data.route[0]
    const g = m.data.gang
    convoy = forces.spawnCar(gx, gz, {
      faction: 'rival',
      route: m.data.route.slice(1),
      model: { type: 'delivery', paint: 0 },
      hp: 260,
      crew: 3,
      crewType: 'rival',
      keep: true,
      siren: false,
      mission: m.id,
      unitExtra: {
        gang: g,
        hostile: true,
        fightHostile: true,
        aggro: true,
        group: m.id,
        skin: gangSkin(g, false),
      },
    })
    m.data.spawned = true
  }

  /** Zerschossener Konvoi (client/crime.js) */
  function convoyStopped(car) {
    const m = missionsOf(st()).active
    if (!m || m.kind !== 'convoy' || car !== convoy) return
    result(missionEvent(st(), { type: 'convoyStopped' }))
  }

  /**
   * Pro Bild. p: { x, z, driving: { type, cond } | null, speed, inside }
   */
  function update(dt, p) {
    const m = missionsOf(st()).active
    if (!m) return
    checkT -= dt
    if (checkT > 0) return
    checkT = 0.2
    if (missionLeft(st(), m) < 0) return result(missionEvent(st(), { type: 'tick' }))
    if (p.inside) return
    // Konvoi: Fahrzeug erscheint am Start der Route, das Ziel wandert mit
    if (m.kind === 'convoy') {
      if (!m.data.spawned || (!convoy && !m.data.stopped)) spawnConvoy(m)
      if (convoy) m.data.pos = { x: convoy.x, z: convoy.z, label: 'Konvoi' }
      // steht der Transporter (zerschossen – egal von wem), steigt die Besatzung aus
      if (convoy && convoy.mode === 'parked' && !m.data.stopped)
        result(missionEvent(st(), { type: 'convoyStopped' }))
      if (m.data.stopped) {
        const crew = forces.units.filter((u) => u.group === m.id)
        if (crew.length && crew.every((u) => u.mode === 'dead'))
          result(missionEvent(st(), { type: 'targetDown' }))
      }
      return
    }
    // Eskorte: Kontaktmann tot? Hinterhalt auf halbem Weg
    if (m.kind === 'escort' && m.stage === 1) {
      if (!vip) {
        // nach dem Laden: der Kontaktmann wartet beim Spieler
        vip = forces.spawnUnit('dealer', p.x + 1, p.z + 1, {
          mode: 'follow',
          base: 'follow',
          slot: 1,
          vip: true,
          skin: 'char:npc5',
          hp: 90,
        })
      }
      if (vip.mode === 'dead') return result(missionEvent(st(), { type: 'vipDown' }))
      const drop = m.data.drop
      const total = Math.hypot(drop.x - m.data.pickup.x, drop.z - m.data.pickup.z)
      if (!m.data.ambushed && Math.hypot(drop.x - p.x, drop.z - p.z) < total * 0.55) {
        m.data.ambushed = true
        const a = Math.atan2(drop.x - p.x, drop.z - p.z)
        for (let n = 0; n < 3; n++) {
          const off = a + (n - 1) * 0.5
          forces.spawnUnit('thug', p.x + Math.sin(off) * 24, p.z + Math.cos(off) * 24, {
            mode: 'fight',
            group: m.id,
            aggro: true,
          })
        }
        onEvent('toast', { text: 'Hinterhalt! Schütze den Kontaktmann!', kind: 'warn' })
      }
    }
    const t = missionTarget(m)
    if (t) {
      const d = Math.hypot(t.x - p.x, t.z - p.z)
      if (m.kind === 'sabotage') {
        // vor Ort ausharren (zu Fuß)
        if (d < 2.6 && !p.driving) {
          holdT += 0.2
          if (holdT >= m.data.hold) result(missionEvent(st(), { type: 'sabotaged' }))
        } else holdT = 0
      } else if (m.kind === 'hit' || m.kind === 'lieutenant') {
        if (m.stage === 0 && d < 45) {
          result(missionEvent(st(), { type: 'near' }))
          spawnHit(m)
          onEvent('toast', {
            text: `${m.data.name} ist hier. Seine Leute sind bewaffnet.`,
            kind: 'warn',
          })
        }
      } else if (d < (p.driving ? 6 : 2.6) && (!p.driving || p.speed < 4)) {
        const vipNear = !!vip && Math.hypot(vip.x - t.x, vip.z - t.z) < 8
        const res = missionEvent(st(), { type: 'arrive', vehicle: p.driving, vipNear })
        if (res?.spawnVip)
          vip = forces.spawnUnit('dealer', p.x + 1.2, p.z + 1.2, {
            mode: 'follow',
            base: 'follow',
            slot: 1,
            vip: true,
            skin: 'char:npc5',
            hp: 90,
          })
        result(res)
      }
    }
    // Abrechnung: Ziel ausgeschaltet? (Wachen werden gemeinsam alarmiert)
    if ((m.kind === 'hit' || m.kind === 'lieutenant') && m.stage === 1) {
      if (!m.data.spawned) spawnHit(m)
      for (const u of forces.units) if (u.group === m.id && u.aggro) alarm.add(m.id)
      if (targetUnit && targetUnit.mode === 'dead')
        result(missionEvent(st(), { type: 'targetDown' }))
    }
  }

  /** Verkauf an einen Passanten (für "Kundschaft") */
  const sale = (district) => result(missionEvent(st(), { type: 'sale', district }))
  const busted = () => result(missionEvent(st(), { type: 'busted' }))

  function accept(id) {
    const res = acceptOffer(st(), id)
    if (res.ok) {
      audio.play('phone')
      onEvent('toast', { text: `Auftrag angenommen: ${res.mission.title}`, kind: 'info' })
    }
    return res
  }
  function abandon() {
    result(abandonMission(st()))
  }

  /** Fortschrittsanzeige (Sabotage) */
  function progress() {
    const m = missionsOf(st()).active
    if (m?.kind === 'sabotage' && holdT > 0) return { label: 'Sabotage …', t: holdT / m.data.hold }
    if (m?.kind === 'convoy' && convoy && !m.data.stopped)
      return {
        label: `Konvoi: ${Math.max(0, Math.round(convoy.hp))} HP`,
        t: 1 - Math.max(0, convoy.hp) / 260,
        warn: true,
      }
    return null
  }

  /** HUD: Ziel, Text, Restzeit */
  function hud() {
    const m = missionsOf(st()).active
    if (!m) return null
    return {
      title: m.title,
      text: missionText(m),
      left: Math.max(0, missionLeft(st(), m)),
      target: missionTarget(m),
      icon: m.icon,
    }
  }

  return {
    update,
    sale,
    busted,
    convoyStopped,
    progress,
    accept,
    abandon,
    hud,
    alarm,
    offers: () => ensureOffers(st(), city),
    get active() {
      return missionsOf(st()).active
    },
  }
}
