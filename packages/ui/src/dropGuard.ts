/**
 * Keeps a dropped file from replacing the app.
 *
 * A webview (and a browser tab) opens a file dropped anywhere nobody claimed it: an image fills
 * the window with no way back. Every real drop target (the chat, the World, the cover tile...)
 * calls preventDefault on its own dragover and drop, so these listeners, on the window and in
 * the bubble phase, only act when no target did.
 *
 * - Over the page, a file or a link is refused: the cursor shows "no" and the drop goes nowhere.
 * - Over text (the editor, a field), the drag is left to it, so images still drop into a scene
 *   and links into a field; a file the text did not take is still kept from opening.
 * - A plain text drag is never touched.
 */
export function guardStrayDrops(target: Window = window): () => void {
  const kinds = (e: DragEvent) => Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>)
  const editable = (node: EventTarget | null) =>
    node instanceof Element &&
    !!node.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')
  const over = (e: DragEvent) => {
    if (e.defaultPrevented || editable(e.target)) return
    const types = kinds(e)
    if (!types.includes('Files') && !types.includes('text/uri-list')) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
  }
  const drop = (e: DragEvent) => {
    if (e.defaultPrevented) return
    const types = kinds(e)
    if (types.includes('Files') || (types.includes('text/uri-list') && !editable(e.target)))
      e.preventDefault()
  }
  target.addEventListener('dragover', over)
  target.addEventListener('drop', drop)
  return () => {
    target.removeEventListener('dragover', over)
    target.removeEventListener('drop', drop)
  }
}
