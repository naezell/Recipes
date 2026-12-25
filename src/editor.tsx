import { readDraft, writeDraft } from './drafts'
import { useState, useEffect, useRef, type FormEvent } from 'react'
import { api, ApiError, message } from './api'
import { preparePhoto } from './photos'
import { blankRecipe, FIELD_LIMITS, type RecipeDetail, type RecipeFields } from './recipe'
import { ImportPanel, type ImportDraft } from './import-panel'
import { FlagButton } from './reports'
import { ErrorText, RecipeContent, useData } from './ui'

type EditFields = Omit<RecipeFields, 'ingredients' | 'directions' | 'tags'> & {
  ingredients: string
  directions: string
  tags: string
}
const toDraft = (recipe: RecipeFields): EditFields => ({
  title: recipe.title, category: recipe.category, yield: recipe.yield, totalTime: recipe.totalTime, notes: recipe.notes,
  ingredients: recipe.ingredients.join('\n'), directions: recipe.directions.join('\n'), tags: recipe.tags.join(', '),
})
const lines = (value: string, separator: string) => value.split(separator).map(line => line.trim()).filter(Boolean)

type InboxLink = {id:string;url:string}
export function EditorPage({ id, inbox }: { id?: string; inbox?:InboxLink }) {
  return inbox ? <Editor inbox={inbox}/> : id ? <ExistingEditor id={id} /> : new URLSearchParams(location.search).get('batch') === '1' ? <BatchEditor /> : <Editor />
}
function ExistingEditor({ id }: { id: string }) {
  const { data, error } = useData<RecipeDetail>(`/recipes/${id}`)
  if (error) return <ErrorText>{error}</ErrorText>
  return data ? <Editor initial={data} /> : <p role="status">Opening recipe…</p>
}

