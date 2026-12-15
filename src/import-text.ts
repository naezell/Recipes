import { blankRecipe, type RecipeFields } from './recipe.ts'

const heading = /^(ingredients?|directions?|instructions?|method|preparation|steps|notes?|tips?)\s*(?::\s*(.*))?$/i
const bullet = /^(?:[•·●▪«»]\s*|[-–—*+](?:\s+|$))/
const quantity = /^(?:\d|[¼½¾⅐-⅞]|\.\d|(?:a pinch|salt|pepper|oil|water|butter)\b)/i
const instruction = /^(?:\d+[.)]\s+|(?:add|arrange|bake|beat|blend|bring|combine|cook|fold|heat|let|mix|place|pour|preheat|reduce|serve|simmer|stir|whisk)\b)/i
const numberedStep = /^\d+[.)]\s+/
const metadata = /^(categor(?:y|ies)|yield|servings?|serves|total time)(?:\s*:\s*|\s+)(\S.*)$/i
const unclearQuantity = /^(?:[^\p{L}\p{N}\s]+\s*|[a-z]{1,2}\s+)(?:cups?|[c¢]|tbsps?|tsps?|t)\.?\s+\S/iu

function ingredientText(line: string) {
  return line
    .replace(/^(\d+)\s*([Tt])(?=(?:salt|pepper)\b)/i, '$1 $2 ')
    .replace(/^(\d+)(?=\p{L})/u, '$1 ')
}

export function parseRecipeText(text: string) {
  const recipe: RecipeFields = { ...blankRecipe, ingredients: [], directions: [] }
  const unclassified: string[] = []
  let section: 'ingredients' | 'directions' | 'other' | undefined
  let paragraphBreak = true
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) { paragraphBreak = true; continue }
    const label = line.match(heading)
    if (label) {
      section = /^ingredients?$/i.test(label[1]) ? 'ingredients' : /^(notes?|tips?)$/i.test(label[1]) ? 'other' : 'directions'
      paragraphBreak = true
      line = label[2]?.trim() ?? ''
      if (!line) continue
    }
    const detail = line.match(metadata)
    if (detail) {
      if (/^categor/i.test(detail[1])) recipe.category = detail[2]
      else if (/^total time$/i.test(detail[1])) recipe.totalTime = detail[2]
      else recipe.yield = detail[2]
      continue
    }
    const hasBullet = bullet.test(line)
    line = line.replace(bullet, '').trim()
    if (!line) continue
    if (section === 'ingredients' || (!section && quantity.test(line))) {
      const last = recipe.ingredients.at(-1)
      const pendingParenthesis = last?.match(/[()]([^()]*)$/)?.[0].startsWith('(')
      if (section === 'ingredients' && !hasBullet && !quantity.test(line) && pendingParenthesis && line.includes(')')) {
        recipe.ingredients[recipe.ingredients.length - 1] = `${last} ${line}`
      } else {
        recipe.ingredients.push(ingredientText(line))
      }
    } else if (section === 'directions' || (!section && instruction.test(line))) {
      const previous = recipe.directions.at(-1)
      const newStep = hasBullet || numberedStep.test(line)
      if (section === 'directions' && previous && !newStep && !paragraphBreak && !/[.!?][)"’”']*$/.test(previous)) {
        recipe.directions[recipe.directions.length - 1] = `${previous} ${line}`
      } else {
        recipe.directions.push(line.replace(numberedStep, ''))
      }
    } else if (!section && !recipe.title && !recipe.ingredients.length && !recipe.directions.length && line.length <= 160) {
      recipe.title = line
    } else {
      unclassified.push(line)
    }
    paragraphBreak = false
  }
  const suspiciousIngredients = recipe.ingredients.filter(line => !quantity.test(line) && unclearQuantity.test(line))
  return { recipe, unclassified, suspiciousIngredients }
}
