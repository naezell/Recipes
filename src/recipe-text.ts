import type { RecipeFields } from './recipe'

export function recipeText(recipe: RecipeFields, includeNotes: boolean) {
  const { title, yield: servings, totalTime, ingredients, directions, notes } = recipe
  return [
    title,
    [servings && 'Yield: ' + servings, totalTime && 'Total time: ' + totalTime].filter(Boolean).join('\n'),
    ingredients.length && ['Ingredients', ...ingredients.map(line => '• ' + line)].join('\n'),
    directions.length && ['Directions', ...directions.map((line, i) => (i + 1) + '. ' + line)].join('\n'),
    includeNotes && notes && 'Notes\n' + notes,
  ].filter(Boolean).join('\n\n')
}
