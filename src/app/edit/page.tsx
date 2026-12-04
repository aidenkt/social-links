import type { Metadata } from 'next'
import LinkEditor from '../../components/LinkEditor'

export const metadata: Metadata = {
  title: 'Edit Links',
  robots: { index: false, follow: false },
}

/** The owner's link editor. The page is static; the editor asks /auth/session and /api/links. */
export default function EditPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <LinkEditor />
    </main>
  )
}
