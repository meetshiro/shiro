import { nextTick, onBeforeUnmount, onMounted, watch, type Ref, type WatchSource } from 'vue'
import { fromRect } from '../uiZoom'

// Going into focus or out of it, the text stays where the writer was reading (docs/focus/README.md).
// The scrolling column changes shape on the way (a floating page of its own size, another font, the
// screen filling), and a scroll offset in pixels would land somewhere else in the text: for a
// moment the page even has no height, and the browser puts it back at the top. So the place is
// held by the text itself: the line a little under the column's top, put back at the same height
// once the page has its shape, and again while it settles, until the writer moves.

/** How far under the column's top the held line sits: clear of the header that floats over it. */
const BELOW = 96
/** The layout has settled (the page measuring itself, fonts, the full screen) once it has been
 *  still this long; however slow the machine, it is let go after the longer time. */
const STILL = 1000
const SETTLE = 5000

interface Place {
  /** The text at the held line, and how far under the column's top that line was. */
  text: { node: Node; offset: number } | null
  /** Else the block there, and how far into it the held line fell (a share of its height). */
  block: { el: Element; at: number } | null
  y: number
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    return p ? { node: p.offsetNode, offset: p.offset } : null
  }
  const r = document.caretRangeFromPoint?.(x, y)
  return r ? { node: r.startContainer, offset: r.startOffset } : null
}

/** The top of the line holding this point of the text, or null when it is no longer laid out. */
function lineTop(t: { node: Node; offset: number }): number | null {
  if (!t.node.isConnected || t.node.nodeType !== Node.TEXT_NODE) return null
  const len = t.node.textContent?.length ?? 0
  if (!len) return null
  const from = Math.min(t.offset, len - 1)
  const range = document.createRange()
  range.setStart(t.node, from)
  range.setEnd(t.node, from + 1)
  const r = range.getClientRects()[0]
  return r ? r.top : null
}

function hold(box: HTMLElement): Place | null {
  // At the top, the top is the place: nothing to keep.
  if (box.scrollTop < 4) return null
  const frame = box.getBoundingClientRect()
  const text = box.querySelector('.ProseMirror')?.getBoundingClientRect() ?? frame
  const x = text.left + text.width / 2
  const y = frame.top + box.clientTop + Math.min(BELOW, box.clientHeight / 3)
  let t = caretAt(x, y)
  if (t && !box.contains(t.node)) t = null
  const top = t && lineTop(t)
  if (t && top !== null) return { text: t, block: null, y: top - frame.top }
  for (const el of box.querySelectorAll('.ProseMirror > *')) {
    const r = el.getBoundingClientRect()
    if (r.bottom <= y) continue
    return {
      text: null,
      block: { el, at: r.height ? (y - r.top) / r.height : 0 },
      y: y - frame.top,
    }
  }
  return null
}

function put(box: HTMLElement, place: Place) {
  const frame = box.getBoundingClientRect()
  let now: number | null = place.text && lineTop(place.text)
  if (now === null && place.block?.el.isConnected) {
    const r = place.block.el.getBoundingClientRect()
    now = r.top + r.height * place.block.at
  }
  if (now === null) return
  const by = fromRect(now - frame.top - place.y)
  if (Math.abs(by) >= 1) box.scrollTop += by
}

/**
 * Keeps the reading place of the scrolling column in `root` (`.ms`), and the caret in its text,
 * when `when` changes: Write's text going into focus or out of it. With `caret: false` only the
 * place is kept (the drawer opening beside the text: what has the keys stays as it is).
 */
export function useKeepPlace(
  root: Ref<HTMLElement | null | undefined>,
  when: WatchSource,
  { caret: keepCaret = true }: { caret?: boolean } = {},
) {
  let stop = () => {}

  // The caret too: a click on the way in or out (Focus mode, the ✕) takes it from the text, and
  // it comes back where it was. Read at the press, before the click moves it.
  const textOf = () => root.value?.querySelector<HTMLElement>('.ProseMirror') ?? null
  let pressedFrom: HTMLElement | null = null
  function onPress() {
    const text = textOf()
    const at = document.activeElement
    pressedFrom = text && at && text.contains(at) ? text : null
  }
  onMounted(() => globalThis.addEventListener('pointerdown', onPress, true))
  onBeforeUnmount(() => globalThis.removeEventListener('pointerdown', onPress, true))
  function caretBack(text: HTMLElement | null) {
    if (!text?.isConnected || text.contains(document.activeElement)) return
    // Something else was given the keys since (a field, a dialog): it keeps them.
    const at = document.activeElement
    const free = !at || at === document.body || !at.isConnected || at.closest('button')
    // ProseMirror puts its own selection back when its text takes focus.
    if (free) text.focus({ preventScroll: true })
  }

  watch(
    when,
    () => {
      stop()
      const at = document.activeElement
      const text = textOf()
      const caret = text && (pressedFrom === text || (at && text.contains(at))) ? text : null
      pressedFrom = null
      if (caret && keepCaret) void nextTick(() => requestAnimationFrame(() => caretBack(caret)))
      const box = root.value?.querySelector<HTMLElement>('.ms')
      const place = box && hold(box)
      if (!box || !place) return
      let still: ReturnType<typeof setTimeout> | undefined
      const again = () => {
        clearTimeout(still)
        still = setTimeout(() => stop(), STILL)
        // The same column, unless it was put back since.
        const now = root.value?.querySelector<HTMLElement>('.ms')
        if (now === box && box.isConnected) put(box, place)
      }
      const sizes = new ResizeObserver(again)
      sizes.observe(box)
      for (const el of box.children) sizes.observe(el)
      const fonts = globalThis.document?.fonts
      fonts?.addEventListener('loadingdone', again)
      // The writer moving on ends it: what they do next is theirs.
      const moved = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
      const timer = setTimeout(() => stop(), SETTLE)
      stop = () => {
        clearTimeout(timer)
        clearTimeout(still)
        sizes.disconnect()
        fonts?.removeEventListener('loadingdone', again)
        for (const e of moved) globalThis.removeEventListener(e, stop, true)
        stop = () => {}
      }
      for (const e of moved) globalThis.addEventListener(e, stop, { capture: true, passive: true })
      void nextTick(() => requestAnimationFrame(again))
    },
    // Before the column changes: it is read as the writer last saw it.
    { flush: 'pre' },
  )
  onBeforeUnmount(() => stop())
}
