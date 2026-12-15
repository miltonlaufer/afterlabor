// Daily scenario rules. Observed indicators anchor selected synthetic profile fields.
const MAX_COUNTRIES = 280
const METRICS = 28
const DAILY = 1.0 / 365.0
const SAMPLES = 60
const EVENT_SLOTS = 20

enum M {
  Adoption, BlueCollar, WhiteCollar, GDP, Cyber, Terror, Bio, Education,
  Mental, Physical, HostileAI, Feudal, Grassroots, War, Nuclear,
  Fund, PublicStake, Cash, Commons, Militia, Demand, Poverty, FoodInsecurity,
  LifeExpectancy, Bottom40, FamineConditions, Deaths, DeathShare
}

const values = new StaticArray<f64>((MAX_COUNTRIES + 1) * METRICS)
const baseline = new StaticArray<f64>((MAX_COUNTRIES + 1) * METRICS)
const changes = new StaticArray<f64>((MAX_COUNTRIES + 1) * METRICS)
const reference = new StaticArray<f64>((MAX_COUNTRIES + 1) * METRICS)
const comparison = new StaticArray<f64>((MAX_COUNTRIES + 1) * METRICS)
const profiles = new StaticArray<f64>(MAX_COUNTRIES * 6)
const fundHistory = new StaticArray<f64>(MAX_COUNTRIES * SAMPLES)
const fundTotals = new StaticArray<f64>(MAX_COUNTRIES)
const payoutBasis = new StaticArray<f64>(MAX_COUNTRIES)
const integratedProductivity = new StaticArray<f64>(MAX_COUNTRIES)
const gdpWeights = new StaticArray<f64>(MAX_COUNTRIES)
const populationWeights = new StaticArray<f64>(MAX_COUNTRIES)
const populationCounts = new StaticArray<f64>(MAX_COUNTRIES)
const livingPopulation = new StaticArray<f64>(MAX_COUNTRIES)
const birthRates = new StaticArray<f64>(MAX_COUNTRIES)
const deathRates = new StaticArray<f64>(MAX_COUNTRIES)
const domesticRegulation = new StaticArray<f64>(MAX_COUNTRIES)
const povertyBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const foodBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const famineBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const famineTotals = new StaticArray<f64>((MAX_COUNTRIES + 1) * 2)
const lifeBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const incomeBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const concentrationBaseline = new StaticArray<f64>(MAX_COUNTRIES)
const impacts = new StaticArray<f64>(METRICS)
const rules = new StaticArray<f64>(6)
const fiscal = new StaticArray<f64>(6)
const eventDates = new StaticArray<i32>((MAX_COUNTRIES + 1) * METRICS)
const eventTotals = new StaticArray<i32>((MAX_COUNTRIES + 1) * METRICS)
const events = new StaticArray<i32>(EVENT_SLOTS * 3)

let countries: i32 = 0
let elapsed: i32 = 0
let eventCount: i32 = 0
let seed: u32 = 1
let adoptionRate: f64 = 0
let substitution: f64 = 0
let resilience: f64 = 0
let rivalry: f64 = 0
let equity: f64 = 0
let tailRisk: f64 = 0
let rollout: f64 = 0
let safeguards: f64 = 0
let hostileStart: i32 = 0
let hostileDuration: i32 = 1825
let hostileStory: bool = true
enum ResearchPath { Baseline, Race, PlanA }
let researchPath: ResearchPath = ResearchPath.Baseline
let researchStart: i32 = 0
let firstMilestone: i32 = 0
let trainingResumes: i32 = 0
let planTakeoff: i32 = 0
let dividendStarts: i32 = 0

let totalStartingPopulation: f64 = 0

