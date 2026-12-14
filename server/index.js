import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { reviewWeights } from './review.js'
import { presetTrends } from './trends.js'

const builtFrontend = fileURLToPath(new URL('../dist/', import.meta.url))
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

function status(res, code, headers) {
  res.writeHead(code, headers)
  res.end()
}

export function createAfterlaborServer({
  distDirectory = builtFrontend, env = process.env, basePath = env.AFTERLABOR_BASE_PATH ?? '', request = fetch,
} = {}) {
  const prefix = basePath.replace(/\/$/, '')
  if (!/^(\/[A-Za-z0-9_-]+)*$/.test(prefix)) throw new Error('Invalid AFTERLABOR_BASE_PATH')

  return createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost')
      if (prefix && pathname === prefix) return status(res, 308, { Location: `${prefix}/` })
      if (!pathname.startsWith(`${prefix}/`)) return status(res, 404)
      const path = pathname.slice(prefix.length)
      // Keep builds interchangeable with PHP hosting.
      if (path === '/adapt-weights.php') return await reviewWeights(req, res, env, request)
      if (path === '/preset-trends.php') return await presetTrends(req, res, env)
      if (req.method !== 'GET' && req.method !== 'HEAD') return status(res, 405, { Allow: 'GET, HEAD' })
      const index = path === '/' || path === '/index.html'
      const asset = /^\/assets\/([\w-][\w.-]*)$/.exec(path)?.[1]
      if (!index && !asset) return status(res, 404)
      const file = index ? resolve(distDirectory, 'index.html') : resolve(distDirectory, 'assets', asset)
      const type = contentTypes[extname(file)]
      if (!type) return status(res, 404)
      const info = await stat(file)
      if (!info.isFile()) return status(res, 404)
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': info.size,
        'Cache-Control': index ? 'no-cache' : 'public, max-age=31536000, immutable',
      })
      if (req.method === 'HEAD') return res.end()
      await pipeline(createReadStream(file), res)
    } catch (error) {
      if (res.destroyed) return
      if (res.headersSent) return res.destroy()
      status(res, error.code === 'ENOENT' ? 404 : 500)
    }
  })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1'
  const port = Number(process.env.PORT || 8080)
  const server = createAfterlaborServer()
  server.listen(port, host, () => {
    console.log(`Afterlabor listening on http://${host}:${server.address().port}${(process.env.AFTERLABOR_BASE_PATH ?? '').replace(/\/$/, '')}/`)
  })
}
