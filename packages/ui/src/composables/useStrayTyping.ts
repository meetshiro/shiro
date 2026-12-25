import { useEventListener } from '@vueuse/core'
import type { Editor } from '@tiptap/core'
import { pageRect } from '../uiZoom'

/**
 * Letters typed in a project while nothing that takes text has the focus (the writer just clicked a
 * button, a card, the outline or the paper) are not lost: they go to the field the writer last
 * typed in on this screen, with the caret where it was left. Before anything was typed there, they
 * go to the screen's main text (the largest editor in view); with none on screen (the Board, a
 * Publish list), `fallback` gets them, which opens the project search with the letter.
 *
 * Only printable keys with no Cmd, Ctrl or Alt are taken, so every shortcut, arrow, Enter, Tab,
 * Escape and Backspace keeps doing what it did. Menus, dialogs, lists, canvases that take letters
 * (`data-own-keys`) and Space on a button keep their keys too. The field that catches the letter
 * glows once, so a landing is easy to spot.
 *
 * A place with a box of its own (the chat, marked `data-stray-home`, its box `data-stray-field`)
 * keeps the letters typed after a click in it: a writer who clicks beside the chat's box and
 * types is talking to Shiro, not writing in the scene. A click anywhere else sends them back to
 * that side's fields, never into the chat's box.
 */

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement

const TEXT_INPUTS = /^(text|search|email|url|tel|number|password|)$/

/** The element that takes text for an event target, if any. */
export function fieldOf(el: EventTarget | null): Field | null {
  if (!(el instanceof HTMLElement)) return null
  if (el instanceof HTMLTextAreaElement) return el
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.test(el.type) ? el : null
  if (el instanceof HTMLSelectElement) return null
  if (!el.isContentEditable) return null
  // The editing host, not the paragraph inside it.
  let host: HTMLElement = el
  while (host.parentElement?.isContentEditable) host = host.parentElement
  return host
}

const typing = (f: Field) =>
  f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement
    ? !f.disabled && !f.readOnly
    : f.isContentEditable

/** On screen and usable: still in the page, shown, not under a closed or inert part. */
function usable(f: Field) {
  if (!f.isConnected || !typing(f)) return false
  if (!f.getClientRects().length) return false
  if (f.closest('[inert], [aria-hidden="true"], [data-state="closed"]')) return false
  const r = f.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

/** Places that keep the letters they get: menus, dialogs, lists, canvases. */
const OWNS_KEYS =
  '[role=dialog], [role=alertdialog], [role=menu], [role=menubar], [role=listbox], [role=combobox], [role=application], [role=slider], [role=tree], [data-own-keys]'
/** Controls Space presses. */
const PRESSES =
  'button, a[href], summary, label, [role=button], [role=link], [role=tab], [role=checkbox], [role=switch], [role=radio], [role=option], [role=treeitem], [role=menuitem], [role=gridcell], [tabindex]:not([tabindex="-1"])'

/** A place with a box of its own, and the box. */
const HOME = '[data-stray-home]'
const HOME_FIELD = '[data-stray-field]'

/** Something open over the page that takes the keys. */
const overlayOpen = () =>
  !!document.querySelector(
    ':is([role=dialog], [role=alertdialog], [role=menu], [role=listbox]):not([data-state="closed"])',
  )

/** The screen's main text: the editor that shows the most of itself (the manuscript, the entry). */
function mainField(root: ParentNode): Field | null {
  let best: Field | null = null
  let area = 0
  const vh = window.innerHeight
  const vw = window.innerWidth
  for (const el of root.querySelectorAll<HTMLElement>('.ProseMirror[contenteditable="true"]')) {
    if (!usable(el) || el.closest(`[data-stray-skip], ${HOME}`)) continue
    const r = el.getBoundingClientRect()
    const shown =
      Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) *
      Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0))
    if (shown > area) {
      area = shown
      best = el
    }
  }
  return best
}

type WithEditor = HTMLElement & { editor?: Editor }

/** Gives the field the focus now, so the key being pressed lands in it. */
export function land(f: Field) {
  const editor = (f as WithEditor).editor
  if (editor && !editor.isDestroyed) {
    // Synchronously: the editor's own focus command waits a frame, and the letter would be lost.
    const { view } = editor
    view.focus()
    view.dispatch(view.state.tr.scrollIntoView())
    glow(blockAt(editor) ?? f)
    return
  }
  f.focus()
  glow(f)
}

