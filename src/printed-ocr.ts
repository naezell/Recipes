import { createWorker } from 'tesseract.js'

export async function scanPrinted(pages: string[], progress: (text: string) => void, onPage: (index: number, text: string) => void) {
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
      const { data } = await Promise.race([worker.recognize(pages[page]), failed])
      onPage(page, data.text.trim())
    }
  } finally {
    await worker.terminate()
  }
}
