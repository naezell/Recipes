import {groceryItem,scaleLine,parseScale,normalScale} from './quantities.ts'
import {servings} from './week.ts'
import type {RecipeCard} from './recipe'
export interface Stock {id:string;item:string;urgent:number}
export function minutes(s:string){
 const match=s.trim().match(/^(?:(\d+)\s*(?:h|hr|hrs|hours?))?\s*(?:(\d+)\s*(?:m|mins?|minutes?))?$/i)
 return match&&s.trim()?Number(match[1]||0)*60+Number(match[2]||0):null
}
export function ingredient(s:string){
 return groceryItem(s).label.trim().toLowerCase().replace(/\s+to taste$/,'')
  .replace(/\b(eggs|carrots|onions|lemons|apples|peppers|limes|bananas|chicken breasts)$/,s=>s.slice(0,-1))
}
export function rankDinners(cards:RecipeCard[],stock:Stock[],people:number,limit:number){
 const have=new Map(stock.map(x=>[ingredient(x.item),x]))
 return cards.flatMap(card=>{
  const time=minutes(card.totalTime)
  if(!card.ingredients.length||limit&&(time===null||time>limit))return []
  const usual=servings(card.yield)
  const factor=usual&&people?parseScale(people+'/'+usual):undefined
  const missing:string[]=[],found:string[]=[],first:string[]=[]
  for(const line of card.ingredients){
   const match=have.get(ingredient(line))
   const scaled=scaleLine(line,factor??normalScale)
   if(match){found.push(scaled);if(match.urgent)first.push(match.item)}
   else missing.push(scaled)
  }
  const score=found.length/card.ingredients.length+Math.min(first.length,3)*.08+(card.favorite?.025:0)
  return [{card,time,missing,found,first,factor,score}]
 }).sort((a,b)=>b.score-a.score||a.missing.length-b.missing.length||(a.time??Infinity)-(b.time??Infinity))
}
