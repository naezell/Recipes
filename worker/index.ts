import type { D1Database } from '@cloudflare/workers-types'
import { isOwner, signIn, signOut } from './auth'
import { HttpError, json, positiveInteger, privateHeaders } from './http'
import { cookbook, favoriteRecipe, recipeDetail, saveVersion, sourcePhoto } from './recipes'

import { guestReport, ownerReports, readShare, reportStatus, revokeLink, shareLinks } from './sharing'

interface Env {
  DB: D1Database
  ASSETS: { fetch(request: Request): Promise<Response> }
  COOKBOOK_KEY?: string
}

async function route(request: Request, env: Env) {
  const url = new URL(request.url)
  const { pathname } = url
  const method = request.method
  const db = env.DB
  if (!pathname.startsWith('/api/')) {
    const asset = await env.ASSETS.fetch(request)
    if (pathname !== '/share') return asset
    const headers = new Headers(asset.headers)
    for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value)
    return new Response(asset.body, { status: asset.status, headers })
  }

  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'Open Recipe Box on this site to make changes.')
  }
  if (pathname === '/api/session' && method === 'POST') return signIn(request, db, env.COOKBOOK_KEY)
  if (pathname === '/api/session' && method === 'GET') {
    return json({ signedIn: await isOwner(request, db, env.COOKBOOK_KEY) })
  }
  if (pathname === '/api/session' && method === 'DELETE') return signOut(request, db, env.COOKBOOK_KEY)

  if (pathname === '/api/shared' && method === 'GET') return readShare(request, db)
  if (pathname === '/api/shared/reports' && method === 'POST') return guestReport(request, db, env.COOKBOOK_KEY)

  if (!await isOwner(request, db, env.COOKBOOK_KEY)) throw new HttpError(401, 'Sign in to open your cookbook.')
  if (pathname === '/api/recipes' && (method === 'GET' || method === 'POST')) return cookbook(request, db)
  if (pathname === '/api/reports' && (method === 'GET' || method === 'POST')) return ownerReports(request, db)
  const report = pathname.match(/^\/api\/reports\/([a-f0-9-]{36})$/)
  if (report && method === 'PATCH') return reportStatus(request, db, report[1])
  const recipe = pathname.match(/^\/api\/recipes\/([a-f0-9-]{36})(?:\/(.*))?$/)
  if (recipe) {
    const [, id, action] = recipe
    if (!action && method === 'GET') {
      const revision = url.searchParams.get('revision')
      return recipeDetail(db, id, revision === null ? undefined : positiveInteger(Number(revision)))
    }
    if (action === 'versions' && method === 'POST') return saveVersion(request, db, id, false)
    if (action === 'restore' && method === 'POST') return saveVersion(request, db, id, true)
    if (action === 'favorite' && method === 'PUT') return favoriteRecipe(request, db, id)
    if (action === 'shares' && (method === 'GET' || method === 'POST')) return shareLinks(request, db, id)
    const share = action?.match(/^shares\/([a-f0-9-]{36})$/)
    if (share && method === 'DELETE') return revokeLink(db, id, share[1])
    const photo = action?.match(/^photos\/([1-4])$/)
    if (photo && method === 'GET') return sourcePhoto(db, id, Number(photo[1]))
  }
  throw new HttpError(404, 'Page not found.')
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await route(request, env)
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status)
      // Error details from storage may contain private data or request values.
      return json({ error: 'Recipe Box could not finish this request. Please try again.' }, 500)
    }
  },
}
