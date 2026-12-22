import type { D1Database } from '@cloudflare/workers-types'
import { checkedId } from './household'
import { readJson, boundedString, json, HttpError } from './http'

export async function pantryApi(request:Request,db:D1Database){
  if(request.method!=='GET'){
    const body=await readJson(request,6000)
    if(request.method==='POST'){
      const list=boundedString(body.items,2000,'Ingredients').split(/[,\n]/).map(s=>s.trim()).filter(Boolean)
      if(!list.length||list.length>50||list.some(s=>s.length>100))throw new HttpError(400,'Add up to 50 short ingredient names.')
      await db.batch(list.map(s=>db.prepare('INSERT OR IGNORE INTO pantry(id,item) VALUES(?,?)').bind(crypto.randomUUID(),s)))
    }else{
      const id=checkedId(body.id)
      if(request.method==='DELETE')await db.prepare('DELETE FROM pantry WHERE id=?').bind(id).run()
      else{
        if(typeof body.first!=='boolean')throw new HttpError(400,'Select a priority.')
        await db.prepare('UPDATE pantry SET use_first=? WHERE id=?').bind(Number(body.first),id).run()
      }
    }
  }
  return json((await db.prepare('SELECT id,item,use_first AS urgent FROM pantry ORDER BY use_first DESC,item').all()).results)
}
