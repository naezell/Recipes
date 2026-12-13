import { useState } from 'react'
import { api, message } from './api'
import { Favorite } from './cookbook'
import type { RecipeDetail } from './recipe'
import { FlagButton } from './reports'
import { ShareDialog } from './sharing'
import { ErrorText, RecipeContent, useData } from './ui'

export function Detail({ id, revision }: { id: string; revision: string | null }) {
  const path = `/recipes/${id}`
  const { data, error, setData } = useData<RecipeDetail>(revision ? `${path}?revision=${encodeURIComponent(revision)}` : path)
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const [sharing, setSharing] = useState(false)
  if (error) return <ErrorText>{error}</ErrorText>
  if (!data) return <p role="status">Opening recipe…</p>
  const current = data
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
    <div className="actions version-bar no-print" aria-label="Recipe versions">
      <a className="button secondary" aria-current={!revision ? 'page' : undefined} href={path}>My version</a>
      <a className="button secondary" aria-current={revision === '1' ? 'page' : undefined} href={`${path}?revision=1`}>Original</a>
      <span>Version {data.revision}</span>
    </div>
    <RecipeContent recipe={data} />
    <div className="actions detail-actions no-print">
      <a className="button" href={`${path}/edit`}>Edit</a>
      <button type="button" className="secondary" onClick={event => { event.currentTarget.focus(); setSharing(true) }}>Share</button>
      <button type="button" className="secondary" onClick={() => print()}>Print</button>
      <Favorite recipe={data} onChange={favorite => setData({ ...data, favorite })} />
    </div>
    {sharing && <ShareDialog recipe={data} close={() => setSharing(false)} />}
    <div className="no-print">
      {data.revision !== data.latestRevision && <button type="button" className="secondary" disabled={busy} onClick={restore}>Restore as new version</button>}
      <ErrorText>{actionError}</ErrorText>
      {data.photoCount > 0 && <details className="panel">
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
