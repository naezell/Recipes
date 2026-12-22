import { useState } from 'react'

const shareUrl = (token: string, collection: boolean) => `${location.origin}/share${collection ? '?collection=1' : ''}#${token}`

export function LinkControls({ link, title, onRevoke, collection = false, primary = false }: {
  link: { token: string }; title: string; onRevoke?: () => void; collection?: boolean; primary?: boolean
}) {
  const [feedback, setFeedback] = useState('')
  const [manualCopy, setManualCopy] = useState(false)
  const url = shareUrl(link.token, collection)
  const canShare = typeof navigator.share === 'function'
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
        setFeedback('The share menu couldn’t open. Tap Copy link and paste it into a message.')
      }
    }
  }
  return <>
    <div className="actions">
      {canShare && <button type="button" className={primary ? undefined : 'secondary'} onClick={share}>Open share menu</button>}
      <button type="button" className={primary && !canShare ? undefined : 'secondary'} onClick={copy}>Copy link</button>
      {onRevoke && <button type="button" className="quiet" onClick={onRevoke}>Revoke</button>}
    </div>
    {primary && !canShare && !feedback && <p className="metadata">Copy the link to send it in a message.</p>}
    {manualCopy && <label>Share link<input readOnly value={url} onFocus={event => event.target.select()} /></label>}
    {feedback && <p className="metadata" role="status">{feedback}</p>}
  </>
}
