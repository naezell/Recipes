import { test } from 'node:test'
import assert from 'node:assert/strict'
import {localWorker,passphrase} from './local-worker.mjs'
import {command} from '../src/voice.ts'
import {socialLink} from '../src/social.ts'

test('voice commands require explicit bounded timer requests',()=>{
  assert.equal(command('Next step.'),'next')
  assert.equal(command('repeat'),'repeat')
  assert.equal(command('start a timer'),'timer')
  assert.equal(command('Set a timer for twenty five minutes').seconds,1500)
  assert.equal(command('Start a 12-minute timer').seconds,720)
  for(const s of ['5 minutes','timer for 99 hours','set a 0 minute timer','do not go back','stop timers'])assert.equal(command(s),undefined)
})
test('public caption imports, tracking removal, TikTok and private fallback',async t=>{
  assert.equal(socialLink('https://www.instagram.com.example.net/p/test/'),'')
  const {origin,runtime}=await localWorker({outboundService:async req=>{
    const path=new URL(req.url).pathname
    if(path==='/share/short123') return Response.redirect('https://www.instagram.com/p/cake/?igsh=test')
    if(path==='/share/landing/') return new Response('<link rel="canonical" href="https://www.instagram.com/p/cake/">',{headers:{'Content-Type':'text/html'}})
    if(path==='/share/direct/') return new Response('<meta property="og:description" content="Pancakes&#10;Ingredients:&#10;1 cup milk">',{headers:{'Content-Type':'text/html'}})
    if(path==='/oembed')return Response.json({title:'Toast\nIngredients:\n2 slices bread\nDirections:\nToast bread.'})
    const caption=path==='/p/cake/'?'Anna on Instagram: &quot;Cake&#10;Ingredients:&#10;1 cup flour&#10;Directions:&#10;Mix well.&quot;':'Log in to Instagram'
    return new Response('<meta property="og:description" content="'+caption+'">',{headers:{'Content-Type':'text/html'}})
  }})
  t.after(()=>runtime.dispose())
  let cookie=''
  const post=(path,body)=>runtime.dispatchFetch(origin+'/api/'+path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)})
  cookie=(await post('session',{passphrase})).headers.get('set-cookie').split(';')[0]
  const result=await (await post('import-website',{url:'https://www.instagram.com/p/cake/?igsh=abc'})).json()
  assert.equal(result.sourceUrl,'https://www.instagram.com/p/cake/')
  assert.match(result.caption,/^Cake\nIngredients:\n1 cup flour/)
  assert.equal((await post('import-website',{url:'https://www.instagram.com/p/private/'})).status,422)
  for(const path of ['share/short123','share/landing/','share/reel/abc/','share/p/xyz/','share/direct/']){
    const url='https://www.instagram.com/'+path
    assert.equal(socialLink(url+'?igsh=abc'),url)
  }
  for(const path of ['share/short123','share/landing/','share/direct/']){
    const result=await (await post('import-website',{url:'https://www.instagram.com/'+path+'?igsh=test'})).json()
    assert.match(result.caption,path==='share/direct/'?/1 cup milk/:/1 cup flour/)
  }
  assert.equal(socialLink('https://www.instagram.com/share/invalid/path/'),'')
  const video=await (await post('import-website',{url:'https://www.tiktok.com/@chef/video/123456'})).json()
  assert.match(video.caption,/2 slices bread/)
})
