import { PHOTO_BYTES } from './recipe'

const MAX_INPUT_BYTES = 30 * 1024 * 1024
const MAX_DIMENSION = 2100

export async function preparePhoto(file: File) {
  if (file.size > MAX_INPUT_BYTES) throw new Error('Choose a photo smaller than 30 MB.')
  if (!/^(image\/(jpeg|png|webp|heic|heif))$/i.test(file.type) &&
      !(file.type === '' && /\.(jpe?g|png|webp|hei[cf])$/i.test(file.name))) {
    throw new Error('Choose a JPEG, PNG, WebP, or a HEIC photo your browser can open.')
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await openImage(url)
    return compressedJpeg(image)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function rotatePhoto(source: string) {
  return compressedJpeg(await openImage(source), true)
}

export function openImage(source: string): Promise<HTMLImageElement> {
  const image = new Image()
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This photo could not be opened. Try exporting it as JPEG or selecting a screenshot.'))
    image.src = source
  })
}

function compressedJpeg(image: HTMLImageElement, rotate = false) {
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('This photo has no readable image.')
  // The image element displays its EXIF-oriented dimensions before the canvas re-encodes it.
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Photo processing is unavailable in this browser.')
  let scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight))
  try {
    for (const quality of [.87, .75, .63, .53]) {
      const width = Math.max(1, Math.round(image.naturalWidth * scale))
      const height = Math.max(1, Math.round(image.naturalHeight * scale))
      canvas.width = rotate ? height : width
      canvas.height = rotate ? width : height
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      if (rotate) {
        context.translate(height, 0)
        context.rotate(Math.PI / 2)
      }
      context.drawImage(image, 0, 0, width, height)
      const result = canvas.toDataURL('image/jpeg', quality)
      if (result.startsWith('data:image/jpeg;base64,') && Math.ceil((result.length - 23) * 3 / 4) <= PHOTO_BYTES) return result
      scale *= .82
    }
    throw new Error('This photo could not be compressed. Try cropping around the recipe.')
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
