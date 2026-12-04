import 'server-only'
import savedKey from './links-key.json'
import { seal, unseal } from './auth/seal'
import type { LinkSection } from './links'
import { checkSections } from './links-schema'

/**
 * links.json in the site's GitHub repo, read and written through the GitHub contents API. A save
 * is a commit on main, and Vercel deploys it like any push (about a minute). The sha makes a save
 * refuse to overwrite a change made since the editor loaded (another tab, or a hand edit).
 *
 * The GitHub key (a fine-grained token for this one repo, Contents: Read and write) comes from:
 *   1. links-key.json, set on aiden.social's Settings page: the token sealed (JWE, A256GCM) with a
 *      key derived from SESSION_SECRET, which only Vercel holds, committed with the token itself;
 *   2. otherwise the LINKS_GITHUB_TOKEN environment variable on Vercel.
 * LINKS_GITHUB_REPO (default aidenkt/social-links) and LINKS_GITHUB_BRANCH (default main) are optional.
 */
export const LINKS_PATH = 'src/lib/links.json'
export const KEY_PATH = 'src/lib/links-key.json'
const KEY_TTL_S = 10 * 365 * 86400
/** The Settings key in the owner's browser (sealed like links-key.json), so a new key works at once. */
export const KEY_COOKIE = '__Host-as.ghkey'

export interface StoreConfig { token: string; repo: string; branch: string; source: 'settings' | 'env' }

function repoOf(env: Record<string, string | undefined>) {
  const repo = env.LINKS_GITHUB_REPO?.trim() || 'aidenkt/social-links'
  const branch = env.LINKS_GITHUB_BRANCH?.trim() || 'main'
  return /^[\w.-]+\/[\w.-]+$/.test(repo) && /^[\w./-]+$/.test(branch) ? { repo, branch } : null
}

/** A key saved on the Settings page, with when it was saved, if SESSION_SECRET opens it. */
async function settingsToken(env: Record<string, string | undefined>, sealed: unknown): Promise<{ token: string; at: number } | null> {
  const secret = env.SESSION_SECRET
  if (!secret || secret.length < 32 || typeof sealed !== 'string') return null
  const p = await unseal(secret, 'github', sealed)
  return typeof p?.token === 'string' && p.token ? { token: p.token, at: typeof p.iat === 'number' ? p.iat : 0 } : null
}

/**
 * The key to use. A key saved in Settings is committed (links-key.json, used once deployed) and
 * also set in the owner's browser (KEY_COOKIE), so it works there at once: the newer of the two
 * wins. Then the Vercel variable.
 */
export async function readStoreConfig(env: Record<string, string | undefined> = process.env, sealed: unknown = savedKey.sealed, cookieSealed?: string | null): Promise<StoreConfig | null> {
  const where = repoOf(env)
  if (!where) return null
  const [deployed, browser] = await Promise.all([settingsToken(env, sealed), settingsToken(env, cookieSealed)])
  const saved = browser && (!deployed || browser.at >= deployed.at) ? browser : deployed
  if (saved) return { token: saved.token, ...where, source: 'settings' }
  const token = env.LINKS_GITHUB_TOKEN?.trim()
  return token ? { token, ...where, source: 'env' } : null
}

