import {Pantry} from './pantry'
import { Calendar } from './calendar'
import { aisle } from './week'
import { useState, type FormEvent } from 'react'
import { api, message } from './api'
import { localDate, type CookingEntry, type GroceryLine, type MealEntry } from './household'
import { preparePhoto } from './photos'
import { addAmounts, displayAmount, groceryItem, multiplierLabel, unitWord, type Amount } from './quantities'
import { FlagButton } from './reports'
import type { RecipeDetail } from './recipe'
import { ErrorText, Modal, useData } from './ui'

interface GroceryGroup {
  key: string
  ids: string[]
  label: string
  unit: string
  amount: Amount | null
  checked: boolean
}

function grouped(lines: GroceryLine[]) {
  const groups = new Map<string, GroceryGroup>()
  for (const { id, line, checked } of lines) {
    const item = groceryItem(line)
    const key = item.key ? `${Number(checked)}:${item.key}` : id
    const existing = groups.get(key)
    if (existing && existing.amount && item.amount) {
      existing.amount = addAmounts(existing.amount, item.amount)
      existing.ids.push(id)
    } else groups.set(key, { ...item, key, ids: [id], checked })
  }
  return [...groups.values()].sort((a, b) => Number(a.checked) - Number(b.checked))
}

function groceryLabel(group: GroceryGroup) {
  return group.amount ? [displayAmount(group.amount), unitWord(group.unit, group.amount), group.label].filter(Boolean).join(' ') : group.label
}

export function GroceryPicker({ lines, close }: { lines: string[]; close: () => void }) {
  const [selected, setSelected] = useState<number[]>(() => lines.map((_, index) => index))
  const [id, setId] = useState(() => crypto.randomUUID())
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function add() {
    setBusy(true)
    setError('')
    try {
      await api('/groceries', 'POST', { id, lines: lines.filter((_, index) => selected.includes(index)) })
      setStatus('Added to your grocery list.')
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  function select(indices: number[]) {
    setId(crypto.randomUUID())
    setSelected(indices)
  }
  return <Modal title="Add to grocery list" close={close}>
    {status ? <><p role="status">{status}</p><a className="button secondary" href="/plan?tab=groceries">Open grocery list</a></> : <>
      <div className="actions">
        <button type="button" className="quiet" disabled={busy} onClick={() => select(lines.map((_, index) => index))}>Select all</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => select([])}>Clear selection</button>
      </div>
      {lines.map((line, index) => <label className="check" key={index}><input type="checkbox" disabled={busy}
        checked={selected.includes(index)} onChange={event => select(event.target.checked
          ? [...selected, index] : selected.filter(item => item !== index))} />{line}</label>)}
      <ErrorText>{error}</ErrorText>
      <button type="button" disabled={busy || !selected.length} onClick={add}>Add selected ingredients</button>
    </>}
  </Modal>
}

function Groceries() {
  const { data, error, setData } = useData<GroceryLine[]>('/groceries')
  const [entry, setEntry] = useState('')
  const [feedback, setFeedback] = useState('')
  const [errorText, setErrorText] = useState('')
  const [busy, setBusy] = useState(false)
  const [id, setId] = useState(() => crypto.randomUUID())
  const [showCopy, setShowCopy] = useState(false)
  const groups = grouped(data ?? []).sort((a,b)=>Number(a.checked)-Number(b.checked)||aisle(a.label).localeCompare(aisle(b.label)))
  const pending = groups.filter(group => !group.checked)
  const copyText = pending.map(groceryLabel).join('\n')
  async function change(method: string, body: unknown, next?: GroceryLine[]) {
    const previous = data
    if (next) setData(next)
    setBusy(true)
    setErrorText('')
    try { setData(await api<GroceryLine[]>('/groceries', method, body)); return true }
    catch (error) { if (next) setData(previous); setErrorText(message(error)); return false }
    finally { setBusy(false) }
  }
  async function add(event: FormEvent) {
    event.preventDefault()
    if (entry.trim() && await change('POST', { id, lines: [entry] })) {
      setEntry('')
      setId(crypto.randomUUID())
    }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(copyText); setFeedback('Grocery list copied.') }
    catch { setShowCopy(true); setFeedback('Select the list below to copy it.') }
  }
  return <>
    <h2>Grocery list</h2>
    <form className="actions" onSubmit={add}>
      <label>Add grocery item<input maxLength={520} value={entry} onChange={event => { setId(crypto.randomUUID()); setEntry(event.target.value) }} /></label>
      <button disabled={busy || !entry.trim()}>Add item</button>
    </form>
    <ErrorText>{error || errorText}</ErrorText>
    {data?.length === 0 && <p>Your list is empty. Add an item or choose ingredients from a recipe.</p>}
    {!data && !error && <p role="status">Opening grocery list…</p>}
    <ul className="simple-list">{groups.map((group,i) => <li className="actions grocery-row" key={group.key}>
      {(!i||group.checked!==groups[i-1].checked||(!group.checked&&aisle(group.label)!==aisle(groups[i-1].label))) &&
        <strong className="aisle">{group.checked?'In the cart':aisle(group.label)}</strong>}
      <label className="check"><input type="checkbox" checked={group.checked} disabled={busy}
        onChange={event => {
          const checked = event.target.checked
          void change('PATCH', { ids: group.ids, checked },
            data?.map(item => group.ids.includes(item.id) ? { ...item, checked } : item))
        }} />
        <span className={group.checked ? 'grocery-done' : undefined}>{groceryLabel(group)}</span></label>
      <button className="quiet" type="button" disabled={busy} aria-label={`Remove ${groceryLabel(group)}`}
        onClick={() => void change('DELETE', { ids: group.ids }, data?.filter(item => !group.ids.includes(item.id)))}>Remove</button>
    </li>)}</ul>
    {pending.length > 0 && <div className="actions">
      <button type="button" className="secondary" onClick={copy}>Copy grocery list</button>
      {typeof navigator.share === 'function' && <button type="button" className="secondary"
        onClick={() => void navigator.share({ title: 'Grocery list', text: copyText }).catch(() => setShowCopy(true))}>Share grocery list</button>}
    </div>}
    {feedback && <p role="status">{feedback}</p>}
    {showCopy && <label>Grocery list text<textarea value={copyText} readOnly onFocus={event => event.target.select()} /></label>}
  </>
}