export function day(): i32 { return elapsed }
export function metric_count(): i32 { return METRICS }
export function max_countries(): i32 { return MAX_COUNTRIES }
export function values_ptr(): usize { return changetype<usize>(values) }
export function famine_totals_ptr(): usize {
  let starting = 0.0
  let difference = 0.0
  for (let i = 0; i < countries; i++) {
    const population = populationCounts[i]
    famineTotals[i * 2] = famineBaseline[i] * population
    famineTotals[i * 2 + 1] = values[i * METRICS + M.FamineConditions] * population
    starting += famineTotals[i * 2]
    difference += famineTotals[i * 2 + 1]
  }
  famineTotals[countries * 2] = starting
  famineTotals[countries * 2 + 1] = difference
  return changetype<usize>(famineTotals)
}
export function reference_ptr(): usize { return changetype<usize>(reference) }
export function comparison_ptr(): usize {
  for (let i = 0; i <= countries; i++) {
    const row = i * METRICS
    for (let m = 0; m < METRICS; m++) comparison[row + m] = values[row + m]
    comparison[row + M.GDP] = (1 + values[row + M.GDP]) / max<f64>(0.01, 1 + reference[row + M.GDP]) - 1
    comparison[row + M.LifeExpectancy] = values[row + M.LifeExpectancy] - reference[row + M.LifeExpectancy]
    const deaths = values[row + M.Deaths] - reference[row + M.Deaths]
    const pop = i == countries ? totalStartingPopulation : populationCounts[i]
    comparison[row + M.Deaths] = deaths
    comparison[row + M.DeathShare] = pop > 0 ? deaths / pop : 0
  }
  return changetype<usize>(comparison)
}
export function capture_baseline(): void {
  memory.copy(changetype<usize>(baseline), values_ptr(), (countries + 1) * METRICS * sizeof<f64>())
}
export function changes_ptr(): usize {
  for (let i = 0; i < (countries + 1) * METRICS; i++) changes[i] = values[i] - baseline[i]
  return changetype<usize>(changes)
}
export function event_dates_ptr(): usize { return changetype<usize>(eventDates) }
export function event_totals_ptr(): usize { return changetype<usize>(eventTotals) }
export function events_ptr(): usize { return changetype<usize>(events) }
export function event_count(): i32 { return eventCount }
export function event_slots(): i32 { return EVENT_SLOTS }

function unit(x: f64): f64 { return min<f64>(1, max<f64>(0, x)) }
function startingConcentration(incomeShare: f64): f64 {
  // Illustrative 10–30 point baseline anchored in a proxy for existing income concentration.
  return 0.10 + 0.20 * unit(1 - incomeShare / 0.40)
}
function toward(current: f64, target: f64, days: f64): f64 {
  return current + (target - current) / days
}

