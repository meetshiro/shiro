import { reactive, shallowReactive, shallowRef, toRaw } from 'vue'

/**
 * Something of the book's own being dragged: a scene or a chapter from Write's outline, or a passage
 * selected in the text (docs/design, "Dragging into the Notebook").
 *
 * It can be dropped in the Notebook (a new entry, moved out of the book unless Alt is held), on an
 * entry there (a link through the scene's fields, or the passage as a quote), on Ask Shiro (it joins
 * the message) or beside the text. While one is in the air the window goes under the mist, as for a
 * file (DropMist.vue), and only the spots that take it stay clear (`itemSpots`).
 *
 * The drag outlives the row it started from: holding over the Notebook's icon shows the Notebook,
 * and Write, with the outline, goes. So its state is kept here, and it ends on the window's own
 * drop or dragend, or after a while with no dragover (a drag let go outside the window).
 */
export type DragItem =
  | { kind: 'scene'; id: string; title: string }
  | { kind: 'chapter'; id: string; title: string; scenes: number }
  /** Selected text: its Markdown, the scene it was cut from, and its first words. */
  | { kind: 'passage'; scene: string; text: string; label: string }

/** The type that carries a dragged item, as JSON. */
export const ITEM_DRAG = 'application/x-shiro-item'

export const itemDrag = reactive({
  active: false,
  item: null as DragItem | null,
  /** Alt (Option) is held: a drop in the Notebook keeps the item where it is. */
  copy: false,
  /** Where the pointer is, for the hint that follows it. */
  x: 0,
  y: 0,
  /** What a drop where the pointer is would do, said under the pointer ('' for nothing). */
  hint: '',
})

/** The spots on screen that take the dragged item: the mist leaves a clear window over each. */
export const itemSpots = shallowReactive(new Set<HTMLElement>())

/**
 * The Notebook's folder menu, after an item was let go on the Notebook's icon (pick 6A). `at` is
 * the icon's box as getBoundingClientRect gives it: the menu turns it into the page's own pixels.
 */
export const folderMenu = shallowRef<{ item: DragItem; copy: boolean; at: DOMRect } | null>(null)

/** Items dropped on the closed chat's seal, for the chat panel to take once it opens. */
export const chatItems = shallowRef<DragItem[]>([])

/**
 * Cuts a passage from the text it was dragged from, while that text is open: by scene, the open
 * editor's own cut. It returns how to put the words back, or false when it could not cut (the text
 * changed since). Without one, the passage is cut from the saved scene.
 */
export type PassageCutter = (markdown: string) => false | (() => boolean)
export const passageCutters = new Map<string, PassageCutter>()

const types = (e: DragEvent) => Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>)

/** Whether the drag carries an item of the book's. */
export const hasItem = (e: DragEvent) => types(e).includes(ITEM_DRAG)

/** The item a drag carries: the one this window started, else the one in the drag's data. */
export function itemOf(e: DragEvent): DragItem | null {
  if (!hasItem(e)) return null
  if (itemDrag.item) return itemDrag.item
  try {
    const raw = e.dataTransfer?.getData(ITEM_DRAG)
    return raw ? (JSON.parse(raw) as DragItem) : null
  } catch {
    return null
  }
}

/** The dragged item, when the spot takes it: a test spots use for their dragover. */
export function itemFor(e: DragEvent, takes: (i: DragItem) => boolean): DragItem | null {
  const i = itemOf(e)
  return i && takes(i) ? i : null
}

let card: HTMLElement | null = null

/**
 * Starts dragging an item: its data, and a small card under the pointer instead of the row's
 * picture. The card is drawn by the system once, so what changes during the drag (Move or Copy,
 * what a drop does) follows the pointer beside it (DragHint.vue).
 */
export function startItemDrag(e: DragEvent, item: DragItem, label: { kind: string }) {
  const dt = e.dataTransfer
  if (!dt) return
  dt.setData(ITEM_DRAG, JSON.stringify(item))
  itemDrag.item = item
  itemDrag.copy = e.altKey
  itemDrag.hint = ''
  itemDrag.x = e.clientX
  itemDrag.y = e.clientY
  // Shown a frame later: the mist must not come in under the pointer before the drag has begun.
  requestAnimationFrame(() => {
    if (itemDrag.item && toRaw(itemDrag.item) === item) itemDrag.active = true
  })
  if (typeof document === 'undefined' || !dt.setDragImage) return
  card?.remove()
  card = document.createElement('div')
  card.className = `shiro-drag-card ${item.kind}`
  const title = document.createElement('span')
  title.className = 'title'
  title.textContent = item.kind === 'passage' ? item.label : item.title
  const kind = document.createElement('span')
  kind.className = 'kind'
  kind.textContent = label.kind
  card.append(title, kind)
  document.body.append(card)
  dt.setDragImage(card, 14, 14)
  // The system has its picture once dragstart is over.
  setTimeout(() => {
    card?.remove()
    card = null
  }, 0)
}

/** Ends the drag: after the drop's own handlers, which still read the item. */
export function stopItemDrag() {
  setTimeout(() => {
    itemDrag.active = false
    itemDrag.item = null
    itemDrag.copy = false
    itemDrag.hint = ''
  }, 0)
}

/**
 * Follows the item's drag over the window: Alt for Copy, the pointer for the hint, and its end. A
 * second with no dragover ends it too (dropped outside the window, or the window lost it).
 */
export function trackItemDrags(target: Window = window): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const over = (e: DragEvent) => {
    if (!itemDrag.item || !hasItem(e)) return
    itemDrag.copy = e.altKey
    itemDrag.x = e.clientX
    itemDrag.y = e.clientY
    clearTimeout(timer)
    timer = setTimeout(stop, 1200)
  }
  const stop = () => {
    clearTimeout(timer)
    if (itemDrag.item || itemDrag.active) stopItemDrag()
  }
  const on = [
    ['dragover', over],
    ['drop', stop],
    ['dragend', stop],
  ] as const
  for (const [type, fn] of on) target.addEventListener(type, fn as EventListener, true)
  // A source row taken off the page mid-drag (Write gone for the Notebook) never sees its dragend:
  // the document's does, as it bubbles from a node still in the page, or not at all (the timer).
  return () => {
    stop()
    for (const [type, fn] of on) target.removeEventListener(type, fn as EventListener, true)
  }
}
