/**
 * Keeps a brand drawing's own animation (SVG SMIL, in BrandArt) from working when nobody sees it.
 * An SVG animation asks the browser for every frame of the screen, sixty or a hundred and twenty a
 * second, for as long as it runs, even where it holds still: the heron on Home's New project card
 * stands motionless for nearly six seconds of each eight, and kept Home redrawing all the while.
 *
 * So the drawing's clock stops when it is off screen, the tab is hidden or the window is behind
 * another, and, when every one of its animations holds its first picture for a while at the start
 * of each round, the clock rests through that hold and runs only for the part that moves. What is
 * seen is the same: the drawing shows the same picture at the same moment of its round.
 */

/** The still opening of a looping drawing, in seconds, and its round: or null when it has none. */
export function holdOf(svg: SVGSVGElement): { hold: number; round: number } | null {
  const all = [...svg.querySelectorAll('animate, animateTransform, animateMotion, set')]
  if (!all.length) return null
  let hold = Infinity
  let round = 0
  for (const a of all) {
    if (a.getAttribute('repeatCount') !== 'indefinite') return null
    const begin = a.getAttribute('begin') ?? '0s'
    if (begin !== '0s' && begin !== '0') return null
    const dur = seconds(a.getAttribute('dur'))
    if (!dur || (round && Math.abs(dur - round) > 1e-6)) return null
    round = dur
    const values = (a.getAttribute('values') ?? '').split(';').map((v) => v.trim())
    const times = (a.getAttribute('keyTimes') ?? '').split(';').map(Number)
    if (values.length < 2 || times.length !== values.length) return null
    // How long it keeps its first picture: up to the first key that differs from it.
    let k = 1
    while (k < values.length && values[k] === values[0]) k++
    // The first picture again at the end: a round's end is its start.
    if (values[values.length - 1] !== values[0]) return null
    hold = Math.min(hold, (times[k - 1] ?? 0) * dur)
  }
  return hold > 0.5 && hold < round ? { hold, round } : null
}

function seconds(v: string | null): number {
  if (!v) return 0
  const n = parseFloat(v)
  if (!Number.isFinite(n)) return 0
  return v.trim().endsWith('ms') ? n / 1000 : n
}

/** Runs the drawing's animation only while it is seen and, if it has one, not through its hold. */
export function watchArt(host: HTMLElement): () => void {
  const svg = host.querySelector('svg')
  if (!svg || typeof svg.pauseAnimations !== 'function') return () => {}
  const loop = holdOf(svg)
  if (!loop && !svg.querySelector('animate, animateTransform, animateMotion, set')) return () => {}
  let seen = true
  let focused = document.hasFocus?.() ?? true
  let timer: ReturnType<typeof setTimeout> | undefined
  const shown = () => seen && focused && !document.hidden
  function rest() {
    clearTimeout(timer)
    timer = undefined
    svg!.pauseAnimations()
  }
  // One round: the first picture through the hold, then the clock runs from the hold's end to the
  // round's end (the first picture again), and so on.
  function still() {
    if (!loop) return
    svg!.pauseAnimations()
    svg!.setCurrentTime(0)
    timer = setTimeout(move, loop.hold * 1000)
  }
  function move() {
    if (!loop) return
    svg!.setCurrentTime(loop.hold)
    svg!.unpauseAnimations()
    timer = setTimeout(still, (loop.round - loop.hold) * 1000)
  }
  function update() {
    if (!shown()) return rest()
    if (timer !== undefined) return
    if (loop) still()
    else svg!.unpauseAnimations()
  }
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          seen = entries.some((e) => e.isIntersecting)
          update()
        })
      : null
  io?.observe(host)
  const onFocus = () => {
    focused = true
    update()
  }
  const onBlur = () => {
    focused = false
    update()
  }
  globalThis.addEventListener('focus', onFocus)
  globalThis.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', update)
  update()
  return () => {
    rest()
    io?.disconnect()
    globalThis.removeEventListener('focus', onFocus)
    globalThis.removeEventListener('blur', onBlur)
    document.removeEventListener('visibilitychange', update)
  }
}
