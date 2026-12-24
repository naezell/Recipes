import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseRecipeText } from '../src/import-text.ts'
import { blankRecipe } from '../src/recipe.ts'
import { localWorker, passphrase } from './local-worker.mjs'

test('the import parser preserves fractions and keeps miscellaneous text for review', () => {
  const result = parseRecipeText('Oat Cake\nYield: 8 slices\nIngredients: 1 ½ cups oats\n¾ cup flour\nInstructions\n1. Stir well.\nNotes: Card stained')
  assert.deepEqual(result.recipe, {
    ...blankRecipe, title: 'Oat Cake', yield: '8 slices',
    notes: 'Card stained', ingredients: ['1 ½ cups oats', '¾ cup flour'], directions: ['Stir well.'],
  })
  assert.deepEqual(result.unclassified, [])
  assert.deepEqual(parseRecipeText(' \n').recipe, blankRecipe)
})

test('the import parser separates screenshot metadata, rejoins wrapped lines, and flags unclear amounts', () => {
  const result = parseRecipeText(`Categories: Dinner
Ingredients
+ Ya c salad oll
« 2 T soy sauce
«1 tsalt or celery salt (try 1/2
t)
- 1t coarse ground pepper
« 1 flank steak
•
Directions
Mix all ingredients together in a
flat dish. Broil 3-5 minutes
on each side.

2. Carve in thin slices
at an angle.`)
  assert.equal(result.recipe.title, '')
  assert.equal(result.recipe.category, 'Dinner')
  assert.deepEqual(result.recipe.ingredients, [
    'Ya c salad oll', '2 T soy sauce', '1 t salt or celery salt (try 1/2 t)',
    '1 t coarse ground pepper', '1 flank steak',
  ])
  assert.deepEqual(result.recipe.directions, [
    'Mix all ingredients together in a flat dish. Broil 3-5 minutes on each side.',
    'Carve in thin slices at an angle.',
  ])
  assert.deepEqual(result.suspiciousIngredients, ['Ya c salad oll'])
  assert.deepEqual(parseRecipeText('Flank Steak\nCategories: Dinner\nIngredients\n• ¼ c salad oil').recipe.ingredients, ['¼ c salad oil'])
})

