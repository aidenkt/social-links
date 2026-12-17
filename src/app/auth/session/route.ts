import type { NextRequest } from 'next/server'
import { readAuthConfig } from '../../../lib/auth/config'
import { json } from '../../../lib/auth/http'
import { endSession, readSession } from '../../../lib/auth/session'
import { OWNER_PROFILE } from '../../../lib/owner-profile'

export const dynamic = 'force-dynamic'

/**
 * GET /auth/session: what the owner corner draws, plus the CSRF token Log Out needs.
 * Same-origin only (a JSON body other sites cannot read). No session: 401, and the hint
 * cookie is cleared so the page stops asking.
 */
export async function GET(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return json({ signedIn: false }, 403)
  const config = readAuthConfig()
  const session = config ? await readSession(req, config.sessionSecret) : null
  if (!session) {
    const res = json({ signedIn: false }, 401)
    endSession(res)
    return res
  }
  return json({
    signedIn: true,
    profile: {
      displayName: OWNER_PROFILE.displayName,
      handle: OWNER_PROFILE.handle,
      // The owner's current KT picture (fetched for the corner by /owner/picture); without one,
      // the site's own mark.
      picture: '/owner/picture',
      fallbackPicture: OWNER_PROFILE.picture,
    },
    // null: this sign-in predates the app switcher (or the tiles could not be read). The
    // corner sends the owner through /login?refresh=1 once so the next session has them.
    apps: session.apps,
    // Share Usage Info from KT Accounts (read at sign-in): the analytics loader's on/off only.
    shareUsage: session.shareUsage,
    // Whether analytics may run for this signed-in person, as KT Accounts' whoami decides it: their
    // choice, or (not chosen) on unless this browser sends Global Privacy Control or Do Not Track.
    // Session recording starts only when this is true.
    analytics: session.shareUsage ?? !(req.headers.get('sec-gpc') === '1' || req.headers.get('dnt') === '1'),
    csrf: session.csrf,
  })
}