export function set_baseline(i: i32, internet: f64, industry: f64, services: f64, gdp: f64): void {
  if (i < 0 || i >= countries) return
  const p = i * 6
  if (internet >= 0) profiles[p] = 0.18 + 0.72 * unit(internet)
  if (industry >= 0) profiles[p + 1] = 0.18 + 0.72 * unit(industry)
  if (services >= 0) profiles[p + 2] = 0.18 + 0.72 * unit(services)
  gdpWeights[i] = max<f64>(0, gdp)
  values[i * METRICS + M.Adoption] = 0.06 + 0.32 * profiles[p]
}
export function set_social_baseline(i: i32, poverty: f64, food: f64, life: f64, income: f64, population: f64): void {
  if (i < 0 || i >= countries) return
  if (poverty >= 0) povertyBaseline[i] = unit(poverty)
  if (food >= 0) foodBaseline[i] = unit(food)
  if (life > 0) lifeBaseline[i] = min<f64>(110, life)
  if (income >= 0) incomeBaseline[i] = min<f64>(0.40, income)
  populationWeights[i] = max<f64>(0, population)
  set_population(i, population)
  values[i * METRICS + M.Bottom40] = incomeBaseline[i]
  concentrationBaseline[i] = startingConcentration(incomeBaseline[i])
  values[i * METRICS + M.Feudal] = concentrationBaseline[i]
}
export function set_population(i: i32, population: f64): void {
  if (i < 0 || i >= countries) return
  const starting = max<f64>(0, population)
  totalStartingPopulation += starting - populationCounts[i]
  populationCounts[i] = starting
  livingPopulation[i] = starting
}
export function set_famine_baseline(i: i32, people: f64): void {
  if (i < 0 || i >= countries) return
  famineBaseline[i] = populationCounts[i] > 0 ? unit(people / populationCounts[i]) : 0
}
export function set_demography(i: i32, births: f64, deaths: f64): void {
  if (i < 0 || i >= countries) return
  if (births >= 0) birthRates[i] = min<f64>(0.065, births)
  if (deaths >= 0) deathRates[i] = min<f64>(0.040, max<f64>(0.001, deaths))
}
export function population_ptr(): usize { return changetype<usize>(livingPopulation) }
export function set_domestic(i: i32, value: f64): void {
  if (i >= 0 && i < countries) domesticRegulation[i] = value < 0 ? -1 : unit(value)
}
export function set_hostile_story(enabled: bool): void { hostileStory = enabled }
export function set_research_path(path: ResearchPath, start: i32, milestone: i32, resume: i32, takeoff: i32, dividend: i32): void {
  researchPath = path
  researchStart = start
  firstMilestone = milestone
  trainingResumes = resume
  planTakeoff = takeoff
  dividendStarts = dividend
}
export function training_paused(): bool {
  return researchPath == ResearchPath.PlanA && elapsed >= firstMilestone && elapsed < trainingResumes
}
function milestoneProgress(start: i32, end: i32): f64 {
  return unit(<f64>(elapsed - start) / max<f64>(1, end - start))
}
export function frontier_progress(): f64 {
  if (researchPath == ResearchPath.Race) return milestoneProgress(researchStart, firstMilestone)
  if (researchPath == ResearchPath.PlanA) {
    return 0.25 * milestoneProgress(researchStart, firstMilestone)
      + 0.75 * milestoneProgress(trainingResumes, planTakeoff)
  }
  return 0
}
export function hostile_triggered(): bool { return hostileStart > 0 }
export function hostile_active(): bool {
  return hostileStory && tailRisk > 0 && hostileStart > 0 && elapsed - hostileStart < hostileDuration
}
export function set_rule(i: i32, value: f64): void {
  if (i >= 0 && i < rules.length) rules[i] = unit(value)
}
export function set_impact(i: i32, value: f64): void {
  if (i >= 0 && i < METRICS) impacts[i] = min<f64>(2, max<f64>(0, value))
}
export function get_impact(i: i32): f64 {
  return i >= 0 && i < METRICS ? impacts[i] : 0
}
export function adjust_impact(i: i32, percent: f64, initial: f64): f64 {
  if (i < 0 || i >= METRICS) return 0
  const base = min<f64>(2, max<f64>(0, initial))
  const delta = base * min<f64>(10, max<f64>(-10, percent)) / 100
  impacts[i] = min<f64>(min<f64>(2, base * 1.5), max<f64>(base * 0.5, impacts[i] + delta))
  return impacts[i]
}
export function set_fiscal(i: i32, value: f64): void {
  if (i >= 0 && i < fiscal.length) fiscal[i] = unit(value)
}
export function refresh(): void { world() }

function random(key: u32): f64 {
  key = (key ^ (key >> 16)) * 0x7feb352d
  key = (key ^ (key >> 15)) * 0x846ca68b
  return <f64>(key ^ (key >> 16)) / 4294967296.0
}

export function set_dynamics(
  runSeed: u32, adoption: f64, replacement: f64, institutions: f64,
  competition: f64, policy: f64, extreme: f64, delay: f64, guardrails: f64
): void {
  seed = runSeed
  adoptionRate = unit(adoption)
  substitution = unit(replacement)
  resilience = unit(institutions)
  rivalry = unit(competition)
  equity = unit(policy)
  tailRisk = unit(extreme)
  rollout = unit(delay) * 3650.0
  safeguards = unit(guardrails)
}

