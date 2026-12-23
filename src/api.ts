export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const headers = new Headers()
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: token ? 'omit' : 'same-origin',
      cache: 'no-store', referrerPolicy: 'no-referrer',
    })
  } catch {
    throw new Error('Could not reach Abby’s Recipes. Check your connection and try again.')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload === null) {
    throw new ApiError(response.status, payload?.error ?? 'Abby’s Recipes could not finish this request.')
  }
  return payload
}

export const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
