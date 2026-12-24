import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { parseScale } from '../src/quantities'
import { MAX_PHOTOS } from '../src/recipe'
import { checkedDate, checkedId } from './household'
import { boundedString, HttpError, json, positiveInteger, readJson } from './http'
import { coverWrites, decodePhoto, validatedFields } from './recipes'
import { recipeSource } from './web-import'

export async function backupIndex(db: D1Database) {
  const [recipes, collections, members, queue, history] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT id FROM recipes ORDER BY created_at, id'),
    db.prepare('SELECT id, name FROM collections ORDER BY created_at, id'),
    db.prepare('SELECT collection_id AS collectionId, recipe_id AS recipeId FROM collection_recipes ORDER BY added_at, rowid'),
    db.prepare('SELECT recipe_id AS recipeId, list, planned_for AS plannedFor FROM meal_queue'),
    db.prepare(`SELECT id, recipe_id AS recipeId, revision, cooked_on AS cookedOn, note, scale, photo IS NOT NULL AS hasPhoto
      FROM cooking_log ORDER BY cooked_on, rowid`),
  ])
  const lookup = new Map<string, string[]>()
  for (const row of members.results as { collectionId: string; recipeId: string }[]) {
    if (!lookup.has(row.collectionId)) lookup.set(row.collectionId, [])
    lookup.get(row.collectionId)!.push(row.recipeId)
  }
  return json({
    recipeIds: recipes.results.map(row => row.id),
    collections: collections.results.map(row => ({ ...row, recipeIds: lookup.get(row.id as string) ?? [] })),
    queue: queue.results,
    history: history.results.map(row => ({ ...row, hasPhoto: Boolean(row.hasPhoto) })),
  })
}

export async function backupRecipe(db: D1Database, id: string) {
  const [metadata, versions] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT id, created_at AS createdAt, favorite, raw_text AS rawText, source_url AS sourceUrl,
      (SELECT COUNT(*) FROM source_photos WHERE recipe_id = recipes.id) AS photoCount, (SELECT COUNT(*) FROM dish_covers WHERE recipe_id=recipes.id) AS coverCount FROM recipes WHERE id = ?`).bind(id),
    db.prepare('SELECT content, saved_at AS savedAt FROM recipe_versions WHERE recipe_id = ? ORDER BY revision').bind(id),
  ])
  const record = metadata.results[0]
  if (!record) throw new HttpError(404, 'Recipe not found.')
  return json({ ...record, favorite: Boolean(record.favorite),
    versions: versions.results.map(row => ({ recipe: JSON.parse(row.content as string), savedAt: row.savedAt })),
  })
}

function datetime(value: unknown) {
  const date = boundedString(value, 32, 'Saved date')
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(date) || !Number.isFinite(Date.parse(date.replace(' ', 'T') + 'Z'))) {
    throw new HttpError(400, 'The backup contains an invalid timestamp.')
  }
  return date
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'This backup is incomplete.')
  return value as Record<string, unknown>
}

export async function restoreRecipe(request: Request, db: D1Database, id: string) {
  checkedId(id)
  if (await db.prepare('SELECT 1 FROM recipes WHERE id = ?').bind(id).first()) return json({ restored: false })
  if (await db.prepare('SELECT 1 FROM deleted_recipes WHERE id=?').bind(id).first()) {
    throw new HttpError(409,'Restore this recipe from Recently Deleted first.')
  }
  const body = await readJson(request, 33_000_000)
  const record = object(body.record)
  if (record.id !== id || !Array.isArray(record.versions) || !record.versions.length || record.versions.length > 1500) {
    throw new HttpError(400, 'The recipe backup is incomplete or too large to restore.')
  }
  if (!Array.isArray(body.photos) || body.photos.length > MAX_PHOTOS || body.photos.length !== record.photoCount) {
    throw new HttpError(400, 'The recipe backup is missing source photos.')
  }
  const key = crypto.randomUUID()
  const statements: D1PreparedStatement[] = [db.prepare(`INSERT INTO recipes (id, creation_key, created_at, favorite, raw_text, source_url)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).bind(id, key, datetime(record.createdAt),
    Number(record.favorite === true), boundedString(record.rawText, 40_000, 'Import text'), recipeSource(record.sourceUrl ?? ''))]
  if ((record.coverCount ?? 0) !== (Array.isArray(body.covers) ? body.covers.length : 0)) throw new HttpError(400,'Missing dish photos.')
  statements.push(...coverWrites(db,id,body.covers,'creation_key=?',[key]))
  let versions: { revision: number; content: string; savedAt: string }[] = []
  let chars = 0
  function pushVersions() {
    if (!versions.length) return
    statements.push(db.prepare(`INSERT INTO recipe_versions (recipe_id, revision, content, saved_at)
      SELECT r.id, json_extract(j.value, '$.revision'), json_extract(j.value, '$.content'), json_extract(j.value, '$.savedAt')
      FROM recipes r JOIN json_each(?) j WHERE r.id = ? AND r.creation_key = ?`).bind(JSON.stringify(versions), id, key))
    chars = 0
    versions = []
  }
  record.versions.forEach((version, index) => {
    const row = object(version)
    const content = JSON.stringify(validatedFields(row.recipe))
    if (chars + content.length > 250_000) pushVersions()
    versions.push({ revision: index + 1, content, savedAt: datetime(row.savedAt) })
    chars += content.length
  })
  pushVersions()
  body.photos.forEach((photo, i) => statements.push(db.prepare(`INSERT INTO source_photos (recipe_id, page, image)
    SELECT id, ?, ? FROM recipes WHERE id = ? AND creation_key = ?`).bind(i + 1, decodePhoto(photo), id, key)))
  const results = await db.batch(statements)
  return json({ restored: Boolean(results[0].meta.changes) }, results[0].meta.changes ? 201 : 200)
}