export function init(
  count: i32, runSeed: u32, adoption: f64, replacement: f64, institutions: f64,
  competition: f64, policy: f64, extreme: f64, delay: f64, guardrails: f64
): void {
  countries = min<i32>(MAX_COUNTRIES, max<i32>(1, count))
  elapsed = 0
  eventCount = 0
  hostileStart = 0
  hostileDuration = 1825
  hostileStory = true
  researchPath = ResearchPath.Baseline
  totalStartingPopulation = 0
  set_dynamics(runSeed, adoption, replacement, institutions, competition, policy, extreme, delay, guardrails)
  for (let m = 0; m < METRICS; m++) impacts[m] = 1
  for (let j = 0; j < rules.length; j++) rules[j] = j < 3 ? 0 : 0.5
  fiscal[0] = 0.06
  fiscal[1] = 0.035
  fiscal[2] = 0.70
  fiscal[3] = 0.0075
  fiscal[4] = 0.10
  fiscal[5] = 0.55
  memory.fill(event_dates_ptr(), 0, (countries + 1) * METRICS * sizeof<i32>())
  memory.fill(event_totals_ptr(), 0, (countries + 1) * METRICS * sizeof<i32>())
  memory.fill(values_ptr(), 0, (countries + 1) * METRICS * sizeof<f64>())
  memory.fill(changetype<usize>(fundHistory), 0, countries * SAMPLES * sizeof<f64>())
  for (let i = 0; i < countries; i++) {
    for (let p = 0; p < 6; p++) {
      // Fixed profiles make comparisons across scenario seeds meaningful.
      profiles[i * 6 + p] = 0.18 + 0.72 * random(<u32>(i * 331 + p * 71 + 842))
    }
    const row = i * METRICS
    values[row + M.Adoption] = 0.06 + 0.32 * profiles[i * 6]
    values[row + M.Demand] = 1
    const vulnerability = 1 - profiles[i * 6]
    povertyBaseline[i] = 0.015 + 0.15 * vulnerability * vulnerability
    foodBaseline[i] = 0.025 + 0.18 * vulnerability * vulnerability
    famineBaseline[i] = 0
    lifeBaseline[i] = 66 + 22 * profiles[i * 6]
    incomeBaseline[i] = 0.11 + 0.12 * profiles[i * 6 + 3]
    values[row + M.Bottom40] = incomeBaseline[i]
    concentrationBaseline[i] = startingConcentration(incomeBaseline[i])
    values[row + M.Feudal] = concentrationBaseline[i]
    integratedProductivity[i] = 0
    gdpWeights[i] = 0
    populationWeights[i] = 0
    populationCounts[i] = 0
    livingPopulation[i] = 0
    birthRates[i] = 0.018
    deathRates[i] = 0.009
    domesticRegulation[i] = -1
    fundTotals[i] = 0
    payoutBasis[i] = 0
  }
  world()
}

function world(): void {
  const aggregate = countries * METRICS
  let weightedGDP = 0.0
  let gdpTotal = 0.0
  let population = 0.0
  for (let i = 0; i < countries; i++) {
    weightedGDP += values[i * METRICS + M.GDP] * gdpWeights[i]
    gdpTotal += gdpWeights[i]
    population += populationWeights[i]
  }
  for (let m = 0; m < METRICS; m++) {
    const famineWeighted = m == M.FamineConditions && totalStartingPopulation > 0
    const perPerson = m >= M.Poverty && m < M.Deaths && population > 0
    let total = 0.0
    for (let i = 0; i < countries; i++) {
      total += values[i * METRICS + m] * (famineWeighted ? populationCounts[i] : perPerson ? populationWeights[i] : 1)
    }
    if (m == M.Deaths) values[aggregate + m] = total
    else if (m == M.GDP && gdpTotal > 0) values[aggregate + m] = weightedGDP / gdpTotal
    else if (famineWeighted) values[aggregate + m] = total / totalStartingPopulation
    else values[aggregate + m] = total / (perPerson ? population : <f64>countries)
  }
}