test('private APIs, atomic revisions, share allowlist, revocation, and report context in local D1', async t => {
  const { runtime, db, origin } = await localWorker()
  t.after(() => runtime.dispose())
  let cookie
  function call(path, { method = 'GET', payload, auth = true, token, requestOrigin = origin } = {}) {
    const headers = new Headers()
    if (method !== 'GET' && requestOrigin) headers.set('Origin', requestOrigin)
    if (auth && cookie) headers.set('Cookie', cookie)
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (payload) headers.set('Content-Type', 'application/json')
    return runtime.dispatchFetch(`${origin}/api${path}`, {
      method, headers, body: payload ? JSON.stringify(payload) : undefined,
    })
  }
  const login = await call('/session', { method: 'POST', payload: { passphrase } })
  assert.equal(login.status, 200, await login.clone().text())
  const setCookie = login.headers.get('set-cookie')
  assert.match(setCookie, /Secure; HttpOnly; SameSite=Lax/)
  cookie = setCookie.split(';')[0]

  const recipe = { ...blankRecipe, title: 'Supper Rolls', ingredients: ['1 cup flour'], directions: ['Bake.'], notes: 'Keep this private.' }
  const creationKey = crypto.randomUUID()
  const create = payload => call('/recipes', { method: 'POST', payload })
  const photo = 'data:image/jpeg;base64,/9j//9k='
  const createData = { recipe, creationKey, rawText: 'private import data', covers:[photo], photos:[photo] }
  const [created, replay] = await Promise.all([create(createData), create(createData)])
  assert.deepEqual([created.status, replay.status].sort(), [200, 201])
  const { id } = await created.json()
  assert.equal(id, (await replay.json()).id)
  const path = `/recipes/${id}`
  assert.equal((await (await call('/recipes')).json()).length, 1)
  assert.equal((await call(path, { auth: false })).status, 401)
  assert.equal((await call(`${path}/photos/1`, { auth: false })).status, 401)
  assert.equal((await call('/reports', { auth: false })).status, 401)
  assert.equal((await call('/import-settings', { auth: false })).status, 401)
  assert.deepEqual(await (await call('/import-settings')).json(), { handwriting: false })
  assert.equal((await call('/handwriting', { method: 'POST', payload: { photo: 'unused' } })).status, 404)
  assert.equal((await call(`${path}/favorite`, { method: 'PUT', payload: { favorite: true }, requestOrigin: 'https://other.example' })).status, 403)

  const save = (count, notes = 'Different note', baseRevision = 1) => call(`${path}/versions`, {
    method: 'POST', payload: { baseRevision, recipe: { ...recipe, ingredients: [count], notes } },
  })
  const firstEdit = await save('¾ cup flour', 'The second version note.')
  const competing = await Promise.all([save('½ cup flour', 'Tab one', 2), save('2 cups flour', 'Tab two', 2)])
  assert.equal(firstEdit.status, 201)
  assert.deepEqual(competing.map(response => response.status).sort(), [201, 409])
  const detail = await (await call(path)).json()
  assert.equal(detail.revision, 3)
  assert.equal((await (await call(`${path}?revision=1`)).json()).ingredients[0], '1 cup flour')
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM recipe_versions').first()).n, 3)
  const restored = await call(`${path}/restore`, { method: 'POST', payload: { revision: 1, baseRevision: 3 } })
  assert.equal(restored.status, 201)
  assert.equal((await restored.json()).revision, 4)

  const share = async includeNotes => {
    const response = await call(`${path}/shares`, { method: 'POST', payload: { revision: 2, includeNotes } })
    assert.equal(response.status, 201)
    return response.json()
  }
  const without = await share(false)
  const withNotes = await share(true)
  assert.notEqual(without.token, withNotes.token)
  const guest = async link => {
    const response = await call('/shared', { auth: false, token: link.token })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    assert.match(response.headers.get('x-robots-tag'), /noindex/)
    return response.json()
  }
  const publicFields = await guest(without)
  assert.deepEqual(Object.keys(publicFields).sort(), ['category', 'directions', 'ingredients', 'tags', 'title', 'totalTime', 'yield'])
  assert.deepEqual(publicFields.ingredients, ['¾ cup flour'])
  assert.deepEqual(await guest(withNotes), { ...publicFields, notes: 'The second version note.' })
  const flagged = await call('/shared/reports', { method: 'POST', auth: false, token: without.token, payload: {
    category: 'Unclear step', comment: 'How long should I bake?', recipeId: 'fake', revision: 999, screen: 'fake',
  } })
  assert.equal(flagged.status, 201)
  const [report] = await (await call('/reports')).json()
  assert.deepEqual([report.recipeId, report.revision, report.recipeTitle, report.screen], [id, 2, recipe.title, 'Shared recipe'])
  assert.equal((await call(`/reports/${report.id}`, { method: 'PATCH', payload: { status: 'resolved' } })).status, 200)
  assert.equal((await (await call('/reports')).json())[0].status, 'resolved')

  assert.equal((await call(`${path}/shares/${without.id}`, { method: 'DELETE' })).status, 200)
  assert.equal((await call('/shared', { auth: false, token: without.token })).status, 404)
  assert.deepEqual(await guest(withNotes), { ...publicFields, notes: 'The second version note.' })
  const shell = await runtime.dispatchFetch(`${origin}/share`, { headers: { 'Sec-Fetch-Mode': 'navigate' } })
  assert.equal(shell.status, 200)
  assert.equal(shell.headers.get('cache-control'), 'no-store')
  assert.match(shell.headers.get('x-robots-tag'), /noindex/)

  const remove = (baseRevision, options = {}) => call(path, { method: 'DELETE', payload: { baseRevision }, ...options })
  assert.equal((await remove(4, { auth: false })).status, 401)
  assert.equal((await remove(4, { requestOrigin: 'https://other.example' })).status, 403)
  assert.equal((await remove(3)).status, 409)
  assert.deepEqual(await guest(withNotes), { ...publicFields, notes: 'The second version note.' })
  assert.equal((await remove(4)).status, 200)
  assert.equal((await call(path)).status, 404)
  assert.equal((await call('/shared', { auth: false, token: withNotes.token })).status, 404)
  assert.equal((await (await call('/reports')).json())[0].recipeId, null)
  for (const route of ['/trash','/dedication',path+'/covers/1']) assert.equal((await call(route, { auth:false })).status,401)
  const trash = async () => (await call('/trash')).json()
  const [{ticket}] = await trash()
  assert.equal((await call('/trash/'+ticket,{method:'POST',auth:false})).status,401)
  assert.equal((await call('/trash/'+ticket,{method:'POST'})).status,200)
  assert.equal((await call(path+'/covers/1')).status,200)
  assert.equal((await call(path+'/photos/1')).status,200)
  assert.equal((await (await call(path)).json()).revision,4)
  assert.equal((await call('/shared', { auth:false, token:withNotes.token })).status,404)
  assert.equal((await remove(4)).status,200)
  assert.equal((await call('/trash/'+ticket,{method:'DELETE'})).status,404)
  const again=(await trash())[0]
  await db.prepare('UPDATE deleted_recipes SET expires=0 WHERE ticket=?').bind(again.ticket).run()
  assert.equal((await call('/trash/'+again.ticket,{method:'POST'})).status,404)
  await call('/recipes')
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM deleted_covers').first()).n,0)
  assert.equal((await call('/session', { method: 'DELETE' })).status, 200)
  assert.equal((await call(path)).status, 401)
  for (let attempt = 0; attempt < 6; attempt++) {
    assert.equal((await call('/session', { method: 'POST', payload: { passphrase: 'wrong' } })).status, 401)
  }
  assert.equal((await call('/session', { method: 'POST', payload: { passphrase: 'wrong' } })).status, 401)
  assert.equal((await call('/session', { method: 'POST', payload: { passphrase } })).status, 429)
})
