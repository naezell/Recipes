import { useEffect, useState } from 'react'
import { api, message } from './api'
import { sharedRecipe, type RecipeDetail, type SharedRecipe, type ShareLink } from './recipe'
import { FlagButton } from './reports'
import { ErrorText, Modal, RecipeContent, useData } from './ui'

const shareUrl = (token: string) => `${location.origin}/share#${token}`

function LinkControls({ link, title, onRevoke }: { link: ShareLink; title: string; onRevoke?: () => void }) {
  const [feedback, setFeedback] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const url = shareUrl(link.token)
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback('Link copied.')
    } catch {
      setManualCopy(true)
      setFeedback('Select the link below to copy it.')
    }
  }
  async function share() {
    try {
      await navigator.share({ title, url })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setManualCopy(true)
        setFeedback('Share the link below.')
      }
    }
  }
  return <>
    <div className="actions">
      {typeof navigator.share === 'function' && <button type="button" className="secondary" onClick={share}>Send link</button>}
      <button type="button" className="secondary" onClick={copy}>Copy link</button>
      {onRevoke && <button type="button" className="quiet" onClick={onRevoke}>Revoke</button>}
    </div>
    {manualCopy && <label>Share link<input readOnly value={url} onFocus={event => event.target.select()} /></label>}
    {feedback && <p className="metadata" role="status">{feedback}</p>}
  </>
}

export function ShareDialog({ recipe, close }: { recipe: RecipeDetail; close: () => void }) {
  const base = `/recipes/${recipe.id}`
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
      <label>Version to share<select disabled={busy} value={original ? 'original' : 'current'}
        onChange={event => { setOriginal(event.target.value === 'original'); setCreated(undefined) }}>
        <option value="current">My version</option><option value="original">Original</option>
      </select></label>
      <label className="check"><input type="checkbox" disabled={busy} checked={notes} onChange={event => { setNotes(event.target.checked); setCreated(undefined) }} />
        Include my notes
      </label>
      <p>Anyone who receives the link can read the recipe and any notes shown in this preview.</p>
      <ErrorText>{error || (original ? originalError : latestError) || linksError}</ErrorText>
      {selected && <section className="panel">
        <h3>Recipient preview · Version {selected.revision}</h3>
        <RecipeContent recipe={sharedRecipe(selected, notes)} heading="h3" />
      </section>}
      <div className="actions"><button type="button" disabled={!selected || !links || busy} onClick={create}>{busy ? 'Working…' : 'Create link'}</button></div>
      {created && <section className="panel">
        <p role="status">Link created for version {created.revision}.</p>
        <LinkControls link={created} title={selected?.title ?? 'Recipe Box'} />
      </section>}
      <details className="panel">
        <summary>Active links {links ? `(${links.length})` : ''}</summary>
        {links?.length === 0 && <p>No active links.</p>}
        <ul className="link-list">{links?.map(link => <li key={link.id}>
          <p>Version {link.revision} · {link.includeNotes ? 'Notes included' : 'Notes private'}</p>
          <LinkControls link={link} title="Recipe Box recipe" onRevoke={() => revoke(link)} />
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
    <header className="masthead no-print"><div className="wrap"><span className="brand">Recipe Box</span></div></header>
    <main className="wrap">
      {/^[a-f0-9]{64}$/.test(token) ? <GuestRecipe key={token} token={token} />
        : <p role="alert">This recipe link is unavailable or was revoked.</p>}
    </main>
  </>
}

function GuestRecipe({ token }: { token: string }) {
  const { data, error } = useData<SharedRecipe>('/shared', token)
  if (error) return <ErrorText>{error}</ErrorText>
  if (!data) return <p role="status">Opening shared recipe…</p>
  return <>
    <RecipeContent recipe={data} />
    <div className="actions detail-actions no-print">
      <button className="secondary" type="button" onClick={() => print()}>Print</button>
      <FlagButton context={{ screen: 'Shared recipe' }} token={token} />
    </div>
  </>
}
