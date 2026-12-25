import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localWorker,passphrase} from './local-worker.mjs'
import {createHash} from 'node:crypto'

test('private inbox, repeated shares, unsupported links and gift sign-in',async t=>{
  const {runtime,db}=await localWorker()
  t.after(()=>runtime.dispose())
  const origin='https://joyencore.com'
  let cookie=''
  function call(path,body,site=origin){
    return runtime.dispatchFetch(site+'/api/'+path,{method:body?'POST':'GET',headers:{cookie,origin:site,'content-type':'application/json'},body:JSON.stringify(body)})
  }
  assert.equal((await call('inbox')).status,401)
  for(const site of [origin,'https://recipe-box.vvgdg8b5dc.workers.dev']){
    const options=await (await call('access/login/start',{},site)).json()
    assert.equal(options.rpId,new URL(site).hostname)
  }
  const old='https://recipe-box.vvgdg8b5dc.workers.dev'
  const code='a'.repeat(64)
  await db.prepare('INSERT INTO gift_access(id,token_hash,expires) VALUES(?,?,?)').bind('christmas-2026',createHash('sha256').update(code).digest('hex'),Date.now()+60000).run()
  const opened=await call('access/open',{code},old)
  cookie=opened.headers.get('set-cookie').split(';')[0]
  assert.match((await (await call('dedication',undefined,old)).json()).message,/little carried away/)
  assert.equal((await call('access/open',{code},old)).status,410)
  cookie=''
  cookie=(await call('session',{passphrase})).headers.get('set-cookie').split(';')[0]
  for(const url of ['http://example.org','https://127.0.0.1/','https://joyencore.com/christmas','javascript:void(0)']){
    assert.equal((await call('inbox',{url})).status,400)
  }
  const url='https://www.instagram.com/reel/foo/'
  const first=await (await call('inbox',{url:url+'?igsh=abc'})).json()
  assert.ok(first.id)
  assert.equal((await (await call('inbox',{url})).json()).id,first.id)
  assert.equal((await call('recipes',{creationKey:first.id,recipe:{}})).status,400)
  assert.deepEqual((await (await call('inbox')).json()).map(row=>row.url),[url])
})
