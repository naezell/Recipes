import { CardExport } from './export-card'
import { recipeText } from './recipe-text'
import { useEffect, useState } from 'react'
import { GuestBook } from './collections'
import { CookMode, ScaleControl, scaledRecipe } from './cook-mode'
import { normalScale } from './quantities'
import { api, message } from './api'
import { sharedRecipe, type RecipeDetail, type SharedRecipe, type ShareLink } from './recipe'
import { LinkControls } from './share-controls'
import { FlagButton } from './reports'
import { ErrorText, Modal, RecipeContent, useData } from './ui'

function RecipeCopy({ text }: { text: string }) {
  const [status, setStatus] = useState('')
  async function send() {
    setStatus('')
    try {
      await navigator.share({ text })
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setStatus('Couldn’t open the share menu. Copy or download the recipe instead.')
      }
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Recipe copied.')
    } catch {
      setStatus('Select the recipe text below and copy it manually.')
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'recipe.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return <>
    <p>Send a copy without a cookbook link. Once sent, a copy can’t be revoked.</p>
    <div className="actions">
      {typeof navigator.share === 'function' && <button type="button" onClick={send}>Share a copy</button>}
      <button type="button" onClick={copy}>Copy text</button>
      <button type="button" className="secondary" onClick={download}>Download .txt</button>
    </div>
    {status && <p role="status">{status}</p>}
    <label>Recipient preview<textarea readOnly rows={10} value={text} onFocus={event => event.currentTarget.select()} /></label>
  </>
}

export function ShareDialog({ recipe, close }: { recipe: RecipeDetail; close: () => void }) {
  const base = `/recipes/${recipe.id}`
  const [mode,setMode] = useState('copy')
  const linkMode = mode === 'link'
  const [original, setOriginal] = useState(false)
  const [notes, setNotes] = useState(false)
  const [created, setCreated] = useState<ShareLink>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { data: originalRecipe, error: originalError } = useData<RecipeDetail>(`${base}?revision=1`)
  const { data: latestRecipe, error: latestError } = useData<RecipeDetail>(base)
  const { data: links, error: linksError, setData: setLinks } = useData<ShareLink[]>(`${base}/shares`)
  const selected = original ? originalRecipe : latestRecipe
  async function create() {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      const link = await api<ShareLink>(`${base}/shares`, 'POST', { revision: selected.revision, includeNotes: notes })
      setCreated(link)
      setLinks(current => [link, ...(current ?? [])])
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function revoke(link: ShareLink) {
    if (busy || !confirm('Revoke this link? Anyone who received it will lose access.')) return
    setBusy(true)
    setError('')
    try {
      await api(`${base}/shares/${link.id}`, 'DELETE')
      setLinks(current => current?.filter(item => item.id !== link.id))
      if (created?.id === link.id) setCreated(undefined)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <Modal title="Share recipe" close={close}>
    <div className="editor">
      <label>Share as<select disabled={busy} value={mode}
        onChange={event => { setMode(event.target.value); setCreated(undefined); setError('') }}>
        <option value="copy">Recipe copy (no link)</option>
        <option value="card">Recipe card (image or PDF)</option>
        <option value="link">Guest link</option>
      </select></label>
      <label>Version to share<select disabled={busy} value={original ? 'original' : 'current'}
        onChange={event => { setOriginal(event.target.value === 'original'); setCreated(undefined) }}>
        <option value="current">My version</option><option value="original">Original</option>
      </select></label>
      <label className="check"><input type="checkbox" disabled={busy} checked={notes} onChange={event => { setNotes(event.target.checked); setCreated(undefined) }} />
        Include my notes
      </label>
      <ErrorText>{error || (original ? originalError : latestError)}</ErrorText>
      {mode === 'card' && selected && <CardExport key={selected.revision + '-' + notes} recipe={selected} notes={notes} />}
      {mode === 'copy' && selected && <RecipeCopy key={selected.revision + '-' + notes} text={recipeText(selected, notes)} />}
      {linkMode && <>
        <p>Anyone who receives the link can read the recipe and any notes shown in this preview.</p>
        <ErrorText>{linksError}</ErrorText>
        {created ? <section className="panel">
          <p role="status">Link created for version {created.revision}.</p>
          <LinkControls key={created.id} link={created} title={selected?.title ?? 'Shared recipe'} primary />
        </section> : <div className="actions">
          <button type="button" disabled={!selected || !links || busy} onClick={create}>{busy ? 'Working…' : 'Create link'}</button>
        </div>}
        {selected && <section className="panel">
          <h3>Recipient preview · Version {selected.revision}</h3>
          <RecipeContent recipe={sharedRecipe(selected, notes)} heading="h3" />
        </section>}
      </>}
      <details className="panel">
        <summary>Active links {links ? `(${links.length})` : ''}</summary>
        {links?.length === 0 && <p>No active links.</p>}
        <ul className="link-list">{links?.map(link => <li key={link.id}>
          <p>Version {link.revision} · {link.includeNotes ? 'Notes included' : 'Notes private'}</p>
          <LinkControls link={link} title="Shared recipe" onRevoke={() => revoke(link)} />
        </li>)}</ul>
      </details>
      {selected && <FlagButton context={{ screen: 'Share', recipeId: recipe.id, revision: selected.revision }} />}
    </div>
  </Modal>
}

export function GuestPage() {
  const [token, setToken] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const changed = () => setToken(location.hash.slice(1))
    addEventListener('hashchange', changed)
    const restored = (event: PageTransitionEvent) => { if (event.persisted) location.reload() }
    addEventListener('pageshow', restored)
    return () => {
      removeEventListener('hashchange', changed)
      removeEventListener('pageshow', restored)
    }
  }, [])
  return <>
    <header className="masthead no-print"><div className="wrap"><span className="brand">Shared recipe</span></div></header>
    <main className="wrap">
      {/^[a-f0-9]{64}$/.test(token) ? (new URLSearchParams(location.search).get('collection') === '1'
        ? <GuestBook key={token} token={token} /> : <GuestRecipe key={token} token={token} />)
        : <p role="alert">This recipe link is unavailable or was revoked.</p>}
    </main>
  </>
}

function GuestRecipe({ token }: { token: string }) {
  const { data, error } = useData<SharedRecipe>('/shared', token)
  const [scale, setScale] = useState(normalScale)
  const [cooking, setCooking] = useState(false)
  if (error) return <ErrorText>{error}</ErrorText>
  if (!data) return <p role="status">Opening shared recipe…</p>
  return <>
    <RecipeContent recipe={scaledRecipe(data, scale)} controls={<div className="recipe-controls no-print">
      <ScaleControl scale={scale} onChange={setScale} />
      <button className="start-cooking" type="button" onClick={event => { event.currentTarget.focus(); setCooking(true) }}>Start cooking</button>
    </div>} />
    <div className="actions detail-actions no-print">
      <button className="secondary" type="button" onClick={() => print()}>Print</button>
      <FlagButton context={{ screen: 'Shared recipe' }} token={token} />
    </div>
    {cooking && <CookMode recipe={data} scale={scale} close={() => setCooking(false)} />}
  </>
}
