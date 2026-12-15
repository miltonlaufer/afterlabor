export const settings = [
  { key: 'adoption', label: 'Base AI rollout speed', tip: 'How quickly AI would spread before the rollout slowdown is applied.' },
  { key: 'brake', label: 'AI rollout slowdown', tip: 'Reduces the base rollout speed. At 100%, the slowdown cuts that speed by 95%.' },
  { key: 'domestic', label: 'Domestic regulation default', tip: 'This default applies separately to each region’s own government. Select a region to override it.' },
  { key: 'international', label: 'International regulation', tip: 'Shared standards and cross-border coordination.' },
  { key: 'replacement', label: 'Labor substitution', tip: 'How strongly automation displaces human labor.' },
  { key: 'institutions', label: 'Social resilience', tip: 'Ability to help workers and households adapt.' },
  { key: 'competition', label: 'Geopolitical rivalry', tip: 'Background competition and conflict pressure.' },
  { key: 'extreme', label: 'Extreme scenario intensity', tip: 'Weight of fictional nuclear escalation and the optional hostile AI storyline. Zero disables these effects.' },
  { key: 'concentration', label: 'Capital concentration', tip: 'How much AI ownership concentrates as adoption grows.' },
  { key: 'education', label: 'Education investment', tip: 'Improves the learning benefits of AI where people can access education.' },
  { key: 'health', label: 'Health investment', tip: 'Capacity to translate AI access into health gains.' },
]

export const fiscalSettings = [
  { key: 'levy', label: 'Destination AI levy', max: 20, step: 0.1 },
  { key: 'payout', label: 'Annual fund payout', max: 10, step: 0.1 },
  { key: 'cash', label: 'Citizen dividend share', max: 100 },
  { key: 'warrant', label: 'Annual mature equity warrants', max: 5, step: 0.05 },
  { key: 'cap', label: 'Public ownership cap', max: 30, step: 0.5 },
  { key: 'estate', label: 'Eligible estate recycling', max: 100 },
]

const common = {
  researchPath: 'baseline',
  equity: false, aiAdaptive: true, hostileStory: true, regulationOverrides: {}, observed: true, delay: 1, endDate: '2122-07-22', safeguards: 80, seed: null,
  levy: 6, payout: 3.5, cash: 70, warrant: 0.75, cap: 10, estate: 55, impacts: {},
}

export const presets = {
  drift: {
    ...common, adoption: 64, brake: 18, domestic: 38, international: 28, replacement: 57,
    institutions: 51, competition: 39, extreme: 22, concentration: 58, education: 50, health: 50,
  },
  rush: {
    ...common, adoption: 92, brake: 4, domestic: 13, international: 10, replacement: 87,
    institutions: 34, competition: 73, extreme: 58, concentration: 81, education: 36, health: 40,
  },
  compact: {
    ...common, equity: true, adoption: 66, brake: 37, domestic: 71, international: 82, replacement: 48,
    institutions: 76, competition: 40, extreme: 12, concentration: 45, education: 76, health: 79,
  },
}

