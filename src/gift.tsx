import { PasskeyButton } from './access'
import { useEffect, useState } from 'react'
import { api, message } from './api'
import { Modal, ErrorText, useData } from './ui'
import type { RecipeCard } from './recipe'

const opened = 'christmas-note-2026'
export function Gift() {
  const [visible, setVisible] = useState(() => {
    try { return !localStorage.getItem(opened) && !sessionStorage.getItem(opened) } catch { return false }
  })
  const [offer,setOffer]=useState(()=>{try{return sessionStorage.getItem('gift-welcome')==='1'}catch{return false}})
  function skip(){
    setOffer(false)
    try{sessionStorage.removeItem('gift-welcome')}catch{}
  }
  function dismiss() {
    setVisible(false)
    try { sessionStorage.setItem(opened,'1'); localStorage.setItem(opened,'1') } catch { /* optional */ }
  }
  return <>
    <button type="button" className="quiet" onClick={() => setVisible(true)}>Christmas letter</button>
    {visible && <Letter close={dismiss} />}
    {!visible && offer && <Modal title="Make next time easy" close={skip}>
      <p>On your own iPhone, save a passkey to sign in with Face ID or your device passcode. Your gift code works only once.</p>
      <PasskeyButton register onDone={()=>{try{sessionStorage.removeItem('gift-welcome')}catch{}}}/>
      <button className="quiet" onClick={skip}>Continue to my cookbook</button>
    </Modal>}
  </>
}

function Letter({close}: {close: () => void}) {
  const {data,error} = useData<{message:string;signature:string}>('/dedication')
  return <Modal title="Merry Christmas, Abby" className="letter" close={close}>
    <div aria-hidden="true" className="ornament">✦　♥　✦</div>
    <ErrorText>{error}</ErrorText>
    {data ? <><p style={{whiteSpace:'pre-line'}}>{data.message}</p><p className="signature">{data.signature}</p></> : !error && <p>Opening your letter…</p>}
    <button type="button" onClick={close}>Open My Cookbook</button>
  </Modal>
}

export function Trash() {
  const {data, error, setData} = useData<{ticket:string; title:string; expires:number}[]>('/trash')
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  async function change(ticket:string, title:string, restore:boolean) {
    if (!restore && !confirm('Permanently delete “'+title+'” and all its versions and photos? This cannot be undone.')) return
    setBusy(true)
    try {
      await api('/trash/'+ticket,restore?'POST':'DELETE')
      setData(old=>old?.filter(row=>row.ticket!==ticket))
      setNotice(title+(restore?' restored.':' permanently deleted.'))
    } catch(e) { setNotice(message(e)) }
    finally { setBusy(false) }
  }
  return <>
    <h1>Recently Deleted</h1>
    <p>Recover recipes, versions, photos and cooking history for 30 days. Guest links stay disabled. Add restored recipes back to collections and meal plans separately.</p>
    <ErrorText>{error}</ErrorText><p role="status">{notice}</p>
    {data?.length===0 && <p>No recipes to recover.</p>}
    {data?.map(({ticket,title,expires})=><section key={ticket} className="panel">
      <h2>{title}</h2><p>Recover until {new Date(expires*1000).toLocaleString()}</p>
      <div className="actions">
        <button disabled={busy} onClick={()=>change(ticket,title,true)}>Restore recipe</button>
        <button className="delete-recipe" disabled={busy} onClick={()=>change(ticket,title,false)}>Delete permanently</button>
      </div>
    </section>)}
  </>
}

function historyIds(): string[] {
  try { return JSON.parse(localStorage.getItem('recent-recipes') || '[]').filter((v:unknown)=>typeof v==='string') }
  catch { return [] }
}
export function useVisit(id:string, ready:boolean) {
  useEffect(()=>{
    if (!ready) return
    try { localStorage.setItem('recent-recipes', JSON.stringify([id,...historyIds().filter(v=>v!==id)].slice(0,5))) } catch { /* optional */ }
  },[id,ready])
}

export function Recent({recipes}: {recipes:RecipeCard[]}) {
  const [ids,setIds]=useState(historyIds)
  const recent = ids.flatMap(id=>recipes.filter(r=>r.id===id))
  let current: {id:string;revision:number;scale:string}|undefined
  try { current=JSON.parse(sessionStorage.getItem('last-cook') || 'null') } catch { /* optional */ }
  const active=recipes.find(r=>r.id===current?.id && r.revision===current?.revision)
  return <>
    {active && current && <a className="button resume" href={'/recipes/'+active.id+'?cook=1&scale='+encodeURIComponent(current.scale)}>Continue cooking · {active.title}</a>}
    {!!recent.length && <details className="recents">
      <summary>Recently viewed</summary>
      {recent.map(r=><a key={r.id} href={'/recipes/'+r.id}>{r.title}</a>)}
      <button className="quiet" onClick={()=>{setIds([]);try{localStorage.removeItem('recent-recipes')}catch{}}}>Clear history</button>
    </details>}
  </>
}
