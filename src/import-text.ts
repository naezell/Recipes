import { blankRecipe, type RecipeFields } from './recipe.ts'

const heading = /^(ingredients?|directions?|instructions?|method|preparation|steps|notes?|tips?|mix[ -]?in(?: ideas|s)?|variations?)\s*(?:[-–—:]\s*(.*))?$/i
const bullet = /^(?:[✦♦◆✧•·●▪«»]\s*|[-–—*+](?:\s+|$))/
const quantity = /^(?:\d|[¼½¾⅐-⅞]|\.\d|(?:a pinch|salt|pepper|oil|water|butter)\b)/i
const instruction = /^(?:\d+[.)]\s+|(?:knead|sprinkle|rub|cut|remove|divide|shape|add|arrange|bake|beat|blend|bring|combine|cook|fold|heat|let|mix|place|pour|preheat|reduce|serve|simmer|stir|whisk)\b)/i
const numberedStep = /^\d+[.)]\s+/
const metadata = /^(categor(?:y|ies)|yield|servings?|serves|total time)(?:\s*:\s*|\s+)(\S.*)$/i
const unclearQuantity = /^(?:[^\p{L}\p{N}\s]+\s*|[a-z]{1,2}\s+)(?:cups?|[c¢]|tbsps?|tsps?|t)\.?\s+\S/iu

function ingredientText(line: string) {
  return line
    .replace(/(\d\/\d+)(?=(?:cups?|c|tbsp|tsp|t)\b)/i, '$1 ')
    .replace(/^(\d+)\s*([Tt])(?=(?:salt|pepper)\b)/i, '$1 $2 ')
    .replace(/^(\d+)(?=\p{L})/u, '$1 ')
}

export function parseRecipeText(text: string) {
  const recipe: RecipeFields = { ...blankRecipe, ingredients: [], directions: [] }
  const unclassified: string[] = []
  let section: 'ingredients' | 'directions' | 'other' | undefined
  let paragraphBreak = true
  const notes: string[] = []
  const warnings = new Set<string>()
  const titleKey = (s: string) => s.toLowerCase().replace(/['’]s?\b/g, '').replace(/s\b/g, '').replace(/\W/g, '')
  const noisyBullets = (text.match(/^\s*4\s*\+\s*\d/gm) ?? []).length >= 2
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) { paragraphBreak = true; continue }
    if (!/[\p{L}\p{N}]/u.test(line)) continue
    if (recipe.title && titleKey(line) === titleKey(recipe.title) && !quantity.test(line)) {
      if (/['’]s\b/i.test(line)) recipe.title = line
      continue
    }
    // Only infer damaged list markers when several neighboring lines show the same artifact.
    if (noisyBullets && (!section || section === 'ingredients')) {
      if (/^4\s*\+\s*\d/.test(line)) warnings.add(line)
      line = line.replace(/^4\s*\+\s*(?=\d)/, '+ ')
      if (/^4\s+\d+\/\d+\s*[-–]\s*\d+\/\d+/.test(line)) {
        line = line.slice(1).trim()
        warnings.add(line)
      }
      if (/^[~_]+\s*4\d+\s+\d+\/\d+/.test(line)) {
        line = line.replace(/^[~_]+\s*4/, '').replace(/\s+0$/, '')
        warnings.add(ingredientText(line))
      }
      if (/^(?:ss|e\.\s*-)$/i.test(line)) continue
    }
    if (/^\(.*\boven\b/i.test(line)) section = 'other'
    const label = line.match(heading)
    if (label) {
      section = /^ingredients?$/i.test(label[1]) ? 'ingredients'
        : /^(directions?|instructions?|method|preparation|steps)$/i.test(label[1]) ? 'directions' : 'other'
      if (section === 'other' && !/^notes?$/i.test(label[1]) && notes.at(-1) !== label[1]) notes.push(label[1])
      paragraphBreak = true
      line = label[2]?.trim() ?? ''
      if (!line) continue
    }
    if (section === 'other') {
      if (paragraphBreak && notes.length) notes.push('')
      if (/[¥!][/\d]|\b\d{2,}(?:-\d+)?\s+cups?\b|\[unclear\]|\d\/\d,\s+cup/i.test(line)) warnings.add(line)
      notes.push(line)
      paragraphBreak = false
      continue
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
    if (section === 'ingredients' && numberedStep.test(line) && instruction.test(line.replace(numberedStep, ''))) section = 'directions'
    if (!section && instruction.test(line) && (recipe.ingredients.length || numberedStep.test(line) || !quantity.test(line)) && !/^cut into pieces/i.test(line)) section = 'directions'
    if (section === 'ingredients' && !hasBullet && recipe.ingredients.length && /^(?:stir|preheat|combine|whisk|mix|bake)\b/i.test(line)) section = 'directions'
    if ((!section || section === 'ingredients') && recipe.ingredients.length && !hasBullet && /^(?:cut into|finely chopped|softened|melted|divided|at room temperature)\b/i.test(line)) {
      recipe.ingredients[recipe.ingredients.length - 1] += ' ' + line
    } else if (section === 'ingredients' || (!section && quantity.test(line))) {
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
      if (section === 'directions' && previous && !newStep && (!paragraphBreak || /^[a-z]/.test(line)) && !/[.!?][)"’”']*$/.test(previous)) {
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
  recipe.notes = notes.join('\n').trim()
  for (const line of recipe.ingredients) {
    if (/\[unclear\]/i.test(line) || (!quantity.test(line) && unclearQuantity.test(line)) || /^\d{2,}(?:\/|\s*(?:\d+\/\d+\s*)?(?:cups?|c\.?|tbsp|tsp|T)\b)/i.test(line) || /[¥!][/\d]/.test(line)) warnings.add(line)
  }
  const suspiciousIngredients = [...warnings]
  return { recipe, unclassified, suspiciousIngredients }
}
