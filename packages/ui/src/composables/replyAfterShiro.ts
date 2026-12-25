import { watch } from 'vue'
import { fieldOf } from './useStrayTyping'

/** One thread drawn twice (the comments list and the margin) opens one box, not both. */
let taken = false

/**
 * When Shiro's answer lands in a comment thread, the reply box opens with the caret in it, so the
 * writer can answer at once (2026-12-04). Only while nothing else is being typed in: a
 * writer who went back to the text, or into another comment, keeps their caret where it is.
 */
export function useReplyAfterShiro(
  answering: () => boolean,
  card: () => HTMLElement | null | undefined,
  open: () => unknown,
) {
  watch(answering, (now, was) => {
    if (!was || now) return
    const el = card()
    if (taken || !el?.isConnected || !el.getClientRects().length) return
    const typing = fieldOf(document.activeElement)
    if (typing && !el.contains(typing)) return
    taken = true
    setTimeout(() => (taken = false))
    void open()
  })
}
