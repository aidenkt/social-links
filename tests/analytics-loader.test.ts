import { afterEach, describe, expect, it, vi } from 'vitest'

const init = vi.fn()
vi.mock('posthog-js', () => ({ default: { init, __loaded: false, capture: vi.fn() } }))

async function load(nav: Record<string, unknown>, cookie: string, session: unknown) {
  init.mockClear()
  vi.resetModules()
  vi.stubGlobal('navigator', nav)
  vi.stubGlobal('window', {})
  vi.stubGlobal('document', { cookie })
  vi.stubGlobal('fetch', vi.fn(async () => (session ? Response.json(session) : new Response(null, { status: 401 }))))
  await import('../instrumentation-client')
  await new Promise((r) => setTimeout(r, 5))
  return init.mock.calls.length === 1
}

describe('PostHog loads only for visitors who share usage information', () => {
  afterEach(() => vi.unstubAllGlobals())
  const owner = '__Host-as.owner=1'
  it.each([
    ['signed out, no signal', {}, '', null, true],
    ['signed out, GPC', { globalPrivacyControl: true }, '', null, false],
    ['signed out, DNT', { doNotTrack: '1' }, '', null, false],
    ['signed in, chosen on, GPC', { globalPrivacyControl: true }, owner, { signedIn: true, shareUsage: true }, true],
    ['signed in, chosen on, DNT', { doNotTrack: '1' }, owner, { signedIn: true, shareUsage: true }, true],
    ['signed in, chosen off', {}, owner, { signedIn: true, shareUsage: false }, false],
    ['signed in, not chosen, DNT', { doNotTrack: '1' }, owner, { signedIn: true, shareUsage: null }, false],
    ['signed in, not chosen, no signal', {}, owner, { signedIn: true, shareUsage: null }, true],
  ])('%s', async (_name, nav, cookie, session, want) => {
    expect(await load(nav, cookie, session)).toBe(want)
  })

  it('masks typed text in recordings and never identifies the person', async () => {
    await load({}, '', null)
    expect(init.mock.calls[0][1]).toMatchObject({ session_recording: { maskAllInputs: true } })
    expect(JSON.stringify(init.mock.calls[0])).not.toContain('user_1')
  })
})