export function QueueControls({ recipeId }: { recipeId: string }) {
  const path = `/recipes/${recipeId}/meal`
  const { data, error, setData } = useData<{ entry: MealEntry | null }>(path)
  const [errorText, setErrorText] = useState('')
  const [busy, setBusy] = useState(false)
  const entry = data?.entry
  async function change(list: MealEntry['list'] | null, plannedFor: string | null = null) {
    setBusy(true)
    setErrorText('')
    try { setData(await api<{ entry: MealEntry | null }>(path, 'PUT', { list, plannedFor })) }
    catch (error) { setErrorText(message(error)) }
    finally { setBusy(false) }
  }
  return <section className="panel no-print planning">
    <h2>Plan to cook</h2>
    <div className="actions">
      <button type="button" className="secondary" disabled={busy || !data}
        aria-pressed={entry?.list === 'want'} onClick={() => change(entry?.list === 'want' ? null : 'want')}>Want to cook</button>
      <button type="button" className="secondary" disabled={busy || !data}
        aria-pressed={entry?.list === 'week'} onClick={() => change(entry?.list === 'week' ? null : 'week')}>This week</button>
    </div>
    {entry?.list === 'week' && <label>Planned date (optional)<input type="date" disabled={busy}
      value={entry.plannedFor ?? ''} onChange={event => void change('week', event.target.value || null)} /></label>}
    <ErrorText>{error || errorText}</ErrorText>
  </section>
}

function MealQueue() {
  const { data, error } = useData<MealEntry[]>('/meal-queue')
  return <>
    <ErrorText>{error}</ErrorText>
    {!data && !error && <p role="status">Opening your meal plan…</p>}
    {(['week', 'want'] as const).map(list => <section className="panel planning" key={list}>
      <h2>{list === 'week' ? 'This week' : 'Want to cook'}</h2>
      {!data?.some(item => item.list === list) && <p>{list === 'week' ? 'No meals planned yet.' : 'No recipes queued yet.'}</p>}
      <ul className="simple-list">{data?.filter(item => item.list === list).map(item => <li key={item.recipeId}>
        <a href={`/recipes/${item.recipeId}`}>{item.title}</a>
        {item.plannedFor && <> · <time dateTime={item.plannedFor}>{item.plannedFor}</time></>}
      </li>)}</ul>
    </section>)}
  </>
}

