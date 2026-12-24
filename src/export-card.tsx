import { useEffect, useState } from 'react'
import { message } from './api'
import { openImage } from './photos'
import { holidays } from './holidays'
import type { RecipeDetail } from './recipe'
import { ErrorText } from './ui'

type Options = {recipe:RecipeDetail; notes:boolean; byline:string; photo:boolean; decorated:boolean; letter:boolean}

async function render({recipe,notes,byline,photo,decorated,letter}:Options) {
  const css=getComputedStyle(document.documentElement)
  const color=(key:string)=>css.getPropertyValue('--'+key).trim()
  const theme=document.documentElement.dataset.theme as keyof typeof holidays
  const holiday=decorated && holidays[theme]
  const ink = decorated && /^#[0-9a-f]{6}$/i.test(color('holiday-header')) ? color('holiday-header') :
    decorated && css.colorScheme!=='dark' ? color('primary') : '#47285e'
  const paper = decorated ? '#fff9ed' : '#fff'
  const canvas=document.createElement('canvas')
  const width=canvas.width=letter?1530:1200
  const height=canvas.height=letter?1980:1800
  const ctx=canvas.getContext('2d')!
  const pages:File[]=[]
  const margin=90
  const inner=width-2*margin
  let y=0
  function start() {
    ctx.fillStyle=paper
    ctx.fillRect(0,0,width,height)
    ctx.strokeStyle=ink
    ctx.lineWidth=5
    ctx.strokeRect(31,31,width-62,height-62)
    ctx.lineWidth=1
    ctx.strokeRect(43,43,width-86,height-86)
    ctx.fillStyle=ink
    ctx.font='bold 34px Georgia'
    ctx.textAlign='center'
    ctx.fillText('✦   '+(holiday || 'From the kitchen').toUpperCase()+'   ✦',width/2,106)
    ctx.textAlign='left'
    y=150
  }
  async function finish(){
    ctx.fillStyle=ink
    ctx.font='30px Georgia'
    ctx.textAlign='center'
    ctx.fillText('—  '+(pages.length+1)+'  —',width/2,height-72)
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(new Error('Unable to make this card.')),'image/jpeg',0.94))
    pages.push(new File([blob],'recipe-'+(pages.length+1)+'.jpg',{type:blob.type}))
    if(pages.length>45) throw new Error('This recipe is too long for cards. Choose a text copy instead.')
    start()
  }
  async function line(text:string,kind:'title'|'heading'|'body'|'small'='body'){
    const font={title:'bold 74px Georgia',heading:'bold 49px Georgia',body:'39px Georgia',small:'italic 36px Georgia'}[kind]
    const step={title:86,heading:63,body:52,small:46}[kind]
    ctx.font=font
    const write=async (str:string)=>{
      if(y+step+(kind==='heading'?54:0)>height-124) await finish()
      ctx.font=font
      ctx.fillStyle=kind==='body'?'#302624':ink
      ctx.fillText(str,margin,y+step*.79)
      y+=step
    }
    for(const paragraph of text.split('\n')){
      let part=''
      for(const word of paragraph.split(/\s+/)){
        if(part && ctx.measureText(part+' '+word).width>inner){await write(part);part=''}
        if(ctx.measureText(word).width>inner){
          for(const ch of word){
            if(ctx.measureText(part+ch).width>inner){await write(part);part=''}
            part+=ch
          }
        }else part+=(part?' ':'')+word
      }
      await write(part)
    }
  }
  start()
  await line(recipe.title,'title')
  const meta=[byline.trim(),recipe.yield,recipe.totalTime].filter(Boolean).join('  ·  ')
  if(meta) await line(meta,'small')
  if(holiday && !photo) {
    const url = color('scene').match(/url\(["']?([^"')]+)/)?.[1]
    if(url) {
      const image = await openImage(url)
      const [w,h]=color('scene-ratio').split('/').map(Number)
      const [left,top]=color('scene-position').split(/\s+/).map(parseFloat)
      const height=285
      const width=height*w/h
      if(y+height>canvas.height-160) await finish()
      ctx.drawImage(image,(image.width-w)*left/100,(image.height-h)*top/100,w,h,(canvas.width-width)/2,y+15,width,height)
      y+=height+20
    }
  }
  if(photo){
    const image=await openImage('/api/recipes/'+recipe.id+'/covers/1')
    const h=355
    const ratio=Math.max(image.width/inner,image.height/h)
    if(y+h>height-160) await finish()
    ctx.drawImage(image,(canvas.width-image.width/ratio)/2,y+20+(h-image.height/ratio)/2,image.width/ratio,image.height/ratio)
    y+=h+20
  }
  for(const [title,items] of [
    ['Ingredients',recipe.ingredients.map(x=>'•  '+x)],
    ['Directions',recipe.directions.map((x,i)=>(i+1)+'.  '+x)],
    ['Notes',notes&&recipe.notes?[recipe.notes]:[]],
  ] as const){
    if(!items.length) continue
    y+=22
    await line(title,'heading')
    for(const item of items){await line(item);y+=5}
  }
  await finish()
  canvas.width=0
  return pages
}

async function pdf(images:File[],letter:boolean){
  const { PDFDocument }=await import('pdf-lib')
  const doc=await PDFDocument.create()
  for(const file of images){
    const jpg=await doc.embedJpg(await file.arrayBuffer())
    const page=doc.addPage(letter?[612,792]:[288,432])
    page.drawImage(jpg,{x:0,y:0,...page.getSize()})
  }
  return new File([Uint8Array.from(await doc.save())],'recipe.pdf',{type:'application/pdf'})
}

export function CardExport({recipe,notes}:{recipe:RecipeDetail;notes:boolean}) {
  const [photo,setPhoto]=useState(false)
  const [byline,setByline]=useState('')
  const [decorated,setDecorated]=useState(true)
  const [format,setFormat]=useState('image')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [result,setResult]=useState<{images:File[];files:File[]}>()
  const [urls,setUrls]=useState<string[]>([])
  useEffect(()=>{
    const urls=result?.images.map(file=>URL.createObjectURL(file)) ?? []
    setUrls(urls)
    return ()=>urls.forEach(url=>URL.revokeObjectURL(url))
  },[result])
  async function create(){
    setBusy(true);setError('')
    try {
      const letter=format==='letter'
      const images=await render({recipe,notes,photo,byline,decorated,letter})
      setResult({images,files:format==='image'?images:[await pdf(images,letter)]})
    } catch(e){setError(message(e))}
    finally{setBusy(false)}
  }
  return <>
    <fieldset className="editor" disabled={busy} onChange={()=>setResult(undefined)}>
      <legend>Standalone recipe card</legend>
      <label>File format<select value={format} onChange={e=>setFormat(e.target.value)}>
        <option value="image">Image · JPEG</option><option value="card">4 × 6 inch PDF</option><option value="letter">Full page PDF · US Letter</option>
      </select></label>
      <label>Byline (optional)<input maxLength={80} value={byline} placeholder="Leave blank for no name" onChange={e=>setByline(e.target.value)}/></label>
      {!!recipe.coverCount && <label className="check"><input type="checkbox" checked={photo} onChange={e=>setPhoto(e.target.checked)}/>Include cover photo</label>}
      <label className="check"><input type="checkbox" checked={decorated} onChange={e=>setDecorated(e.target.checked)}/>Use current theme</label>
      <button type="button" onClick={create}>{busy?'Preparing…':'Preview card'}</button>
    </fieldset>
    <ErrorText>{error}</ErrorText>
    {result && <>
      {urls.map((url,i)=><img className="source-image" key={url} src={url} alt={'Recipe card page '+(i+1)}/>)}
      <div className="actions">
        {navigator.canShare?.({files:result.files}) && <button type="button" onClick={async()=>{
          try { await navigator.share({files:result.files}) } catch(e) { if(!(e instanceof Error && e.name==='AbortError'))setError('Download the file to share it instead.') }
        }}>Share card</button>}
        {result.files.map(file=><button type="button" key={file.name} className="secondary" onClick={()=>{
          const a=document.createElement('a')
          a.href=URL.createObjectURL(file);a.download=file.name;a.click()
          setTimeout(()=>URL.revokeObjectURL(a.href),30000)
        }}>Download {file.name}</button>)}
      </div>
    </>}
  </>
}
