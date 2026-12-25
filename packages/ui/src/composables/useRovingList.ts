import { onBeforeUnmount, onMounted, type Ref } from 'vue'

// One tab stop for a side list. Tab lands on the open row, the arrows, Home and End move along the
// rows, and Right and Left open and close a row that folds. A row's menu stays reachable: Tab goes
// from the row to its own menu. Rows come and go as folders fold, so this follows the list's DOM
// rather than each list keeping its own count of what shows.
export function useRovingList(root: Ref<HTMLElement | undefined>, selector = '.nav-row, .fold') {
  const shown = () =>
    [...(root.value?.querySelectorAll<HTMLElement>(selector) ?? [])].filter(
      (el) => el.offsetParent !== null,
    )

  function sync() {
    const box = root.value
    if (!box) return
    const rows = shown()
    const active = document.activeElement
    const fromMenu = active?.matches('.more')
      ? active.parentElement?.querySelector<HTMLElement>(selector)
      : undefined
    const stop =
      fromMenu ??
      rows.find((el) => el === active) ??
      rows.find((el) => el.matches('[aria-current="page"], [aria-pressed="true"]')) ??
      rows[0]
    for (const el of box.querySelectorAll<HTMLElement>(selector)) el.tabIndex = el === stop ? 0 : -1
    for (const el of box.querySelectorAll<HTMLElement>('.more'))
      el.tabIndex = stop && el.parentElement?.contains(stop) ? 0 : -1
    for (const el of box.querySelectorAll<HTMLElement>('.twist')) el.tabIndex = -1
  }

  function onKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const here = e.target
    if (!(here instanceof HTMLElement) || !here.matches(selector)) return
    const rows = shown()
    const i = rows.indexOf(here)
    let next: HTMLElement | undefined
    if (e.key === 'ArrowDown') next = rows[i + 1]
    else if (e.key === 'ArrowUp') next = rows[i - 1]
    else if (e.key === 'Home') next = rows[0]
    else if (e.key === 'End') next = rows[rows.length - 1]
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const folds = here.matches('[aria-expanded]')
        ? here
        : here.parentElement?.querySelector<HTMLElement>('.twist')
      if (!folds) return
      const open = folds.getAttribute('aria-expanded') === 'true'
      if (open === (e.key === 'ArrowLeft')) folds.click()
      e.preventDefault()
      return
    } else return
    e.preventDefault()
    next?.focus()
  }

  let watcher: MutationObserver | undefined
  onMounted(() => {
    const box = root.value
    if (!box) return
    sync()
    box.addEventListener('keydown', onKey)
    box.addEventListener('focusin', sync)
    watcher = new MutationObserver(sync)
    watcher.observe(box, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current', 'aria-pressed'],
    })
  })
  onBeforeUnmount(() => {
    watcher?.disconnect()
    root.value?.removeEventListener('keydown', onKey)
    root.value?.removeEventListener('focusin', sync)
  })
}
