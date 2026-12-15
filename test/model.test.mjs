import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { researchSchedule } from '../src/research-pathways.js'

const wasmUrl = new URL('../src/model.wasm', import.meta.url)
const metrics = 28
const countries = 4
const testRuns = 365 * 6

async function run(equity, tailRisk = 0, days = testRuns, seed = 7117, adoption = 0.9) {
  const { instance } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const { memory, init, step, values_ptr, day } = instance.exports
  init(countries, seed, adoption, 0.8, 0.55, 0.45, +equity, tailRisk, 0.15, 0.8)
  const data = () => Array.from(new Float64Array(memory.buffer, values_ptr(), (countries + 1) * metrics))
  const start = data()
  for (let i = 0; i < days; i += 1) step()
  assert.equal(day(), days)
  return { start, values: data() }
}

test('daily transitions are deterministic and produce finite country and world metrics', async () => {
  const baseline = await run(false)
  assert.deepEqual(baseline, await run(false))
  assert.ok(baseline.values.every(Number.isFinite))
  assert.notDeepEqual(baseline.start, baseline.values)
  assert.notDeepEqual(baseline.values.slice(0, metrics), baseline.values.slice(metrics, 2 * metrics))
  assert.notDeepEqual(baseline.values, (await run(false, 0, testRuns, 22)).values)
})

test('sovereign equity changes the economic path and splits its payout 70/30', async () => {
  const off = (await run(false)).values
  const on = (await run(true)).values
  assert.equal(off[17], 0)
  assert.ok(on[17] > 0)
  assert.ok(on[18] > 0)
  assert.ok(on[16] > 0 && on[16] <= 0.10)
  assert.ok(Math.abs(on[17] / on[18] - 7 / 3) < 1e-10)
  assert.notEqual(on[3], off[3])
  assert.ok(on[11] < off[11])
})

test('zero adoption preserves initial penetration without creating labor displacement', async () => {
  const { start, values } = await run(false, 0, testRuns, 7117, 0)
  assert.equal(values[0], start[0])
  assert.equal(values[1], 0)
  assert.equal(values[2], 0)
  assert.ok(start[11] > 0)
  assert.equal(values[11], start[11])
})

