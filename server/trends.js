import { mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { deathsId, hostileAIId, metrics } from '../src/config.js'
import { hostileFrequencyVersion, presetLabels, trendCohorts, trendInterval, trendVersion } from '../src/trend-format.js'

function decode(text) {
  try { return JSON.parse(text) } catch { return null }
}

const publishedVersions = trendCohorts.map(({ version }) => String(version))

function valid(row) {
  return (row?.version === 1 || trendCohorts.some(({ version }) => version === row?.version)) && typeof row.preset === 'string' && Object.hasOwn(presetLabels, row.preset)
    && typeof row.run === 'string' && /^[a-f0-9]{32}$/.test(row.run)
    && Number.isInteger(row.year) && row.year >= trendInterval && row.year <= 200 && row.year % trendInterval === 0
    && typeof row.adjusted === 'boolean' && Array.isArray(row.values) && row.values.length === metrics.length
    && row.values.every((value, id) => Number.isFinite(value) && Math.abs(value) <= (id === deathsId ? 1e11 : 50))
    && (row.version < hostileFrequencyVersion || [0, 1].includes(row.values[hostileAIId]))
}

function json(res, code, body, headers = {}) {
  res.writeHead(code, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

const schema = await readFile(new URL('../public/preset-trends-schema.sql', import.meta.url), 'utf8')
const sumColumns = metrics.map((_, id) => `m${id}`)
const addSums = sumColumns.map(column => `${column} = ${column} + ?`).join(', ')

async function openTrends(directory) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'trends.sqlite3'))
  try {
    db.exec('PRAGMA busy_timeout = 1500')
    if (db.prepare('PRAGMA user_version').get().user_version === 0) db.exec(schema)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function summarize(db, version) {
  const scenarios = Object.fromEntries(Object.keys(presetLabels).map(preset => [preset, []]))
  const rows = db.prepare('SELECT * FROM trend_totals WHERE version = ? ORDER BY preset, year').all(version)
  for (const row of rows) {
    scenarios[row.preset].push({ year: row.year, samples: row.samples, adjustedSamples: row.adjusted_samples,
      values: sumColumns.map(column => row[column] / row.samples) })
  }
  return scenarios
}

function saveSnapshot(db, { version, preset, run, year, adjusted, values }) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const inserted = db.prepare(`INSERT OR IGNORE INTO trend_snapshots
      (version, preset, year, run, adjusted, metrics_json) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(version, preset, year, run, Number(adjusted), JSON.stringify(values))
    if (inserted.changes) {
      db.prepare('INSERT OR IGNORE INTO trend_totals (version, preset, year) VALUES (?, ?, ?)').run(version, preset, year)
      db.prepare(`UPDATE trend_totals SET samples = samples + 1, adjusted_samples = adjusted_samples + ?, ${addSums}
        WHERE version = ? AND preset = ? AND year = ?`).run(Number(adjusted), ...values, version, preset, year)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export async function presetTrends(req, res, env) {
  const directory = env.AFTERLABOR_TRENDS_DIRECTORY || join(homedir(), '.config', 'afterlabor', 'trends')
  if (req.method === 'GET') {
    const versionParam = new URL(req.url, 'http://localhost').searchParams.get('version') ?? String(trendVersion)
    if (!publishedVersions.includes(versionParam)) {
      return json(res, 400, { error: 'Unknown trend version' })
    }
    try {
      const db = await openTrends(directory)
      try {
        return json(res, 200, { intervalYears: trendInterval, scenarios: summarize(db, Number(versionParam)) })
      } finally {
        db.close()
      }
    } catch {
      return json(res, 503, { error: 'Trend storage is unavailable' })
    }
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
  try {
    const db = await openTrends(directory)
    try {
      saveSnapshot(db, row)
    } finally {
      db.close()
    }
  } catch {
    return json(res, 503, { error: 'Trend storage is unavailable' })
  }
  return json(res, 201, { saved: true })
}
