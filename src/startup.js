import compressedAtlas from './atlas-map.bin?url&no-inline'
import originalAtlas from 'world-atlas/countries-50m.json?url&no-inline'

const status = document.getElementById('startup-status')
const progress = document.getElementById('startup-progress')
const percent = document.getElementById('startup-percent')
const retry = document.getElementById('startup-retry')

function showProgress(stage, fraction) {
  if (status.textContent !== stage) status.textContent = stage
  if (Number.isFinite(fraction)) {
    progress.value = Math.min(fraction, 1)
    percent.textContent = `${Math.floor(progress.value * 100)}%`
  } else {
    progress.removeAttribute('value')
    percent.textContent = ''
  }
}

async function fetchAtlas(url, compressed) {
  showProgress('Downloading map data…')
  const response = await fetch(url)
  if (!response.ok) throw new Error('Map download failed')
  const length = Number(response.headers.get('Content-Length'))
  const encoded = response.headers.get('Content-Encoding')
  let stream = response.body
  if (stream && length > 0 && (!encoded || encoded === 'identity')) {
    let received = 0
    showProgress('Downloading map data…', 0)
    stream = stream.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        received += chunk.byteLength
        showProgress('Downloading map data…', received / length)
        controller.enqueue(chunk)
      },
    }))
  }
  if (compressed && stream) stream = stream.pipeThrough(new DecompressionStream('gzip'))
  return stream ? new Response(stream).json() : response.json()
}

async function downloadAtlas() {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      return await fetchAtlas(compressedAtlas, true)
    } catch {
      // Older browsers and hosts that transform the binary can still load the original atlas.
    }
  }
  return fetchAtlas(originalAtlas, false)
}

async function start() {
  // The atlas download and the application bundle share the network rather than waiting on each other.
  const atlas = downloadAtlas().then((data) => {
    showProgress('Preparing the simulation…')
    return data
  })
  const [{ mountAfterlabor }, data] = await Promise.all([import('./main.jsx'), atlas])
  showProgress('Drawing the world map…')
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  mountAfterlabor(data)
}

retry.addEventListener('click', () => location.reload())
start().catch(() => {
  showProgress('Afterlabor couldn’t load.')
  progress.hidden = true
  retry.hidden = false
})
