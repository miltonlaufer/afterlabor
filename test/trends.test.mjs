import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAfterlaborServer } from '../server/index.js'
import { hostileAIId, metrics, presets } from '../src/config.js'
import { averageTrendRuns, hostileFrequencyVersion, trackPreset, trendVersion } from '../src/trend-format.js'

test('only an unchanged preset can keep making contributions during its run', () => {
  const { drift, rush } = presets
  assert.equal(trackPreset('drift', drift), 'drift')
  assert.equal(trackPreset('drift', { ...drift, researchPath: 'race' }), null)
  assert.equal(trackPreset('drift', { ...drift, seed: 7117 }), null)
  assert.equal(trackPreset('drift', { ...drift, hostileStory: false }), null)
  assert.equal(trackPreset('rush', rush, 'drift', true), null)
  assert.equal(trackPreset('drift', drift, null, true), null)
  assert.equal(trackPreset('drift', { ...drift, aiAdaptive: false }), null)
  assert.equal(trackPreset('drift', { ...drift, regulationOverrides: { 0: 12 } }), null)
  assert.equal(trackPreset('drift', { ...drift, impacts: { 11: 98 } }), null)
})

test('unified trends weight each version by its number of runs', () => {
  const values = (score, hostileShare) => Array.from(metrics, (_, id) => id === hostileAIId ? hostileShare : score)
  const cohorts = [
    { version: 2, scenarios: { drift: [
      { year: 5, samples: 3, adjustedSamples: 1, values: values(0.5, 0) },
      { year: 10, samples: 1, adjustedSamples: 0, values: values(0.5, 0) },
    ], rush: [], compact: [] } },
    { version: 3, scenarios: { drift: [
      { year: 5, samples: 1, adjustedSamples: 1, values: values(0.5, 1) },
    ], rush: [], compact: [] } },
    { version: 4, scenarios: { drift: [
      { year: 5, samples: 4, adjustedSamples: 1, values: values(-0.25, 0.5) },
    ], rush: [], compact: [] } },
  ]
  const { drift, rush } = averageTrendRuns(cohorts)
  assert.deepEqual(drift.map(({ year, samples, adjustedSamples, values: scores }) =>
    [year, samples, adjustedSamples, scores[7], scores[hostileAIId]]),
  [[5, 8, 3, 0.125, 0.375], [10, 1, 0, 0.5, 0]])
  assert.deepEqual(rush, [])
})

test('the trend endpoint persists verified checkpoints and averages unique runs by preset and year', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'afterlabor-trends-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const server = createAfterlaborServer({ env: { AFTERLABOR_TRENDS_DIRECTORY: directory } })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const endpoint = `http://127.0.0.1:${server.address().port}/preset-trends.php`
  const valuesWith = (value, hostile) => Array.from(metrics, (_, id) => id === hostileAIId ? hostile : value)
  const first = { version: trendVersion, preset: 'drift', run: 'a'.repeat(32), year: 5, adjusted: false, values: valuesWith(0.2, 0) }
  const save = row => fetch(endpoint, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Afterlabor': 'preset-trends-v1' }, body: JSON.stringify(row) })
  assert.equal((await save({ ...first, year: 3 })).status, 400)
  assert.equal((await save({ ...first, preset: 'custom' })).status, 400)
  assert.equal((await save({ ...first, values: valuesWith(0.2, 0.5) })).status, 400)
  assert.equal((await save({ ...first, version: 1, year: 15 })).status, 201)
  assert.equal((await save({ ...first, version: 2, values: valuesWith(0.2, 0.5) })).status, 201)
  assert.equal((await save({ ...first, version: hostileFrequencyVersion, values: valuesWith(0.6, 0.5) })).status, 400)
  assert.equal((await save({ ...first, version: hostileFrequencyVersion, values: valuesWith(0.6, 1) })).status, 201)
  assert.equal((await save(first)).status, 201)
  assert.equal((await save(first)).status, 201)
  assert.equal((await save({ ...first, run: 'b'.repeat(32), adjusted: true, values: valuesWith(0.6, 1) })).status, 201)
  assert.equal((await save({ ...first, year: 10 })).status, 201)
  assert.equal((await save({ ...first, preset: 'rush' })).status, 201)
  const duplicate = { ...first, adjusted: true, values: valuesWith(10, 1) }
  const simultaneous = await Promise.all([save(duplicate), save(duplicate)])
  assert.deepEqual(simultaneous.map(response => response.status), [201, 201])
  const result = await (await fetch(endpoint)).json()
  assert.deepEqual(result.scenarios.drift.map(({ year, samples, adjustedSamples, values }) => [year, samples, adjustedSamples, values[11]]),
    [[5, 2, 1, 0.4], [10, 1, 0, 0.2]])
  assert.equal(result.scenarios.drift[0].values[hostileAIId], 0.5)
  const previous = await (await fetch(`${endpoint}?version=2`)).json()
  assert.equal(previous.scenarios.drift[0].samples, 1)
  assert.equal(previous.scenarios.drift[0].values[hostileAIId], 0.5)
  const priorHostileVersion = await (await fetch(`${endpoint}?version=${hostileFrequencyVersion}`)).json()
  assert.equal(priorHostileVersion.scenarios.drift[0].values[hostileAIId], 1)
  assert.equal((await fetch(`${endpoint}?version=1`)).status, 400)
  assert.equal(result.scenarios.rush[0].samples, 1)
  assert.deepEqual(result.scenarios.compact, [])
  assert.deepEqual(Object.keys(result.scenarios.drift[0]), ['year', 'samples', 'adjustedSamples', 'values'])

  const { DatabaseSync } = await import('node:sqlite')
  const database = new DatabaseSync(join(directory, 'trends.sqlite3'), { readOnly: true })
  try {
    assert.equal(database.prepare('SELECT count(*) AS count FROM trend_snapshots').get().count, 7)
    assert.equal(database.prepare('SELECT count(*) AS count FROM trend_totals WHERE version = ?').get(trendVersion).count, 3)
  } finally {
    database.close()
  }
})

test('trend colors reflect the direction and severity of outcomes', async () => {
  const { concentrationId, incomeShareId } = await import('../src/config.js')
  const { trendOutcomeColor } = await import('../src/trend-colors.js')
  const baselines = []
  baselines[concentrationId] = 0.21
  baselines[incomeShareId] = 0.19
  assert.equal(trendOutcomeColor(0.65, concentrationId, baselines), '#ff6c77')
  assert.match(trendOutcomeColor(0.32, concentrationId, baselines), /color-mix/)
  assert.equal(trendOutcomeColor(0.18, concentrationId, baselines), 'var(--green)')
  assert.equal(trendOutcomeColor(0.16, incomeShareId, baselines), '#ff6c77')
  assert.equal(trendOutcomeColor(0.1, 7, baselines), 'var(--green)')
  assert.equal(trendOutcomeColor(-0.1, 7, baselines), '#ff6c77')
  assert.equal(trendOutcomeColor(-0.01, 21, baselines), 'var(--green)')
  assert.equal(trendOutcomeColor(0.03, 27, baselines), '#ff6c77')
  assert.equal(trendOutcomeColor(0, hostileAIId, baselines), 'var(--muted)')
})
