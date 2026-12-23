import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import data from '../src/lib/links.json'
import { LINK_SECTIONS, LISTED_SECTIONS } from '../src/lib/links'
import { getSitemapPaths } from '../src/lib/site'
import { GET as llms } from '../src/app/llms.txt/route'
import { checkSections, linkProblem } from '../src/lib/links-schema'
import { startSession } from '../src/lib/auth/session'

/** links.json, its checks, and the owner's editor API (/api/links) against a fake GitHub. */
const SITE = 'https://aiden.social'
const SECRET = 's'.repeat(48)
const SHA = 'a'.repeat(40)
const NEW_SHA = 'b'.repeat(40)
const clone = () => JSON.parse(JSON.stringify(data.sections))
const good = { platform: 'GitHub', handle: 'aidenkt', cta: 'Follow', url: 'https://github.com/AidenKT', icon: '/platform/github.webp', buttonColor: '#000000' }

describe('links.json', () => {
  it('passes its own checks and is what the page shows', () => {
    expect(checkSections(data.sections)).toEqual(LINK_SECTIONS)
    expect(LINK_SECTIONS.map((s) => s.id)).toEqual(['main', 'text', 'photos', 'videos', 'playlists', 'work', 'contact', 'build'])
  })

  it('keeps the hidden page out of the tabs, the sitemap and llms.txt', async () => {
    expect(LISTED_SECTIONS.map((s) => s.id)).toEqual(['main', 'text', 'photos', 'videos', 'playlists', 'work', 'contact'])
    expect(getSitemapPaths()).not.toContain('/build')
    expect(await llms().text()).not.toMatch(/build/i)
  })

  it('refuses bad links, missing or reordered sections', () => {
    expect(linkProblem(good)).toBeNull()
    expect(linkProblem({ ...good, url: 'javascript:alert(1)' })).toMatch(/https/)
    expect(linkProblem({ ...good, url: 'http://x.com' })).toMatch(/https/)
    expect(linkProblem({ ...good, url: 'mailto:hi@aidenkt.com' })).toBeNull()
    expect(linkProblem({ ...good, icon: '/platform/../secret.webp' })).toMatch(/icon/)
    expect(linkProblem({ ...good, buttonColor: 'red' })).toMatch(/#/)
    expect(linkProblem({ ...good, handle: '  ' })).toMatch(/handle/)
    expect(() => checkSections(clone().slice(1))).toThrow(/sections/)
    const swapped = clone()
    ;[swapped[0], swapped[1]] = [swapped[1], swapped[0]]
    expect(() => checkSections(swapped)).toThrow(/should be "main"/)
  })

  it('keeps only the known fields, trimmed', () => {
    const s = clone()
    s[0].links = [{ ...good, handle: ' aidenkt ', extra: 'x', textColor: 'white' }]
    expect(checkSections(s)[0].links[0]).toEqual({ ...good })
  })
})

describe('/api/links', () => {
  let github: { url: string; init?: RequestInit }[] = []
  let putStatus = 200

  beforeEach(() => {
    vi.stubEnv('SESSION_SECRET', SECRET)
    vi.stubEnv('KT_CLIENT_ID', 'ktc_x')
    vi.stubEnv('LINKS_GITHUB_TOKEN', 'github_pat_test')
    github = []
    putStatus = 200
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      github.push({ url, init })
      if (!url.startsWith('https://api.github.com/repos/aidenkt/social-links/contents/src/lib/links.json')) return new Response('no', { status: 404 })
      if (init?.method === 'PUT') return putStatus === 200 ? Response.json({ content: { sha: NEW_SHA }, commit: { sha: 'c'.repeat(40) } }) : new Response('conflict', { status: putStatus })
      return Response.json({ sha: SHA, encoding: 'base64', content: Buffer.from(JSON.stringify(data)).toString('base64') })
    })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  async function ownerCookie() {
    const { NextResponse } = await import('next/server')
    const res = NextResponse.json({})
    await startSession(res, SECRET, { sub: 'user_1', ktPicture: null, apps: [] })
    const line = res.headers.getSetCookie().find((c) => c.startsWith('__Host-as.session='))!
    const value = line.split(';')[0].slice('__Host-as.session='.length)
    const { readSession } = await import('../src/lib/auth/session')
    const s = await readSession(new NextRequest(SITE, { headers: { cookie: `__Host-as.session=${value}` } }), SECRET)
    return { cookie: `__Host-as.session=${value}`, csrf: s!.csrf }
  }
  const post = async (body: unknown, h: Record<string, string>) => {
    const { POST } = await import('../src/app/api/links/route')
    return POST(new NextRequest(`${SITE}/api/links`, { method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...h } }))
  }

  it('GET: owner only, the committed links with their sha', async () => {
    const { GET } = await import('../src/app/api/links/route')
    expect((await GET(new NextRequest(`${SITE}/api/links`))).status).toBe(401)
    const { cookie } = await ownerCookie()
    const r = await GET(new NextRequest(`${SITE}/api/links`, { headers: { cookie } }))
    expect(r.status).toBe(200)
    const b = await r.json()
    expect(b.sha).toBe(SHA)
    expect(b.sections).toEqual(LINK_SECTIONS)
    expect((github[0].init!.headers as Record<string, string>).authorization).toBe('Bearer github_pat_test')
  })

  it('GET with a key GitHub refuses: 502 github_denied', async () => {
    vi.stubGlobal('fetch', async () => new Response('Bad credentials', { status: 401 }))
    const { GET } = await import('../src/app/api/links/route')
    const { cookie } = await ownerCookie()
    const r = await GET(new NextRequest(`${SITE}/api/links`, { headers: { cookie } }))
    expect(r.status).toBe(502)
    expect((await r.json()).error).toBe('github_denied')
  })

  it('GET without the token on Vercel: 503 not_configured', async () => {
    vi.stubEnv('LINKS_GITHUB_TOKEN', '')
    const { GET } = await import('../src/app/api/links/route')
    const { cookie } = await ownerCookie()
    const r = await GET(new NextRequest(`${SITE}/api/links`, { headers: { cookie } }))
    expect(r.status).toBe(503)
  })

  it('POST commits the checked links over the loaded sha', async () => {
    const { cookie, csrf } = await ownerCookie()
    const sections = clone()
    sections[0].links.push(good)
    const r = await post({ sections, sha: SHA }, { cookie, 'x-csrf-token': csrf })
    expect(r.status).toBe(200)
    expect((await r.json()).sha).toBe(NEW_SHA)
    const put = github.find((c) => c.init?.method === 'PUT')!
    const sent = JSON.parse(String(put.init!.body))
    expect(sent.sha).toBe(SHA)
    expect(sent.branch).toBe('main')
    const saved = JSON.parse(Buffer.from(sent.content, 'base64').toString('utf8'))
    expect(saved.sections[0].links.at(-1)).toEqual(good)
  })

  it('POST refuses: no CSRF token, another origin, bad links, and a newer file', async () => {
    const { cookie, csrf } = await ownerCookie()
    expect((await post({ sections: clone(), sha: SHA }, { cookie })).status).toBe(403)
    expect((await post({ sections: clone(), sha: SHA }, { cookie, 'x-csrf-token': csrf, origin: 'https://evil.test' })).status).toBe(403)
    const bad = clone()
    bad[0].links[0].url = 'javascript:alert(1)'
    const r = await post({ sections: bad, sha: SHA }, { cookie, 'x-csrf-token': csrf })
    expect(r.status).toBe(400)
    expect((await r.json()).message).toMatch(/Main link 1/)
    expect(github.some((c) => c.init?.method === 'PUT')).toBe(false)
    putStatus = 409
    expect((await post({ sections: clone(), sha: SHA }, { cookie, 'x-csrf-token': csrf })).status).toBe(409)
    putStatus = 403
    const denied = await post({ sections: clone(), sha: SHA }, { cookie, 'x-csrf-token': csrf })
    expect(denied.status).toBe(502)
    expect((await denied.json()).error).toBe('github_denied')
  })
})
