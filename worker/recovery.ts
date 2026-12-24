import type { D1Database } from '@cloudflare/workers-types'
import { HttpError, json } from './http'

const columns = 'id, creation_key, created_at, favorite, raw_text, source_url'
const pairs = [
  ['recipe_versions','deleted_versions','recipe_id, revision, content, saved_at'],
  ['source_photos','deleted_sources','recipe_id, page, image'],
  ['dish_covers','deleted_covers','recipe_id, slot, image'],
  ['cooking_log','deleted_history','id, recipe_id, revision, cooked_on, note, scale, photo'],
]

export function archive(db: D1Database, id: string, revision: number) {
  const ticket = crypto.randomUUID()
  return [
    db.prepare(`INSERT INTO deleted_recipes (ticket,expires,${columns})
      SELECT ?,unixepoch()+2592000,${columns} FROM recipes WHERE id=?
      AND (SELECT MAX(revision) FROM recipe_versions WHERE recipe_id=recipes.id)=?`).bind(ticket,id,revision),
    ...pairs.map(([live,trash,fields]) => db.prepare(`INSERT INTO ${trash} (${fields})
      SELECT ${fields} FROM ${live} WHERE recipe_id=(SELECT id FROM deleted_recipes WHERE ticket=?)`).bind(ticket)),
  ]
}

export async function recentlyDeleted(db: D1Database, ticket?: string, restore=false) {
  if (!ticket) {
    const rows = await db.prepare(`SELECT ticket,expires,
      (SELECT json_extract(content,'$.title') FROM deleted_versions WHERE recipe_id=d.id ORDER BY revision DESC LIMIT 1) title
      FROM deleted_recipes d WHERE expires>unixepoch() ORDER BY expires DESC`).all()
    return json(rows.results)
  }
  // A ticket identifies a single deletion, so an old tab cannot erase a later one.
  const expires = Date.now()/1000
  const filter = 'ticket=? AND expires>?'
  const result = await db.batch([
    ...(restore ? [
      db.prepare(`INSERT INTO recipes (${columns}) SELECT ${columns} FROM deleted_recipes WHERE ${filter}`).bind(ticket,expires),
      ...pairs.map(([live,trash,fields]) => db.prepare(`INSERT INTO ${live} (${fields})
        SELECT ${fields} FROM ${trash} WHERE recipe_id=(SELECT id FROM deleted_recipes WHERE ${filter})`).bind(ticket,expires)),
    ] : []),
    db.prepare(`DELETE FROM deleted_recipes WHERE ${filter}`).bind(ticket,expires),
  ])
  if (!result.at(-1)?.meta.changes) throw new HttpError(404,'That item has expired or was already removed.')
  return json({ restored: restore })
}
