import { captionText, socialLink } from './social'
import { useEffect, useState } from 'react'
import { api, message } from './api'
import { parseRecipeText } from './import-text'
import { preparePhoto, rotatePhoto } from './photos'
import { MAX_PHOTOS, type RecipeFields } from './recipe'
import { ErrorText, useData } from './ui'

export interface ImportDraft {
  photos: string[]
  rawText: string
  sourceUrl?: string
}

export function ImportPanel({ value, onChange, apply, startWithScan, locked, onReview, onBusy }: {
  value: ImportDraft
  onChange: (value: ImportDraft) => void
  apply: (recipe: RecipeFields) => void
  startWithScan: boolean
  locked: boolean
  onReview: (needed: boolean) => void
  onBusy: (busy: boolean) => void
}) {
  const { photos, rawText } = value
  const { data: settings } = useData<{ handwriting: boolean }>('/import-settings')
  const [mode, setMode] = useState<'scan' | 'paste' | 'manual' | 'website' | 'social' | 'pdf'>(startWithScan ? 'scan' : 'manual')
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [file,setFile]=useState<File>()
  const [first,setFirst]=useState('1')
  const [count,setCount]=useState('1')
  const [website, setWebsite] = useState('')
  const [duplicate, setDuplicate] = useState<string>()
  const [selected, setSelected] = useState(0)
  const parsed = parseRecipeText(rawText)
  const disabled = locked || busy
  useEffect(() => { onBusy(busy); return () => onBusy(false) }, [busy, onBusy])

  function update(next: ImportDraft) {
    onChange(next)
    onReview(next.photos.length > 0 || Boolean(next.rawText.trim() || next.sourceUrl))
  }

  async function add(files: FileList | null) {
    if (!files?.length || disabled) return
    setBusy(true)
    const errors: string[] = []
    const next = [...photos]
    const room = MAX_PHOTOS - photos.length
    if (files.length > room) errors.push('You can attach up to four pages.')
    for (const file of Array.from(files).slice(0, room)) {
      try { next.push(await preparePhoto(file)) }
      catch (error) { errors.push(message(error)) }
    }
    if (next.length > photos.length) setSelected(photos.length)
    update({ ...value, photos: next })
    setError(errors.join(' '))
    setBusy(false)
  }

  function move(index: number, offset: number) {
    const next = [...photos]
    const target = index + offset
    ;[next[index], next[target]] = [next[target], next[index]]
    setSelected(target)
    update({ ...value, photos: next })
  }
  function remove(index: number) {
    const next = photos.filter((_, page) => page !== index)
    setSelected(Math.max(0, Math.min(index, next.length - 1)))
    update({ ...value, photos: next })
  }
  async function rotate() {
    setBusy(true)
    setError('')
    try {
      const next = [...photos]
      next[selected] = await rotatePhoto(photos[selected])
      update({ ...value, photos: next })
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function scan(extra: File[] = []) {
    if (!extra.length && rawText && !confirm('Replace the import text with a new scan?')) return
    if (extra.length > 4) { setError('Add up to four more pages at a time.'); return }
    setBusy(true)
    setError('')
    setProgress('Starting the printed text reader…')
    const pages: string[] = []
    try {
      const { scanPrinted } = await import('./printed-ocr')
      const sources = extra.length ? await Promise.all(extra.map(file => preparePhoto(file))) : photos
      await scanPrinted(sources, setProgress, (index, result) => { pages[index] = result })
      setProgress(pages.some(Boolean)
        ? 'Printed text is ready to review. Choose Fill recipe draft to use it.'
        : 'No text was recognized. Try a clearer photo, paste text, or enter the recipe manually.')
    } catch (error) {
      setProgress(pages.some(Boolean) ? 'Partial scan is available below.' : '')
      setError(`The scan did not finish. ${message(error)}`)
    } finally {
      if (pages.some(Boolean)) {
        const combined = [extra.length ? rawText : '', ...pages].filter(Boolean).join('\n\n')
        if (combined.length > 40_000) {
          setProgress('')
          setError('Scan exceeds the text limit. Try fewer pages. Previous text was kept.')
        } else {
          update({ ...value, rawText: combined })
          if (pages.some(page => !page)) setError('Some pages had no readable text. Check each page before saving.')
        }
      }
      setBusy(false)
    }
  }
  async function handwriting() {
    if (!confirm(`Send page ${selected + 1} to Cloudflare Workers AI for handwriting transcription?`)) return
    setBusy(true)
    setError('')
    setProgress('Reading handwriting…')
    try {
      const { text } = await api<{ text: string }>('/handwriting', 'POST', { photo: photos[selected] })
      update({ ...value, rawText: [rawText, text].filter(Boolean).join('\n\n').slice(0, 40_000) })
      setProgress('Check the transcription against your photo. Review every [unclear] mark before saving.')
    } catch (error) {
      setError(message(error))
      setProgress('')
    } finally { setBusy(false) }
  }

  async function pdf(){
    if(!file || disabled)return
    if((photos.length || rawText || value.sourceUrl) && !confirm('Replace the current import source with these PDF pages?'))return
    setBusy(true);setError('');setProgress('Opening PDF…')
    try{
      const {readPdf}=await import('./pdf-import')
      const result=await readPdf(file,Number(first),Number(count),setProgress)
      setSelected(0);setDuplicate(undefined)
      update({photos:result.photos,rawText:result.rawText})
      setProgress(result.warning || (result.rawText?'Review the text below, then tap Fill recipe draft.':'No text found. Try Scan photos or enter the recipe manually.'))
    }catch(e){setError(message(e));setProgress('')}
    finally{setBusy(false)}
  }

  async function getWebsite() {
    const social= socialLink(website)
    if(mode==='social' && !social){setError('Paste an Instagram post, Reel or TikTok link.');return}
    setBusy(true)
    setError('')
    setProgress('')
    setDuplicate(undefined)
    try {
      const imported = await api<{ recipe?: RecipeFields; caption?:string; sourceUrl: string; duplicate: string | null }>
        ('/import-website', 'POST', { url: social || website })
      if(imported.caption){
        setMode('social')
        update({...value,rawText:imported.caption,sourceUrl:imported.sourceUrl})
        setDuplicate(imported.duplicate ?? undefined)
        setProgress('Check the caption for missing amounts or steps, then tap Fill recipe draft.')
        return
      }
      if(!imported.recipe)throw Error('No recipe found.')
      apply(imported.recipe)
      update({ ...value, rawText: '', sourceUrl: imported.sourceUrl })
      setDuplicate(imported.duplicate ?? undefined)
      setProgress('Website recipe added to the draft. Review it before saving.')
    } catch (error) {
      if(social){
        setMode('social')
        setError('Could not read a public caption. Paste the recipe below or use Scan photos for screenshots.')
      }else setError(message(error))
    }
    finally { setBusy(false) }
  }

  return <section className="panel import-panel" aria-label="Recipe import">
    <div className="actions" aria-label="Import method">
      <button type="button" className="secondary" disabled={disabled} aria-pressed={mode === 'scan'} onClick={() => setMode('scan')}>Scan photos</button>
      <button type="button" className="secondary" disabled={disabled} aria-pressed={mode === 'paste'} onClick={() => setMode('paste')}>Paste text</button>
      <button type="button" className="secondary" disabled={disabled} aria-pressed={mode === 'website'} onClick={() => setMode('website')}>Import website</button>
      {(['social','pdf'] as const).map(key=><button key={key} type="button" className="secondary" disabled={disabled} aria-pressed={mode===key}
        onClick={()=>{setMode(key);setError('');setProgress('')}}>{key==='pdf'?'Import PDF':'Instagram & TikTok'}</button>)}
      <button type="button" className="secondary" disabled={disabled} aria-pressed={mode === 'manual'} onClick={() => setMode('manual')}>Enter manually</button>
    </div>
    {mode === 'scan' && <div className="photo-inputs">
      <p>Attach up to four pages. After reading them, you can scan more pages as text. Use JPEG, PNG, WebP, or HEIC if your browser can open it.</p>
      <label>Take photo<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" capture="environment"
        disabled={disabled || photos.length >= MAX_PHOTOS} onChange={event => { void add(event.target.files); event.target.value = '' }} /></label>
      <label>Choose photos<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple
        disabled={disabled || photos.length >= MAX_PHOTOS} onChange={event => { void add(event.target.files); event.target.value = '' }} /></label>
      {photos.length > 0 && <div className="actions">
        <button type="button" disabled={disabled} onClick={() => void scan()}>Read printed text</button>
        {rawText && <label>Scan more pages (text only)
          <input type="file" accept="image/*" multiple disabled={disabled} onChange={event => {
            const files = Array.from(event.target.files ?? [])
            if (files.length) void scan(files)
            event.target.value = ''
          }} />
          Add up to four at a time. Only the text from these extra pages is kept.
        </label>}
        {settings?.handwriting && <button type="button" className="secondary" disabled={disabled} onClick={handwriting}>Read handwriting with Cloudflare AI</button>}
      </div>}
    </div>}
    {mode==='pdf' && <div className="photo-inputs">
      <p>Pick up to four consecutive pages for one recipe. Only selected pages and extracted text are saved with it. Scans are read on this device.</p>
      <label>Choose PDF<input type="file" accept=".pdf,application/pdf" disabled={disabled} onChange={e=>{setFile(e.target.files?.[0]);setFirst('1');setCount('1')}}/></label>
      <div className="field-grid">
        <label>Starting page<input inputMode="numeric" disabled={disabled} value={first} onChange={e=>setFirst(e.target.value)}/></label>
        <label>Page count<select value={count} disabled={disabled} onChange={e=>setCount(e.target.value)}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      <button type="button" disabled={disabled||!file} onClick={pdf}>Read PDF pages</button>
    </div>}
    {(mode === 'website'||mode==='social') && <div className="photo-inputs">
      {mode==='social' && <p>Copy a public post link or paste the caption below. For a recipe shown only in the video, use Scan photos with screenshots.</p>}
      <label>{mode==='social'?'Instagram or TikTok link':'Recipe website URL'}<input type="text" inputMode="url" value={website} maxLength={1500} disabled={disabled}
        placeholder="https://" onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); if (website.trim() && !disabled) void getWebsite() }
        }} onChange={event => setWebsite(event.target.value)} /></label>
      <div className="actions"><button type="button" disabled={disabled || !website.trim()} onClick={getWebsite}>{mode==='social'?'Get caption':'Import recipe draft'}</button></div>
    </div>}
    {value.sourceUrl && <p>Source: <a href={value.sourceUrl} target="_blank" rel="noreferrer">Open original website</a></p>}
    {duplicate && <p role="status">A recipe from this website link is already saved. <a href={`/recipes/${duplicate}`} target="_blank" rel="noreferrer">Review saved recipe</a>.</p>}
    <ErrorText>{error}</ErrorText>
    {progress && <p role="status">{progress}</p>}
    {photos.length > 0 && <details className="panel" open>
      <summary>Source photos ({photos.length})</summary>
      <div className="actions" aria-label="Source pages">
        {photos.map((_, index) => <button className="secondary" type="button" key={index} disabled={disabled}
          aria-pressed={selected === index} onClick={() => setSelected(index)}>Page {index + 1}</button>)}
      </div>
      <img className="source-image" src={photos[selected]} alt={`Import source page ${selected + 1}`} />
      <div className="actions">
        <button className="quiet" type="button" disabled={disabled || selected === 0} onClick={() => move(selected, -1)}>Move earlier</button>
        <button className="quiet" type="button" disabled={disabled || selected === photos.length - 1} onClick={() => move(selected, 1)}>Move later</button>
        <button className="quiet" type="button" disabled={disabled} onClick={rotate}>Rotate</button>
        <button className="quiet" type="button" disabled={disabled} onClick={() => remove(selected)}>Remove page</button>
      </div>
    </details>}
    {(mode === 'paste' || mode==='social' || rawText) && <div className="editor">
      {mode === 'paste' && <p>Paste a recipe here. On iPhone you can copy text from a photo with Live Text.</p>}
      {mode === 'paste' && <details>
        <summary>Use ChatGPT for tricky photos</summary>
        <p>Copy this prompt into ChatGPT with all the photos for one recipe. Paste the answer below. This app sends nothing to ChatGPT.</p>
        <textarea readOnly rows={5} aria-label="Recipe transcription prompt" onFocus={event => event.target.select()}
          value="Read these photos as one recipe. Return plain text only, no markdown. Start with the title by itself. Use Ingredients, Directions and Notes as headings on separate lines. Put one base ingredient per line and number each step. Preserve all fractions, ranges, temperatures, times and personal wording. Keep optional variations, oven notes and tips in Notes. Remove repeated headers and decorative bullets. Mark uncertainty with [unclear]. Never guess." />
      </details>}
      <label>Import text<textarea rows={5} maxLength={40_000} disabled={disabled} value={rawText}
        onChange={event => update({ ...value, rawText: event.target.value })} /></label>
      {rawText && <p>Check fractions against the original, including any mix-ins. Existing notes are kept if you already typed them.</p>}
      {parsed.recipe.notes && <details><summary>Review imported notes and variations</summary>
        <p style={{whiteSpace:'pre-wrap'}}>{parsed.recipe.notes}</p>
      </details>}
      {parsed.suspiciousIngredients.length > 0 && <div>
        <p>Check these quantities against the source photo.</p>
        <ul>{parsed.suspiciousIngredients.map((line, index) => <li key={index}>{line}</li>)}</ul>
      </div>}
      {parsed.unclassified.length > 0 && <details><summary>Unsorted text to review</summary>
        <p className="report-comment">{parsed.unclassified.join('\n')}</p>
      </details>}
      <div className="actions"><button className="secondary" type="button" disabled={disabled || !rawText.trim()}
        onClick={() => { if(mode==='social'){
            const text=captionText(rawText)
            update({...value,rawText:text,sourceUrl:socialLink(website)||value.sourceUrl})
            apply(parseRecipeText(text).recipe)
          }else apply(parsed.recipe)
          onReview(true) }}>Fill recipe draft</button></div>
    </div>}
  </section>
}
