import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAfterlaborServer } from '../server/index.js'
import { outcomeIds } from '../src/config.js'

async function listen(t, options) {
  const server = createAfterlaborServer(options)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}

function snapshot(width = 28) {
  const ids = outcomeIds.toSorted((a, b) => a - b).slice(0, width - (width === 28 ? 7 : 6))
  const values = Array(width).fill(0)
  values[26] = 123_456_789
  values.length = width
  return { year: 1, equity: false, values, previous: Array(width).fill(0),
    weights: Object.fromEntries(ids.map((id) => [id, 1])) }
}

function post(base, payload, headers = { 'Content-Type': 'application/json', 'X-Afterlabor': 'weights-v1' }) {
  return fetch(`${base}/adapt-weights.php`, { method: 'POST', headers, body: JSON.stringify(payload) })
}

test('Node serves the compiled app and WebAssembly at the configured base path', async (t) => {
  const distDirectory = await mkdtemp(join(tmpdir(), 'afterlabor-server-'))
  t.after(() => rm(distDirectory, { recursive: true, force: true }))
  await mkdir(join(distDirectory, 'assets'))
  await writeFile(join(distDirectory, 'index.html'), '<title>Afterlabor</title>')
  await writeFile(join(distDirectory, 'assets', 'model.wasm'), 'wasm')
  await writeFile(join(distDirectory, 'assets', 'afterlabor-share-v3.jpg'), 'image')
  await writeFile(join(distDirectory, 'assets', 'atlas-map.bin'), 'map')
  await writeFile(join(distDirectory, 'adapt-weights.php'), '<?php echo "secret source";')
  const base = await listen(t, { distDirectory, basePath: '/afterlabor', env: {} })
  const root = await fetch(`${base}/afterlabor`, { redirect: 'manual' })
  assert.equal(root.headers.get('location'), '/afterlabor/')
  assert.equal(await (await fetch(`${base}/afterlabor/`)).text(), '<title>Afterlabor</title>')
  const wasm = await fetch(`${base}/afterlabor/assets/model.wasm`)
  assert.equal(wasm.headers.get('content-type'), 'application/wasm')
  assert.equal(await wasm.text(), 'wasm')
  const shareImage = await fetch(`${base}/afterlabor/assets/afterlabor-share-v3.jpg`, { method: 'HEAD' })
  assert.equal(shareImage.status, 200)
  assert.equal(shareImage.headers.get('content-type'), 'image/jpeg')
  const atlas = await fetch(`${base}/afterlabor/assets/atlas-map.bin`)
  assert.equal(atlas.headers.get('content-type'), 'application/octet-stream')
  assert.equal(await atlas.text(), 'map')
  assert.equal((await fetch(`${base}/afterlabor/assets/missing.wasm`)).status, 404)
  const endpoint = await fetch(`${base}/afterlabor/adapt-weights.php`)
  assert.deepEqual(await endpoint.json(), {
    configured: false, provider: 'OpenAI', model: 'gpt-6-luna', reason: 'provider_not_configured',
  })
})

test('Node enforces the request limits and reports a missing provider', async (t) => {
  const base = await listen(t, { env: {} })
  assert.equal((await post(base, snapshot(), { 'Content-Type': 'application/json' })).status, 415)
  assert.equal((await post(base, { ...snapshot(), year: 0 })).status, 400)
  assert.equal((await post(base, { ...snapshot(), extra: 'x'.repeat(8192) })).status, 413)
  assert.equal((await post(base, snapshot())).status, 503)
})

test('default OpenAI model uses the compact structured review request', async (t) => {
  const request = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'gpt-6-luna')
    assert.deepEqual(body.reasoning, { effort: 'none' })
    assert.equal(body.max_output_tokens, 500)
    const changes = Object.fromEntries(body.text.format.schema.required.map(field => [field, 0]))
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [
      { type: 'output_text', text: JSON.stringify(changes) },
    ] }] })
  }
  const base = await listen(t, { env: { AFTERLABOR_OPENAI_API_KEY: 'test-key' }, request })
  const review = await post(base, snapshot())
  assert.equal(review.status, 200)
  assert.equal((await review.json()).model, 'gpt-6-luna')
})

test('Node forwards bounded world snapshots and validates both provider response formats', async (t) => {
  for (const local of [false, true]) {
    let badAdjustment = false
    const model = 'test-model'
    const env = local ? { AFTERLABOR_OLLAMA_URL: 'http://example.test', AFTERLABOR_OLLAMA_MODEL: model }
      : { AFTERLABOR_OPENAI_API_KEY: 'test-key', AFTERLABOR_OPENAI_MODEL: model }
    const request = async (url, options) => {
      if (url.endsWith('/api/tags')) return Response.json({ models: [{ name: model }] })
      assert.equal(url, local ? 'http://example.test/api/chat' : 'https://api.openai.com/v1/responses')
      if (!local) assert.equal(options.headers.Authorization, 'Bearer test-key')
      const body = JSON.parse(options.body)
      assert.equal(body.reasoning, undefined)
      const sample = JSON.parse(local ? body.messages[1].content : body.input)
      assert.equal(sample.year, 1)
      assert.equal(sample.values.cumulative_deaths_delta, 123_456_789)
      assert.equal(sample.weights, undefined)
      const changes = Object.fromEntries(Object.keys(sample.current_weights).map((field) => [field, 0]))
      changes.gdp_impact = badAdjustment ? 11 : -2
      const reply = JSON.stringify(changes)
      return Response.json(local ? { message: { content: reply } }
        : { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: reply }] }] })
    }
    const base = await listen(t, { env, request })
    const health = await fetch(`${base}/adapt-weights.php`)
    assert.deepEqual(await health.json(), { configured: true, provider: local ? 'Ollama' : 'OpenAI', model })
    for (const width of [27, 28]) {
      const review = await post(base, snapshot(width))
      assert.equal(review.status, 200)
      const result = await review.json()
      assert.equal(result.model, model)
      assert.equal(result.changes[3], -2)
      assert.equal(Object.keys(result.changes).length, outcomeIds.length)
    }
    badAdjustment = true
    assert.equal((await post(base, snapshot())).status, 502)
  }
})
