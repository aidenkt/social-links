import type { LinkSection, SocialLink } from './links'
import { PLATFORM_ICON_PATHS } from './platform-icons'
import type { SectionId } from './sections'

/** The sections, in the order the page shows them. The editor changes their links, not the list. */
export const SECTION_IDS: readonly SectionId[] = ['main', 'text', 'photos', 'videos', 'playlists', 'work', 'contact', 'build']

export const LIMITS = { platform: 40, handle: 80, cta: 20, url: 500, description: 120, linksPerSection: 20 } as const

const HEX = /^#[0-9A-Fa-f]{6}$/

/** Why one link is not acceptable, or null. Used by the editor (per field) and on save. */
export function linkProblem(l: Partial<SocialLink>): string | null {
  const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
  if (!text(l.platform, LIMITS.platform)) return 'Enter the platform name.'
  if (!text(l.handle, LIMITS.handle)) return 'Enter the handle or address shown.'
  if (!text(l.cta, LIMITS.cta)) return 'Enter the button label.'
  if (typeof l.url !== 'string' || l.url.length > LIMITS.url || !validUrl(l.url)) return 'Enter an https:// or mailto: link.'
  if (typeof l.icon !== 'string' || !(PLATFORM_ICON_PATHS as readonly string[]).includes(l.icon)) return 'Choose an icon.'
  if (l.buttonColor !== undefined && (typeof l.buttonColor !== 'string' || !HEX.test(l.buttonColor))) return 'Button color must look like #1ED760.'
  if (l.textColor !== undefined && l.textColor !== 'black' && l.textColor !== 'white') return 'Text color is black or white.'
  return null
}

function validUrl(u: string): boolean {
  try {
    const x = new URL(u)
    if (x.protocol === 'https:') return !!x.hostname
    if (x.protocol === 'mailto:') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decodeURIComponent(x.pathname))
    return false
  } catch {
    return false
  }
}

/** One link with only the known fields, trimmed (what is saved). */
export function cleanLink(l: SocialLink): SocialLink {
  return {
    platform: l.platform.trim(),
    handle: l.handle.trim(),
    cta: l.cta.trim(),
    url: l.url.trim(),
    icon: l.icon,
    ...(l.buttonColor ? { buttonColor: l.buttonColor.toUpperCase() } : {}),
    ...(l.textColor === 'black' ? { textColor: 'black' } : {}),
  }
}

/**
 * The sections as saved: exactly SECTION_IDS in that order, each with a label, a description and
 * at most LIMITS.linksPerSection valid links. Throws with the first problem (the build fails on a
 * bad links.json; the save answers 400 with it).
 */
export function checkSections(input: unknown): LinkSection[] {
  if (!Array.isArray(input) || input.length !== SECTION_IDS.length) throw new Error(`links: expected the ${SECTION_IDS.length} sections`)
  return SECTION_IDS.map((id, i) => {
    const s = input[i] as Partial<LinkSection> | null
    if (!s || s.id !== id) throw new Error(`links: section ${i + 1} should be "${id}"`)
    if (typeof s.label !== 'string' || !s.label.trim()) throw new Error(`links: ${id} needs a label`)
    if (typeof s.description !== 'string' || s.description.length > LIMITS.description) throw new Error(`links: ${id} description is too long`)
    if (!Array.isArray(s.links) || s.links.length > LIMITS.linksPerSection) throw new Error(`links: ${id} has too many links`)
    const links = s.links.map((l, j) => {
      const why = linkProblem(l)
      if (why) throw new Error(`links: ${s.label} link ${j + 1}: ${why}`)
      return cleanLink(l)
    })
    return { id, label: s.label.trim(), description: s.description, links }
  })
}
