import {HandsFree} from './hands-free'
import { useEffect, useRef, useState } from 'react'
import type { SharedRecipe } from './recipe'
import { scaleText, cookingStep, displayAmount, normalScale, parseScale, sameAmount, scaleLine, scaleYield, type Amount } from './quantities'
import { Modal } from './ui'

const presets = [
  { value: '0.5', label: '½×' }, { value: '1', label: '1×' },
  { value: '1.5', label: '1½×' }, { value: '2', label: '2×' },
]

export function ScaleControl({ scale, onChange }: { scale: Amount; onChange: (scale: Amount) => void }) {
  const [custom, setCustom] = useState('')
  const parsed = parseScale(custom)
  return <section className="panel scale-control no-print" aria-label="Scale recipe">
    <strong className="scale-label">Scale recipe</strong>
    <div className="scale-presets">
      {presets.map(({ value, label }) => {
        const factor = parseScale(value)!
        return <button type="button" key={value} className="secondary" aria-pressed={sameAmount(scale, factor)}
          onClick={() => { onChange(factor); setCustom('') }}>{label}</button>
      })}
    </div>
    <form className="scale-custom" onSubmit={event => { event.preventDefault(); if (parsed) onChange(parsed) }}>
      <label>Custom multiplier<input inputMode="decimal" maxLength={20} value={custom}
        placeholder="e.g. 1.75" onChange={event => setCustom(event.target.value)} /></label>
      <button className="secondary" disabled={!parsed}>Apply</button>
    </form>
    <p role="status">Showing {displayAmount(scale)}× amounts.</p>
    {!sameAmount(scale, normalScale) && <p>Review any quantities in the instructions that did not change.</p>}
    {custom.trim() && !parsed && <p>Enter a multiplier from 0.01 to 100.</p>}
  </section>
}

export function scaledRecipe<T extends SharedRecipe>(recipe: T, scale: Amount): T {
  if (sameAmount(normalScale, scale)) return recipe
  return { ...recipe, yield: scaleYield(recipe.yield, scale),
    ingredients: recipe.ingredients.map(line => scaleLine(line, scale)),
    directions: recipe.directions.map(step => cookingStep(step, recipe.ingredients, scale).text) }
}

interface Timer {
  id: string
  label: string
  end: number
}

interface Progress {
  step: number
  checked: number[]
  timers: Timer[]
}
const blank: Progress = { step: 0, checked: [], timers: [] }

function readProgress(key?: string): Progress {
  try { return key ? JSON.parse(sessionStorage.getItem(key) ?? 'null') ?? blank : blank }
  catch { return blank }
}

