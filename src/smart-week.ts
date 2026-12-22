import {addAmounts,displayAmount,groceryItem,unitWord,type Amount} from './quantities.ts'
import {ingredient,rankDinners,type Stock} from './dinner.ts'
import {shift,type Meal} from './week.ts'
import type {RecipeCard} from './recipe.ts'

// Spend each measured pantry quantity once per preview. Never infer a weight from a volume.
export function shoppingPreview(lines:string[],stock:string[]){
 const balance=new Map<string,Amount>()
 const key=(unit:string,label:string)=>unit+':'+ingredient(label)
 for(const line of stock){
  const item=groceryItem(line)
  if(!item.amount||!item.key)continue
  const k=key(item.unit,item.label)
  balance.set(k,addAmounts(balance.get(k)??{n:0,d:1},item.amount))
 }
 return lines.map(line=>{
  const item=groceryItem(line)
  const k=key(item.unit,item.label),have=balance.get(k)
  if(!item.amount||!item.key||!have?.n)return line
  const delta=addAmounts(item.amount,{n:-have.n,d:have.d})
  if(delta.n<=0){balance.set(k,{n:-delta.n,d:delta.d});return ''}
  balance.delete(k)
  // Avoid rounding a fractional requirement down. Keep the original line if precision is uncertain.
  if(delta.d>32){balance.set(k,have);return line}
  return [displayAmount(delta),unitWord(item.unit,delta),item.label].filter(Boolean).join(' ')
 })
}

export function suggestWeek(start:string,today:string,meals:Meal[],cards:RecipeCard[],stock:Stock[],people:number,limit:number){
 const used=new Set(meals.map(m=>m.recipeId))
 const ranked=rankDinners(cards.filter(c=>!used.has(c.id)),stock,people,limit)
 const needed=new Set<string>()
 const ideas=[]
 for(let i=0;i<7;i++){
  const day=shift(start,i)
  if(day<today||meals.some(m=>m.day===day)||!ranked.length)continue
  const extra=(r:typeof ranked[number])=>new Set(r.missing.map(ingredient).filter(x=>!needed.has(x))).size
  ranked.sort((a,b)=>Number(!!b.first.length)-Number(!!a.first.length)||extra(a)-extra(b)||b.score-a.score)
  const pick=ranked.shift()!
  const added=extra(pick)
  pick.missing.forEach(line=>needed.add(ingredient(line)))
  ideas.push({...pick,day,added})
 }
 return ideas
}
