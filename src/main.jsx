import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider as TooltipProvider } from '@radix-ui/react-tooltip'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import { baselineCount, countries, countryBaselines, countryCount, prepareAtlas, regionValue } from './atlas'
import Controls, { PresetSelector, SimulationAction } from './Controls'
import { concentrationId, deathShareId, deathsId, defaultSpeed, displayValue, famineId, incomeShareComparison, incomeShareId, metrics, presets, scenarioDate, simulationDays, speeds, startOfToday } from './config'
import PresetTrends from './PresetTrends'
import { concentrationColorTip, concentrationComparison } from './concentration'
import { famineBaselines, famineSourceUrl } from './famine-baseline'
import Readout from './Readout'
import { datasets, research } from './sources'
import WorldMap from './WorldMap'
import Tooltip from './Tooltip'
import './style.css'

const peopleCountFormat = { unit: 'people' }
const famineSources = Object.values(famineBaselines).sort((a, b) => b.people - a.people)

function Sources({ modal, country }) {
  const region = countries[country]
  const labels = { internet: 'Internet access', industry: 'Industry employment', services: 'Services employment',
    gdp: 'GDP', poverty: 'Extreme poverty', food: 'Severe food insecurity', life: 'Life expectancy',
    bottom40: 'Bottom 40% income share', population: 'Population', births: 'Crude birth rate', deaths: 'Crude death rate' }
  return (
    <dialog ref={modal} className="sources-modal" aria-labelledby="sources-title"
      onClick={(event) => { if (event.target === event.currentTarget) modal.current.close() }}>
      <div className="source-content">
        <div className="panel-heading source-heading">
          <h2 id="sources-title">Data sources</h2>
          <form method="dialog"><button aria-label="Close data sources" autoFocus>×</button></form>
        </div>
        <div className="source-body">
          <p>Afterlabor is a work of speculative fiction. Observations anchor the starting profiles. The scenario relationships, coefficients and simulated events are artistic assumptions.</p>
          <h3>Numerical inputs and map</h3>
          <p>World Bank values use each region’s most recent available observation from 2019–2025. {baselineCount} of {countryCount} mapped regions have at least one observation. Missing starting values use fixed synthetic defaults.</p>
          {region && <p className="baseline-note"><strong>{region.name}</strong> {Object.entries(labels)
            .map(([key, label]) => `${label}: ${region.baseline?.[key]?.[1] ?? 'unavailable'}`).join(' · ')}</p>}
          <h3>Day-zero famine baseline</h3>
          <p>These 2026 assessments and projections use IPC/CH Phase 5 Catastrophe as a household-level proxy for famine-like conditions. The periods differ by region. Regions outside this snapshot start at an assumed zero.</p>
          <table className="source-figures">
            <thead><tr><th scope="col">Region</th><th scope="col">People in Phase 5</th></tr></thead>
            <tbody>{famineSources.map(({ name, people }) => (
              <tr key={name}><th scope="row">{name}</th><td>{displayValue(people, peopleCountFormat)}</td></tr>
            ))}</tbody>
          </table>
          <p className="source-list">
            <a href={famineSourceUrl} target="_blank" rel="noopener noreferrer">Global Report on Food Crises 2026, mid-year update, Figure 1.2</a>
          </p>
          <SourceList rows={datasets} />
          <h3>Research and scenario design</h3>
          <SourceList rows={research} />
        </div>
      </div>
    </dialog>
  )
}

function SourceList({ rows }) {
  return (
    <ul className="source-list">
      {rows.map(([by, title, url, use]) => (
        <li key={url}>
          <div className="source-by">{by}</div>
          <a href={url} target="_blank" rel="noopener noreferrer">{title} <span aria-hidden="true">↗</span></a>
          <p>{use}</p>
        </li>
      ))}
    </ul>
  )
}

