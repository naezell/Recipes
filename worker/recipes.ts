import { archive } from './recovery'
import type { D1Database } from '@cloudflare/workers-types'
import { FIELD_LIMITS, LINE_LIMITS, MAX_PHOTOS, PHOTO_BYTES, type RecipeFields } from '../src/recipe'
import { recipeSource } from './web-import'
import { boundedString, HttpError, json, positiveInteger, privateHeaders, readJson } from './http'

interface VersionRow {
  id: string
  revision: number
  favorite: number
  content: string
  sourceUrl: string
  coverCount: number
}

const parse = (row: VersionRow): RecipeFields => JSON.parse(row.content)
const card = (row: VersionRow) => ({ ...parse(row), id: row.id, revision: row.revision, favorite: Boolean(row.favorite), coverCount: row.coverCount })
const versionQuery = `SELECT r.id, r.favorite, v.revision, v.content, r.source_url AS sourceUrl, (SELECT COUNT(*) FROM dish_covers WHERE recipe_id=r.id) AS coverCount FROM recipes r
  JOIN recipe_versions v ON v.recipe_id = r.id`
const latest = '(SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = r.id)'

function versionStatement(db: D1Database, id: string, revision?: number) {
  const query = db.prepare(`${versionQuery} WHERE r.id = ? AND v.revision = ${revision ? '?' : latest}`)
  return revision ? query.bind(id, revision) : query.bind(id)
}

export async function getVersion(db: D1Database, id: string, revision?: number) {
  const row = await versionStatement(db, id, revision).first<VersionRow>()
  if (!row) throw new HttpError(404, 'Recipe version not found.')
  return row
}

export function validatedFields(value: unknown): RecipeFields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Enter a recipe.')
  const input = value as Record<string, unknown>
  const title = boundedString(input.title, FIELD_LIMITS.title, 'Title')
  if (!title) throw new HttpError(400, 'Give your recipe a title.')
  function list(field: keyof typeof LINE_LIMITS) {
    const entries = input[field]
    if (!Array.isArray(entries) || entries.length > LINE_LIMITS[field]) {
      throw new HttpError(400, `Use up to ${LINE_LIMITS[field]} entries for ${field}.`)
    }
    return entries.map(entry => boundedString(entry, FIELD_LIMITS[field], field)).filter(Boolean)
  }
  return {
    title, ingredients: list('ingredients'), directions: list('directions'),
    category: boundedString(input.category, FIELD_LIMITS.category, 'Category'),
    tags: list('tags'), yield: boundedString(input.yield, FIELD_LIMITS.yield, 'Yield'),
    totalTime: boundedString(input.totalTime, FIELD_LIMITS.totalTime, 'Total time'),
    notes: boundedString(input.notes, FIELD_LIMITS.notes, 'Notes'),
  }
}

export function decodePhoto(photo: unknown) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof photo !== 'string' || !photo.startsWith(prefix) || photo.length > prefix.length + Math.ceil(PHOTO_BYTES / 3) * 4) {
    throw new HttpError(400, 'Each photo must be a compressed JPEG within the size limit.')
  }
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = Uint8Array.from(atob(photo.slice(prefix.length)), char => char.charCodeAt(0))
  } catch {
    throw new HttpError(400, 'A photo could not be read.')
  }
  if (bytes.length > PHOTO_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
      bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) {
    throw new HttpError(400, 'A photo is not a complete JPEG within the size limit.')
  }
  return bytes.buffer
}

export function coverWrites(db: D1Database, id: string, input: unknown, guard = '1', params: (string | number)[] = []) {
  if (input === undefined) return []
  if (!Array.isArray(input) || input.length > 4) throw new HttpError(400, 'Keep up to four dish photos.')
  return input.map((value, i) => db.prepare(`INSERT INTO dish_covers(recipe_id,slot,image)
    SELECT id,?,? FROM recipes WHERE id=? AND ${guard}`).bind(i+1,decodePhoto(value),id,...params))
}

