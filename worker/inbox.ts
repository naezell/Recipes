import type { D1Database } from '@cloudflare/workers-types'
import { socialLink } from '../src/social'
import { rateLimit } from './auth'
import { HttpError, json, readJson } from './http'
import { recipeSource } from './web-import'

export async function inbox(request:Request, db:D1Database, id?:string) {
  if (request.method==='GET') {
    return json((await db.prepare('SELECT id,url,added FROM recipe_inbox ORDER BY added DESC').all()).results)
  }
  if (id && request.method==='DELETE') {
    await db.prepare('DELETE FROM recipe_inbox WHERE id=?').bind(id).run()
    return json({removed:true})
  }
  if (request.method!=='POST' || id) throw new HttpError(405,'Unsupported inbox action.')
  const body=await readJson(request,4500)
  const raw=recipeSource(body.url)
  if(!raw || new URL(raw).origin===new URL(request.url).origin)
    throw new HttpError(400,'Share a public recipe link from another site.')
  const url=socialLink(raw) || raw
  await rateLimit(db,'recipe-inbox',60,60000)
  const existing=await db.prepare('SELECT id FROM recipes WHERE source_url=? LIMIT 1').bind(url).first<string>('id')
  if(existing) return json({duplicate:existing})
  const candidate=crypto.randomUUID()
  const [,result]=await db.batch<{id:string}>([
    db.prepare('INSERT INTO recipe_inbox(id,url,added) VALUES(?,?,?) ON CONFLICT(url) DO NOTHING')
      .bind(candidate,url,Date.now()),
    db.prepare('SELECT id FROM recipe_inbox WHERE url=?').bind(url)
  ])
  const saved=result.results[0].id
  return json({id:saved,alreadyQueued:saved!==candidate})
}
