export type SectionId =
  | 'main'
  | 'text'
  | 'photos'
  | 'videos'
  | 'playlists'
  | 'work'
  | 'contact'
  | 'build'

/**
 * Sections with a page of their own that nothing on the site points to: not in the tab bar, the
 * sitemap or llms.txt. /build is where "Aiden" in the KT Tools pill goes.
 */
export const HIDDEN_SECTIONS: readonly SectionId[] = ['build']

const SECTION_ALIASES: Record<string, SectionId> = {
  main: 'main',
  text: 'text',
  photos: 'photos',
  videos: 'videos',
  playlists: 'playlists',
  audio: 'playlists',
  music: 'playlists',
  a: 'playlists',
  work: 'work',
  dev: 'work',
  w: 'work',
  contact: 'contact',
}

export function normalizeSectionParam(value: string | null | undefined): SectionId | null {
  if (!value) return null
  return SECTION_ALIASES[value.toLowerCase()] ?? null
}

export const STATIC_SECTION_PATHS = Object.keys(SECTION_ALIASES)
