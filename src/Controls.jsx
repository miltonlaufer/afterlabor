import { fiscalSettings, metrics, outcomeIds, presets, settings } from './config'
import { sovereignEquityUrl } from './sources'
import { countries } from './atlas'
import Tooltip from './Tooltip'
import { presetLabels } from './trend-format'
import { researchPathways } from './research-pathways'

const scenarioOptions = [
  { id: 'drift', tip: 'A scenario that extends assumed current trends, with moderate AI rollout and regulation, limited international coordination, and sovereign equity off.' },
  { id: 'rush', tip: 'Fast AI rollout, weak regulation, more jobs displaced by automation, and sovereign equity off.' },
  { id: 'compact', tip: 'Stronger domestic and international regulation, more investment in education and health, and sovereign equity enabled.' },
]

export function Slider({ label, tip, value, onChange, min = 0, max = 100, step = 1, suffix = '%', disabled }) {
  return (
    <Tooltip text={tip}><label className="slider">
      <span className="slider-line"><span>{label}</span><span className="slider-value" aria-hidden="true">{value}{suffix}</span></span>
      <input type="range" aria-label={label} aria-valuetext={`${value}${suffix}`} min={min} max={max} step={step} value={value}
        disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}
        style={{ '--fill': `${(value - min) / (max - min) * 100}%` }} />
    </label></Tooltip>
  )
}

export function PresetSelector({ preset, setPreset }) {
  return (
    <fieldset className="preset-set">
      <legend>{preset ? 'Starting scenario' : 'Starting scenario · Custom'}</legend>
      <div className="presets">
        {scenarioOptions.map(({ id, tip }) => (
          <Tooltip key={id} text={tip}>
            <button type="button" aria-pressed={preset === id} onClick={() => setPreset(id, presets[id])}>
              {preset === id && <span className="preset-marker" aria-hidden="true">✓</span>}{presetLabels[id]}
            </button>
          </Tooltip>
        ))}
      </div>
    </fieldset>
  )
}

export function SimulationAction({ action, ready }) {
  return (
    <button className="primary" data-action={action.kind} type="button" onClick={action.activate} disabled={!ready}>
      <span aria-hidden="true">{action.kind === 'pause' ? 'Ⅱ' : '▶'}</span> {action.label}
    </button>
  )
}