function Timeline({ frame, horizon, speed, changeSpeed, start, send, reset, restart }) {
  const day = frame?.day ?? 0
  const ended = day >= horizon
  return (
    <section className="panel timeline" aria-label="Timeline controls">
      <div className="timeline-row">
        <div className="transport">
          <button type="button" className="transport-main" onClick={() => send(frame?.running ? 'pause' : 'play')}
            disabled={!frame || ended}>
            <span aria-hidden="true">{frame?.running ? 'Ⅱ' : '▶'}</span> {frame?.running ? 'Pause' : 'Play'}
          </button>
          <button type="button" disabled={!frame} onClick={restart}>Restart</button>
          <button type="button" disabled={!frame || ended} onClick={() => send('step')}>+1 day</button>
          <button type="button" disabled={!frame} onClick={reset}>Reset</button>
        </div>
        <label className="speed">Speed
          <select aria-label="Simulation speed" value={speed} onChange={(event) => changeSpeed(Number(event.target.value))}>
            {speeds.map((item) => <option value={item} key={item}>{item} {item === 1 ? 'day' : 'days'}/sec</option>)}
          </select>
        </label>
      </div>
      <progress value={day} max={horizon} aria-label="Simulation timeline" />
      <div className="timeline-dates">
        <time>{scenarioDate(start, 0)}</time>
        <span>Day {day.toLocaleString('en-US')} / {horizon.toLocaleString('en-US')}</span>
        <time>{scenarioDate(start, horizon)}</time>
      </div>
    </section>
  )
}

function Dispatches({ events, start, choose }) {
  return (
    <section className="panel dispatches" aria-label="Scenario dispatches">
      <div className="panel-heading"><h2>Scenario dispatches</h2><span className="map-projection">Fictional events</span></div>
      {events.length ? (
        <ol className="events">
          {events.slice(0, 4).map(({ id, day, country, metric }) => (
            <li key={id}><button type="button" onClick={() => choose(country < 0 ? countryCount : country, metric)}>
              <time>{scenarioDate(start, day)}</time>
              <span>{countries[country]?.name ?? 'World'}</span>
              <strong>{metrics[metric].event}</strong>
            </button></li>
          ))}
        </ol>
      ) : <p className="empty-events">No events recorded in this run.</p>}
    </section>
  )
}

function WeightReviews({ frame, start, horizon }) {
  const reviews = frame?.reviews ?? []
  const next = (Math.floor((frame?.day ?? 0) / 365) + 1) * 365
  const weight = (value) => `${Number((value * 100).toFixed(1))}%`
  function saveReviews() {
    const data = { simulationStart: new Date(start).toISOString(), metrics: metrics.map(({ label, unit }) => ({ label, unit })), reviews }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'afterlabor-weight-reviews.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="panel weight-reviews" aria-label="AI weight reviews">
      <div className="panel-heading"><h2>AI weight reviews</h2>
        {reviews.length ? <button className="region-clear" type="button" onClick={saveReviews}>Save review log</button>
          : <span className="map-projection">Annual · world snapshot</span>}
      </div>
      {frame?.reviewDay && <p className="empty-events" role="status">Reviewing year {frame.reviewDay / 365} in the background.</p>}
      {frame?.queuedReviewDay && <p className="empty-events">Year {frame.queuedReviewDay / 365} is queued for the next review.</p>}
      {frame?.adaptive === false && !reviews.length && <p className="empty-events">Annual reviews are waiting for an available AI provider.</p>}
      {!frame?.reviewDay && !frame?.queuedReviewDay && frame?.adaptive !== false && <p className="empty-events">{next < horizon
        ? `Next review on day ${next.toLocaleString('en-US')} · ${scenarioDate(start, next)}`
        : 'No further checkpoints before the end of this run.'}</p>}
      {reviews.slice(-5).reverse().map(({ day, message, applied, reviewer, effectiveDay }) => (
        <details className="review-entry" key={day}>
          <summary>
            <span>Year {day / 365} · {scenarioDate(start, day)}{reviewer ? ` · ${reviewer}` : ''}</span>
            <strong>{message ? 'Skipped' : applied.length ? `${applied.length} changed` : 'No changes'}</strong>
          </summary>
          {message ? <p>{message}</p> : applied.length ? (
            <>
              <p>Effective from day {effectiveDay.toLocaleString('en-US')}.</p>
              <dl>{applied.map(({ id, before, after }) => (
                <div key={id}><dt>{metrics[id].label}</dt><dd>{weight(before)} → {weight(after)}</dd></div>
              ))}</dl>
            </>
          ) : <p>The existing weights carried forward.</p>}
        </details>
      ))}
    </section>
  )
}

const globalSignals = [[incomeShareId, 'World bottom 40% income share'], [3, 'Global GDP impact'], [concentrationId, 'Neo-feudal concentration'], [23, 'Life expectancy change']]
const humanSignals = [[21, 'Poverty Δ'], [famineId, 'Famine Δ'], [deathsId, 'Deaths Δ']]
const aiEndpoint = new URL('adapt-weights.php', document.baseURI).href
const trendsEndpoint = new URL('preset-trends.php', document.baseURI).href
const unavailableReview = {
  php_curl_unavailable: 'This host needs the PHP cURL extension.',
  ollama_model_unavailable: 'The server could not reach the configured Ollama model.',
  provider_not_configured: 'This host has no AI provider configured.',
}

