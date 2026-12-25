import { stillMotion } from '../../motion'

// How a part of the scene panel (Comments, Prose, Notes…) opens over the panel's page and closes
// back to it. Opening, the row pressed grows into the sheet: its tinted block widens and rises to
// fill the panel while its name flies up to become the sheet's title. Closing runs it backwards,
// the sheet folding down into the very row it came from, which then holds a soft wash so the eye
// lands there. Once the sheet is there its content cascades in, top to bottom, with each part's
// own touch (comment quote rules draw down, the authorship bar fills). Switching parts slides the
// content in the list's order: a part further down comes up from below. With reduced motion every
// one of these is a short cross-fade.

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
const EASE_IN_OUT = 'cubic-bezier(0.4, 0, 0.2, 1)'
const OPEN_MS = 420
const CLOSE_MS = 300
const FADE_MS = 120

/** Where the row pressed sat when the page left: the start of the sheet's growth. */
export interface RowShot {
  row: DOMRect
  name: DOMRect | null
  bg: string
}

/** The row and its name, measured before the page goes. */
export function shootRow(row: HTMLElement | null | undefined): RowShot | null {
  if (!row) return null
  const list = row.closest<HTMLElement>('.parts') ?? row
  return {
    row: row.getBoundingClientRect(),
    name: row.querySelector<HTMLElement>('.part-name')?.getBoundingClientRect() ?? null,
    bg: getComputedStyle(list).backgroundColor,
  }
}

