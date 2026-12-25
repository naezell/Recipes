import { access } from './access'
import { recentlyDeleted } from './recovery'
import { pantryApi } from './pantry'
import { weekApi } from './week'
import type { D1Database } from '@cloudflare/workers-types'
import { isOwner, signIn, signOut } from './auth'
import { HttpError, json, positiveInteger } from './http'
import { bulkTag, cookbook, deleteRecipe, favoriteRecipe, recipeDetail, saveVersion, sourcePhoto } from './recipes'

import { importWebsite } from './web-import'
import { backupIndex, backupRecipe, restoreCookingPhoto, restoreExtras, restoreRecipe } from './backup'
import { collectionApi, collectionLinks, collectionMembership, collectionPreview, collectionsApi, revokeCollectionLink, sharedCollection, sharedCollectionPhoto } from './collections'
import { addCookingEntry, cookingLog, groceryApi, logPhoto, mealQueue, recipeQueue } from './household'
import { readHandwriting, type Vision } from './handwriting'
import { guestReport, ownerReports, readShare, reportStatus, revokeLink, shareLinks } from './sharing'

interface Env {
  DB: D1Database
  AI?: Vision
  COOKBOOK_KEY?: string
}

async function route(request: Request, env: Env) {
  const url = new URL(request.url)
  const { pathname } = url
  const method = request.method
  const db = env.DB

  if (method !== 'GET' && request.headers.get('Origin') !== url.origin) {
    throw new HttpError(403, 'Open Abby’s Recipes on this site to make changes.')
  }
  if (pathname.startsWith('/api/access/')) return access(request, db, env.COOKBOOK_KEY)
  if (pathname === '/api/session' && method === 'POST') return signIn(request, db, env.COOKBOOK_KEY)
  if (pathname === '/api/session' && method === 'GET') {
    return json({ signedIn: await isOwner(request, db, env.COOKBOOK_KEY) })
  }
  if (pathname === '/api/session' && method === 'DELETE') return signOut(request, db, env.COOKBOOK_KEY)

  if (pathname === '/api/shared' && method === 'GET') return readShare(request, db)
  if (pathname === '/api/shared/reports' && method === 'POST') return guestReport(request, db, env.COOKBOOK_KEY)

  if (pathname === '/api/shared/collection' && method === 'GET') return sharedCollection(request, db)
  const guestCollectionReport = pathname.match(/^\/api\/shared\/collection\/(\d{1,3})\/report$/)
  if (guestCollectionReport && method === 'POST') return guestReport(request, db, env.COOKBOOK_KEY, Number(guestCollectionReport[1]))
  const guestPhoto = pathname.match(/^\/api\/shared\/collection\/(\d{1,3})\/photo\/([1-4])$/)
  if (guestPhoto && method === 'GET') return sharedCollectionPhoto(request, db, Number(guestPhoto[1]), Number(guestPhoto[2]))

  if (!await isOwner(request, db, env.COOKBOOK_KEY)) throw new HttpError(401, 'Sign in to open your cookbook.')
  if (pathname === '/api/dedication' && method === 'GET') return json({
    message: 'A little while ago, you mentioned how frustrating it was to share recipes from the app you were using.\n\nYou probably didn’t think much about it at the time, but it gave me an idea.\n\nWhat if I could build you one of your own?\n\nSomething designed just for you, where you could keep your favorite recipes, make them your own, and easily share them with the people you love.\n\nSo, that’s what I did.\n\nAnd the best part is, you’re married to the developer. So if there’s anything you want changed, added, or fixed, you have lifetime customer support. 😊\n\nI hope this makes something you already enjoy a little easier and a little more fun.\n\nI love you, and I hope you enjoy your very own cookbook.\n\nMerry Christmas, babe.',
    signature: 'Love, Nate',
  })
  if (pathname === '/api/trash' && method === 'GET') return recentlyDeleted(db)
  const deleted = pathname.match(/^\/api\/trash\/([a-f0-9-]{36})$/)
  if (deleted && (method === 'POST' || method === 'DELETE')) return recentlyDeleted(db,deleted[1],method === 'POST')
  if (pathname === '/api/import-website' && method === 'POST') return importWebsite(request, db)
  if (pathname === '/api/import-settings' && method === 'GET') return json({ handwriting: Boolean(env.AI) })
  if (pathname === '/api/handwriting' && method === 'POST') return readHandwriting(request, db, env.AI)
  if (pathname === '/api/recipes/bulk-tag' && method === 'POST') return bulkTag(request, db)
  if (pathname === '/api/recipes' && (method === 'GET' || method === 'POST')) return cookbook(request, db)
  if (pathname === '/api/backup' && method === 'GET') return backupIndex(db)
  if (pathname === '/api/backup/restore' && method === 'POST') return restoreExtras(request, db)
  const backup = pathname.match(/^\/api\/backup\/recipes\/([a-f0-9-]{36})$/)
  if (backup && method === 'GET') return backupRecipe(db, backup[1])
  if (backup && method === 'POST') return restoreRecipe(request, db, backup[1])
  const backupPhoto = pathname.match(/^\/api\/backup\/cooking-photo\/([a-f0-9-]{36})$/)
  if (backupPhoto && method === 'POST') return restoreCookingPhoto(request, db, backupPhoto[1])
  if (pathname === '/api/collections' && (method === 'GET' || method === 'POST')) return collectionsApi(request, db)
  const collection = pathname.match(/^\/api\/collections\/([a-f0-9-]{36})(?:\/(.*))?$/)
  if (collection) {
    const [, id, action] = collection
    if (!action && (method === 'GET' || method === 'PATCH')) return collectionApi(request, db, id)
    if (action === 'preview' && method === 'GET') return collectionPreview(db, id, url.searchParams.get('original') === '1')
    if (action === 'shares' && (method === 'GET' || method === 'POST')) return collectionLinks(request, db, id)
    const link = action?.match(/^shares\/([a-f0-9-]{36})$/)
    if (link && method === 'DELETE') return revokeCollectionLink(db, id, link[1])
    const member = action?.match(/^recipes\/([a-f0-9-]{36})$/)
    if (member && (method === 'PUT' || method === 'DELETE')) return collectionMembership(request, db, id, member[1])
  }
  if (pathname === '/api/pantry' && ['GET','POST','PATCH','DELETE'].includes(method)) return pantryApi(request,db)
  if (pathname === '/api/week' && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return weekApi(request, db)
  if (pathname === '/api/groceries' && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return groceryApi(request, db)
  if (pathname === '/api/meal-queue' && method === 'GET') return mealQueue(db)
  if (pathname === '/api/cooking-log' && method === 'GET') return cookingLog(db)
  const cookedPhoto = pathname.match(/^\/api\/cooking-log\/([a-f0-9-]{36})\/photo$/)
  if (cookedPhoto && method === 'GET') return logPhoto(db, cookedPhoto[1])
  if (pathname === '/api/reports' && (method === 'GET' || method === 'POST')) return ownerReports(request, db)
  const report = pathname.match(/^\/api\/reports\/([a-f0-9-]{36})$/)
  if (report && method === 'PATCH') return reportStatus(request, db, report[1])
  const recipe = pathname.match(/^\/api\/recipes\/([a-f0-9-]{36})(?:\/(.*))?$/)
  if (recipe) {
    const [, id, action] = recipe
    const cover = action?.match(/^covers\/([1-4])$/)
    if (cover && method === 'GET') return sourcePhoto(db, id, Number(cover[1]), true)
    if (action === undefined && method === 'DELETE') return deleteRecipe(request, db, id)
    if (!action && method === 'GET') {
      const revision = url.searchParams.get('revision')
      return recipeDetail(db, id, revision === null ? undefined : positiveInteger(Number(revision)))
    }
    if (action === 'meal' && (method === 'GET' || method === 'PUT')) return recipeQueue(request, db, id)
    if (action === 'cooked' && method === 'GET') return cookingLog(db, id)
    if (action === 'cooked' && method === 'POST') return addCookingEntry(request, db, id)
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
      return json({ error: 'Abby’s Recipes could not finish this request. Please try again.' }, 500)
    }
  },
}
