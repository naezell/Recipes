import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {api,message} from './api'
import {prepareSlide,enlarge,readCard} from './slide-reader'
import {blankRecipe} from './recipe'
import {ErrorText} from './ui'

async function download(url:string){
  const response=await fetch('/api/instagram-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})})
  if(!response.ok)throw Error('Image unavailable')
  const blob=await response.blob()
  return new File([blob],'post',{type:blob.type})
}

function draft(photo:string,raw:string){
  const {recipe,card}=readCard(raw)
  return {photo,raw,card,selected:card,checked:false,cover:-1,key:crypto.randomUUID(),saved:'',
    title:recipe.title,ingredients:recipe.ingredients.join('\n'),directions:recipe.directions.join('\n'),
    notes:recipe.notes,totalTime:recipe.totalTime,yield:recipe.yield}
}
type Slide=ReturnType<typeof draft>
type Props={slides:string[];url:string;disabled:boolean}
export function CarouselButton(props:Props){
  const [open,setOpen]=useState(false)
  useEffect(()=>{if(props.slides.length>1)setOpen(true)},[props.slides])
  return <>
    <button type="button" className="secondary" disabled={props.disabled} onClick={()=>setOpen(true)}>
      {props.slides.length>1?'Review '+props.slides.length+' post images':'Import recipe screenshots'}
    </button>
    {open && createPortal(<Carousel {...props} close={()=>setOpen(false)}/>,document.body)}
  </>
}

function Carousel({slides,url,close}:Props & {close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [items,setItems]=useState<Slide[]>([])
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState('')
  const [error,setError]=useState('')
  const [warning,setWarning]=useState('')
  const [original,setOriginal]=useState(false)
  const [active,setActive]=useState(0)
  const [titles,setTitles]=useState<string[]>([])
  const [saving,setSaving]=useState(false)
  const normalize=(s:string)=>s.toLowerCase().trim().replace(/\s+/g,' ')
  const selected=items.filter(x=>x.selected&&!x.saved)
  const saved=items.filter(x=>x.saved)
  const current=items[active]
  function dismiss(){
    if(saving)return
    if((busy||selected.length) && !confirm('Close and discard unsaved scans? Recipes already saved will stay in your cookbook.'))return
    close()
  }
  const abort=useRef(false)
  useEffect(()=>{
    dialog.current?.showModal()
    void api<{title:string}[]>('/recipes').then(list=>setTitles(list.map(r=>normalize(r.title)))).catch(()=>setWarning('Could not check existing titles. Check for duplicates before saving.'))
    if(slides.length>1)void scan(slides)
    return ()=>{abort.current=true}
  },[])
  function change(i:number,values:Partial<Slide>){
    setItems(rows=>rows.map((x,index)=>i===index?{...x,checked:false,...values}:x))
  }
  async function scan(input:(File|string)[]){
    if(!input.length||busy)return
    if(input.length>20){setError('Select up to 20 images at once.');return}
    if(items.length && selected.length && !confirm('Replace unsaved scans with this selection?'))return
    setBusy(true);setProgress('Preparing images…');setError('');setWarning('')
    const photos:string[]=[]
    const missing:number[]=[]
    try{
      for(const [i,source] of input.entries()){
        if(abort.current)return
        setProgress('Opening image '+(i+1)+' of '+input.length)
        try{
          const file=typeof source==='string'?await download(source):source
          photos.push(await prepareSlide(file,original))
        }catch{missing.push(i+1)}
      }
      if(!photos.length)throw Error('No readable images. Try selecting screenshots from Photos.')
      const raw=photos.map(()=> '')
      try{
        const {scanPrinted}=await import('./printed-ocr')
        await scanPrinted(photos,setProgress,(i,text)=>{raw[i]=text},async photo=>{
          if(abort.current)throw Error('Stopped')
          return enlarge(photo)
        })
      }catch{if(abort.current)return;setError('Some text could not be read. Select the card and enter missing details by hand.')}
      const rows=photos.map((photo,i)=>draft(photo,raw[i]))
      for(const [i,row] of rows.entries()){
        if(!row.card || !i || rows[i-1].card || missing.length)continue
        // Prefer the preceding photo in an alternating dish/card carousel.
        row.cover=i-1
      }
      const count=rows.filter(x=>x.card).length
      setItems(rows);setActive(Math.max(0,rows.findIndex(x=>x.card)))
      if(missing.length)setWarning('Unavailable images: '+missing.join(', ')+'. You can try again with screenshots.')
      setProgress(count?count+' possible recipe'+(count===1?'':'s')+' found. Check each card and its suggested cover.':'No complete card detected. Select any image below to enter its recipe.')
    }catch(e){setProgress('');setError(message(e))}
    finally{setBusy(false)}
  }
  async function save(){
    if(busy||!selected.length||selected.some(x=>!x.checked))return
    setSaving(true);setBusy(true);setError('')
    try{
      for(const [i,x] of selected.entries()){
        setProgress('Saving '+(i+1)+' of '+selected.length)
        const lines=(s:string)=>s.split('\n').map(v=>v.trim()).filter(Boolean)
        const recipe={...blankRecipe,title:x.title,ingredients:lines(x.ingredients),directions:lines(x.directions),notes:x.notes,totalTime:x.totalTime,yield:x.yield}
        const result=await api<{id:string}>('/recipes','POST',{recipe,photos:[x.photo],covers:x.cover<0?[]:[items[x.cover].photo],
          rawText:x.raw,creationKey:x.key,sourceUrl:url,fromCarousel:true})
        change(items.indexOf(x),{saved:result.id,selected:false})
        setTitles(old=>[...old,normalize(x.title)])
      }
      setProgress('Saved to your cookbook. You can close this window now.' + (url?' Any saved Inbox link remains available for other cards.':''))
    }catch(e){setError(message(e));setProgress('Unfinished recipes are still selected. Retry without closing this screen.')}
    finally{setSaving(false);setBusy(false);dialog.current?.scrollTo(0,0)}
  }
  const fields=['title','yield','totalTime','ingredients','directions','notes'] as const
  const labels=['Title','Yield','Total time','Ingredients','Directions','Notes']
  return <dialog ref={dialog} className="slide-reader" aria-label="Recipe slides" onChange={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();dismiss()}}>
    <div className="dialog-heading"><h2>Recipe slides</h2><button type="button" disabled={saving} className="quiet" onClick={dismiss}>Close</button></div>
    {slides.length>1 && <p>These images came from the public post. Review each recipe and its photo before saving.</p>}
    <details open={slides.length<2}><summary>Choose screenshots from Photos</summary>
    <p>Choose dish photos and recipe cards together in post order. Each recipe needs one card. Review the text before saving.</p>
    <label>Choose screenshots<input type="file" multiple accept="image/*" disabled={busy} onChange={e=>{void scan(Array.from(e.target.files??[]));e.target.value=''}}/></label>
    <label className="check"><input type="checkbox" disabled={busy} checked={original} onChange={e=>setOriginal(e.target.checked)}/>Keep full screenshots on next scan</label>
    {slides.length===1 && <button type="button" disabled={busy} className="secondary" onClick={()=>void scan(slides)}>Try the one public image</button>}
    {slides.length>0 && <p>Instagram may only show part of the post. If images are missing, choose screenshots instead.</p>}
    </details>
    <p role="status">{progress}</p>
    {warning && <p>{warning}</p>}
    <ErrorText>{error}</ErrorText>
    {saved.map(x=><p key={x.key}>Saved · <a href={'/recipes/'+x.saved} target="_blank" rel="noreferrer">{x.title}</a></p>)}
    {current && !busy && <>
      <div className="slide-grid">{items.map((x,i)=><button type="button" key={x.key} className="secondary" aria-pressed={active===i}
        onClick={()=>setActive(i)}><img alt="" src={x.photo}/>{i+1} · {x.saved?'Saved':x.checked?'Ready':x.selected?'Review':'Photo'}</button>)}</div>
      <label className="check"><input type="checkbox" disabled={!!current.saved} checked={current.selected}
        onChange={e=>change(active,{selected:e.target.checked})}/>Import slide {active+1} as a recipe</label>
      <a href={current.photo} onClick={e=>{e.preventDefault();e.currentTarget.classList.toggle('zoom')}} aria-label="Enlarge original"><img className="slide-card" src={current.photo} alt="Selected slide"/></a>
      {current.selected && <div className="editor">
        <label>Dish photo<select value={current.cover} onChange={e=>change(active,{cover:Number(e.target.value)})}>
          <option value={-1}>No cover</option>
          {items.map((x,i)=>i!==active && <option key={x.key} value={i}>Slide {i+1}</option>)}
        </select></label>
        {current.cover>=0 && <img className="slide-cover" src={items[current.cover].photo} alt="Suggested dish photo"/>}
        {fields.map((field,i)=><label key={field}>{labels[i]}{i<3?
          <input value={current[field]} onChange={e=>change(active,{[field]:e.target.value})}/>:
          <textarea rows={field==='notes'?2:7} value={current[field]} onChange={e=>change(active,{[field]:e.target.value})}/>}</label>)}
        {/\b\d{2,}\/[2348]\b/.test(current.ingredients) && <p role="alert">Check the fractions against the card. A missing space can turn 1 1/2 into 11/2.</p>}
        {current.raw && <details><summary>Original scan text</summary><pre>{current.raw}</pre></details>}
        {(titles.includes(normalize(current.title))||selected.some(x=>x!==current && normalize(x.title)===normalize(current.title))) &&
          <p role="alert">A recipe has the same title. Check for duplicates.</p>}
        <label className="check"><input type="checkbox" checked={current.checked} disabled={!current.title.trim()||!current.ingredients.trim()||!current.directions.trim()}
          onChange={e=>change(active,{checked:e.target.checked})}/>I checked the title, quantities, steps and photo.</label>
        {!current.checked && <small>Fill in the title, ingredients and directions to confirm this card.</small>}
      </div>}
      <div className="actions slide-actions">
        {selected.some(x=>!x.checked&&x!==current) && <button type="button" className="secondary"
          onClick={()=>{setActive(items.findIndex(x=>x.selected&&!x.checked&&x!==current));dialog.current?.scrollTo(0,0)}}>Next card</button>}
        <button type="button" disabled={!selected.length||selected.some(x=>!x.checked)} onClick={()=>void save()}>Save selected ({selected.length})</button>
      </div>
    </>}
  </dialog>
}
