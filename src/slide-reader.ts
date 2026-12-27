import {openImage,preparePhoto} from './photos'
import {parseRecipeText} from './import-text'

// Detect a full-width post between the phone's header and reaction bar.
// Require two strong boundaries at a familiar post aspect ratio.
export async function prepareSlide(file:File,keep=false){
  const jpeg=await preparePhoto(file)
  if(keep)return jpeg
  const image=await openImage(jpeg)
  const w=image.naturalWidth,h=image.naturalHeight
  if(h<1.8*w)return jpeg
  const canvas=document.createElement('canvas')
  canvas.width=64;canvas.height=h
  const ctx=canvas.getContext('2d')!
  ctx.drawImage(image,0,0,64,h)
  const data=ctx.getImageData(0,0,64,h).data
  const edge=(start:number,end:number)=>{
    let best=0,position=0
    for(let y=Math.round(h*start);y<h*end;y++){
      let score=0
      for(let i=y*256;i<(y+1)*256;i+=4)score+=Math.min(100,Math.abs(data[i-512]-data[i+512]))
      if(score>best){best=score;position=y}
    }
    return best>64*42?position:0
  }
  const top=edge(.1,.29),bottom=edge(.61,.87)
  if(!top||!bottom||![1,1.25,4/3].some(r=>Math.abs((bottom-top)/w-r)<.035))return jpeg
  canvas.width=w;canvas.height=bottom-top-4
  ctx.drawImage(image,0,-top-2)
  const cropped=canvas.toDataURL('image/jpeg',.94)
  canvas.width=canvas.height=0
  return cropped.length<1800000?cropped:jpeg
}

export async function enlarge(source:string){
  const image=await openImage(source)
  const canvas=document.createElement('canvas')
  const scale=Math.min(2.5,2100/Math.max(image.width,image.height))
  canvas.width=Math.round(image.width*scale)
  canvas.height=Math.round(image.height*scale)
  const ctx=canvas.getContext('2d')!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(image,0,0,canvas.width,canvas.height)
  // Remove decorative frames from the OCR copy of bordered recipe cards.
  const w=canvas.width,h=canvas.height
  const band=ctx.getImageData(0,0,Math.ceil(.05*w),h)
  for(let x=Math.floor(.015*w);x<band.width;x++){
    let dark=0
    for(let y=0;y<h;y++)if(band.data[4*(y*band.width+x)]<110)dark++
    if(dark>.87*h && ctx.getImageData(1,1,1,1).data[0]>200){
      ctx.fillStyle='#fff'
      ctx.fillRect(0,0,w,.04*w);ctx.fillRect(0,h-.04*w,w,.04*w)
      ctx.fillRect(0,0,.04*w,h);ctx.fillRect(.96*w,0,.04*w,h)
      ctx.fillRect(.865*w,0,.135*w,.078*h)
      break
    }
  }
  const png=canvas.toDataURL()
  canvas.width=canvas.height=0
  return png
}

export function readCard(text:string){
  const lines=text.split('\n').map(x=>x.trim()).filter(x=>x && !/^\d{1,2}\/\d{1,2}$/.test(x))
  const ingredients=lines.findIndex(l=>/^ingredients?\b/i.test(l))
  const steps=lines.findIndex(l=>/^(steps|instructions|directions|method)\b/i.test(l))
  const ready=lines.findIndex(l=>/ready in|serves?\s+\d/i.test(l))
  const tip=lines.findIndex(l=>/^tip[:.]/i.test(l))
  const limit=tip<0?lines.length:tip
  const tidy=lines.slice(0,limit).filter(x=>!/^@/.test(x))
  const parsed=parseRecipeText(tidy.join('\n')).recipe
  if(ingredients>=0 && steps>ingredients+1){
    parsed.ingredients=lines.slice(ingredients+1,steps).map(line=>line.replace(/^[e¢©®•»●*-]\s+/,'')
      .replace(/(\d\s+)[I|]b\b/g,'$1lb').replace(/\bthsp\b/gi,'tbsp'))
  }
  if(ingredients>0){
    parsed.title=lines.slice(0,ready>=0?Math.min(ingredients,ready):ingredients).join(' ').slice(0,160)
  }
  if(ready>=0){
    const header=lines[ready]
    const time=header.match(/(\d+)\s*min/i)
    const servings=header.match(/serves?\s*(\d+)/i)
    if(time)parsed.totalTime=time[1]+' min'
    if(servings)parsed.yield=servings[1]+' servings'
  }
  if(tip>=0)parsed.notes=lines[tip]
  return {recipe:parsed,card:ingredients>=0||steps>=0||parsed.ingredients.length>=2&&parsed.directions.length>0}
}
