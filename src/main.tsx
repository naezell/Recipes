import { RecipeInbox } from './inbox'
import { giftRoute, Welcome, PasskeyButton } from './access'
import { Trash } from './gift'
import { ThemePicker, ThemeIcon } from './theme'
import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { api, message } from './api'
import { BookPrint, CollectionPage, CollectionsPage } from './collections'
import { Cookbook } from './cookbook'
import { Detail } from './detail'
import { EditorPage } from './editor'
import { ErrorText, useData } from './ui'
import { FlagButton, ReportInbox } from './reports'
import { PlanPage } from './plan'
import { GuestPage } from './sharing'
import './styles.css'

function SignIn() {
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/session', 'POST', { passphrase })
      location.reload()
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <section className="panel sign-in">
    <div className="season-art" aria-hidden="true" />
    <h1>Open your cookbook</h1>
    <PasskeyButton />
    <form onSubmit={submit}>
      <label>Cookbook passphrase<input required type="password" name="password" autoComplete="current-password" value={passphrase} onChange={event => setPassphrase(event.target.value)} /></label>
      <ErrorText>{error}</ErrorText>
      <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
  </section>
}

function OwnerApp() {
  const { data, error } = useData<{ signedIn: boolean }>('/session')
  const [logoutError, setLogoutError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => { if (event.persisted) location.reload() }
    addEventListener('pageshow', restored)
    return () => removeEventListener('pageshow', restored)
  }, [])
  const { pathname, search } = location
  const recipe = pathname.match(/^\/recipes\/([a-f0-9-]{36})(\/edit)?$/)
  const collection = pathname.match(/^\/collections\/([a-f0-9-]{36})(\/print)?$/)
  const revision = new URLSearchParams(search).get('revision')
  async function logout() {
    setLogoutError('')
    setBusy(true)
    try { await api('/session', 'DELETE'); location.assign('/') }
    catch (error) { setLogoutError(message(error)) }
    finally { setBusy(false) }
  }
  return <>
    <header className="masthead no-print"><div className="wrap">
      <a className="brand" href="/" aria-label="Abby’s Recipes cookbook"><span aria-hidden="true" className="brand-icon"><ThemeIcon /></span>Abby’s Recipes</a>
      <ThemePicker />
      {data?.signedIn && <nav aria-label="Cookbook"><a className="button quiet" href="/collections">Collections</a><a className="button quiet" href="/plan">Plan &amp; shop</a><a className="button quiet" href="/reports">Reports</a><button type="button" className="quiet" disabled={busy} onClick={logout}>Sign out</button></nav>}
    </div></header>
    <main className="wrap">
      <ErrorText>{error || logoutError}</ErrorText>
      {!data && !error && <p role="status">Opening Abby’s Recipes…</p>}
      {giftRoute ? <Welcome /> : data && !data.signedIn && <SignIn />}
      {!giftRoute && data?.signedIn && <>
        {pathname !== '/' && <a className="back no-print" href="/">← My cookbook</a>}
        {pathname === '/inbox' ? <RecipeInbox /> : pathname === '/' ? <Cookbook /> : pathname === '/trash' ? <Trash /> : pathname === '/new' ? <EditorPage /> : recipe?.[2] ? <EditorPage id={recipe[1]} />
          : recipe ? <Detail id={recipe[1]} revision={revision} /> : pathname === '/reports' ? <ReportInbox /> : pathname === '/plan' ? <PlanPage />
            : pathname === '/collections' ? <CollectionsPage />
            : collection?.[2] ? <BookPrint id={collection[1]} /> : collection ? <CollectionPage id={collection[1]} />
            : <><h1>Page not found</h1><FlagButton context={{ screen: 'Page not found' }} /></>}
      </>}
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(location.pathname === '/share' ? <GuestPage /> : <OwnerApp />)
