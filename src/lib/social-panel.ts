import type { SectionId } from './sections'

/** Glass panel shell + tint shim (defined in `globals.css` — keep both in sync). */
export const GLASS_PANEL_CLASS = 'glass-panel'

/** Equal inset on all sides for glass shells (keep in sync across pickers). */
export const GLASS_PANEL_PADDING_CLASS = 'p-3'

export const GLASS_PANEL_SHIM_CLASS = 'glass-panel-shim'

export const GLASS_PANEL_BRAND_TINT_CLASS = 'glass-panel-brand-tint'

/** Use on mobile home glass shell so the section dropdown is not clipped. */
export const GLASS_PANEL_MENU_OVERFLOW_CLASS = 'glass-panel-menu-overflow'

/** Desktop tab bar (see `globals.css`). */
export const DESKTOP_NAV_TABS_CLASS = 'desktop-nav-tabs'

/** Mobile section dropdown (see `globals.css`). */
export const SECTION_MENU_TRIGGER_CLASS = 'section-menu-trigger'

export const SECTION_MENU_PANEL_CLASS = 'section-menu-panel'

/** Minimum scrollable dropdown height when the visual viewport is very short (in-app browsers). */
export const SECTION_MENU_MIN_SCROLL_HEIGHT_PX = 140

export function getSectionMenuItemClassName(active: boolean): string {
  return `section-menu-item${active ? ' section-menu-item-active' : ''}`
}

/** Desktop tab pill sizing (border always reserved so the active pill does not shift). */
export function getDesktopNavTabClassName(active: boolean, interactive = false): string {
  const state = active
    ? 'border-neutral-200/80 bg-white text-black shadow-sm'
    : 'border-transparent text-neutral-600 shadow-none'

  const base = `box-border shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-medium md:px-4 md:text-sm ${state}`

  if (!interactive) return base

  const interactiveAffordance = active
    ? 'cursor-pointer hover:bg-white hover:shadow-md'
    : 'cursor-pointer hover:border-neutral-200/80 hover:bg-neutral-100 hover:text-neutral-900 hover:shadow-sm'

  return `${base} transition-[color,background-color,box-shadow,border-color] duration-200 ${interactiveAffordance} focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-50`
}

/**
 * 3-row slot — 3× card (~74px: 50px row + p-3) + 2× gap-2 (8px).
 * Same height on every section with up to 3 links (only alignment changes inside); more links make it taller.
 */
export const SOCIAL_LIST_LAYOUT_BASE = 'grid w-full min-h-[15rem] shrink-0 grid-cols-1'

/** Outer slot; justify is applied on the keyed inner layer during transitions. */
export const SOCIAL_LIST_SLOT_CLASS = `${SOCIAL_LIST_LAYOUT_BASE} relative`

/**
 * Top-align when fewer than 3 links; vertically center when full (inner animated layer only).
 * Absolute so the leaving and arriving sections overlap during the crossfade. More than 3 links take part
 * in the layout instead, so the slot grows to fit them; they overlap by sharing the slot's one grid cell.
 */
export function getSocialListInnerLayoutClass(linkCount: number): string {
  if (linkCount > 3) return 'relative col-start-1 row-start-1 z-10 flex min-w-0 flex-col'
  const justify = linkCount === 3 ? 'justify-center' : 'justify-start'
  return `absolute inset-0 z-10 flex flex-col ${justify}`
}

/** Desktop home-page social list glass shell. */
export function getSocialPanelShellClass(_sectionId?: SectionId): string {
  return `${GLASS_PANEL_CLASS} ${GLASS_PANEL_PADDING_CLASS}`
}

export const SOCIAL_LIST_CLASS = 'grid grid-cols-1 gap-2'
