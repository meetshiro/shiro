/**
 * A one-line title field longer than its line: rather than crop a letter in half at the edge, the
 * words fade out there, as the sheet's text does at its top and bottom (WriteLens `.ms`). At rest
 * the title shows its start and fades at its end, its whole name on hover; while it's edited, the
 * field scrolls with the caret and each side fades only while words hide past it. The look is in
 * base.css (`.title-fade`).
 */
export function titleFade(input: HTMLInputElement): {
  /** The title was set from outside (another scene, a rename elsewhere): measure it again. */
  refresh: () => void
  stop: () => void
} {
  input.classList.add('title-fade')
  const set = (name: string, on: boolean) => {
    if (on) input.setAttribute(name, '')
    else input.removeAttribute(name)
  }
  const measure = () => {
    const over = input.scrollWidth - input.clientWidth > 1
    const editing = document.activeElement === input
    // At rest the title reads from its start, wherever the caret left it.
    if (!editing && input.scrollLeft) input.scrollLeft = 0
    const left = input.scrollLeft
    set('data-fade-start', over && editing && left > 1)
    set('data-fade-end', over && left + input.clientWidth < input.scrollWidth - 1)
    // The whole name on hover, only when some of it is out of sight.
    if (over && !editing) input.title = input.value || input.placeholder
    else input.removeAttribute('title')
  }
  // The caret scrolls the field after the key: measure once it has.
  const soon = () => requestAnimationFrame(measure)
  const events = ['input', 'scroll', 'focus', 'blur', 'keyup', 'select', 'pointerup'] as const
  for (const e of events) input.addEventListener(e, soon)
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(soon)
  resize?.observe(input)
  // Fonts load late and change the title's width.
  document.fonts?.ready.then(soon, () => {})
  soon()
  return {
    refresh: soon,
    stop: () => {
      for (const e of events) input.removeEventListener(e, soon)
      resize?.disconnect()
    },
  }
}