/** Holds a leaving sheet where it is, out of the flow, so the one coming in lays out as if it were gone. */
export function freeze(el: HTMLElement, z: number) {
  // A leaving sheet is a picture of what was there: no one can reach into it, nor find it.
  el.inert = true
  el.setAttribute('aria-hidden', 'true')
  for (const x of [el, ...el.querySelectorAll('[data-testid]')]) x.removeAttribute('data-testid')
  const parent = el.offsetParent as HTMLElement | null
  const r = el.getBoundingClientRect()
  const p = parent?.getBoundingClientRect() ?? { top: 0, left: 0 }
  Object.assign(el.style, {
    position: 'absolute',
    top: `${r.top - p.top}px`,
    left: `${r.left - p.left}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    zIndex: String(z),
    pointerEvents: 'none',
  })
}

const play = (el: Element, frames: Keyframe[], o: KeyframeAnimationOptions) =>
  el.animate(frames, { fill: 'both', ...o }).finished.catch(() => undefined)

/** The inset that clips `box` down to `to`, as a clip-path. */
function insetTo(box: DOMRect, to: DOMRect, radius: string) {
  const top = to.top - box.top
  const left = to.left - box.left
  const right = box.right - to.right
  const bottom = box.bottom - to.bottom
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius})`
}

/** The move that takes the sheet's title onto the row's name (and back). */
function titleShift(title: Element | null, name: DOMRect | null) {
  if (!title || !name) return null
  const t = title.getBoundingClientRect()
  const scale = t.height ? Math.min(1.2, Math.max(0.7, name.height / t.height)) : 1
  return `translate(${name.left - t.left}px, ${name.top - t.top}px) scale(${scale})`
}

/** The sheet grows out of the row; resolves once it has landed. */
export async function growFromRow(sheet: HTMLElement, shot: RowShot | null) {
  if (stillMotion()) return play(sheet, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS })
  if (!shot) {
    // Opened from elsewhere (⌘K, a menu): no row on screen, so the sheet only rises.
    return play(
      sheet,
      [
        { opacity: 0, transform: 'translateY(14px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 260,
        easing: EASE,
      },
    )
  }
  const box = sheet.getBoundingClientRect()
  const sheetBg = getComputedStyle(sheet).backgroundColor
  const radius = getComputedStyle(sheet).borderTopLeftRadius || '12px'
  const title = sheet.querySelector('.switcher-name')
  const shift = titleShift(title, shot.name)
  if (title && shift)
    play(title, [{ transform: shift }, { transform: 'none' }], {
      duration: OPEN_MS,
      easing: EASE,
      fill: 'backwards',
    })
  const back = sheet.querySelector('.part-back')
  if (back)
    play(
      back,
      [
        { opacity: 0, transform: 'translateX(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 240,
        delay: OPEN_MS * 0.55,
        easing: EASE,
        fill: 'backwards',
      },
    )
  await play(
    sheet,
    [
      { clipPath: insetTo(box, shot.row, '8px'), backgroundColor: shot.bg, boxShadow: 'none' },
      {
        clipPath: `inset(0px 0px 0px 0px round ${radius} ${radius} 0px 0px)`,
        backgroundColor: sheetBg,
      },
    ],
    { duration: OPEN_MS, easing: EASE, fill: 'backwards' },
  )
}

/** When the content should start arriving, after the sheet starts to grow. */
export const ARRIVE_AFTER = OPEN_MS * 0.55

/** The sheet folds back into its row; resolves once it is there. */
export async function foldIntoRow(sheet: HTMLElement, row: HTMLElement | null) {
  if (stillMotion() || !row) {
    return play(sheet, [{ opacity: 1 }, { opacity: 0 }], {
      duration: stillMotion() ? FADE_MS : 180,
      easing: 'ease-in',
    })
  }
  const shot = shootRow(row)!
  const box = sheet.getBoundingClientRect()
  const sheetBg = getComputedStyle(sheet).backgroundColor
  const radius = getComputedStyle(sheet).borderTopLeftRadius || '12px'
  const body = sheet.querySelector('.body')
  if (body) play(body, [{ opacity: 1 }, { opacity: 0 }], { duration: 90 })
  const back = sheet.querySelector('.part-back')
  if (back) play(back, [{ opacity: 1 }, { opacity: 0 }], { duration: 90 })
  const title = sheet.querySelector('.switcher-name')
  const shift = titleShift(title, shot.name)
  const chevron = sheet.querySelector('.switcher > svg')
  if (chevron) play(chevron, [{ opacity: 1 }, { opacity: 0 }], { duration: 90 })
  if (title && shift)
    play(title, [{ transform: 'none' }, { transform: shift }], {
      duration: CLOSE_MS,
      easing: EASE_IN_OUT,
    })
  await play(
    sheet,
    [
      {
        clipPath: `inset(0px 0px 0px 0px round ${radius} ${radius} 0px 0px)`,
        backgroundColor: sheetBg,
      },
      { clipPath: insetTo(box, shot.row, '8px'), backgroundColor: shot.bg, boxShadow: 'none' },
    ],
    { duration: CLOSE_MS, easing: EASE_IN_OUT },
  )
}

/** The row the sheet folded into holds a soft wash for a moment. */
export function greet(row: HTMLElement | null) {
  if (!row || stillMotion()) return
  row.classList.remove('came-back')
  void row.offsetWidth
  row.classList.add('came-back')
  row.addEventListener('animationend', () => row.classList.remove('came-back'), { once: true })
}

/** The blocks of a part's content, top to bottom: the panel's own children when it is one panel. */
function blocks(body: HTMLElement): HTMLElement[] {
  let kids = [...body.children] as HTMLElement[]
  while (kids.length === 1 && kids[0]!.children.length > 1)
    kids = [...kids[0]!.children] as HTMLElement[]
  const bottom = body.getBoundingClientRect().bottom
  return kids.filter((k) => k.getBoundingClientRect().top < bottom).slice(0, 8)
}

/** Each part's own touch as it arrives: quote rules draw down, the authorship bar fills. */
function flourish(body: HTMLElement, delay: number) {
  body.querySelectorAll('.quote').forEach((q, i) => {
    if (i > 5) return
    play(q, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], {
      duration: 360,
      delay: delay + 80 + i * 70,
      easing: EASE,
      fill: 'backwards',
    })
  })
  body.querySelectorAll<HTMLElement>('.au-panel .bar').forEach((bar) =>
    play(bar, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], {
      duration: 480,
      delay: delay + 100,
      easing: EASE,
      fill: 'backwards',
    }),
  )
}

/** The content cascades in: each block rises into place, 40 ms after the one above. */
export function cascade(body: HTMLElement | null, delay = 0) {
  if (!body) return
  if (stillMotion()) {
    play(body, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, delay, fill: 'backwards' })
    return
  }
  blocks(body).forEach((b, i) =>
    play(
      b,
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 260,
        delay: delay + i * 40,
        easing: EASE,
        fill: 'backwards',
      },
    ),
  )
  flourish(body, delay)
}

/** Another part comes in from the side of the list it sits on: below (1) or above (-1). */
export function slideIn(body: HTMLElement | null, dir: 1 | -1) {
  if (!body) return
  if (stillMotion()) {
    play(body, [{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, fill: 'backwards' })
    return
  }
  play(
    body,
    [
      { opacity: 0, transform: `translateY(${28 * dir}px)` },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration: 280,
      easing: EASE,
      fill: 'backwards',
    },
  )
  flourish(body, 0)
}
