export interface Meal {
  id: string
  day: string
  recipeId: string
  scale: string
  shopped: number
  version: number
}

export function shift(day: string, offset: number) {
  const date = new Date(day + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function monday(day: string) {
  return shift(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7))
}

export function servings(text: string) {
  const match = text.trim().match(/^(?:serves?\s+([1-9]\d?)|([1-9]\d?)(?:\s+(?:servings?|people|portions?))?)$/i)
  return match ? Number(match[1] || match[2]) : null
}

export function aisle(line: string) {
  const groups: [string, RegExp][] = [
    ['Frozen', /\b(frozen|ice cream)\b/i],
    ['Pantry', /\b(pasta|oil|salt|flour|sugar|beans|rice|vinegar|canned|can|sauce|stock|broth|baking|powder|cinnamon|spices?|honey)\b/i],
    ['Dairy & eggs', /\b(yogurt|butter|milk|cheese|cream|eggs?|cheddar|mozzarella|parmesan)\b/i],
    ['Meat & seafood', /\b(beef|turkey|pork|steak|chicken|shrimp|salmon|fish|bacon|sausage)\b/i],
    ['Produce', /\b(apples?|avocados?|bananas?|berries|onions?|lettuce|peppers?|tomato(es)?|garlic|celery|spinach|kale|broccoli|potato(es)?|carrots?|lemons?|limes?|cilantro|basil)\b/i],
    ['Bakery', /\b(bread|rolls?|buns?|tortillas?)\b/i],
  ]
  return groups.find(([, pattern]) => pattern.test(line))?.[0] ?? 'Other'
}
