import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { constants, gzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const atlas = await readFile(require.resolve('world-atlas/countries-50m.json'))
const compressed = gzipSync(atlas, { level: constants.Z_BEST_COMPRESSION })
await writeFile(new URL('../src/atlas-map.bin', import.meta.url), compressed)
