import { geoContains, geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import atlasUrl from 'world-atlas/countries-50m.json?url&no-inline'
import baselines from './baselines.json'
import { metrics } from './config'

export const width = 1000
export const height = 560
const globe = { type: 'Sphere' }
const projection = geoEqualEarth().fitExtent([[21, 21], [width - 21, height - 19]], globe)
const path = geoPath(projection).digits(1)
export const graticule = path(geoGraticule10())
export const ocean = path(globe)

export let countries
export let antarctica
export let countryCount
export let baselineCount
export let countryBaselines

export function regionValue(frame, index, metric, series = 'values') {
  if ((metrics[metric]?.unit === 'people' || metrics[metric]?.populationRequired) &&
      index !== countryCount && !countries[index]?.baseline?.population?.[0]) {
    return undefined
  }
  return frame?.[series]?.[index * metrics.length + metric]
}

function regionMarker(geometry) {
  let land = geometry
  if (geometry.type === 'MultiPolygon') {
    let largest = -1
    for (const coordinates of geometry.coordinates) {
      const part = { type: 'Polygon', coordinates }
      const area = path.area(part)
      if (area > largest) {
        land = part
        largest = area
      }
    }
  }
  const center = path.centroid(land)
  if (center.every(Number.isFinite) && geoContains(land, projection.invert(center))) return center
  // A concave coast can exclude the centroid. Use its closest mapped shoreline point.
  let best = center
  let distance = Infinity
  for (const point of land.coordinates[0]) {
    const projected = projection(point)
    const offset = (center[0] - projected[0]) ** 2 + (center[1] - projected[1]) ** 2
    if (offset < distance) {
      best = projected
      distance = offset
    }
  }
  return best
}

export async function loadAtlas() {
  const response = await fetch(atlasUrl)
  if (!response.ok) throw new Error('The atlas geometry could not be loaded.')
  const atlas = await response.json()
  const features = feature(atlas, atlas.objects.countries).features
  const sorted = features.filter((item) => item.properties.name !== 'Antarctica')
    .sort((a, b) => a.properties.name.localeCompare(b.properties.name, 'en'))

  countries = sorted.map((item, index) => {
    const { name } = item.properties
    const id = item.id ?? name
    return {
      index, name, outline: path(item), center: regionMarker(item.geometry),
      baseline: baselines.profiles[id], tiny: path.area(item) < 10,
    }
  })
  antarctica = path(features.find((item) => item.properties.name === 'Antarctica'))
  countryCount = countries.length
  baselineCount = countries.filter((country) => country.baseline).length
  countryBaselines = countries.map(({ baseline }) => [
    baseline?.internet?.[0] ?? -100,
    baseline?.industry?.[0] ?? -100,
    baseline?.services?.[0] ?? -100,
    baseline?.gdp?.[0] ?? 0,
    baseline?.poverty?.[0] ?? -100,
    baseline?.food?.[0] ?? -100,
    baseline?.life?.[0] ?? 0,
    baseline?.bottom40?.[0] ?? -100,
    baseline?.population?.[0] ?? 0,
    baseline?.births?.[0] ?? -1000,
    baseline?.deaths?.[0] ?? -1000,
  ])
}
