import type { EditorView } from '@tiptap/pm/view'
import { fromRect } from '../uiZoom'

/**
 * How the page of a text scrolls. Lines across: the sheet, from top to bottom. Lines down the page
 * (Japanese): the text's own strip, from right to left. What follows the caret, keeps the writer's
 * place or tells which scene is on screen asks here, so it works for both.
 */
export interface PageAxis {
  el: HTMLElement
  vertical: boolean
  /** How far the page is scrolled from its start. */
  pos: number
  /** How much of it shows. */
  readonly size: number
  readonly length: number
  /** From the page's start edge, as shown, to a box's; in screen pixels. */
  startOf(box: Box): number
  endOf(box: Box): number
  /** The page's shown length, in screen pixels. */
  readonly shown: number
  /** Scrolls on by some screen pixels. */
  by(px: number, behavior?: ScrollBehavior): void
}
type Box = { top: number; bottom: number; left: number; right: number }

/** The sheet the editor is in. */
export const sheetOf = (view: EditorView | undefined | null) =>
  view?.dom.closest<HTMLElement>('.ms') ?? null

export function pageAxis(view: EditorView | undefined | null): PageAxis | null {
  if (!view || view.isDestroyed) return null
  const vertical = view.dom.classList.contains('vertical')
  const el = vertical ? (view.dom as HTMLElement) : sheetOf(view)
  if (!el) return null
  const frame = () => el.getBoundingClientRect()
  return {
    el,
    vertical,
    // Right to left, the scroll starts at 0 and goes below it.
    get pos() {
      return vertical ? -el.scrollLeft : el.scrollTop
    },
    set pos(v: number) {
      if (vertical) el.scrollLeft = -v
      else el.scrollTop = v
    },
    get size() {
      return vertical ? el.clientWidth : el.clientHeight
    },
    get length() {
      return vertical ? el.scrollWidth : el.scrollHeight
    },
    get shown() {
      const f = frame()
      return vertical ? f.width : f.height
    },
    startOf: (b) => (vertical ? frame().right - b.right : b.top - frame().top),
    endOf: (b) => (vertical ? frame().right - b.left : b.bottom - frame().top),
    by(px, behavior = 'auto') {
      const d = fromRect(px)
      if (behavior === 'auto') this.pos += d
      else el.scrollBy(vertical ? { left: -d, behavior } : { top: d, behavior })
    },
  }
}

/**
 * The wheel over a text whose lines run down the page: it turns the pages. The sheet around the
 * strip moves first until the strip is whole on screen, and takes over again at the text's start.
 */
export function verticalWheel(view: EditorView): () => void {
  const el = view.dom as HTMLElement
  const onWheel = (e: WheelEvent) => {
    if (!el.classList.contains('vertical') || e.ctrlKey || e.shiftKey) return
    // A trackpad moving sideways scrolls the strip by itself.
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    const sheet = sheetOf(view)
    const at = -el.scrollLeft
    if (e.deltaY < 0 && at < 1) return
    if (e.deltaY > 0) {
      const below = sheet && sheet.scrollTop + sheet.clientHeight < sheet.scrollHeight - 2
      const hidden =
        sheet && el.getBoundingClientRect().bottom > sheet.getBoundingClientRect().bottom + 2
      if ((below && hidden) || at + el.clientWidth >= el.scrollWidth - 1) return
    }
    const unit = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? el.clientWidth * 0.9 : 1
    el.scrollLeft -= e.deltaY * unit
    e.preventDefault()
  }
  el.addEventListener('wheel', onWheel, { passive: false })
  return () => el.removeEventListener('wheel', onWheel)
}