export function MadeIt({ recipe, scale, close, onSaved }: {
  recipe: RecipeDetail; scale: string; close: () => void; onSaved: (entries: CookingEntry[]) => void
}) {
  const [date, setDate] = useState(localDate)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [photo, setPhoto] = useState('')
  const [busy, setBusy] = useState(false)
  const [id] = useState(() => crypto.randomUUID())
  async function attach(file?: File) {
    if (!file) return
    setBusy(true)
    setError('')
    try { setPhoto(await preparePhoto(file)) }
    catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      onSaved(await api<CookingEntry[]>(`/recipes/${recipe.id}/cooked`, 'POST',
        { id, cookedOn: date, revision: recipe.revision, scale, note, photo }))
      close()
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <Modal title="Made it" close={close}>
    <form className="editor" onSubmit={save}>
      <p>{recipe.title} · Version {recipe.revision} · {multiplierLabel(scale)}×</p>
      <label>Date cooked<input type="date" value={date} required onChange={event => setDate(event.target.value)} /></label>
      <label>Private cooking note<textarea value={note} rows={3} maxLength={3000} onChange={event => setNote(event.target.value)} /></label>
      <label>Photo of the dish<input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" disabled={busy}
        onChange={event => void attach(event.target.files?.[0])} /></label>
      {photo && <><img className="source-image" src={photo} alt="Dish preview" />
        <button type="button" className="quiet" onClick={() => setPhoto('')}>Remove dish photo</button></>}
      <ErrorText>{error}</ErrorText>
      <div className="actions"><button disabled={busy}>Save cooking entry</button></div>
    </form>
  </Modal>
}

export function LogEntries({ entries }: { entries: CookingEntry[] }) {
  if (!entries.length) return <p>No cooking entries yet.</p>
  return <ul className="simple-list">{entries.map(entry => <li className="panel cooking-entry" key={entry.id}>
    <a href={`/recipes/${entry.recipeId}?revision=${entry.revision}`}>{entry.title} · Version {entry.revision}</a>
    <p><time dateTime={entry.cookedOn}>{entry.cookedOn}</time> · {multiplierLabel(entry.scale)}×</p>
    {entry.note && <p className="report-comment">{entry.note}</p>}
    {entry.hasPhoto && <a href={`/api/cooking-log/${entry.id}/photo`} target="_blank" rel="noreferrer">
      <img className="source-image" loading="lazy" src={`/api/cooking-log/${entry.id}/photo`} alt={`${entry.title} as cooked`} />
    </a>}
  </li>)}</ul>
}

function CookingHistory() {
  const { data, error } = useData<CookingEntry[]>('/cooking-log')
  if (error) return <ErrorText>{error}</ErrorText>
  return data ? <LogEntries entries={data} /> : <p role="status">Opening cooking history…</p>
}

export function PlanPage() {
  const [buy,setBuy]=useState<string[]>()
  const tab = new URLSearchParams(location.search).get('tab')
  return <>
    <h1>Plan &amp; shop</h1>
    <nav className="actions detail-actions" aria-label="Plan and shop">
      <a className="button secondary" href="/plan?tab=pantry" aria-current={tab==='pantry'?'page':undefined}>Pantry &amp; dinner</a>
      <a className="button secondary" href="/plan?tab=week"  aria-current={tab === 'week' ? 'page' : undefined}>Weekly planner</a>
      <a className="button secondary" href="/plan" aria-current={!tab ? 'page' : undefined}>Meal queue</a>
      <a className="button secondary" href="/plan?tab=groceries" aria-current={tab === 'groceries' ? 'page' : undefined}>Groceries</a>
      <a className="button secondary" href="/plan?tab=history" aria-current={tab === 'history' ? 'page' : undefined}>Cooking history</a>
    </nav>
    {buy && <GroceryPicker lines={buy} close={()=>setBuy(undefined)}/>}
    {tab === 'pantry'? <Pantry shop={setBuy}/> : tab === 'week' ? <Calendar /> : tab === 'groceries' ? <Groceries /> : tab === 'history' ? <CookingHistory /> : <MealQueue />}
    <FlagButton context={{ screen: 'Plan & shop' }} />
  </>
}
