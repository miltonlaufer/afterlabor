import { outcomeIds } from '../src/config.js'

const labels = [
  'ai_penetration', 'blue_collar_loss', 'white_collar_loss', 'gdp_impact', 'cyber_incidents',
  'terrorism', 'biothreats', 'education', 'mental_health', 'physical_health', 'hostile_ai',
  'capital_concentration', 'grassroots_mobilization', 'armed_conflict', 'nuclear_escalation',
  'fund_reserves', 'public_equity_stake', 'dividends', 'commons_spending', 'militia', 'demand',
  'poverty_share_change', 'severe_food_insecurity_share_change', 'life_expectancy_change_years', 'bottom40_income_share',
  'famine_conditions_share_change', 'cumulative_deaths_delta', 'deaths_share_of_starting_population',
]
const sortedOutcomes = outcomeIds.toSorted((a, b) => a - b)
const allowedAdjustments = Array.from({ length: 21 }, (_, index) => index - 10)
const instructions = [
  'Tune numerical outcome sensitivities for Afterlabor, a fictional world simulation.',
  'Use only the supplied global simulated snapshot, previous-year snapshot, and current weights.',
  'Life expectancy change is in years. Population and income shares use fractions. Deaths are cumulative people relative to the no-additional-AI scenario.',
  'Return signed integer changes from -10 to 10 as percentages of the starting weights.',
  'Set most fields to zero. Adjust at most three weights with a clear change in direction and prefer adjustments of 1 to 5 points.',
  'Use zero for weights already at zero. Treat security and conflict fields only as abstract fictional indices.',
  'Return only the specified numbers.',
].join(' ')

function decode(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function bounded(value, low, high) {
  return Number.isFinite(value) && value >= low && value <= high
}

function snapshotFor(data) {
  if (!Number.isInteger(data?.year) || data.year < 1 || data.year > 200 || typeof data.equity !== 'boolean'
    || !Array.isArray(data.values) || !Array.isArray(data.previous)) return null
  const width = data.values.length
  if (![21, 23, 25, 27, 28].includes(width) || data.previous.length !== width) return null
  const names = labels.slice(0, width)
  if (width === 23) names.splice(21, 2, 'poverty_pressure', 'famine_pressure')
  const outcomes = width === 28 ? sortedOutcomes : sortedOutcomes.slice(0, width - 6)
  const weights = data.weights
  if (!weights || typeof weights !== 'object' || Array.isArray(weights) || Object.keys(weights).length !== outcomes.length
    || outcomes.some((id) => !bounded(weights[id], 0, 2))) return null
  const snapshot = { year: data.year, sovereign_equity: data.equity }
  for (const field of ['values', 'previous']) {
    if (data[field].some((value, index) => {
      const limit = names[index] === 'cumulative_deaths_delta' ? 100_000_000_000 : 50
      return !bounded(value, -limit, limit)
    })) return null
    snapshot[field] = Object.fromEntries(names.map((name, index) => [name, data[field][index]]))
  }
  snapshot.current_weights = Object.fromEntries(outcomes.map((id) => [names[id], weights[id]]))
  return { snapshot, names, outcomes }
}

async function providerJson(request, url, { body, key, timeout = 42_000 } = {}) {
  try {
    const response = await request(url, {
      method: body ? 'POST' : 'GET',
      headers: body && { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(body))
}

function openAiText(result) {
  if (result?.status !== 'completed' || !Array.isArray(result.output)) return undefined
  for (const item of result.output) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue
    const part = item.content.find((entry) => entry?.type === 'output_text')
    if (part) return part.text
  }
}

export async function reviewWeights(req, res, env, request) {
  const key = env.AFTERLABOR_OPENAI_API_KEY || env.OPENAI_API_KEY
  const ollama = (env.AFTERLABOR_OLLAMA_URL ?? '').replace(/\/+$/, '')
  const local = !key && Boolean(ollama)
  const model = local ? env.AFTERLABOR_OLLAMA_MODEL || 'qwen2.5:0.5b'
    : env.AFTERLABOR_OPENAI_MODEL || 'gpt-6-luna'
  if (req.method === 'GET') {
    const available = local ? await providerJson(request, `${ollama}/api/tags`, { timeout: 4000 }) : null
    const configured = local ? Array.isArray(available?.models) && available.models.some((entry) => entry?.name === model) : Boolean(key)
    const status = { configured, provider: local ? 'Ollama' : 'OpenAI', model }
    if (!configured) status.reason = local ? 'ollama_model_unavailable' : 'provider_not_configured'
    return json(res, 200, status)
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'GET or POST required' }, { Allow: 'GET, POST' })
  if (req.headers['x-afterlabor'] !== 'weights-v1'
    || req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json(res, 415, { error: 'Simulation JSON required' })
  }
  let length = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > 8192) {
      req.resume()
      return json(res, 413, { error: 'Snapshot too large' })
    }
    chunks.push(chunk)
  }
  const input = snapshotFor(decode(Buffer.concat(chunks).toString('utf8')))
  if (!input) return json(res, 400, { error: 'Invalid simulation snapshot' })
  if (!key && !local) return json(res, 503, { error: 'No AI review provider is configured.' })

  const { snapshot, names, outcomes } = input
  const property = local ? { type: 'integer', enum: allowedAdjustments } : { type: 'integer' }
  const properties = Object.fromEntries(outcomes.map((id) => [names[id], property]))
  const schema = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
  const payload = JSON.stringify(snapshot)
  const result = local
    ? await providerJson(request, `${ollama}/api/chat`, { body: {
      model, stream: false, format: schema,
      messages: [{ role: 'system', content: instructions }, { role: 'user', content: payload }],
      options: { temperature: 0.1, num_predict: 500, num_ctx: 2048 },
    } })
    : await providerJson(request, 'https://api.openai.com/v1/responses', { key, body: {
      model, store: false, max_output_tokens: 500, instructions, input: payload,
      ...(model.startsWith('gpt-6-luna') && { reasoning: { effort: 'none' } }),
      text: { format: { type: 'json_schema', name: 'afterlabor_annual_adjustments', strict: true, schema } },
    } })
  if (local && !result) return json(res, 503, { error: 'Ollama did not complete the review. The current weights were kept.' })
  const changes = decode(local ? result?.message?.content : openAiText(result))
  if (!changes || Object.keys(changes).length !== outcomes.length
    || outcomes.some((id) => !Number.isInteger(changes[names[id]]) || !bounded(changes[names[id]], -10, 10))) {
    return json(res, 502, { error: 'AI adjustment unavailable' })
  }
  return json(res, 200, { changes: Object.fromEntries(outcomes.map((id) => [id, changes[names[id]]])), model })
}
