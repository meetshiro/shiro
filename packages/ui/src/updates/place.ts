/**
 * Where the writer was, kept across the reload or the restart that takes an update: the address
 * already holds the book and the scene, this keeps the scroll of the manuscript and the caret.
 * On the web it is kept in sessionStorage, for this tab only; the desktop app, which starts
 * again as a new process, keeps it in localStorage and reopens the address too (`keptAddress`).
 * Kept for a minute: a reload the writer makes later by hand starts where the app would start
 * anyway.
 */
const KEY = 'shiro.update.place'
const KEEP_MS = 60_000
/** The manuscript's scroller and its editor (SceneEditor.vue). */
const SCROLLER = '.ms'
const EDITOR = '.ProseMirror'

/** The page's address inside the app: its hash route (the path, in a test page without one). */
const address = (doc: Document) => doc.location.hash || doc.location.pathname + doc.location.search

export interface Place {
  /** The address the place belongs to: another page never takes it. */
  path: string
  at: number
  scroll: number | null
  /** The caret, as characters of the writer's own text before it; null with no caret in the text. */
  caret: number | null
}

/** The text nodes that are the writer's own: not a co-writer's name tag or any other widget. */
function ownText(root: Element): Text[] {
  const out: Text[] = []
  const walk = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.parentElement?.closest('[contenteditable="false"]')) continue
    out.push(n as Text)
  }
  return out
}

function caretOf(root: Element): number | null {
  const doc = root.ownerDocument
  const sel = doc.getSelection()
  if (!sel || !sel.anchorNode || !root.contains(sel.anchorNode)) return null
  // From the start of the text to the caret: the writer's own characters in between.
  const upTo = doc.createRange()
  upTo.setStart(root, 0)
  upTo.setEnd(sel.anchorNode, sel.anchorOffset)
  let before = 0
  for (const t of ownText(root)) {
    if (t === sel.anchorNode) return before + sel.anchorOffset
    if (upTo.comparePoint(t, t.data.length) !== 0) break
    before += t.data.length
  }
  return before
}

/** Remembers the place, right before the reload. */
export function keepPlace(doc: Document = document, storage: Storage = sessionStorage) {
  try {
    const scroller = doc.querySelector<HTMLElement>(SCROLLER)
    const editor = doc.querySelector(EDITOR)
    const place: Place = {
      path: address(doc),
      at: Date.now(),
      scroll: scroller ? scroller.scrollTop : null,
      caret: editor ? caretOf(editor) : null,
    }
    storage.setItem(KEY, JSON.stringify(place))
  } catch {
    // Storage may be blocked: the reload still happens, at the top of the scene.
  }
}

/** The place kept for this address, once: null when there is none, or it is stale. */
export function takePlace(doc: Document = document, storage: Storage = sessionStorage) {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    storage.removeItem(KEY)
    const p = JSON.parse(raw) as Place
    return p.path === address(doc) && Date.now() - p.at < KEEP_MS ? p : null
  } catch {
    return null
  }
}

/**
 * The address kept a moment ago, for an app that starts again from nothing (the desktop app
 * after it installed an update): it opens there, then `restorePlace` finds its place.
 */
export function keptAddress(storage: Storage): string | null {
  try {
    const p = JSON.parse(storage.getItem(KEY) ?? 'null') as Place | null
    return p && Date.now() - p.at < KEEP_MS && p.path.startsWith('#') ? p.path : null
  } catch {
    return null
  }
}

function putBack(doc: Document, p: Place): boolean {
  const editor = doc.querySelector<HTMLElement>(EDITOR)
  const scroller = doc.querySelector<HTMLElement>(SCROLLER)
  if (!editor || !scroller) return false
  const texts = ownText(editor)
  const length = texts.reduce((n, t) => n + t.data.length, 0)
  // The scene is still loading: its text is not all there yet.
  if (p.caret !== null && length < p.caret) return false
  if (p.caret !== null) {
    let left = p.caret
    const node = texts.find((t) => {
      if (left <= t.data.length) return true
      left -= t.data.length
      return false
    })
    editor.focus({ preventScroll: true })
    const sel = doc.getSelection()
    const range = doc.createRange()
    if (node) range.setStart(node, left)
    else range.setStart(editor, 0)
    range.collapse(true)
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
  if (p.scroll !== null) scroller.scrollTop = p.scroll
  return true
}

/**
 * Puts the writer back where they were, once the scene is on screen again: tried until the
 * editor holds the text, for at most `ms`. Does nothing without a kept place for this address.
 */
export function restorePlace(
  doc: Document = document,
  storage: Storage = sessionStorage,
  ms = 8000,
): Promise<boolean> {
  const place = takePlace(doc, storage)
  if (!place || (place.caret === null && place.scroll === null)) return Promise.resolve(false)
  const end = Date.now() + ms
  return new Promise((resolve) => {
    const tick = () => {
      if (putBack(doc, place)) {
        // Once more after the page settles: fonts and pictures move what is below them.
        setTimeout(() => {
          const scroller = doc.querySelector<HTMLElement>(SCROLLER)
          if (scroller && place.scroll !== null) scroller.scrollTop = place.scroll
        }, 300)
        return resolve(true)
      }
      if (Date.now() >= end) return resolve(false)
      setTimeout(tick, 100)
    }
    tick()
  })
}
