// Render the cookbook monogram in each theme for Safari's PNG touch icons.
import {chromium} from 'playwright'
import {mkdir,readFile} from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.RECIPE_BOX_CHROMIUM,args:['--no-sandbox']})
const page=await browser.newPage({viewport:{width:180,height:180}})
await page.setContent(`<style>${await readFile('src/styles.css','utf8')}\n${await readFile('src/themes.css','utf8')}
body{display:grid;place-items:center;background:var(--outer)}
.book{width:126px;height:142px;background:var(--cloth);color:var(--foil);border-radius:9px 12px 10px 9px;box-shadow:0 6px 0 #ffedcd,0 10px 0 var(--cloth),0 12px 14px #0004;position:relative;display:grid;place-items:center;transform:translateY(-5px)}
.book:before{content:"";position:absolute;inset:8px 8px 8px 18px;border:2px solid currentColor;border-radius:6px}
.book:after{content:"";position:absolute;left:10px;top:0;bottom:0;border-left:2px solid currentColor;opacity:.65}
strong{font:bold italic 94px Georgia,serif;margin:-16px 0 0 5px}
span{position:absolute;bottom:13px;left:0;right:0;font:24px Georgia;text-align:center;padding-left:10px}
</style><div class="book"><strong>A</strong><span>♥</span></div>`)
await mkdir('public/marks',{recursive:true})
for(const file of ['src/theme.tsx','src/holidays.ts']){
 const src=await readFile(file,'utf8')
 for(const [,id] of src.matchAll(/^  (\w+): '/gm)){
  await page.evaluate(({id,holiday})=>{
    const root=document.documentElement
    root.dataset.theme=id
    root.toggleAttribute('data-holiday',holiday)
    const css=getComputedStyle(root)
    const get=k=>css.getPropertyValue('--'+k)
    root.style.setProperty('--outer',get(holiday?'selected-surface':'canvas'))
    root.style.setProperty('--cloth',get(holiday?'holiday-header':'primary'))
    root.style.setProperty('--foil',get(holiday?'paper':'on-primary'))
  },{id,holiday:file.endsWith('holidays.ts')})
  await page.screenshot({path:'public/marks/'+id+'.png'})
 }
}
await browser.close()
