const glyphs: Record<string, string> = {
  '¼': '1/4', '½': '1/2', '¾': '3/4', '⅐': '1/7', '⅑': '1/9', '⅒': '1/10',
  '⅓': '1/3', '⅔': '2/3', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5',
  '⅙': '1/6', '⅚': '5/6', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
}
const glyphPattern = Object.keys(glyphs).join('')
const slash = '[/⁄]'
const ratio = `\\d{1,5}\\s*${slash}\\s*\\d{1,5}`
const number = `(?:\\d{1,5}(?:\\s+|-)\\s*${ratio}|\\d{0,5}\\s*[${glyphPattern}]|${ratio}|\\d{1,5}(?:\\.\\d{1,5})?|\\.\\d{1,5})`
const range = `(${number})(?:([ \\t]*(?:[–—-]|\\bto\\b)[ \\t]*)(${number}))?`
const leading = new RegExp(`^(${range})(?![\\d./⁄])(?=$|[ \\t(]|[a-zA-Z])`, 'i')

export interface Amount { n: number; d: number }

function reduce(n: number, d: number): Amount {
  let a = Math.abs(n)
  let b = d
  while (b) [a, b] = [b, a % b]
  return { n: n / a, d: d / a }
}

function readAmount(raw: string): Amount | undefined {
  const value = raw.trim().replace(/⁄/g, '/')
    .replace(new RegExp(`[${glyphPattern}]`, 'g'), match => ' ' + glyphs[match])
    .replace(/(?<=\d)-(?=\d+\s*\/)/, ' ').trim()
  const fraction = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/)
  if (fraction) {
    const [, whole, numerator, denominator] = fraction
    const d = Number(denominator)
    return d > 0 ? reduce(Number(whole ?? 0) * d + Number(numerator), d) : undefined
  }
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return undefined
  const d = 10 ** (value.split('.')[1]?.length ?? 0)
  return reduce(Math.round(Number(value) * d), d)
}

export const normalScale: Amount = { n: 1, d: 1 }
export function parseScale(value: string) {
  const factor = value.trim().replace(/[x×]$/i, '').trim()
  const normalized = /^\d{1,12}\/\d{1,12}$/.test(factor)
  if (factor.length > 30 || (!normalized && !new RegExp(`^${number}$`).test(factor))) return undefined
  const result = readAmount(factor)
  return result && result.n / result.d >= 0.01 && result.n / result.d <= 100 ? result : undefined
}

export const sameAmount = (a: Amount, b: Amount) => a.n === b.n && a.d === b.d
function fromBigInts(n: bigint, d: bigint) {
  let a = n < 0n ? -n : n
  let b = d
  while (b) [a, b] = [b, a % b]
  const numerator = Number(n / a)
  const denominator = Number(d / a)
  if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) return { n: numerator, d: denominator }
  return reduce(Math.round(Number(n) / Number(d) * 1_000_000), 1_000_000)
}
export const multiply = (a: Amount, b: Amount) => fromBigInts(BigInt(a.n) * BigInt(b.n), BigInt(a.d) * BigInt(b.d))
export const addAmounts = (a: Amount, b: Amount) =>
  fromBigInts(BigInt(a.n) * BigInt(b.d) + BigInt(b.n) * BigInt(a.d), BigInt(a.d) * BigInt(b.d))
export const scaleText = ({ n, d }: Amount) => d === 1 ? String(n) : `${n}/${d}`
export const multiplierLabel = (value: string) => displayAmount(parseScale(value) ?? normalScale)

export function displayAmount({ n, d }: Amount) {
  const whole = Math.floor(n / d)
  const remainder = n % d
  if (!remainder) return String(whole)
  if (d > 32) return String(Number((n / d).toPrecision(8)))
  const fraction = Object.keys(glyphs).find(key => glyphs[key] === `${remainder}/${d}`)
  return [whole || '', fraction || `${remainder}/${d}`].filter(Boolean).join(' ')
}

function readMeasure(line: string) {
  const match = line.match(leading)
  if (!match) return undefined
  const [prefix, , low, separator, high] = match
  const first = readAmount(low)
  const last = high ? readAmount(high) : undefined
  if (!first || (high && !last)) return undefined
  return { prefix, first, last, separator, rest: line.slice(prefix.length) }
}

export function scaleLine(line: string, scale: Amount) {
  if (sameAmount(scale, normalScale)) return line
  const match = readMeasure(line)
  if (!match || /^\s*[:°%]|^\s*\/|^\s*[.,]\d|^\s+inch(?:es)?\s+(?:pieces|cubes|strips)\b/i.test(match.rest)) return line
  const amount = multiply(match.first, scale)
  const first = displayAmount(amount)
  const last = match.last ? match.separator + displayAmount(multiply(match.last, scale)) : ''
  const rest = scaleUnitAndEquivalent(match.rest, match.last ? multiply(match.last, scale) : amount, scale)
  return first + last + (/^\p{L}/u.test(rest) ? ' ' : '') + rest
}

