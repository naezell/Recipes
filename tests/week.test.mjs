import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monday, shift, servings, aisle } from '../src/week.ts'
test('weekly planner keeps calendar dates and avoids guessing batch sizes',()=>{
  assert.equal(monday('2027-01-03'),'2026-12-28')
  assert.equal(shift('2027-03-13',2),'2027-03-15')
  assert.equal(servings('Serves 4'),4)
  assert.equal(servings('6 servings'),6)
  assert.equal(servings('4-6 servings'),null)
  assert.equal(servings('24 cookies'),null)
  assert.equal(aisle('milk'),'Dairy & eggs')
  assert.equal(aisle('olive oil'),'Pantry')
})
