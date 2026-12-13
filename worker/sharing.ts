import type { D1Database } from '@cloudflare/workers-types'
import { reportCategories, reportScreens, sharedRecipe, type RecipeFields, type ShareLink } from '../src/recipe'
import { randomToken, rateLimit } from './auth'
import { boundedString, HttpError, json, positiveInteger, readJson } from './http'
import { getVersion } from './recipes'

const invalidShare = () => new HttpError(404, 'This recipe link is unavailable or was revoked.')

export async function shareLinks(request: Request, db: D1Database, id: string) {
  if (request.method === 'GET') {
    const links = await db.prepare(`SELECT id, token, revision, include_notes AS includeNotes, created_at AS createdAt
      FROM share_links WHERE recipe_id = ? AND revoked_at IS NULL ORDER BY created_at DESC, rowid DESC`)
      .bind(id).all<Omit<ShareLink, 'includeNotes'> & { includeNotes: number }>()
    return json(links.results.map(link => ({ ...link, includeNotes: Boolean(link.includeNotes) })))
  }
  const body = await readJson(request, 1024)
  const revision = positiveInteger(body.revision)
  if (typeof body.includeNotes !== 'boolean') throw new HttpError(400, 'Choose whether to include notes.')
  await getVersion(db, id, revision)
  const token = randomToken()
  const linkId = crypto.randomUUID()
  const link = await db.prepare(`INSERT INTO share_links (id, token, recipe_id, revision, include_notes)
    VALUES (?, ?, ?, ?, ?) RETURNING created_at AS createdAt`)
    .bind(linkId, token, id, revision, Number(body.includeNotes)).first<{ createdAt: string }>()
  return json({ id: linkId, token, revision, includeNotes: body.includeNotes, createdAt: link!.createdAt }, 201)
}

export async function revokeLink(db: D1Database, id: string, linkId: string) {
  const result = await db.prepare(`UPDATE share_links SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
    WHERE id = ? AND recipe_id = ?`).bind(linkId, id).run()
  if (!result.meta.changes) throw new HttpError(404, 'Share link not found.')
  return json({ revoked: true })
}

interface GuestVersion {
  recipeId: string
  revision: number
  includeNotes: number
  content: string
}

function guestToken(request: Request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!token) throw invalidShare()
  return token
}

export async function readShare(request: Request, db: D1Database) {
  const row = await db.prepare(`SELECT l.recipe_id AS recipeId, v.revision, l.include_notes AS includeNotes, v.content
    FROM share_links l JOIN recipe_versions v ON v.recipe_id = l.recipe_id AND v.revision = l.revision
    WHERE l.token = ? AND l.revoked_at IS NULL`).bind(guestToken(request)).first<GuestVersion>()
  if (!row) throw invalidShare()
  return json(sharedRecipe(JSON.parse(row.content) as RecipeFields, Boolean(row.includeNotes)))
}

async function reportBody(request: Request) {
  const body = await readJson(request, 8000)
  const category = reportCategories.find(category => category === body.category)
  if (!category) throw new HttpError(400, 'Choose a problem category.')
  const comment = boundedString(body.comment, 1500, 'Description')
  if (!comment) throw new HttpError(400, 'Describe what happened.')
  return { body, category, comment }
}

export async function guestReport(request: Request, db: D1Database, key?: string, position?: number) {
  const token = guestToken(request)
  const { category, comment } = await reportBody(request)
  const target = position === undefined
    ? `FROM share_links l JOIN recipe_versions v ON v.recipe_id = l.recipe_id AND v.revision = l.revision
       WHERE l.token = ? AND l.revoked_at IS NULL`
    : `FROM collection_links l JOIN collection_link_recipes m ON l.id = m.link_id
       JOIN recipe_versions v ON v.recipe_id = m.recipe_id AND v.revision = m.revision
       WHERE l.token = ? AND l.revoked_at IS NULL AND m.position = ?`
  const values = position === undefined ? [token] : [token, position]
  if (!await db.prepare(`SELECT 1 ${target}`).bind(...values).first()) throw invalidShare()
  const address = request.headers.get('CF-Connecting-IP') ?? 'local'
  await rateLimit(db, `guest-ip:${key}:${address}`, 10, 60 * 60_000)
  await rateLimit(db, `guest-link:${token}`, 20, 60 * 60_000)
  const result = await db.prepare(`INSERT INTO problem_reports (id, category, comment, screen, recipe_id, revision, recipe_title)
    SELECT ?, ?, ?, ?, v.recipe_id, v.revision, json_extract(v.content, '$.title') ${target}`)
    .bind(crypto.randomUUID(), category, comment, position === undefined ? 'Shared recipe' : 'Shared cookbook', ...values).run()
  if (!result.meta.changes) throw invalidShare()
  return json({ saved: true }, 201)
}

export async function ownerReports(request: Request, db: D1Database) {
  if (request.method === 'GET') {
    const reports = await db.prepare(`SELECT id, category, comment, screen, recipe_id AS recipeId,
      revision, recipe_title AS recipeTitle, status, created_at AS createdAt
      FROM problem_reports ORDER BY created_at DESC, rowid DESC`).all()
    return json(reports.results)
  }
  const { body, category, comment } = await reportBody(request)
  const screen = reportScreens.find(screen => screen === body.screen && screen !== 'Shared recipe' && screen !== 'Shared cookbook')
  if (!screen) throw new HttpError(400, 'Choose a valid screen.')
  const isRecipe = screen === 'Recipe' || screen === 'Edit recipe' || screen === 'Share'
  const version = isRecipe
    ? await getVersion(db, boundedString(body.recipeId, 36, 'Recipe ID'), positiveInteger(body.revision))
    : null
  await db.prepare(`INSERT INTO problem_reports (id, category, comment, screen, recipe_id, revision, recipe_title)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(crypto.randomUUID(), category, comment, screen,
    version?.id ?? null, version?.revision ?? null, version ? (JSON.parse(version.content) as RecipeFields).title : null).run()
  return json({ saved: true }, 201)
}

export async function reportStatus(request: Request, db: D1Database, id: string) {
  const { status } = await readJson(request, 1024)
  if (status !== 'open' && status !== 'resolved') throw new HttpError(400, 'Choose a report status.')
  const result = await db.prepare('UPDATE problem_reports SET status = ? WHERE id = ?').bind(status, id).run()
  if (!result.meta.changes) throw new HttpError(404, 'Report not found.')
  return json({ status })
}
