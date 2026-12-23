import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seasonalTheme } from '../src/holidays.ts'

test('holiday windows include their endpoints, across years and daylight saving', () => {
  for (const [theme, first, last] of [
    ['christmas','2026-12-01','2026-12-31'], ['thanksgiving','2027-11-01','2027-11-30'],
    ['valentines','2027-02-07','2027-02-14'], ['fourth','2027-06-27','2027-07-04'],
    ['easter','2027-03-21','2027-03-28'], ['easter','2028-04-09','2028-04-16'],
    ['mothers','2027-05-02','2027-05-09'], ['mothers','2028-05-07','2028-05-14'],
  ]) {
    const start = new Date(first+'T00:00:00')
    const end = new Date(last+'T23:59:59.999')
    assert.equal(seasonalTheme(start), theme)
    assert.equal(seasonalTheme(end), theme)
    assert.notEqual(seasonalTheme(new Date(+start-1)), theme)
    assert.notEqual(seasonalTheme(new Date(+end+1)), theme)
  }
})
