import { onBeforeUnmount, watch, type Ref, type WatchSource } from 'vue'
import { stillMotion } from '../../motion'

// While the drawer beside the text slides in or out, the text keeps one width: the narrower of where
// it starts and where it ends. Its lines wrap once, as the drawer starts to open or once it has
// closed, rather than on every frame of the slide, with the lines below jumping each time. Its left
// edge glides from where it was to where it will rest, with the drawer, so the lines' starts move in
// one motion: they neither hop as the width changes nor when it is let go.
// Where the text ends is not known until the slide has begun (the drawer, the outline and the margins
// all move together), so the first frame of the drawer's slide is played to its end out of sight, the
// text measured there, and the frame put back, all before anything is painted.

interface Shape {
  width: number
  left: number
}

const shapeOf = (c: HTMLElement): Shape => {
  const s = getComputedStyle(c)
  return { width: parseFloat(s.width), left: parseFloat(s.marginLeft) }
}

/** The CSS transitions running now, which the slide is made of. */
function runningTransitions(): Animation[] {
  return (document.getAnimations?.() ?? []).filter(
    (a) =>
      'transitionProperty' in a &&
      a.playState === 'running' &&
      Number.isFinite(Number(a.effect?.getComputedTiming().endTime)),
  )
}

/** Each column's shape once every running transition has ended, and nothing holds it. */
function shapesAtEnd(cols: HTMLElement[]): Shape[] {
  const runs = runningTransitions()
  const was = runs.map((a) => a.currentTime)
  for (const a of runs) a.currentTime = Number(a.effect!.getComputedTiming().endTime)
  const held = cols.map((c) => c.style.cssText)
  for (const c of cols) {
    c.style.width = ''
    c.style.marginLeft = ''
  }
  const ends = cols.map(shapeOf)
  cols.forEach((c, i) => (c.style.cssText = held[i]!))
  runs.forEach((a, i) => (a.currentTime = was[i]!))
  return ends
}

/**
 * Holds the shape of the text's columns (`.column` in `root`) while the drawer slides, from the
 * moment `when` changes until the drawer's slide ends; only while `beside` says the drawer slides
 * beside this text.
 */
export function useSteadyColumn(
  root: Ref<HTMLElement | null | undefined>,
  when: WatchSource,
  beside: () => boolean,
) {
  let release = () => {}

  watch(
    when,
    () => {
      release()
      const cols = Array.from(root.value?.querySelectorAll<HTMLElement>('.column') ?? [])
      if (!cols.length || !beside() || stillMotion()) return
      // As the writer last saw it: the change has not reached the page yet.
      const starts = cols.map(shapeOf)
      cols.forEach((c, i) => {
        c.style.width = `${starts[i]!.width}px`
        c.style.marginLeft = `${starts[i]!.left}px`
      })
      const onRun = (e: Event) => {
        const drawer = e.target as HTMLElement
        if (
          !(e instanceof TransitionEvent) ||
          e.propertyName !== 'width' ||
          !drawer.classList?.contains('scene-drawer')
        )
          return
        const ends = shapesAtEnd(cols)
        const s = getComputedStyle(drawer)
        const glide = `margin-left ${s.transitionDuration} ${s.transitionTimingFunction}`
        cols.forEach((c, i) => {
          c.style.width = `${Math.min(starts[i]!.width, ends[i]!.width)}px`
          c.style.transition = glide
          c.style.marginLeft = `${ends[i]!.left}px`
        })
        // Let go as the slide ends. Closing, the drawer is taken away at its end before it says so,
        // which cancels its transition: that lets go too.
        const slide = drawer
          .getAnimations()
          .find((a) => 'transitionProperty' in a && a.transitionProperty === 'width')
        slide?.finished.then(letGo, letGo)
      }
      // However the slide goes, the text is let go: the drawer's slide is under half a second.
      const timer = setTimeout(() => letGo(), 800)
      document.addEventListener('transitionrun', onRun)
      // This hold's own: a slide that ends after the writer turned the drawer again lets go of
      // nothing but itself.
      let held = true
      function letGo() {
        if (!held) return
        held = false
        clearTimeout(timer)
        document.removeEventListener('transitionrun', onRun)
        for (const c of cols) {
          c.style.width = ''
          c.style.marginLeft = ''
          c.style.transition = ''
        }
      }
      release = letGo
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(() => release())
}
