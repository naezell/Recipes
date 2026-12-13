import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, message } from './api'
import type { RecipeFields } from './recipe'

export function useData<T>(path: string, token?: string) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setError('')
    api<T>(path, 'GET', undefined, token).then(value => {
      if (active) setData(value)
    }, error => {
      if (active) setError(message(error))
    })
    return () => { active = false }
  }, [path, token])
  return { data, error, setData }
}

export function ErrorText({ children }: { children: string }) {
  return children ? <p className="error" role="alert">{children}</p> : null
}

export function Modal({ title, close, children, className }: { title: string; close: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const dialog = ref.current!
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.showModal()
    return () => dialog.close()
  }, [])
  function dismiss() {
    ref.current?.close()
    opener.current?.focus()
    close()
  }
  return <dialog ref={ref} className={className} aria-label={title} onCancel={event => { event.preventDefault(); dismiss() }}>
    <div className="dialog-heading"><h2>{title}</h2><button type="button" className="quiet" onClick={dismiss}>Close</button></div>
    {children}
  </dialog>
}

export function RecipeContent({ recipe, heading = 'h1', controls, sourceCard }: {
  recipe: Pick<RecipeFields, 'title' | 'category' | 'tags' | 'yield' | 'totalTime' | 'ingredients' | 'directions'> & { notes?: string }
  heading?: 'h1' | 'h3'
  controls?: ReactNode
  sourceCard?: ReactNode
}) {
  const Heading = heading
  const details = [recipe.category, recipe.yield, recipe.totalTime].filter(Boolean)
  return <article className="recipe-content">
    <Heading>{recipe.title}</Heading>
    {details.length > 0 && <p className="metadata">{details.join(' · ')}</p>}
    {recipe.tags.length > 0 && <ul className="tags" aria-label="Tags">{recipe.tags.map((tag, index) => <li key={index}>{tag}</li>)}</ul>}
    {controls}
    <div className="recipe-columns">
      {(recipe.ingredients.length > 0 || sourceCard) && <section>
        {recipe.ingredients.length > 0 && <><h2>Ingredients</h2><ul>{recipe.ingredients.map((line, index) => <li key={index}>{line}</li>)}</ul></>}
        {sourceCard}
      </section>}
      {recipe.directions.length > 0 && <section><h2>Directions</h2><ol>{recipe.directions.map((line, index) => <li key={index}>{line}</li>)}</ol></section>}
    </div>
    {recipe.notes && <section className="recipe-notes"><h2>My notes</h2><p>{recipe.notes}</p></section>}
  </article>
}
