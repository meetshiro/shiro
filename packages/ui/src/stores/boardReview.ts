import { defineStore } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore } from './notices'
import { useOutlineDraftStore, type DraftChapter, type KeepJournal } from './outlineDraft'
import { useSuggestedScenesStore } from './suggestedScenes'
import { useWorkspaceStore } from './workspace'

/** One suggestion waiting on the Board: a scene of a suggested chapter, or a suggested scene. */
export interface Waiting {
  /** The key its card carries (`data-waiting`). */
  key: string
  kind: 'draft' | 'gap'
  /** A draft scene's chapter. */
  chapter?: string
  title: string
}

/**
 * Keeping what Shiro suggests on the Board (docs/review): one scene (✓ on its card), one chapter
 * (Keep chapter in its head), or all of it (the review pill), each with Undo. A kept card turns
 * solid where it stood: the scenes just kept are lit for a moment (`kept`). The pill's arrows light
 * each suggestion in turn (`lit`). Uses the notices, so it is created inside a component.
 */
export const useBoardReviewStore = defineStore('boardReview', () => {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const draft = useOutlineDraftStore()
  const gaps = useSuggestedScenesStore()
  const notices = useNoticesStore()

  const lit = ref<string | null>(null)
  const kept = ref<string[]>([])
  const busy = ref(false)

  /** Everything waiting, in the Board's order: the book's own columns first, then Shiro's. */
  const items = computed<Waiting[]>(() => {
    const v = workspace.vault
    const order = new Map<string, number>()
    if (v) {
      let i = 0
      const walk = (n: { id: string; kind: string; children?: unknown[] }) => {
        order.set(n.id, i++)
        for (const c of (n.children ?? []) as (typeof n)[]) walk(c)
      }
      walk(v.manuscript as never)
    }
    const at = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER
    const g = gaps.list
      .map((s, i) => ({ s, i }))
      .sort((a, b) => at(a.s.after) - at(b.s.after) || a.i - b.i)
      .map(({ s }) => ({ key: s.key, kind: 'gap' as const, title: s.title }))
    const d = draft.chapters.flatMap((c) =>
      c.scenes.map((s) => ({ key: s.key, kind: 'draft' as const, chapter: c.key, title: s.title })),
    )
    return [...g, ...d]
  })
  const index = computed(() => {
    const i = items.value.findIndex((x) => x.key === lit.value)
    return i < 0 ? null : i
  })

  function card(key: string) {
    return document.querySelector<HTMLElement>(`[data-waiting="${CSS.escape(key)}"]`)
  }
  /** Lights the next or previous suggestion and brings it into view. */
  function step(dir: 1 | -1) {
    const list = items.value
    if (!list.length) return
    const i = index.value
    const next =
      i === null ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length
    lit.value = list[next]!.key
    void nextTick(() => {
      const el = card(lit.value!)
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
      el?.focus({ preventScroll: true })
    })
  }
  watch(items, (list) => {
    if (lit.value && !list.some((x) => x.key === lit.value)) lit.value = null
  })

  /** The kept scenes glow once where they landed. */
  function glow(ids: string[]) {
    kept.value = [...kept.value, ...ids]
    setTimeout(() => (kept.value = kept.value.filter((x) => !ids.includes(x))), 2200)
  }

  /**
   * Runs a keep: what was waiting and what it made are noted first, so the notice's Undo takes the
   * new scenes and chapters to the trash, names back what it renamed, and puts the cards back.
   */
  async function run(
    what: string,
    keep: (journal: KeepJournal) => Promise<string[]>,
  ): Promise<string[]> {
    if (busy.value) return []
    busy.value = true
    const back = {
      draft: draft.chapters as DraftChapter[],
      from: draft.from,
      gaps: [...gaps.list],
    }
    const journal: KeepJournal = { made: [], renamed: [] }
    let ids: string[]
    try {
      ids = await keep(journal)
    } finally {
      busy.value = false
    }
    if (!ids.length && !journal.made.length) return []
    glow(ids)
    notices.say({
      text: what,
      key: 'board-keep',
      action: { label: t('review.undo'), run: () => void undo(journal, back) },
    })
    return ids
  }
  async function undo(
    journal: KeepJournal,
    back: { draft: DraftChapter[]; from: string | null; gaps: typeof gaps.list },
  ) {
    const v = workspace.vault
    if (!v) return
    // Every node is found before anything changes: a chapter's id is its path, which the first
    // move or trash renumbers.
    const made = journal.made.map((id) => v.node(id)).filter((n) => !!n)
    const moved = (journal.moved ?? []).map((m) => ({
      ...m,
      n: v.node(m.id),
      to: v.node(m.parent),
    }))
    const renamed = journal.renamed.map((r) => ({ ...r, n: v.node(r.id) }))
    // What moved into a new part comes out first, so the part goes to the trash without it.
    for (const m of moved.reverse())
      if (m.n && m.to) await v.move(m.n.id, m.to.id, m.index).catch(() => {})
    for (const n of made.reverse()) if (v.node(n.id) === n) await v.trash(n.id).catch(() => {})
    // A new book's empty start, which an outline with no chapters took the place of, comes back.
    for (const x of [...(journal.trashed ?? [])].reverse())
      await v.untrash(x.trashed, x.path, x.parent, x.index).catch(() => {})
    for (const r of renamed) {
      if (!r.n || v.node(r.n.id) !== r.n) continue
      await v.rename(r.n.id, r.title).catch(() => {})
      if (r.body !== undefined) await v.saveScene(r.n.id, r.body).catch(() => {})
      if (r.synopsis !== undefined || r.meta)
        await v
          .updateMeta(r.n.id, {
            ...r.meta,
            ...(r.synopsis !== undefined
              ? { synopsis: r.synopsis, ai_filled: r.ai_filled ?? [] }
              : {}),
          })
          .catch(() => {})
    }
    draft.restore(back.draft, back.from)
    gaps.restore(back.gaps)
    workspace.touch()
  }

  /** A suggested scene, kept where its card is. */
  async function keepGap(key: string) {
    const s = gaps.list.find((x) => x.key === key)
    if (!s) return []
    return run(t('review.keptOne', { title: s.title }), async (j) => {
      const id = await gaps.accept(key)
      if (id) j.made.push(id)
      return id ? [id] : []
    })
  }
  /** One scene of a suggested chapter: the chapter is made around it, its other scenes wait in it. */
  async function keepScene(chapter: string, scene: string) {
    const s = draft.chapters.find((c) => c.key === chapter)?.scenes.find((x) => x.key === scene)
    if (!s) return []
    return run(t('review.keptOne', { title: s.title }), async (j) => {
      const r = await draft.keep(chapter, j, scene)
      const folder = r.start ?? r.folders[0]
      const made = r.scenes[0]
      if (folder && made) {
        const wait = (x: { key: string; title: string; synopsis: string }, after: string) => ({
          key: x.key,
          after,
          title: x.title,
          synopsis: x.synopsis,
          why: '',
        })
        gaps.add([...r.before.map((x) => wait(x, folder)), ...r.after.map((x) => wait(x, made))])
      }
      return r.scenes
    })
  }
  async function keepChapter(chapter: string) {
    const c = draft.chapters.find((x) => x.key === chapter)
    if (!c) return []
    return run(
      t('review.keptOne', { title: c.title.trim() || t('board.outline.noChapter') }),
      async (j) => (await draft.keep(chapter, j)).scenes,
    )
  }
  /** Everything waiting: the suggested scenes in the book's chapters, then Shiro's chapters. */
  async function keepAll() {
    const n = items.value.length
    return run(t('review.keptMany', { n }, n), async (j) => {
      const ids: string[] = []
      for (const s of [...gaps.list]) {
        const id = await gaps.accept(s.key)
        if (id) {
          j.made.push(id)
          ids.push(id)
        }
      }
      if (draft.chapters.length) ids.push(...(await draft.keep(undefined, j)).scenes)
      return ids
    })
  }
  /** Keeps the one a card's key names, whichever kind it is. */
  function keep(key: string) {
    const w = items.value.find((x) => x.key === key)
    if (!w) return
    if (w.kind === 'gap') return void keepGap(key)
    void keepScene(w.chapter!, key)
  }
  function discard(key: string) {
    const w = items.value.find((x) => x.key === key)
    if (!w) return
    if (w.kind === 'gap') gaps.dismiss(key)
    else draft.dismissScene(w.chapter!, key)
  }
  function discardChapter(chapter: string) {
    draft.dismiss(chapter)
  }
  function discardAll() {
    const n = items.value.length
    const back = { draft: draft.chapters as DraftChapter[], from: draft.from, gaps: [...gaps.list] }
    draft.clear()
    gaps.clear()
    notices.say({
      text: t('review.discardedMany', { n }, n),
      key: 'board-keep',
      action: {
        label: t('review.undo'),
        run: () => {
          draft.restore(back.draft, back.from)
          gaps.restore(back.gaps)
        },
      },
    })
  }

  return {
    items,
    index,
    lit,
    kept,
    busy,
    step,
    keep,
    keepGap,
    keepScene,
    keepChapter,
    keepAll,
    discard,
    discardChapter,
    discardAll,
  }
})
