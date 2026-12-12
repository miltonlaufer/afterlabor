import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { antarctica, countries, countryCount, graticule, height, ocean, regionValue, width } from './atlas'
import { displayValue, incomeShareId, metrics, scenarioDate } from './config'
import { mapScale } from './mapScale'
import Tooltip from './Tooltip'

const eventWindow = 180
const maxZoom = 4
const totalsFormat = new Intl.NumberFormat('en-US')
const hostileTip = 'An optional fictional storyline, triggered by a seeded draw after widespread AI adoption. It temporarily increases modeled disruption and fades over five simulated years.'
const eventKinds = [
  { id: 13, label: 'Armed conflict', color: '#ff9258', path: 'M-4 -4L4 4M4 -4L-4 4' },
  { id: 5, label: 'Terrorism', color: '#ff7294', path: 'M0 -5L5 0L0 5L-5 0Z' },
  { id: 12, label: 'Grassroots', color: '#79e9cb', path: 'M-4 3L0 -3L4 3M0 -3V5' },
  { id: 19, label: 'Militia', color: '#ffcb79', path: 'M-4 4V-4H4V0H-4' },
  { id: 4, label: 'Cyber', color: '#91baff', path: 'M-4 0H-1V-4H3V4H0' },
  { id: 6, label: 'Biothreat', color: '#d3a9ff', path: 'M0 -4L4 4H-4Z' },
  { id: 14, label: 'Nuclear', color: '#ffd0ea', path: 'M-4 0H4M0 -4V4M-3 -3L3 3M3 -3L-3 3' },
]

function EventGlyph({ kind }) {
  return (
    <g className="event-glyph" style={{ color: kind.color }}>
      <circle r="8" />
      <path d={kind.path} />
    </g>
  )
}

function circleRadius(level, range) {
  return 2.4 + 8.6 * Math.sqrt(Math.min(1, level / range))
}

function touchPair(points) {
  const [first, second] = points.values()
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  }
}

function mapPoint(svg, x, y) {
  const transform = svg.getScreenCTM()
  if (!transform) return null
  const point = new DOMPoint(x, y).matrixTransform(transform.inverse())
  const box = svg.viewBox.baseVal
  return { point, fractionX: (point.x - box.x) / box.width, fractionY: (point.y - box.y) / box.height }
}

