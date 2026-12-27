import { slidesFromPage, embeddedPost, instagramHeaders } from './carousel'
import { socialCaption, instagramPost } from './social'
import { socialLink } from '../src/social'
import type { D1Database } from '@cloudflare/workers-types'
import { parse } from 'tldts'
import { parseRecipePage } from '../src/web-recipe'
import { rateLimit } from './auth'
import { boundedString, HttpError, json, readJson } from './http'

export function recipeSource(value: unknown) {
  const raw = boundedString(value, 1500, 'Recipe URL')
  if (!raw) return ''
  let url: URL
  try { url = new URL(raw) } catch { throw new HttpError(400, 'Enter a full HTTPS recipe link.') }
  const domain = parse(url.hostname)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !domain.isIcann ||
      domain.isIp || !domain.domain || url.hostname.endsWith('.')) {
    throw new HttpError(400, 'Use an HTTPS link on a public recipe website.')
  }
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(?:fbclid|gclid|igshid|mc_cid|mc_eid)$/i.test(key)) url.searchParams.delete(key)
  }
  if (url.href.length > 1500) throw new HttpError(400, 'The recipe link is too long.')
  return url.href
}

async function recipeHtml(url: string, ownOrigin: string, onPost?:(url:string)=>void) {
  const social = socialLink(url)
  const signal = AbortSignal.timeout(10_000)
  for (let hop = 0; hop < 4; hop++) {
    if (new URL(url).origin === ownOrigin) throw new HttpError(400, 'Choose a recipe website outside Abby’s Recipes.')
    if(social && instagramCode(url))onPost?.(url)
    const response = await fetch(url, {
      headers: { Accept: 'text/html,application/xhtml+xml',
        ...(new URL(url).hostname.endsWith('.instagram.com') || new URL(url).hostname==='instagram.com' ? instagramHeaders : {}) }, redirect: 'manual', signal,
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const next = response.headers.get('Location')
      await response.body?.cancel()
      if (!next || !onPost) break
      url = recipeSource(new URL(next, url).href)
      if(social && !socialLink(url)) break
      if(social) url=socialLink(url)
      continue
    }
    if (!response.ok || !response.body || !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('Content-Type') ?? '')) {
      await response.body?.cancel()
      break
    }
    const limit = 2_000_000
    const decoder = new TextDecoder()
    const reader = response.body.getReader()
    let html = ''
    let bytes = 0
    try {
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        bytes += value.length
        if (bytes > limit) {
          await reader.cancel()
          throw new HttpError(422, 'This page is too large to import. Paste the recipe text instead.')
        }
        html += decoder.decode(value, { stream: true })
      }
      return { html: html + decoder.decode(), url }
    } finally { reader.releaseLock() }
  }
  throw new HttpError(422, 'This site did not provide a readable recipe page. Paste the recipe text instead.')
}

function instagramCode(url:string){
  const page=new URL(url)
  if(!socialLink(url) || !page.hostname.endsWith('instagram.com') || page.pathname.startsWith('/share/'))return ''
  return page.pathname.match(/^\/(?:[\w.]+\/)?(?:p|reels?|tv)\/([\w-]+)\/?$/)?.[1] ?? ''
}

export async function importWebsite(request: Request, db: D1Database) {
  const body = await readJson(request, 4500)
  const url = recipeSource(typeof body.url==='string' && socialLink(body.url) || body.url)
  if (!url) throw new HttpError(400, 'Paste a recipe link.')
  await rateLimit(db, 'recipe-website-import', 30, 60_000)
  let result: { html: string; url: string }
  let resolved=''
  const remember=(post:string)=>{resolved=post}
  try { result = await recipeHtml(url, new URL(request.url).origin,remember) }
  catch (error) {
    if(resolved)result={url:resolved,html:''}
    else if(socialLink(url) && new URL(url).hostname.endsWith('tiktok.com') && url.includes('/video/')){
      result={url,html:''}
    }else{
      if (error instanceof HttpError) throw error
      throw new HttpError(422, 'This recipe website did not respond. Paste the recipe text instead.')
    }
  }
  const instagram = socialLink(result.url) && new URL(result.url).hostname.endsWith('instagram.com')
  let slides=instagram ? await slidesFromPage(result.html) : []
  let recipe=parseRecipePage(result.html)
  let caption:string|undefined
  if(!recipe && socialLink(result.url)){
    caption=await socialCaption(result.html,result.url).catch(()=>undefined)
    if(instagram && slides.length<2){
      const post=await instagramPost(result.html,result.url)
      if(post){
        try{
          const next=await recipeHtml(post,new URL(request.url).origin,remember)
          if(new URL(next.url).hostname.endsWith('instagram.com')){
            const more=await slidesFromPage(next.html)
            if(more.length>slides.length)slides=more
            recipe=parseRecipePage(next.html)
            caption=caption || await socialCaption(next.html,next.url).catch(()=>undefined)
            result=next
          }
        }catch{ /* Preserve usable landing-page content. */ }
      }
    }
  }
  if(instagram && !recipe && slides.length<2 && resolved){
    const code=instagramCode(resolved)
    try{
      const embed=await recipeHtml('https://www.instagram.com/p/'+code+'/embed/captioned/',new URL(request.url).origin)
      const media=embeddedPost(embed.html,code)
      if(media && media.slides.length>slides.length)slides=media.slides
      if(media?.caption)caption=media.caption
    }catch{ /* Keep the ordinary page if embedding is unavailable. */ }
  }
  if(!recipe && !caption && !slides.length)throw new HttpError(422,'No structured recipe was found. Paste the recipe text or scan a screenshot.')
  const duplicate = await db.prepare(`SELECT id FROM recipes WHERE source_url IN (?, ?) ORDER BY created_at LIMIT 1`)
    .bind(url, result.url).first<string>('id')
  return json({ recipe, caption, slides, sourceUrl: result.url, duplicate })
}
