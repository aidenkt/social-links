import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { readSession, startSession } from '../src/lib/auth/session'
import { seal, unseal } from '../src/lib/auth/seal'
import { readStoreConfig } from '../src/lib/links-store'

/** Settings (/api/settings): the GitHub key checked, sealed and committed; and /owner/picture. */
const SITE = 'https://aiden.social'
const ISS = 'https://accounts.example.test'
const SECRET = 's'.repeat(48)
const TOKEN = 'github_pat_' + 'A'.repeat(70)
const KEY_URL = 'https://api.github.com/repos/aidenkt/social-links/contents/src/lib/links-key.json'
const LINKS_URL = 'https://api.github.com/repos/aidenkt/social-links/contents/src/lib/links.json'

let calls: { url: string; init?: RequestInit }[] = []
let probeStatus = 409

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', SECRET)
  vi.stubEnv('KT_CLIENT_ID', 'ktc_x')
  vi.stubEnv('KT_ACCOUNTS_ORIGIN', ISS)
  vi.stubEnv('LINKS_GITHUB_TOKEN', '')
  calls = []
  probeStatus = 409
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    if (url === LINKS_URL && init?.method === 'PUT') return new Response('{}', { status: probeStatus })
    if (url.startsWith(KEY_URL) && init?.method === 'PUT') return Response.json({ content: { sha: 'k2' } })
    if (url.startsWith(KEY_URL)) return Response.json({ sha: 'k'.repeat(40), encoding: 'base64', content: Buffer.from('{"sealed":null}').toString('base64') })
    if (url === `${ISS}/media/u/user_1abc/avatar`) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/webp' } })
    return new Response('no', { status: 404 })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function owner(sub = 'user_1abc') {
  const res = NextResponse.json({})
  await startSession(res, SECRET, { sub, ktPicture: null, apps: [] })
  const value = res.headers.getSetCookie().find((c) => c.startsWith('__Host-as.session='))!.split(';')[0].slice('__Host-as.session='.length)
  const s = await readSession(new NextRequest(SITE, { headers: { cookie: `__Host-as.session=${value}` } }), SECRET)
  return { cookie: `__Host-as.session=${value}`, csrf: s!.csrf }
}
const post = async (body: unknown, h: Record<string, string>) => {
  const { POST } = await import('../src/app/api/settings/route')
  return POST(new NextRequest(`${SITE}/api/settings`, { method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...h } }))
}

describe('the GitHub key', () => {
  it('a key saved in Settings wins over the Vercel variable; a key sealed with another secret is ignored', async () => {
    const sealed = await seal(SECRET, 'github', { token: TOKEN }, 3600)
    expect(await readStoreConfig({ SESSION_SECRET: SECRET, LINKS_GITHUB_TOKEN: 'github_pat_env' }, sealed)).toMatchObject({ token: TOKEN, source: 'settings' })
    expect(await readStoreConfig({ SESSION_SECRET: 't'.repeat(48), LINKS_GITHUB_TOKEN: 'github_pat_env' }, sealed)).toMatchObject({ token: 'github_pat_env', source: 'env' })
    expect(await readStoreConfig({ SESSION_SECRET: SECRET }, null)).toBeNull()
  })

  it('Save Key: checked with a write GitHub refuses as a conflict, then committed sealed', async () => {
    const { cookie, csrf } = await owner()
    const r = await post({ githubToken: TOKEN }, { cookie, 'x-csrf-token': csrf })
    expect(r.status).toBe(200)
    const probe = calls.find((c) => c.url === LINKS_URL && c.init?.method === 'PUT')!
    expect(JSON.parse(String(probe.init!.body)).sha).toBe('0'.repeat(40))
    const put = calls.find((c) => c.url === KEY_URL && c.init?.method === 'PUT')!
    expect((put.init!.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
    const sent = JSON.parse(String(put.init!.body))
    const file = JSON.parse(Buffer.from(sent.content, 'base64').toString('utf8'))
    expect(file.sealed).not.toContain(TOKEN)
    expect((await unseal(SECRET, 'github', file.sealed))?.token).toBe(TOKEN)
    // Set in this browser too, so it works before the commit is deployed.
    const set = r.headers.getSetCookie().find((c) => c.startsWith('__Host-as.ghkey='))!
    expect(set).toMatch(/HttpOnly/i)
    const cookieValue = set.split(';')[0].slice('__Host-as.ghkey='.length)
    expect(cookieValue).toBe(file.sealed)
    expect(await readStoreConfig({ SESSION_SECRET: SECRET, LINKS_GITHUB_TOKEN: 'github_pat_old' }, null, cookieValue)).toMatchObject({ token: TOKEN, source: 'settings' })
  })

  it('the newer of the deployed key and the browser key wins', async () => {
    const older = await seal(SECRET, 'github', { token: 'github_pat_older' }, 3600, Date.now() - 60_000)
    const newer = await seal(SECRET, 'github', { token: 'github_pat_newer' }, 3600)
    expect((await readStoreConfig({ SESSION_SECRET: SECRET }, older, newer))?.token).toBe('github_pat_newer')
    expect((await readStoreConfig({ SESSION_SECRET: SECRET }, newer, older))?.token).toBe('github_pat_newer')
  })

  it('a key that cannot write is not saved; nor is something that is not a token, or a cross-site post', async () => {
    const { cookie, csrf } = await owner()
    probeStatus = 403
    const r = await post({ githubToken: TOKEN }, { cookie, 'x-csrf-token': csrf })
    expect(r.status).toBe(422)
    expect((await r.json()).error).toBe('cannot_write')
    expect((await post({ githubToken: 'hello' }, { cookie, 'x-csrf-token': csrf })).status).toBe(400)
    expect((await post({ githubToken: TOKEN }, { cookie })).status).toBe(403)
    expect(calls.some((c) => c.url === KEY_URL && c.init?.method === 'PUT')).toBe(false)
  })

  it('GET: owner only', async () => {
    const { GET } = await import('../src/app/api/settings/route')
    expect((await GET(new NextRequest(`${SITE}/api/settings`))).status).toBe(401)
    const { cookie } = await owner()
    const b = await (await GET(new NextRequest(`${SITE}/api/settings`, { headers: { cookie } }))).json()
    expect(b.github).toEqual({ source: null, canWrite: null })
  })
})

describe('/owner/picture', () => {
  it('serves the owner their KT picture, same-origin; nobody else gets it', async () => {
    const { GET } = await import('../src/app/owner/picture/route')
    expect((await GET(new NextRequest(`${SITE}/owner/picture`))).status).toBe(404)
    const { cookie } = await owner()
    const r = await GET(new NextRequest(`${SITE}/owner/picture`, { headers: { cookie } }))
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('image/webp')
    expect(r.headers.get('cache-control')).toMatch(/private/)
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]))
  })
})
