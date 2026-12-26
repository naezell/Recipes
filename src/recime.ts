import { parseRecipeText } from './import-text.ts'

export function recimeLink(input: string) {
  const match = input.match(/https:\/\/[^\s<>"']+/i)
  if (!match) return ''
  try {
    const url = new URL(match[0])
    if (url.username || url.password || url.port || !/(^|\.)recime\.app$/i.test(url.hostname)) return ''
    return url.href
  } catch { return '' }
}

// Keep the original import text intact for comparison with this interpretation.
export function parseReciMe(text: string) {
  const lines: string[] = []
  let inSteps = false
  let pending = ''
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim().replace(/[ \t]+/g, ' ')
    if (!line || /^(?:(?:created|saved|made|exported) (?:with|on|from) )?recime(?:\.app)?$|^page \d+ (?:of|\/) \d+$/i.test(line)) continue
    line = line.replace(/^(ingredients?|directions?|instructions?|method|steps)(?:\s*\(\d+\))?\s*:?$/i, '$1')
      .replace(/^method steps$|^cooking instructions$/i, 'Directions')
      .replace(/^(\d+(?:\s*[-–]\s*\d+)?) servings?$/i, 'Servings: $1')
      .replace(/^[□☐✓◦]\s*/, '• ')
    if (/^(?:directions?|instructions?|method|steps)\b(?=:|$)/i.test(line)) inSteps = true
    if (/^(?:ingredients?|notes?|tips?)\b(?=:|$)/i.test(line)) inSteps = false
    if (inSteps) {
      const step = line.match(/^step (\d+)\s*[.):-]?\s*(.*)$/i)
      if (step) {
        pending = step[1] + '. '
        line = step[2]
        if (!line) continue
      }
      line = pending + line
      pending = ''
    }
    lines.push(line)
  }
  // A title like “3 Bean Salad” would otherwise look like an ingredient.
  const hasTitle = lines.some(line => /^ingredients?$/i.test(line))
    && lines.length && !/^(?:ingredients?|servings?|serves|yield|total time|category|directions?|steps|instructions?|method)\b/i.test(lines[0])
    && lines[0].length <= 160
  const title = hasTitle ? lines[0] : undefined
  if (title) lines[0] = 'Recipe title'
  const result = parseRecipeText(lines.join('\n'))
  if (title) result.recipe.title = title
  return result
}
