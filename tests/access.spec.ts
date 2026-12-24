import {test,expect} from '@playwright/test'
import {createHash} from 'node:crypto'
// @ts-expect-error Miniflare test harness is plain JS
import {localWorker,passphrase} from './local-worker.mjs'

test('Christmas gift, passkey enrollment, return and revocation',async ({page})=>{
  const {origin,db,runtime}=await localWorker()
  try{
    const cd=await page.context().newCDPSession(page)
    await cd.send('WebAuthn.enable')
    await cd.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
    const code='a'.repeat(64)
    await db.prepare("INSERT INTO gift_access(id,token_hash,expires) VALUES('christmas-2026',?,?)")
      .bind(createHash('sha256').update(code).digest('hex'),Date.now()+60000).run()
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    await page.goto(origin.replace('127.0.0.1','localhost')+'/christmas#'+code)
    await expect(button('Open My Gift')).toBeVisible()
    expect(page.url()).not.toContain(code)
    expect(await db.prepare("SELECT claimed FROM gift_access").first('claimed')).toBeNull()
    await expect(page.locator('html')).toHaveAttribute('data-theme','christmas')
    await button('Open My Gift').click()
    await button('Open My Cookbook').click({timeout:5000})
    await page.getByRole('dialog').getByText('Set up a passkey').click()
    await expect(page.getByText(/Passkey saved/)).toBeVisible()
    await button('Continue to my cookbook').click()
    await button('Sign out').click()
    await button('Use a passkey').click()
    await expect(button('Sign out')).toBeVisible()
    await page.getByText('Passkeys & gift access').click()
    await page.getByLabel('Confirm cookbook passphrase').fill(passphrase)
    page.once('dialog',dialog=>dialog.accept())
    await button('Revoke gift access').click()
    await expect(button('Sign in')).toBeVisible()
    expect(await db.prepare('SELECT COUNT(*) AS n FROM cookbook_passkeys').first('n')).toBe(0)
  }finally{await runtime.dispose()}
})
