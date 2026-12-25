import { watch, type Directive } from 'vue'
import { itemDrag, itemOf, itemSpots, type DragItem } from './itemDrag'

/** How long the pointer rests on a rail icon before its lens opens under the drag. */
export const SPRING_MS = 700

export interface SpringOptions {
  /** Opens what the icon stands for. Left out (the lens already open), the icon only takes drops. */
  open?: (() => void) | null
  /** What a drop on the icon does. Left out, the icon only opens. */
  drop?: ((item: DragItem, copy: boolean, at: DOMRect) => void) | null
  /** Said under the pointer while it rests on the icon. */
  hint: string
  /** Which items it answers to: all of them when left out. */
  takes?: (item: DragItem) => boolean
}

interface State {
  opts: SpringOptions
  timer?: ReturnType<typeof setTimeout>
  stop: () => void
  off: () => void
}
const states = new WeakMap<HTMLElement, State>()

/**
 * A rail icon a dragged item can rest on (docs/design, "Dragging into the Notebook"): a ring fills
 * round it for 0.7 s, then its lens opens with the item still in hand. One that takes drops (the
 * Notebook's) stays clear of the mist while an item is in the air.
 */
export const vItemSpring: Directive<HTMLElement, SpringOptions> = {
  mounted(el, binding) {
    const state: State = { opts: binding.value, stop: () => {}, off: () => {} }
    states.set(el, state)
    el.dataset.spring = ''
    const cancel = () => {
      clearTimeout(state.timer)
      state.timer = undefined
      delete el.dataset.holding
    }
    const taken = (e: DragEvent): DragItem | null => {
      const item = itemOf(e)
      return item && (!state.opts.takes || state.opts.takes(item)) ? item : null
    }
    const over = (e: DragEvent) => {
      const item = taken(e)
      if (!item || !(state.opts.open || state.opts.drop)) return
      if (state.opts.drop) {
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = itemDrag.copy ? 'copy' : 'move'
      }
      itemDrag.hint = state.opts.hint
      if (!state.opts.open || state.timer) return
      el.dataset.holding = ''
      state.timer = setTimeout(() => {
        state.timer = undefined
        delete el.dataset.holding
        itemDrag.hint = ''
        state.opts.open?.()
      }, SPRING_MS)
    }
    const leave = (e: DragEvent) => {
      if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return
      cancel()
      if (itemDrag.hint === state.opts.hint) itemDrag.hint = ''
    }
    const drop = (e: DragEvent) => {
      const item = taken(e)
      cancel()
      if (!item || !state.opts.drop) return
      e.preventDefault()
      itemDrag.hint = ''
      state.opts.drop(item, itemDrag.copy, el.getBoundingClientRect())
    }
    el.addEventListener('dragenter', over)
    el.addEventListener('dragover', over)
    el.addEventListener('dragleave', leave)
    el.addEventListener('drop', drop)
    state.off = () => {
      cancel()
      el.removeEventListener('dragenter', over)
      el.removeEventListener('dragover', over)
      el.removeEventListener('dragleave', leave)
      el.removeEventListener('drop', drop)
    }
    // Clear of the mist while an item it takes is dragged, so the writer sees where it can go.
    state.stop = watch(
      () => itemDrag.active && !!itemDrag.item && !!(state.opts.drop || state.opts.open),
      (on) => {
        const item = itemDrag.item
        if (on && item && (!state.opts.takes || state.opts.takes(item))) itemSpots.add(el)
        else {
          itemSpots.delete(el)
          cancel()
        }
      },
      { immediate: true },
    )
  },
  updated(el, binding) {
    const state = states.get(el)
    if (state) state.opts = binding.value
  },
  unmounted(el) {
    const state = states.get(el)
    state?.off()
    state?.stop()
    itemSpots.delete(el)
    states.delete(el)
  },
}
