import { listRows, listText } from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useSettingUpStore } from './settingUp'
import type { StartState } from './start'
import { useWorkspaceStore } from './workspace'

/**
 * What a comment in With AI is on (2026-12-04, picks 2A, 3A, 6C): a question's whole
 * answer or one row of a list, the outline waiting (whole, a chapter, a scene), or words of the
 * chapter the taste check asks about. The whole chapter is answered in the taste check's own card
 * (DraftStop), not here.
 */
export type SetupTarget =
  /**
   * A question's answer, or one row of a list: `row` is its place when the comment was opened,
   * `text` its words, which the thread follows as the rows move and as the writer or Shiro changes
   * that row.
   */
  | { kind: 'question'; q: string; row?: number; text?: string }
  | { kind: 'outline'; chapter?: string; scene?: string }
  /** Words of the first chapter at the taste check, as a comment on the book's text (6C). */
  | { kind: 'passage'; scene: string; quote: string }

/** The key a target goes by: the margin finds its place on the sheet with `[data-comment-at]`. */
export function targetKey(t: SetupTarget): string {
  if (t.kind === 'question') return t.row === undefined ? `q:${t.q}` : `q:${t.q}:${t.row}`
  if (t.kind === 'outline') return t.scene ? `o:s:${t.scene}` : t.chapter ? `o:c:${t.chapter}` : 'o'
  return `p:${t.scene}:${t.quote}`
}

/** The thread on a list's row, found by the row's words: rows move, a thread stays on its row. */
export function rowThread(threads: readonly SetupThread[], q: string, text: string) {
  const words = text.trim()
  return threads.find(
    (x) =>
      x.target.kind === 'question' &&
      x.target.q === q &&
      x.target.row !== undefined &&
      x.target.text?.trim() === words,
  )
}

/** One line of a thread: the writer's, or Shiro's answer. */
export interface SetupTurn {
  shiro: boolean
  text: string
  at: string
  author: string
  /** Shiro's model, said quietly beside its name. */
  model?: string
  /** Shiro could not answer: its line says why. */
  error?: boolean
}

export interface SetupThread {
  id: string
  key: string
  target: SetupTarget
  turns: SetupTurn[]
  /** Shiro is answering: its words so far, as they come. */
  live: string | null
  /** Puts back what Shiro's last answer changed (4A); gone once used or once the stage moves on. */
  undo: (() => Promise<void> | void) | null
  /** Whether Undo still applies: what it changed is as Shiro left it. Always, when not given. */
  undoable?: (() => boolean) | null
  undone: boolean
}

/** One question's answer and its marks, as they were before Shiro wrote it again. */
export interface AnswerMarks {
  q: string
  answer?: string
  touched: boolean
  aside?: string[]
  extras?: string[]
}
/** What a question's Undo puts back: its answer, its mark of the writer's, its list's rows aside. */
export function answerMarks(s: StartState, q: string): AnswerMarks {
  return {
    q,
    ...(s.answers?.[q] !== undefined ? { answer: s.answers[q] } : {}),
    touched: !!s.touched?.includes(q),
    ...(s.aside?.[q] ? { aside: [...s.aside[q]] } : {}),
    ...(s.extras?.[q] ? { extras: [...s.extras[q]] } : {}),
  }
}
/**
 * That question put back as it was, the others as they are now: the writer's later edits to other
 * answers stay.
 */
export function withAnswer(s: StartState, m: AnswerMarks): Partial<StartState> {
  const put = <T>(all: Record<string, T> | undefined, v: T | undefined) => {
    const out = { ...(all ?? {}) }
    if (v === undefined) delete out[m.q]
    else out[m.q] = v
    return out
  }
  const touched = (s.touched ?? []).filter((x) => x !== m.q)
  return {
    answers: put(s.answers, m.answer),
    touched: m.touched ? [...touched, m.q] : touched,
    aside: put(s.aside, m.aside),
    extras: put(s.extras, m.extras),
  }
}

/**
 * Undo on one row Shiro wrote again: its words before (`old`) in the place of Shiro's (`now`),
 * wherever that row is now, and out of Set aside where Shiro's put them; the other rows as the
 * writer has them since. Null when Shiro's row is no longer there.
 */
