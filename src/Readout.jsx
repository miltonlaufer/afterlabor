import { countries, regionValue } from './atlas'
import { concentrationId, deathShareId, deathsId, displayValue, groups, incomeShareComparison, incomeShareId, metrics } from './config'
import { concentrationComparison } from './concentration'
import Tooltip from './Tooltip'

export default function Readout({ country, frame, metric, selectMetric }) {
  const profile = countries[country]
  return (
    <aside className="panel readout">
      <div className="panel-heading"><h2>Region readout</h2><span className="heading-symbol" aria-hidden="true">⌖</span></div>
      <div className="region-title">
        <span className="square" />
        <h3>{profile?.name ?? 'World aggregate'}</h3>
      </div>
      <div className="readout-body">
        {groups.map((group) => (
          <section className="metric-group" key={group}>
            <h4>{group}</h4>
            {metrics.map((item, id) => {
              if (item.group !== group) return null
              const value = regionValue(frame, country, id)
              const width = Math.min(100, Math.abs(value || 0) * 100 / item.range)
              const shareChange = id === incomeShareId ? regionValue(frame, country, id, 'changes') : undefined
              const share = Number.isFinite(shareChange) ? incomeShareComparison(value, shareChange) : null
              const concentration = id === concentrationId ? concentrationComparison(value, regionValue(frame, country, id, 'changes')) : null
              const alert = item.tone === 'harm' ? !item.signed || value > 0 : value < 0
              const tone = alert ? value < 0 ? 'negative' : 'warn' : ''
              const shareOfDeaths = id === deathsId ? regionValue(frame, country, deathShareId) : undefined
              const tip = (item.unit === 'people' || item.populationRequired) && value === undefined ? 'A population baseline is unavailable for this region.'
                : item.tip ?? (item.unit === 'index' ? 'Fictional 0–100 intensity index' : item.unit === 'points'
                ? 'Fictional index change from day zero' : item.unit === '% GDP₀'
                  ? 'Percentage of starting GDP' : undefined)
              return (
                <Tooltip key={id} text={tip}>
                  <button className={`metric ${tone}`} type="button" aria-pressed={metric === id}
                    style={{ '--metric-fill': `${width}%`, '--concentration-color': concentration?.color }} onClick={() => selectMetric(id)}>
                    <span className="metric-line"><span>{item.label}</span><strong>{displayValue(value, item)}
                      {Number.isFinite(shareOfDeaths) && <small className="deaths-share"> ({displayValue(shareOfDeaths, metrics[deathShareId])})</small>}
                    </strong></span>
                    {share && <span className="income-comparison">Started at {share.start}
                      <span data-direction={Math.sign(shareChange)}>{share.delta} since start</span>
                    </span>}
                    <span className="metric-track" aria-hidden="true"><span /></span>
                  </button>
                </Tooltip>
              )
            })}
          </section>
        ))}
      </div>
      <p className="readout-foot">For poverty and food insecurity, +2 percentage points means 2 more people per 100 affected than on day zero.</p>
    </aside>
  )
}
