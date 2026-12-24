import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addAmounts, cookingStep, displayAmount, groceryItem, parseScale, scaleLine, scaleYield } from '../src/quantities.ts'
import { blankRecipe } from '../src/recipe.ts'
import { parseRecipePage } from '../src/web-recipe.ts'
import { localWorker, passphrase } from './local-worker.mjs'

test('scaling handles family batch sizes, alternatives, and explicit amounts in steps', () => {
  const scale = parseScale('1.5')
  assert.deepEqual(scale, { n: 3, d: 2 })
  assert.equal(scaleLine('1 cup flour', scale), '1 ½ cups flour')
  assert.equal(scaleLine('½ cup milk', scale), '¾ cup milk')
  assert.equal(scaleLine('1 1/2 cups flour', scale), '2 ¼ cups flour')
  assert.equal(scaleLine('2–4 carrots', scale), '3–6 carrots')
  assert.equal(scaleLine('1 cup (240 ml) milk', scale), '1 ½ cups (360 ml) milk')
  assert.equal(scaleLine('1 (14-ounce) can tomatoes', parseScale('2')), '2 (14-ounce) can tomatoes')
  assert.equal(scaleLine('Salt to taste', scale), 'Salt to taste')
  assert.equal(scaleLine('1/0 cup flour', scale), '1/0 cup flour')
  assert.equal(scaleYield('Serves 4', scale), 'Serves 6')
  assert.equal(scaleLine('1 cup flour', parseScale('1 ¾')), '1 ¾ cups flour')
  for (const invalid of ['0', '-1', '101', '1/0', '2 kg', '0.001', 'Infinity']) assert.equal(parseScale(invalid), undefined)
  assert.deepEqual(cookingStep('Stir in ½ cup flour, then bake at 350°F for 20 minutes.', ['1 cup flour'], scale), {
    text: 'Stir in ¾ cup flour, then bake at 350°F for 20 minutes.', relevant: [0],
  })
  assert.equal(cookingStep('Use 1–2 cups flour.', ['2 cups flour'], scale).text, 'Use 1–2 cups flour.')
  assert.equal(groceryItem('1 cup chopped onions').key, groceryItem('2 cups onions, chopped').key)
  assert.notEqual(groceryItem('1 cup butter').key, groceryItem('1 tbsp butter').key)
  assert.equal(displayAmount(addAmounts(groceryItem('¾ cup milk').amount, groceryItem('½ cup milk').amount)), '1 ¼')
})

const markup = `<html><script type="application/ld+json">{"@graph":[{"@type":"Recipe","name":"Test &amp; Toast",
   "recipeIngredient":["1 cup flour"],"recipeInstructions":[{"@type":"HowToSection","name":"Toast",
   "itemListElement":[{"@type":"HowToStep","text":"Bake for 5 minutes."}]}],"recipeYield":4,"totalTime":"PT1H30M"}]}</script></html>`
test('website parser extracts JSON-LD fields into an editable recipe', () => {
  assert.deepEqual(parseRecipePage(markup), {
    ...blankRecipe, title: 'Test & Toast', ingredients: ['1 cup flour'], directions: ['Toast', 'Bake for 5 minutes.'],
    yield: '4', totalTime: '1 hr 30 min',
  })
  assert.equal(parseRecipePage('<script type="application/ld+json">bad data</script>'), undefined)
})

