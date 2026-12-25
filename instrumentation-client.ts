import posthog from 'posthog-js'

/**
 * PostHog loads only when this visitor shares usage information:
 * - signed in (the owner, with a KT Account): their Share Usage Info in KT Accounts, read at sign-in
 *   and given back by /auth/session, as on/off only (this site never tells PostHog who they are).
 *   Not chosen counts as on unless the browser sends Global Privacy Control or Do Not Track.
 * - signed out: on unless the browser sends Global Privacy Control or Do Not Track.
 *
 * Session recording starts off for everyone. It is started only for a signed-in KT Account whose
 * /auth/session says analytics is allowed; anonymous visitors get page analytics with no recording.
 */
function optOutSignal(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  const win = window as Window & { doNotTrack?: string }
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || win.doNotTrack === '1'
}

async function signedIn(): Promise<{ choice: boolean | null; record: boolean }> {
  const none = { choice: null, record: false }
  // The readable hint cookie says a session may exist; without it nobody is signed in here.
  if (!document.cookie.split(/;\s*/).includes('__Host-as.owner=1')) return none
  try {
    const r = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    if (!r.ok) return none
    const body = (await r.json()) as { signedIn?: unknown; shareUsage?: unknown; analytics?: unknown }
    if (body.signedIn !== true) return none
    return { choice: typeof body.shareUsage === 'boolean' ? body.shareUsage : null, record: body.analytics === true }
  } catch {
    return none
  }
}

async function start() {
  const { choice, record } = await signedIn()
  if (!(choice ?? !optOutSignal())) return
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
    api_host: 'https://wsp.aidenkt.com',
    ui_host: 'https://us.posthog.com',
    defaults: '2026-01-30',
    person_profiles: 'always',
    capture_exceptions: true,
    // No surveys run here; without this every first visit downloads their 51 KB script.
    disable_surveys: true,
    // Off until /auth/session shows a signed-in KT Account with analytics allowed; typed text is masked.
    disable_session_recording: true,
    session_recording: { maskAllInputs: true },
    debug: process.env.NODE_ENV === 'development',
  })
  if (record) posthog.startSessionRecording()
}

void start()
