/**
 * Whether the writer is in the chat (the Ask Shiro panel or the corner's answers): ⌘+ ⌘− and the
 * text card's shortcut then set the chat's text, not the page's. The chat marks itself `data-text-place`.
 */
export function inChat(): boolean {
  const el = typeof document === 'undefined' ? null : document.activeElement
  return !!el?.closest('[data-text-place="chat"]')
}
