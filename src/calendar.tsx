import { shoppingPreview,suggestWeek } from './smart-week'
import { scaleText } from './quantities'
import { type Stock } from './dinner'
import { useState } from 'react'
import { api, message } from './api'
import { localDate, type MealEntry } from './household'
import { displayAmount, parseScale, scaleLine, scaleYield } from './quantities'
import type { RecipeCard } from './recipe'
import { ErrorText, Modal, useData } from './ui'
import { monday, servings, shift, type Meal } from './week'

const label = (day: string) => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

export function Calendar() {
  const [start, setStart] = useState(monday(localDate()))
  const recipes = useData<RecipeCard[]>('/recipes')
  const queue = useData<MealEntry[]>('/meal-queue')
  return <>
    <div className="actions">
      <button className="quiet" onClick={() => setStart(shift(start, -7))}>← Previous</button>
      <button className="secondary" onClick={() => setStart(monday(localDate()))}>This week</button>
      <button className="quiet" onClick={() => setStart(shift(start, 7))}>Next →</button>
    </div>
    <ErrorText>{recipes.error}</ErrorText>
    {recipes.data && <Week key={start} start={start} cards={recipes.data} queue={queue.data ?? []}/>}
  </>
}

function Week({start,cards,queue}: {start:string; cards:RecipeCard[]; queue:MealEntry[]}) {
  const path = '/week?start=' + start
  const {data, setData, error} = useData<Meal[]>(path)
  const stock=useData<Stock[]>('/pantry')
  const [useStock,setUseStock]=useState(false)
  const [serves,setServes]=useState('')
  const [limit,setLimit]=useState('')
  const [suggest,setSuggest]=useState(false)
  const [day, setDay] = useState('')
  const [shopping, setShopping] = useState(false)
  const [skip, setSkip] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [pick, setPick] = useState('')
  const [filter, setFilter] = useState('')
  const [amount, setAmount] = useState('1')
  const [people, setPeople] = useState('')
  const [base, setBase] = useState('')
  const selected = cards.find(c=>c.id===pick)
  const factor = parseScale(people ? (base ? people+'/'+base : '') : amount)
  const planned = (data??[]).flatMap(meal=>{
    const card=cards.find(c=>c.id===meal.recipeId)
    return card ? [{meal,card}] : []
  })
  const pending = planned.filter(x=>!x.meal.shopped)
  const selection = pending.map(({meal,card})=>({
    id:meal.id, version:meal.version, revision:card.revision,
    indices:card.ingredients.flatMap((_,i)=>skip.includes(meal.id+i)?[]:[i])
  })).filter(x=>x.indices.length)
  const valid=(!serves||/^[1-9]\d?$/.test(serves))&&(!limit||/^[1-9]\d{0,3}$/.test(limit))
  const ideas=suggest&&valid?suggestWeek(start,localDate(),data??[],cards,stock.data??[],Number(serves),Number(limit)):[]
  const pantry=(stock.data??[]).map(x=>x.item).sort()
  const lines=shopping?pending.flatMap(({meal,card})=>card.ingredients.flatMap((line,i)=>skip.includes(meal.id+i)?[]:[scaleLine(line,parseScale(meal.scale)!)])):[]
  const buys=shoppingPreview(lines,useStock?pantry:[])
  async function save(method:string, body:unknown, success:string) {
    setBusy(true); setProblem(''); setNotice('')
    try {
      setData(await api<Meal[]>(path,method,body))
      setDay('');setShopping(false);setNotice(success)
    } catch(e) {setProblem(message(e))} finally {setBusy(false)}
  }
  function choose(card:RecipeCard) {
    setPick(card.id);setBase(String(servings(card.yield)??''));setAmount('1');setPeople('')
  }
  const priority = (c:RecipeCard) => (queue.some(q=>q.recipeId===c.id && q.plannedFor===day)?10:0)
    + (queue.some(q=>q.recipeId===c.id)?4:0) + (c.favorite?2:0) - (planned.some(p=>p.card.id===c.id)?8:0)
  const choices = cards.filter(c=>[c.title,c.category,...c.tags,...c.ingredients].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b)=>priority(b)-priority(a))
  if (!data) return error?<ErrorText>{error}</ErrorText>:<p>Opening this week…</p>
  return <section className="week-plan">
    <h2>{label(start)} – {label(shift(start,6))}</h2>
    <div className="actions"><button disabled={busy||!pending.length} onClick={()=>{setUseStock(false);setShopping(true);setProblem('');setSkip([])}}>Build grocery list ({pending.length})</button>
      <a href="/plan?tab=groceries">Open groceries</a></div>
    <details onToggle={e=>setSuggest(e.currentTarget.open)} className="panel">
      <summary>Suggest dinners for open nights</summary>
      <p>Start with use-first ingredients, then favor recipes that share a shopping list. Existing plans and past dates stay untouched.</p>
      <div className="week-fields">
       <label>People per dinner<input type="number" min="1" max="99" value={serves} placeholder="As written" onChange={e=>setServes(e.target.value)}/></label>
       <label>Maximum minutes<input type="number" min="1" value={limit} placeholder="Any" onChange={e=>setLimit(e.target.value)}/></label>
      </div>
      {stock.error?<ErrorText>{stock.error}</ErrorText>:!stock.data?<p>Loading pantry…</p>:!valid?<p>Enter whole numbers for servings and time.</p>:!ideas.length?<p>No more matching dinners for open dates. Try another week or time limit.</p>:ideas.map(x=>
       <article className="meal-slot" key={x.day}>
        <strong>{label(x.day)} · {x.card.title}</strong>
        <small>{x.factor?displayAmount(x.factor)+'×':serves?'Check yield · original batch':'Original batch'} · {x.added} new shopping items in this menu</small>
        {!!x.first.length&&<p>Use first · {x.first.join(', ')}</p>}
        <button disabled={busy} onClick={()=>save('POST',{id:crypto.randomUUID(),day:x.day,recipeId:x.card.id,scale:x.factor?scaleText(x.factor):'1',openOnly:true},'Dinner added to '+label(x.day))}>Add {x.card.title}</button>
       </article>)}
    </details>
    {notice && <p role="status">{notice}</p>}
    {!day&&!shopping&&<ErrorText>{problem}</ErrorText>}
    <div className="week-days">{Array.from({length:7},(_,i)=>shift(start,i)).map(date=>
      <article className="panel" key={date} onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault()
        const item=data.find(x=>x.id===e.dataTransfer.getData('text/plain'))
        if(item&&!busy&&item.day!==date)void save('PATCH',{...item,day:date},'Meal moved.')
      }}>
        <h3>{label(date)}{date===localDate()?' · Today':''}</h3>
        {planned.filter(x=>x.meal.day===date).map(({meal,card})=>
          <div className="meal-slot" draggable key={meal.id} onDragStart={e=>e.dataTransfer.setData('text/plain',meal.id)}>
            <a href={'/recipes/'+card.id+'?scale='+encodeURIComponent(meal.scale)}>{card.title}</a>
            <small>{displayAmount(parseScale(meal.scale)!)}× · {scaleYield(card.yield,parseScale(meal.scale)!)}{meal.shopped?' · Groceries sent':''}</small>
            <details><summary>Move or remove</summary>
              <label>Move to<input type="date" value={date} disabled={busy} onChange={e=>{
                if(e.target.value) void save('PATCH',{...meal,day:e.target.value},'Moved to '+label(e.target.value))
              }}/></label>
              <button className="quiet" disabled={busy} onClick={()=>save('DELETE',meal,meal.shopped?'Meal removed. Groceries kept.':'Meal removed.')}>Remove meal</button>
            </details>
          </div>)}
        <button className="secondary" disabled={busy} onClick={()=>{setDay(date);setFilter('');setPick('');setProblem('')}}>+ Add meal</button>
      </article>)}</div>
    {day && <Modal title={'Cook on '+label(day)} close={()=>setDay('')}>
      {!selected ? <>
        <label>Find a recipe or ingredient<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} /></label>
        <p>Queued recipes and favorites come first. Meals already planned move down.</p>
        {!choices.length && <p>No matches. <a href="/">Open cookbook</a></p>}
        {choices.map(c=><button className="week-choice secondary" key={c.id} onClick={()=>choose(c)}>{c.title} {c.favorite?'★':''} · {c.totalTime||c.yield}</button>)}
      </> : <>
        <h3>{selected.title}</h3><button className="quiet" onClick={()=>setPick('')}>Change recipe</button>
        <p>Original yield · {selected.yield||'Unspecified'}</p>
        <div className="week-fields"><label>Usually serves<input type="number" min="1" max="99" value={base} onChange={e=>setBase(e.target.value)}/></label>
          <label>Eating tonight<input type="number" min="1" max="99" value={people} onChange={e=>setPeople(e.target.value)}/></label></div>
        <label>Or use a multiplier<input type="text" inputMode="decimal" value={people?(factor?displayAmount(factor):''):amount}
          onChange={e=>{setPeople('');setAmount(e.target.value)}}/></label>
        <div className="actions">{['0.5','1','1.5','2'].map(x=><button key={x} className="secondary" onClick={()=>{setPeople('');setAmount(x)}}>{x}×</button>)}</div>
        {factor?<><h3>{displayAmount(factor)}× batch · {scaleYield(selected.yield,factor)}</h3>
          <details><summary>Check ingredients</summary>{selected.ingredients.map((line,i)=><p key={i}>{scaleLine(line,factor)}</p>)}</details></>:<p>Enter both serving counts or choose a multiplier.</p>}
        <button disabled={busy||!factor} onClick={()=>save('POST',{id:crypto.randomUUID(),day,recipeId:pick,scale:people?people+'/'+base:amount},'Meal added.')}>Save meal</button>
      </>}
      <ErrorText>{problem}</ErrorText>
    </Modal>}
    {shopping && <Modal title="Shop this week" close={()=>setShopping(false)}>
      <p>Uncheck pantry items you already have. Compatible quantities combine in Groceries. Meals sent once are excluded next time.</p>
      {!!pantry.length&&<div className="panel">
       <label className="check"><input type="checkbox" checked={useStock} disabled={busy} onChange={e=>setUseStock(e.target.checked)}/>Subtract measured pantry amounts</label>
       <p>Use matching units once across selected lines. Keep those lines checked. Pantry records stay unchanged, so update them after cooking.</p>
       {useStock&&<><h3>Review before sending</h3>{lines.map((line,i)=><p key={i}>{line} → {buys[i]?'Buy '+buys[i]:'Covered by pantry'}</p>)}</>}
      </div>}
      {pending.map(({meal,card})=><section key={meal.id}>
        <h3>{label(meal.day)} · {card.title}</h3>
        {card.ingredients.map((line,i)=><label className="check" key={i}><input type="checkbox" disabled={busy} checked={!skip.includes(meal.id+i)}
          onChange={e=>setSkip(e.target.checked?skip.filter(k=>k!==meal.id+i):[...skip,meal.id+i])}/>{scaleLine(line,parseScale(meal.scale)!)}</label>)}
      </section>)}
      <ErrorText>{problem}</ErrorText>
      <button disabled={busy||!selection.length} onClick={()=>save('POST',{shop:selection,...(useStock?{pantry}: {})},buys.some(Boolean)?'Added to your shared grocery list.':'Pantry covers these meals.')}>{useStock&&!buys.some(Boolean)?'Mark covered meals shopped':'Send to groceries'}</button>
    </Modal>}
  </section>
}
