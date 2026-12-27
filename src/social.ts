export function socialLink(input:string) {
  try {
    const url=new URL(input.match(/https:\/\/[^\s<>"']+/i)?.[0] ?? '')
    if(url.username || url.password || url.port || !/^(?:(?:www|m)\.)?instagram\.com$|^(?:(?:www|m|vt|vm)\.)?tiktok\.com$/i.test(url.hostname)) return ''
    const instagram=url.hostname.endsWith('instagram.com')
    if(!(instagram ? /^\/(?:[\w.]+\/)?(?:reels?|p|tv|share(?:\/(?:reels?|p))?)\/[\w-]+\/?$/i :
      /^\/(?:@[\w.]+\/(?:video|photo)\/\d+|t\/[\w-]+|[A-Za-z0-9_-]{6,})\/?$/).test(url.pathname))return ''
    return url.origin+url.pathname
  }catch{return ''}
}

export function captionText(value:string){
  return value.slice(0,40000).replace(/^.{0,180}?(?:on Instagram|on TikTok|likes?, [\d,.KkM]+ comments?)[^\n]{0,140}?:\s*["“]?/i,'')
    .replace(/["”]\.?\s*$/,'').replace(/#[\p{L}\p{N}_]+/gu,'')
    .replace(/[ \t]+(ingredients?|directions?|instructions?|method|steps)\s*:/gi,'\n$1:\n')
    .replace(/[ \t]+[•▪●]\s*/g,'\n• ').trim().slice(0,40000)
}
