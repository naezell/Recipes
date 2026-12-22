import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const packageDir = name => dirname(require.resolve(`${name}/package.json`))
const directory = new URL('../public/ocr/', import.meta.url)
await mkdir(directory, { recursive: true })
const copy = (source, name) => copyFile(source, new URL(name, directory))
await copy(join(packageDir('tesseract.js'), 'dist/worker.min.js'), 'worker.min.js')
const core = packageDir('tesseract.js-core')
for (const file of await readdir(core)) {
  if (/^tesseract-core.*\.wasm(?:\.js)?$/.test(file)) await copy(join(core, file), file)
}
await copy(join(packageDir('@tesseract.js-data/eng'), '4.0.0_best_int/eng.traineddata.gz'), 'eng.traineddata.gz')
