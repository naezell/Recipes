import { AccessPanel } from './access'
import { Gift, Recent } from './gift'
import { ThemeIcon } from './theme'
import { useState } from 'react'
import { api, message } from './api'
import type { CollectionSummary } from './household'
import type { RecipeCard } from './recipe'
import { FlagButton } from './reports'
import { ErrorText, useData } from './ui'

export function Favorite({ recipe, onChange }: { recipe: RecipeCard; onChange: (favorite: boolean) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function toggle() {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ favorite: boolean }>(`/recipes/${recipe.id}/favorite`, 'PUT', { favorite: !recipe.favorite })
      onChange(result.favorite)
    } catch (error) { setError(message(error)) }
    finally { setBusy(false) }
  }
  return <div>
    <button className="favorite quiet" type="button" disabled={busy} aria-pressed={recipe.favorite} aria-label={`Favorite ${recipe.title}`} onClick={toggle}>
      <span aria-hidden="true">{recipe.favorite ? '♥' : '♡'}</span>
    </button>
    <ErrorText>{error}</ErrorText>
  </div>
}

export function Cookbook() {
  const { data, error, setData } = useData<RecipeCard[]>('/recipes')
  const { data: collections } = useData<CollectionSummary[]>('/collections')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [tag, setTag] = useState('')
  const [bulkStatus, setBulkStatus] = useState('')
  const [bulkError, setBulkError] = useState('')
  const [bulkBusy, setBulkBusy] = useState(false)
  async function applyTag() {
    setBulkError('')
    setBulkStatus('')
    setBulkBusy(true)
    try {
      const result = await api<{ updated: number }>('/recipes/bulk-tag', 'POST', { ids: selected, tag })
      setBulkStatus(`Tagged ${result.updated} recipes.`)
      setTag('')
      setSelected([])
      setData(await api<RecipeCard[]>('/recipes'))
    } catch (error) { setBulkError(message(error)) }
    finally { setBulkBusy(false) }
  }
  const terms = query.trim().toLowerCase().split(/\s+/)
  const categories = [...new Set(data?.map(recipe => recipe.category).filter(Boolean))].sort()
  const matches = data?.filter(recipe => {
    const text = [recipe.title, ...recipe.tags, ...recipe.ingredients].join(' ').toLowerCase()
    return (!favorites || recipe.favorite) && (!category || recipe.category === category) && terms.every(term => text.includes(term))
  })
  return <>
    <header className="cookbook-cover">
      <div className="cover-copy">
        <h1>My cookbook</h1>
        <div className="actions">
          <a className="button" href="/new">Add recipe</a>
          <a className="button secondary" href="/inbox">Recipe Inbox</a>
          <a className="button secondary" href="/new?scan=1">Scan</a>
          <a className="button quiet" href="/new?batch=1">Scan a stack</a>
        </div>
      </div>
      <div className="season-art" aria-hidden="true" />
      <img className="cover-photo" src="/cookbook-cover.webp" alt="" width={864} height={576} fetchPriority="high" />
    </header>
    {data && <Recent recipes={data} />}
    <div className="filters">
      <label>Search<input type="search" placeholder="Title, ingredient, or tag" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>{categories.map(option => <option key={option}>{option}</option>)}
      </select></label>
      <button type="button" className="secondary" aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>Favorites</button>
    </div>
    <ErrorText>{error}</ErrorText>
    {!data && !error && <p role="status">Opening your cookbook…</p>}
    {data?.length === 0 && <div className="panel empty"><h2>Your recipe box is empty</h2><p>Scan a recipe card or add a recipe by hand.</p></div>}
    {!!data?.length && matches?.length === 0 && <p role="status">No recipes match these filters.</p>}
    {!!data?.length && <div className="actions">
      <button className="quiet" type="button" aria-expanded={selecting} onClick={() => { setSelecting(!selecting); setSelected([]) }}>
        {selecting ? 'Stop selecting' : 'Tag multiple recipes'}
      </button>
    </div>}
    {selecting && <form className="scale-custom" onSubmit={event => { event.preventDefault(); void applyTag() }}>
      <label>Tag for selected recipes<input maxLength={80} value={tag} onChange={event => setTag(event.target.value)} /></label>
      <button disabled={bulkBusy || !selected.length || !tag.trim()}>Apply tag ({selected.length})</button>
    </form>}
    <ErrorText>{bulkError}</ErrorText>
    {bulkStatus && <p role="status">{bulkStatus}</p>}
    <ul className="cards">
      {matches?.map(recipe => <li className="panel card" key={recipe.id}>
        <a href={`/recipes/${recipe.id}`}>
          {recipe.coverCount ? <img className="recipe-card-photo" loading="lazy" src={`/api/recipes/${recipe.id}/covers/1`} alt="" /> : recipe.dishPhotoId && <img className="recipe-card-photo" loading="lazy" src={`/api/cooking-log/${recipe.dishPhotoId}/photo`} alt="" />}
          {recipe.category && <span className="card-category">{recipe.category}</span>}
          <strong>{recipe.title}</strong>
          {recipe.totalTime && <span>{recipe.totalTime}</span>}
        </a>
        {selecting && <label className="check"><input type="checkbox" aria-label={`Select ${recipe.title}`}
          checked={selected.includes(recipe.id)} disabled={bulkBusy || (selected.length >= 100 && !selected.includes(recipe.id))}
          onChange={event => setSelected(event.target.checked ? [...selected, recipe.id] : selected.filter(id => id !== recipe.id))} /></label>}
        <Favorite recipe={recipe} onChange={favorite => setData(data?.map(item => item.id === recipe.id ? { ...item, favorite } : item))} />
      </li>)}
    </ul>
    <section className="cookbook-shelf" aria-labelledby="shelf-title">
      <div className="actions shelf-heading"><h2 id="shelf-title">Family collections</h2><a href="/collections">View collections</a></div>
      {collections && collections.length > 0 && <ul className="cards collection-shelf">
        {collections.slice(0, 4).map(book => <li key={book.id}>
          <a className="collection-cover" href={`/collections/${book.id}`}>
            <strong>{book.name}</strong><span>{book.count} {book.count === 1 ? 'recipe' : 'recipes'}</span>
          </a>
        </li>)}
      </ul>}
    </section>
    <div className="actions no-print"><a href="/trash">Recently Deleted</a><Gift /></div>
    <details className="toolbox no-print"><summary>iPhone Home Screen icon</summary>
      <ThemeIcon /><p>Choose a theme, then in Safari tap Share → Add to Home Screen. To refresh an older icon, add the new one first. iOS may keep an installed icon when the cookbook theme changes.</p>
    </details>
    <AccessPanel />
    <FlagButton context={{ screen: 'Cookbook' }} />
  </>
}