const unitAliases: Record<string, string> = {
  cup: 'cup', cups: 'cup', c: 'cup',
  tbsp: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  ounce: 'oz', ounces: 'oz', oz: 'oz', pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',
  g: 'g', gram: 'g', grams: 'g', kg: 'kg', kilogram: 'kg', kilograms: 'kg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', l: 'l', liter: 'l', liters: 'l',
  pint: 'pint', pints: 'pint', quart: 'quart', quarts: 'quart',
}
const units = Object.keys(unitAliases).sort((a, b) => b.length - a.length).join('|')
const unitPattern = new RegExp(`^\\s*(${units})\\b\\.?\\s+`, 'i')
const wordUnits = Object.fromEntries([
  ['cup', 'cups'], ['tablespoon', 'tablespoons'], ['teaspoon', 'teaspoons'], ['ounce', 'ounces'], ['pound', 'pounds'],
  ['gram', 'grams'], ['kilogram', 'kilograms'], ['liter', 'liters'], ['milliliter', 'milliliters'], ['pint', 'pints'], ['quart', 'quarts'],
].flatMap(pair => pair.map(word => [word, pair])))

export function unitWord(word: string, amount: Amount) {
  const pair = wordUnits[word.toLowerCase()]
  const shown = pair ? pair[Number(amount.n > amount.d || amount.n === 0)] : word
  return shown === word || word === word.toLowerCase() ? shown : shown[0].toUpperCase() + shown.slice(1)
}

function scaleUnitAndEquivalent(rest: string, amount: Amount, scale: Amount) {
  const unit = rest.match(unitPattern)
  if (!unit) return rest
  const word = unit[1]
  const shown = unitWord(word, amount)
  const whitespace = unit[0].match(/^\s*/)?.[0] ?? ''
  const tail = unit[0].slice(whitespace.length + word.length)
  const following = rest.slice(unit[0].length).replace(/^\(([^()]*)\)/, (original, inside: string) => {
    const alternate = readMeasure(inside)
    if (!alternate || !new RegExp(`^\\s*(?:${units})\\.?\\s*$`, 'i').test(alternate.rest)) return original
    const first = displayAmount(multiply(alternate.first, scale))
    const last = alternate.last ? alternate.separator + displayAmount(multiply(alternate.last, scale)) : ''
    return '(' + first + last + ' ' + alternate.rest.trim() + ')'
  })
  return whitespace + shown + tail + following
}

const prep = 'chopped|diced|minced|sliced|grated|shredded|sifted|softened|melted|divided|optional|room temperature'

function itemName(value: string) {
  return value.trim().toLowerCase().replace(new RegExp(`^(${prep})\\s+`, 'i'), '')
    .replace(new RegExp(`,\\s*(?:${prep})(?:\\s.*)?$`, 'i'), '').trim().replace(/\s+/g, ' ')
}

export function groceryItem(line: string) {
  const measure = readMeasure(line)
  if (!measure || measure.last || !measure.rest.trim() || /^\s*[(\[\d]/.test(measure.rest)) return { label: line, key: '', amount: null, unit: '' }
  const unit = measure.rest.match(unitPattern)
  const label = itemName(unit ? measure.rest.slice(unit[0].length) : measure.rest)
  if (label.length < 2 || !/^[\p{L}][\p{L}\s'’-]*$/u.test(label) || /\b(?:to taste|as needed|for serving)\b/.test(label)) {
    return { label: line, key: '', amount: null, unit: '' }
  }
  const canonical = unit ? unitAliases[unit[1].toLowerCase()] : ''
  return { label, key: `${canonical}:${label}`, amount: measure.first, unit: canonical }
}

const escapeRegex = (value: string) => value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')

export function cookingStep(step: string, ingredients: string[], scale: Amount) {
  const names = ingredients.map(groceryItem)
  const relevant: number[] = []
  names.forEach((item, index) => {
    if (item.key && new RegExp(`\\b${escapeRegex(item.label)}\\b`, 'i').test(step)) relevant.push(index)
  })
  if (sameAmount(scale, normalScale) || !relevant.length) return { text: step, relevant }
  const labels = [...new Set(relevant.map(index => names[index].label))]
    .sort((a, b) => b.length - a.length).map(escapeRegex).join('|')
  const pattern = new RegExp(`(?<![\\w./⁄-])(${number})(\\s*)(${units})(\\.?\\s+)(${labels})\\b`, 'gi')
  const result = step.replace(pattern, (original: string, quantity: string, space: string, unit: string, suffix: string, label: string, offset: number) => {
    if (/(?:[–—-]|\bto)\s*$/i.test(step.slice(Math.max(0, offset - 6), offset))) return original
    const matching = names.filter(item => item.label === label.toLowerCase())
    const amount = readAmount(quantity)
    if (!amount || matching.length !== 1 || matching[0].unit !== unitAliases[unit.toLowerCase()]) return original
    const adjusted = multiply(amount, scale)
    return displayAmount(adjusted) + (space || ' ') + unitWord(unit, adjusted) + suffix + label
  })
  return { text: result, relevant }
}

export function scaleYield(value: string, scale: Amount) {
  return /^(?:serves|makes|yields)\s/i.test(value) ? value.replace(/^((?:serves|makes|yields)\s+)(.*)$/i, (_, prefix, rest) => prefix + scaleLine(rest, scale)) : scaleLine(value, scale)
}
