import { researchSchedule } from './research-pathways'
import wasmUrl from './model.wasm?url&no-inline'
import { deathsId, defaultSpeed, fiscalSettings, hostileAIId, outcomeIds } from './config'
import { trackPreset, trendInterval, trendVersion } from './trend-format'

const program = fetch(wasmUrl).then(async (response) => {
  if (!response.ok) throw new Error('The WebAssembly file could not be loaded.')
  const module = await WebAssembly.compile(await response.arrayBuffer())
  const scenarios = [
    { withoutAI: false, otherPolicy: false }, { withoutAI: true, otherPolicy: false },
    { withoutAI: false, otherPolicy: true }, { withoutAI: true, otherPolicy: true },
  ]
  return Promise.all(scenarios.map(async (scenario) => ({
    ...scenario, engine: (await WebAssembly.instantiate(module)).exports,
  })))
})
program.catch((error) => postMessage({ type: 'error', message: error.message }))

let model
let paths
let count = 0
let horizon = 0
let runId = 0
let rate = defaultSpeed
let timer
let lastTime = 0
let carry = 0
let review = null
let queuedCheckpoint = null
let adaptive = false
let endpoint
let trendsEndpoint
let trendPreset = null
let simulationStart
let automaticSeed
let trendRun
let currentConfig
let previousSnapshot
let originalWeights
let reviews = []

function rows(engine, pointer) {
  return new Float64Array(engine.memory.buffer, pointer, (count + 1) * engine.metric_count())
}

function compared(engine, control) {
  rows(engine, engine.reference_ptr()).set(rows(control, control.values_ptr()))
  return rows(engine, engine.comparison_ptr())
}

function publish() {
  const stride = model.metric_count()
  const control = paths[1].engine
  const values = compared(model, control).slice()
  const alternative = compared(paths[2].engine, paths[3].engine).slice()
  const changes = rows(model, model.changes_ptr()).slice()
  const scenarioRows = rows(model, model.values_ptr())
  const controlRows = rows(control, control.values_ptr())
  const deathTotals = new Float64Array((count + 1) * 2)
  const famineTotals = new Float64Array(model.memory.buffer, model.famine_totals_ptr(), (count + 1) * 2).slice()
  for (let i = 0; i <= count; i++) {
    deathTotals[i * 2] = scenarioRows[i * stride + deathsId]
    deathTotals[i * 2 + 1] = controlRows[i * stride + deathsId]
    for (const id of [3, 23, 26, 27]) changes[i * stride + id] = values[i * stride + id]
  }
  const eventDates = new Int32Array(model.memory.buffer, model.event_dates_ptr(), (count + 1) * stride).slice()
  const eventTotals = new Int32Array(model.memory.buffer, model.event_totals_ptr(), (count + 1) * stride).slice()
  const total = model.event_count()
  const slots = model.event_slots()
  const log = new Int32Array(model.memory.buffer, model.events_ptr(), slots * 3)
  const events = []
  for (let i = total - 1; i >= Math.max(0, total - slots); i--) {
    const offset = (i % slots) * 3
    events.push({ id: i, day: log[offset], country: log[offset + 1], metric: log[offset + 2] })
  }
  postMessage({ type: 'frame', runId, day: model.day(), values, changes, alternative, deathTotals, famineTotals, events, eventDates, eventTotals,
    frontierProgress: model.frontier_progress(), trainingPaused: Boolean(model.training_paused()),
    hostileActive: Boolean(model.hostile_active()), seed: currentConfig.seed ?? automaticSeed,
    running: Boolean(timer), reviewDay: review && !review.ignored ? review.day : null,
    queuedReviewDay: queuedCheckpoint?.day, adaptive, reviews },
  [values.buffer, changes.buffer, alternative.buffer, deathTotals.buffer, famineTotals.buffer, eventDates.buffer, eventTotals.buffer])
}

function stop() {
  clearInterval(timer)
  timer = undefined
  carry = 0
}

