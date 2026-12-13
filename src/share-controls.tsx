import { useState } from 'react'

const shareUrl = (token: string, collection: boolean) => `${location.origin}/share${collection ? '?collection=1' : ''}#${token}`

export function LinkControls({ link, title, onRevoke, collection = false }: { link: { token: string }; title: string; onRevoke?: () => void; collection?: boolean }) {
  const [feedback, setFeedback] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const url = shareUrl(link.token, collection)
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