export function withRow(
  s: StartState,
  q: string,
  now: string,
  old: string,
  fallback = '',
): Partial<StartState> | null {
  const rows = listRows(s.answers?.[q] ?? fallback)
  const i = rows.indexOf(now)
  if (i < 0) return null
  rows[i] = old
  return {
    answers: { ...(s.answers ?? {}), [q]: listText(rows) },
    aside: { ...(s.aside ?? {}), [q]: (s.aside?.[q] ?? []).filter((x) => x !== old) },
  }
}

/** What With AI does with a comment: Shiro's answer, and how to take its change back. */
export type SetupAnswer = (
  thread: SetupThread,
  text: string,
  o: { signal: AbortSignal; onText: (text: string) => void },
) => Promise<{
  text: string
  model?: string
  error?: boolean
  undo?: (() => Promise<void> | void) | null
  undoable?: (() => boolean) | null
} | null>

/**
 * With AI's comments (docs/start-with-ai, "Comments"; 2026-12-04): the one way to talk to
 * Shiro while it sets a book up. Each sits in the sheet's right margin, level with what it is on,
 * as comments do beside the text in Write; Shiro answers under it and changes the answer or the
 * outline at once, with Undo. They are not the book's comments: they live while With AI does, and
 * end with it (7A).
 */
