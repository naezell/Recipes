import { useEffect, useState } from "react"
import { holidays, seasonalTheme } from "./holidays"
import './themes.css'

const themes = {
  radio: 'Recipe Radio · Plum & lime',
  sunday: 'Sunday Table · Olive & cream',
  test: 'Modern Test Kitchen · Charcoal & amber',
  tin: 'Recipe Tin · Slate blue & red',
  market: 'Market Day · Sage & rose',
  editorial: 'The Recipe Edit · Cobalt & white',
  diner: 'Blue Plate Special · Cherry & cream',
  passport: 'Kitchen Passport · Teal & parchment',
  sticker: 'Sticker Kitchen · Pink & butter yellow',
  pixel: 'Pixel Pantry · Mint & navy',
  lavender: 'Lavender Fields · Lavender & ivory',
}
const key = 'cookbook-theme'

const modeKey = 'cookbook-theme-mode'

function preferences() {
  let everyday = 'radio'
  try {
    const saved = localStorage.getItem(key)
    if (saved && Object.hasOwn(themes, saved)) everyday = saved
    const mode = localStorage.getItem(modeKey)
    if (mode && (Object.hasOwn(holidays, mode) || Object.hasOwn(themes, mode))) return { mode, everyday }
  } catch { /* Storage may be blocked in private browsing. */ }
  return { mode: 'auto', everyday }
}

function applyTheme({ mode, everyday }: ReturnType<typeof preferences>) {
  const id = location.pathname === '/christmas' ? 'christmas' : mode === 'auto' ? seasonalTheme(new Date()) ?? everyday : mode
  const root = document.documentElement
  root.dataset.theme = id
  for (const rel of ["apple-touch-icon","icon"]) {
    const link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`) ?? document.createElement("link")
    link.rel=rel
    link.sizes.value="180x180"
    link.href="/marks/"+id+".png"
    if (!link.isConnected) document.head.append(link)
  }
  root.toggleAttribute('data-holiday', Object.hasOwn(holidays, id))
  const color = getComputedStyle(root).getPropertyValue('--masthead').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

const selected = preferences()
if (location.pathname !== '/share') {
  document.title = 'Abby’s Recipes'
  const homeTitle = document.createElement('meta')
  homeTitle.name = 'apple-mobile-web-app-title'
  homeTitle.content = document.title
  document.head.append(homeTitle)
  applyTheme(selected)
}

export function ThemePicker() {
  const [choice, setChoice] = useState(selected)
  useEffect(() => {
    let timer: number
    function refresh() {
      clearTimeout(timer)
      applyTheme(choice)
      const now = new Date()
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = window.setTimeout(refresh, tomorrow.getTime() - now.getTime() + 50)
    }
    function sync() { setChoice(preferences()) }
    refresh()
    window.addEventListener('storage', sync)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', sync)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [choice])

  function choose(mode: string) {
    const everyday = Object.hasOwn(themes, mode) ? mode : choice.everyday
    setChoice({ mode, everyday })
    try {
      localStorage.setItem(key, everyday)
      localStorage.setItem(modeKey, mode)
    } catch { /* Keep the current page themed. */ }
  }
  const fallback = themes[choice.everyday as keyof typeof themes].split(' · ')[0]
  return <label className="theme-picker">Theme <span aria-hidden="true">▾</span>
    <select aria-label="Theme" value={choice.mode} onChange={event => choose(event.target.value)}>
      <option value="auto">Automatic holidays · {fallback} between holidays</option>
      <optgroup label="Holiday themes">
        {Object.entries(holidays).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </optgroup>
      <optgroup label="Everyday themes">
        {Object.entries(themes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </optgroup>
    </select>
  </label>
}

export function ThemeIcon() {
  const [id,setId] = useState(document.documentElement.dataset.theme)
  useEffect(()=>{
    const refresh = () => setId(document.documentElement.dataset.theme)
    const observer = new MutationObserver(refresh)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})
    refresh()
    return ()=>observer.disconnect()
  },[])
  return <img className="tool-logo" alt="" src={'/marks/'+id+'.png'} />
}
