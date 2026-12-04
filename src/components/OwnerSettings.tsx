'use client'

import { ArrowLeft, Check, ExternalLink, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

/**
 * aiden.social's owner settings. GitHub Key: the token the link editor saves with. It is checked
 * (can it write this repo?) before it is kept, then committed sealed; the next deploy uses it.
 */

type Status = { source: 'settings' | 'env' | null; canWrite: 'yes' | 'no' | 'unknown' | null }

const NEW_TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new'

const ERRORS: Record<string, string> = {
  invalid_token: 'That doesn’t look like a GitHub token. It starts with github_pat_.',
  cannot_write: 'GitHub won’t let that token write to aidenkt/social-links. Set Repository access to Only select repositories → social-links, and Contents to Read and write.',
  conflict: 'The key changed somewhere else. Reload and try again.',
  github_failed: 'Couldn’t reach GitHub. Please try again.',
  not_configured: 'Please add a key first.',
}

export default function OwnerSettings() {
  const [state, setState] = useState<'loading' | 'signed_out' | 'ready' | 'failed'>('loading')
  const [csrf, setCsrf] = useState('')
  const [status, setStatus] = useState<Status | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function load() {
    setState('loading')
    try {
      const s = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })
      if (!s.ok) return setState('signed_out')
      setCsrf(((await s.json()) as { csrf?: string }).csrf ?? '')
      const r = await fetch('/api/settings', { credentials: 'same-origin', cache: 'no-store' })
      if (r.status === 401) return setState('signed_out')
      if (!r.ok) return setState('failed')
      setStatus(((await r.json()) as { github: Status }).github)
      setState('ready')
    } catch {
      setState('failed')
    }
  }
  useEffect(() => {
    void load()
  }, [])

  async function send(githubToken: string | null) {
    setBusy(true)
    setNotice(null)
    try {
      const r = await fetch('/api/settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ githubToken }),
      })
      const b = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (r.ok && b.ok) {
        setToken('')
        setNotice({ tone: 'ok', text: githubToken ? 'Saved. It can write, and the editor uses it after the next deploy, in about a minute.' : 'Removed. The editor goes back to the Vercel variable, if there is one, after the next deploy.' })
      } else if (r.status === 401 || r.status === 403) {
        setNotice({ tone: 'error', text: 'Please sign in again, then save.' })
      } else {
        setNotice({ tone: 'error', text: ERRORS[b.error ?? ''] ?? ERRORS.github_failed })
      }
    } catch {
      setNotice({ tone: 'error', text: ERRORS.github_failed })
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div className="mb-6 flex items-center justify-between gap-4">
      <a href="/" className="inline-flex items-center gap-1.5 rounded-md text-sm text-neutral-600 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950">
        <ArrowLeft size={16} aria-hidden /> aiden.social
      </a>
      <h1 className="text-xl font-bold">Settings</h1>
    </div>
  )
  const card = 'rounded-xl border border-neutral-200 bg-white p-5 shadow-sm'

  if (state !== 'ready') {
    return (
      <>
        {header}
        <div className={card}>
          {state === 'loading' ? <p className="text-neutral-500">Loading…</p>
            : state === 'signed_out' ? <p>Please <a className="font-medium underline" href="/login">sign in</a> to change settings.</p>
            : <p>Couldn&apos;t load settings. <button className="font-medium underline" onClick={() => void load()}>Try Again</button></p>}
        </div>
      </>
    )
  }

  const where = status?.source === 'settings' ? 'saved here' : status?.source === 'env' ? 'from the Vercel variable LINKS_GITHUB_TOKEN' : null
  return (
    <>
      {header}
      <section className={card} aria-labelledby="gh-title">
        <h2 id="gh-title" className="text-base font-bold">GitHub Key</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Edit Links saves by committing to aidenkt/social-links with this key.
        </p>

        <div className="mt-4 flex items-start gap-2 rounded-lg bg-neutral-50 p-3 text-sm">
          {status?.canWrite === 'yes' ? <Check size={18} className="mt-px shrink-0 text-green-700" aria-hidden /> : <TriangleAlert size={18} className="mt-px shrink-0 text-amber-600" aria-hidden />}
          <p>
            {!status?.source ? 'No key yet. Edit Links can’t save until you add one.'
              : status.canWrite === 'yes' ? `A key is set (${where}), and it can write to the repo.`
              : status.canWrite === 'no' ? `A key is set (${where}), but GitHub won’t let it write. Add a new one below.`
              : `A key is set (${where}). GitHub didn’t answer the check just now.`}
          </p>
        </div>

        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void send(token)
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{status?.source ? 'New Key' : 'Key'}</span>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="github_pat_…"
              value={token}
              onChange={(e) => {
                setToken(e.target.value)
                setNotice(null)
              }}
              className="h-10 rounded-md border border-neutral-200 bg-white px-3 font-mono text-sm focus:border-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-950/10"
            />
          </label>
          <p className="text-sm text-neutral-600">
            <a href={NEW_TOKEN_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-black underline underline-offset-2">
              Create one on GitHub <ExternalLink size={13} aria-hidden />
            </a>
            : Repository access → Only select repositories → social-links. Permissions → Contents → Read and write.
          </p>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {notice && <p role="status" className={`mr-auto text-sm ${notice.tone === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{notice.text}</p>}
            {status?.source === 'settings' && (
              <button type="button" disabled={busy} onClick={() => void send(null)} className="rounded-full px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40">
                Remove Key
              </button>
            )}
            <button type="submit" disabled={busy || !token.trim()} className="rounded-full bg-black px-5 py-2 text-sm font-medium text-white disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2">
              {busy ? 'Checking…' : 'Save Key'}
            </button>
          </div>
        </form>
      </section>

      <p className="mt-4 text-sm text-neutral-600">
        <a href="/edit" className="font-medium text-black underline underline-offset-2">Edit Links</a>
      </p>
    </>
  )
}