export async function cookbook(request: Request, db: D1Database) {
  if (request.method === 'GET') {
    await db.prepare('DELETE FROM deleted_recipes WHERE expires<=unixepoch()').run()
    const rows = await db.prepare(`SELECT recipe.*, (
        SELECT id FROM cooking_log WHERE recipe_id = recipe.id AND photo IS NOT NULL
        ORDER BY cooked_on DESC, rowid DESC LIMIT 1
      ) AS dishPhotoId
      FROM (${versionQuery} WHERE v.revision = ${latest}) AS recipe
      ORDER BY json_extract(recipe.content, '$.title') COLLATE NOCASE, recipe.id`)
      .all<VersionRow & { dishPhotoId: string | null }>()
    return json(rows.results.map(row => ({ ...card(row), dishPhotoId: row.dishPhotoId })))
  }

  const body = await readJson(request, 17_000_000)
  const key = boundedString(body.creationKey, 36, 'Save key')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)) {
    throw new HttpError(400, 'The save key is invalid.')
  }
  const content = JSON.stringify(validatedFields(body.recipe))
  const source = recipeSource(body.sourceUrl ?? '')
  const rawText = boundedString(body.rawText ?? '', 40_000, 'Import text')
  const inputs = body.photos ?? []
  if (!Array.isArray(inputs) || inputs.length > MAX_PHOTOS) throw new HttpError(400, 'Attach up to four photos.')
  const photos = inputs.map(decodePhoto)
  const id = crypto.randomUUID()
  // Only the winning creation key owns this candidate ID, so a retry cannot add or change its pages.
  const result = await db.batch<{ id: string }>([
    db.prepare('INSERT INTO recipes (id, creation_key, raw_text, source_url) VALUES (?, ?, ?, ?) ON CONFLICT(creation_key) DO NOTHING')
      .bind(id, key, rawText, source),
    db.prepare('INSERT INTO recipe_versions (recipe_id, revision, content) SELECT id, 1, ? FROM recipes WHERE id = ?')
      .bind(content, id),
    ...coverWrites(db, id, body.covers),
    ...photos.map((photo, index) => db.prepare(
      'INSERT INTO source_photos (recipe_id, page, image) SELECT id, ?, ? FROM recipes WHERE id = ?',
    ).bind(index + 1, photo, id)),
    db.prepare('DELETE FROM recipe_inbox WHERE (id=? OR url=?) AND EXISTS (SELECT 1 FROM recipes WHERE id=?)').bind(key,body.fromCarousel===true ? null : source,id),
    db.prepare('SELECT id FROM recipes WHERE creation_key = ?').bind(key),
  ])
  return json({ id: result.at(-1)!.results[0].id }, result[0].meta.changes ? 201 : 200)
}

export async function recipeDetail(db: D1Database, id: string, revision?: number) {
  const results = await db.batch([
    versionStatement(db, id, revision),
    db.prepare('SELECT revision, saved_at AS savedAt FROM recipe_versions WHERE recipe_id = ? ORDER BY revision DESC').bind(id),
    db.prepare('SELECT COUNT(*) AS total FROM source_photos WHERE recipe_id = ?').bind(id),
  ])
  const [versions, historyRows, photoRows] = results
  const row = versions.results[0] as VersionRow | undefined
  if (!row) throw new HttpError(404, 'Recipe version not found.')
  const history = historyRows.results as { revision: number; savedAt: string }[]
  const [photos] = photoRows.results as { total: number }[]
  return json({ ...card(row), latestRevision: history[0].revision, history, photoCount: photos.total, sourceUrl: row.sourceUrl })
}

export async function saveVersion(request: Request, db: D1Database, id: string, restore: boolean) {
  const body = await readJson(request, 9_000_000)
  const base = positiveInteger(body.baseRevision)
  const content = restore
    ? (await getVersion(db, id, positiveInteger(body.revision))).content
    : JSON.stringify(validatedFields(body.recipe))
  // The comparison and append happen in a single write, including across simultaneous requests.
  const updatePhotos = !restore && body.covers !== undefined
  const guard = '(SELECT MAX(revision) FROM recipe_versions WHERE recipe_id=? )=?'
  const result = await db.batch([
    ...(updatePhotos ? [
      db.prepare(`DELETE FROM dish_covers WHERE recipe_id=? AND ${guard}`).bind(id,id,base),
      ...coverWrites(db,id,body.covers,guard,[id,base]),
    ] : []),
    db.prepare(`INSERT INTO recipe_versions (recipe_id, revision, content)
    SELECT recipe_id, revision + 1, ? FROM recipe_versions
    WHERE recipe_id = ? AND revision = ? AND (? OR content <> ?)
      AND revision = (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = ?)
    RETURNING revision`).bind(content, id, base, Number(restore || updatePhotos), content, id),
  ])
  const inserted = result.at(-1)!.results[0]
  if (inserted) return json(inserted, 201)
  const current = await getVersion(db, id)
  if (current.revision !== base) throw new HttpError(409, 'This recipe was updated on another device. Your draft is still here.')
  return json({ revision: base })
}