export async function restoreExtras(request: Request, db: D1Database) {
  const body = await readJson(request, 450_000)
  if (body.kind === 'cooked') {
    const row = object(body.item)
    const id = checkedId(row.id)
    const recipeId = checkedId(row.recipeId)
    const revision = positiveInteger(row.revision)
    const scale = boundedString(row.scale, 30, 'Multiplier')
    if (!parseScale(scale)) throw new HttpError(400, 'The backup contains an invalid multiplier.')
    await db.prepare(`INSERT OR IGNORE INTO cooking_log (id, recipe_id, revision, cooked_on, note, scale, photo)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, recipeId, revision, checkedDate(row.cookedOn),
      boundedString(row.note, 3000, 'Cooking note'), scale, null).run()
    return json({ restored: true })
  }
  if (body.kind === 'collection') {
    const row = object(body.item)
    const id = checkedId(row.id)
    const name = boundedString(row.name, 100, 'Collection name')
    if (!name || !Array.isArray(row.recipeIds) || row.recipeIds.length > 100) throw new HttpError(400, 'This collection backup is incomplete.')
    const members = JSON.stringify([...new Set(row.recipeIds.map(checkedId))])
    const exists = await db.prepare('SELECT 1 FROM collections WHERE id = ?').bind(id).first()
    if (!exists) {
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO collections (id, name) VALUES (?, ?)').bind(id, name),
        db.prepare(`INSERT OR IGNORE INTO collection_recipes (collection_id, recipe_id)
          SELECT ?, value FROM json_each(?) WHERE EXISTS (SELECT 1 FROM recipes WHERE id = value)`).bind(id, members),
      ])
    }
    return json({ restored: !exists })
  }
  if (body.kind === 'queue') {
    const row = object(body.item)
    const id = checkedId(row.recipeId)
    if (row.list !== 'want' && row.list !== 'week') throw new HttpError(400, 'The backup contains an invalid meal list.')
    await db.prepare('INSERT OR IGNORE INTO meal_queue (recipe_id, list, planned_for) VALUES (?, ?, ?)')
      .bind(id, row.list, row.plannedFor === null ? null : checkedDate(row.plannedFor)).run()
    return json({ restored: true })
  }
  throw new HttpError(400, 'This backup entry is unknown.')
}

export async function restoreCookingPhoto(request: Request, db: D1Database, id: string) {
  const body = await readJson(request, 1_950_000)
  await db.prepare('UPDATE cooking_log SET photo = ? WHERE id = ? AND photo IS NULL')
    .bind(decodePhoto(body.photo), checkedId(id)).run()
  return json({ restored: true })
}
