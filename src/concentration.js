import { displayValue } from './config.js'

export const concentrationRedThreshold = 50
export const concentrationColorTip = 'The score is an illustrative 0–100 index. Decreases from day zero are green. Increases fade from amber to red at 50 index points.'

export function concentrationComparison(value, change) {
  if (!Number.isFinite(value) || !Number.isFinite(change)) return null
  const baseline = value - change
  const delta = displayValue(change, { unit: 'points', signed: true })
  const red = '#ff6c77'
  const redShare = value >= concentrationRedThreshold / 100 ? 100
    : Math.max(0, 100 * change / (concentrationRedThreshold / 100 - baseline))
  const color = delta.startsWith('−') ? 'var(--green)' : delta.startsWith('+')
    ? redShare === 100 ? red : `color-mix(in srgb, ${red} ${redShare}%, var(--gold))`
    : 'var(--muted)'
  return { start: displayValue(baseline, { unit: 'index' }), delta, color }
}
