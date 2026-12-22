import { useEffect, useState, type FormEvent } from 'react'
import { api, message } from './api'
import type { Book, Collection, CollectionLink, CollectionSummary, OwnerBook } from './household'
import { FlagButton } from './reports'
import { LinkControls } from './share-controls'
import { sharedRecipe, type RecipeCard } from './recipe'
import { ErrorText, Modal, RecipeContent, useData } from './ui'
import { BackupPanel } from './backup'

export function CollectionsPage() {
  const { data, error } = useData<CollectionSummary[]>('/collections')
  const [name, setName] = useState('')
  const [id, setId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setActionError('')
    try {
      const book = await api<Collection>('/collections', 'POST', { id, name })
      location.assign(`/collections/${book.id}`)
    } catch (error) { setActionError(message(error)) }
    finally { setBusy(false) }
  }
  return <>
    <h1>Family collections</h1>
    <form className="scale-custom" onSubmit={submit}>
      <label>New collection name<input required maxLength={100} value={name} onChange={event => { setId(crypto.randomUUID()); setName(event.target.value) }} /></label>
      <button disabled={busy || !name.trim()}>Create collection</button>
    </form>
    <ErrorText>{error || actionError}</ErrorText>
    <ul className="simple-list">{data?.map(book => <li className="panel collection-row" key={book.id}>
      <a href={`/collections/${book.id}`}>{book.name}</a><span>{book.count} recipes</span>
    </li>)}</ul>
    <BackupPanel />
    <FlagButton context={{ screen: 'Collections' }} />
  </>
}

