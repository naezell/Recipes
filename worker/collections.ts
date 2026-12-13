import type { D1Database } from '@cloudflare/workers-types'
import type { CollectionLink, CollectionRecipe, CollectionSummary } from '../src/household'
import { sharedRecipe, type RecipeFields } from '../src/recipe'
import { randomToken } from './auth'
import { checkedId } from './household'
import { boundedString, HttpError, json, positiveInteger, readJson } from './http'
import { sourcePhoto } from './recipes'

const list = `SELECT c.id, c.name, (SELECT COUNT(*) FROM collection_recipes WHERE collection_id = c.id) AS count
  FROM collections c`
const members = `SELECT m.recipe_id AS id, v.revision, json_extract(v.content, '$.title') AS title
  FROM collection_recipes m JOIN recipe_versions v ON m.recipe_id = v.recipe_id
  WHERE m.collection_id = ? AND v.revision = (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = m.recipe_id)
  ORDER BY m.added_at, m.rowid`

async function collection(db: D1Database, id: string) {
  const [details, recipes] = await db.batch<CollectionSummary | CollectionRecipe>([db.prepare(`${list} WHERE c.id = ?`).bind(id),
    db.prepare(members).bind(id)])
  const row = details.results[0]
  if (!row) throw new HttpError(404, 'Collection not found.')
  return { ...row as CollectionSummary, recipes: recipes.results as CollectionRecipe[] }
}

export async function collectionsApi(request: Request, db: D1Database) {
  if (request.method === 'GET') return json((await db.prepare(`${list} ORDER BY c.name COLLATE NOCASE, c.id`).all<CollectionSummary>()).results)
  const body = await readJson(request, 3000)
  const name = boundedString(body.name, 100, 'Collection name')
  const id = checkedId(body.id)
  if (!name) throw new HttpError(400, 'Name your collection.')
  await db.prepare('INSERT INTO collections (id, name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING').bind(id, name).run()
  return json(await collection(db, id), 201)
}

export async function collectionApi(request: Request, db: D1Database, id: string) {
  if (request.method === 'PATCH') {
    const { name: raw } = await readJson(request, 3000)
    const name = boundedString(raw, 100, 'Collection name')
    if (!name) throw new HttpError(400, 'Name your collection.')
    await db.prepare('UPDATE collections SET name = ? WHERE id = ?').bind(name, id).run()
  }
  return json(await collection(db, id))
}

export async function collectionMembership(request: Request, db: D1Database, id: string, recipeId: string) {
  if (request.method === 'PUT') {
    if (!await db.prepare('SELECT 1 FROM collections WHERE id = ?').bind(id).first()) throw new HttpError(404, 'Collection not found.')
    const result = await db.prepare(`INSERT OR IGNORE INTO collection_recipes (collection_id, recipe_id)
      SELECT ?, ? WHERE EXISTS(SELECT 1 FROM recipes WHERE id = ?)
        AND (SELECT COUNT(*) FROM collection_recipes WHERE collection_id = ?) < 100`)
      .bind(id, recipeId, recipeId, id).run()
    if (!result.meta.changes && !await db.prepare('SELECT 1 FROM collection_recipes WHERE collection_id = ? AND recipe_id = ?').bind(id, recipeId).first()) {
      throw new HttpError(400, 'Choose an existing recipe. A collection holds up to 100 recipes.')
    }
  } else {
    await db.prepare('DELETE FROM collection_recipes WHERE collection_id = ? AND recipe_id = ?').bind(id, recipeId).run()
  }
  return json(await collection(db, id))
}

async function activeLinks(db: D1Database, id: string) {
  const links = await db.prepare(`SELECT id, token, include_notes AS includeNotes, include_photos AS includePhotos
    FROM collection_links WHERE collection_id = ? AND revoked_at IS NULL ORDER BY rowid DESC`)
    .bind(id).all<CollectionLink>()
  return links.results.map(link => ({ ...link, includeNotes: Boolean(link.includeNotes), includePhotos: Boolean(link.includePhotos) }))
}

