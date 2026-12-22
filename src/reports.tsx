import { useState, type FormEvent } from 'react'
import { api, message } from './api'
import { reportCategories, type ProblemReport, type ReportScreen, type ReportStatus } from './recipe'
import { ErrorText, Modal, useData } from './ui'

interface Context {
  screen: ReportScreen
  recipeId?: string
  revision?: number
  position?: number
}

export function FlagButton({ context, token }: { context: Context; token?: string }) {
  const [open, setOpen] = useState(false)
  return <div className="flag no-print">
    <button className="quiet" type="button" onClick={event => { event.currentTarget.focus(); setOpen(true) }}>Flag a problem</button>
    {open && <FlagForm context={context} token={token} close={() => setOpen(false)} />}
  </div>
}

function FlagForm({ context, token, close }: { context: Context; token?: string; close: () => void }) {
  const [category, setCategory] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const path = context.position ? `/shared/collection/${context.position}/report` : '/shared/reports'
      await api(token ? path : '/reports', 'POST',
        token ? { category, comment } : { ...context, category, comment }, token)
      setSent(true)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <Modal title="Flag a problem" close={close}>
    {sent ? <p role="status">Saved. Thank you!</p> : <form className="editor" onSubmit={submit}>
      <label>Category<select value={category} required onChange={event => setCategory(event.target.value)}>
        <option value="">Choose a category</option>{reportCategories.map(option => <option key={option}>{option}</option>)}
      </select></label>
      <label>What happened?<textarea required maxLength={1500} rows={4} value={comment} onChange={event => setComment(event.target.value)} /></label>
      <ErrorText>{error}</ErrorText>
      <div className="actions"><button disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button></div>
    </form>}
  </Modal>
}

export function ReportInbox() {
  const { data, error, setData } = useData<ProblemReport[]>('/reports')
  const [filter, setFilter] = useState<ReportStatus>('open')
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const shown = data?.filter(report => report.status === filter)
  async function changeStatus(report: ProblemReport) {
    setActionError('')
    setBusy(report.id)
    const status = report.status === 'open' ? 'resolved' : 'open'
    try {
      await api(`/reports/${report.id}`, 'PATCH', { status })
      setData(current => current?.map(item => item.id === report.id ? { ...item, status } : item))
    } catch (error) { setActionError(message(error)) }
    finally { setBusy('') }
  }
  return <>
    <h1>Problem reports</h1>
    <div className="actions">
      <button type="button" className="secondary" aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Open</button>
      <button type="button" className="secondary" aria-pressed={filter === 'resolved'} onClick={() => setFilter('resolved')}>Resolved</button>
    </div>
    <ErrorText>{error || actionError}</ErrorText>
    {!data && !error && <p role="status">Loading reports…</p>}
    {shown?.length === 0 && <p className="report-list" role="status">No {filter} reports.</p>}
    <ul className="report-list">
      {shown?.map(report => <li className="panel" key={report.id}>
        <h2>{report.category}</h2>
        <p className="metadata">{report.screen}{report.revision ? ` · Version ${report.revision}` : ''}</p>
        {report.recipeId && <p><a href={`/recipes/${report.recipeId}?revision=${report.revision}`}>{report.recipeTitle}</a></p>}
        <p className="report-comment">{report.comment}</p>
        <button type="button" className="secondary" disabled={!!busy} onClick={() => changeStatus(report)}>
          {report.id === busy ? 'Saving…' : report.status === 'open' ? 'Mark resolved' : 'Reopen report'}
        </button>
      </li>)}
    </ul>
    <FlagButton context={{ screen: 'Reports' }} />
  </>
}