function worldSnapshot() {
  const stride = model.metric_count()
  return Array.from(compared(model, paths[1].engine).subarray(count * stride), (value) => Number(value.toFixed(5)))
}

function saveTrend(year) {
  const values = worldSnapshot()
  values[hostileAIId] = Number(model.hostile_triggered())
  const snapshot = { version: trendVersion, preset: trendPreset, run: trendRun, year,
    adjusted: reviews.some(entry => entry.applied?.length > 0), values }
  void fetch(trendsEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Afterlabor': 'preset-trends-v1' },
    body: JSON.stringify(snapshot),
  }).then(response => {
    if (response.ok) postMessage({ type: 'trend-saved' })
  }).catch(() => {})
}

async function reviewWeights({ day, equity, values, previous }) {
  const request = { day, controller: new AbortController(), edited: new Set(), ignored: false }
  review = request
  const weights = Object.fromEntries(outcomeIds.map((id) => [id, model.get_impact(id)]))
  const payload = { year: day / 365, equity, values, previous, weights }

  const timeout = setTimeout(() => request.controller.abort(), 48_000)
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Afterlabor': 'weights-v1' },
      body: JSON.stringify(payload),
      signal: request.controller.signal,
    })
    if (!response.ok) {
      const error = await response.json().catch(() => null)
      throw new Error(error?.error ?? 'AI review failed. The current weights were kept.')
    }
    const { changes, model: reviewer } = await response.json()
    if (request.ignored) return
    const valid = changes && Object.keys(changes).length === outcomeIds.length && outcomeIds.every((id) =>
      Number.isInteger(changes[id]) && changes[id] >= -10 && changes[id] <= 10)
    if (!valid) throw new Error('Invalid AI response. The current weights were kept.')

    const applied = outcomeIds.flatMap((id) => {
      if (request.edited.has(id)) return []
      const after = model.adjust_impact(id, changes[id], originalWeights[id])
      for (const { engine } of paths.slice(1)) engine.set_impact(id, after)
      return Math.abs(after - weights[id]) > 1e-8 ? [{ id, before: weights[id], after }] : []
    })
    reviews.push({ day, applied, reviewer, effectiveDay: model.day() + 1,
      snapshot: { equity, values, previous, weights }, proposed: changes })
  } catch (error) {
    if (request.ignored) return
    reviews.push({ day, snapshot: { equity, values, previous, weights }, message: error.name === 'AbortError'
      ? 'AI review timed out. The current weights were kept.'
      : error.message })
  } finally {
    clearTimeout(timeout)
    review = null
    const next = queuedCheckpoint
    queuedCheckpoint = null
    if (next && adaptive && model.day() < horizon) void reviewWeights(next)
    publish()
  }
}

function checkpoint() {
  const values = worldSnapshot()
  const snapshot = { day: model.day(), equity: currentConfig.equity, values, previous: previousSnapshot }
  previousSnapshot = values
  if (review) queuedCheckpoint = snapshot
  else void reviewWeights(snapshot)
}

function discardReviews() {
  // Keep the request slot occupied until the network settles, even after a reset.
  if (review) review.ignored = true
  queuedCheckpoint = null
}

function advance(days) {
  for (let i = 0; i < days && model.day() < horizon; i++) {
    for (const { engine } of paths) engine.step()
    if (trendPreset && model.day() % (trendInterval * 365) === 0) saveTrend(model.day() / 365)
    if (adaptive && model.day() % 365 === 0 && model.day() < horizon) {
      checkpoint()
    }
  }
  if (model.day() >= horizon) {
    stop()
    discardReviews()
  }
  publish()
}

function play() {
  if (timer || model.day() >= horizon) return
  lastTime = performance.now()
  timer = setInterval(() => {
    const now = performance.now()
    carry += Math.min(250, now - lastTime) * rate / 1000
    lastTime = now
    const days = Math.floor(carry)
    if (days) {
      carry -= days
      advance(days)
    }
  }, 100)
}

