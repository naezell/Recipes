import type { D1Database } from '@cloudflare/workers-types'
import type { CookingEntry, GroceryLine, MealEntry } from '../src/household'
import { parseScale, scaleText } from '../src/quantities'
import { boundedString, HttpError, json, positiveInteger, privateHeaders, readJson } from './http'
import { decodePhoto, getVersion } from './recipes'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export function checkedId(value: unknown) {
  if (typeof value !== 'string' || !uuid.test(value)) throw new HttpError(400, 'Choose a valid record.')
  return value
}

export function checkedDate(value: unknown) {
  const date = typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? new Date(value + 'T00:00:00Z') : undefined
  if (!date || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Choose a valid date.')
  }
  return value as string
}

async function groceries(db: D1Database) {
  const rows = await db.prepare('SELECT id, line, checked FROM grocery_items ORDER BY created_at, rowid').all<GroceryLine>()
  return json(rows.results.map(row => ({ ...row, checked: Boolean(row.checked) })))
}

export async function groceryApi(request: Request, db: D1Database) {
  if (request.method === 'GET') return groceries(db)
  const body = await readJson(request, 120_000)
  if (request.method === 'POST') {
    const id = checkedId(body.id)
    if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 120) {
      throw new HttpError(400, 'Select one to 120 grocery items.')
    }
    const lines = body.lines.map(line => boundedString(line, 520, 'Grocery item')).filter(Boolean)
    if (!lines.length) throw new HttpError(400, 'Enter a grocery item.')
    await db.prepare(`INSERT OR IGNORE INTO grocery_items (id, line)
      SELECT ? || ':' || key, value FROM json_each(?)`).bind(id, JSON.stringify(lines)).run()
  } else {
    if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 1000 ||
      body.ids.some(id => typeof id !== 'string' || !/^[0-9a-f-]{36}:\d{1,3}$/.test(id))) throw new HttpError(400, 'Choose grocery items.')
    const statements = []
    for (let index = 0; index < body.ids.length; index += 80) {
      const ids = body.ids.slice(index, index + 80) as string[]
      const placeholders = ids.map(() => '?').join(',')
      if (request.method === 'DELETE') statements.push(db.prepare(`DELETE FROM grocery_items WHERE id IN (${placeholders})`).bind(...ids))
      else {
        if (typeof body.checked !== 'boolean') throw new HttpError(400, 'Choose a checked state.')
        statements.push(db.prepare(`UPDATE grocery_items SET checked = ? WHERE id IN (${placeholders})`).bind(Number(body.checked), ...ids))
      }
    }
    await db.batch(statements)
  }
  return groceries(db)
}

const mealsQuery = `SELECT q.recipe_id AS recipeId, json_extract(v.content, '$.title') AS title, q.list, q.planned_for AS plannedFor
    FROM meal_queue q JOIN recipe_versions v ON q.recipe_id = v.recipe_id
    WHERE v.revision = (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id = q.recipe_id)`

export async function mealQueue(db: D1Database) {
  return json((await db.prepare(`${mealsQuery} ORDER BY q.planned_for IS NULL, q.planned_for, q.updated_at DESC`).all<MealEntry>()).results)
}

export async function recipeQueue(request: Request, db: D1Database, recipeId: string) {
  if (request.method === 'GET') return json({ entry: await db.prepare(`${mealsQuery} AND q.recipe_id = ?`).bind(recipeId).first<MealEntry>() })
  const body = await readJson(request, 4096)
  if (body.list === null) {
    await db.prepare('DELETE FROM meal_queue WHERE recipe_id = ?').bind(recipeId).run()
    return json({ entry: null })
  }
  if (body.list !== 'week' && body.list !== 'want') throw new HttpError(400, 'Choose a meal list.')
  await getVersion(db, recipeId)
  const date = body.list === 'week' && body.plannedFor ? checkedDate(body.plannedFor) : null
  await db.prepare(`INSERT INTO meal_queue (recipe_id, list, planned_for) VALUES (?, ?, ?)
    ON CONFLICT(recipe_id) DO UPDATE SET list = excluded.list, planned_for = excluded.planned_for, updated_at = CURRENT_TIMESTAMP`)
    .bind(recipeId, body.list, date).run()
  return json({ entry: await db.prepare(`${mealsQuery} AND q.recipe_id = ?`).bind(recipeId).first<MealEntry>() })
}

const logQuery = `SELECT l.id, l.recipe_id AS recipeId, l.revision, l.cooked_on AS cookedOn, l.note, l.scale,
   l.photo IS NOT NULL AS hasPhoto, json_extract(v.content, '$.title') AS title FROM cooking_log l
   JOIN recipe_versions v ON l.recipe_id = v.recipe_id AND l.revision = v.revision`

export async function cookingLog(db: D1Database, recipeId?: string) {
  const sql = `${logQuery} ${recipeId ? 'WHERE l.recipe_id = ?' : ''} ORDER BY l.cooked_on DESC, l.rowid DESC`
  const statement = db.prepare(sql)
  const rows = await (recipeId ? statement.bind(recipeId) : statement).all<CookingEntry>()
  return json(rows.results.map(row => ({ ...row, hasPhoto: Boolean(row.hasPhoto) })))
}

export async function addCookingEntry(request: Request, db: D1Database, recipeId: string) {
  const body = await readJson(request, 1_950_000)
  const id = checkedId(body.id)
  const revision = positiveInteger(body.revision)
  await getVersion(db, recipeId, revision)
  const date = checkedDate(body.cookedOn)
  const note = boundedString(body.note, 3000, 'Cooking note')
  const scale = parseScale(boundedString(body.scale, 30, 'Multiplier'))
  if (!scale) throw new HttpError(400, 'Choose a valid multiplier.')
  const photo = body.photo ? decodePhoto(body.photo) : null
  await db.prepare(`INSERT INTO cooking_log (id, recipe_id, revision, cooked_on, note, scale, photo)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
    .bind(id, recipeId, revision, date, note, scaleText(scale), photo).run()
  return cookingLog(db, recipeId)
}

export async function logPhoto(db: D1Database, id: string) {
  const photo = await db.prepare('SELECT photo FROM cooking_log WHERE id = ?').bind(id).first<number[]>('photo')
  if (!photo) throw new HttpError(404, 'Photo not found.')
  return new Response(Uint8Array.from(photo), { headers: { ...privateHeaders, 'Content-Type': 'image/jpeg' } })
}