function durations(step: string) {
  const choices: { seconds: number; label: string }[] = []
  for (const match of step.matchAll(/\b(\d{1,3}(?:\.\d+)?)(?:\s*(?:[-–—]|to)\s*(\d{1,3}(?:\.\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi)) {
    const unit = match[3].toLowerCase()
    const multiplier = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1
    for (const amount of [match[1], match[2]].filter(Boolean)) {
      const seconds = Math.round(Number(amount) * multiplier)
      if (seconds > 0 && seconds <= 86_400 && !choices.some(item => item.seconds === seconds)) {
        choices.push({ seconds, label: `${amount} ${unit}` })
      }
    }
  }
  return choices
}

const ingredientAmounts = /((?:\d+\s+)?(?:\d+\/\d+|[¼-¾⅐-⅞])|\d+(?:\.\d+)?)(\s*(?:cups?|tablespoons?|teaspoons?|tbsp|tsp|ounces?|oz|pounds?|lb|grams?|kg|g|ml|liters?|quarts?|pints?)\b)/gi

function CookInstruction({ text }: { text: string }) {
  const parts = []
  let offset = 0
  for (const match of text.matchAll(ingredientAmounts)) {
    const index = match.index
    parts.push(text.slice(offset, index), <strong key={index}>{match[0]}</strong>)
    offset = index + match[0].length
  }
  return <p className="cook-instruction">{parts}{text.slice(offset)}</p>
}

export function CookMode({ recipe, scale, storageKey, close, onMade }: {
  recipe: SharedRecipe
  scale: Amount
  storageKey?: string
  close: () => void
  onMade?: () => void
}) {
  const [progress, setProgress] = useState(() => readProgress(storageKey))
  const [now, setNow] = useState(Date.now)
  const [awake, setAwake] = useState(false)
  const [notice, setNotice] = useState('')
  const audio = useRef<AudioContext | undefined>(undefined)
  const announced = useRef(new Set<string>())
  const { step, checked, timers } = progress
  const recipeView = scaledRecipe(recipe, scale)
  const current = Math.min(step, Math.max(0, recipe.directions.length - 1))
  const instruction = cookingStep(recipe.directions[current] ?? '', recipe.ingredients, scale)
  const timeOptions = durations(recipe.directions[current] ?? '')
  useEffect(() => {
    if (storageKey) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(progress))
        const [,id,rev] = storageKey.split(':')
        sessionStorage.setItem('last-cook', JSON.stringify({id,revision:Number(rev),scale:scaleText(scale)}))
      } catch { /* storage is optional */ }
    }
  }, [storageKey, progress, scale])
  useEffect(() => {
    if (!timers.length) return
    const tick = () => {
      const time = Date.now()
      setNow(time)
      for (const timer of timers) {
        if (time < timer.end || announced.current.has(timer.id)) continue
        announced.current.add(timer.id)
        const context = audio.current
        if (context?.state !== 'running') continue
        const oscillator = context.createOscillator()
        const volume = context.createGain()
        volume.gain.value = 0.12
        oscillator.frequency.value = 660
        oscillator.connect(volume).connect(context.destination)
        oscillator.start()
        oscillator.stop(context.currentTime + 0.4)
      }
    }
    tick()
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [timers])
  useEffect(() => () => { void audio.current?.close().catch(() => {}) }, [])
  useEffect(() => {
    if (!awake || !('wakeLock' in navigator)) return
    let active = true
    let requesting = false
    let lock: WakeLockSentinel | undefined
    async function request() {
      if (!active || requesting || (lock && !lock.released) || document.visibilityState !== 'visible') return
      requesting = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (active) lock = next
        else await next.release()
      } catch {
        if (active) setNotice('This browser could not keep the screen awake.')
      } finally { requesting = false }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', request)
      void lock?.release().catch(() => {})
    }
  }, [awake])

  function enableTimers() {
    try {
      if ('AudioContext' in window) {
        audio.current ??= new AudioContext()
        void audio.current.resume().catch(() => {})
      }
    } catch { /* the visual timer remains available */ }
  }

  function start(seconds: number, label: string) {
    enableTimers()
    setNow(Date.now())
    setProgress(old => old.timers.length>=8 ? old : ({ ...old, timers: [...old.timers, { id: crypto.randomUUID(), label, end: Date.now() + seconds * 1000 }] }))
  }

  return <Modal title="Cook mode" close={close} className="cook-dialog">
    <div className="cook-mode">
      <h3 className="cook-title">{recipe.title}</h3>
      <p className="metadata">{displayAmount(scale)}× amounts{recipeView.yield && ` · ${recipeView.yield}`}</p>
      {'wakeLock' in navigator && <label className="check">
        <input type="checkbox" checked={awake} onChange={event => { setNotice(''); setAwake(event.target.checked) }} />Keep screen awake
      </label>}
      <HandsFree onEnable={enableTimers} run={action=>{
        if(!action)return 'Try “next step” or “set a five minute timer”.'
        if(action==='next'||action==='back'){
          const target=current+(action==='next'?1:-1)
          if(target<0 || target>=recipe.directions.length)return 'No more steps in that direction.'
          setProgress(old=>({...old,step:target}))
          return 'Step '+(target+1)+' of '+recipe.directions.length
        }
        if(action==='repeat')return instruction.text || 'No directions for this recipe.'
        const timer=action==='timer' ? timeOptions.length===1 ? timeOptions[0] : null : action
        if(!timer || typeof timer==='string')return 'Give a duration, like “set a ten minute timer”.'
        if(timers.length>=8)return 'Clear a timer first.'
        start(timer.seconds,timer.label)
        return 'Timer started for '+timer.label
      }}/>
      {notice && <p role="status">{notice}</p>}
      {recipe.directions.length > 0 && <section className="panel cook-step">
        <p className="cook-step-number">Step {current + 1} of {recipe.directions.length}</p>
        <progress className="cook-progress" aria-label="Recipe progress" max={recipe.directions.length} value={current + 1} />
        <CookInstruction text={instruction.text} />
        {instruction.relevant.length > 0 && <details>
          <summary>Ingredients in this step · recipe totals</summary>
          <ul>{instruction.relevant.map(index => <li key={index}>{recipeView.ingredients[index]}</li>)}</ul>
        </details>}
        <div className="actions">{timeOptions.map(option => <button type="button" className="secondary" key={option.seconds}
          disabled={timers.length >= 8} onClick={() => start(option.seconds, option.label)}>Start {option.label} timer</button>)}</div>
      </section>}
      {timers.length > 0 && <section aria-label="Cooking timers">
        <h3>Timers</h3>
        <ul className="simple-list">{timers.map(timer => {
          const seconds = Math.max(0, Math.ceil((timer.end - now) / 1000))
          const display = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
          return <li className="cook-timer" key={timer.id}><div><span>{timer.label}</span>
            {seconds ? <strong className="timer-value">{display}</strong> : <strong className="timer-value" role="status">Done</strong>}</div>
            <button type="button" className="quiet" aria-label={`Clear ${timer.label} timer`}
              onClick={() => setProgress(old => ({ ...old, timers: old.timers.filter(item => item.id !== timer.id) }))}>Clear</button></li>
        })}</ul>
        <small>Keep Abby’s Recipes open if you need the timer to sound.</small>
      </section>}
      {recipe.directions.length > 0 &&
        <nav className="actions cook-navigation" aria-label="Cooking steps">
          <button type="button" className="secondary" disabled={current === 0}
            onClick={() => setProgress(old => ({ ...old, step: current - 1 }))}>Previous step</button>
          <button className="cook-next" type="button" disabled={current === recipe.directions.length - 1}
            onClick={() => setProgress(old => ({ ...old, step: current + 1 }))}>Next step</button>
        </nav>}
      {recipe.ingredients.length > 0 && <details className="panel">
        <summary>Ingredient checklist ({checked.length}/{recipe.ingredients.length})</summary>
        {recipeView.ingredients.map((line, index) => <label className="check" key={index}>
          <input type="checkbox" checked={checked.includes(index)} onChange={event => {
            const flag = event.target.checked
            setProgress(old => ({ ...old, checked: flag ? [...old.checked, index] : old.checked.filter(item => item !== index) }))
          }} />{line}
        </label>)}
      </details>}
      {onMade && <button type="button" onClick={onMade}>Made it</button>}
    </div>
  </Modal>
}