function Editor({ initial, pages = [], onSaved, inbox }: { inbox?:InboxLink; initial?: RecipeDetail; pages?: string[]; onSaved?: (id: string) => void }) {
  const [draft, setDraft] = useState(() => toDraft(initial ?? blankRecipe))
  const [base, setBase] = useState(initial?.revision)
  const [creationKey,setCreationKey] = useState<string>(() => inbox?.id ?? crypto.randomUUID())
  const [conflict, setConflict] = useState<RecipeDetail>()
  const [busy, setBusy] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [error, setError] = useState('')
  const [source, setSource] = useState<ImportDraft>({ photos: pages, rawText: '' })
  const [reviewNeeded, setReviewNeeded] = useState(pages.length > 0)
  const [reviewed, setReviewed] = useState(false)
  const startWithScan = pages.length > 0 || new URLSearchParams(location.search).get('scan') === '1'
  const recipeUrl = initial ? `/recipes/${initial.id}` : inbox ? '/inbox' : '/'

  const [covers,setCovers] = useState<string[]>()
  const [working,setWorking] = useState(false)
  const [draftStatus,setDraftStatus] = useState('')
  const draftKey = initial?.id ?? inbox?.id ?? (onSaved ? 'batch' : 'new')
  const [resumed,setResumed]=useState(false)
  const dirty = useRef(pages.length > 0)
  const [ready,setReady] = useState(false)
  const snapshot={draft,base,creationKey,source,reviewNeeded,covers}
  const [pending,setPending]=useState<typeof snapshot>()
  useEffect(()=>{
    let active=true
    readDraft<typeof snapshot>(draftKey).then(value=>{
      if(active && value) setPending(value)
    }).catch(()=>setDraftStatus('Draft storage is unavailable on this device.')).finally(()=>{if(active)setReady(true)})
    return ()=>{active=false}
  },[draftKey])
  useEffect(()=>{
    if (!ready || pending || !dirty.current) return
    const timer=setTimeout(()=>{if(!dirty.current)return; void writeDraft(draftKey,{draft,base,creationKey,source,reviewNeeded,covers})
      .then(()=>setDraftStatus('Draft saved on this device.')).catch(()=>setDraftStatus('Draft could not be saved. Keep this page open.'))},180)
    function flush() { if(dirty.current) void writeDraft(draftKey,{draft,base,creationKey,source,reviewNeeded,covers}).catch(()=>{}) }
    window.addEventListener('pagehide',flush)
    document.addEventListener('visibilitychange',flush)
    return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',flush);document.removeEventListener('visibilitychange',flush)}
  },[ready,pending,draft,base,creationKey,source,reviewNeeded,covers,draftKey])
  async function clearDraft(){
    dirty.current=false
    try { await writeDraft(draftKey) } catch { /* browser storage unavailable */ }
  }
  async function loadCovers(){
    if(covers) return covers
    return Promise.all(Array.from({length:initial?.coverCount ?? 0},async (_,i)=>{
      const res=await fetch('/api'+recipeUrl+'/covers/'+(i+1),{cache:'no-store'})
      if(!res.ok) throw new Error('Could not load a dish photo. Retry before changing photos.')
      const blob=await res.blob()
      return new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result))
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob)
      })
    }))
  }
  async function photos(update:(list:string[])=>Promise<string[]>){
    setError(''); setWorking(true)
    try {
      const result=await update(await loadCovers())
      if(result.length>4) throw new Error('Choose up to four dish photos.')
      dirty.current=true
      setCovers(result)
    } catch(e){setError(message(e))}
    finally{setWorking(false)}
  }
  const visible=covers ?? Array.from({length:initial?.coverCount ?? 0},(_,i)=>'/api'+recipeUrl+'/covers/'+(i+1))
  function change(field: keyof EditFields, value: string) {
    setReviewed(false)
    dirty.current=true
    setDraft(current => ({ ...current, [field]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working || busy || importBusy || conflict || (reviewNeeded && !reviewed)) return
    setBusy(true)
    setError('')
    const recipe: RecipeFields = {
      ...draft, ingredients: lines(draft.ingredients, '\n'), directions: lines(draft.directions, '\n'), tags: lines(draft.tags, ','),
    }
    try {
      if (initial) {
        await api(`/recipes/${initial.id}/versions`, 'POST', { recipe, baseRevision: base, covers })
        await clearDraft()
        location.assign(recipeUrl)
      } else {
        const result = await api<{ id: string }>('/recipes', 'POST', { creationKey, recipe, ...source, sourceUrl: source.sourceUrl || inbox?.url, covers })
        await clearDraft()
        if (onSaved) onSaved(result.id)
        else location.assign(`/recipes/${result.id}`)
      }
    } catch (error) {
      setError(message(error))
      if (initial && error instanceof ApiError && error.status === 409) {
        try { setConflict(await api<RecipeDetail>(`/recipes/${initial.id}`)) }
        catch (refreshError) { setError(`${message(error)} ${message(refreshError)}`) }
      }
    } finally { setBusy(false) }
  }

  if(!ready) return <p>Opening editor…</p>
  if(pending) return <section className="panel">
    <h2>Resume your draft?</h2><p>{pending.draft.title || 'Untitled recipe'} · Saved on this device</p>
    <div className="actions">
      <button onClick={()=>{
        dirty.current=true
        setResumed(true);setDraft(pending.draft);setBase(pending.base);setCreationKey(pending.creationKey)
        setCovers(pending.covers);setSource(pending.source);setReviewNeeded(pending.reviewNeeded);setPending(undefined)
      }}>Resume draft</button>
      <button className="quiet" onClick={async()=>{if(confirm('Discard this unfinished recipe?')){await clearDraft();setPending(undefined)}}}>Discard draft</button>
    </div>
  </section>
  return <>
    <h1>{initial ? 'Edit recipe' : 'Add recipe'}</h1>
    {draftStatus && <small>{draftStatus}</small>}
    <form className="editor" onSubmit={submit} onChange={()=>{dirty.current=true}}>
      <details className="panel" open={visible.length>0 || undefined}>
        <summary>Dish photos · {visible.length}/4</summary>
        <p>The first photo is your cover. Original recipe cards stay separate.</p>
        <div className="gallery">{visible.map((src,i)=><div key={i}>
          <img src={src} alt={'Dish '+(i+1)}/>
          {i===0 ? <strong>Cover</strong> : <button type="button" disabled={busy||working} onClick={()=>photos(async list=>[list[i],...list.filter((_,n)=>n!==i)])}>Make cover</button>}
          <button type="button" className="quiet" disabled={busy||working} onClick={()=>photos(async list=>list.filter((_,n)=>n!==i))}>Remove photo</button>
        </div>)}</div>
        <label>Add dish photos<input type="file" accept="image/*" multiple disabled={busy||working||visible.length>=4} onChange={e=>{
          const files=Array.from(e.target.files??[])
          e.target.value=''
          if(files.length) void photos(async list=>{
            if(list.length+files.length>4) throw new Error('Choose up to four dish photos.')
            const result=[...list]
            for(const file of files)result.push(await preparePhoto(file))
            return result
          })
        }}/></label>
      </details>
      {!initial && <ImportPanel incoming={resumed ? undefined : inbox?.url} value={source} locked={busy} onChange={value=>{dirty.current=true;setSource(value)}} onBusy={setImportBusy} startWithScan={startWithScan}
        onReview={needed => { setReviewNeeded(needed); setReviewed(false) }}
        apply={recipe => setDraft(current => ({
          ...current, title: recipe.title || current.title, ingredients: recipe.ingredients.length ? recipe.ingredients.join('\n') : current.ingredients,
          directions: recipe.directions.length ? recipe.directions.join('\n') : current.directions,
          yield: recipe.yield || current.yield, totalTime: recipe.totalTime || current.totalTime,
          category: recipe.category || current.category,
        }))} />}
      <label>Title<input required maxLength={FIELD_LIMITS.title} value={draft.title} onChange={event => change('title', event.target.value)} /></label>
      <div className="field-grid">
        <label>Category<input maxLength={FIELD_LIMITS.category} value={draft.category} onChange={event => change('category', event.target.value)} /></label>
        <label>Tags<input placeholder="Separate tags with commas" value={draft.tags} onChange={event => change('tags', event.target.value)} /></label>
        <label>Yield<input maxLength={FIELD_LIMITS.yield} value={draft.yield} onChange={event => change('yield', event.target.value)} /></label>
        <label>Total time<input maxLength={FIELD_LIMITS.totalTime} value={draft.totalTime} onChange={event => change('totalTime', event.target.value)} /></label>
      </div>
      <label>Ingredients<textarea rows={6} placeholder="One ingredient per line" value={draft.ingredients} onChange={event => change('ingredients', event.target.value)} /></label>
      <label>Directions<textarea rows={6} placeholder="One step per line" value={draft.directions} onChange={event => change('directions', event.target.value)} /></label>
      <label>My notes<textarea rows={4} maxLength={FIELD_LIMITS.notes} value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      <ErrorText>{error}</ErrorText>
      {conflict && <section className="panel conflict" aria-label="Latest saved version">
        <h2>Latest saved version · {conflict.revision}</h2>
        <RecipeContent recipe={conflict} heading="h3" />
        <p>Compare this version with your draft above. Saving your draft will create a new version with the fields you entered.</p>
        <button className="secondary" type="button" onClick={() => { setBase(conflict.revision); setConflict(undefined); setError('') }}>Keep editing my draft</button>
      </section>}
      {reviewNeeded && <label className="check"><input type="checkbox" required checked={reviewed}
        onChange={event => setReviewed(event.target.checked)} />I checked the quantities, fractions, units, and steps.</label>}
      <div className="actions"><button disabled={working || busy || importBusy || !!conflict}>{busy ? 'Saving…' : 'Save recipe'}</button><a className="button quiet" href={recipeUrl} onClick={async e=>{e.preventDefault();if(!dirty.current||confirm('Discard this recipe draft?')){await clearDraft();location.assign(recipeUrl)}}}>Cancel</a></div>
    </form>
    <FlagButton context={initial ? { screen: 'Edit recipe', recipeId: initial.id, revision: base } : { screen: startWithScan ? 'Scan' : 'Add recipe' }} />
  </>
}

function BatchEditor() {
  const [interrupted,setInterrupted] = useState<boolean>()
  useEffect(()=>{readDraft('batch').then(saved=>setInterrupted(!!saved)).catch(()=>setInterrupted(false))},[])
  const [files, setFiles] = useState<File[]>([])
  const [perRecipe, setPerRecipe] = useState(1)
  const [cursor, setCursor] = useState(0)
  const [pages, setPages] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<string[]>([])
  const [finished, setFinished] = useState(false)
  async function open(index: number) {
    if (index >= files.length) { setFinished(true); setPages(undefined); return }
    setBusy(true)
    setError('')
    setPages(undefined)
    setCursor(index)
    const next: string[] = []
    const errors: string[] = []
    for (const file of files.slice(index, index + perRecipe)) {
      try { next.push(await preparePhoto(file)) }
      catch (error) { errors.push(`${file.name}: ${message(error)}`) }
    }
    setPages(next)
    setError(errors.join(' '))
    setBusy(false)
    window.scrollTo({ top: 0 })
  }
  function move(index: number, offset: number) {
    const next = [...files]
    ;[next[index], next[index + offset]] = [next[index + offset], next[index]]
    setFiles(next)
  }
  if(interrupted===undefined) return <p>Checking for a draft…</p>
  if(interrupted) return <>
    <p>Only the recipe being reviewed is saved. Choose any remaining photos again after restoring it.</p>
    <Editor onSaved={id=>location.assign('/recipes/'+id)} />
    <button className="quiet" onClick={async()=>{if(confirm('Discard the unfinished batch recipe?')){await writeDraft('batch');setInterrupted(false)}}}>Start a new stack</button>
  </>
  if (finished) return <>
    <h1>Batch complete</h1><p role="status">Saved {saved.length} recipes from this batch.</p>
    <a className="button" href="/">Open my cookbook</a>
  </>
  if (busy) return <p role="status">Preparing recipe {Math.floor(cursor / perRecipe) + 1}…</p>
  if (pages) return <>
    <div className="panel actions">
      <strong>Recipe {Math.floor(cursor / perRecipe) + 1} of {Math.ceil(files.length / perRecipe)}</strong>
      <button type="button" className="quiet" onClick={() => {
        if (confirm('Skip this recipe and move to the next group of photos?')) {
          setPages(undefined)
          void writeDraft('batch').catch(()=>{}).then(()=>open(cursor+perRecipe))
        }
      }}>Skip recipe</button>
    </div>
    <ErrorText>{error}</ErrorText>
    <Editor key={cursor} pages={pages} onSaved={id => { setSaved(current => [...current, id]); void open(cursor + perRecipe) }} />
  </>
  return <>
    <h1>Scan a stack</h1>
    <p>Choose up to 40 photos. Put them in recipe order, then review one recipe at a time.</p>
    <label>Choose recipe card photos<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple
      onChange={event => {
        const chosen = Array.from(event.target.files ?? [])
        setFiles(chosen.slice(0, 40))
        setError(chosen.length > 40 ? 'The first 40 photos were added. Save these before adding the rest.' : '')
      }} /></label>
    <ErrorText>{error}</ErrorText>
    <label>Pages per recipe<select value={perRecipe} onChange={event => setPerRecipe(Number(event.target.value))}>
      {[1, 2, 3, 4].map(count => <option key={count} value={count}>{count}</option>)}
    </select></label>
    <ol>{files.map((file, index) => <li className="collection-row" key={index}>
      <span>{file.name}</span><div className="actions">
        <button type="button" className="quiet" disabled={index === 0} onClick={() => move(index, -1)}>Earlier</button>
        <button type="button" className="quiet" disabled={index === files.length - 1} onClick={() => move(index, 1)}>Later</button>
      </div>
    </li>)}</ol>
    <button type="button" disabled={!files.length} onClick={() => void open(0)}>Review batch</button>
  </>
}