test('concentration can rise or fall relative to its starting income-share proxy', async () => {
  const { instance: { exports: model } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const scenario = (equity) => {
    model.init(1, 7117, 0.64, 0, 0.95, 0.1, +equity, 0, 0, 1)
    model.set_social_baseline(0, 0.12, 0.26, 74, 0.19, 800000)
    model.refresh()
    model.capture_baseline()
    const values = new Float64Array(model.memory.buffer, model.values_ptr(), metrics)
    assert.ok(Math.abs(values[11] - 0.205) < 1e-12)
    for (let day = 0; day < 365 * 20; day++) model.step()
    return new Float64Array(model.memory.buffer, model.changes_ptr(), metrics)[11]
  }
  assert.ok(scenario(false) > 0)
  assert.ok(scenario(true) < 0)
})

test('a disabled tail-risk branch stays dormant', async () => {
  const { values } = await run(false, 0, 365 * 30)
  for (let i = 0; i <= countries; i += 1) {
    assert.equal(values[i * metrics + 10], 0)
    assert.equal(values[i * metrics + 14], 0)
  }
})

test('hostile AI occurrence varies with the seed and slows with AI rollout', async () => {
  const { instance: { exports: model } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  function eventDay(seed, slowdown, enabled) {
    model.init(4, seed, 0.92, 0.87, 0.34, 0.73, 0, 0.58, 0.1, 0.8)
    model.set_hostile_story(enabled)
    model.set_rule(0, slowdown)
    model.set_rule(2, 0.10)
    for (let day = 0; day < 365 * 16; day++) {
      model.step()
      if (model.hostile_triggered()) return model.day()
    }
    return null
  }
  const seeds = Array.from({ length: 32 }, (_, id) => id * 541 + 19)
  const rush = seeds.map(seed => eventDay(seed, 0.04, true))
  const slow = seeds.map(seed => eventDay(seed, 0.95, true))
  assert.ok(new Set(rush.filter(Boolean)).size > 1)
  assert.ok(rush.filter(Boolean).length > slow.filter(Boolean).length)
  assert.ok(rush.every(day => day === null || day > 365 * 3))
  const first = rush.findIndex(Boolean)
  assert.equal(eventDay(seeds[first], 0.04, true), rush[first])
  assert.equal(eventDay(seeds[first], 0.04, false), null)
  for (let day = 0; day < 365 * 6; day++) model.step()
  assert.equal(model.hostile_triggered(), 0)
  eventDay(seeds[first], 0.04, true)
  for (let day = 0; day < 365 * 6; day++) model.step()
  assert.equal(model.hostile_active(), 0)
  assert.equal(model.hostile_triggered(), 1)
})

test('learning can gain in stable conditions and decline under crisis despite high AI adoption', async () => {
  const { instance: { exports: model } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  function education(adoption, hostileStory, conflictWeight, learningWeight = 1) {
    model.init(4, 7117, adoption, 0.57, 0.51, 0.85, 0, 0.75, 0.1, 0.8)
    model.set_hostile_story(hostileStory)
    model.set_rule(4, 0.50)
    model.set_impact(7, learningWeight)
    model.set_impact(13, conflictWeight)
    for (let day = 0; day < 365 * 25; day++) model.step()
    const world = new Float64Array(model.memory.buffer, model.values_ptr(), 5 * metrics).slice(4 * metrics)
    return { adoption: world[0], education: world[7], war: world[13] }
  }
  const stable = education(0.92, false, 0)
  const crisis = education(0.92, true, 1.5)
  assert.equal(stable.adoption, crisis.adoption)
  assert.ok(crisis.adoption > 0.8)
  assert.ok(stable.education > 0)
  assert.ok(crisis.war > stable.war)
  assert.ok(crisis.education < 0)
  assert.equal(education(0.92, true, 1.5, 0).education, 0)
  assert.equal(education(0, false, 0).education, 0)
})

test('research pathways change the frontier timeline and feed through to model outcomes', async () => {
  const { instance: { exports: model } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const start = Date.parse('2026-12-15')
  function runPath(path, seed = 7117, adoption = 0.8) {
    model.init(4, seed, adoption, 0.8, 0.4, 0.5, 0, 0.75, 0.1, 0.8)
    model.set_research_path(...researchSchedule(path, start))
  }
  function advanceTo(date) {
    const target = (Date.parse(date) - start) / 86_400_000
    while (model.day() < target) model.step()
  }
  const value = id => new Float64Array(model.memory.buffer, model.values_ptr(), 5 * metrics)[4 * metrics + id]
  runPath('baseline')
  advanceTo('2028-07-01')
  const baselineAdoption = value(0)
  runPath('race')
  advanceTo('2028-07-01')
  assert.equal(model.frontier_progress(), 1)
  assert.ok(value(0) > baselineAdoption)

  runPath('planA')
  advanceTo('2029-03-01')
  const pauseAdoption = value(0)
  assert.equal(model.frontier_progress(), 0.25)
  assert.equal(model.training_paused(), 1)
  advanceTo('2029-09-30')
  assert.equal(model.frontier_progress(), 0.25)
  assert.equal(model.training_paused(), 1)
  assert.ok(value(0) > pauseAdoption)
  advanceTo('2029-10-01')
  assert.equal(model.training_paused(), 0)
  advanceTo('2033-01-01')
  assert.equal(value(17), 0)
  advanceTo('2034-01-01')
  assert.ok(value(17) > 0)
  assert.equal(value(16), 0)
  assert.ok(model.frontier_progress() < 1)
  advanceTo('2040-01-01')
  assert.equal(model.frontier_progress(), 1)

  runPath('planA', 7117, 0)
  advanceTo('2041-01-01')
  assert.equal(value(17), 0)
  assert.equal(model.hostile_triggered(), 0)

  const seeds = Array.from({ length: 32 }, (_, id) => id * 541 + 19)
  function triggerCount(path) {
    return seeds.filter(seed => {
      runPath(path, seed)
      advanceTo('2031-01-01')
      return model.hostile_triggered()
    }).length
  }
  const raceCount = triggerCount('race')
  assert.ok(raceCount > triggerCount('planA'))
  assert.ok(raceCount < seeds.length)
})

test('domestic and international rules change the trajectory and outcome controls can zero a channel', async () => {
  const { instance } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const { memory, init, step, values_ptr, set_rule, set_impact } = instance.exports
  function scenario(brake, domestic, international, cyber) {
    init(countries, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
    set_rule(0, brake)
    set_rule(1, domestic)
    set_rule(2, international)
    set_impact(4, cyber)
    for (let i = 0; i < testRuns; i++) step()
    return Array.from(new Float64Array(memory.buffer, values_ptr(), metrics))
  }
  const baseline = scenario(0, 0, 0, 1)
  assert.ok(scenario(0.9, 0, 0, 1)[0] < baseline[0])
  assert.ok(scenario(0, 0.9, 0, 1)[4] < baseline[4])
  assert.ok(scenario(0, 0, 0.9, 1)[13] < baseline[13])
  assert.equal(scenario(0, 0, 0, 0)[4], 0)
})

test('observed connectivity anchors a country and GDP weights only the global GDP result', async () => {
  const { instance } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const { memory, init, step, values_ptr, set_baseline, refresh } = instance.exports
  init(2, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  set_baseline(0, 1, 0.2, 0.7, 80)
  set_baseline(1, 0, 0.2, 0.7, 20)
  refresh()
  const data = new Float64Array(memory.buffer, values_ptr(), 3 * metrics)
  assert.ok(data[0] > data[metrics])
  assert.ok(Math.abs(data[2 * metrics] - (data[0] + data[metrics]) / 2) < 1e-10)
  for (let i = 0; i < testRuns; i++) step()
  assert.ok(Math.abs(data[2 * metrics + 3] - (data[3] * 0.8 + data[metrics + 3] * 0.2)) < 1e-10)
})

test('rapid adoption builds GDP benefits gradually, even without displacement', async () => {
  const { instance } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const { memory, init, step, values_ptr } = instance.exports
  init(countries, 7117, 0.92, 0, 0.75, 0.1, 0, 0, 0, 0.8)
  const data = new Float64Array(memory.buffer, values_ptr(), (countries + 1) * metrics)
  const world = countries * metrics
  for (let day = 0; day < 1290; day++) step()
  assert.ok(data[world] > 0.7, 'the test reaches widespread AI adoption')
  const nearTerm = data[world + 3]
  assert.ok(nearTerm > 0 && nearTerm < 0.06, `day 1,290 GDP impact was ${nearTerm}`)
  for (let day = 1290; day < 3650; day++) step()
  const decade = data[world + 3]
  assert.ok(decade > nearTerm && decade < 0.16, `year-ten GDP impact was ${decade}`)
})

test('the map retains latest fictional event dates per region and clears them on a new run', async () => {
  const { instance } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const model = instance.exports
  const days = 365 * 10
  const count = 40
  const reset = () => model.init(count, 7117, 0.92, 0.87, 0.34, 0.73, 0, 0.58, 0, 0.8)
  reset()
  for (let day = 0; day < days; day++) model.step()
  const dates = new Int32Array(model.memory.buffer, model.event_dates_ptr(), (count + 1) * metrics)
  assert.ok(dates.some((day, offset) => offset % metrics === 12 && day > 0 && day <= days))
  assert.ok(dates.some((day, offset) => offset % metrics === 4 && day > 0 && day <= days))
  const totals = new Int32Array(model.memory.buffer, model.event_totals_ptr(), (count + 1) * metrics)
  assert.ok(totals[count * metrics + 4] > 0)
  assert.equal(totals[count * metrics + 4], Array.from({ length: count }, (_, i) => totals[i * metrics + 4])
    .reduce((sum, total) => sum + total, 0))
  reset()
  assert.ok(dates.every((day) => day === 0))
  assert.ok(totals.every((total) => total === 0))
})

test('AI weight adjustments are bounded by the user starting sensitivity', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  m.init(countries, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  m.set_impact(3, 0.8)
  m.set_impact(4, 0)
  assert.ok(Math.abs(m.adjust_impact(3, 100, 0.8) - 0.88) < 1e-10)
  for (let i = 0; i < 10; i++) m.adjust_impact(3, 10, 0.8)
  assert.ok(Math.abs(m.get_impact(3) - 1.2) < 1e-10)
  for (let i = 0; i < 20; i++) m.adjust_impact(3, -10, 0.8)
  assert.equal(m.get_impact(3), 0.4)
  assert.equal(m.adjust_impact(4, 10, 0), 0)
  m.init(countries, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  assert.equal(m.get_impact(3), 1)
})

test('poverty and food insecurity shares respond to disruption and social protection', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  assert.equal(m.metric_count(), metrics)
  function scenario(equity, poverty = 1, famine = 1) {
    m.init(countries, 7117, 0.92, 0.87, 0.25, 0.85, +equity, 0, 0, 0.8)
    m.set_impact(21, poverty)
    m.set_impact(22, famine)
    const size = m.metric_count()
    const rows = new Float64Array(m.memory.buffer, m.values_ptr(), (countries + 1) * size)
    assert.equal(rows[21], 0)
    assert.equal(rows[22], 0)
    for (let day = 0; day < 365 * 16; day++) m.step()
    return rows.slice(countries * size + 21, countries * size + 23)
  }
  const [poverty, famine] = scenario(false)
  const [protectedPoverty, protectedFamine] = scenario(true)
  assert.ok(poverty > 0 && poverty <= 1)
  assert.ok(famine > 0 && famine <= 1)
  assert.ok(protectedPoverty < poverty)
  assert.ok(protectedFamine < famine)
  assert.deepEqual(Array.from(scenario(false, 0, 0)), [0, 0])
})

test('famine changes can rise or fall relative to an anchored starting population', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  const world = 2 * metrics
  function run(adoption, equity, famineWeight = 1) {
    m.init(2, 7117, adoption, equity ? 0 : 0.92, equity ? 0.80 : 0.20, equity ? 0 : 0.90, +equity, 0, 0, 0.8)
    m.set_social_baseline(0, 0.15, 0.20, 74, 0.16, 1_000_000)
    m.set_social_baseline(1, 0.15, 0.20, 74, 0.16, 500_000)
    m.set_famine_baseline(0, 12_000)
    m.set_impact(25, famineWeight)
    m.refresh()
    m.capture_baseline()
    const readTotals = () => new Float64Array(m.memory.buffer, m.famine_totals_ptr(), 6)
    assert.deepEqual(Array.from(readTotals()), [12_000, 0, 0, 0, 12_000, 0])
    for (let day = 0; day < 365 * 20; day++) m.step()
    const [start, change, , uncovered, totalStart, totalChange] = readTotals()
    const rows = new Float64Array(m.memory.buffer, m.values_ptr(), 3 * metrics)
    const deviations = new Float64Array(m.memory.buffer, m.changes_ptr(), rows.length)
    assert.ok(Math.abs(totalChange - rows[world + 25] * 1_500_000) < 1e-8)
    assert.equal(rows[world + 25], deviations[world + 25])
    assert.equal(totalStart, start)
    assert.ok(change >= -start)
    assert.ok(uncovered >= 0)
    return change
  }
  assert.equal(run(0, false), 0)
  assert.equal(run(0.95, true, 0), 0)
  assert.ok(run(0.95, true) < 0)
  assert.ok(run(0.95, false) > 0)
})

test('population changes, lifespan and lower-income share use their own scales and world weights', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  assert.equal(m.metric_count(), metrics)
  m.init(2, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  m.set_social_baseline(0, 0.03, 0.06, 82, 0.21, 80)
  m.set_social_baseline(1, 0.20, 0.35, 67, 0.10, 20)
  m.refresh()
  const rows = new Float64Array(m.memory.buffer, m.values_ptr(), 3 * metrics)
  assert.equal(rows[24], 0.21)
  assert.equal(rows[metrics + 24], 0.10)
  assert.ok(Math.abs(rows[2 * metrics + 24] - 0.188) < 1e-10)
  for (let day = 0; day < 365 * 74; day++) m.step()
  for (const [offset, poverty, food] of [[0, 0.03, 0.06], [metrics, 0.20, 0.35]]) {
    assert.ok(rows[offset + 21] >= -poverty && rows[offset + 21] <= 1 - poverty)
    assert.ok(rows[offset + 22] >= -food && rows[offset + 22] <= 1 - food)
    assert.ok(Math.abs(rows[offset + 23]) < 10)
    assert.ok(rows[offset + 24] > 0 && rows[offset + 24] <= 0.40)
    assert.notEqual(rows[offset + 23], 0)
  }
  for (const id of [21, 22, 23, 24]) {
    assert.ok(Math.abs(rows[2 * metrics + id] - (rows[id] * 0.8 + rows[metrics + id] * 0.2)) < 1e-10)
  }
})

test('matched paths subtract background deaths and use starting population for the death percentage', async () => {
  const wasm = await WebAssembly.compile(await readFile(wasmUrl))
  async function scenario(adoption, equity, deathWeight = 1) {
    const { exports: m } = await WebAssembly.instantiate(wasm)
    m.init(2, 7117, adoption, 0.90, 0.30, 0.85, +equity, 0.15, 0, 0.8)
    m.set_social_baseline(0, 0.12, 0.26, 74, 0.19, 800000)
    m.set_social_baseline(1, 0.20, 0.34, 69, 0.17, 200000)
    m.set_demography(0, 0.02, 0.01)
    m.set_demography(1, 0.02, 0.01)
    m.set_impact(26, deathWeight)
    m.set_hostile_story(0)
    m.refresh()
    for (let day = 0; day < 365 * 16; day++) m.step()
    return m
  }
  const main = await scenario(0.95, true)
  const control = await scenario(0, true)
  const rawControl = new Float64Array(control.memory.buffer, control.values_ptr(), 3 * metrics)
  assert.ok(rawControl[26] > 0)
  assert.notEqual(new Float64Array(control.memory.buffer, control.population_ptr(), 2)[0], 800000)
  const comparison = (engine, ref) => {
    new Float64Array(engine.memory.buffer, engine.reference_ptr(), 3 * metrics).set(ref)
    return new Float64Array(engine.memory.buffer, engine.comparison_ptr(), 3 * metrics)
  }
  const paired = comparison(main, rawControl)
  assert.ok(Math.abs(paired[metrics * 2 + 26] - (paired[26] + paired[metrics + 26])) < 1e-8)
  assert.equal(paired[metrics * 2 + 27], paired[metrics * 2 + 26] / 1e6)
  assert.notEqual(paired[26], 0)
  assert.equal(comparison(control, rawControl)[metrics * 2 + 26], 0)
  assert.equal(comparison(await scenario(0.95, true, 0), await scenario(0, true, 0).then(m =>
    new Float64Array(m.memory.buffer, m.values_ptr(), 3 * metrics)))[metrics * 2 + 26], 0)
})

test('domestic regulation overrides change only the selected region’s adoption', async () => {
  const wasm = await WebAssembly.compile(await readFile(wasmUrl))
  async function adoption(override) {
    const { exports: m } = await WebAssembly.instantiate(wasm)
    m.init(2, 7117, 0.9, 0.8, 0.55, 0, 0, 0, 0, 0.8)
    m.set_domestic(0, override)
    for (let day = 0; day < 365; day++) m.step()
    const rows = new Float64Array(m.memory.buffer, m.values_ptr(), 3 * metrics)
    return [rows[0], rows[metrics]]
  }
  const defaults = await adoption(-1)
  const stricter = await adoption(1)
  assert.ok(stricter[0] < defaults[0])
  assert.equal(stricter[1], defaults[1])
})

test('change frames compare income shares to each region’s initialized baseline', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  m.init(2, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  m.set_social_baseline(0, 0.04, 0.08, 75, 0.15, 800000)
  m.set_social_baseline(1, 0.08, 0.12, 72, 0.20, 200000)
  m.refresh()
  m.capture_baseline()
  const current = new Float64Array(m.memory.buffer, m.values_ptr(), 3 * metrics)
  const changes = () => new Float64Array(m.memory.buffer, m.changes_ptr(), 3 * metrics)
  assert.equal(changes()[24], 0)
  assert.equal(changes()[metrics + 24], 0)
  for (let day = 0; day < 365 * 10; day++) m.step()
  const delta = changes()
  assert.ok(delta[24] < 0)
  assert.equal(delta[24], current[24] - 0.15)
  assert.equal(delta[metrics + 24], current[metrics + 24] - 0.20)
  assert.ok(Math.abs(delta[2 * metrics + 24] - (delta[24] * 0.8 + delta[metrics + 24] * 0.2)) < 1e-10)
})

test('changing scenario inputs in place preserves the day and starting values', async () => {
  const { instance: { exports: m } } = await WebAssembly.instantiate(await readFile(wasmUrl))
  m.init(countries, 7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  m.capture_baseline()
  const current = new Float64Array(m.memory.buffer, m.values_ptr(), (countries + 1) * metrics)
  for (let day = 0; day < 120; day++) m.step()
  const previous = current.slice()
  m.set_dynamics(7117, 0, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  assert.equal(m.day(), 120)
  assert.deepEqual(current, previous)
  m.step()
  assert.equal(m.day(), 121)
  assert.equal(current[0], previous[0])
  assert.ok(new Float64Array(m.memory.buffer, m.changes_ptr(), (countries + 1) * metrics)[0] > 0)
  m.set_dynamics(7117, 0.9, 0.8, 0.55, 0.7, 0, 0, 0, 0.8)
  m.step()
  assert.ok(current[0] > previous[0])
})