export function CollectionPage({ id }: { id: string }) {
  const path = `/collections/${id}`
  const { data, error, setData } = useData<Collection>(path)
  const recipes = useData<RecipeCard[]>('/recipes')
  const [selection, setSelection] = useState('')
  const [rename, setRename] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [actionError, setError] = useState('')
  const [output, setOutput] = useState(false)
  const choices = recipes.data?.filter(recipe => !data?.recipes.some(entry => entry.id === recipe.id)) ?? []
  async function change(action: string, method: string, body?: unknown) {
    setBusy(true)
    setError('')
    try {
      setData(await api<Collection>(path + action, method, body))
      setSelection('')
      setRename(undefined)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p role="status">Opening collection…</p>
  return <>
    <h1>{data.name}</h1>
    <form className="scale-custom" onSubmit={event => { event.preventDefault(); if (rename?.trim()) void change('', 'PATCH', { name: rename }) }}>
      <label>Collection name<input maxLength={100} value={rename ?? data.name} onChange={event => setRename(event.target.value)} /></label>
      <button className="secondary" disabled={busy || !rename?.trim() || rename === data.name}>Rename</button>
    </form>
    <ul className="simple-list">{data.recipes.map(recipe => <li className="collection-row" key={recipe.id}>
      <a href={`/recipes/${recipe.id}`}>{recipe.title}</a>
      <button type="button" className="quiet" disabled={busy} aria-label={`Remove ${recipe.title} from collection`}
        onClick={() => change(`/recipes/${recipe.id}`, 'DELETE')}>Remove</button>
    </li>)}</ul>
    <form className="scale-custom" onSubmit={event => { event.preventDefault(); if (selection) void change(`/recipes/${selection}`, 'PUT') }}>
      <label>Recipe to add<select value={selection} onChange={event => setSelection(event.target.value)}>
        <option value="">Choose a recipe</option>{choices.map(recipe => <option value={recipe.id} key={recipe.id}>{recipe.title}</option>)}
      </select></label>
      <button disabled={busy || !selection}>Add to collection</button>
    </form>
    <ErrorText>{actionError || recipes.error}</ErrorText>
    {data.recipes.length > 0 && <div className="actions detail-actions">
      <button type="button" className="secondary" onClick={event => { event.currentTarget.focus(); setOutput(true) }}>Share or print cookbook</button>
    </div>}
    {output && <BookOutput id={id} close={() => setOutput(false)} />}
    <FlagButton context={{ screen: 'Collection' }} />
  </>
}

function BookOutput({ id, close }: { id: string; close: () => void }) {
  const [original, setOriginal] = useState(false)
  const [notes, setNotes] = useState(false)
  const [photos, setPhotos] = useState(false)
  const path = `/collections/${id}`
  const preview = useData<OwnerBook>(`${path}/preview?original=${original ? '1' : '0'}`)
  const links = useData<CollectionLink[]>(`${path}/shares`)
  const [created, setCreated] = useState<CollectionLink>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function create() {
    if (!preview.data) return
    setBusy(true)
    setError('')
    try {
      const link = await api<CollectionLink>(`${path}/shares`, 'POST', {
        includeNotes: notes, includePhotos: photos, recipes: preview.data.recipes.map(({ id, revision }) => ({ id, revision })),
      })
      links.setData(current => [link, ...(current ?? [])])
      setCreated(link)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function revoke(link: CollectionLink) {
    if (!confirm('Revoke this cookbook link?')) return
    setBusy(true)
    setError('')
    try {
      links.setData(await api<CollectionLink[]>(`${path}/shares/${link.id}`, 'DELETE'))
      if (link.id === created?.id) setCreated(undefined)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  const book = preview.data
  const printParams = new URLSearchParams({ original: original ? '1' : '0', notes: notes ? '1' : '0', photos: photos ? '1' : '0' })
  return <Modal title="Share or print cookbook" close={close}>
    <div className="editor">
      <label>Recipe versions<select disabled={busy} value={original ? 'original' : 'current'} onChange={event => {
        preview.setData(undefined); setCreated(undefined); setOriginal(event.target.value === 'original')
      }}>
        <option value="current">My versions</option><option value="original">Originals</option>
      </select></label>
      <label className="check"><input type="checkbox" disabled={busy} checked={notes}
        onChange={event => { setCreated(undefined); setNotes(event.target.checked) }} />Include my notes</label>
      <label className="check"><input type="checkbox" disabled={busy} checked={photos}
        onChange={event => { setCreated(undefined); setPhotos(event.target.checked) }} />Include source card photos</label>
      <p>Anyone with the link can read the recipes and any extras you include.</p>
      {book && <details className="panel"><summary>Preview · {book.recipes.length} recipes</summary>
        <BookContent book={book} notes={notes} photos={photos} owner={book} />
      </details>}
      <ErrorText>{error || preview.error || links.error}</ErrorText>
      <div className="actions">
        <button type="button" disabled={busy || !book || !links.data} onClick={create}>Create collection link</button>
        <a className="button secondary" href={`${path}/print?${printParams}`}>Print / Save as PDF</a>
      </div>
      {created && <p role="status">Collection link created. Use the controls under Active links to send or copy it.</p>}
      <details className="panel" open={Boolean(created)}>
        <summary>Active links ({links.data?.length ?? 0})</summary>
        <ul className="simple-list">{links.data?.map(link => <li className="collection-link" key={link.id}>
          <p>{link.includeNotes ? 'Notes included' : 'Notes private'} · {link.includePhotos ? 'Photos included' : 'Photos private'}</p>
          <LinkControls link={link} title={book?.name ?? 'Recipe Box collection'} collection onRevoke={busy ? undefined : () => revoke(link)} />
        </li>)}</ul>
      </details>
    </div>
  </Modal>
}

export function BookPrint({ id }: { id: string }) {
  const params = new URLSearchParams(location.search)
  const { data, error } = useData<OwnerBook>(`/collections/${id}/preview?original=${params.get('original') === '1' ? '1' : '0'}`)
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p role="status">Opening printable cookbook…</p>
  return <>
    <h1>{data.name}</h1>
    <div className="actions no-print"><a className="button secondary" href={`/collections/${id}`}>Back to collection</a>
      <button type="button" onClick={() => print()}>Print / Save as PDF</button></div>
    <BookContent book={data} notes={params.get('notes') === '1'} photos={params.get('photos') === '1'} owner={data} />
    <FlagButton context={{ screen: 'Print cookbook' }} />
  </>
}

export function GuestBook({ token }: { token: string }) {
  const { data, error } = useData<Book>('/shared/collection', token)
  if (!data) return error ? <ErrorText>{error}</ErrorText> : <p role="status">Opening shared cookbook…</p>
  return <>
    <h1>{data.name}</h1>
    <button className="no-print" type="button" onClick={() => print()}>Print / Save as PDF</button>
    <BookContent book={data} notes photos token={token} />
  </>
}

function BookContent({ book, owner, token, notes, photos }: { book: Book; owner?: OwnerBook; token?: string; notes: boolean; photos: boolean }) {
  return <div className="book-content">
    <nav className="book-index" aria-label="Cookbook contents">
      <ol>{book.recipes.map(entry => <li key={entry.position}><a href={`#recipe-${entry.position}`}
        onClick={event => { event.preventDefault(); document.getElementById(`recipe-${entry.position}`)?.scrollIntoView() }}>{entry.recipe.title}</a></li>)}</ol>
    </nav>
    {book.recipes.map(entry => <section className="book-recipe" key={entry.position} id={`recipe-${entry.position}`}>
      <RecipeContent recipe={sharedRecipe({ ...entry.recipe, notes: entry.recipe.notes ?? '' }, notes)} heading="h3" />
      {token && <FlagButton context={{ screen: 'Shared cookbook', position: entry.position }} token={token} />}
      {photos && Array.from({ length: entry.photoCount ?? 0 }, (_, index) => {
        const page = index + 1
        const id = owner?.recipes[entry.position - 1]?.id
        return token ? <GuestPhoto key={page} url={`/api/shared/collection/${entry.position}/photo/${page}`} token={token} page={page} />
          : <img key={page} className="source-image" src={`/api/recipes/${id}/photos/${page}`} alt={`Source card ${page}`} />
      })}
    </section>)}
  </div>
}

function GuestPhoto({ url, token, page }: { url: string; token: string; page: number }) {
  const [image, setImage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    let objectUrl = ''
    void (async () => {
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` }, signal: abort.signal, credentials: 'omit', cache: 'no-store',
        })
        if (!response.ok) throw new Error('Source card is unavailable.')
        const blob = await response.blob()
        if (!abort.signal.aborted) { objectUrl = URL.createObjectURL(blob); setImage(objectUrl) }
      } catch (error) { if (!abort.signal.aborted) setError(message(error)) }
    })()
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url, token])
  return image ? <img className="source-image" src={image} alt={`Source card ${page}`} /> : <ErrorText>{error}</ErrorText>
}