export default function Controls({ config, country, preset, setPreset, change, changeImpact, primaryAction, baselinePending, ready, aiConnection, minimumEndDate, frontierProgress, trainingPaused }) {
  const update = (key) => (value) => change(key, value)
  const settingSlider = ({ key, ...setting }) => (
    <Slider key={key} {...setting} value={config[key]} onChange={update(key)} />
  )
  const pathway = researchPathways[config.researchPath]
  const region = countries[country]
  const regulation = config.regulationOverrides[country]
  function setRegulation(value) {
    const overrides = { ...config.regulationOverrides }
    if (value === undefined) delete overrides[country]
    else overrides[country] = value
    change('regulationOverrides', overrides)
  }
  return (
    <aside className="panel controls">
      <div className="panel-heading"><h2>Scenario inputs</h2><span className="heading-symbol" aria-hidden="true">⌁</span></div>
      <div className="controls-body">
        <PresetSelector preset={preset} setPreset={setPreset} />
        <div className="research-path">
          <label>Research pathway
            <select value={config.researchPath} onChange={(event) => update('researchPath')(event.target.value)}>
              {Object.entries(researchPathways).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {pathway.source && <>
            <p className="quiet-note">{pathway.description}</p>
            <p className="quiet-note">Frontier progress {Math.round((frontierProgress ?? 0) * 100)}%
              {trainingPaused && ' · Frontier training paused'}</p>
            <a href={pathway.source} target="_blank" rel="noopener noreferrer">Read the original ↗</a>
          </>}
        </div>
        <div className="sliders">{settings.slice(0, 7).map(settingSlider)}</div>
        {region && <details className="settings-details">
          <summary>Domestic regulation for {region.name}</summary>
          <div className="details-body">
            <Slider label={`${region.name} regulation`} value={regulation ?? config.domestic} onChange={setRegulation}
              tip="Only this region’s domestic AI regulation changes." />
            {regulation !== undefined && <button className="region-clear" type="button" onClick={() => setRegulation(undefined)}>Use default</button>}
          </div>
        </details>}
        <div className="policy-toggle">
          <label className="toggle">
            <span><strong>Sovereign equity</strong><small>Public fund and citizen dividend</small></span>
            <input type="checkbox" checked={config.equity} onChange={(event) => update('equity')(event.target.checked)} />
            <span className="switch" aria-hidden="true" />
          </label>
          <a className="policy-source" href={sovereignEquityUrl} target="_blank" rel="noopener noreferrer">
            Read Subedi’s paper <span aria-hidden="true">↗</span>
          </a>
        </div>
        <label className="toggle data-toggle ai-toggle">
          <span><strong>Annual AI weight review</strong><small>Have the configured model review simulated world totals each year</small></span>
          <input type="checkbox" checked={config.aiAdaptive} onChange={(event) => update('aiAdaptive')(event.target.checked)} />
          <span className="switch" aria-hidden="true" />
        </label>
        {config.aiAdaptive && <p className="quiet-note" role="status">{aiConnection}</p>}
        <details className="settings-details">
          <summary>Sovereign equity settings{!config.equity && <span className="settings-off"> · Off</span>}</summary>
          <div className="details-body">
            {!config.equity && <p className="quiet-note equity-off-note">Turn on Sovereign equity to use these settings.</p>}
            <fieldset className="equity-fields" aria-label="Sovereign equity settings" disabled={!config.equity}>
              <Slider label="Policy start after" value={config.delay} max={10} suffix=" yr" onChange={update('delay')} />
              <Slider label="Fund safeguards" value={config.safeguards} onChange={update('safeguards')} />
              {fiscalSettings.map(({ key, ...setting }) => (
                <Slider key={key} {...setting} value={config[key]} onChange={update(key)} />
              ))}
            </fieldset>
            <p className="quiet-note">The commons receive {100 - config.cash}% of the payout. Annual payouts use a trailing five-year average.</p>
          </div>
        </details>
        <details className="settings-details">
          <summary>Advanced assumptions</summary>
          <div className="details-body">
            {settings.slice(7).map(settingSlider)}
            <label className="toggle data-toggle">
              <span><strong>Hostile AI storyline</strong><small>Allows a chance event that temporarily raises cyber, terrorism, and conflict scores</small></span>
              <input type="checkbox" checked={config.hostileStory} onChange={(event) => update('hostileStory')(event.target.checked)} />
              <span className="switch" aria-hidden="true" />
            </label>
            <label className="seed-label">End date
              <input type="date" min={minimumEndDate} max="2200-12-31" required value={config.endDate}
                onChange={(event) => {
                  if (event.currentTarget.validity.valid) update('endDate')(event.currentTarget.value)
                }} />
            </label>
            <label className="seed-label">Scenario seed
              <input type="number" min="0" max="4294967295" value={config.seed ?? ''} placeholder="Random each run"
                onChange={(event) => {
                  const value = event.target.value
                  update('seed')(value === '' ? null : Math.max(0, Math.min(4294967295, Math.trunc(Number(value)))))
                }} />
            </label>
            <label className="toggle data-toggle">
              <span><strong>World Bank baselines</strong><small>Starting profiles · applies on restart</small></span>
              <input type="checkbox" checked={config.observed} onChange={(event) => update('observed')(event.target.checked)} />
              <span className="switch" aria-hidden="true" />
            </label>
          </div>
        </details>
        <details className="settings-details">
          <summary>Outcome sensitivity</summary>
          <div className="details-body">
            <p className="quiet-note">Set any channel to 0% to suppress its scenario impact.</p>
            {outcomeIds.map((id) => (
              <Slider key={id} label={metrics[id].label} tip={metrics[id].tip} max={200} value={config.impacts[id] ?? 100}
                onChange={(value) => changeImpact(id, value)} />
            ))}
          </div>
        </details>
      </div>
      <div className="controls-footer">
        {baselinePending && <p className="pending">Starting data will change on reset or restart.</p>}
        <SimulationAction action={primaryAction} ready={ready} />
      </div>
    </aside>
  )
}
