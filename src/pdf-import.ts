import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { preparePhoto } from './photos'
import { MAX_PHOTOS } from './recipe'

GlobalWorkerOptions.workerSrc = workerURL

export async function readPdf(file: File, first: number, count: number | 'all', progress: (value:string)=>void) {
  if (file.size > 30*1024*1024) throw Error('Choose a PDF under 30 MB or export just the recipe pages.')
  if (!Number.isInteger(first) || first < 1 || (count !== 'all' && (!Number.isInteger(count) || count < 1 || count > MAX_PHOTOS)))
    throw Error('Choose a starting page and one to four pages.')
  const task = getDocument({data: await file.arrayBuffer(), isEvalSupported:false, useWasm:false, maxImageSize:25000000})
  const photos:string[] = [], texts:string[] = [], scans:number[] = []
  try {
    const doc = await task.promise
    if (count === 'all') {
      if (doc.numPages > MAX_PHOTOS) throw Error('This recipe is longer than four pages. Use Import PDF to select pages or paste the recipe text.')
      count = doc.numPages
    }
    if (first + count - 1 > doc.numPages) throw Error('This PDF has '+doc.numPages+' page(s). Adjust your selection.')
    for(let n=first;n<first+count;n++){
      progress('Reading page '+n+' of '+doc.numPages+'…')
      const page = await doc.getPage(n)
      const {width,height}=page.getViewport({scale:1})
      const viewport=page.getViewport({scale:2000/Math.max(width,height)})
      const canvas=document.createElement('canvas')
      try {
        canvas.width=Math.ceil(viewport.width)
        canvas.height=Math.ceil(viewport.height)
        await page.render({canvas,viewport}).promise
        const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.94))
        if(!blob) throw Error('Could not preview this page.')
        photos.push(await preparePhoto(new File([blob],'page.jpg',{type:blob.type})))
        const content=await page.getTextContent()
        let text='', y:number|undefined
        for(const item of content.items){
          if(!('str' in item)) continue
          if(y!==undefined && Math.abs(item.transform[5]-y)>Math.max(3,item.height*.55)) text+='\n'
          text+=item.str+(item.hasEOL?'\n':' ')
          y=item.hasEOL?undefined:item.transform[5]
        }
        if(text.replace(/\s/g,'').length<25) scans.push(texts.length)
        texts.push(text.trim())
      } finally {canvas.width=canvas.height=0;page.cleanup()}
    }
  } catch(e){
    if(e instanceof Error && e.name==='PasswordException') throw Error('Choose an unlocked copy of the PDF.')
    throw e
  } finally {await task.destroy()}
  let warning=''
  if(scans.length){
    try{
      const {scanPrinted}=await import('./printed-ocr')
      await scanPrinted(scans.map(i=>photos[i]),progress,(i,text)=>{if(text)texts[scans[i]]=text})
    }catch{warning='Some pages could not be scanned. Try Read printed text under Scan photos.'}
  }
  const rawText=texts.join('\n\n').trim()
  if(rawText.length>40000) throw Error('Too much text. Choose fewer pages.')
  return {photos,rawText,warning}
}
