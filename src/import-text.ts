import { blankRecipe, type RecipeFields } from './recipe.ts'

const heading = /^(ingredients?|directions?|instructions?|method|preparation|steps|notes?|tips?)\s*(?::\s*(.*))?$/i
const quantity = /^\s*(?:(?:[-•*]\s*)?(?:\d|[¼½¾⅐-⅞])|(?:a pinch|salt|pepper|oil|water|butter)\b)/i
const instruction = /^(?:\d+[.)]\s+|(?:add|arrange|bake|beat|blend|bring|combine|cook|fold|heat|let|mix|place|pour|preheat|reduce|serve|simmer|stir|whisk)\b)/i
const metadata = /^(yield|servings?|serves|total time)\s*:?\s+(\S.*)$/i

export function parseRecipeText(text: string) {
  const recipe: RecipeFields = { ...blankRecipe, ingredients: [], directions: [] }
  const unclassified: string[] = []
  let section: 'ingredients' | 'directions' | 'other' | undefined
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) continue
    const label = line.match(heading)
    if (label) {
      section = /^ingredients?$/i.test(label[1]) ? 'ingredients' : /^(notes?|tips?)$/i.test(label[1]) ? 'other' : 'directions'
      line = label[2]?.trim() ?? ''
      if (!line) continue
    }
    const detail = line.match(metadata)
    if (detail) {
      if (/^total time$/i.test(detail[1])) recipe.totalTime = detail[2]
      else recipe.yield = detail[2]
    } else if (section === 'ingredients') {
      recipe.ingredients.push(line.replace(/^[-•*]\s+/, ''))
    } else if (section === 'directions' || (!section && instruction.test(line))) {
      recipe.directions.push(line.replace(/^\d+[.)]\s+/, ''))
    } else if (!section && quantity.test(line)) {
      recipe.ingredients.push(line.replace(/^[-•*]\s+/, ''))
    } else if (!section && !recipe.title && !recipe.ingredients.length && !recipe.directions.length && line.length <= 160) {
      recipe.title = line
    } else {
      unclassified.push(line)
    }
  }
  return { recipe, unclassified }
}
