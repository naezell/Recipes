export interface RecipeFields {
  title: string
  ingredients: string[]
  directions: string[]
  category: string
  tags: string[]
  yield: string
  totalTime: string
  notes: string
}

export interface RecipeCard extends RecipeFields {
  id: string
  revision: number
  favorite: boolean
}
export interface RecipeDetail extends RecipeCard {
  latestRevision: number
  history: { revision: number; savedAt: string }[]
  photoCount: number
}

export const MAX_PHOTOS = 4
export const PHOTO_BYTES = 1_400_000
export const FIELD_LIMITS = {
  title: 160, category: 80, yield: 80, totalTime: 80, notes: 8000,
  ingredients: 500, directions: 2000, tags: 80,
} as const
export const LINE_LIMITS = { ingredients: 120, directions: 120, tags: 32 } as const

export const blankRecipe: RecipeFields = {
  title: '', ingredients: [], directions: [], category: '', tags: [], yield: '', totalTime: '', notes: '',
}
