import { useState } from 'react'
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
}
const key = 'cookbook-theme'

function applyTheme(id: string) {
  const root = document.documentElement
  root.dataset.theme = id
  const color = getComputedStyle(root).getPropertyValue('--masthead').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

function initialTheme() {
  try {
    const saved = localStorage.getItem(key)
    if (saved && Object.hasOwn(themes, saved)) return saved
  } catch { /* Storage may be blocked in private browsing. */ }
  return 'radio'
}

const selected = initialTheme()
if (location.pathname !== '/share') {
  document.title = 'Abby’s Recipes'
  const homeTitle = document.createElement('meta')
  homeTitle.name = 'apple-mobile-web-app-title'
  homeTitle.content = document.title
  document.head.append(homeTitle)
  applyTheme(selected)
}

export function ThemePicker() {
  const [theme, setTheme] = useState(selected)
  function choose(id: string) {
    applyTheme(id)
    setTheme(id)
    try { localStorage.setItem(key, id) } catch { /* Keep the current page themed. */ }
  }
  return <label className="theme-picker">Theme <span aria-hidden="true">▾</span>
    <select aria-label="Theme" value={theme} onChange={event => choose(event.target.value)}>
      {Object.entries(themes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  </label>
}