export const useSetupCommentsStore = defineStore('setupComments', () => {
  const workspace = useWorkspaceStore()
  const settingUp = useSettingUpStore()
  const threads = ref<SetupThread[]>([])
  /** The comment being written, on its target; null when none is open. */
  const draft = ref<SetupTarget | null>(null)
  /** The thread last opened or answered, drawn in front. */
  const active = ref<string | null>(null)
  /** How Shiro answers: set by With AI's sheet while it is up. */
  const answer = shallowRef<SetupAnswer | null>(null)
  const stops = new Map<string, AbortController>()

  /** With AI is up and takes comments. */
  const on = computed(() => !!answer.value)
  const draftKey = computed(() => (draft.value ? targetKey(draft.value) : null))
  /** Targets with a thread or the comment being written: they keep an ochre edge. */
  const marked = computed(
    () =>
      new Set([...threads.value.map((x) => x.key), ...(draftKey.value ? [draftKey.value] : [])]),
  )
  const busy = computed(() => threads.value.some((x) => x.live !== null))
  /**
   * Shiro is answering a comment on the outline: one at a time, and the outline is read-only
   * meanwhile, so neither the writer's edits nor a second answer are written over.
   */
  const outlineBusy = computed(() =>
    threads.value.some((x) => x.target.kind === 'outline' && x.live !== null),
  )
  const waits = (t: SetupTarget) => t.kind === 'outline' && outlineBusy.value

  /** What had the focus when a comment was opened: it takes it back when the comment is cancelled. */
  let opener: HTMLElement | null = null
  /** Opens the comment on a target: its thread when it has one, else a new comment. */
  function start(t: SetupTarget) {
    const key = targetKey(t)
    const had =
      t.kind === 'question' && t.text !== undefined
        ? rowThread(threads.value, t.q, t.text)
        : threads.value.find((x) => x.key === key)
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (had) {
      active.value = had.id
      draft.value = null
      return
    }
    draft.value = t
    active.value = null
  }
  function cancel() {
    draft.value = null
    // The writer is put back where they were, never on the page behind the sheet.
    if (opener?.isConnected) opener.focus()
    opener = null
  }

  /** Sends the comment being written: a new thread, Shiro answering under it. */
  async function send(text: string, author: string) {
    const t = draft.value
    if (!t || !text.trim() || waits(t)) return
    const id = `sc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const th: SetupThread = {
      id,
      // A row's thread goes by its own key, not by the row's place: the list draws it on the row
      // that holds its words (rowThread), wherever that row has moved.
      key: t.kind === 'question' && t.text !== undefined ? `q:${t.q}:~${id}` : targetKey(t),
      target: t,
      turns: [{ shiro: false, text: text.trim(), at: new Date().toISOString(), author }],
      live: null,
      undo: null,
      undoable: null,
      undone: false,
    }
    threads.value = [...threads.value, th]
    draft.value = null
    opener = null
    active.value = th.id
    await ask(th.id, text.trim())
  }
  /** A reply in a thread: Shiro answers it too. */
  async function reply(id: string, text: string, author: string) {
    const th = threads.value.find((x) => x.id === id)
    if (!th || !text.trim() || th.live !== null || waits(th.target)) return
    patch(id, {
      turns: [
        ...th.turns,
        { shiro: false, text: text.trim(), at: new Date().toISOString(), author },
      ],
    })
    active.value = id
    await ask(id, text.trim())
  }
  function patch(id: string, p: Partial<SetupThread>) {
    threads.value = threads.value.map((x) => (x.id === id ? { ...x, ...p } : x))
  }
  const find = (id: string) => threads.value.find((x) => x.id === id)
  /** The words of a row a thread is on, as they now are: the thread stays on that row. */
  function retarget(id: string, text: string) {
    const th = find(id)
    if (th?.target.kind === 'question' && th.target.row !== undefined)
      patch(id, { target: { ...th.target, text } })
  }

  /**
   * Comments on answers are answered one at a time, in the order they were sent: Shiro writes one
   * answer again at a time, and a second comment waits its turn rather than failing.
   */
  let line: Promise<void> = Promise.resolve()
  async function ask(id: string, text: string) {
    const run = answer.value
    const th = find(id)
    if (!run || !th) return
    const abort = new AbortController()
    stops.set(id, abort)
    patch(id, { live: '' })
    let done = () => {}
    const turn = th.target.kind === 'question' ? line : null
    if (turn) line = new Promise((r) => (done = r))
    try {
      if (turn) await turn
      const now = find(id)
      if (!now || abort.signal.aborted) return
      const r = await run(now, text, {
        signal: abort.signal,
        onText: (t) => find(id) && patch(id, { live: t }),
      })
      const after = find(id)
      if (!after || !r || (!r.text && abort.signal.aborted)) return
      patch(id, {
        turns: [
          ...after.turns,
          {
            shiro: true,
            text: r.text,
            at: new Date().toISOString(),
            author: 'Shiro',
            ...(r.model ? { model: r.model } : {}),
            ...(r.error ? { error: true } : {}),
          },
        ],
        undo: r.undo ?? null,
        undoable: r.undoable ?? null,
        undone: false,
      })
    } finally {
      done()
      if (find(id)) patch(id, { live: null })
      if (stops.get(id) === abort) stops.delete(id)
    }
  }
  function stop(id: string) {
    stops.get(id)?.abort()
  }
  /** Whether a thread's Undo applies now: none while Shiro changes the outline it is on. */
  function canUndo(th: SetupThread): boolean {
    return !!th.undo && !waits(th.target) && (!th.undoable || th.undoable())
  }
  async function undo(id: string) {
    const th = find(id)
    if (!th?.undo || !canUndo(th)) return
    await th.undo()
    patch(id, { undo: null, undone: true })
  }
  /** Lets a thread go (its ✓): what it changed stays. */
  function resolve(id: string) {
    stop(id)
    threads.value = threads.value.filter((x) => x.id !== id)
    if (active.value === id) active.value = null
  }
  /** Changes made before a stage moved on cannot be taken back from its comments any more. */
  function settle() {
    threads.value = threads.value.map((x) => (x.undo ? { ...x, undo: null } : x))
  }
  function clear() {
    for (const a of stops.values()) a.abort()
    stops.clear()
    threads.value = []
    draft.value = null
    active.value = null
  }
  // They end with With AI (7A), and never follow another book.
  watch(
    () => [workspace.currentId, settingUp.chatless] as const,
    ([id, on], was) => {
      if (!on || id !== was?.[0]) clear()
    },
  )

  return {
    threads,
    draft,
    draftKey,
    active,
    answer,
    on,
    marked,
    busy,
    outlineBusy,
    canUndo,
    start,
    cancel,
    send,
    reply,
    stop,
    retarget,
    undo,
    resolve,
    settle,
    clear,
  }
})
