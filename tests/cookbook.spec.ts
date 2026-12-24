import { expect, test, type Page } from '@playwright/test'

const key = 'synthetic-test-cookbook-key-ample-length'

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel('Cookbook passphrase').fill(key)
  await page.evaluate(()=>localStorage.setItem('christmas-note-2026','1'))
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'My cookbook' })).toBeVisible()
}

async function newRecipe(page: Page, title: string) {
  await page.getByRole('link', { name: 'Add recipe' }).click()
  await page.getByLabel('Title', { exact: true }).fill(title)
  await page.getByRole('textbox', { name: 'Ingredients', exact: true }).fill('1 cup flour')
  await page.getByRole('textbox', { name: 'Directions', exact: true }).fill('Bake until golden.')
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

test('sharing defaults to a standalone recipe without a guest link', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => { Reflect.set(window, 'sentCopy', data) },
    })
  })
  await signIn(page)
  await newRecipe(page, 'Family Pie')
  const posts: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/shares')) posts.push(request.url())
  })
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share recipe' })
  await expect(dialog.getByLabel('Share as')).toHaveValue('copy')
  await expect(dialog.getByLabel('Include my notes')).not.toBeChecked()
  const text = 'Family Pie\n\nIngredients\n• 1 cup flour\n\nDirections\n1. Bake until golden.'
  await expect(dialog.getByLabel('Recipient preview')).toHaveValue(text)
  await dialog.getByRole('button', { name: 'Share a copy' }).click()
  expect(await page.evaluate(() => Reflect.get(window, 'sentCopy'))).toEqual({ text })
  expect(posts).toEqual([])
})

async function linkFromDialog(page: Page, notes: boolean) {
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share recipe' })
  await expect(dialog.getByLabel('Include my notes')).not.toBeChecked()
  await dialog.getByLabel('Share as').selectOption('link')
  if (notes) await dialog.getByLabel('Include my notes').check()
  await expect(dialog.getByRole('heading', { name: 'Recipient preview · Version 2' })).toBeVisible()
  await expect(dialog.getByText('Second revision note.')).toHaveCount(notes ? 1 : 0)
  const response = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/shares'))
  await dialog.getByRole('button', { name: 'Create link' }).click()
  await expect(dialog.getByText('Link created for version 2.')).toBeVisible()
  const link = await (await response).json() as { token: string }
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await dialog.getByRole('button', { name: 'Copy link' }).click()
  await expect(dialog.getByText('Link copied.')).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url).toContain(`/share#${link.token}`)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  return url
}

test('the share menu opens from a tap on the ready guest link and offers a copy fallback', async ({ page }) => {
  // Give this mobile session its own client address for the local Worker's sign-in limit.
  await page.route('**/api/session', route => route.continue({
    headers: { ...route.request().headers(), 'cf-connecting-ip': '192.0.2.23' },
  }))
  await page.addInitScript(() => {
    const attempts: Array<{ data: ShareData; activated: boolean }> = []
    Object.defineProperty(window, 'shareAttempts', { value: attempts })
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        attempts.push({ data, activated: navigator.userActivation.isActive })
        if (attempts.length === 1) throw new DOMException('Share menu blocked', 'NotAllowedError')
      },
    })
  })
  await signIn(page)
  await newRecipe(page, 'Share Menu Pie')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Share recipe' })
  const response = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/shares'))
  await dialog.getByLabel('Share as').selectOption('link')
  await dialog.getByRole('button', { name: 'Create link' }).click()
  const link = await (await response).json() as { token: string }
  const share = dialog.getByRole('button', { name: 'Open share menu' })
  await expect(share).toBeInViewport()
  const guestUrl = new URL(`/share#${link.token}`, page.url()).href
  const shareAttempts = () => page.evaluate(() => Reflect.get(window, 'shareAttempts'))
  expect(await shareAttempts()).toEqual([])
  await share.click()
  await expect(dialog.getByText('The share menu couldn’t open.', { exact: false })).toBeVisible()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await dialog.getByRole('button', { name: 'Copy link' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(guestUrl)
  await share.click()
  const attempt = { data: { title: 'Share Menu Pie', url: guestUrl }, activated: true }
  expect(await shareAttempts()).toEqual([attempt, attempt])
})