const api = (c: Pick<StoreConfig, 'repo'>, path = LINKS_PATH) => `https://api.github.com/repos/${c.repo}/contents/${path}`
const headers = (token: string) => ({
  authorization: `Bearer ${token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'aiden.social-editor',
})

export type StoreError = 'not_configured' | 'conflict' | 'github_denied' | 'github_failed'

async function getFile(token: string, c: Pick<StoreConfig, 'repo' | 'branch'>, path: string, fetchImpl: typeof fetch) {
  const r = await fetchImpl(`${api(c, path)}?ref=${encodeURIComponent(c.branch)}`, { headers: headers(token), cache: 'no-store', signal: AbortSignal.timeout(8_000) })
  if (!r.ok) return { status: r.status }
  const f = (await r.json()) as { sha?: string; content?: string; encoding?: string }
  if (typeof f.sha !== 'string' || f.encoding !== 'base64' || typeof f.content !== 'string') return { status: 502 }
  return { status: 200, sha: f.sha, text: Buffer.from(f.content, 'base64').toString('utf8') }
}

async function putFile(token: string, c: Pick<StoreConfig, 'repo' | 'branch'>, path: string, text: string, sha: string, message: string, fetchImpl: typeof fetch) {
  return fetchImpl(api(c, path), {
    method: 'PUT',
    headers: { ...headers(token), 'content-type': 'application/json' },
    body: JSON.stringify({ message, content: Buffer.from(text, 'utf8').toString('base64'), sha, branch: c.branch }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
}

/** The links as committed now (not as deployed: a save may still be deploying), with the file's sha. */
export async function readLinks(c: StoreConfig, fetchImpl: typeof fetch = fetch): Promise<{ sections: LinkSection[]; sha: string } | { error: StoreError }> {
  try {
    const f = await getFile(c.token, c, LINKS_PATH, fetchImpl)
    // A key GitHub refuses (revoked, expired, or no access to this repo): say so, not "try again".
    if (f.status === 401 || f.status === 403 || f.status === 404) {
      console.warn('[links] read refused', f.status)
      return { error: 'github_denied' }
    }
    if (f.status !== 200 || !f.text || !f.sha) {
      console.warn('[links] read', f.status)
      return { error: 'github_failed' }
    }
    const data = JSON.parse(f.text) as { sections?: unknown }
    return { sections: checkSections(data.sections), sha: f.sha }
  } catch (e) {
    console.warn('[links] read failed', (e as Error).message)
    return { error: 'github_failed' }
  }
}

/** Commits the links (already checked) over the file at `sha`. A newer file answers conflict. */
export async function writeLinks(c: StoreConfig, sections: LinkSection[], sha: string, fetchImpl: typeof fetch = fetch): Promise<{ sha: string; commit: string } | { error: StoreError }> {
  try {
    const r = await putFile(c.token, c, LINKS_PATH, JSON.stringify({ sections }, null, 2) + '\n', sha, 'Links edited on aiden.social', fetchImpl)
    if (r.status === 409 || r.status === 422) return { error: 'conflict' }
    if (r.status === 401 || r.status === 403 || r.status === 404) {
      console.warn('[links] write refused', r.status, (await r.text().catch(() => '')).slice(0, 200))
      return { error: 'github_denied' }
    }
    if (!r.ok) {
      console.warn('[links] write', r.status)
      return { error: 'github_failed' }
    }
    const b = (await r.json()) as { content?: { sha?: string }; commit?: { sha?: string } }
    return { sha: b.content?.sha ?? '', commit: b.commit?.sha ?? '' }
  } catch (e) {
    console.warn('[links] write failed', (e as Error).message)
    return { error: 'github_failed' }
  }
}

/**
 * Whether GitHub lets this token write links.json: a write over a sha that cannot match. GitHub
 * answers 409 (allowed, and nothing changes) or 401/403/404 (refused).
 */
export async function canWrite(token: string, env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Promise<'yes' | 'no' | 'unknown'> {
  const where = repoOf(env)
  if (!where) return 'unknown'
  try {
    const r = await putFile(token, where, LINKS_PATH, '{}\n', '0'.repeat(40), 'aiden.social key check (never applied)', fetchImpl)
    if (r.status === 409 || r.status === 422) return 'yes'
    if (r.status === 401 || r.status === 403 || r.status === 404) return 'no'
    return 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * Saves (or, with null, removes) the Settings key: links-key.json is committed with the new token
 * itself (or, when removing, with the key in use), so a token that cannot write is never saved.
 */
export async function saveKey(newToken: string | null, current: StoreConfig | null, env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; sealed: string | null } | { error: StoreError }> {
  const where = repoOf(env)
  const secret = env.SESSION_SECRET
  const writer = newToken ?? current?.token
  if (!where || !secret || secret.length < 32 || !writer) return { error: 'not_configured' }
  try {
    const f = await getFile(writer, where, KEY_PATH, fetchImpl)
    if (f.status === 401 || f.status === 403) return { error: 'github_denied' }
    const sha = f.status === 200 ? f.sha : undefined
    const sealed = newToken ? await seal(secret, 'github', { token: newToken }, KEY_TTL_S) : null
    const text = JSON.stringify({ sealed }, null, 2) + '\n'
    const r = await fetchImpl(api(where, KEY_PATH), {
      method: 'PUT',
      headers: { ...headers(writer), 'content-type': 'application/json' },
      body: JSON.stringify({ message: newToken ? 'aiden.social: GitHub key set in Settings (sealed)' : 'aiden.social: GitHub key removed in Settings', content: Buffer.from(text, 'utf8').toString('base64'), ...(sha ? { sha } : {}), branch: where.branch }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 401 || r.status === 403 || r.status === 404) return { error: 'github_denied' }
    if (r.status === 409 || r.status === 422) return { error: 'conflict' }
    return r.ok ? { ok: true, sealed } : { error: 'github_failed' }
  } catch {
    return { error: 'github_failed' }
  }
}
