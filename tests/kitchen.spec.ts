import { expect, test, type Page } from '@playwright/test'

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel('Cookbook passphrase').fill('synthetic-test-cookbook-key-ample-length')
  await page.evaluate(()=>localStorage.setItem('christmas-note-2026','1'))
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'My cookbook' })).toBeVisible()
}

async function seed(page: Page, title: string) {
  await page.getByRole('link', { name: 'Add recipe' }).click()
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title)
  await page.getByRole('textbox', { name: 'Ingredients', exact: true }).fill('1 cup flour\n½ cup milk\nSalt to taste')
  await page.getByRole('textbox', { name: 'Directions', exact: true }).fill('Stir in ½ cup milk.\nBake for 12 minutes.')
  await page.getByRole('textbox', { name: 'Yield', exact: true }).fill('4 servings')
  await page.getByRole('textbox', { name: 'My notes', exact: true }).fill('Family secret.')
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}
import {PDFDocument} from 'pdf-lib'

test('read only chosen digital and scanned PDF pages',async({page})=>{
  test.setTimeout(60000)
  await signIn(page)
  await page.goto('/new')
  await page.getByText('Import PDF',{exact:true}).click()
  const pdf=await PDFDocument.create()
  pdf.addPage().drawText('Skip this page')
  pdf.addPage().drawText('Honey Cake\nIngredients:\n1 cup honey\nDirections:\nMix well.',{x:55,y:700,size:20,lineHeight:36})
  const data=await page.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=800;canvas.height=500
    const ctx=canvas.getContext('2d')!
    ctx.fillStyle='white';ctx.fillRect(0,0,800,500)
    ctx.fillStyle='black';ctx.font='42px sans-serif';ctx.fillText('Bake for ten minutes.',60,130)
    return canvas.toDataURL()
  })
  pdf.addPage([800,500]).drawImage(await pdf.embedPng(data))
  await page.getByLabel('Choose PDF').setInputFiles({name:'book.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())})
  await page.getByLabel('Starting page').fill('2')
  await page.getByLabel('Page count').selectOption('2')
  await page.getByText('Read PDF pages').click()
  await expect(page.getByLabel('Import text')).toHaveValue(/Honey Cake[\s\S]*Bake for ten minutes/i,{timeout:25000})
  await expect(page.getByLabel('Import text')).not.toHaveValue(/Skip/)
  await page.getByText('Fill recipe draft',{exact:true}).click()
  await expect(page.getByLabel('Title',{exact:true})).toHaveValue('Honey Cake')
  await expect(page.getByRole('textbox',{name:'Ingredients',exact:true})).toHaveValue('1 cup honey')
})

test('voice navigation, repeat, timers and shutdown',async({page})=>{
  await page.addInitScript(()=>{
    Object.assign(window,{SpeechRecognition:class{
      start(){Object.assign(window,{mic:this})}
      abort(){Object.assign(window,{mic:null})}
    }})
  })
  await signIn(page)
  await seed(page,'Voice pie')
  await page.getByText('Start cooking',{exact:true}).click()
  await page.getByText('Enable voice controls').click()
  const say=(transcript:string)=>page.evaluate(t=>{
    Reflect.get(window,'mic').onresult({resultIndex:0,results:[{isFinal:true,0:{transcript:t}}]})
  },transcript)
  await say('next step')
  await say('start a timer')
  await expect(page.getByRole('region',{name:'Cooking timers'})).toContainText('12 minutes')
  await say('go back')
  await say('repeat')
  await expect(page.locator('.hands-free')).toContainText('Stir in')
  await say('stop listening')
  expect(await page.evaluate(()=>Reflect.get(window,'mic'))).toBeNull()
})

test('unavailable social post can be filled from a pasted caption',async({page})=>{
  await signIn(page)
  await page.goto('/new')
  await page.route('**/api/import-website',route=>route.fulfill({status:422,json:{error:'No caption'}}))
  await page.getByText('Instagram & TikTok',{exact:true}).click()
  await page.getByLabel('Instagram or TikTok link').fill('https://www.instagram.com/reel/sample/?igsh=abc')
  await page.getByText('Get caption',{exact:true}).click()
  await expect(page.getByText(/Could not read a public caption/)).toBeVisible()
  await page.getByLabel('Import text').fill('Pie\nIngredients:\n2 apples\nDirections:\nSlice apples. #dessert')
  await page.getByText('Fill recipe draft',{exact:true}).click()
  await expect(page.getByRole('textbox',{name:'Directions',exact:true})).toHaveValue('Slice apples.')
  await expect(page.getByText('Open original website')).toHaveAttribute('href','https://www.instagram.com/reel/sample/')
})
