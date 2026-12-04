import type { NextRequest, NextResponse } from 'next/server'
import { readAuthConfig } from '../../../lib/auth/config'
import { json } from '../../../lib/auth/http'
import { safeEqual } from '../../../lib/auth/seal'
import { readSession, type OwnerSession } from '../../../lib/auth/session'
import { checkSections } from '../../../lib/links-schema'
import { readLinks, readStoreConfig, KEY_COOKIE, writeLinks } from '../../../lib/links-store'

export const dynamic = 'force-dynamic'

/**
 * The owner's link editor (/edit). Owner session only; same-origin only.
 *   GET  -> { sections, sha } as committed now
 *   POST { sections, sha } -> commits links.json (CSRF token in X-CSRF-Token) -> { sha, commit }
 * Errors: 401 not signed in, 403 cross-site or bad CSRF, 400 { error: 'invalid', message },
 * 409 conflict (changed since loaded), 503 not_configured (no LINKS_GITHUB_TOKEN), 502 github_denied (the token cannot write) or github_failed.
 */
async function owner(req: NextRequest): Promise<{ ok: false; res: NextResponse } | { ok: true; session: OwnerSession }> {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return { ok: false, res: json({ error: 'forbidden' }, 403) }
  const config = readAuthConfig()
  const session = config ? await readSession(req, config.sessionSecret) : null
  if (!session) return { ok: false, res: json({ error: 'signed_out' }, 401) }
  return { ok: true, session }
}

const STATUS = { not_configured: 503, conflict: 409, github_denied: 502, github_failed: 502 } as const

export async function GET(req: NextRequest) {
  const o = await owner(req)
  if (!o.ok) return o.res
  const store = await readStoreConfig(undefined, undefined, req.cookies.get(KEY_COOKIE)?.value)
  if (!store) return json({ error: 'not_configured' }, 503)
  const r = await readLinks(store)
  return 'error' in r ? json({ error: r.error }, STATUS[r.error]) : json(r)
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin')
  if (!origin || origin !== req.nextUrl.origin) return json({ error: 'forbidden' }, 403)
  const o = await owner(req)
  if (!o.ok) return o.res
  if (!safeEqual(req.headers.get('x-csrf-token') ?? '', o.session.csrf)) return json({ error: 'forbidden' }, 403)
  const store = await readStoreConfig(undefined, undefined, req.cookies.get(KEY_COOKIE)?.value)
  if (!store) return json({ error: 'not_configured' }, 503)
  const body = (await req.json().catch(() => null)) as { sections?: unknown; sha?: unknown } | null
  if (!body || typeof body.sha !== 'string' || !/^[0-9a-f]{40}$/.test(body.sha)) return json({ error: 'invalid', message: 'Please reload the editor and try again.' }, 400)
  let sections
  try {
    sections = checkSections(body.sections)
  } catch (e) {
    return json({ error: 'invalid', message: (e as Error).message.replace(/^links: /, '') }, 400)
  }
  const r = await writeLinks(store, sections, body.sha)
  return 'error' in r ? json({ error: r.error }, STATUS[r.error]) : json(r)
}
