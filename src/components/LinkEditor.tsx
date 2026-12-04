'use client'

import { ArrowDown, ArrowLeft, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { LinkSection, SocialLink } from '../lib/links'
import { LIMITS, linkProblem } from '../lib/links-schema'
import { PLATFORM_ICON_PATHS } from '../lib/platform-icons'

/**
 * The owner's editor for every link on the page, section by section: add, change, reorder and
 * remove links, then Save Changes. A save commits links.json to the site's repo (POST /api/links)
 * and Vercel deploys it, so the page shows it about a minute later.
 */

type State =
  | { kind: 'loading' }
  | { kind: 'signed_out' }
  | { kind: 'not_configured' }
  | { kind: 'denied' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready' }

const BLANK: SocialLink = { platform: '', handle: '', cta: 'Follow', url: 'https://', icon: '/platform/instagram.webp', buttonColor: '#000000' }

const iconName = (p: string) => p.replace('/platform/', '').replace('.webp', '')

export default function LinkEditor() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [csrf, setCsrf] = useState('')
  const [sha, setSha] = useState('')
  const [saved, setSaved] = useState('')
  const [sections, setSections] = useState<LinkSection[]>([])
  const [tab, setTab] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function load() {
    setState({ kind: 'loading' })
    try {
      const s = await fetch('/auth/session', { credentials: 'same-origin', cache: 'no-store' })
      if (!s.ok) return setState({ kind: 'signed_out' })
      const who = (await s.json()) as { csrf?: string }
      setCsrf(who.csrf ?? '')
      const r = await fetch('/api/links', { credentials: 'same-origin', cache: 'no-store' })
      if (r.status === 401) return setState({ kind: 'signed_out' })
      if (r.status === 503) return setState({ kind: 'not_configured' })
      if (!r.ok) {
        const e = ((await r.json().catch(() => ({}))) as { error?: string }).error
        return setState(e === 'github_denied' ? { kind: 'denied' } : { kind: 'failed', message: "Couldn't load the links from GitHub. Please try again." })
      }
      const b = (await r.json()) as { sections: LinkSection[]; sha: string }
      setSections(b.sections)
      setSha(b.sha)
      setSaved(JSON.stringify(b.sections))
      setState({ kind: 'ready' })
    } catch {
      setState({ kind: 'failed', message: "Couldn't reach aiden.social. Please try again." })
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const dirty = useMemo(() => JSON.stringify(sections) !== saved, [sections, saved])
  const problems = useMemo(
    () => sections.flatMap((s, si) => s.links.map((l, li) => ({ si, li, why: linkProblem(l) })).filter((p) => p.why)),
    [sections]
  )

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const section = sections[tab]
  const editLinks = (f: (links: SocialLink[]) => SocialLink[]) => {
    setNotice(null)
    setSections((all) => all.map((s, i) => (i === tab ? { ...s, links: f(s.links) } : s)))
  }
  const patch = (i: number, p: Partial<SocialLink>) =>
    editLinks((links) =>
      links.map((l, j) => {
        if (j !== i) return l
        const next = { ...l, ...p }
        if (next.textColor !== 'black') delete next.textColor
        if (!next.buttonColor) delete next.buttonColor
        return next
      })
    )
  const move = (i: number, by: number) =>
    editLinks((links) => {
      const j = i + by
      if (j < 0 || j >= links.length) return links
      const out = [...links]
      ;[out[i], out[j]] = [out[j], out[i]]
      setOpen((o) => (o === i ? j : o === j ? i : o))
      return out
    })

  async function save() {
    if (problems.length) {
      const p = problems[0]
      setTab(p.si)
      setOpen(p.li)
      setNotice({ tone: 'error', text: `${sections[p.si].label}, link ${p.li + 1}: ${p.why}` })
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      const r = await fetch('/api/links', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ sections, sha }),
      })
      const b = (await r.json().catch(() => ({}))) as { sha?: string; error?: string; message?: string }
      if (r.ok && b.sha) {
        setSha(b.sha)
        setSaved(JSON.stringify(sections))
        setNotice({ tone: 'ok', text: 'Saved. The page shows it in about a minute.' })
      } else if (r.status === 409) {
        setNotice({ tone: 'error', text: 'The links changed somewhere else since you opened this. Reload to get them, then make your change again.' })
      } else if (r.status === 401 || r.status === 403) {
        setNotice({ tone: 'error', text: 'Please sign in again, then save.' })
      } else if (b.error === 'github_denied') {
        setNotice({ tone: 'error', text: "GitHub refused the save: the key can't write to the repo. Add a new one in Settings." })
      } else if (r.status === 503) {
        setState({ kind: 'not_configured' })
      } else {
        setNotice({ tone: 'error', text: b.message ?? "Couldn't save to GitHub. Please try again." })
      }
    } catch {
      setNotice({ tone: 'error', text: "Couldn't reach aiden.social. Please try again." })
    } finally {
      setSaving(false)
    }
  }

  const header = (
    <div className="mb-6 flex items-center justify-between gap-4">
      <a href="/" className="inline-flex items-center gap-1.5 rounded-md text-sm text-neutral-600 hover:text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950">
        <ArrowLeft size={16} aria-hidden /> aiden.social
      </a>
      <h1 className="text-xl font-bold">Edit Links</h1>
    </div>
  )

  if (state.kind !== 'ready') {
    const body =
      state.kind === 'loading' ? <p className="text-neutral-500">Loading…</p>
      : state.kind === 'signed_out' ? <p>Please <a className="font-medium underline" href="/login">sign in</a> to edit your links.</p>
      : state.kind === 'denied' ? <p>GitHub doesn&apos;t accept the saved key anymore (it was revoked, expired, or can&apos;t see this repo). Add a new one in <a className="font-medium underline" href="/settings">Settings</a>.</p>
      : state.kind === 'not_configured' ? (
        <p>Saving isn&apos;t set up yet. Add a GitHub key in <a className="font-medium underline" href="/settings">Settings</a>.</p>
      )
      : <p>{state.message} <button className="font-medium underline" onClick={() => void load()}>Try Again</button></p>
    return <>{header}<div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">{body}</div></>
  }

  return (
    <>
      {header}
      <div role="tablist" aria-label="Sections" className="mb-4 flex flex-wrap gap-1.5">
        {sections.map((s, i) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={i === tab}
            onClick={() => { setTab(i); setOpen(null) }}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${i === tab ? 'bg-black text-white' : 'bg-white text-neutral-700 ring-1 ring-neutral-200 hover:bg-neutral-50'}`}
          >
            {s.label} <span className="tabular-nums opacity-60">{s.links.length}</span>
          </button>
        ))}
      </div>

      <ul className="flex flex-col gap-2">
        {section.links.map((l, i) => {
          const why = linkProblem(l)
          const isOpen = open === i
          return (
            <li key={i} className={`rounded-xl border bg-white shadow-sm ${why ? 'border-red-300' : 'border-neutral-200'}`}>
              <div className="flex items-center gap-3 p-3">
                <button
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l.icon} alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[22%] ring-1 ring-black/[0.06]" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">{l.handle || 'New link'}</span>
                    <span className="truncate text-sm text-neutral-500">{l.platform || 'Platform'}</span>
                  </span>
                </button>
                <span className="hidden h-8 shrink-0 items-center rounded-full px-3.5 text-sm font-medium sm:inline-flex" style={{ backgroundColor: l.buttonColor ?? '#3B82F6', color: l.textColor ?? 'white' }}>{l.cta || 'Button'}</span>
                <div className="flex shrink-0 items-center">
                  <IconButton label="Move Up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} /></IconButton>
                  <IconButton label="Move Down" disabled={i === section.links.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></IconButton>
                  <IconButton label="Remove" onClick={() => { editLinks((links) => links.filter((_, j) => j !== i)); setOpen(null) }}><Trash2 size={16} /></IconButton>
                </div>
              </div>
              {isOpen && (
                <div className="grid gap-3 border-t border-neutral-100 p-3 sm:grid-cols-2">
                  <Field label="Platform" value={l.platform} max={LIMITS.platform} onChange={(v) => patch(i, { platform: v })} />
                  <Field label="Handle" value={l.handle} max={LIMITS.handle} onChange={(v) => patch(i, { handle: v })} />
                  <Field label="Link" value={l.url} max={LIMITS.url} mono wide onChange={(v) => patch(i, { url: v })} />
                  <Field label="Button" value={l.cta} max={LIMITS.cta} onChange={(v) => patch(i, { cta: v })} />
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-semibold">Button Color</span>
                    <div className="flex items-center gap-2">
                      <input type="color" aria-label="Button Color" value={l.buttonColor ?? '#3B82F6'} onChange={(e) => patch(i, { buttonColor: e.target.value.toUpperCase() })} className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-neutral-200 bg-white p-1" />
                      <div role="radiogroup" aria-label="Text Color" className="flex rounded-full bg-neutral-100 p-0.5 text-sm">
                        {(['white', 'black'] as const).map((c) => (
                          <button key={c} role="radio" aria-checked={(l.textColor ?? 'white') === c} onClick={() => patch(i, { textColor: c === 'black' ? 'black' : undefined })} className={`rounded-full px-3 py-1.5 capitalize focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${(l.textColor ?? 'white') === c ? 'bg-white font-medium shadow-sm' : 'text-neutral-600'}`}>{c} Text</button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <fieldset className="sm:col-span-2">
                    <legend className="mb-1.5 text-sm font-semibold">Icon</legend>
                    <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-1.5">
                      {PLATFORM_ICON_PATHS.map((p) => (
                        <button key={p} role="radio" aria-checked={l.icon === p} aria-label={iconName(p)} title={iconName(p)} onClick={() => patch(i, { icon: p })} className={`rounded-[26%] p-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${l.icon === p ? 'ring-2 ring-black' : 'opacity-70 hover:opacity-100'}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p} alt="" width={36} height={36} className="h-9 w-9 rounded-[22%]" />
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {why && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{why}</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {section.links.length < LIMITS.linksPerSection && (
        <button
          onClick={() => { editLinks((links) => [...links, { ...BLANK }]); setOpen(section.links.length) }}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-neutral-300 bg-white/60 py-3 text-sm font-medium text-neutral-700 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950"
        >
          <Plus size={16} aria-hidden /> Add Link to {section.label}
        </button>
      )}

      <div className="sticky bottom-4 mt-6 flex flex-wrap items-center justify-end gap-3 rounded-xl bg-white/90 p-3 shadow-md ring-1 ring-neutral-200 backdrop-blur">
        {notice && <p role="status" className={`mr-auto text-sm ${notice.tone === 'ok' ? 'text-green-700' : 'text-red-600'}`}>{notice.text}</p>}
        {dirty && !saving && <button onClick={() => { setSections(JSON.parse(saved)); setNotice(null) }} className="rounded-full px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100">Discard</button>}
        <button
          disabled={!dirty || saving}
          onClick={() => void save()}
          className="rounded-full bg-black px-5 py-2 text-sm font-medium text-white transition-opacity disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2"
        >
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>
    </>
  )
}

function IconButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100 hover:text-black disabled:opacity-30 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950">
      {children}
    </button>
  )
}

function Field({ label, value, max, mono, wide, onChange }: { label: string; value: string; max: number; mono?: boolean; wide?: boolean; onChange: (v: string) => void }) {
  return (
    <label className={`flex flex-col gap-1.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="text-sm font-semibold">{label}</span>
      <input
        value={value}
        maxLength={max}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        className={`h-10 rounded-md border border-neutral-200 bg-white px-3 text-[15px] focus:border-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-950/10 ${mono ? 'font-mono text-sm' : ''}`}
      />
    </label>
  )
}
