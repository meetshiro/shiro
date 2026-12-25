import type { ExtensionId } from '@shiro/core'
import type { TipScene } from '../stores/notices'
import { pageRect } from '../uiZoom'

// The lens tours (docs/onboarding): three or four spotlight steps the first time each lens opens.
// A step lights the first of its targets that is on screen (or, for a group step, every match of that
// target at once); a step with none on screen is left out, so a tour still makes sense on a phone,
// with AI off, or in a book without a series.

/** Where a tour runs: Home, or a lens of a book (World and Research have their own words). */
export type TourId = 'home' | 'board' | 'write' | 'world' | 'research' | 'publish'

export interface TourStep {
  /** i18n key under `tour.<tour>.`, with `title` and `text`. */
  id: string
  /** CSS selectors, tried in order. */
  targets: string[]
  /** Only when AI is on. */
  ai?: boolean
  /** Light every on-screen match of the first target that has one, as one box. */
  group?: boolean
  /**
   * Something to try on the spot, shown under the text: the keys of a shortcut (by command id), or
   * a click on the lit part, which is left clickable. Doing it ticks the step and goes on.
   */
  try?: { keys: string } | { click: true }
  /**
   * Words for a book with some extensions on, by i18n key beside `text`: the first whose
   * extensions are all on is said, else `text`, which names none of their kinds (no claims in a
   * book without Sources).
   */
  texts?: { key: string; needs: ExtensionId[] }[]
}

/** The painted scene over each tour's card, as the tips about the same place have (TipArt). */
export const TOUR_SCENES: Record<TourId, TipScene> = {
  home: 'day',
  board: 'moss',
  write: 'night',
  world: 'plum',
  research: 'plum',
  publish: 'ochre',
}

export const TOURS: Record<TourId, TourStep[]> = {
  home: [
    { id: 'new', targets: ['[data-testid="new-project-card"]', '[data-testid="new"]'] },
    {
      id: 'shelf',
      targets: ['.item[data-sample]', '.grid .item:has(.cover-btn:not(.new))'],
      group: true,
    },
    { id: 'today', targets: ['[data-testid="home-today"]'] },
    { id: 'search', targets: ['[data-testid="project-search"]'], try: { keys: 'palette' } },
    { id: 'you', targets: ['button.account'] },
  ],
  board: [
    { id: 'cards', targets: ['section.column'] },
    { id: 'views', targets: ['[data-testid="cards-menu"]'] },
    { id: 'drawer', targets: ['[data-testid="scene-page-toggle"]'], try: { click: true } },
    { id: 'lenses', targets: ['nav.pill'] },
  ],
  write: [
    { id: 'outline', targets: ['nav.toc', '[data-testid="outline-sheet"]'] },
    { id: 'drawer', targets: ['[data-testid="scene-page-toggle"]'], try: { click: true } },
    { id: 'focus', targets: ['[data-tour="focus"]'] },
    {
      id: 'shiro',
      targets: ['[data-testid="shiro-panel"]', '[data-testid="shiro-toggle"]'],
      ai: true,
      try: { keys: 'shiro' },
    },
  ],
  world: [
    {
      id: 'entries',
      targets: ['[data-testid="world-outline"]'],
      texts: [{ key: 'peoplePlaces', needs: ['people', 'places'] }],
    },
    { id: 'new', targets: ['[data-testid="world-new"]'] },
    { id: 'links', targets: ['[data-testid="world-home-row"]'] },
  ],
  research: [
    {
      id: 'entries',
      targets: ['[data-testid="world-outline"]'],
      texts: [
        { key: 'sourcesIdeas', needs: ['sources', 'ideas'] },
        { key: 'sources', needs: ['sources'] },
      ],
    },
    {
      id: 'new',
      targets: ['[data-testid="world-new"]'],
      texts: [{ key: 'sources', needs: ['sources'] }],
    },
    {
      id: 'links',
      targets: ['[data-testid="world-home-row"]'],
      texts: [{ key: 'sources', needs: ['sources'] }],
    },
  ],
  publish: [
    { id: 'list', targets: ['nav.sections'] },
    { id: 'details', targets: ['section.pub.details', '[data-testid="cover-drop"]'] },
    { id: 'export', targets: ['[data-testid="export"]'] },
  ],
}

/** The i18n key of what a step says in a book with these extensions on. */
export function textKey(tour: TourId, step: TourStep, on: readonly ExtensionId[]): string {
  const v = step.texts?.find((x) => x.needs.every((n) => on.includes(n)))
  return `tour.${tour}.${step.id}.${v?.key ?? 'text'}`
}

const onScreen = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
}

/**
 * What a step lights: the first of its targets that is on screen, or for a group step every
 * on-screen match of that target. Empty when none is.
 */
export function targetsOf(step: TourStep, root: ParentNode = document): HTMLElement[] {
  for (const s of step.targets) {
    const found = [...root.querySelectorAll<HTMLElement>(s)].filter(onScreen)
    if (found.length) return step.group ? found : found.slice(0, 1)
  }
  return []
}

/** The first of a step's targets that is on screen, or null. */
export function targetOf(step: TourStep, root: ParentNode = document): HTMLElement | null {
  return targetsOf(step, root)[0] ?? null
}

/** The box around all of `els`, in the page's own pixels: where a light or a card is put. */
export function boundsOf(els: HTMLElement[]): DOMRect {
  const rs = els.map((el) => pageRect(el))
  const left = Math.min(...rs.map((r) => r.left))
  const top = Math.min(...rs.map((r) => r.top))
  const right = Math.max(...rs.map((r) => r.right))
  const bottom = Math.max(...rs.map((r) => r.bottom))
  return new DOMRect(left, top, right - left, bottom - top)
}
