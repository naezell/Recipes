export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export const privateHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
}

export function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(value, { status, headers: { ...privateHeaders, ...headers } })
}

export async function readJson(request: Request, limit = 300_000): Promise<Record<string, unknown>> {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'Send JSON to continue.')
  }
  if (!request.body) throw new HttpError(400, 'A request body is required.')
  if (Number(request.headers.get('Content-Length')) > limit) throw new HttpError(413, 'This save is too large.')
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw new HttpError(413, 'This save is too large.')
      }
      text += decoder.decode(value, { stream: true })
    }
    const payload: unknown = JSON.parse(text + decoder.decode())
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error()
    return payload as Record<string, unknown>
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'The request could not be read.')
  } finally {
    reader.releaseLock()
  }
}

export function positiveInteger(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new HttpError(400, 'Choose a valid revision.')
  }
  return value
}

export function boundedString(value: unknown, max: number, label: string) {
  if (typeof value !== 'string' || value.length > max) {
    throw new HttpError(400, `${label} must be at most ${max} characters.`)
  }
  return value.trim()
}
