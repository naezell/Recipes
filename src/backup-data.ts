import type { RecipeFields } from './recipe'

export interface RecipeBackup {
  id: string
  createdAt: string
  favorite: boolean
  rawText: string
  sourceUrl: string
  coverCount?: number
  photoCount: number
  versions: { recipe: RecipeFields; savedAt: string }[]
}

export interface BackupIndex {
  recipeIds: string[]
  collections: { id: string; name: string; recipeIds: string[] }[]
  queue: { recipeId: string; list: 'want' | 'week'; plannedFor: string | null }[]
  history: { id: string; recipeId: string; revision: number; cookedOn: string; note: string; scale: string; hasPhoto: boolean }[]
}
