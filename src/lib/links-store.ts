import 'server-only'
import type { LinkSection } from './links'
import { checkSections } from './links-schema'

/**
 * links.json in the site's GitHub repo, read and written through the GitHub contents API. A save
 * is a commit on main, and Vercel deploys it like any push (about a minute). The sha makes a save
 * refuse to overwrite a change made since the editor loaded (another tab, or a hand edit).
 *
 * Environment (Vercel, never NEXT_PUBLIC_):
 *   LINKS_GITHUB_TOKEN  fine-grained token for this one repo, Contents: Read and write
 *   LINKS_GITHUB_REPO   optional, default aidenkt/social-links
 *   LINKS_GITHUB_BRANCH optional, default main
 */
export const LINKS_PATH = 'src/lib/links.json'

export interface StoreConfig { token: string; repo: string; branch: string }

export function readStoreConfig(env: Record<string, string | undefined> = process.env): StoreConfig | null {
  const token = env.LINKS_GITHUB_TOKEN?.trim()
  if (!token) return null
  const repo = env.LINKS_GITHUB_REPO?.trim() || 'aidenkt/social-links'
  const branch = env.LINKS_GITHUB_BRANCH?.trim() || 'main'
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(branch)) return null
  return { token, repo, branch }
}

const api = (c: StoreConfig) => `https://api.github.com/repos/${c.repo}/contents/${LINKS_PATH}`
const headers = (c: StoreConfig) => ({
  authorization: `Bearer ${c.token}`,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'aiden.social-editor',
})

/** github_denied: GitHub refused the token (401/403/404): it cannot write this repo's contents. */
export type StoreError = 'not_configured' | 'conflict' | 'github_denied' | 'github_failed'

/** The links as committed now (not as deployed: a save may still be deploying), with the file's sha. */
export async function readLinks(c: StoreConfig, fetchImpl: typeof fetch = fetch): Promise<{ sections: LinkSection[]; sha: string } | { error: StoreError }> {
  try {
    const r = await fetchImpl(`${api(c)}?ref=${encodeURIComponent(c.branch)}`, { headers: headers(c), cache: 'no-store', signal: AbortSignal.timeout(8_000) })
    if (!r.ok) {
      console.warn('[links] read', r.status)
      return { error: 'github_failed' }
    }
    const f = (await r.json()) as { sha?: string; content?: string; encoding?: string }
    if (typeof f.sha !== 'string' || f.encoding !== 'base64' || typeof f.content !== 'string') return { error: 'github_failed' }
    const data = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8')) as { sections?: unknown }
    return { sections: checkSections(data.sections), sha: f.sha }
  } catch (e) {
    console.warn('[links] read failed', (e as Error).message)
    return { error: 'github_failed' }
  }
}

/** Commits the links (already checked) over the file at `sha`. A newer file answers conflict. */
export async function writeLinks(c: StoreConfig, sections: LinkSection[], sha: string, fetchImpl: typeof fetch = fetch): Promise<{ sha: string; commit: string } | { error: StoreError }> {
  const content = JSON.stringify({ sections }, null, 2) + '\n'
  try {
    const r = await fetchImpl(api(c), {
      method: 'PUT',
      headers: { ...headers(c), 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'Links edited on aiden.social', content: Buffer.from(content, 'utf8').toString('base64'), sha, branch: c.branch }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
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
