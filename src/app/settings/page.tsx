import type { Metadata } from 'next'
import OwnerSettings from '../../components/OwnerSettings'

export const metadata: Metadata = {
  title: 'Settings',
  robots: { index: false, follow: false },
}

/** The owner's settings for aiden.social. Static; the page asks /auth/session and /api/settings. */
export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <OwnerSettings />
    </main>
  )
}
