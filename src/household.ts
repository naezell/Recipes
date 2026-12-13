export interface GroceryLine {
  id: string
  line: string
  checked: boolean
}

export interface MealEntry {
  recipeId: string
  title: string
  list: 'want' | 'week'
  plannedFor: string | null
}

export interface CookingEntry {
  id: string
  recipeId: string
  revision: number
  title: string
  cookedOn: string
  note: string
  scale: string
  hasPhoto: boolean
}

export function localDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export interface CollectionSummary {
  id: string
  name: string
  count: number
}

export interface CollectionRecipe {
  id: string
  revision: number
  title: string
}

export interface Collection extends CollectionSummary {
  recipes: CollectionRecipe[]
}

export interface CollectionLink {
  id: string
  token: string
  includeNotes: boolean
  includePhotos: boolean
}

export interface BookCard {
  position: number
  recipe: import('./recipe').SharedRecipe
  photoCount?: number
}

export interface Book {
  name: string
  recipes: BookCard[]
}

export interface OwnerBook extends Book {
  recipes: (BookCard & { id: string; revision: number })[]
}
