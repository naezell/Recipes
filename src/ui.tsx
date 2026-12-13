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

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <div className="dialog-heading"><h2>{title}</h2><button type="button" className="quiet" onClick={close}>Close</button></div>
    {children}
  </dialog>
}

export function RecipeContent({ recipe, heading = 'h1' }: {
  recipe: Pick<RecipeFields, 'title' | 'category' | 'tags' | 'yield' | 'totalTime' | 'ingredients' | 'directions'> & { notes?: string }
  heading?: 'h1' | 'h3'
}) {
  const Heading = heading
  const details = [recipe.category, recipe.yield, recipe.totalTime].filter(Boolean)
  return <article className="recipe-content">
    <Heading>{recipe.title}</Heading>
    {details.length > 0 && <p className="metadata">{details.join(' · ')}</p>}
    {recipe.tags.length > 0 && <ul className="tags" aria-label="Tags">{recipe.tags.map((tag, index) => <li key={index}>{tag}</li>)}</ul>}
    <div className="recipe-columns">
      {recipe.ingredients.length > 0 && <section><h2>Ingredients</h2><ul>{recipe.ingredients.map((line, index) => <li key={index}>{line}</li>)}</ul></section>}
      {recipe.directions.length > 0 && <section><h2>Directions</h2><ol>{recipe.directions.map((line, index) => <li key={index}>{line}</li>)}</ol></section>}
    </div>
    {recipe.notes && <section className="recipe-notes"><h2>My notes</h2><p>{recipe.notes}</p></section>}
  </article>
}
