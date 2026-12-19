import { useEffect, useState } from 'react'
import { concentrationId, displayValue, hostileAIId, metrics } from './config'
import { trendOutcomeColor } from './trend-colors'
import { averageTrendRuns, presetLabels, publishedTrendVersions, trendInterval } from './trend-format'

const presets = Object.entries(presetLabels)

export default function PresetTrends({ endpoint, revision, baselines }) {
  const [open, setOpen] = useState(true)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(false)
  const [metric, setMetric] = useState(concentrationId)
  const [refresh, setRefresh] = useState(0)
  const outcome = (id) => id === hostileAIId
    ? { ...metrics[id], label: 'Runs with a hostile AI event', unit: '%' } : metrics[id]

  useEffect(() => {
    if (!open) return
    const request = new AbortController()
    Promise.all(publishedTrendVersions.map(async version => {
      const url = new URL(endpoint, window.location.href)
      url.searchParams.set('version', version)
      const response = await fetch(url, { signal: request.signal })
      if (!response.ok) throw new Error('Trend data unavailable')
      const data = await response.json()
      if (!data.scenarios) throw new Error('Trend data unavailable')
      return { version, scenarios: data.scenarios }
    })).then(cohorts => {
      if (request.signal.aborted) return
      setResult(averageTrendRuns(cohorts))
      setError(false)
    }).catch(() => { if (!request.signal.aborted) setError(true) })
    return () => request.abort()
  }, [endpoint, open, refresh, revision])

  const checkpoints = presets.map(([id]) => new Map((result?.[id] ?? []).map(row => [row.year, row])))
  const years = [...new Set(checkpoints.flatMap(rows => [...rows.keys()]))].sort((a, b) => a - b)
  return (
    <details className="panel equity-comparison trend-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="trend-title">Preset trends</span>
        <span className="trend-scope">Historical runs · worldwide</span>
      </summary>
      <p className="quiet-note">World averages from saved preset runs across model versions, sampled every {trendInterval} simulated years while settings stay untouched. Each cell shows how many runs contributed and how many had AI weight adjustments.</p>
      <div className="trend-controls">
        <label>Outcome <select value={metric} onChange={event => setMetric(Number(event.target.value))}>
          {metrics.map((_, id) => <option value={id} key={id}>{outcome(id).label}</option>)}
        </select></label>
        <button type="button" className="region-clear" onClick={() => setRefresh(count => count + 1)}>Refresh trends</button>
      </div>
      {metric === concentrationId && <p className="quiet-note">Colors compare with the preset starting score. Increases reach red at 50 index points.</p>}
      {metric === hostileAIId && <p className="quiet-note">Share of runs in which the event had occurred by that checkpoint.</p>}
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
                <><strong style={{ color: trendOutcomeColor(sample.values[metric], metric, baselines) }}>{displayValue(sample.values[metric], outcome(metric))}</strong>
                  <small>{sample.samples} {sample.samples === 1 ? 'run' : 'runs'} · {sample.adjustedSamples} AI-adjusted</small></>
              ) : '—'}</td>
            })}</tr>
          ))}</tbody>
        </table>
      </div>}
    </details>
  )
}
