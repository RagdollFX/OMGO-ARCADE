// Wetter (reine Logik): je Spieltag ein deterministischer Plan aus Abschnitten [ab Minute, Wetterlage].
//
// Wetterlagen bestimmen Zielwerte für Bewölkung, Regen, Nebel und Gewitter; die Darstellung blendet weich
// dorthin über (client/engine.js). Nebel nur am Morgen, Gewitter selten und meist am Nachmittag/Abend.
import { CITY } from './config.js'
import { createRng, hash2 } from '../../omgo-farm/shared/rng.js'

export const WEATHER = {
  clear: { name: 'Klar', icon: 'mdi-white-balance-sunny', cloud: 0, rain: 0, fog: 0, storm: 0 },
  cloudy: {
    name: 'Bewölkt',
    icon: 'mdi-weather-cloudy',
    cloud: 0.85,
    rain: 0,
    fog: 0.05,
    storm: 0,
  },
  rain: { name: 'Regen', icon: 'mdi-weather-pouring', cloud: 1, rain: 0.75, fog: 0.15, storm: 0 },
  storm: {
    name: 'Gewitter',
    icon: 'mdi-weather-lightning-rainy',
    cloud: 1,
    rain: 1,
    fog: 0.2,
    storm: 1,
  },
  fog: { name: 'Nebel', icon: 'mdi-weather-fog', cloud: 0.5, rain: 0, fog: 1, storm: 0 },
}
export const WEATHER_IDS = Object.keys(WEATHER)

const pick = (rng, table) => {
  let sum = 0
  for (const w of Object.values(table)) sum += w
  let r = rng() * sum
  for (const [k, w] of Object.entries(table)) if ((r -= w) <= 0) return k
  return 'clear'
}

/** Plan eines Tages: [[ab Minute, Wetterlage], …] – gleicher Seed + Tag = gleicher Plan */
export function weatherPlan(day, seed = CITY.seed) {
  const rng = createRng((hash2(day, 77, seed) * 4294967296) >>> 0)
  const plan = []
  // Morgen: manchmal Nebel
  plan.push([0, rng() < 0.18 ? 'fog' : pick(rng, { clear: 5, cloudy: 3 })])
  let m = 9 * 60 + Math.floor(rng() * 120)
  while (m < 1440) {
    const afternoon = m > 13 * 60 && m < 21 * 60
    plan.push([m, pick(rng, { clear: 4, cloudy: 3, rain: 2, storm: afternoon ? 0.9 : 0.25 })])
    m += 150 + Math.floor(rng() * 300)
  }
  return plan
}

/** Wetterlage zu einer Minute des Tages */
export function weatherAt(plan, minute) {
  let cur = plan[0][1]
  for (const [m, k] of plan) if (minute >= m) cur = k
  return cur
}

/** Nächster Blitz (Sekunden bis zum nächsten Einschlag) */
export const nextLightning = (rng) => 5 + rng() * 14
