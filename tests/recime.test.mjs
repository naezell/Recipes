import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReciMe, recimeLink } from '../src/recime.ts'

test('ReciMe export keeps a numeric title, quantities, timing and numbered steps', () => {
  const { recipe, unclassified } = parseReciMe(`ReciMe
3 Bean Salad
4 servings
Total time: 15 min
Ingredients (2)
☐ 1½ cups beans
• ¼ tsp salt
Page 1 of 2
Method Steps
Step 1
Season beans
Step 2: Chill.
Notes
Serve cold.
Created with ReciMe`)
  assert.equal(recipe.title, '3 Bean Salad')
  assert.equal(recipe.yield, '4')
  assert.equal(recipe.totalTime, '15 min')
  assert.deepEqual(recipe.ingredients, ['1½ cups beans', '¼ tsp salt'])
  assert.deepEqual(recipe.directions, ['Season beans', 'Chill.'])
  assert.deepEqual(unclassified, ['Serve cold.'])
})

test('missing title or instructions do not create invented fields', () => {
  const { recipe } = parseReciMe('Ingredients\n1 tsp salt')
  assert.equal(recipe.title, '')
  assert.deepEqual(recipe.directions, [])
  assert.deepEqual(recipe.ingredients, ['1 tsp salt'])
})

test('extracts a shared HTTPS URL with query parameters only from ReciMe hosts', () => {
  const url = 'https://www.recime.app/recipe/example?share=123'
  assert.equal(recimeLink('Try this! ' + url), url)
  for (const bad of ['http://recime.app/x','https://recime.app.example.com/x','https://notrecime.app/x','https://name@recime.app/x','https://recime.app:8080/x'])
    assert.equal(recimeLink(bad), '')
})