export async function favoriteRecipe(request: Request, db: D1Database, id: string) {
  const { favorite } = await readJson(request, 1000)
  if (typeof favorite !== 'boolean') throw new HttpError(400, 'Choose a favorite state.')
  const result = await db.prepare('UPDATE recipes SET favorite = ? WHERE id = ?').bind(Number(favorite), id).run()
  if (!result.meta.changes) throw new HttpError(404, 'Recipe not found.')
  return json({ favorite })
}

export async function sourcePhoto(db: D1Database, id: string, page: number, cover = false) {
  const image = await db.prepare(cover
    ? 'SELECT image FROM dish_covers WHERE recipe_id = ? AND slot = ?'
    : 'SELECT image FROM source_photos WHERE recipe_id = ? AND page = ?')
    .bind(id, page).first<number[]>('image')
  if (!image) throw new HttpError(404, 'Photo not found.')
  return new Response(Uint8Array.from(image), { headers: { ...privateHeaders, 'Content-Type': 'image/jpeg' } })
}

export async function bulkTag(request: Request, db: D1Database) {
  const { ids, tag: input } = await readJson(request, 12_000)
  const tag = boundedString(input, FIELD_LIMITS.tags, 'Tag')
  if (!tag || tag.includes(',') || !Array.isArray(ids) || !ids.length || ids.length > 100 ||
      ids.some(id => typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id))) {
    throw new HttpError(400, 'Select up to 100 recipes and enter one tag without a comma.')
  }
  const result = await db.prepare(`INSERT INTO recipe_versions (recipe_id, revision, content)
    SELECT v.recipe_id, v.revision + 1, json_insert(v.content, '$.tags[#]', ?)
    FROM recipe_versions v
    WHERE v.recipe_id IN (SELECT value FROM json_each(?))
    AND v.revision = (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = v.recipe_id)
    AND json_array_length(v.content, '$.tags') < ?
    AND NOT EXISTS (SELECT 1 FROM json_each(v.content, '$.tags') WHERE value = ? COLLATE NOCASE)`)
    .bind(tag, JSON.stringify(ids), LINE_LIMITS.tags, tag).run()
  return json({ updated: result.meta.changes })
}

export async function deleteRecipe(request: Request, db: D1Database, id: string) {
  const revision = positiveInteger((await readJson(request, 1024)).baseRevision)
  // D1 batches are transactional. Guard every dependent write until versions are deleted.
  const guard = 'recipe_id = ?1 AND (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = ?1) = ?2'
  const tables = [
    'share_links', 'collection_link_recipes', 'collection_recipes', 'cooking_log',
    'week_meals', 'meal_queue', 'source_photos', 'dish_covers', 'recipe_versions',
  ]
  const results = await db.batch([
    ...archive(db, id, revision),
    db.prepare(`UPDATE problem_reports SET recipe_id = NULL, revision = NULL, recipe_title = NULL WHERE ${guard}`)
      .bind(id, revision),
    ...tables.map(table => db.prepare(`DELETE FROM ${table} WHERE ${guard}`).bind(id, revision)),
    db.prepare('DELETE FROM recipes WHERE id = ? AND NOT EXISTS (SELECT 1 FROM recipe_versions WHERE recipe_id = recipes.id)').bind(id),
  ])
  if (!results.at(-1)!.meta.changes) {
    throw new HttpError(409, 'This recipe changed or was already deleted. Reload your cookbook before trying again.')
  }
  return json({ deleted: true })
}
