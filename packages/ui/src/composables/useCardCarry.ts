import { onBeforeUnmount, ref, shallowRef } from 'vue'
import { stillMotion } from '../motion'

// The card in hand while a Board card is dragged (docs/board, "Moving cards").
//
// The drag stays the system's own (the card still carries its data to the whiteboard and the
// Notebook), but its picture is hidden and this card is drawn instead: it trails the pointer on a
// stiff spring and leans with the speed it is moved at, the way a card held by one corner does.
// While it is held near an edge of the Board, the Board scrolls under it, faster the nearer it is.
// When it is let go it flies into its place, or home when the drag is cancelled.
//
// It is moved by writing its transform each frame, not through Vue, so nothing re-renders as it
// goes. With reduced motion it sits under the pointer, upright, and fades instead of flying.

/** How wide the card in hand is, and so where the pointer holds it. */
export const CARRY_WIDTH = 260
/** How near an edge of the Board the pointer starts it scrolling, and its top speed (px per ms). */
const EDGE = 72
const EDGE_TOP = 48
const SPEED = 1.15
/** How much of the way to the pointer the card goes each frame, at 60 frames a second. */
const FOLLOW = 0.34
const SWAY = 0.2
/** The card's lean at rest, and at most. */
const LEAN = 1.5
const LEAN_MAX = 7

const blank =
  typeof Image === 'undefined'
    ? null
    : Object.assign(new Image(1, 1), {
        src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      })

export type CarryEdge = 'left' | 'right' | 'top' | 'bottom' | null

export function useCardCarry(scroller: () => HTMLElement | null) {
  /** Whether a card is in hand (or on its way to its place): the carry card is drawn. */
  const active = ref(false)
  /** The carry card's element, which this moves. */
  const el = shallowRef<HTMLElement | null>(null)
  /** The edge the Board is scrolling toward under the card, if any. */
  const edge = ref<CarryEdge>(null)

  const pointer = { x: 0, y: 0 }
  const pos = { x: 0, y: 0 }
  const grab = { x: 24, y: 22 }
  let lean = LEAN
  let last = 0
  let raf = 0
  let flying: Animation | null = null

  function track(e: DragEvent) {
    // Some systems end a drag with a last event at 0,0.
    if (!e.clientX && !e.clientY) return
    pointer.x = e.clientX
    pointer.y = e.clientY
  }
  function listen(on: boolean) {
    const f = on ? window.addEventListener : window.removeEventListener
    f('dragover', track as EventListener, true)
    f('drag', track as EventListener, true)
  }

  /**
   * Picks the card up: the system's picture of it is hidden, and the carry card is held where the
   * card was taken, as far across it as the pointer was across the card.
   */
  function start(e: DragEvent, from: DOMRect) {
    flying?.cancel()
    flying = null
    if (blank && e.dataTransfer?.setDragImage) e.dataTransfer.setDragImage(blank, 0, 0)
    pointer.x = pos.x = e.clientX
    pointer.y = pos.y = e.clientY
    const across = from.width ? (e.clientX - from.left) / from.width : 0.1
    grab.x = Math.max(16, Math.min(CARRY_WIDTH - 16, across * CARRY_WIDTH))
    grab.y = 22
    lean = LEAN
    last = 0
    edge.value = null
    active.value = true
    listen(true)
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(frame)
  }

  function frame(now: number) {
    const dt = last ? Math.min(48, now - last) : 16.7
    last = now
    if (stillMotion()) {
      pos.x = pointer.x
      pos.y = pointer.y
      lean = 0
    } else {
      const a = 1 - Math.pow(1 - FOLLOW, dt / 16.7)
      const nx = pos.x + (pointer.x - pos.x) * a
      const vx = (nx - pos.x) / dt
      pos.x = nx
      pos.y += (pointer.y - pos.y) * a
      const want = Math.max(-LEAN_MAX, Math.min(LEAN_MAX, LEAN + vx * 5))
      lean += (want - lean) * (1 - Math.pow(1 - SWAY, dt / 16.7))
    }
    place()
    scroll(dt)
    raf = requestAnimationFrame(frame)
  }

  function place() {
    if (el.value)
      el.value.style.transform = `translate3d(${pos.x - grab.x}px, ${pos.y - grab.y}px, 0) rotate(${lean}deg)`
  }

  /** Scrolls the Board while the card is held near one of its edges. */
  function scroll(dt: number) {
    const sc = scroller()
    if (!sc) return
    const r = sc.getBoundingClientRect()
    const { x, y } = pointer
    const near = x > r.left - 40 && x < r.right + 40 && y > r.top - 40 && y < r.bottom + 40
    const ramp = (f: number) => SPEED * Math.min(1, Math.max(0, f)) ** 2
    let vx = 0
    let vy = 0
    if (near) {
      if (x < r.left + EDGE) vx = -ramp((r.left + EDGE - x) / EDGE)
      else if (x > r.right - EDGE) vx = ramp((x - (r.right - EDGE)) / EDGE)
      if (y < r.top + EDGE_TOP) vy = -ramp((r.top + EDGE_TOP - y) / EDGE_TOP)
      else if (y > r.bottom - EDGE) vy = ramp((y - (r.bottom - EDGE)) / EDGE)
    }
    // Only an edge the Board can still scroll toward counts.
    const canX =
      vx < 0 ? sc.scrollLeft > 0 : vx > 0 && sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 1
    const canY =
      vy < 0 ? sc.scrollTop > 0 : vy > 0 && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1
    if (canX) sc.scrollLeft += vx * dt
    if (canY) sc.scrollTop += vy * dt
    edge.value = canX ? (vx < 0 ? 'left' : 'right') : canY ? (vy < 0 ? 'top' : 'bottom') : null
  }

  function halt() {
    cancelAnimationFrame(raf)
    raf = 0
    listen(false)
    edge.value = null
  }

  /**
   * Lets the card go: it flies to `to` (its place, or home) and fades as it arrives, while the
   * card itself shows there. With nowhere to go (it was dropped outside the Board) it shrinks
   * away where it is.
   */
  async function release(to: DOMRect | null): Promise<void> {
    halt()
    const card = el.value
    if (!card || !active.value) {
      active.value = false
      return
    }
    const from = card.style.transform
    const still = stillMotion()
    const there = to
      ? `translate3d(${to.left}px, ${to.top}px, 0) rotate(0deg)`
      : `${from} scale(0.85)`
    const frames: Keyframe[] = still
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { transform: from, opacity: 1 },
          { transform: there, opacity: 1, offset: 0.7 },
          { transform: there, opacity: 0 },
        ]
    const css = getComputedStyle(document.documentElement)
    const ms = parseFloat(css.getPropertyValue('--dur-drawer')) || 280
    flying = card.animate(frames, {
      duration: still ? ms / 2 : ms,
      easing: css.getPropertyValue('--ease-out').trim() || 'ease-out',
      fill: 'forwards',
    })
    try {
      await flying.finished
    } catch {
      // Cancelled by a new drag.
      return
    }
    flying = null
    active.value = false
  }

  /** Ends at once, with no flight (the Board is leaving). */
  function stop() {
    halt()
    flying?.cancel()
    flying = null
    active.value = false
  }

  /** Where the pointer last was. */
  const at = () => ({ x: pointer.x, y: pointer.y })

  onBeforeUnmount(stop)

  return { active, el, edge, start, release, stop, at, place }
}
