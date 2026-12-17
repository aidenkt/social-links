import posthog from 'posthog-js'

/**
 * PostHog loads only when this visitor shares usage information:
 * - signed in (the owner, with a KT Account): their Share Usage Info in KT Accounts, read at sign-in
 *   and given back by /auth/session, as on/off only (this site never tells PostHog who they are).
 *   Not chosen counts as on unless the browser sends Global Privacy Control or Do Not Track.
 * - signed out: on unless the browser sends Global Privacy Control or Do Not Track.
 */
function optOutSignal(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  const win = window as Window & { doNotTrack?: string }
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || win.doNotTrack === '1'
}

async function signedInChoice(): Promise<boolean | null> {
  // The readable hint cookie says a session may exist; without it nobody is signed in here.
  if (!document.cookie.split(/;\s*/).includes('__Host-as.owner=1')) return null
  try {
    const r = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })
    if (!r.ok) return null
    const body = (await r.json()) as { signedIn?: unknown; shareUsage?: unknown }
    return body.signedIn === true && typeof body.shareUsage === 'boolean' ? body.shareUsage : null
  } catch {
    return null
  }
}

async function start() {
  const choice = await signedInChoice()
  if (!(choice ?? !optOutSignal())) return
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
    api_host: 'https://wsp.aidenkt.com',
    ui_host: 'https://us.posthog.com',
    defaults: '2026-01-30',
    person_profiles: 'always',
    capture_exceptions: true,
    // Recordings stay on; typed text is masked.
    session_recording: { maskAllInputs: true },
    debug: process.env.NODE_ENV === 'development',
  })
}

void start()
