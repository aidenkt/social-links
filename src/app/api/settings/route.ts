import type { NextRequest, NextResponse } from 'next/server'
import { readAuthConfig } from '../../../lib/auth/config'
import { json } from '../../../lib/auth/http'
import { safeEqual } from '../../../lib/auth/seal'
import { readSession, type OwnerSession } from '../../../lib/auth/session'
import { canWrite, readStoreConfig, KEY_COOKIE, saveKey } from '../../../lib/links-store'

export const dynamic = 'force-dynamic'

const KEY_COOKIE_OPTS = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/' }

/**
 * The owner's Settings (/settings). Owner session only; same-origin only.
 *   GET  -> { github: { source: 'settings' | 'env' | null, canWrite: 'yes' | 'no' | 'unknown' | null } }
 *   POST { githubToken: string | null } (X-CSRF-Token) -> checks the token can write, then saves it
 *        sealed in links-key.json (a commit, used once deployed) and in the owner's browser (KEY_COOKIE),
 *        so it works there at once. null removes it.
 * Errors: 400 invalid_token, 401, 403, 422 cannot_write, 409 conflict, 502 github_failed.
 */
async function owner(req: NextRequest): Promise<{ ok: false; res: NextResponse } | { ok: true; session: OwnerSession }> {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return { ok: false, res: json({ error: 'forbidden' }, 403) }
  const config = readAuthConfig()
  const session = config ? await readSession(req, config.sessionSecret) : null
  if (!session) return { ok: false, res: json({ error: 'signed_out' }, 401) }
  return { ok: true, session }
}

export async function GET(req: NextRequest) {
  const o = await owner(req)
  if (!o.ok) return o.res
  const store = await readStoreConfig(undefined, undefined, req.cookies.get(KEY_COOKIE)?.value)
  return json({ github: { source: store?.source ?? null, canWrite: store ? await canWrite(store.token) : null } })
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin')
  if (!origin || origin !== req.nextUrl.origin) return json({ error: 'forbidden' }, 403)
  const o = await owner(req)
  if (!o.ok) return o.res
  if (!safeEqual(req.headers.get('x-csrf-token') ?? '', o.session.csrf)) return json({ error: 'forbidden' }, 403)
  const body = (await req.json().catch(() => null)) as { githubToken?: unknown } | null
  const raw = body?.githubToken
  if (raw === null) {
    const r = await saveKey(null, await readStoreConfig(undefined, undefined, req.cookies.get(KEY_COOKIE)?.value))
    if ('error' in r) return json({ error: r.error }, r.error === 'github_denied' ? 422 : 502)
    const res = json({ ok: true })
    res.cookies.set(KEY_COOKIE, '', { ...KEY_COOKIE_OPTS, maxAge: 0 })
    return res
  }
  const token = typeof raw === 'string' ? raw.trim() : ''
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,250}$/.test(token)) return json({ error: 'invalid_token' }, 400)
  const can = await canWrite(token)
  if (can === 'no') return json({ error: 'cannot_write' }, 422)
  if (can === 'unknown') return json({ error: 'github_failed' }, 502)
  const r = await saveKey(token, null)
  if ('error' in r) return json({ error: r.error === 'github_denied' ? 'cannot_write' : r.error }, r.error === 'github_denied' ? 422 : r.error === 'conflict' ? 409 : 502)
  const res = json({ ok: true })
  if (r.sealed) res.cookies.set(KEY_COOKIE, r.sealed, { ...KEY_COOKIE_OPTS, maxAge: 400 * 86400 })
  return res
}