test('owner and guest flows, revision conflicts, note options and reports at 320 px', async ({ page, browser }) => {
  await signIn(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await newRecipe(page, 'Golden Pie')
  const recipeUrl = page.url()
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  const tab = await page.context().newPage()
  await tab.goto(page.url())
  await tab.getByRole('textbox', { name: 'Ingredients', exact: true }).fill('½ cup flour')
  await page.getByRole('textbox', { name: 'Ingredients', exact: true }).fill('¾ cup flour')
  await page.getByRole('textbox', { name: 'My notes', exact: true }).fill('Second revision note.')
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByText('¾ cup flour')).toBeVisible()
  await tab.getByRole('button', { name: 'Save recipe' }).click()
  await expect(tab.getByRole('alert')).toContainText('updated on another device')
  await expect(tab.getByRole('textbox', { name: 'Ingredients', exact: true })).toHaveValue('½ cup flour')
  await expect(tab.getByRole('region', { name: 'Latest saved version' })).toBeVisible()
  await tab.close()
  await page.reload()
  await expect(page.getByText('¾ cup flour')).toBeVisible()
  await page.getByRole('link', { name: 'Original', exact: true }).click()
  await expect(page.getByText('1 cup flour')).toBeVisible()
  await page.getByRole('link', { name: 'My version', exact: true }).click()
  await expect(page.getByText('¾ cup flour')).toBeVisible()
  const privateLink = await linkFromDialog(page, false)
  const notesLink = await linkFromDialog(page, true)

  const otherContext = await browser.newContext({ viewport: { width: 320, height: 740 } })
  try {
    const other = await otherContext.newPage()
    await other.goto(privateLink)
    await expect(other.getByRole('heading', { name: 'Golden Pie' })).toBeVisible()
    await expect(other.getByText('Second revision note.')).toHaveCount(0)
    await other.goto(notesLink)
    await expect(other.getByText('Second revision note.')).toBeVisible()
    await other.emulateMedia({ media: 'print' })
    await expect(other.getByText('Second revision note.')).toBeVisible()
    await expect(other.getByRole('button', { name: 'Flag a problem' })).toBeHidden()
    await other.emulateMedia({ media: 'screen' })

    const secondOwnerContext = await browser.newContext()
    try {
      const secondOwner = await secondOwnerContext.newPage()
      await signIn(secondOwner)
      await secondOwner.goto(recipeUrl)
      await expect(secondOwner.getByText('¾ cup flour')).toBeVisible()
    } finally { await secondOwnerContext.close() }

    await page.getByRole('link', { name: 'Original', exact: true }).click()
    await page.getByRole('button', { name: 'Restore as new version' }).click()
    await expect(page.getByLabel('Recipe versions').getByText('Version 3', { exact: true })).toBeVisible()
    await expect(page.getByText('1 cup flour')).toBeVisible()
    await other.reload()
    await expect(other.getByText('¾ cup flour')).toBeVisible()
    await other.getByRole('button', { name: 'Flag a problem' }).click()
    await expect(other.getByRole('dialog')).toBeVisible()
    expect(await other.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(true)
    await other.keyboard.press('Escape')
    await expect(other.getByRole('dialog')).toHaveCount(0)
    await expect(other.getByRole('button', { name: 'Flag a problem' })).toBeFocused()
    await other.getByRole('button', { name: 'Flag a problem' }).click()
    await other.getByLabel('Category').selectOption('Unclear step')
    await other.getByRole('textbox', { name: 'What happened?', exact: true }).fill('How long should this bake?')
    await other.getByRole('button', { name: 'Send report' }).click()
    await expect(other.getByRole('dialog').getByRole('status')).toHaveText('Saved. Thank you!')
    await other.goto(new URL('/reports', recipeUrl).href)
    await expect(other.getByRole('heading', { name: 'Open your cookbook' })).toBeVisible()

    await page.getByRole('link', { name: 'Reports', exact: true }).click()
    await expect(page.getByText('Shared recipe · Version 2')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Golden Pie' })).toHaveAttribute('href', new URL(recipeUrl).pathname + '?revision=2')
    await page.getByRole('button', { name: 'Mark resolved' }).click()
    await expect(page.getByText('No open reports.')).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Resolved', exact: true }).click()
    await expect(page.getByText('How long should this bake?')).toBeVisible()
    await page.goto(recipeUrl)
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await page.getByText('Active links (2)').click()
    page.once('dialog', dialog => dialog.accept())
    await page.getByRole('listitem').filter({ hasText: 'Version 2 · Notes private' }).getByRole('button', { name: 'Revoke' }).click()
    await expect(page.getByText('Active links (1)')).toBeVisible()
    await other.goto(privateLink)
    await expect(other.getByRole('alert')).toContainText('revoked')
    await other.goto(notesLink)
    await expect(other.getByText('Second revision note.')).toBeVisible()

    await signIn(other)
    await other.getByRole('searchbox').fill('flour')
    await other.getByRole('button', { name: 'Favorite Golden Pie' }).click()
    await expect(other.getByRole('button', { name: 'Favorite Golden Pie' })).toHaveAttribute('aria-pressed', 'true')
    await other.getByRole('button', { name: 'Favorites', exact: true }).click()
    await other.getByRole('link', { name: 'Golden Pie' }).click()
    await expect(other.getByText('1 cup flour')).toBeVisible()
    await other.setViewportSize({ width: 1280, height: 900 })
    await expect(other.getByRole('heading', { name: 'Golden Pie' })).toBeVisible()
    expect(await other.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
  } finally {
    await otherContext.close()
  }
})

async function card(page: Page, lines: string[], dark = false) {
  const encoded = await page.evaluate(({ lines, dark }) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 650
    const pen = canvas.getContext('2d')!
    pen.fillStyle = dark ? '#25252a' : 'white'
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.fillStyle = dark ? 'white' : 'black'
    pen.font = '52px Arial, sans-serif'
    lines.forEach((line, index) => pen.fillText(line, 75, 120 + 100 * index))
    return canvas.toDataURL('image/png').split(',')[1]
  }, { lines, dark })
  return Buffer.from(encoded, 'base64')
}

test('two printed pages are scanned locally, corrected, and stored with the original', async ({ page, browser, baseURL }) => {
  test.setTimeout(70_000)
  await signIn(page)
  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  const foreign: string[] = []
  page.context().on('request', request => {
    if (request.url().startsWith('http') && !request.url().startsWith(baseURL!)) foreign.push(request.url())
  })
  const front = await card(page, ['Maple Pancakes', 'Ingredients', '1/2 cup flour', '1 cup milk'])
  const back = await card(page, ['Directions', 'Whisk until smooth.', 'Cook on a hot griddle.'], true)
  await page.getByLabel('Choose photos').setInputFiles([
    { name: 'back.png', mimeType: 'image/png', buffer: back },
    { name: 'front.png', mimeType: 'image/png', buffer: front },
  ])
  await page.getByRole('button', { name: 'Page 2', exact: true }).click()
  await page.getByRole('button', { name: 'Move earlier' }).click()
  await expect(page.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Read printed text' }).click()
  await expect(page.getByText('Printed text is ready to review.', { exact: false })).toBeVisible({ timeout: 50_000 })
  await expect(page.getByRole('textbox', { name: 'Import text', exact: true })).toHaveValue(/Maple Pancakes[\s\S]*hot griddle/i)
  await page.getByRole('button', { name: 'Fill recipe draft' }).click()
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Maple Pancakes')
  await expect(page.getByRole('textbox', { name: 'Ingredients', exact: true })).toHaveValue(/1\/2 cup flour/)
  await page.getByRole('textbox', { name: 'Ingredients', exact: true }).fill('¾ cup flour\n1 cup milk')
  const review = page.getByRole('checkbox', { name: 'I checked the quantities, fractions, units, and steps.' })
  expect(await review.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true)
  await review.check()
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('heading', { name: 'Maple Pancakes' })).toBeVisible()
  await page.getByRole('link', { name: 'Original', exact: true }).click()
  await expect(page.getByText('¾ cup flour')).toBeVisible()
  await page.getByText('Source photos (2)', { exact: true }).click()
  for (const n of [1, 2]) {
    const image = page.getByRole('img', { name: `Source photo ${n}` })
    await expect(image).toBeVisible()
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(100)
  }
  const path = new URL(page.url()).pathname
  const guest = await browser.newContext()
  try {
    expect((await guest.request.get(`${baseURL}/api${path}/photos/1`)).status()).toBe(401)
  } finally { await guest.close() }
  expect(foreign).toEqual([])

  await page.getByRole('link', { name: 'My cookbook' }).click()
  await page.getByRole('link', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Choose photos').setInputFiles([{ name: 'too-faint.png', mimeType: 'image/png', buffer: await card(page, []) }])
  await expect(page.getByRole('img', { name: 'Import source page 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Rotate', exact: true }).click()
  await page.getByRole('button', { name: 'Enter manually' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Manually entered scones')
  await page.getByRole('checkbox', { name: 'I checked the quantities, fractions, units, and steps.' }).check()
  await page.getByRole('button', { name: 'Save recipe' }).click()
  await expect(page.getByRole('heading', { name: 'Manually entered scones' })).toBeVisible()
  await expect(page.getByText('Source photos (1)', { exact: true })).toBeVisible()
})

test('pasting recipe text fills the editable draft', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Add recipe' }).click()
  await page.getByRole('button', { name: 'Paste text' }).click()
  await page.getByRole('textbox', { name: 'Import text', exact: true }).fill(
    'Sunday Toast\nIngredients\n2 slices bread\nDirections\nToast both sides.\nNotes: See the reverse',
  )
  await page.getByRole('button', { name: 'Fill recipe draft' }).click()
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Sunday Toast')
  await expect(page.getByRole('textbox', { name: 'Ingredients', exact: true })).toHaveValue('2 slices bread')
  await page.getByText('Unsorted text to review').click()
  await expect(page.getByText('See the reverse', { exact: true })).toBeVisible()
})

test('Abby can preview all themes and keep her choice across visits', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Abby’s Recipes')
  const picker = page.getByRole('combobox', { name: 'Theme' })
  await expect(picker).toHaveValue('auto')
  await expect(picker.locator('option')).toHaveCount(18)
  const colors = new Set<string>()
  for (let index = 0; index < 10; index++) {
    await picker.selectOption({ index: index + 7 })
    colors.add(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor))
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(colors.size).toBe(10)
  await signIn(page)
  await expect(picker).toHaveValue('pixel')
  await page.reload()
  await expect(picker).toHaveValue('pixel')
  for (const value of ['lavender', 'christmas', 'easter', 'valentines', 'mothers', 'fourth', 'thanksgiving']) {
    await picker.selectOption(value)
    await expect(page.locator('html')).toHaveAttribute('data-theme', value)
    const header = page.locator('.masthead')
    expect(await header.evaluate(node => getComputedStyle(node).backgroundColor)).not.toMatch(/^rgb\(25[0-5],/)
    if (value !== 'lavender') await expect(page.locator('.season-art')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await picker.selectOption('auto')
  await page.reload()
  await expect(picker).toHaveValue('auto')
  await expect(picker.locator('option[value="auto"]')).toContainText('Lavender Fields')
  await page.goto('/share')
  await expect(page).toHaveTitle('Shared cookbook')
  await expect(picker).toHaveCount(0)
})

test('deleting a recipe requires confirmation and leaves other recipes intact', async ({ page }) => {
  await signIn(page)
  await newRecipe(page, 'Keep this cake')
  await page.goto('/')
  await newRecipe(page, 'Duplicate pie')
  const remove = page.getByRole('button', { name: 'Delete recipe' })
  await remove.click()
  const dialog = page.getByRole('dialog', { name: 'Delete recipe?' })
  await expect(dialog).toContainText('Duplicate pie')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.reload()
  await remove.click()
  await dialog.getByRole('button', { name: 'Move to Recently Deleted' }).click()
  await expect(page.getByRole('heading', { name: 'My cookbook' })).toBeVisible()
  await expect(page.locator('.card').getByText('Keep this cake')).toBeVisible()
  await expect(page.getByText('Duplicate pie')).toHaveCount(0)
})
