import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localWorker,passphrase} from './local-worker.mjs'

test('public post images preserve order, require login and reject redirects and unrelated hosts',async t=>{
  const a='https://img.cdninstagram.com/a.jpg',b='https://media.fbcdn.net/b.jpg'
  const invalid='https://img.cdninstagram.com.example.com/photo'
  const data={carousel_media:[a,b,invalid,a].map(display_url=>({display_url}))}
  const {origin,runtime}=await localWorker({outboundService:async req=>{
    if(req.url===a)return new Response('image',{headers:{'Content-Type':'image/jpeg'}})
    if(req.url===b)return Response.redirect(invalid)
    return new Response('<meta property="og:image" content="'+a+'"><script type="application/json">'+JSON.stringify(data)+'</script>',{headers:{'Content-Type':'text/html'}})
  }})
  t.after(()=>runtime.dispose())
  let cookie=''
  const post=(path,body)=>runtime.dispatchFetch(origin+'/api/'+path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)})
  const image=url=>post('instagram-image',{url})
  assert.equal((await image(a)).status,401)
  cookie=(await post('session',{passphrase})).headers.get('set-cookie').split(';')[0]
  const result=await (await post('import-website',{url:'https://www.instagram.com/p/food/'})).json()
  assert.deepEqual(result.slides,[a,b])
  assert.equal((await image(a)).status,200)
  assert.equal((await image(invalid)).status,400)
  assert.equal((await image(b)).status,422)
})

test('short shares resolve to the matching public embed even if the ordinary post fails',async t=>{
  const images=['https://img.cdninstagram.com/dish.webp','https://img.fbcdn.net/card.webp']
  const {origin,runtime}=await localWorker({outboundService:async req=>{
    const path=new URL(req.url).pathname
    if(path==='/share/short')return Response.redirect('https://www.instagram.com/p/meal/?img_index=5')
    if(!path.endsWith('/embed/captioned/'))return new Response('',{status:503})
    const post={shortcode:'meal',edge_sidecar_to_children:{edges:[...images,images[0],'https://example.org/photo'].map(display_url=>({node:{display_url}}))}}
    const data={contextJSON:JSON.stringify({gql_data:{shortcode_media:post}})}
    return new Response('<script>init('+JSON.stringify(data)+')</script>',{headers:{'Content-Type':'text/html'}})
  }})
  t.after(()=>runtime.dispose())
  let cookie=''
  const post=(path,body)=>runtime.dispatchFetch(origin+'/api/'+path,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify(body)})
  cookie=(await post('session',{passphrase})).headers.get('set-cookie').split(';')[0]
  const result=await (await post('import-website',{url:'https://www.instagram.com/share/short'})).json()
  assert.deepEqual(result.slides,images)
  assert.equal((await post('import-website',{url:'https://www.instagram.com/p/other/'})).status,422)
})
