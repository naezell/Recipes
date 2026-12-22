import test from 'node:test'
import assert from 'node:assert/strict'
import {rankDinners,minutes} from '../src/dinner.ts'
test('only matches comparable names and scales shopping quantities',()=>{
 const meal={ingredients:['2 eggs','1 cup milk','1 cup rice'],yield:'4 servings',totalTime:'30 min'}
 const [result]=rankDinners([meal],[{item:'egg',urgent:1},{item:'rice flour'}],6,35)
 assert.deepEqual(result.missing,['1 ½ cups milk','1 ½ cups rice'])
 assert.deepEqual(result.first,['egg'])
 assert.equal(minutes('1 hr 20 min'),80)
 assert.equal(rankDinners([meal],[],6,20).length,0)
 assert.equal(rankDinners([{...meal,totalTime:''}],[],6,35).length,0)
})
