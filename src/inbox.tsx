import { useEffect, useRef, useState } from 'react'
import { api, message } from './api'
import { ErrorText, useData } from './ui'
import { EditorPage } from './editor'

type Entry={id:string;url:string;added:number}
const prefix=location.origin+'/inbox#'
function sharedURL(){
  const input=location.hash.slice(1)
  if(/^https:\/\//i.test(input)) return input
  try { return decodeURIComponent(input) } catch { return input }
}

export function RecipeInbox(){
  const {data,error,setData}=useData<Entry[]>('/inbox')
  const [url,setURL]=useState(sharedURL)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [duplicate,setDuplicate]=useState('')
  const [copied,setCopied]=useState(false)
  const started=useRef(false)
  const id=new URLSearchParams(location.search).get('item')
  const selected=data?.find(row=>row.id===id)
  async function add(){
    if(busy || !url.trim())return
    setBusy(true);setNotice('');setDuplicate('')
    try{
      const result=await api<{id:string;duplicate?:string}>('/inbox','POST',{url:url.trim()})
      if(result.duplicate){
        history.replaceState(null,'','/inbox')
        setDuplicate(result.duplicate)
      }else{
        location.replace('/inbox?item='+result.id)
      }
    }catch(e){setNotice(message(e))}
    finally{setBusy(false)}
  }
  useEffect(()=>{
    const reload=()=>{if(!id && location.hash)location.reload()}
    window.addEventListener('hashchange',reload)
    if(!id && location.hash && !started.current){
      started.current=true
      void add()
    }
    return ()=>window.removeEventListener('hashchange',reload)
  },[])
  async function remove(entry:Entry){
    if(!confirm('Remove this link from the Inbox? Saved recipes will stay in your cookbook.'))return
    try {
      await api('/inbox/'+entry.id,'DELETE')
      setData(rows=>rows?.filter(row=>row.id!==entry.id))
    }catch(e){setNotice(message(e))}
  }
  if(id)return <>
    <a className="back" href="/inbox">← Recipe Inbox</a>
    {selected ? <>
      <p>Saved in your Inbox until you save the recipe. <a href={selected.url} target="_blank" rel="noreferrer">View original</a></p>
      <EditorPage inbox={selected} />
    </> : <p>{error || (data?'This link has already been saved or removed.':'Opening your link…')}</p>}
  </>
  return <div className="recipe-inbox">
    <h1>Recipe Inbox</h1>
    <p>Share from your iPhone or paste a link. Keep it here until you’re ready to cook.</p>
    <form className="panel editor" onSubmit={e=>{e.preventDefault();void add()}}>
      <label>Instagram, TikTok or recipe website<input type="url" required maxLength={1500} placeholder="https://…" disabled={busy}
        value={url} onChange={e=>{setURL(e.target.value);setDuplicate('')}} /></label>
      <button disabled={busy||!url.trim()}>{busy?'Saving link…':'Save link & import'}</button>
      {duplicate && <p role="status">Already in your cookbook. <a href={'/recipes/'+duplicate}>View saved recipe</a></p>}
      <ErrorText>{notice}</ErrorText>
    </form>
    <details className="panel">
      <summary>Set up “Save to Abby’s Recipes” on iPhone</summary>
      <ol>
        <li>Open Shortcuts, tap + and name it “Save to Abby’s Recipes”. In Details, enable Show in Share Sheet. Accept URLs and Text.</li>
        <li>Add Get URLs from Input using Shortcut Input. Add Get Item from List and choose First Item.</li>
        <li>Add Text. Paste the prefix below, then insert the Item from List variable immediately after the # with no space.</li>
        <li>Add Open URLs using the Text result. Save the shortcut.</li>
      </ol>
      <code>{prefix}</code>
      <button className="secondary" onClick={async()=>{
        try{await navigator.clipboard.writeText(prefix);setCopied(true)}
        catch{setNotice('Select and copy the prefix manually.')}
      }}>{copied?'Copied':'Copy prefix'}</button>
      <p>In Instagram, tap Share → Share to… → Save to Abby’s Recipes. Your browser may ask you to sign in at {location.hostname} first. Only public recipe text can be imported automatically.</p>
    </details>
    <ErrorText>{error}</ErrorText>
    <h2>Saved links{data && ' · '+data.length}</h2>
    {data?.length===0 && <p>No links yet. The next recipe you share will appear here.</p>}
    {data?.map(entry=>{
      const link=new URL(entry.url)
      return <article className="panel" key={entry.id}>
        <strong>{link.hostname.replace(/^www\./,'')}</strong> · {new Date(entry.added).toLocaleDateString()}
        <p><a target="_blank" rel="noreferrer" href={entry.url}>{link.pathname}</a></p>
        <div className="actions"><a className="button" href={'/inbox?item='+entry.id}>Open &amp; retry</a>
          <button className="quiet" onClick={()=>void remove(entry)}>Remove</button></div>
      </article>
    })}
  </div>
}
