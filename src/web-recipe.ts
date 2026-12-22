import { blankRecipe, FIELD_LIMITS, LINE_LIMITS, type RecipeFields } from './recipe.ts'

type JsonObject = Record<string, unknown>
const asObject = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined
const entities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', frac14: '¼', frac12: '½', frac34: '¾', deg: '°' }
function clean(value: unknown) {
  if (typeof value !== 'string') return ''
  return value.replace(/<[^>]*>/g, ' ').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (match, key: string) => {
    if (!key.startsWith('#')) return entities[key.toLowerCase()] ?? match
    const number = /^#x/i.test(key) ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1))
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : match
  }).replace(/\s+/g, ' ').trim()
}

function parts(value: unknown, depth = 0): string[] {
  if (depth > 10) return []
  if (typeof value === 'string') return value.split(/\r?\n|<br\s*\/?\s*>/i).map(clean).filter(Boolean)
  if (Array.isArray(value)) return value.flatMap(item => parts(item, depth + 1))
  const row = asObject(value)
  if (!row) return []
  const section = typeof row['@type'] === 'string' && /HowToSection$/.test(row['@type']) ? clean(row.name) : ''
  return [section, ...parts(row.itemListElement ?? row.text ?? row.name, depth + 1)].filter(Boolean)
}

function fields(row: JsonObject): RecipeFields | undefined {
  const limit = (value: string, max: number) => value.slice(0, max)
  const title = limit(clean(row.name), FIELD_LIMITS.title)
  const ingredients = parts(row.recipeIngredient).slice(0, LINE_LIMITS.ingredients).map(line => limit(line, FIELD_LIMITS.ingredients))
  const directions = parts(row.recipeInstructions).slice(0, LINE_LIMITS.directions).map(line => limit(line, FIELD_LIMITS.directions))
  if (!title || (!ingredients.length && !directions.length)) return undefined
  const duration = clean(row.totalTime).match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i)
  return { ...blankRecipe, title, ingredients, directions,
    category: limit(parts(row.recipeCategory)[0] ?? '', FIELD_LIMITS.category),
    yield: limit(parts(row.recipeYield)[0] ?? (typeof row.recipeYield === 'number' ? String(row.recipeYield) : ''), FIELD_LIMITS.yield),
    totalTime: duration ? [duration[1] && `${duration[1]} hr`, duration[2] && `${duration[2]} min`].filter(Boolean).join(' ') : '',
  }
}

function findRecipe(value: unknown, depth = 0): RecipeFields | undefined {
  if (depth > 18) return undefined
  if (Array.isArray(value)) {
    for (const item of value) {
      const recipe = findRecipe(item, depth + 1)
      if (recipe) return recipe
    }
    return undefined
  }
  const row = asObject(value)
  if (!row) return undefined
  const types = [row['@type']].flat()
  if (types.some(type => typeof type === 'string' && /(?:^|[\/#])Recipe$/.test(type))) {
    const recipe = fields(row)
    if (recipe) return recipe
  }
  for (const item of [row['@graph'], row.mainEntity, row.itemListElement, row.item]) {
    const recipe = findRecipe(item, depth + 1)
    if (recipe) return recipe
  }
}

export function parseRecipePage(html: string) {
  const scripts = html.matchAll(/<script\b[^>]*\btype\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?=[\s>]))[^>]*>([\s\S]*?)<\/script\s*>/gi)
  for (const [, script] of scripts) {
    try {
      const found = findRecipe(JSON.parse(script.trim()))
      if (found) return found
    } catch { /* a later recipe block may still be valid */ }
  }
}
