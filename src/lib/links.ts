import { HIDDEN_SECTIONS, type SectionId } from './sections'
import data from './links.json'
import { checkSections } from './links-schema'

/**
 * Single source of truth for every profile/link rendered on the site.
 *
 * Both the interactive UI (`SectionPicker`) and the agent-facing `/llms.txt`
 * route read from this module, so the machine-readable summary can never drift
 * from what a human actually sees.
 */
export interface SocialLink {
  /** Human-readable platform name, e.g. "Instagram". */
  platform: string
  /** Displayed handle / address, e.g. "@aidentabrizi" or "hi@aidenkt.com". */
  handle: string
  /** Call-to-action button label, e.g. "Follow", "Email". */
  cta: string
  /** Destination URL (may be a mailto: link). */
  url: string
  /** Icon path under /public. */
  icon: string
  /** Optional brand color for the button + hover highlight. */
  buttonColor?: string
  /** Optional CTA text color (defaults to white). */
  textColor?: string
}

export interface LinkSection {
  id: SectionId
  label: string
  /** Fallback description shown when a section has no rendered links. */
  description: string
  links: SocialLink[]
}

/**
 * The links themselves live in links.json, so the owner's editor on the site (/edit) can save
 * them: it commits that file and Vercel redeploys. Edit it by hand the same way; links-schema.ts
 * checks it, here at build time and in the editor's save.
 */
export const LINK_SECTIONS: LinkSection[] = checkSections(data.sections)

/** The sections the page and llms.txt list (all but the hidden ones). */
export const LISTED_SECTIONS: LinkSection[] = LINK_SECTIONS.filter((s) => !HIDDEN_SECTIONS.includes(s.id))

export const LINK_SECTION_BY_ID: Record<SectionId, LinkSection> = LINK_SECTIONS.reduce(
  (acc, section) => {
    acc[section.id] = section
    return acc
  },
  {} as Record<SectionId, LinkSection>,
)
