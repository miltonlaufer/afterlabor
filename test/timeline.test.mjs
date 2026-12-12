import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayValue, metrics, presets, scenarioDate, simulationDays } from '../src/config.js'

test('the default timeline reaches the end of 2100 including leap days', () => {
  const start = Date.UTC(2026, 11, 12)
  const days = simulationDays(start, presets.drift.endYear)
  assert.equal(scenarioDate(start, days), '31 Dec 2100')
  assert.equal(days, (Date.UTC(2100, 11, 31) - start) / 86_400_000)
})

test('demographic changes display quantities with their real units', () => {
  assert.equal(displayValue(0.025, metrics[21]), '+2.5 pp')
  assert.equal(displayValue(-0.02, metrics[22]), '−2.0 pp')
  assert.equal(displayValue(1.2, metrics[23]), '+1.2 yr')
  assert.equal(displayValue(0.14, metrics[24]), '14.0%')
})
