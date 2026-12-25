import { usePreferredReducedMotion } from '@vueuse/core'
import { onMounted, ref } from 'vue'
import { isNavigationFailure } from 'vue-router'

// Opening a book from Home (docs/design, "Motion"): the cover swings open on its spine while a few
// pages riffle past (ProjectCover's `opening`), then the open page leaves the shelf and grows into
// Write's sheet. Home fades to the desk under the flying page, Write is shown behind it, and the
// page settles on the real sheet before it fades into it. Back on Home, the book that was opened
// shuts on the shelf (`closing`). With reduced motion, the book opens at once.

/** The book last opened from Home, until it has shut again there. */
const shut = ref<string | null>(null)
/** The book being opened right now. */
const opening = ref<string | null>(null)

const OPEN = 480
const VEIL = 220
const FLIGHT = 380
const SETTLE = 200
/** The longest the page waits on Write in flight: a slow phone network must not hold it there. */
const PATIENCE = 2500
/**
 * The longest the desk stays over Home once the page has given up waiting: past it, Write is not
 * coming (the network is gone) and Home shows again rather than an empty desk.
 */
const LONGEST = 15000

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

function place(el: HTMLElement, from: DOMRect, to: DOMRect) {
  const sx = from.width / to.width
  const sy = from.height / to.height
  el.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`
  // Keep the corners round while it is small: the radius is scaled with the box.
  el.style.borderRadius = `${2 / sx}px ${5 / sx}px ${5 / sx}px ${2 / sx}px / ${2 / sy}px ${5 / sy}px ${5 / sy}px ${2 / sy}px`
}
function box(el: HTMLElement, r: DOMRect) {
  Object.assign(el.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  })
}
/** Where Write's sheet will be, until it is there to measure: right of the rail, inside the desk. */
function guess() {
  const css = getComputedStyle(document.documentElement)
  const w = window.innerWidth
  const h = window.innerHeight
  // A phone has no rail: the sheet is the screen's width, under the row of lenses.
  if (window.matchMedia?.('(max-width: 699px)').matches) return new DOMRect(0, 56, w, h - 56)
  const rail = parseFloat(css.getPropertyValue('--rail-width')) || 68
  const gap = parseFloat(css.getPropertyValue('--desk-gap')) || 12
  return new DOMRect(6 + rail, gap, Math.max(200, w - 6 - rail - gap), Math.max(200, h - 2 * gap))
}
/**
 * The page in flight keeps the same margin on both sides: the rail's room on the left is matched on
 * the right, so the page is centred on the desk. It widens to the real sheet as it fades into it.
 */
function centred(r: DOMRect) {
  const w = window.innerWidth
  return new DOMRect(r.left, r.top, Math.max(200, w - 2 * r.left), r.height)
}
async function sheet(): Promise<DOMRect | null> {
  const end = performance.now() + 1200
  while (performance.now() < end) {
    const write = document.querySelector<HTMLElement>('.write')
    const el = write?.closest<HTMLElement>('section.sheet') ?? write
    const r = el?.getBoundingClientRect()
    if (r && r.width > 40 && r.height > 40) return r
    await frame()
  }
  return null
}

async function fly(page: HTMLElement, go: () => unknown) {
  const from = page.getBoundingClientRect()
  const veil = document.createElement('div')
  const sheetEl = document.createElement('div')
  veil.className = 'book-open-veil'
  sheetEl.className = 'book-open-page'
  sheetEl.innerHTML = '<i></i><i></i><i></i><i></i>'
  Object.assign(veil.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '900',
    background: 'var(--desk)',
    opacity: '0',
    transition: `opacity ${VEIL}ms ease-out`,
    pointerEvents: 'none',
  })
  const to = centred(guess())
  box(sheetEl, to)
  place(sheetEl, from, to)
  document.body.append(veil, sheetEl)
  sheetEl.getBoundingClientRect()
  sheetEl.style.transition = `transform ${FLIGHT}ms cubic-bezier(0.2, 0.75, 0.1, 1), border-radius ${FLIGHT}ms`
  sheetEl.style.transform = 'none'
  sheetEl.style.borderRadius = '14px'
  veil.style.opacity = '1'
  const landed = wait(FLIGHT)
  let real: DOMRect | null = null
  try {
    // Home has faded under the page: Write takes its place behind it.
    await wait(VEIL)
    // Write may take a while to arrive (its code fetched over a slow network, a book read from a
    // phone's): the page does not wait past its patience, so it is not left frozen mid-air.
    // `went` is true once Write is the page behind the desk, false if the way there was refused.
    const went = Promise.resolve(go()).then(
      (r) => !isNavigationFailure(r),
      () => false,
    )
    const arrived = await Promise.race([went, wait(PATIENCE).then(() => null)])
    if (arrived) real = await sheet()
    else if (arrived === null) {
      // Still on its way: the page fades, but the desk stays over Home until Write is there. Lifted
      // now, it showed Home again for a moment before the book (the flash between the two).
      await landed
      sheetEl.style.transition = `opacity ${SETTLE}ms ease-out`
      sheetEl.style.opacity = '0'
      // Once there, the desk lifts off Write's own sheet, not off a page still being drawn.
      if (await Promise.race([went, wait(LONGEST).then(() => false)])) await sheet()
    }
    await landed
    if (real) {
      // Settle centred over the real sheet, still clear of the edge on both sides.
      sheetEl.style.transition = `left ${SETTLE}ms, top ${SETTLE}ms, width ${SETTLE}ms, height ${SETTLE}ms`
      box(sheetEl, centred(real))
      await wait(SETTLE)
    }
  } finally {
    // The page widens onto the real sheet as it fades into it, and the desk and rail show again.
    veil.style.transition = `opacity ${SETTLE}ms ease-out`
    sheetEl.style.transition = `left ${SETTLE}ms, top ${SETTLE}ms, width ${SETTLE}ms, height ${SETTLE}ms, opacity ${SETTLE}ms ease-out`
    if (real) box(sheetEl, real)
    veil.style.opacity = sheetEl.style.opacity = '0'
    await wait(SETTLE)
    veil.remove()
    sheetEl.remove()
  }
}

export function useBookOpen() {
  const motion = usePreferredReducedMotion()
  /**
   * Opens a book: `el` holds its cover (ProjectCover), `go` shows Write. Calls while a book is
   * opening are ignored, so a double-click opens it once.
   */
  async function open(id: string, el: HTMLElement | null | undefined, go: () => unknown) {
    if (opening.value) return
    shut.value = id
    const page = el?.querySelector<HTMLElement>('[data-cover-page]')
    if (motion.value === 'reduce' || !page) return go()
    opening.value = id
    try {
      await wait(OPEN)
      await fly(page, go)
    } finally {
      opening.value = null
    }
  }
  /**
   * The book coming back to the shelf, for one moment after Home mounts, so it shuts there. Both the
   * hero card and the shelf may show it; each asks once when it mounts.
   */
  const back = ref<string | null>(null)
  onMounted(() => {
    if (!shut.value || motion.value === 'reduce') return
    back.value = shut.value
    setTimeout(() => {
      back.value = null
      shut.value = null
    }, 500)
  })
  return { opening, open, back }
}