function dynamics(config, { withoutAI, otherPolicy }) {
  return [config.seed ?? automaticSeed, withoutAI ? 0 : config.adoption / 100, config.replacement / 100,
    config.institutions / 100, config.competition / 100, Number(otherPolicy ? !config.equity : config.equity),
    config.extreme / 100, config.delay / 10, config.safeguards / 100]
}

function applyConfig(config, nextHorizon, reviewProviderReady) {
  horizon = nextHorizon
  const rules = [config.brake, config.domestic, config.international, config.concentration,
    config.education, config.health]
  const pathway = researchSchedule(config.researchPath, simulationStart)
  for (const path of paths) {
    const { engine } = path
    engine.set_dynamics(...dynamics(config, path))
    engine.set_hostile_story(Boolean(config.hostileStory))
    engine.set_research_path(...pathway)
    rules.forEach((value, i) => engine.set_rule(i, value / 100))
    fiscalSettings.forEach(({ key }, i) => engine.set_fiscal(i, config[key] / 100))
    for (let i = 0; i < count; i++) engine.set_domestic(i, (config.regulationOverrides?.[i] ?? -100) / 100)
  }
  for (const id of outcomeIds) {
    const weight = (config.impacts[id] ?? 100) / 100
    const previous = currentConfig && (currentConfig.impacts[id] ?? 100) / 100
    if (weight !== previous) {
      for (const { engine } of paths) engine.set_impact(id, weight)
      originalWeights[id] = weight
      review?.edited.add(id)
    }
  }
  const shouldReview = config.aiAdaptive && reviewProviderReady
  if (shouldReview && !adaptive) previousSnapshot = worldSnapshot()
  adaptive = Boolean(shouldReview)
  currentConfig = config
  if (!adaptive || model.day() >= horizon) discardReviews()
  if (model.day() >= horizon) stop()
}

self.onmessage = async ({ data }) => {
  try {
    paths ??= await program
    model = paths[0].engine
    if (data.type === 'initialize') {
      stop()
      discardReviews()
      reviews = []
      runId = data.runId
      const { config, baselines, autoplay } = data
      endpoint = data.endpoint
      trendsEndpoint = data.trendsEndpoint
      trendPreset = trackPreset(data.preset, config)
      trendRun = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
      simulationStart = data.start
      automaticSeed = crypto.getRandomValues(new Uint32Array(1))[0]
      count = baselines.length
      if (count < 1 || count > model.max_countries()) throw new Error('Invalid map geometry count.')
      for (const path of paths) path.engine.init(count, ...dynamics(config, path))
      currentConfig = null
      originalWeights = {}
      applyConfig(config, data.horizon, data.reviewProviderReady)
      for (const { engine } of paths) {
        baselines.forEach(([internet, industry, services, gdp, poverty, food, life, income, population, births, deaths, famine = 0], i) => {
          if (config.observed) {
            engine.set_baseline(i, internet / 100, industry / 100, services / 100, gdp)
            engine.set_social_baseline(i, poverty / 100, food / 100, life, income / 100, population)
            engine.set_demography(i, births / 1000, deaths / 1000)
            engine.set_famine_baseline(i, famine)
          } else {
            engine.set_population(i, population)
          }
        })
        engine.refresh()
      }
      model.capture_baseline()
      previousSnapshot = adaptive ? worldSnapshot() : null
      if (autoplay) play()
      publish()
    } else if (data.type === 'speed') {
      rate = data.value
    } else if (data.runId === runId) {
      if (data.type === 'configure') {
        trendPreset = trackPreset(data.preset, data.config, trendPreset, Boolean(timer) || model.day() > 0)
        applyConfig(data.config, data.horizon, data.reviewProviderReady)
      }
      if (data.type === 'play') play()
      if (data.type === 'pause') stop()
      if (data.type === 'step') {
        stop()
        advance(1)
      } else {
        publish()
      }
    }
  } catch (error) {
    stop()
    postMessage({ type: 'error', message: error.message })
  }
}