/** The paragraph the caret is in, to glow instead of the whole scene. */
function blockAt(editor: Editor): HTMLElement | null {
  try {
    const { node } = editor.view.domAtPos(editor.state.selection.from)
    const el = node instanceof HTMLElement ? node : node.parentElement
    const block = el?.closest<HTMLElement>('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre')
    return block && editor.view.dom.contains(block) ? block : null
  } catch {
    return null
  }
}

/**
 * One soft glow over the element, drawn on a layer of its own: the editor redraws its paragraphs
 * and would wipe a class put on them.
 */
function glow(el: HTMLElement) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const r = pageRect(el)
  if (!r.width || !r.height) return
  const mark = document.createElement('div')
  mark.className = 'stray-landed'
  mark.setAttribute('aria-hidden', 'true')
  mark.dataset.testid = 'stray-landed'
  Object.assign(mark.style, {
    left: `${r.left - 4}px`,
    top: `${r.top - 2}px`,
    width: `${r.width + 8}px`,
    height: `${r.height + 4}px`,
  })
  document.body.append(mark)
  mark.addEventListener('animationend', () => mark.remove())
  window.setTimeout(() => mark.remove(), 1000)
}

export interface StrayTypingOptions {
  /** Which screen the project shows (the lens): each remembers its own last field. */
  screen: () => string
  /** Where the screen's fields live. */
  root: () => HTMLElement | null | undefined
  /** Off while something else owns the keyboard (the project is away, focus mode, …). */
  enabled?: () => boolean
  /** No field on the screen: takes the letter instead (opens the project search with it). */
  fallback?: (key: string) => void
}

export function useStrayTyping(o: StrayTypingOptions) {
  const last = new Map<string, WeakRef<Field>>()
  /**
   * Where the writer last pressed: in a place with a box of its own (that place), elsewhere
   * (`null`), or nowhere yet (`undefined`). Taken as the press starts, before what was pressed can
   * go away.
   */
  let pressed: WeakRef<Element> | null | undefined

  useEventListener(
    document,
    'pointerdown',
    (e: PointerEvent) => {
      const at = e.target instanceof Element ? e.target : null
      const home = at?.closest(HOME)
      pressed = home ? new WeakRef(home) : null
    },
    { capture: true },
  )

  /** The place the writer is in: where the focus is, else where they last pressed. */
  function placeOf(at: Element | null): Element | null | undefined {
    if (at && at !== document.body) return at.closest(HOME)
    if (pressed === undefined) return undefined
    const home = pressed?.deref()
    return home?.isConnected ? home : null
  }

  useEventListener(
    document,
    'input',
    (e: Event) => {
      const f = fieldOf(e.target)
      const root = o.root()
      if (!f || !root?.contains(f) || f.closest(OWNS_KEYS)) return
      last.set(o.screen(), new WeakRef(f))
    },
    { capture: true },
  )

  useEventListener(window, 'keydown', (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.repeat) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key.length !== 1) return
    if (o.enabled && !o.enabled()) return
    const root = o.root()
    if (!root) return
    const at = e.target instanceof Element ? e.target : null
    // The key already did something that took its element away (a canvas opening an entry).
    if (at && !at.isConnected) return
    if (fieldOf(at)) return
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return
    if (at && at !== document.body && !root.contains(at)) return
    if (at?.closest(OWNS_KEYS) || overlayOpen()) return
    if (e.key === ' ' && at?.closest(PRESSES)) return

    const place = placeOf(at)
    if (place) {
      // The writer is in the chat: its box takes the letter, or nothing does (it is off).
      const box = place.querySelector<HTMLElement>(HOME_FIELD)
      const field = box && fieldOf(box)
      if (field && usable(field)) land(field)
      return
    }
    const kept = last.get(o.screen())?.deref()
    // Pressed outside the chat: the letters stay on this side, out of the chat's box.
    const away = place === null && !!kept?.closest(HOME)
    const field = kept && !away && usable(kept) && root.contains(kept) ? kept : mainField(root)
    if (field) return land(field)
    if (o.fallback) {
      e.preventDefault()
      o.fallback(e.key)
    }
  })
}
