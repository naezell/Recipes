import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

export const passphrase = 'synthetic-test-cookbook-key-ample-length'
const root = new URL('../', import.meta.url)
const output = new URL('.cloudflare/output/v1/workers/default/', root)

export async function localWorker({ port = 0, key = passphrase, outboundService } = {}) {
  const config = JSON.parse(await readFile(new URL('worker.config.json', output), 'utf8'))
  const runtime = new Miniflare(convertV4MiniflareOptions({
    cf: false, host: '127.0.0.1', port,
    workers: [{
      name: config.name,
      compatibilityDate: config.compatibilityDate,
      modules: true,
      scriptPath: fileURLToPath(new URL(`bundle/${config.manifest.mainModule}`, output)),
      bindings: { COOKBOOK_KEY: key },
      ...(outboundService ? { outboundService } : {}),
      d1Databases: { DB: config.env.DB.id },
      assets: {
        directory: fileURLToPath(new URL('assets/', output)),
        run_worker_first: config.assets.runWorkerFirst,
        routerConfig: { has_user_worker: true },
        assetConfig: { not_found_handling: config.assets.notFoundHandling },
      },
    }],
  }))
  try {
    const db = await runtime.getD1Database('DB')
    const migrations = new URL('migrations/', root)
    for (const name of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
      const sql = await readFile(new URL(name, migrations), 'utf8')
      await db.batch(sql.split(';').map(statement => statement.trim()).filter(Boolean).map(statement => db.prepare(statement)))
    }
    return { runtime, db, origin: (await runtime.ready).origin }
  } catch (error) {
    await runtime.dispose()
    throw error
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { runtime, origin } = await localWorker({ port: Number(process.argv[2]) })
  console.log(`Recipe Box test server at ${origin}`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => runtime.dispose())
}
