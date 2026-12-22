import test from 'node:test'
import assert from 'node:assert/strict'
import {shoppingPreview,suggestWeek} from '../src/smart-week.ts'
test('spend each pantry quantity once and preserve incompatible and unmeasured lines',()=>{
 assert.deepEqual(shoppingPreview(['1 cup milk','1 ½ cups milk','2 tbsp milk','salt','rice flour','3 eggs'],['2 cups milk','salt','1 cup rice','1 egg']),['','½ cup milk','2 tbsp milk','salt','rice flour','2 eggs'])
 assert.deepEqual(shoppingPreview(['3 cups milk'],['1 cup milk','½ cup milk']),['1 ½ cups milk'])
})
test('protect dates, prioritize urgent food, scale and avoid repeats',()=>{
 const meal=(id,ingredients)=>({id,ingredients,totalTime:'20 min',yield:'4 servings'})
 const cards=[meal('a',['1 egg']),meal('b',['1 cup milk','2 eggs']),meal('c',['1 cup rice'])]
 const ideas=suggestWeek('2027-01-04','2027-01-05',[{day:'2027-01-06',recipeId:'c'}],cards,[{item:'milk',urgent:1}],6,30)
 assert.deepEqual(ideas.map(i=>[i.day,i.card.id]),[['2027-01-05','b'],['2027-01-07','a']])
 assert.deepEqual(ideas[0].factor,{n:3,d:2})
 assert.equal(ideas[1].added,0)
})

import {localWorker,passphrase} from './local-worker.mjs'
import {blankRecipe} from '../src/recipe.ts'
test('shared weekly cart rejects stale inventory and duplicate days, then consumes stock once',async t=>{
 const {runtime,origin}=await localWorker({})
 t.after(()=>runtime.dispose())
 let cookie=''
 async function call(path,body){
  return runtime.dispatchFetch(origin+'/api'+path,{method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},body:body?JSON.stringify(body):undefined})
 }
 cookie=(await call('/session',{passphrase})).headers.get('set-cookie').split(';')[0]
 const made=await call('/recipes',{creationKey:crypto.randomUUID(),recipe:{...blankRecipe,title:'Soup',ingredients:['1 cup milk'],directions:['Stir.']},photos:[]})
 assert.equal(made.status,201,await made.clone().text())
 const recipeId=(await made.json()).id,week='/week?start=2027-01-04'
 const meal=day=>({id:crypto.randomUUID(),day,recipeId,scale:'1.5',openOnly:true})
 assert.equal((await call(week,meal('2027-01-04'))).status,200)
 assert.equal((await call(week,meal('2027-01-04'))).status,409)
 const saved=await(await call(week,meal('2027-01-05'))).json()
 const shop=saved.map(({id,version})=>({id,version,revision:1,indices:[0]}))
 await call('/pantry',{items:'2 cups milk'})
 assert.equal((await call(week,{shop,pantry:[]})).status,409)
 assert.equal((await(await call('/groceries')).json()).length,0)
 const send=()=>call(week,{shop,pantry:['2 cups milk']})
 assert.equal((await send()).status,200)
 assert.equal((await send()).status,409)
 assert.deepEqual((await(await call('/groceries')).json()).map(x=>x.line),['1 cup milk'])
})
