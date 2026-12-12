import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapScale } from '../src/mapScale.js'

test('change maps hold zero neutral even if every country declines', () => {
  const scale = mapScale({ signed: true, range: 0.05 }, [-0.045, -0.02], true, true)
  assert.equal(scale.low, -0.045)
  assert.equal(scale.high, 0.045)
  assert.equal(scale.color(0), 'rgb(36 43 42)')
  assert.equal(scale.color(scale.low), 'rgb(230 76 88)')
})
