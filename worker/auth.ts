import type { D1Database } from '@cloudflare/workers-types'
import { HttpError, json, readJson } from './http'

const cookieName = '__Host-recipe_box'
export const sessionSeconds = 60 * 60 * 24 * 30
const encoder = new TextEncoder()

export function randomToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function digest(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

export async function matches(actual: string, expected: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(expected),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(expected))
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(actual))
}

export function cookie(token: string, seconds: number) {
  return `${cookieName}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`
}

export function ownerToken(request: Request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-recipe_box=([a-f0-9]{64})(?=;|$)/)?.[1]
}

export const sessionHash = (token: string, key: string) => digest(`session:${token}:${key}`)

export async function isOwner(request: Request, db: D1Database, key?: string) {
  const token = ownerToken(request)
  if (!token || !key || key.length < 24) return false
  const found = await db.prepare('SELECT 1 FROM owner_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sessionHash(token, key), Date.now()).first()
  return Boolean(found)
}

export async function rateLimit(db: D1Database, scope: string, max: number, duration: number) {
  const now = Date.now()
  const statements = await db.batch<{ attempts: number }>([
    db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(now),
    db.prepare(`INSERT INTO rate_limits (scope, attempts, expires_at) VALUES (?, 1, ?)
      ON CONFLICT(scope) DO UPDATE SET attempts = MIN(rate_limits.attempts + 1, ?)
      RETURNING attempts`).bind(await digest(scope), now + duration, max + 1),
  ])
  if (statements[1].results[0].attempts > max) {
    throw new HttpError(429, 'Too many attempts. Please try again in a little while.')
  }
}

export async function signIn(request: Request, db: D1Database, key?: string) {
  if (!key || key.length < 24) throw new HttpError(503, 'The cookbook key has not been configured.')
  const { passphrase } = await readJson(request, 4096)
  if (typeof passphrase !== 'string' || !passphrase || passphrase.length > 500) {
    throw new HttpError(400, 'Enter the cookbook passphrase.')
  }
  const address = request.headers.get('CF-Connecting-IP') ?? 'local'
  await rateLimit(db, `login:${key}:${address}`, 8, 10 * 60_000)
  await rateLimit(db, `login-global:${key}`, 60, 10 * 60_000)
  if (!await matches(passphrase, key)) throw new HttpError(401, 'That passphrase did not match.')
  const token = randomToken()
  const now = Date.now()
  const previous = ownerToken(request)
  await db.batch([
    db.prepare('DELETE FROM owner_sessions WHERE expires_at <= ? OR token_hash = ?')
      .bind(now, previous ? await sessionHash(previous, key) : ''),
    db.prepare('INSERT INTO owner_sessions VALUES (?, ?)')
      .bind(await sessionHash(token, key), now + sessionSeconds * 1000),
  ])
  return json({ signedIn: true }, 200, { 'Set-Cookie': cookie(token, sessionSeconds) })
}

export async function signOut(request: Request, db: D1Database, key?: string) {
  const token = ownerToken(request)
  if (token && key) {
    await db.prepare('DELETE FROM owner_sessions WHERE token_hash = ?').bind(await sessionHash(token, key)).run()
  }
  return json({ signedIn: false }, 200, { 'Set-Cookie': cookie('', 0) })
}
