import { useVisit } from './gift'
import { useRef, useState } from 'react'
import { api, message } from './api'
import { CookMode, ScaleControl, scaledRecipe } from './cook-mode'
import type { CookingEntry } from './household'
import { GroceryPicker, LogEntries, MadeIt, QueueControls } from './plan'
import { normalScale, parseScale, scaleText } from './quantities'
import { Favorite } from './cookbook'
import type { RecipeDetail } from './recipe'
import { FlagButton } from './reports'
import { ShareDialog } from './sharing'
import { ErrorText, Modal, RecipeContent, useData } from './ui'

export function Detail({ id, revision }: { id: string; revision: string | null }) {
  const path = `/recipes/${id}`
  const { data, error, setData } = useData<RecipeDetail>(revision ? `${path}?revision=${encodeURIComponent(revision)}` : path)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [sharing, setSharing] = useState(false)
  const [scale, setScale] = useState(() => parseScale(new URLSearchParams(location.search).get('scale') ?? '') ?? normalScale)
  const [cooking, setCooking] = useState(new URLSearchParams(location.search).get('cook') === '1')
  const [groceries, setGroceries] = useState(false)
  const [made, setMade] = useState(false)
  const [logged, setLogged] = useState(false)
  const sourceDetails = useRef<HTMLDetailsElement>(null)
  const log = useData<CookingEntry[]>(`${path}/cooked`)
  useVisit(id, !!data)
  if (error) return <ErrorText>{error}</ErrorText>
  if (!data) return <p role="status">Opening recipe…</p>
  const current = data
  const dish = log.data?.find(entry => entry.hasPhoto)
  async function removeRecipe() {
    if (busy) return
    setBusy(true)
    setDeleteError('')
    try {
      await api(path, 'DELETE', { baseRevision: current.revision })
      location.replace('/')
    } catch (error) {
      setDeleteError(message(error))
      setBusy(false)
    }
  }
  async function restore() {
    setBusy(true)
    setActionError('')
    try {
      await api(`${path}/restore`, 'POST', { revision: current.revision, baseRevision: current.latestRevision })
      location.assign(path)
    } catch (error) { setActionError(message(error)) }
    finally { setBusy(false) }
  }
  return <>
    {data.coverCount ? <img className="recipe-hero no-print" src={`/api${path}/covers/1`} alt={data.title} /> : dish && <img className="recipe-hero no-print" src={`/api/cooking-log/${dish.id}/photo`} alt={`${dish.title} as cooked`} />}
    {(data.coverCount ?? 0)>1 && <details className="no-print"><summary>Dish photos ({data.coverCount})</summary>
      <div className="gallery">{Array.from({length:data.coverCount!},(_,i)=><a key={i} href={`/api${path}/covers/${i+1}`} target="_blank" rel="noreferrer"><img alt={'Dish photo '+(i+1)} src={`/api${path}/covers/${i+1}`} /></a>)}</div>
    </details>}
    <RecipeContent recipe={scaledRecipe(data, scale)}
      controls={<div className="recipe-controls no-print">
        <div className="actions version-bar" aria-label="Recipe versions">
          <a className="button secondary" aria-current={revision === '1' ? 'page' : undefined} href={`${path}?revision=1`}>Original</a>
          <a className="button secondary" aria-current={!revision ? 'page' : undefined} href={path}>My version</a>
          <span>Version {data.revision}</span>
        </div>
        <ScaleControl scale={scale} onChange={setScale} />
        <button className="start-cooking" type="button" onClick={event => { event.currentTarget.focus(); setCooking(true) }}>Start cooking</button>
      </div>}
      sourceCard={data.photoCount > 0 && <button className="source-card no-print" type="button" onClick={() => {
        const details = sourceDetails.current
        if (!details) return
        details.open = true
        details.querySelector('summary')?.focus({ preventScroll: true })
        details.scrollIntoView({ block: 'start' })
      }}>
        <img src={`/api${path}/photos/1`} alt="" loading="lazy" /><span>View original card</span>
      </button>}
    />
    {data.sourceUrl && <p className="no-print"><a href={data.sourceUrl} target="_blank" rel="noreferrer">Original website</a></p>}
    <div className="actions detail-actions no-print">
      <a className="button secondary" href={`${path}/edit`}>Edit</a>
      <button type="button" className="secondary" onClick={event => { event.currentTarget.focus(); setSharing(true) }}>Share</button>
      <button type="button" className="secondary" onClick={() => print()}>Print</button>
      {data.ingredients.length > 0 && <button type="button" className="secondary" onClick={event => { event.currentTarget.focus(); setGroceries(true) }}>Add to groceries</button>}
      <button type="button" className="secondary" onClick={event => { event.currentTarget.focus(); setMade(true) }}>Made it</button>
      <Favorite recipe={data} onChange={favorite => setData({ ...data, favorite })} />
      {data.revision === data.latestRevision && <button type="button" className="delete-recipe" disabled={busy}
        onClick={event => { event.currentTarget.focus(); setDeleteError(''); setDeleting(true) }}>Delete recipe</button>}
    </div>
    {deleting && <Modal title="Delete recipe?" close={() => setDeleting(false)}>
      <p>Move <strong>{data.title}</strong> to Recently Deleted, including the original, all versions, photos, notes and cooking history.</p>
      <p>It also removes the recipe from meal plans and collections. Guest links to this recipe will stop working. Copies already sent will stay with recipients.</p>
      <p><strong>You can restore it for 30 days.</strong></p>
      <ErrorText>{deleteError}</ErrorText>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => setDeleting(false)}>Cancel</button>
        <button type="button" className="delete-recipe" disabled={busy} onClick={removeRecipe}>{busy ? 'Deleting…' : 'Move to Recently Deleted'}</button>
      </div>
    </Modal>}
    {cooking && <CookMode recipe={data} scale={scale} storageKey={`cook:${id}:${data.revision}`} close={() => setCooking(false)} onMade={() => { try { sessionStorage.removeItem('last-cook') } catch {} setCooking(false); setMade(true) }} />}
    {groceries && <GroceryPicker lines={scaledRecipe(data, scale).ingredients} close={() => setGroceries(false)} />}
    {made && <MadeIt recipe={data} scale={scaleText(scale)} close={() => setMade(false)} onSaved={entries => { log.setData(entries); setLogged(true) }} />}
    {sharing && <ShareDialog recipe={data} close={() => setSharing(false)} />}
    <div className="no-print">
      {data.revision !== data.latestRevision && <button type="button" className="secondary" disabled={busy} onClick={restore}>Restore as new version</button>}
      <ErrorText>{actionError}</ErrorText>
      {logged && <p role="status">Cooking entry saved.</p>}
      <QueueControls recipeId={id} />
      <details className="panel">
        <summary>Cooking history</summary>
        <ErrorText>{log.error}</ErrorText>
        {log.data && <LogEntries entries={log.data} />}
      </details>
      {data.photoCount > 0 && <details className="panel" ref={sourceDetails}>
        <summary>Source photos ({data.photoCount})</summary>
        <ol className="source-list">
          {Array.from({ length: data.photoCount }, (_, index) => <li key={index}>
            <a href={`/api${path}/photos/${index + 1}`} target="_blank" rel="noreferrer">
              <img className="source-image" loading="lazy" src={`/api${path}/photos/${index + 1}`} alt={`Source photo ${index + 1}`} />
            </a>
          </li>)}
        </ol>
      </details>}
      <details className="panel">
        <summary>Version history</summary>
        <ul className="history">{data.history.map(version => <li key={version.revision}>
          <a href={`${path}?revision=${version.revision}`}>Version {version.revision}{version.revision === 1 ? ' · Original' : ''}</a>
          <time dateTime={version.savedAt.replace(' ', 'T') + 'Z'}>{new Date(version.savedAt.replace(' ', 'T') + 'Z').toLocaleString()}</time>
        </li>)}</ul>
      </details>
    </div>
    <FlagButton context={{ screen: 'Recipe', recipeId: id, revision: data.revision }} />
  </>
}
