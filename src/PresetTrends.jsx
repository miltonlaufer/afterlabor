import { useEffect, useState } from 'react'
import { concentrationId, displayValue, hostileAIId, metrics } from './config'
import { hostileFrequencyVersion, presetLabels, trendCohorts, trendInterval, trendVersion } from './trend-format'

const presets = Object.entries(presetLabels)

export default function PresetTrends({ endpoint, revision }) {
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(false)
  const [metric, setMetric] = useState(concentrationId)
  const [refresh, setRefresh] = useState(0)
  const [version, setVersion] = useState(trendVersion)
  const showsHostileFrequency = version >= hostileFrequencyVersion
  const outcome = (id) => id === hostileAIId && showsHostileFrequency
    ? { label: 'Runs with a hostile AI event', unit: '%' } : metrics[id]

  useEffect(() => {
    if (!open) return
    const request = new AbortController()
    const url = new URL(endpoint, window.location.href)
    url.searchParams.set('version', version)
    fetch(url, { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Trend data unavailable')
        const data = await response.json()
        if (!data.scenarios) throw new Error('Trend data unavailable')
        setResult(data.scenarios)
        setError(false)
      })
      .catch(() => { if (!request.signal.aborted) setError(true) })
    return () => request.abort()
  }, [endpoint, open, refresh, revision, version])

  const checkpoints = presets.map(([id]) => new Map((result?.[id] ?? []).map(row => [row.year, row])))
  const years = [...new Set(checkpoints.flatMap(rows => [...rows.keys()]))].sort((a, b) => a - b)
  return (
    <details className="panel equity-comparison trend-panel" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Preset trends</summary>
      <p className="quiet-note">World averages from saved preset runs, sampled every {trendInterval} simulated years while settings stay untouched. Each cell shows how many runs contributed and how many had AI weight adjustments.</p>
      <div className="trend-controls">
        <label>Model version <select value={version} onChange={(event) => {
          setResult(null)
          setError(false)
          setVersion(Number(event.target.value))
        }}>
          {trendCohorts.map(({version: id, label}) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Outcome <select value={metric} onChange={event => setMetric(Number(event.target.value))}>
          {metrics.map((_, id) => <option value={id} key={id}>{outcome(id).label}</option>)}
        </select></label>
        <button type="button" className="region-clear" onClick={() => setRefresh(count => count + 1)}>Refresh trends</button>
      </div>
      <p className="quiet-note">Choose which version’s saved runs to view. This only changes the trend table.</p>
      {metric === hostileAIId && showsHostileFrequency && <p className="quiet-note">Share of runs in which the event had occurred by that checkpoint.</p>}
      {error && <p className="quiet-note" role="status">Saved trends are unavailable.</p>}
      {!error && !result && <p className="quiet-note" role="status">Loading saved trends…</p>}
      {result && !years.length && !error && <p className="quiet-note">No snapshots yet. The first is saved at year {trendInterval} of an untouched preset run.</p>}
      {years.length > 0 && <div className="equity-table">
        <table aria-label={`Preset trends for ${outcome(metric).label}`}>
          <thead><tr><th scope="col">Simulated year</th>{presets.map(([id, label]) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
          <tbody>{years.map(year => (
            <tr key={year}><th scope="row">{year}</th>{checkpoints.map((rows, index) => {
              const sample = rows.get(year)
              return <td key={presets[index][0]}>{sample ? (
                <><strong>{displayValue(sample.values[metric], outcome(metric))}</strong>
                  <small>{sample.samples} {sample.samples === 1 ? 'run' : 'runs'} · {sample.adjustedSamples} AI-adjusted</small></>
              ) : '—'}</td>
            })}</tr>
          ))}</tbody>
        </table>
      </div>}
    </details>
  )
}
