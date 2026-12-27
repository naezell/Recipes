declare const HTMLRewriter: new()=>Rewriter
type Rewriter={on(selector:string,handler:{element(el:{getAttribute(key:string):string|null;onEndTag(cb:()=>void):void}):void;text?(chunk:{text:string}):void}):Rewriter; transform(response:Response):Response}
import type { D1Database } from '@cloudflare/workers-types'
import { rateLimit } from './auth'
import { HttpError, readJson, privateHeaders } from './http'

export const instagramHeaders={
  'User-Agent':'Mozilla/5.0 (compatible; JoyEncore/1.0; +https://joyencore.com)',
  'Accept-Language':'en-US,en;q=0.9',
}

function imageURL(raw:unknown){
  if(typeof raw!=='string' || raw.length>4096)return ''
  try{
    const url=new URL(raw.replace(/&amp;/g,'&'))
    if(url.protocol!=='https:' || url.port || url.username || url.password ||
      !/\.(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname))return ''
    return url.href
  }catch{return ''}
}

// Use public post metadata only. Skip profile images, comments and suggested posts.
export async function slidesFromPage(html:string){
  const meta:string[]=[], structured:string[]=[], scripts:string[]=[]
  let script=''
  const add=(list:string[],v:unknown)=>{
    const link=imageURL(v)
    if(link && list.length<20 && !list.some(old=>new URL(old).pathname===new URL(link).pathname))list.push(link)
  }
  await new HTMLRewriter().on('meta[property="og:image"]',{element(el){add(meta,el.getAttribute('content'))}})
    .on('script[type="application/ld+json"],script[type="application/json"]',{
      element(el){script='';el.onEndTag(()=>{if(script)scripts.push(script)})},
      text(t){script+=t.text}
    }).transform(new Response(html)).arrayBuffer()
  for(const source of scripts){
    try{
      const data=JSON.parse(source)
      const post=data?.graphql?.shortcode_media ?? data?.data?.xdt_shortcode_media ?? data?.items?.[0] ?? data
      const nodes=post?.edge_sidecar_to_children?.edges ?? post?.carousel_media
      if(Array.isArray(nodes)){
        for(const item of nodes.slice(0,20)){
          const node=item?.node ?? item
          if(!node?.is_video && node?.media_type!==2)add(structured,node?.display_url ?? node?.image_versions2?.candidates?.[0]?.url)
        }
      }else if(Array.isArray(post?.image)){
        for(const item of post.image.slice(0,20))add(structured,item?.contentUrl ?? item?.url ?? item)
      }
      if(structured.length>1)break
    }catch{ /* Unrelated or malformed metadata */ }
  }
  return structured.length>=meta.length?structured:meta
}

export async function slideImage(request:Request,db:D1Database){
  const url=imageURL((await readJson(request,6000)).url)
  if(!url)throw new HttpError(400,'Unsupported photo address.')
  await rateLimit(db,'instagram-images',80,60000)
  const res=await fetch(url,{headers:instagramHeaders,redirect:'manual',signal:AbortSignal.timeout(12000)})
  const type=res.headers.get('content-type')?.split(';')[0] ?? ''
  const max=6000000
  if(!res.ok || !res.body || !/^image\/(jpeg|png|webp)$/.test(type) || Number(res.headers.get('content-length'))>max){
    await res.body?.cancel()
    throw new HttpError(422,'Photo unavailable. Choose a screenshot instead.')
  }
  const reader=res.body.getReader()
  let size=0
  const parts:BlobPart[]=[]
  for(;;){
    const chunk=await reader.read()
    if(chunk.done)break
    size+=chunk.value.byteLength
    if(size>max){await reader.cancel();throw new HttpError(413,'Photo too large.')}
    parts.push(chunk.value)
  }
  return new Response(new Blob(parts,{type}),{headers:{...privateHeaders,'Content-Type':type}})
}

// Instagram's public embed carries the carousel in a JSON string inside
// initialization code. Decode that one value only, never execute page scripts.
export function embeddedPost(html:string,code:string){
  const marker=/"contextJSON"\s*:\s*"/g
  for(let match; (match=marker.exec(html));){
    const start=marker.lastIndex-1
    let end=start+1
    for(;end<html.length;end++){
      if(html[end]==='\\')end++
      else if(html[end]==='"')break
    }
    marker.lastIndex=end+1
    try{
      const data=JSON.parse(JSON.parse(html.slice(start,end+1)))
      const post=data?.gql_data?.shortcode_media
      if(!post || post.shortcode!==code || data.context?.copyright_blocked || post.owner?.is_private)continue
      const slides:string[]=[]
      const edges=post.edge_sidecar_to_children?.edges
      if(Array.isArray(edges)){
        for(const edge of edges.slice(0,20)){
          const node=edge?.node
          const url=imageURL(node?.display_url)
          if(url && !node.is_video && !slides.includes(url))slides.push(url)
        }
      }
      const raw=post.edge_media_to_caption?.edges?.[0]?.node?.text
      const caption=typeof raw==='string' && /\b(ingredients?|instructions?|directions?|tbsp|tsp|cups?|grams?|ounces?)\b/i.test(raw)?raw.slice(0,40000):undefined
      return {slides,caption}
    }catch{ /* Ignore unrelated page data. */ }
  }
}