export async function collectionLinks(request: Request, db: D1Database, id: string) {
  if (request.method === 'GET') return json(await activeLinks(db, id))
  const body = await readJson(request, 30_000)
  const { includeNotes, includePhotos } = body
  if (typeof includeNotes !== 'boolean' || typeof includePhotos !== 'boolean') throw new HttpError(400, 'Choose which extras to share.')
  const saved = await collection(db, id)
  if (!saved.recipes.length) throw new HttpError(400, 'Add recipes before sharing.')
  if (!Array.isArray(body.recipes) || body.recipes.length !== saved.recipes.length) throw new HttpError(409, 'This collection changed. Reopen the preview to share it.')
  const recipes = body.recipes.map((value, index) => {
    if (!value || typeof value !== 'object' || value.id !== saved.recipes[index].id) {
      throw new HttpError(409, 'This collection changed. Reopen the preview to share it.')
    }
    const revision = positiveInteger(value.revision)
    if (revision > saved.recipes[index].revision) throw new HttpError(400, 'Recipe revision not found.')
    return { id: value.id as string, revision }
  })
  const linkId = crypto.randomUUID()
  const token = randomToken()
  await db.batch([
    db.prepare(`INSERT INTO collection_links (id, token, collection_id, name, include_notes, include_photos)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(linkId, token, id, saved.name, Number(includeNotes), Number(includePhotos)),
    db.prepare(`INSERT INTO collection_link_recipes (link_id, position, recipe_id, revision)
       SELECT ?, CAST(key AS INTEGER) + 1, json_extract(value, '$.id'), json_extract(value, '$.revision') FROM json_each(?)`)
      .bind(linkId, JSON.stringify(recipes)),
  ])
  return json({ id: linkId, token, includeNotes, includePhotos }, 201)
}

export async function revokeCollectionLink(db: D1Database, id: string, linkId: string) {
  await db.prepare(`UPDATE collection_links SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
    WHERE collection_id = ? AND id = ?`).bind(id, linkId).run()
  return json(await activeLinks(db, id))
}

const invalid = () => new HttpError(404, 'This collection link is unavailable or was revoked.')
function bearer(request: Request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if (!token) throw invalid()
  return token
}

export async function sharedCollection(request: Request, db: D1Database) {
  const token = bearer(request)
  const [settings, cards] = await db.batch([
    db.prepare(`SELECT name, include_notes AS notes, include_photos AS photos FROM collection_links
      WHERE token = ? AND revoked_at IS NULL`).bind(token),
    db.prepare(`SELECT m.position, v.content, (SELECT COUNT(*) FROM source_photos WHERE recipe_id = m.recipe_id) AS photoCount
      FROM collection_links l JOIN collection_link_recipes m ON l.id = m.link_id
      JOIN recipe_versions v ON v.recipe_id = m.recipe_id AND v.revision = m.revision
      WHERE l.token = ? AND l.revoked_at IS NULL ORDER BY m.position`).bind(token),
  ])
  const flags = settings.results[0] as { name: string; notes: number; photos: number } | undefined
  if (!flags) throw invalid()
  return json({
    name: flags.name,
    recipes: (cards.results as { position: number; content: string; photoCount: number }[]).map(row => ({
      position: row.position,
      recipe: sharedRecipe(JSON.parse(row.content) as RecipeFields, Boolean(flags.notes)),
      ...(flags.photos ? { photoCount: row.photoCount } : {}),
    })),
  })
}

export async function sharedCollectionPhoto(request: Request, db: D1Database, position: number, page: number) {
  const row = await db.prepare(`SELECT m.recipe_id AS id FROM collection_links l JOIN collection_link_recipes m ON l.id = m.link_id
    WHERE l.token = ? AND l.revoked_at IS NULL AND l.include_photos = 1 AND m.position = ?`)
    .bind(bearer(request), position).first<{ id: string }>()
  if (!row) throw invalid()
  return sourcePhoto(db, row.id, page)
}

export async function collectionPreview(db: D1Database, id: string, original: boolean) {
  const [book, recipes] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT name FROM collections WHERE id = ?').bind(id),
    db.prepare(`SELECT m.recipe_id AS id, v.revision, v.content,
      (SELECT COUNT(*) FROM source_photos WHERE recipe_id = m.recipe_id) AS photoCount
      FROM collection_recipes m JOIN recipe_versions v ON v.recipe_id = m.recipe_id
      WHERE m.collection_id = ? AND v.revision = CASE WHEN ? THEN 1 ELSE
        (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = m.recipe_id) END
      ORDER BY m.added_at, m.rowid`).bind(id, Number(original)),
  ])
  if (!book.results.length) throw new HttpError(404, 'Collection not found.')
  return json({
    name: book.results[0].name,
    recipes: (recipes.results as { id: string; revision: number; content: string; photoCount: number }[])
      .map(({ content, ...row }, index) => ({ ...row, position: index + 1, recipe: JSON.parse(content) as RecipeFields })),
  })
}
