import { computed, ref, watch } from 'vue'
import { useCommentsStore } from '../stores/comments'
import { useWorkspaceStore } from '../stores/workspace'

/** The two pages of Publish's Readers group that count what is new. */
export type ReaderPage = 'feedback' | 'copies'
type Seen = Record<ReaderPage, number>

const PREFIX = 'shiro.readerNews'

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
function read(project: string | null): Seen | null {
  if (!project) return null
  try {
    const raw = storage()?.getItem(`${PREFIX}:${project}`)
    const v = raw ? (JSON.parse(raw) as Partial<Seen>) : null
    return v && typeof v.feedback === 'number' && typeof v.copies === 'number'
      ? { feedback: v.feedback, copies: v.copies }
      : null
  } catch {
    return null
  }
}
function write(project: string | null, seen: Seen) {
  if (!project) return
  try {
    storage()?.setItem(`${PREFIX}:${project}`, JSON.stringify(seen))
  } catch {
    // Storage refused: the count shows again next time, nothing is lost.
  }
}

/**
 * What readers sent since the writer last looked, for the Readers group in Publish: comments on
 * reviews and beta reads (Feedback), downloads of copies (Copies to give). The totals come from the
 * links Shiro Cloud lists; what was seen is kept on this device, per book. A book seen for the first
 * time starts with nothing new, so old comments do not show as news.
 */
export function useReaderNews() {
  const comments = useCommentsStore()
  const workspace = useWorkspaceStore()
  const seen = ref<Seen | null>(read(workspace.currentId))
  watch(
    () => workspace.currentId,
    (id) => (seen.value = read(id)),
  )
  const totals = computed<Seen>(() => {
    const t: Seen = { feedback: 0, copies: 0 }
    for (const l of comments.links) {
      if (l.project !== workspace.currentId) continue
      if (l.kind === 'copy') t.copies += l.downloads ?? 0
      else t.feedback += l.comments ?? 0
    }
    return t
  })
  // First links of a book: what is there already counts as seen.
  watch(
    totals,
    (t) => {
      if (seen.value || (!t.feedback && !t.copies && !comments.links.length)) return
      seen.value = { ...t }
      write(workspace.currentId, seen.value)
    },
    { immediate: true },
  )
  const news = computed<Seen>(() => {
    const s = seen.value ?? totals.value
    return {
      feedback: Math.max(0, totals.value.feedback - s.feedback),
      copies: Math.max(0, totals.value.copies - s.copies),
    }
  })
  /** The writer is on the page: what it holds now is seen. */
  function markSeen(page: ReaderPage) {
    const s = seen.value ?? { ...totals.value }
    if (s[page] === totals.value[page] && seen.value) return
    seen.value = { ...s, [page]: totals.value[page] }
    write(workspace.currentId, seen.value)
  }
  return { news, markSeen, totals }
}
