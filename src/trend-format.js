import { presets } from './config.js'

export const trendInterval = 5
export const trendVersion = 4
export const hostileFrequencyVersion = 3
export const trendCohorts = [
  { version: trendVersion, label: 'v4 · School disruption' },
  { version: hostileFrequencyVersion, label: 'v3 · Hostile AI probability' },
  { version: 2, label: 'v2 · Earlier runs' },
]
export const presetLabels = { drift: 'Current', rush: 'Rush', compact: 'Coordinated' }

export function trackPreset(id, config, previous = null, started = false) {
  if (!Object.hasOwn(presets, id) || (started && previous !== id)) return null
  const intact = Object.entries(presets[id]).every(([key, value]) => value !== null && typeof value === 'object'
    ? Object.keys(config[key]).length === 0 : config[key] === value)
  return intact ? id : null
}