function log(country: i32, metric: M): void {
  const row = country < 0 ? countries : country
  eventDates[row * METRICS + metric] = elapsed
  if (country >= 0) eventTotals[row * METRICS + metric]++
  eventTotals[countries * METRICS + metric]++
  const position = (eventCount % EVENT_SLOTS) * 3
  events[position] = elapsed
  events[position + 1] = country
  events[position + 2] = metric
  eventCount++
}

export function step(): void {
  elapsed++
  const years = <f64>elapsed * DAILY
  const sharedNoise = random(seed ^ (<u32>(elapsed / 30) * 0x9e3779b9)) - 0.5
  const worldStress = values[countries * METRICS + M.War]
  const growth = adoptionRate * (1 - 0.95 * rules[0])
  const effectiveRivalry = rivalry * (1 - 0.84 * rules[2])
  const worldAdoption = values[countries * METRICS + M.Adoption]
  const frontier = frontier_progress()
  const planA = researchPath == ResearchPath.PlanA
  const race = researchPath == ResearchPath.Race
  const guardedResearch = planA && elapsed >= firstMilestone
  const deploymentGrowth = growth * (1 + frontier * (race ? 0.90 : 0.45))
  const adoptionExposure = unit((worldAdoption - 0.55) / 0.45)
  // Research scenarios can expose frontier labs before widespread public adoption.
  // Model transparency as lower exposure once training resumes under safeguards.
  const advancement = race ? 3.5 * frontier : planA ? frontier * frontier * (guardedResearch ? 0.18 : 1) : adoptionExposure
  const eligible = researchPath == ResearchPath.Baseline ? years > 3 && worldAdoption > 0.55 : frontier > 0 && !training_paused()
  const canTurnHostile = hostileStory && eligible && hostileStart == 0 && growth > 0 && tailRisk > 0
  const hostileChance = tailRisk * growth * impacts[M.HostileAI] * (1 - 0.7 * rules[2]) * advancement * 0.00055
  if (canTurnHostile && random(seed ^ (<u32>elapsed * 0x332680a9)) < hostileChance) {
    hostileStart = elapsed
    // Reversible infrastructure limits how long the fictional shock persists.
    hostileDuration = guardedResearch ? 730 : 1825
    log(-1, M.HostileAI)
  }

  const hostilePhase = hostile_active() ? unit(1 - <f64>(elapsed - hostileStart) / <f64>hostileDuration) : 0
  const dividendRate = planA ? 0.03 * unit(<f64>(elapsed - dividendStarts) / 365.0) : 0
  for (let i = 0; i < countries; i++) {
    const row = i * METRICS
    const p = i * 6
    const access = profiles[p]
    const industry = profiles[p + 1]
    const services = profiles[p + 2]
    const stability = profiles[p + 3]
    const rigidity = profiles[p + 4]
    const mature = profiles[p + 5]
    const clock = <u32>elapsed * 0x7f4a7c15 + <u32>i * 0x45d9f3b + seed
    const noise = random(clock) - 0.5
    const regulation = domesticRegulation[i] < 0 ? rules[1] : domesticRegulation[i]
    const adoption = values[row + M.Adoption]
    const ceiling = 0.70 + 0.25 * access
    const nextAdoption = unit(adoption + DAILY * deploymentGrowth * (1 - 0.18 * regulation) * (0.28 + access * 0.72)
      * max<f64>(0, ceiling - adoption) * (0.52 + adoption) * (1 + 0.12 * noise))
    const shift = nextAdoption - (0.06 + 0.32 * access)
    const adaptation = unit(0.48 * resilience + 0.42 * stability + 0.18 * regulation)
    const pressure = shift * substitution
    const blue = unit(impacts[M.BlueCollar] * pressure * (0.30 + industry * 0.37) * (1 - 0.42 * adaptation))
    const white = unit(impacts[M.WhiteCollar] * pressure * (0.45 + services * 0.44) * (1 - 0.33 * adaptation))
    const displacement = (blue * industry + white * services) / (industry + services)
    const policy = equity * unit((<f64>elapsed - rollout) / 365.0)
    const capitalValue = policy * (0.4 + mature) * (0.16 + 3.2 * shift)
    const startingFeudal = concentrationBaseline[i]
    const priorConcentration = max<f64>(0, values[row + M.Feudal] - startingFeudal)
    const flight = (1 - safeguards) * (0.3 + 0.65 * priorConcentration)

    // Eligible mature firms issue minority, non-voting equity. Destination levy
    // captures final use. The estate flow represents the above-exemption pool.
    const stake = min<f64>(fiscal[4], values[row + M.PublicStake] + policy * fiscal[3] * (0.67 + 0.66 * mature) * DAILY)
    const levy = policy * fiscal[0] * shift * (0.27 + services * 0.24)
    const estate = policy * fiscal[5] * (0.003 + priorConcentration * 0.013) * mature
    const payoutRate = fiscal[1] * equity
    const fund = max<f64>(0, values[row + M.Fund] + DAILY * (levy + estate
      + values[row + M.Fund] * (0.042 - 0.10 * flight) - payoutRate * payoutBasis[i]))
    const value = fund + stake * capitalValue * (1 - flight)
    if (elapsed % 30 == 0) {
      const bucket = i * SAMPLES + (elapsed / 30 - 1) % SAMPLES
      fundTotals[i] += value - fundHistory[bucket]
      fundHistory[bucket] = value
    }
    if (elapsed % 365 == 0) {
      // A new fund has a zero balance in every pre-launch month of the window.
      payoutBasis[i] = fundTotals[i] / <f64>SAMPLES
    }
    // Permit fees fund a separate dividend and leave the sovereign equity fund intact.
    const permitDividend = dividendRate * shift
    const cash = fiscal[2] * payoutRate * payoutBasis[i] + permitDividend
    const commons = (1 - fiscal[2]) * payoutRate * payoutBasis[i]
    const security = unit(11 * (cash * (1 - 0.55 * rigidity * (1 - safeguards)) + commons)) * (0.65 + 0.35 * adaptation)
    const publicCapacity = unit(25 * commons + 0.07 * policy * safeguards * shift)
    const demand = unit(1 - 1.13 * displacement * (1 - 0.48 * resilience) + security)
    // Diffusion is faster than changing workflows, building capacity and training workers.
    // These are fictional annual gains at full additional adoption, with diminishing returns.
    const productivityCeiling = 0.12 + 0.13 * access
    const integrationRate = (0.008 + 0.020 * access) * (0.72 + 0.28 * adaptation)
      * (1 + 0.10 * policy * (1 - flight))
    integratedProductivity[i] += DAILY * integrationRate * shift
      * (1 - integratedProductivity[i] / productivityCeiling)

    const concentration = unit(startingFeudal + impacts[M.Feudal] * (shift * (0.5 + mature) * (0.20 + 0.38 * rules[3] + 0.88 * substitution)
      + 0.35 * displacement - 0.28 * adaptation * shift - 1.6 * stake * safeguards - 0.65 * security))
    const feudal = concentration - startingFeudal
    const grassroots = unit(impacts[M.Grassroots] * (displacement * 1.45 + feudal * 0.36
      + shift * effectiveRivalry * 0.24 - 0.56 * security))
    const militias = unit(impacts[M.Militia] * grassroots * (0.25 + 0.54 * effectiveRivalry) * (1.13 - adaptation))
    const hostile = unit(impacts[M.HostileAI] * hostilePhase * (0.32 + access * 0.68) * (0.7 + 0.3 * effectiveRivalry))
    const cyber = unit(impacts[M.Cyber] * (shift * (0.35 + access) * (0.62 + effectiveRivalry)
      * (1 - 0.63 * adaptation) * (1 - 0.45 * regulation) + 0.28 * hostile))
    const terror = unit(impacts[M.Terror] * (0.49 * grassroots + 0.3 * militias
      + 0.16 * effectiveRivalry * shift + 0.11 * hostile))
    const bio = unit(impacts[M.Bio] * terror * shift * (1 - 0.74 * adaptation) * 0.58)
    const war = unit(impacts[M.War] * (0.24 * worldStress + effectiveRivalry
      * (0.52 * grassroots + 0.36 * cyber + 0.27 * shift) + 0.31 * hostile))
    const nuclear = unit(impacts[M.Nuclear] * tailRisk * war * war * (0.48 + 0.52 * effectiveRivalry))
    // Demand utilization tracks household pressure. Only a share passes through to output.
    const outputDrag = 0.20 * (1 - demand) + 0.018 * war + 0.06 * hostile + 0.20 * (levy + permitDividend)
    const gdp = impacts[M.GDP] * ((1 + integratedProductivity[i]) * (1 - outputDrag) - 1
      + 0.003 * shift * (noise + sharedNoise))
    const mental = impacts[M.Mental] * (security * 0.46 + shift * 0.14 - displacement * 0.88
      - grassroots * 0.31 - hostile * 0.28)
    const physical = impacts[M.Physical] * (shift * (0.06 + 0.20 * rules[5] + access * 0.22)
      + publicCapacity * 0.46 - 0.45 * war - 0.25 * bio)
    // These are net changes in population shares from day zero. Existing poverty
    // and food insecurity determine how much of each population can exit a state.
    const povertyChange = impacts[M.Poverty] * ((1 - povertyBaseline[i]) *
      (0.32 * displacement + 0.13 * (1 - demand) + 0.10 * war + 0.06 * feudal)
      - 0.30 * security - 0.12 * adaptation * shift * povertyBaseline[i])
    const poverty = unit(povertyBaseline[i] + povertyChange) - povertyBaseline[i]
    const sustainedPoverty = toward(values[row + M.Poverty], poverty, 145)
    const foodChange = impacts[M.FoodInsecurity] * ((0.44 * sustainedPoverty + 0.16 * war + 0.10 * nuclear)
      * (1 - 0.45 * adaptation) * (1 - foodBaseline[i]) - 0.16 * publicCapacity)
    const food = unit(foodBaseline[i] + foodChange) - foodBaseline[i]
    const sustainedFood = toward(values[row + M.FoodInsecurity], food, 120)
    // Existing barriers limit access to AI-assisted learning. New shocks also interrupt schooling.
    const educationDisruption = unit(0.90 * war + 0.65 * nuclear + 0.40 * hostile
      + 1.15 * max<f64>(0, sustainedPoverty) + 1.60 * max<f64>(0, sustainedFood))
    const learningAccess = unit(1 - 0.30 * povertyBaseline[i] - 0.25 * foodBaseline[i] - educationDisruption)
    const learningGains = shift * (0.15 + 0.40 * rules[4] + adaptation * 0.55) + publicCapacity * 0.26
    const lostLearning = educationDisruption * (0.85 - 0.30 * adaptation - 0.15 * publicCapacity)
    const education = impacts[M.Education] * (learningAccess * learningGains - displacement * 0.32 - lostLearning)
    // Exposure can rise with disruption or fall as severe food insecurity recedes.
    const foodShock = max<f64>(0, sustainedFood - (0.045 - 0.020 * foodBaseline[i]))
    const disruption = max<f64>(0, war - 0.15) + 0.18 * nuclear
    const famineShock = foodShock * disruption * (1 - 0.65 * publicCapacity)
    const startingFamine = famineBaseline[i]
    // A sustained five-percentage-point improvement can eliminate starting exposure in this scenario.
    const recovery = startingFamine * unit(-sustainedFood / 0.05)
    const famineWeight = impacts[M.FamineConditions]
    const famineTarget = famineWeight == 0 ? 0 : min<f64>(unit(foodBaseline[i] + sustainedFood),
      unit(startingFamine + famineWeight * (famineShock - recovery))) - startingFamine
    const famine = toward(values[row + M.FamineConditions], famineTarget, 180)
    const scenarioMortality = 0.018 * famine + 0.0009 * sustainedFood + 0.0006 * sustainedPoverty
      + 0.00018 * war + 0.00020 * hostile + 0.003 * nuclear - 0.00060 * physical
    const excessMortality = impacts[M.Deaths] * scenarioMortality
    // Both paths share the same birth schedule. The current population is
    // updated after deaths, so the model cannot repeatedly expose those lost.
    const birthRate = deathRates[i] + (birthRates[i] - deathRates[i]) / (1 + years / 30)
    const births = DAILY * birthRate * populationCounts[i]
    const deaths = min<f64>(livingPopulation[i], DAILY * livingPopulation[i] * max<f64>(0, deathRates[i] + excessMortality))
    livingPopulation[i] += births - deaths
    const lifeChange = impacts[M.LifeExpectancy] * (-8 * scenarioMortality / max<f64>(0.004, deathRates[i]))
    const life = min<f64>(110 - lifeBaseline[i], max<f64>(-lifeBaseline[i], lifeChange))
    const incomeChange = impacts[M.Bottom40] * (-incomeBaseline[i] * (0.58 * displacement + 0.32 * feudal)
      + 0.11 * security + 0.025 * adaptation * shift)
    const income = min<f64>(0.40, max<f64>(0, incomeBaseline[i] + incomeChange))

    values[row + M.Adoption] = nextAdoption
    values[row + M.BlueCollar] = blue
    values[row + M.WhiteCollar] = white
    values[row + M.GDP] = toward(values[row + M.GDP], gdp, 42)
    values[row + M.Cyber] = toward(values[row + M.Cyber], cyber, 40)
    values[row + M.Terror] = toward(values[row + M.Terror], terror, 65)
    values[row + M.Bio] = toward(values[row + M.Bio], bio, 70)
    const previousEducation = values[row + M.Education]
    values[row + M.Education] = toward(previousEducation, education, education < previousEducation ? 105 : 365)
    values[row + M.Mental] = toward(values[row + M.Mental], mental, 50)
    values[row + M.Physical] = toward(values[row + M.Physical], physical, 110)
    values[row + M.HostileAI] = toward(values[row + M.HostileAI], hostile, 25)
    values[row + M.Feudal] = toward(values[row + M.Feudal], concentration, 160)
    values[row + M.Grassroots] = toward(values[row + M.Grassroots], grassroots, 40)
    values[row + M.War] = toward(values[row + M.War], war, 80)
    values[row + M.Nuclear] = toward(values[row + M.Nuclear], nuclear, 110)
    values[row + M.Fund] = fund
    values[row + M.PublicStake] = stake
    values[row + M.Cash] = cash
    values[row + M.Commons] = commons
    values[row + M.Militia] = toward(values[row + M.Militia], militias, 60)
    values[row + M.Demand] = demand
    values[row + M.Poverty] = sustainedPoverty
    values[row + M.FoodInsecurity] = sustainedFood
    values[row + M.LifeExpectancy] = toward(values[row + M.LifeExpectancy], life, 420)
    values[row + M.Bottom40] = toward(values[row + M.Bottom40], income, 180)
    values[row + M.FamineConditions] = famine
    values[row + M.Deaths] += deaths

    // Fictional bulletin markers. The intensity indices are literary scales.
    if (random(clock ^ 0x2a713f5b) < cyber * cyber * 0.00034) log(i, M.Cyber)
    if (random(clock ^ 0xbe952af6) < terror * terror * 0.00021) log(i, M.Terror)
    if (random(clock ^ 0x4e30af03) < bio * bio * 0.00008) log(i, M.Bio)
    if (random(clock ^ 0x8c4de1f2) < grassroots * grassroots * 0.00023) log(i, M.Grassroots)
    if (random(clock ^ 0xad9aaa15) < militias * militias * 0.00023) log(i, M.Militia)
    if (random(clock ^ 0x19a34c3b) < war * war * 0.00019) log(i, M.War)
    if (random(clock ^ 0x62c5d78e) < nuclear * nuclear * 0.00002) log(i, M.Nuclear)
  }
  world()
}
