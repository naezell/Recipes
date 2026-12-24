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
  coverCount?: number
  dishPhotoId?: string | null
}
export interface RecipeDetail extends RecipeCard {
  latestRevision: number
  history: { revision: number; savedAt: string }[]
  photoCount: number
  sourceUrl: string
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

export type SharedRecipe = Omit<RecipeFields, 'notes'> & { notes?: string }
export interface ShareLink {
  id: string
  token: string
  revision: number
  includeNotes: boolean
  createdAt: string
}
export function sharedRecipe(recipe: RecipeFields, includeNotes: boolean): SharedRecipe {
  return {
    title: recipe.title, ingredients: recipe.ingredients, directions: recipe.directions,
    category: recipe.category, tags: recipe.tags, yield: recipe.yield, totalTime: recipe.totalTime,
    ...(includeNotes ? { notes: recipe.notes } : {}),
  }
}

export const reportCategories = ['Wrong quantity', 'Unclear step', 'Scan mistake', 'App issue'] as const
export const reportScreens = ['Cookbook', 'Add recipe', 'Scan', 'Recipe', 'Edit recipe', 'Share', 'Reports', 'Shared recipe', 'Shared cookbook', 'Collections', 'Collection', 'Print cookbook', 'Plan & shop', 'Page not found'] as const
export type ReportScreen = typeof reportScreens[number]
export type ReportStatus = 'open' | 'resolved'
export interface ProblemReport {
  id: string
  category: typeof reportCategories[number]
  comment: string
  screen: ReportScreen
  recipeId: string | null
  revision: number | null
  recipeTitle: string | null
  status: ReportStatus
  createdAt: string
}