function HumanOutcomes({ country, frame, metric, selectMetric, selectCountry, observed }) {
  const profile = countries[country]
  const region = profile?.name ?? 'World aggregate'
  const hasPopulation = !profile || profile.baseline?.population?.[0] > 0
  const hasFamineEstimate = observed && (!profile || profile.famineBaseline)
  return (
    <section className="human-outcomes" aria-label="Human outcomes">
      <div className="human-outcomes-heading">
        <h2>Human outcomes <span className="outcomes-region" data-selected={Boolean(profile)}>{region}</span></h2>
        {profile && <button type="button" className="region-clear" onClick={() => selectCountry(countryCount)}>Show world aggregate</button>}
      </div>
      <div className="world-signals">
        {humanSignals.map(([id, label]) => {
          const value = regionValue(frame, country, id)
          const isDeaths = id === deathsId
          const isFamine = id === famineId
          const available = Number.isFinite(value)
          const share = isDeaths ? regionValue(frame, country, deathShareId) : undefined
          const tip = isDeaths && !available && frame ? 'A population baseline is unavailable for this region.'
            : isDeaths ? 'Cumulative all-cause deaths compared with the same scenario without additional AI adoption.'
              : metrics[id].tip
          return (
            <Tooltip key={id} text={tip}>
              <button type="button" onClick={() => selectMetric(id)} aria-pressed={metric === id}
                className={isDeaths ? 'death-summary' : undefined}
                data-impact={value > 0 ? 'higher' : value < 0 ? 'lower' : 'steady'}>
                <span>{label}</span>
                <strong>{displayValue(value, metrics[id])}</strong>
                {isDeaths ? available && (
                  <>
                    <small>{displayValue(share, metrics[deathShareId])} of starting population</small>
                    <small>Scenario total <b>{displayValue(frame.deathTotals[country * 2], peopleCountFormat)}</b></small>
                    <small>Without additional AI <b>{displayValue(frame.deathTotals[country * 2 + 1], peopleCountFormat)}</b></small>
                  </>
                ) : isFamine && frame && hasPopulation ? (
                  <>
                    <small>{hasFamineEstimate ? 'Starting baseline' : 'Assumed start'} <b>{displayValue(frame.famineTotals[country * 2], peopleCountFormat)} people</b></small>
                    <small><b>{displayValue(frame.famineTotals[country * 2 + 1], { unit: 'people', signed: true })}</b> people vs. start</small>
                  </>
                ) : <small>Percentage points since day zero</small>}
              </button>
            </Tooltip>
          )
        })}
      </div>
    </section>
  )
}

function EquityComparison({ country, frame, equity, delay }) {
  const region = countries[country]?.name ?? 'World'
  return (
    <details className="panel equity-comparison">
      <summary>Sovereign equity comparison · {region}</summary>
      <p className="quiet-note">Same seed and assumptions. The two paths use opposite equity settings. The policy begins phasing in after {delay} {delay === 1 ? 'year' : 'years'}.</p>
      <div className="equity-table">
        <table>
          <thead><tr><th>Outcome</th><th>Currently off</th><th>Currently on</th></tr></thead>
          <tbody>{[deathsId, deathShareId, 3, 21, incomeShareId, 16, 15, 17, 18].map((id) => {
            const active = displayValue(regionValue(frame, country, id), metrics[id])
            const alternate = displayValue(regionValue(frame, country, id, 'alternative'), metrics[id])
            return <tr key={id}><th scope="row">{metrics[id].label}</th>
              <td>{equity ? alternate : active}</td><td>{equity ? active : alternate}</td></tr>
          })}</tbody>
        </table>
      </div>
    </details>
  )
}

