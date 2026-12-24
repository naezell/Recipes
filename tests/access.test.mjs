import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash,randomBytes } from 'node:crypto'
import { localWorker, passphrase } from './local-worker.mjs'

test('gift expires, allows a single claim, and can be revoked',async t=>{
  const {db,runtime,origin}=await localWorker()
  t.after(()=>runtime.dispose())
  const code=randomBytes(32).toString('hex')
  await db.prepare("INSERT INTO gift_access(id,token_hash,expires) VALUES('christmas-2026',?,?)")
    .bind(createHash('sha256').update(code).digest('hex'),Date.now()-1).run()
  const call=(path,body,cookie='')=>runtime.dispatchFetch(origin+'/api/access/'+path,{
    method:body?'POST':'GET',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const open=()=>call('open',{code})
  assert.equal((await open()).status,410)
  await db.prepare('UPDATE gift_access SET expires=?').bind(Date.now()+60000).run()
  assert.equal((await call('open',{code:'0'.repeat(64)})).status,410)
  const results=await Promise.all([open(),open()])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,410])
  const cookie=results.find(r=>r.ok).headers.get('set-cookie').split(';')[0]
  assert.equal((await call('settings',undefined,cookie)).status,200)
  assert.equal((await call('revoke',{gift:true,passphrase:'wrong'},cookie)).status,403)
  assert.equal((await call('revoke',{gift:true,passphrase},cookie)).status,200)
  assert.notEqual((await call('settings',undefined,cookie)).status,200)
  assert.equal((await open()).status,410)
})
