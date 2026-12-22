import {useState} from 'react'
import {api,message} from './api'
import {useData,ErrorText} from './ui'
import {rankDinners,type Stock} from './dinner'
import {scaleText,displayAmount} from './quantities'
import type {RecipeCard} from './recipe'
import {localDate} from './household'
import {monday} from './week'

export function Pantry({shop}:{shop:(lines:string[])=>void}){
 const stock=useData<Stock[]>('/pantry'),recipes=useData<RecipeCard[]>('/recipes')
 const [list,setList]=useState(''),[time,setTime]=useState(''),[people,setPeople]=useState(''),[query,setQuery]=useState('')
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [planned,setPlanned]=useState<string[]>([])
 async function change(method:string,body:unknown){
  setBusy(true);setError('')
  try{stock.setData(await api<Stock[]>('/pantry',method,body));if(method==='POST')setList('')}
  catch(e){setError(message(e))}finally{setBusy(false)}
 }
 async function plan(recipeId:string,scale:string){
  setBusy(true);setError('')
  try{
   const day=localDate()
   await api('/week?start='+monday(day),'POST',{day,id:crypto.randomUUID(),recipeId,scale})
   setPlanned([...planned,recipeId]);setNotice('Added to today in your weekly planner.')
  }catch(e){setError(message(e))}finally{setBusy(false)}
 }
 const valid=(!people||/^[1-9]\d?$/.test(people))&&(!time||/^[1-9]\d{0,3}$/.test(time))
 const ideas=rankDinners((recipes.data??[]).filter(c=>[c.title,c.category,...c.ingredients].join(' ').toLowerCase().includes(query.toLowerCase())),stock.data??[],Number(people),Number(time))
 return <>
  <section className="panel">
   <h2>What's for dinner?</h2>
   <form onSubmit={e=>{e.preventDefault();void change('POST',{items:list})}}>
    <label>In the pantry<textarea rows={2} maxLength={2000} placeholder="2 cups milk, 6 eggs, chicken, rice" value={list} onChange={e=>setList(e.target.value)}/></label>
    <button disabled={busy||!stock.data||!list.trim()}>Add ingredients</button>
   </form>
   <details><summary>Shared pantry ({stock.data?.length??0}) · mark what to use first</summary>
   {stock.data?.map(x=><div className="actions" key={x.id}>
    <label className="check"><input type="checkbox" checked={!!x.urgent} disabled={busy} onChange={e=>change('PATCH',{id:x.id,first:e.target.checked})}/>{x.item}</label>
    <button className="quiet" disabled={busy} onClick={()=>change('DELETE',{id:x.id})}>Remove</button>
   </div>)}</details>
   <label>Search recipes or ingredients<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="week-fields">
    <label>People<input type="number" min="1" max="99" placeholder="As written" value={people} onChange={e=>setPeople(e.target.value)}/></label>
    <label>Max minutes<input type="number" min="1" placeholder="Any" value={time} onChange={e=>setTime(e.target.value)}/></label>
   </div>
   <p>Add quantities such as 2 cups milk for weekly shopping deductions. Dinner matches use ingredient names. Check quantities before cooking. A time limit hides recipes without a recognized duration.</p>
   <ErrorText>{error||recipes.error||stock.error}</ErrorText><p role="status">{notice}</p>
  </section>
  {!valid?<p>Enter whole numbers for people and minutes.</p>:!stock.data||!recipes.data?<p>Loading…</p>:!ideas.length?<p>No matches. Try removing a filter.</p>:
   ideas.slice(0,12).map(({card,found,first,missing,factor})=>{
    const scale=factor?scaleText(factor):'1'
    return <section className="panel planning" key={card.id}>
     <h3><a href={'/recipes/'+card.id+'?scale='+encodeURIComponent(scale)}>{card.title}</a></h3>
     <p>{found.length} of {card.ingredients.length} ingredients on hand · {card.totalTime||'Time unknown'} · {factor?displayAmount(factor)+'×':people?'Check yield · original batch':'Original batch'}</p>
     {!!first.length&&<strong>Use first · {first.join(', ')}</strong>}
     <p>{missing.length?'Check or buy · '+missing.join(' · '):'All ingredient names matched'}</p>
     <details><summary>Check pantry amounts</summary>{found.map((x,i)=><p key={i}>{x}</p>)}</details>
     <div className="actions">
      <button disabled={busy||planned.includes(card.id)} onClick={()=>plan(card.id,scale)}>Plan tonight</button>
      {!!missing.length&&<button className="secondary" onClick={()=>shop(missing)}>Shop missing items</button>}
     </div>
    </section>
   })}
 </>
}