// Offsets match the WebAssembly output row. Ranges set fixed map color scales.
export const metrics = [
  { label: 'AI penetration', unit: '%', range: 1, group: 'Economy' },
  { label: 'Blue-collar job loss', unit: '%', range: 0.45, group: 'Economy', tone: 'harm' },
  { label: 'White-collar job loss', unit: '%', range: 0.55, group: 'Economy', tone: 'harm' },
  { label: 'GDP impact', unit: '%', range: 0.10, group: 'Economy', signed: true,
    tip: 'Percentage difference in GDP on the same simulated day compared with the matched run without additional AI adoption.' },
  { label: 'Cyberattacks', unit: 'index', range: 0.65, group: 'Risk', tone: 'harm', event: 'Cyber incident' },
  { label: 'Terrorist attacks', unit: 'index', range: 0.55, group: 'Risk', tone: 'harm', event: 'Terror incident' },
  { label: 'AI-enabled bioweapon terrorism', unit: 'index', range: 0.25, group: 'Risk', tone: 'harm', event: 'Biothreat incident' },
  { label: 'Education', unit: 'points', range: 0.65, group: 'Society', signed: true,
    tip: 'Net change in modeled learning conditions since day zero, in index points. Conflict, rising poverty and food insecurity, and hostile AI can interrupt education and reduce access to AI-assisted learning.' },
  { label: 'Mental health', unit: 'points', range: 0.45, group: 'Society', signed: true },
  { label: 'Physical health', unit: 'points', range: 0.35, group: 'Society', signed: true },
  { label: 'Conscious AI turns hostile', unit: 'index', range: 1, group: 'Risk', tone: 'harm', event: 'Hostile AI branch' },
  { label: 'Neo-feudal concentration', unit: 'index', range: 0.75, group: 'Society', tone: 'harm',
    tip: 'An illustrative 0–100 index of concentrated economic power. Its nonzero starting level uses the bottom 40% income share as a proxy.' },
  { label: 'Grassroots mobilization', unit: 'index', range: 0.75, group: 'Society', tone: 'harm', event: 'Grassroots mobilization' },
  { label: 'Wars', unit: 'index', range: 0.55, group: 'Risk', tone: 'harm', event: 'Armed conflict' },
  { label: 'Nuclear wars', unit: 'index', range: 0.20, group: 'Risk', tone: 'harm', event: 'Nuclear escalation' },
  { label: 'Fund reserves', unit: '% GDP₀', range: 0.65, group: 'Sovereign equity' },
  { label: 'Public equity stake', unit: '%', range: 0.10, group: 'Sovereign equity' },
  { label: 'Citizen dividends', unit: '% GDP₀', range: 0.025, group: 'Sovereign equity' },
  { label: 'Commons spending', unit: '% GDP₀', range: 0.012, group: 'Sovereign equity' },
  { label: 'Militia activity', unit: 'index', range: 0.5, group: 'Society', tone: 'harm', event: 'Militia mobilization' },
  { label: 'Demand utilization', unit: '%', range: 1, group: 'Economy' },
  { label: 'Extreme poverty change', unit: 'pp', range: 0.20, group: 'Society', signed: true, tone: 'harm',
    tip: 'Change since day zero in the share living on less than $3/day at 2021 purchasing power. +2 pp means 2 more people per 100.' },
  { label: 'Severe food insecurity change', unit: 'pp', range: 0.20, group: 'Society', signed: true, tone: 'harm',
    tip: 'Change since day zero in the share experiencing severe food insecurity. +2 pp means 2 more people per 100.' },
  { label: 'Life expectancy change', unit: 'years', range: 4, group: 'Society', signed: true,
    tip: 'Simplified mortality-based change in life expectancy relative to the matched no-additional-AI path, in years.' },
  { label: 'Bottom 40% income share', unit: '%', range: 0.30, group: 'Economy',
    tip: 'Share of income or consumption going to the lowest-income 40% within each region. With World Bank baselines enabled, the world figure weights those regional shares by population.' },
  { label: 'Famine conditions Δ', unit: 'pp', range: 0.01, group: 'Society', signed: true, tone: 'harm', decimals: 3,
    tip: 'Change from day zero in the modeled share facing famine-like conditions. The starting estimate uses IPC/CH Phase 5 Catastrophe figures where listed in Data sources.' },
  { label: 'Deaths Δ', unit: 'people', range: 1_000_000, group: 'Society', signed: true, tone: 'harm',
    tip: 'Difference in cumulative deaths between this run and the matched run without additional AI adoption. Negative means fewer deaths.' },
  { label: 'Deaths Δ as % of starting population', unit: '%', range: 0.02, group: 'Society', signed: true, tone: 'harm', populationRequired: true, decimals: 3,
    tip: 'Net deaths compared with the matched no-additional-AI run, divided by the region’s starting population.' },
]

export const outcomeIds = [1, 2, 3, 24, 7, 8, 9, 21, 22, 25, 26, 23, 11, 12, 19, 4, 5, 6, 10, 13, 14]
export const groups = ['Economy', 'Society', 'Risk', 'Sovereign equity']
export const speeds = [1, 7, 30, 120, 365, 1825]
export const defaultSpeed = 120
export const hostileAIId = 10
export const concentrationId = 11
export const incomeShareId = 24
export const famineId = 25
export const deathsId = 26
export const deathShareId = 27
const headcountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export function displayValue(value, { unit, signed, decimals }) {
  if (!Number.isFinite(value)) return '—'
  if (unit === 'people') {
    const count = Math.round(Math.abs(value))
    return (count === 0 ? '' : value < 0 ? '−' : signed ? '+' : '') + headcountFormat.format(count)
  }
  const scaled = unit === 'years' ? value : value * 100
  const digits = decimals ?? (unit === '% GDP₀' ? 2 : 1)
  const number = Math.abs(scaled).toFixed(digits)
  const sign = Number(number) === 0 ? '' : scaled < 0 ? '−' : signed ? '+' : ''
  const suffix = unit.startsWith('%') ? '%' : unit === 'pp' ? ' pp' : unit === 'years' ? ' yr' : ''
  return sign + number + suffix
}

export function incomeShareComparison(current, change) {
  return {
    start: displayValue(current - change, metrics[incomeShareId]),
    delta: displayValue(change, { unit: 'pp', signed: true }),
  }
}

export function startOfToday() {
  const now = new Date()
  // Keep the visitor's calendar date, then step in UTC to avoid daylight-saving shifts.
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric',
})

export function scenarioDate(start, day) {
  return dateFormat.format(start + day * 86_400_000)
}

export function simulationDays(start, endDate) {
  return Math.max(1, (Date.parse(`${endDate}T00:00:00Z`) - start) / 86_400_000)
}
