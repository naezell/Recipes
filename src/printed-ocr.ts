import { createWorker, PSM } from 'tesseract.js'
import { openImage } from './photos'

async function prepareForOcr(source: string) {
  const image = await openImage(source)
  const canvas = document.createElement('canvas')
  canvas.width = 48
  canvas.height = 48
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return source
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const sample = context.getImageData(0, 0, canvas.width, canvas.height).data
  let darkPixels = 0
  let lightPixels = 0
  for (let index = 0; index < sample.length; index += 4) {
    const brightness = (sample[index] + sample[index + 1] + sample[index + 2]) / 3
    if (brightness < 90) darkPixels++
    if (brightness > 120) lightPixels++
  }
  const samples = sample.length / 4
  if (darkPixels / samples < .65 || lightPixels / samples < .01) return source

  // Dark screenshots benefit from dark-on-light text and more pixels per glyph.
  const scale = Math.max(1, Math.min(2.5, 2000 / Math.max(image.naturalWidth, image.naturalHeight)))
  const width = Math.round(image.naturalWidth * scale)
  const height = Math.round(image.naturalHeight * scale)
  const border = 16
  canvas.width = width + 2 * border
  canvas.height = height + 2 * border
  try {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, border, border, width, height)
    const pixels = context.getImageData(border, border, width, height)
    const { data } = pixels
    for (let index = 0; index < data.length; index += 4) {
      const gray = 255 - (data[index] * .299 + data[index + 1] * .587 + data[index + 2] * .114)
      data[index] = data[index + 1] = data[index + 2] = gray
    }
    context.putImageData(pixels, border, border)
    return canvas.toDataURL('image/png')
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

export async function scanPrinted(pages: string[], progress: (text: string) => void, onPage: (index: number, text: string) => void, preprocess?: (source:string)=>Promise<string>) {
  const assetUrl = new URL('/ocr/', location.origin)
  let page = 0
  let reportError: (error: unknown) => void = () => {}
  const failed = new Promise<never>((_, reject) => { reportError = reject })
  const opening = createWorker('eng', 1, {
    workerPath: new URL('worker.min.js', assetUrl).href,
    langPath: assetUrl.href.slice(0, -1),
    corePath: assetUrl.href,
    workerBlobURL: false,
    logger: event => progress(`Page ${page + 1} of ${pages.length} · ${event.status} ${Math.round(event.progress * 100)}%`),
    errorHandler: reportError,
  })
  const worker = await Promise.race([opening, failed])
  try {
    for (page = 0; page < pages.length; page++) {
      const input=preprocess ? await preprocess(pages[page]) : pages[page]
      const image = await prepareForOcr(input)
      const layout = !preprocess && image === input ? PSM.SINGLE_BLOCK : PSM.AUTO
      await Promise.race([worker.setParameters({ tessedit_pageseg_mode: layout }), failed])
      const { data } = await Promise.race([worker.recognize(image), failed])
      let text=data.text.trim()
      // Automatic layout can skip a small time/servings badge between headings.
      if(preprocess && /^ingredients?\b/im.test(text) && !/ready in|serves?\s+\d/i.test(text)){
        await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK})
        const again=await Promise.race([worker.recognize(image),failed])
        const header=again.data.text.match(/^.*ready in.*serves?\s+\d+.*$/im)
        if(header)text=text.replace(/^ingredients?\b/im,heading=>header[0]+'\n'+heading)
      }
      onPage(page,text)
    }
  } finally {
    await worker.terminate()
  }
}
