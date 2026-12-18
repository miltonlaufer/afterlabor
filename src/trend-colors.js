import { concentrationId, displayValue, incomeShareId, metrics } from './config.js'
import { concentrationComparison } from './concentration.js'

const neutral = 'var(--muted)'
const good = 'var(--green)'
const red = '#ff6c77'

export function trendOutcomeColor(value, id, baselines) {
  if (!Number.isFinite(value)) return neutral
  if (id === concentrationId) {
    return concentrationComparison(value, value - baselines?.[id])?.color ?? neutral
  }
  if (id === incomeShareId) {
    const baseline = baselines?.[id]
    if (!Number.isFinite(baseline) || Math.abs(value - baseline) < 0.0005) return neutral
    return value > baseline ? good : red
  }

  const item = metrics[id]
  if (displayValue(value, item) === displayValue(0, item)) return neutral
  if (item.tone === 'harm') {
    if (item.signed && value < 0) return good
    const strength = Math.min(100, 100 * Math.abs(value) / item.range)
    return strength === 100 ? red : `color-mix(in srgb, ${red} ${strength}%, var(--gold))`
  }
  if (item.signed && value < 0) return red
  return good
}