export default function WorldMap({ frame, start, metric, selectMetric, country, selectCountry }) {
  const [zoom, setZoom] = useState(1)
  const [panCenter, setPanCenter] = useState(null)
  const [dragging, setDragging] = useState(false)
  const svgRef = useRef(null)
  const drag = useRef(null)
  const touches = useRef(new Map())
  const pinch = useRef(null)
  const suppressClick = useRef(false)
  const [hover, setHover] = useState(null)
  const [hoverEvent, setHoverEvent] = useState(null)
  const [overlay, setOverlay] = useState(2)
  const [relative, setRelative] = useState(false)
  const [fromStart, setFromStart] = useState(true)
  const [hiddenEvents, setHiddenEvents] = useState([])
  const [showEvents, setShowEvents] = useState(true)
  const active = countries[country]
  const focused = countries[hoverEvent?.region ?? hover] ?? active
  const lens = metrics[metric]
  const circleMetric = metrics[overlay]
  const value = (index, id = metric) => regionValue(frame, index, id)
  const fillValue = (index) => regionValue(frame, index, metric, fromStart ? 'changes' : 'values')
  const fillLens = fromStart ? {
    ...lens,
    signed: true,
    unit: [0, 20, incomeShareId].includes(metric) ? 'pp' : lens.unit,
    range: metric === incomeShareId ? 0.05 : lens.range,
  } : lens
  const fillValues = frame ? countries.map(({ index }) => fillValue(index)).filter(Number.isFinite) : []
  const scale = mapScale(fillLens, fillValues, relative, fromStart)
  const [x, y] = panCenter ?? active?.center ?? [width / 2, height / 2]
  const boxWidth = width / zoom
  const boxHeight = height / zoom
  const left = Math.max(0, Math.min(width - boxWidth, x - boxWidth / 2))
  const top = Math.max(0, Math.min(height - boxHeight, y - boxHeight / 2))
  const pin = active?.center.every(Number.isFinite)
  const recent = (index, id) => {
    const date = frame?.eventDates[index * metrics.length + id]
    return date > 0 && frame.day - date < eventWindow ? date : 0
  }
  const hasHostileAI = frame?.hostileActive
  const eventTotal = (id) => frame?.eventTotals[countryCount * metrics.length + id] ?? 0
  const circles = new Map()
  const incidents = []
  for (const { center: [cx, cy], index, name } of countries) {
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue
    const level = Math.abs(value(index, overlay))
    if (circleMetric && level > 0.005) {
      const cell = `${Math.floor(cx * zoom / 45)}:${Math.floor(cy * zoom / 45)}`
      if (level > (circles.get(cell)?.level ?? 0)) circles.set(cell, { index, cx, cy, level })
    }
    if (showEvents) {
      const here = eventKinds.flatMap((kind) => {
        const day = recent(index, kind.id)
        return day && !hiddenEvents.includes(kind.id) ? [{ kind, day }] : []
      })
      here.forEach(({ kind, day }, slot) => {
        const offset = (slot - (here.length - 1) / 2) * 17 / zoom
        incidents.push({ kind, day, index, name, x: cx + offset, y: cy })
      })
    }
  }
  const readoutIds = [...new Set([metric, overlay, 3, 2, 13, 5, 12])].filter((id) => id >= 0).slice(0, 6)
  const readoutIndex = focused?.index ?? countryCount
  const focusedEventDay = hoverEvent && recent(hoverEvent.region, hoverEvent.kind)
  const legendUnit = fillLens.unit === 'index' ? 'index' : fillLens.unit === 'points' ? 'pts' : ''

  function activateMarker(event, index) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      selectCountry(index)
    }
  }

  function panTo(cx, cy) {
    setPanCenter([
      Math.max(boxWidth / 2, Math.min(width - boxWidth / 2, cx)),
      Math.max(boxHeight / 2, Math.min(height - boxHeight / 2, cy)),
    ])
  }

  function zoomAt(next, anchor, { fractionX, fractionY }) {
    setZoom(next)
    setPanCenter(next === 1 ? null : [
      anchor.x + (0.5 - fractionX) * width / next,
      anchor.y + (0.5 - fractionY) * height / next,
    ])
  }

  const handleWheel = useEffectEvent((event) => {
    if (event.deltaY === 0 || !event.cancelable) return
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? event.currentTarget.clientHeight : 1
    const next = Math.max(1, Math.min(maxZoom, zoom * Math.exp(-event.deltaY * units * 0.0025)))
    if (next === zoom && !event.ctrlKey) return
    event.preventDefault()
    const location = mapPoint(event.currentTarget, event.clientX, event.clientY)
    if (location && next !== zoom) zoomAt(next, location.point, location)
  })

  useEffect(() => {
    const svg = svgRef.current
    const wheel = (event) => handleWheel(event)
    svg.addEventListener('wheel', wheel, { passive: false })
    return () => svg.removeEventListener('wheel', wheel)
  }, [])

  function startDrag(event) {
    const svg = event.currentTarget
    if (event.pointerType === 'touch') {
      if (touches.current.size >= 2) return
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (touches.current.size === 2) {
        const { x, y, distance } = touchPair(touches.current)
        const location = mapPoint(svg, x, y)
        pinch.current = location && { anchor: location.point, zoom, distance: Math.max(distance, 1) }
        drag.current = null
        suppressClick.current = true
        for (const id of touches.current.keys()) svg.setPointerCapture(id)
        setHover(null)
        setHoverEvent(null)
        setDragging(false)
        return
      }
    }
    suppressClick.current = false
    if (zoom === 1 || !event.isPrimary || event.button !== 0) return
    const transform = svg.getScreenCTM()
    if (!transform) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
      cx: left + boxWidth / 2, cy: top + boxHeight / 2, scale: transform.a, moved: false }
  }

  function moveDrag(event) {
    if (touches.current.has(event.pointerId)) {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pinch.current) {
        const { x, y, distance } = touchPair(touches.current)
        const location = mapPoint(event.currentTarget, x, y)
        const { anchor, zoom: initialZoom, distance: initialDistance } = pinch.current
        const next = Math.max(1, Math.min(maxZoom, initialZoom * distance / initialDistance))
        if (location) zoomAt(next, anchor, location)
        return
      }
    }
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    const dx = event.clientX - state.x
    const dy = event.clientY - state.y
    if (!state.moved) {
      if (Math.hypot(dx, dy) < 5) return
      state.moved = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setHover(null)
      setHoverEvent(null)
      setDragging(true)
    }
    panTo(state.cx - dx / state.scale, state.cy - dy / state.scale)
  }

  function stopDrag(event) {
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return
    if (touches.current.delete(event.pointerId)) pinch.current = null
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    setDragging(false)
  }

  function clearRegion() {
    if (zoom > 1) panTo(left + boxWidth / 2, top + boxHeight / 2)
    setHover(null)
    setHoverEvent(null)
    selectCountry(countryCount)
  }

  function handleMapKey(event) {
    if (event.key === 'Escape') clearRegion()
    if (zoom === 1) return
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    panTo(left + boxWidth / 2 + move[0] * boxWidth / 8, top + boxHeight / 2 + move[1] * boxHeight / 8)
  }

  return (
    <section className="panel map-panel" aria-label="World map">
      <div className="panel-heading map-heading">
        <h2>World map</h2>
        <div className="map-heading-actions">
          {active && <button type="button" className="region-clear clear-country" onClick={clearRegion}>Clear country</button>}
          <span className="map-projection">Equal Earth</span>
        </div>
      </div>
      <div className="map-tools">
        <label><span>Fill</span>
          <select aria-label="Map layer" value={metric} onChange={(event) => selectMetric(Number(event.target.value))}>
            {metrics.map((item, index) => <option value={index} key={item.label}>{item.label}</option>)}
          </select>
        </label>
        <label><span>Circles</span>
          <select aria-label="Circle overlay" value={overlay} onChange={(event) => setOverlay(Number(event.target.value))}>
            <option value="-1">Off</option>
            {[2, 1, 21, 22, 25, 26, 27, 23, 24, 4, 5, 6, 12, 19, 13, 14].map((id) => <option value={id} key={id}>{metrics[id].label}</option>)}
          </select>
        </label>
        <div className="region-tools">
          <label><span>Region</span>
            <select aria-label="Select region" value={country} onChange={(event) => {
              const next = Number(event.target.value)
              if (next === countryCount) clearRegion()
              else {
                setPanCenter(null)
                selectCountry(next)
              }
            }}>
              <option value={countryCount}>World aggregate</option>
              {countries.map(({ index, name }) => <option value={index} key={index}>{name}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="map-viewport">
        <svg ref={svgRef} className={`world${zoom > 1 ? ' pannable' : ''}${dragging ? ' dragging' : ''}`}
          viewBox={`${left} ${top} ${boxWidth} ${boxHeight}`} aria-labelledby="map-title" tabIndex={0}
          onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}
          onLostPointerCapture={stopDrag} onKeyDown={handleMapKey}
          onClickCapture={(event) => {
            if (!suppressClick.current) return
            suppressClick.current = false
            event.stopPropagation()
          }}>
          <title id="map-title">World map showing {lens.label}{fromStart ? ' versus the start' : ''}. Scroll or pinch to zoom. Use the region menu to select a country or territory.</title>
          <defs>
            <pattern id="map-grid" width="17" height="17" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="0.6" fill="#287660" opacity=".48" />
            </pattern>
            <radialGradient id="ocean-light">
              <stop stopColor="#0d2421" />
              <stop offset="1" stopColor="#071312" />
            </radialGradient>
          </defs>
          <path d={ocean} fill="url(#ocean-light)" className="map-boundary" />
          <path d={ocean} fill="url(#map-grid)" />
          <path d={graticule} className="graticule" />
          <path d={antarctica} fill="#0c1a17" className="region antarctica" />
          {countries.map(({ index, outline, center: [cx, cy], tiny, name }) => (
            <g key={index} aria-label={name} onPointerEnter={() => setHover(index)}
              onPointerLeave={() => setHover(null)} onClick={() => selectCountry(index)}>
              <path className={index === country ? 'region selected' : 'region'} d={outline} fill={scale.color(fillValue(index))} />
              {tiny && Number.isFinite(cx) && Number.isFinite(cy) &&
                <circle className="island" cx={cx} cy={cy} r="1.7" fill={scale.color(fillValue(index))} />}
            </g>
          ))}
          <g className="impact-circles">
            {[...circles.values()].map(({ index, cx, cy, level }) => {
              const label = `${countries[index].name} · ${circleMetric.label} · ${displayValue(value(index, overlay), circleMetric)}${circleMetric.unit === 'index' ? ' / 100' : ''}`
              return (
                <Tooltip key={index} text={label}>
                  <circle className="impact-circle" cx={cx} cy={cy} r={circleRadius(level, circleMetric.range) / zoom}
                    role="button" aria-label={label} tabIndex={index === country ? 0 : -1}
                    onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(null)}
                    onKeyDown={(event) => activateMarker(event, index)} onClick={() => selectCountry(index)} />
                </Tooltip>
              )
            })}
          </g>
          {pin && <g className="map-pin" transform={`translate(${active.center[0]} ${active.center[1]}) scale(${1 / zoom})`}>
            <circle r="14" /><circle r="4" />
            <path d="M-20 0h8M12 0h8M0-20v8M0 12v8" />
          </g>}
          {incidents.map(({ kind, index, day, name, x: cx, y: cy }) => (
            <Tooltip key={`${index}:${kind.id}`} text={`${name} · ${metrics[kind.id].event} · ${scenarioDate(start, day)}`}>
              <g className="map-event" data-event={kind.id}
                transform={`translate(${cx} ${cy}) scale(${1.25 / zoom})`}
                onPointerEnter={() => setHoverEvent({ region: index, kind: kind.id })}
                onPointerLeave={() => setHoverEvent(null)}
                onClick={() => selectCountry(index)}>
                <EventGlyph kind={kind} />
              </g>
            </Tooltip>
          ))}
        </svg>
        {zoom === 1 && <div className="map-coordinates" aria-hidden="true"><span>90° N</span><span>0°</span><span>90° S</span></div>}
        {hasHostileAI && <Tooltip text={hostileTip}>
          <button type="button" className="global-event">Hostile AI branch active <span aria-hidden="true">ⓘ</span></button>
        </Tooltip>}
        <div className="zoom">
          <Tooltip text="Zoom in"><button type="button" aria-label="Zoom in" disabled={zoom >= maxZoom} onClick={() => setZoom(Math.min(maxZoom, zoom * 1.6))}>+</button></Tooltip>
          <Tooltip text="Zoom out"><button type="button" aria-label="Zoom out" disabled={zoom === 1} onClick={() => setZoom(Math.max(1, zoom / 1.6))}>−</button></Tooltip>
          <Tooltip text="Reset map zoom"><button type="button" aria-label="Reset map zoom" onClick={() => {
            setPanCenter(null)
            setZoom(1)
          }}>⌖</button></Tooltip>
        </div>
        {circleMetric && focused && Number.isFinite(value(readoutIndex, overlay)) && (
          <div className="circle-inspector">
            <strong>{focused.name}</strong>
            <span>{circleMetric.label} <b>{displayValue(value(readoutIndex, overlay), circleMetric)}{circleMetric.unit === 'index' ? ' / 100' : ''}</b></span>
          </div>
        )}
      </div>
      <div className="map-legend">
        <Tooltip text={fromStart ? 'Red is a worsening outcome, green is an improvement, and neutral means no change from the starting values.'
          : scale.local ? 'Current range across regions on this date' : 'Fixed range for current values'}>
          <div className="legend-key" tabIndex={0}>
            <span>{displayValue(scale.low, fillLens)}</span>
            <span className="legend-ramp" style={{ background: scale.gradient }} />
            <span>{displayValue(scale.high, fillLens)} {legendUnit}</span>
          </div>
        </Tooltip>
        <div className="map-legend-controls">
          <label className="scale-select">Color shows
            <select aria-label="Map color basis" value={fromStart ? 'change' : 'value'} onChange={(event) => setFromStart(event.target.value === 'change')}>
              <option value="change">Change since start</option><option value="value">Current value</option>
            </select>
          </label>
          <label className="scale-select">Scale
            <select aria-label="Map color scale" value={relative ? 'local' : 'fixed'} onChange={(event) => setRelative(event.target.value === 'local')}>
              <option value="fixed">Fixed</option><option value="local">Current range</option>
            </select>
          </label>
        </div>
      </div>
      {circleMetric && <div className="circle-key">
        <div><strong>Gold circles · {circleMetric.label}</strong><small>{circleMetric.signed
          ? 'Size shows how much it changed. Hover or tap for the direction.'
          : 'Hover or tap for the region and value.'}</small></div>
        <Tooltip text="Circle sizes use a fixed scale. Zoom in to separate nearby markers.">
          <div className="circle-sizes" tabIndex={0}>
            {[0.2, 0.5, 1].map((fraction) => {
              const level = fraction * circleMetric.range
              const radius = circleRadius(level, circleMetric.range)
              return <span key={fraction}>
                <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
                  <circle cx="12" cy="12" r={radius} className="impact-circle" />
                </svg>
                {displayValue(level, { ...circleMetric, signed: false })}{fraction === 1 ? '+' : ''}
              </span>
            })}
          </div>
        </Tooltip>
      </div>}
      <div className="event-controls">
        <label><input type="checkbox" checked={showEvents} onChange={(event) => setShowEvents(event.target.checked)} /> Events · last {eventWindow} days</label>
        <span>Counts · worldwide since day zero</span>
        <div className="event-keys">
          {eventKinds.map((kind) => (
            <Tooltip key={kind.id} text={`${metrics[kind.id].event} · ${totalsFormat.format(eventTotal(kind.id))} simulated cases worldwide since day zero.`}>
              <button type="button" aria-pressed={showEvents && !hiddenEvents.includes(kind.id)}
                onClick={() => setHiddenEvents((current) => current.includes(kind.id)
                  ? current.filter((id) => id !== kind.id) : [...current, kind.id])}>
                <svg width="16" height="16" viewBox="-9 -9 18 18" aria-hidden="true"><EventGlyph kind={kind} /></svg>
                {kind.label} <strong>{totalsFormat.format(eventTotal(kind.id))}</strong>
              </button>
            </Tooltip>
          ))}
          {eventTotal(10) > 0 && <span className="global-total">Hostile AI {totalsFormat.format(eventTotal(10))}</span>}
        </div>
      </div>
      <div className="map-summary" aria-label="Map region outcomes">
        <div className="map-summary-heading">
          <span className="square" />
          <strong>{focused?.name ?? 'World aggregate'}</strong>
          {fromStart && <span className="fill-delta">{fillLens.label} · {displayValue(fillValue(readoutIndex), fillLens)} since start</span>}
          {focusedEventDay > 0 && <span className="event-summary">{metrics[hoverEvent.kind].event} · {scenarioDate(start, focusedEventDay)}</span>}
        </div>
        <dl>{readoutIds.map((id) => <div key={id}>
          <dt>{metrics[id].label}</dt><dd>{displayValue(value(readoutIndex, id), metrics[id])}</dd>
        </div>)}</dl>
      </div>
    </section>
  )
}
