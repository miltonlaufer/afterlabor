import { createReadStream } from 'node:fs'
import { appendFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { deathsId, metrics } from '../src/config.js'
import { presetLabels, trendInterval, trendVersion } from '../src/trend-format.js'

function decode(text) {
  try { return JSON.parse(text) } catch { return null }
}

function valid(row) {
  return [1, trendVersion].includes(row?.version) && typeof row.preset === 'string' && Object.hasOwn(presetLabels, row.preset)
    && typeof row.run === 'string' && /^[a-f0-9]{32}$/.test(row.run)
    && Number.isInteger(row.year) && row.year >= trendInterval && row.year <= 200 && row.year % trendInterval === 0
    && typeof row.adjusted === 'boolean' && Array.isArray(row.values) && row.values.length === metrics.length
    && row.values.every((value, id) => Number.isFinite(value) && Math.abs(value) <= (id === deathsId ? 1e11 : 50))
}

function json(res, code, body, headers = {}) {
  res.writeHead(code, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function summarize(path, preset) {
  const checkpoints = new Map()
  try {
    const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity })
    for await (const line of lines) {
      const row = decode(line)
      if (!valid(row) || row.preset !== preset || row.version !== trendVersion) continue
      const sample = checkpoints.get(row.year) ?? { runs: new Set(), adjustedSamples: 0, sums: Array(metrics.length).fill(0) }
      if (sample.runs.has(row.run)) continue
      sample.runs.add(row.run)
      sample.adjustedSamples += Number(row.adjusted)
      row.values.forEach((value, id) => { sample.sums[id] += value })
      checkpoints.set(row.year, sample)
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return [...checkpoints.entries()].sort(([a], [b]) => a - b).map(([year, sample]) => ({
    year, samples: sample.runs.size, adjustedSamples: sample.adjustedSamples,
    values: sample.sums.map(value => value / sample.runs.size),
  }))
}

export async function presetTrends(req, res, env) {
  const directory = env.AFTERLABOR_TRENDS_DIRECTORY || join(homedir(), '.config', 'afterlabor', 'trends')
  const log = (id, version = trendVersion) => join(directory, `v${version}-${id}.jsonl`)
  if (req.method === 'GET') {
    const rows = await Promise.all(Object.keys(presetLabels).map(async id => [id, await summarize(log(id), id)]))
    return json(res, 200, { intervalYears: trendInterval, scenarios: Object.fromEntries(rows) })
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'GET or POST required' }, { Allow: 'GET, POST' })
  if (req.headers['x-afterlabor'] !== 'preset-trends-v1'
    || req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json(res, 415, { error: 'Simulation JSON required' })
  }
  let length = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > 4096) {
      req.resume()
      return json(res, 413, { error: 'Snapshot too large' })
    }
    chunks.push(chunk)
  }
  const row = decode(Buffer.concat(chunks).toString('utf8'))
  if (!valid(row)) return json(res, 400, { error: 'Invalid preset snapshot' })
  const { version, preset, run, year, adjusted, values } = row
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    await appendFile(log(preset, version), JSON.stringify({ version, preset, run, year, adjusted, values }) + '\n', { mode: 0o600 })
  } catch {
    return json(res, 503, { error: 'Trend storage is unavailable' })
  }
  return json(res, 201, { saved: true })
}
