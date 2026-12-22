import type { D1Database } from '@cloudflare/workers-types'
import { checkedDate, checkedId } from './household'
import { HttpError, json, readJson, positiveInteger } from './http'
import { parseScale, scaleLine, scaleText } from '../src/quantities'
import { shift, type Meal } from '../src/week'

export async function weekApi(request: Request, db: D1Database) {
  const start = checkedDate(new URL(request.url).searchParams.get('start'))
  const end = shift(start, 6)
  const list = async () => json((await db.prepare(
    'SELECT id,day,recipe_id AS recipeId,scale,shopped,version FROM week_meals WHERE day BETWEEN ? AND ? ORDER BY day,rowid'
  ).bind(start, end).all<Meal>()).results)
  if (request.method === 'GET') return list()
  const body = await readJson(request, 64000)
  const conflict = () => new HttpError(409, 'This plan changed. Refresh before continuing.')
  if (request.method === 'POST' && body.shop) {
    if (!Array.isArray(body.shop) || !body.shop.length || body.shop.length > 45) throw new HttpError(400, 'Select up to 45 meals.')
    const rows = await db.prepare(`SELECT m.id,m.version,m.scale,v.revision,v.content FROM week_meals m
      JOIN recipe_versions v ON v.recipe_id=m.recipe_id
      WHERE m.day BETWEEN ? AND ? AND m.shopped=0 AND v.revision=(SELECT MAX(revision) FROM recipe_versions WHERE recipe_id=m.recipe_id)`)
      .bind(start, end).all<{id:string; version:number; scale:string; revision:number; content:string}>()
    const statements = []
    const ids = new Set<string>()
    for (const item of body.shop) {
      const id = checkedId(item?.id)
      const row = rows.results.find(r => r.id === id)
      if (!row || ids.has(id) || row.version !== item.version || row.revision !== item.revision) throw conflict()
      ids.add(id)
      const ingredients: string[] = JSON.parse(row.content).ingredients
      const scale = parseScale(row.scale)!
      if (!Array.isArray(item.indices) || !item.indices.length || item.indices.length > ingredients.length ||
        item.indices.some((i: number) => !Number.isInteger(i) || !ingredients[i])) throw new HttpError(400, 'Select valid ingredients.')
      const lines = ingredients.flatMap((line, i) => item.indices.includes(i) ? [scaleLine(line, scale)] : [])
      // Conditional insert and completion run together, even when two devices submit concurrently.
      statements.push(db.prepare(`INSERT INTO grocery_items(id,line)
        SELECT ? || ':' || key,value FROM json_each(?) WHERE EXISTS
        (SELECT 1 FROM week_meals WHERE id=? AND version=? AND shopped=0)`)
        .bind(id, JSON.stringify(lines), id, row.version))
      statements.push(db.prepare('UPDATE week_meals SET shopped=1,version=version+1 WHERE id=? AND version=? AND shopped=0').bind(id, row.version))
    }
    const changes = await db.batch(statements)
    if (changes.some(r => !r.meta.changes)) throw conflict()
    return list()
  }
  const id = checkedId(body.id)
  if (request.method === 'DELETE') {
    const result = await db.prepare('DELETE FROM week_meals WHERE id=? AND version=?').bind(id, positiveInteger(body.version)).run()
    if (!result.meta.changes) throw conflict()
    return list()
  }
  const day = checkedDate(body.day)
  if (request.method === 'PATCH') {
    const result = await db.prepare('UPDATE week_meals SET day=?,version=version+1 WHERE id=? AND version=?')
      .bind(day, id, positiveInteger(body.version)).run()
    if (!result.meta.changes) throw conflict()
  } else {
    const scale = typeof body.scale === 'string' && parseScale(body.scale)
    if (!scale || day < start || day > end) throw new HttpError(400, 'Choose a day and a valid multiplier.')
    const recipe = checkedId(body.recipeId)
    const saved = await db.prepare('INSERT OR IGNORE INTO week_meals(id,day,recipe_id,scale) SELECT ?,?,id,? FROM recipes WHERE id=?')
      .bind(id, day, scaleText(scale), recipe).run()
    if (!saved.meta.changes) throw conflict()
  }
  return list()
}
