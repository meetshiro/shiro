// Menus, popovers and dialogs play a close animation (docs/design, "Motion"), so for a moment a
// surface that has closed is still on the screen. Two rules keep that moment harmless:
//
// - A surface on its way out is inert: it takes no key, no click and no focus, and screen readers
//   no longer find it. A key pressed as it fades (Cmd+K again) goes to the app, not to the field
//   that was in it.
// - reka hands focus back to the surface's opener when the animation ends, not at once. By then
//   the writer may already be somewhere else: a menu's Rename has focused its field, the palette's
//   Find and replace has focused Find. Focus that has moved on stays where it is. Focus left on
//   nothing, or inside something else that is closing (a submenu), still goes back to the opener.

const UNMOUNT = 'focusScope.autoFocusOnUnmount'
const SURFACE =
  ':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .shiro-overlay)'

function onUnmountAutoFocus(e: Event) {
  const closing = e.target
  const now = document.activeElement
  if (!(closing instanceof Element) || !(now instanceof HTMLElement)) return
  if (now === document.body || closing.contains(now)) return
  if (now.closest('[data-state="closed"], [data-focus-scope-unmounting]')) return
  e.preventDefault()
}

function settle(el: Element) {
  if (!(el instanceof HTMLElement) || !el.matches(SURFACE)) return
  // Only reka's own surfaces, which leave through their close animation.
  if (!el.closest('[data-reka-popper-content-wrapper], [data-dismissable-layer], .shiro-overlay'))
    return
  if (el.dataset.state === 'closed') el.inert = true
  else if (el.inert) el.inert = false
}

/**
 * For a surface opened from a button that is not its trigger (an anchored popover): gives focus
 * back to that button as the surface closes, as reka does for a trigger, and follows the same rule.
 * When focus has moved on, to another card opened as this one fades, it stays there.
 * `@close-auto-focus="(e: Event) => returnFocusTo(e, button)"`
 */
export function returnFocusTo(e: Event, to: HTMLElement | null | undefined) {
  // `onUnmountAutoFocus` has already looked, on the way down, and cancelled the event if focus
  // moved on.
  const movedOn = e.defaultPrevented
  e.preventDefault()
  if (!movedOn) to?.focus()
}

let installed = false
/** Once per window. */
export function keepFocusThatMovedOn() {
  if (installed || typeof document === 'undefined') return
  installed = true
  // The event does not bubble, so it is caught on the way down.
  document.addEventListener(UNMOUNT, onUnmountAutoFocus, true)
  if (typeof MutationObserver === 'undefined') return
  new MutationObserver((records) => {
    for (const r of records) settle(r.target as Element)
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'] })
}
