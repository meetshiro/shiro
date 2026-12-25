import type { InboxItem } from '@shiro/core'
import { shallowRef } from 'vue'

/**
 * An Inbox item being dragged (inbox pick 5B): onto a book or Unsorted on the Inbox page, to wait
 * in that Inbox; onto Write's outline, to become a scene there; onto an entry in World, to join it.
 * Only this window's own drags: the item is kept here, the drag's data only says it is one.
 */
export const CAPTURE_DRAG = 'application/x-shiro-capture'
export const captureDrag = shallowRef<InboxItem | null>(null)

const types = (e: DragEvent) => Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>)

/** The Inbox item this drag carries, if it is one. */
export const captureOf = (e: DragEvent): InboxItem | null =>
  types(e).includes(CAPTURE_DRAG) ? captureDrag.value : null

export function startCaptureDrag(e: DragEvent, item: InboxItem) {
  const dt = e.dataTransfer
  if (!dt) return
  dt.setData(CAPTURE_DRAG, item.id)
  dt.setData('text/plain', item.body.trim() || item.url || item.title)
  dt.effectAllowed = 'move'
  captureDrag.value = item
}

/** After the drop's own handlers, which still read the item. */
export function stopCaptureDrag() {
  setTimeout(() => (captureDrag.value = null), 0)
}

// The row a drag began from is often gone by its end (the item was filed by the drop), so its own
// dragend never comes: the window's drop and dragend end it too.
if (typeof window !== 'undefined') {
  const end = () => captureDrag.value && stopCaptureDrag()
  window.addEventListener('drop', end, true)
  window.addEventListener('dragend', end, true)
}
