import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { readAuthConfig } from '../../../lib/auth/config'
import { readSession } from '../../../lib/auth/session'

export const dynamic = 'force-dynamic'

/**
 * GET /owner/picture: the owner's current KT Accounts picture, for the owner corner. KT serves
 * profile pictures only to its own sites (aidenkt.com), so this server fetches it
 * (/media/u/<sub>/avatar) and serves it same-origin, to the signed-in owner only. No picture: 404,
 * and the corner shows the site's own mark.
 */
export async function GET(req: NextRequest) {
  const config = readAuthConfig()
  const session = config ? await readSession(req, config.sessionSecret) : null
  const notFound = () => new NextResponse(null, { status: 404, headers: { 'cache-control': 'private, no-store' } })
  if (!config || !session || !/^[A-Za-z0-9_-]{8,64}$/.test(session.sub)) return notFound()
  try {
    const r = await fetch(new URL(`/media/u/${encodeURIComponent(session.sub)}/avatar`, config.issuer), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5_000) })
    const type = r.headers.get('content-type') ?? ''
    if (!r.ok || !/^image\/(webp|jpeg)$/.test(type)) return notFound()
    const bytes = await r.arrayBuffer()
    if (bytes.byteLength > 2_000_000) return notFound()
    return new NextResponse(bytes, {
      headers: {
        'content-type': type,
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cross-origin-resource-policy': 'same-origin',
      },
    })
  } catch {
    return notFound()
  }
}
