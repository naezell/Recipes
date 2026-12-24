declare const HTMLRewriter: new () => {on(selector:string, handler:{element(el:{getAttribute(name:string):string|null}):void}):{transform(response:Response):Response}}
import { captionText, socialLink } from '../src/social'
import { HttpError } from './http'

export async function socialCaption(html:string,url:string){
  const choices:string[]=[]
  // Collect only public metadata. Never evaluate embeds or request account credentials.
  await new HTMLRewriter().on('meta',{element(el){
    const key=el.getAttribute('property') || el.getAttribute('name')
    if(key && ['og:description','twitter:description','description'].includes(key.toLowerCase())){
      const text=el.getAttribute('content')
      if(text)choices.push(text)
    }
  }}).transform(new Response(html)).arrayBuffer()
  if(socialLink(url) && new URL(url).hostname.endsWith('tiktok.com') && url.includes('/video/')){
    try{
      const response=await fetch('https://www.tiktok.com/oembed?url='+encodeURIComponent(url),{redirect:'manual',signal:AbortSignal.timeout(4500)})
      if(response.ok){
        const data=await response.json() as {title?:string}
        if(typeof data.title==='string')choices.push(data.title)
      }
    }catch{/* The page may still have a usable caption. */}
  }
  const captions=choices.map(v=>captionText(v.replace(/&#(?:10|x0?a);/gi,'\n').replace(/&quot;/g,'"').replace(/&amp;/g,'&')))
    .filter(v=>/\b(?:ingredients?|instructions?|directions?|recipe|bake|whisk|simmer|tbsp|tsp|cups?|grams?|ounces?)\b|[½¼¾]|\d+\s*(?:g|ml)\b/i.test(v) && !/log in to|sign up to|private account/i.test(v))
  const best=captions.sort((a,b)=>b.length-a.length)[0]
  if(!best)throw new HttpError(422,'No public recipe caption was available. Paste the caption or scan screenshots.')
  return best
}
