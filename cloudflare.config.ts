import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

const localDatabaseId = '11111111-1111-4111-8111-111111111111'

export default defineConfig(() => ({
  worker: {
    name: 'recipe-box',
    entrypoint,
    compatibilityDate: '2026-12-12',
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*', '/share'],
    },
    observability: { enabled: false },
    env: {
      DB: bindings.d1({ id: process.env.RECIPE_BOX_D1_ID || localDatabaseId }),
    },
  },
}))
