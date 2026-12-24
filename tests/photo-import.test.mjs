import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRecipeText } from '../src/import-text.ts'

test('photo pages keep options and tips separate from the shopping list', () => {
  const {recipe, suspiciousIngredients} = parseRecipeText(`Tea Biscuits
✦ 1 1/2 cups flour
♦ 3 T butter
cut into pieces
✦ 1/4-1/3 cup milk

Tea Biscuits
Stir in
the milk.
Bake until golden.

Tea Biscuits
(Home oven 375 degrees)
Mix-in Ideas-
34 cup of raisins

Tips-

Tips-
Serve with honey.`)
  assert.deepEqual(recipe.ingredients, ['1 1/2 cups flour','3 T butter cut into pieces','1/4-1/3 cup milk'])
  assert.deepEqual(recipe.directions, ['Stir in the milk.', 'Bake until golden.'])
  assert.match(recipe.notes, /Home oven.*Mix-in Ideas.*Serve with honey/s)
  assert.equal(recipe.notes.match(/Tips/g).length, 1)
  assert.deepEqual(suspiciousIngredients, ['34 cup of raisins'])
})

test('warn about damaged bullets and merged fractions without changing ordinary amounts', () => {
  const result = parseRecipeText('~ 43 1/2c. flour 0\n.\n4+ 2 tsp salt\n4+ 3 T oil\n| |\n4 1/3-1/2 cup milk')
  assert.deepEqual(result.recipe.ingredients, ['3 1/2 c. flour','2 tsp salt','3 T oil','1/3-1/2 cup milk'])
  assert.equal(result.suspiciousIngredients.length, 4)
  const plain = parseRecipeText('Ingredients\n4 1/2 cups flour\n21/2 cups water\n12 eggs')
  assert.equal(plain.recipe.ingredients[0], '4 1/2 cups flour')
  assert.deepEqual(plain.suspiciousIngredients, ['21/2 cups water'])
})

test('structured paste keeps notes and numbered steps', () => {
  const {recipe} = parseRecipeText('Cake\nIngredients\n1 egg\nDirections\n1. Beat.\n2. Bake.\nNotes\nServe warm.')
  assert.deepEqual(recipe.directions, ['Beat.', 'Bake.'])
  assert.equal(recipe.notes, 'Serve warm.')
})
