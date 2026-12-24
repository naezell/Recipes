import { useState } from 'react'
import {
  startRegistration, startAuthentication, browserSupportsWebAuthn,
  type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { api, message } from './api'
import { ErrorText, useData } from './ui'

const prefix='/access/'
export const giftRoute=location.pathname==='/christmas'
const code=giftRoute ? location.hash.slice(1) : ''
if(giftRoute && location.hash) history.replaceState(null,'','/christmas')

export function Welcome() {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function open(){
    setBusy(true)
    try {
      await api(prefix+'open','POST',{code})
      try {
        localStorage.removeItem('christmas-note-2026')
        sessionStorage.removeItem('christmas-note-2026')
        localStorage.setItem('cookbook-theme-mode','auto')
        sessionStorage.setItem('gift-welcome','1')
      } catch { /* cookies still carry the session */ }
      location.replace('/')
    }catch(e){setError(message(e));setBusy(false)}
  }
  return <section className="welcome panel">
    <div className="season-art" aria-hidden="true" />
    <div className="welcome-copy">
      <h1>Merry Christmas, Abby</h1>
      {code ? <>
        <p>A little something for your kitchen, with love from Nate.</p>
        <button type="button" disabled={busy} onClick={open}>{busy?'Opening…':'Open My Gift'}</button>
      </> : <p>Scan the code inside your card again, or sign in to your cookbook.</p>}
      <ErrorText>{error}</ErrorText>
      <p><a href="/">Already opened it? Sign in</a></p>
    </div>
  </section>
}

export function PasskeyButton({register=false,onDone}:{register?:boolean;onDone?:()=>void}) {
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [label,setLabel]=useState('')
  const [saved,setSaved]=useState(false)
  if(!browserSupportsWebAuthn()) return register ? <p>Passkeys are unavailable here. Try Safari on your iPhone.</p> : null
  async function run(){
    setBusy(true)
    setError('')
    try{
      if(register){
        const optionsJSON=await api<PublicKeyCredentialCreationOptionsJSON>(prefix+'register/start','POST',{})
        const response=await startRegistration({optionsJSON})
        await api(prefix+'register/finish','POST',{response,label})
        setSaved(true)
        onDone?.()
      }else{
        const optionsJSON=await api<PublicKeyCredentialRequestOptionsJSON>(prefix+'login/start','POST',{})
        const response=await startAuthentication({optionsJSON})
        await api(prefix+'login/finish','POST',{response})
        location.reload()
      }
    }catch(e){
      setError(e instanceof Error && (e.name==='NotAllowedError'||e.name==='WebAuthnError') ?
        'Passkey canceled or unavailable. You can try again or use the cookbook passphrase.' : message(e))
    }finally{setBusy(false)}
  }
  if(saved) return <p role="status">Passkey saved. Next time, choose Use a passkey.</p>
  return <div className="passkey">
    {register && <label>Passkey name (optional)<input placeholder="My iPhone" value={label} maxLength={48} onChange={e=>setLabel(e.target.value)}/></label>}
    <button type="button" disabled={busy} onClick={run}>{busy?'Please wait…':register?'Set up a passkey':'Use a passkey'}</button>
    <ErrorText>{error}</ErrorText>
  </div>
}

type AccessData={gift?:{expires:number;claimed:number|null;revoked:number|null};keys:{id:string;label:string;created:number}[]}
export function AccessPanel(){
  const {data,error,setData}=useData<AccessData>(prefix+'settings')
  const [password,setPassword]=useState('')
  const [notice,setNotice]=useState('')
  const gift=data?.gift
  async function revoke(id?:string){
    if(!confirm(id?'Remove this passkey and end its sessions?':'Disable the gift card and sign out sessions and remove passkeys created through it?'))return
    try{
      await api(prefix+'revoke','POST',{passphrase:password,id,gift:!id})
      location.reload()
    }catch(e){setNotice(message(e))}
  }
  return <details className="panel toolbox no-print">
    <summary>Passkeys &amp; gift access</summary>
    <p>Save a passkey on your personal device within 15 minutes of signing in. On iPhone you can use Face ID, Touch ID or your device passcode.</p>
    <PasskeyButton register onDone={()=>{void api<AccessData>(prefix+'settings').then(setData).catch(e=>setNotice(message(e)))}}/>
    <ErrorText>{error || notice}</ErrorText>
    {data && <>
      <h3>Manage access</h3>
      <p>Removing access requires your household passphrase.</p>
      <label>Confirm cookbook passphrase<input type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {data.keys.map(k=><p key={k.id}>{k.label} · {new Date(k.created).toLocaleDateString()} <button type="button" className="secondary" disabled={!password} onClick={()=>revoke(k.id)}>Remove passkey</button></p>)}
      {gift && <p>Christmas gift · {gift.revoked?'Revoked':gift.claimed?'Opened':gift.expires<=Date.now()?'Expired':'Ready to open'}
        {!gift.revoked && <button type="button" disabled={!password} className="secondary" onClick={()=>revoke()}>Revoke gift access</button>}
      </p>}
    </>}
  </details>
}
