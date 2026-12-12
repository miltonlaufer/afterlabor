import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayValue, metrics, presets, scenarioDate, simulationDays } from '../src/config.js'

test('the default timeline ends on 22 July 2122 including leap days', () => {
  const start = Date.UTC(2026, 11, 12)
  const days = simulationDays(start, presets.drift.endDate)
  assert.equal(scenarioDate(start, days), '22 Jul 2122')
  assert.equal(days, (Date.UTC(2122, 6, 22) - start) / 86_400_000)
  assert.equal(simulationDays(Date.UTC(2028, 1, 28), '2028-03-01'), 2)
})

test('demographic changes display quantities with their real units', () => {
  assert.equal(displayValue(0.025, metrics[21]), '+2.5 pp')
  assert.equal(displayValue(-0.02, metrics[22]), '−2.0 pp')
  assert.equal(displayValue(1.2, metrics[23]), '+1.2 yr')
  assert.equal(displayValue(0.14, metrics[24]), '14.0%')
})