test('owner upgrades, pinned collections, source-card access, and idempotent backup in D1', async t => {
  const fetched = []
  const outboundService = async request => {
    fetched.push(new URL(request.url).hostname)
    if (new URL(request.url).pathname === '/redirect') return new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/page' } })
    return new Response(markup, { headers: { 'Content-Type': 'text/html' } })
  }
  const { runtime, origin } = await localWorker({ outboundService })
  t.after(() => runtime.dispose())
  let cookie
  async function call(path, method = 'GET', body, { signedIn = true, token } = {}) {
    const headers = new Headers()
    if (method !== 'GET') headers.set('Origin', origin)
    if (signedIn && cookie) headers.set('Cookie', cookie)
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    return runtime.dispatchFetch(`${origin}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  }
  async function good(response, status = 200) {
    assert.equal(response.status, status, await response.clone().text())
    return response.json()
  }
  const login = await call('/session', 'POST', { passphrase })
  assert.equal(login.status, 200)
  cookie = login.headers.get('set-cookie').split(';')[0]
  for (const path of ['/backup', '/groceries', '/collections', '/cooking-log']) {
    assert.equal((await call(path, 'GET', undefined, { signedIn: false })).status, 401)
  }
  assert.equal((await call('/import-website', 'POST', { url: 'https://127.0.0.1' })).status, 400)
  assert.equal((await call('/import-website', 'POST', { url: 'https://www.example.com/redirect' })).status, 400)
  const imported = await good(await call('/import-website', 'POST', { url: 'https://www.example.com/toast?utm_source=test' }))
  assert.deepEqual(fetched, ['www.example.com', 'www.example.com'])
  assert.equal(imported.sourceUrl, 'https://www.example.com/toast')
  const photo = 'data:image/jpeg;base64,/9j//9k='
  const recipe = { ...imported.recipe, notes: 'Family-only note' }
  const make = async fields => good(await call('/recipes', 'POST', {
    creationKey: crypto.randomUUID(), recipe: fields, sourceUrl: imported.sourceUrl, photos: [photo], covers: [photo],
  }), 201)
  const { id } = await make(recipe)
  assert.equal((await good(await call('/import-website', 'POST', { url: imported.sourceUrl }))).duplicate, id)
  const path = `/recipes/${id}`
  const edited = { ...recipe, title: 'Latest toast', notes: 'Keep private unless included' }
  await good(await call(path + '/versions', 'POST', { recipe: edited, baseRevision: 1 }), 201)
  assert.equal((await good(await call('/recipes/bulk-tag', 'POST', { ids: [id], tag: 'Holiday' }))).updated, 1)
  assert.equal((await good(await call('/recipes/bulk-tag', 'POST', { ids: [id], tag: 'holiday' }))).updated, 0)
  assert.deepEqual((await good(await call(path))).tags, ['Holiday'])
  assert.deepEqual((await good(await call(path + '?revision=1'))).tags, [])
  const grocery = { id: crypto.randomUUID(), lines: ['1 ½ cups flour', '¾ cup milk'] }
  const first = await good(await call('/groceries', 'POST', grocery))
  assert.equal(first.length, 2)
  assert.equal((await good(await call('/groceries', 'POST', grocery))).length, 2)
  assert.equal((await good(await call('/groceries', 'PATCH', { ids: [first[0].id], checked: true })))[0].checked, true)
  await good(await call(path + '/meal', 'PUT', { list: 'week', plannedFor: '2026-12-24' }))
  assert.equal((await good(await call('/meal-queue')))[0].plannedFor, '2026-12-24')
  const week = '/week?start=2026-12-21'
  const meal = { id: crypto.randomUUID(), recipeId:id, day:'2026-12-21', scale:'1.5' }
  assert.equal((await call(week,'GET',undefined,{signedIn:false})).status,401)
  assert.equal((await call(week,'POST',{...meal,scale:'0'})).status,400)
  const [slot] = await good(await call(week,'POST',meal))
  assert.equal(slot.scale,'3/2')
  const [moved] = await good(await call(week,'PATCH',{...slot,day:'2026-12-23'}))
  assert.equal(moved.day,'2026-12-23')
  assert.equal((await call(week,'DELETE',slot)).status,409)
  const shop = {shop:[{...moved,revision:(await good(await call(path))).revision,indices:[0]}]}
  assert.equal((await good(await call(week,'POST',shop)))[0].shopped,1)
  assert.equal((await call(week,'POST',shop)).status,409)
  assert.equal((await good(await call('/groceries'))).length,3)
  const cookedId = crypto.randomUUID()
  const log = await good(await call(path + '/cooked', 'POST', {
    id: cookedId, revision: 2, cookedOn: '2026-12-13', scale: '3/2', note: 'Browned well', photo,
  }))
  assert.deepEqual([log[0].revision, log[0].scale, log[0].hasPhoto], [2, '3/2', true])
  assert.equal((await call(`/cooking-log/${cookedId}/photo`, 'GET', undefined, { signedIn: false })).status, 401)

  const collectionId = crypto.randomUUID()
  await good(await call('/collections', 'POST', { id: collectionId, name: 'Family recipes' }), 201)
  const collectionPath = `/collections/${collectionId}`
  await good(await call(`${collectionPath}/recipes/${id}`, 'PUT'))
  const preview = await good(await call(collectionPath + '/preview?original=1'))
  assert.equal(preview.recipes[0].revision, 1)
  const selected = [{ id, revision: 1 }]
  const a = await good(await call(collectionPath + '/shares', 'POST', { recipes: selected, includeNotes: false, includePhotos: false }), 201)
  const b = await good(await call(collectionPath + '/shares', 'POST', { recipes: selected, includeNotes: true, includePhotos: true }), 201)
  const guest = token => ({ signedIn: false, token })
  const hidden = await good(await call('/shared/collection', 'GET', undefined, guest(a.token)))
  assert.equal(hidden.recipes[0].recipe.title, recipe.title)
  assert.equal(Object.hasOwn(hidden.recipes[0].recipe, 'notes'), false)
  assert.equal(Object.hasOwn(hidden.recipes[0], 'photoCount'), false)
  assert.equal(Object.hasOwn(hidden.recipes[0].recipe, 'sourceUrl'), false)
  assert.equal((await call('/shared/collection/1/photo/1', 'GET', undefined, guest(a.token))).status, 404)
  const included = await good(await call('/shared/collection', 'GET', undefined, guest(b.token)))
  assert.equal(included.recipes[0].recipe.notes, recipe.notes)
  assert.equal((await call('/shared/collection/1/photo/1', 'GET', undefined, guest(b.token))).status, 200)
  await good(await call('/shared/collection/1/report', 'POST', { category: 'Unclear step', comment: 'Check the oven temperature.' }, guest(b.token)), 201)
  const [report] = await good(await call('/reports'))
  assert.deepEqual([report.screen, report.recipeId, report.revision], ['Shared cookbook', id, 1])
  await good(await call(collectionPath + '/shares/' + b.id, 'DELETE'))
  assert.equal((await call('/shared/collection/1/photo/1', 'GET', undefined, guest(b.token))).status, 404)
  assert.equal((await call('/shared/collection', 'GET', undefined, guest(a.token))).status, 200)

  const index = await good(await call('/backup'))
  assert.deepEqual(index.recipeIds, [id])
  assert.equal(index.collections[0].recipeIds[0], id)
  const backup = await good(await call(`/backup/recipes/${id}`))
  assert.equal(backup.versions.length, 3)
  assert.equal(backup.versions[0].recipe.notes, recipe.notes)
  const restoredId = crypto.randomUUID()
  const restorePath = `/backup/recipes/${restoredId}`
  const copy = { record: { ...backup, id: restoredId }, photos: [photo], covers: [photo] }
  assert.equal((await good(await call(restorePath, 'POST', copy), 201)).restored, true)
  assert.equal((await good(await call(restorePath, 'POST', copy))).restored, false)
  assert.equal((await good(await call(`/recipes/${restoredId}`))).title, edited.title)
  assert.equal((await call(`/recipes/${restoredId}/photos/1`)).status, 200)
  assert.equal((await call(`/recipes/${restoredId}/covers/1`)).status, 200)
})