function App() {
  const worker = useRef(null)
  const generation = useRef(0)
  const modal = useRef(null)
  const [config, setConfig] = useState(presets.drift)
  const [startingObserved, setStartingObserved] = useState(presets.drift.observed)
  const [preset, setPreset] = useState('drift')
  const [frame, setFrame] = useState(null)
  const [trendBaselines, setTrendBaselines] = useState(null)
  const [trendRevision, setTrendRevision] = useState(0)
  const [start, setStart] = useState(startOfToday)
  const [speed, setSpeed] = useState(defaultSpeed)
  const [country, setCountry] = useState(countryCount)
  const [metric, setMetric] = useState(26)
  const [aiConnection, setAiConnection] = useState('')
  const [reviewProviderReady, setReviewProviderReady] = useState(false)
  const [error, setError] = useState('')
  const baselinePending = startingObserved !== config.observed
  const ready = Boolean(frame) && !error
  const horizon = Math.max(frame?.day ?? 0, simulationDays(start, config.endDate))

  useEffect(() => {
    const engine = new Worker(new URL('./simulation.worker.js', import.meta.url), { type: 'module' })
    worker.current = engine
    engine.onmessage = ({ data }) => {
      if (data.type === 'error') setError(data.message)
      else if (data.type === 'trend-saved') setTrendRevision(revision => revision + 1)
      else if (data.runId === generation.current) {
        setFrame(data)
        if (data.runId === 0 && data.day === 0) setTrendBaselines(data.values.slice(countryCount * metrics.length))
      }
    }
    engine.onerror = () => setError('The simulation worker could not start.')
    const anchor = startOfToday()
    engine.postMessage({ type: 'initialize', start: anchor, runId: generation.current, config: presets.drift, preset: 'drift', reviewProviderReady: false,
      horizon: simulationDays(anchor, presets.drift.endDate), endpoint: aiEndpoint, trendsEndpoint, baselines: countryBaselines })
    return () => engine.terminate()
  }, [])

  useEffect(() => {
    worker.current?.postMessage({
      type: 'configure', runId: generation.current, config, preset, reviewProviderReady,
      horizon: simulationDays(start, config.endDate),
    })
  }, [config, preset, start, reviewProviderReady])

  useEffect(() => {
    setReviewProviderReady(false)
    if (!config.aiAdaptive) return
    const request = new AbortController()
    setAiConnection('Checking review backend…')
    fetch(aiEndpoint, { cache: 'no-store', signal: request.signal })
      .then(async (response) => {
        if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
          throw new Error('Review backend unavailable')
        }
        const status = await response.json()
        if (request.signal.aborted) return
        const provider = status.provider ?? 'AI provider'
        const available = status.configured === true
        setReviewProviderReady(available)
        setAiConnection(available ? `${provider} · ${status.model ?? 'model'} ready for yearly reviews.`
          : `AI reviews unavailable. ${unavailableReview[status.reason] ?? `${provider} is unavailable on this host.`}`)
      })
      .catch(() => { if (!request.signal.aborted) setAiConnection('AI review backend unavailable at this URL.') })
    return () => request.abort()
  }, [config.aiAdaptive])

  function startRun(autoplay) {
    generation.current += 1
    const anchor = startOfToday()
    setStart(anchor)
    setStartingObserved(config.observed)
    setFrame(null)
    worker.current.postMessage({
      type: 'initialize', start: anchor, runId: generation.current, config, preset, reviewProviderReady, baselines: countryBaselines, autoplay,
      horizon: simulationDays(anchor, config.endDate), endpoint: aiEndpoint, trendsEndpoint,
    })
  }

  function selectPreset(id, settings) {
    setPreset(id)
    setConfig((current) => ({ ...settings, aiAdaptive: current.aiAdaptive, endDate: current.endDate,
      regulationOverrides: current.regulationOverrides }))
  }

  function change(key, value) {
    setConfig((current) => ({ ...current, [key]: value }))
    setPreset(null)
  }

  function changeImpact(id, value) {
    setConfig((current) => ({ ...current, impacts: { ...current.impacts, [id]: value } }))
    setPreset(null)
  }

  function changeSpeed(value) {
    setSpeed(value)
    worker.current?.postMessage({ type: 'speed', value })
  }

  function send(type) {
    if (type === 'play' && baselinePending && frame?.day === 0) {
      startRun(true)
      return
    }
    worker.current?.postMessage({ type, runId: generation.current })
  }

  const day = frame?.day ?? 0
  const status = error ? 'Engine error' : !frame ? 'Initializing' : frame.running ? 'Running'
    : day >= horizon ? 'Complete' : day ? 'Paused' : 'Standby'

  let primaryAction = { kind: 'run', label: 'Run simulation', activate: () => startRun(true) }
  if (frame?.running) {
    primaryAction = { kind: 'pause', label: 'Pause simulation', activate: () => send('pause') }
  } else if (frame && day > 0) {
    primaryAction = day >= horizon
      ? { kind: 'run', label: 'Restart simulation', activate: () => startRun(true) }
      : { kind: 'resume', label: 'Resume simulation', activate: () => send('play') }
  }

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand"><div className="brand-mark" aria-hidden="true"><i /></div><span>AFTER<span>LABOR</span></span></div>
        <div className="masthead-actions">
          <span className={`status ${frame?.running ? 'live' : ''}`}><i />{status}</span>
          <button className="sources-button" type="button" onClick={() => modal.current.showModal()}>Data sources <span aria-hidden="true">↗</span></button>
        </div>
      </header>
      <main>
        <div className="intro">
          <div>
            <p className="overline">A speculative simulation</p>
            <h1>An atlas of possible AI futures<span>.</span></h1>
            <p className="intro-copy">Set the conditions. Watch the world change one day at a time.</p>
          </div>
          <div className="date-display">
            <span>Simulation date <small>DAY {String(day).padStart(4, '0')}</small></span>
            <time>{scenarioDate(start, day)}</time>
          </div>
        </div>
        {error && <p className="error" role="alert">{error} Reload the page to retry.</p>}
        <Timeline frame={frame} horizon={horizon} speed={speed} changeSpeed={changeSpeed}
          start={start} send={send} reset={() => startRun(false)} restart={() => startRun(true)} />
        <HumanOutcomes country={country} frame={frame} metric={metric} selectMetric={setMetric} selectCountry={setCountry} observed={startingObserved} />
        <div className="dashboard">
          <div className="mobile-simulation-action">
            <PresetSelector preset={preset} setPreset={selectPreset} />
            <SimulationAction action={primaryAction} ready={ready} />
          </div>
          <WorldMap frame={frame} start={start} metric={metric} country={country} selectMetric={setMetric} selectCountry={setCountry} />
          <Controls config={config} country={country} preset={preset} change={change} changeImpact={changeImpact} baselinePending={baselinePending}
            aiConnection={aiConnection} minimumEndDate={new Date(start + 86_400_000).toISOString().slice(0, 10)}
            ready={ready} frontierProgress={frame?.frontierProgress} trainingPaused={frame?.trainingPaused} setPreset={selectPreset} primaryAction={primaryAction} />
          <div className="map-column">
            <div className="world-signals" aria-label="Global indicators">
              {globalSignals.map(([id, label]) => {
                const current = regionValue(frame, countryCount, id)
                const change = regionValue(frame, countryCount, id, 'changes')
                const share = id === incomeShareId && Number.isFinite(change) ? incomeShareComparison(current, change) : null
                const concentration = id === concentrationId ? concentrationComparison(current, change) : null
                return (
                  <Tooltip key={id} text={id === concentrationId ? concentrationColorTip : undefined}>
                    <button type="button" className={id === incomeShareId ? 'income-signal' : undefined}
                      onClick={() => { setCountry(countryCount); setMetric(id) }} aria-pressed={metric === id && country === countryCount}>
                      <span>{label}</span>
                      <strong style={concentration ? { color: concentration.color } : undefined}>{displayValue(current, metrics[id])}</strong>
                      {share && <small className="income-comparison">Started at {share.start}
                        <span data-direction={Math.sign(change)}>{share.delta} since start</span>
                      </small>}
                      {concentration && <small className="income-comparison">Started at {concentration.start}
                        <span style={{ color: concentration.color }}>{concentration.delta} pts since start</span>
                      </small>}
                    </button>
                  </Tooltip>
                )
              })}
            </div>
            <PresetTrends endpoint={trendsEndpoint} revision={trendRevision} baselines={trendBaselines} />
            <EquityComparison country={country} frame={frame} equity={config.equity} delay={config.delay} />
            <Dispatches events={frame?.events ?? []} start={start}
              choose={(region, lens) => { setCountry(region); setMetric(lens) }} />
            {(config.aiAdaptive || Boolean(frame?.reviews?.length)) && <WeightReviews frame={frame} start={start} horizon={horizon} />}
          </div>
          <Readout country={country} frame={frame} metric={metric} selectMetric={setMetric} />
        </div>
      </main>
      <footer className="footer">
        <span>AFTERLABOR / SPECULATIVE FICTION</span>
        <a href="https://github.com/miltonlaufer/afterlabor" target="_blank" rel="noopener noreferrer">GitHub repository ↗</a>
        <span>SEED {frame?.seed ?? config.seed ?? 'AUTO'} <i /> WEBASSEMBLY WORKER</span>
      </footer>
      <Sources modal={modal} country={country} />
    </div>
  )
}

export function mountAfterlabor(atlas) {
  prepareAtlas(atlas)
  createRoot(document.getElementById('root'))
    .render(<TooltipProvider delayDuration={230}><App /></TooltipProvider>)
}
