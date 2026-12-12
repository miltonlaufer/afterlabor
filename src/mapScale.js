const neutral = [17, 47, 42]
const unchanged = [36, 43, 42]
const green = [54, 220, 174]
const amber = [235, 143, 59]
const red = [230, 76, 88]

export function mapScale(lens, values, relative, fromStart = false) {
  const observedLow = values.length ? Math.min(...values) : 0
  const observedHigh = values.length ? Math.max(...values) : 0
  const observedMagnitude = Math.max(Math.abs(observedLow), Math.abs(observedHigh))
  const local = relative && (fromStart ? observedMagnitude >= 0.0005 : observedHigh - observedLow >= 0.0005)
  const range = local ? observedMagnitude : lens.range
  const low = fromStart ? -range : local ? observedLow : lens.signed ? -lens.range : 0
  const high = fromStart ? range : local ? observedHigh : lens.range
  const crossesZero = low < 0 && high > 0
  const base = fromStart ? unchanged : neutral

  function color(value) {
    if (!Number.isFinite(value)) return 'rgb(15 24 24)'
    const current = Math.max(low, Math.min(high, value))
    let intensity = (current - low) / (high - low)
    if (crossesZero) intensity = current < 0 ? current / low : current / high
    else if (high <= 0) intensity = 1 - intensity
    const strength = intensity ** 0.72
    const harm = lens.tone === 'harm' ? !lens.signed || current > 0 : current < 0
    const tint = harm ? (fromStart ? red : amber) : green
    return `rgb(${base.map((part, i) => Math.round(part + (tint[i] - part) * strength)).join(' ')})`
  }

  return {
    low, high, color, local,
    gradient: crossesZero
      ? `linear-gradient(90deg, ${color(low)}, ${color(0)} ${-100 * low / (high - low)}%, ${color(high)})`
      : `linear-gradient(90deg, ${color(low)}, ${color(high)})`,
  }
}
