import { hostileAIId, presets } from './config.js'

export const trendInterval = 5
export const trendVersion = 4
export const hostileFrequencyVersion = 3
export const publishedTrendVersions = [2, hostileFrequencyVersion, trendVersion]
export const presetLabels = { drift: 'Current', rush: 'Rush', compact: 'Coordinated' }

export function trackPreset(id, config, previous = null, started = false) {
  if (!Object.hasOwn(presets, id) || (started && previous !== id)) return null
  const intact = Object.entries(presets[id]).every(([key, value]) => value !== null && typeof value === 'object'
    ? Object.keys(config[key]).length === 0 : config[key] === value)
  return intact ? id : null
}


export function averageTrendRuns(cohorts) {
  return Object.fromEntries(Object.keys(presetLabels).map(preset => {
    const checkpoints = new Map()
    for (const { version, scenarios } of cohorts) {
      for (const { year, samples, adjustedSamples, values } of scenarios[preset]) {
        const total = checkpoints.get(year) ?? { samples: 0, adjustedSamples: 0, sums: values.map(() => 0) }
        total.samples += samples
        total.adjustedSamples += adjustedSamples
        values.forEach((value, id) => {
          // The storyline was disabled in the presets before occurrence tracking.
          if (id !== hostileAIId || version >= hostileFrequencyVersion) total.sums[id] += value * samples
        })
        checkpoints.set(year, total)
      }
    }
    const averages = [...checkpoints].map(([year, { samples, adjustedSamples, sums }]) => ({
      year, samples, adjustedSamples, values: sums.map(sum => sum / samples),
    }))
    return [preset, averages]
  }))
}
