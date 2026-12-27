import { test,expect } from '@playwright/test'

test('received link survives login, fills the editor and is removed only after save',async ({page})=>{
  const url='https://www.instagram.com/reel/supper/'
  await page.route('**/api/import-website',route=>route.fulfill({json:{
    caption:'Oat Cake\nIngredients:\n1 cup oats\nDirections:\nMix well.',sourceUrl:url,duplicate:null
  }}))
  await page.goto('/inbox#'+url+'?igsh=test')
  await page.getByLabel('Cookbook passphrase').fill('synthetic-test-cookbook-key-ample-length')
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByLabel('Title',{exact:true})).toHaveValue('Oat Cake')
  await expect(page.getByRole('textbox',{name:'Ingredients',exact:true})).toHaveValue('1 cup oats')
  await expect(page.getByRole('textbox',{name:'Directions',exact:true})).toHaveValue('Mix well.')
  await expect(page.getByText('View original')).toHaveAttribute('href',url)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()
  await page.getByLabel(/I checked/).check()
  await page.getByRole('button',{name:'Save recipe'}).click()
  await page.waitForURL('**/recipes/*')
  await page.goto('/inbox')
  await expect(page.getByText(/No links yet/)).toBeVisible()
  await page.goto('/inbox#'+encodeURIComponent(url))
  await expect(page.getByText(/Already in your cookbook/)).toBeVisible()
  await page.route('**/api/import-website',route=>route.fulfill({status:422,json:{error:'Private'}}))
  await page.goto('/inbox?test=private#https://www.instagram.com/share/missing/')
  await expect(page.getByRole('button',{name:'Get caption'})).toBeVisible()
  await expect(page.getByText(/Could not read a public caption/)).toBeVisible()
  await page.goto('/inbox')
  await expect(page.getByText('/share/missing/')).toBeVisible()
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'Remove',exact:true}).click()
  await expect(page.getByText(/No links yet/)).toBeVisible()
})
