import { stillMotion } from '../motion'
// A change to the whole screen that should cross-fade rather than cut (docs/design, "Motion"): the
// browser keeps a picture of the screen as it was, applies `update`, and fades the old picture
// into the new screen. Where the browser has no view transitions, with reduced motion, or in a
// hidden window, `update` simply runs.
//
// The update runs a frame later than a plain assignment would, once the old screen is captured,
// so use this only where nothing reads the DOM right after the change (the theme, not a panel
// whose field is focused next). `kind` names the change on the root while it runs
// (`data-view-change`), so the stylesheet can time each kind (base.css).

type Doc = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void> }
}

export function crossFade(update: () => void, kind: string): void {
  const doc = typeof document === 'undefined' ? null : (document as Doc)
  const still = typeof window !== 'undefined' && stillMotion()
  if (!doc?.startViewTransition || still || doc.visibilityState !== 'visible') return update()
  const root = doc.documentElement
  root.dataset.viewChange = kind
  try {
    const t = doc.startViewTransition(update)
    void t.finished.finally(() => {
      if (root.dataset.viewChange === kind) delete root.dataset.viewChange
    })
  } catch {
    delete root.dataset.viewChange
    update()
  }
}

/**
 * One scene taking another's place on a phone, like a page turned (pick A, 2026-11-21): the text
 * on screen slides a little toward the arrow tapped and fades, the next comes in from the other
 * side; back reverses it. Only the scene's sheet moves (base.css, `scene-turn`), the header and
 * the steps stay. With reduced motion the pages only fade, briefly; Shiro's own Reduce motion
 * stills them. `update` shows the new scene; the browser holds the old picture until it settles.
 */
export function turnPage(update: () => Promise<void> | void, way: 'next' | 'prev'): void {
  const doc = typeof document === 'undefined' ? null : (document as Doc)
  if (!doc?.startViewTransition || doc.visibilityState !== 'visible') return void update()
  const root = doc.documentElement
  root.dataset.viewChange = 'scene-turn'
  root.dataset.turn = way
  const done = () => {
    if (root.dataset.viewChange !== 'scene-turn') return
    delete root.dataset.viewChange
    delete root.dataset.turn
  }
  try {
    void doc.startViewTransition(update).finished.finally(done)
  } catch {
    done()
    void update()
  }
}
