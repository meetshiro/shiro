import { haptic } from '../native/haptics'
import {
  COMMENTS_FILE,
  PRIVATE_COMMENTS_FILE,
  mergeReviewComments,
  readComments,
  worklist,
  writeComments,
  type Comment,
  type CommentReply,
  type CommentTask,
  type ReviewLink,
  type ReviewReaction,
  type ReviewTopic,
} from '@shiro/core'
import type { BetaReads } from '@shiro/ai'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useEncryptionStore } from './encryption'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** Review links are asked for new comments at most this often. */
const PULL_EVERY = 60_000

/**
 * Comments anchored to text (spec section 7, Review, and 6.23): the writer's own and those from
 * review links, kept in `.shiro/comments.json`. Reviewers' comments are collected from Shiro
 * Cloud when the project opens and when the app comes back to the front.
 */
/** The passage of the comment being written: highlighted in the text, with the form beside it. */
export const DRAFT_ANCHOR = '~draft'

export const useCommentsStore = defineStore('comments', () => {
  const workspace = useWorkspaceStore()
  const ai = useAiStore()
  const ui = useUiStore()
  const cloud = useBackend().cloud ?? null
  const list = ref<Comment[]>([])
  const links = ref<ReviewLink[]>([])
  /** The comment open in the panel, also highlighted in the text. */
  const active = ref<string | null>(null)
  /** Comments are showing, in the panel of what the sheet shows. */
  const open = computed({
    get: () => ui.scenePage && ui.sceneSection === 'comments',
    set: (on: boolean) => {
      if (on) ui.openSection('comments')
      else if (ui.sceneSection === 'comments') ui.sceneSection = null
    },
  })
  /**
   * The scenes whose comments show beside their text, in an editor that is open now (Write's
   * margin). A comment started on one of them is written there, so the panel stays as it is.
   */
  const margins = ref(new Map<symbol, string[]>())
  function showMargin(key: symbol, docs: string[] | null) {
    const next = new Map(margins.value)
    if (docs?.length) next.set(key, docs)
    else next.delete(key)
    margins.value = next
  }
  const inMargin = (doc?: string | null) =>
    !!doc && [...margins.value.values()].some((d) => d.includes(doc))
  /** A comment being written on a passage, from the selection toolbar. */
  const draft = ref<{ doc: string; quote: string; pos?: number; suggest?: boolean } | null>(null)
  /** The passage being commented, as an anchor for an editor that holds one of `docs`. */
  function draftAnchors(docs: string[]): { id: string; quote: string; from?: number }[] {
    const d = draft.value
    if (!d || !docs.includes(d.doc)) return []
    return [{ id: DRAFT_ANCHOR, quote: d.quote, ...(d.pos !== undefined ? { from: d.pos } : {}) }]
  }
  let pulled = 0

  const isPrivate = (c: Comment) => c.source === 'shiro' && !c.shared

  async function load() {
    const fs = workspace.vault?.fs
    const read = async (f: string) => (fs && (await fs.exists(f)) ? await fs.read(f) : null)
    list.value = [
      ...readComments(await read(COMMENTS_FILE)),
      ...readComments(await read(PRIVATE_COMMENTS_FILE)).filter(isPrivate),
    ]
    draft.value = null
    active.value = null
    links.value = []
    pulled = 0
    void pull()
  }
  watch(
    () => workspace.vault,
    () => void load(),
    { immediate: true },
  )

  /** Shared comments go to the project; Shiro's private ones to the writer's own file. */
  // Writes go one after the other, each with the list as it is by then: two saves close together
  // (Shiro's reply, then the replies it read) never leave the older one on disk.
  let writing: Promise<void> = Promise.resolve()
  async function save(next: Comment[]) {
    const prevPrivate = list.value.filter(isPrivate)
    list.value = next
    const fs = workspace.vault?.fs
    if (!fs) return
    const write = async () => {
      if (workspace.vault?.fs !== fs) return
      const now = list.value
      await fs.write(COMMENTS_FILE, writeComments(now.filter((c) => !isPrivate(c))))
      const mine = now.filter(isPrivate)
      if (mine.length || prevPrivate.length)
        await fs.write(PRIVATE_COMMENTS_FILE, writeComments(mine))
    }
    writing = writing.then(write, write)
    await writing
  }

  /** Comments an Analyze action wrote: private to the writer who asked until shared. */
  async function addShiro(
    found: { scene: string; quote: string; note: string; kind?: string; task?: CommentTask }[],
    meta: {
      action: string
      model: string
      askedBy: string
      author?: string
      run?: string
      reader?: string
    },
  ): Promise<Comment[]> {
    const { author = 'Shiro', ...shiroMeta } = meta
    const at = new Date().toISOString()
    const made: Comment[] = found.map((f, i) => ({
      id: `s-${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`,
      doc: f.scene,
      quote: f.quote.trim(),
      text: f.note.trim(),
      author,
      source: 'shiro',
      shiro: { ...shiroMeta, ...(f.kind ? { kind: f.kind } : {}) },
      at,
      ...(f.task ? { task: f.task } : {}),
    }))
    if (made.length) await save([...list.value, ...made])
    open.value = true
    filter.value = 'shiro'
    return made
  }
  /** Shares Shiro's comments with everyone in the project. */
  const share = (ids: string[]) =>
    save(list.value.map((c) => (ids.includes(c.id) ? { ...c, shared: true } : c)))

  /** The panel's filter: everyone's comments, people's, or Shiro's. */
  const filter = ref<'all' | 'people' | 'shiro'>('all')
  /** Readers' comments only, of one kind (a reaction or a topic), and one reader, by name. */
  const feedback = ref<ReviewReaction | ReviewTopic | ''>('')
  const reader = ref('')
  /** Whether a comment passes the panel's filters. */
  const shows = (c: Comment) =>
    (filter.value === 'shiro'
      ? c.source === 'shiro'
      : filter.value === 'people'
        ? c.source !== 'shiro'
        : true) &&
    (!feedback.value ||
      c.review?.reaction === feedback.value ||
      c.review?.topic === feedback.value) &&
    (!reader.value || (c.source === 'review' && c.author === reader.value))
  /** Readers who left comments, by name, for the panel's reader filter. */
  const readerNames = computed(() =>
    [...new Set(list.value.filter((c) => c.source === 'review').map((c) => c.author))].sort(),
  )

  const forDoc = (doc: string | null) => list.value.filter((c) => c.doc === doc)
  /** Comments whose passage the open editor could not find: shown as detached in the list. */
  const detached = ref(new Set<string>())
  function setDetached(ids: string[], among: string[]) {
    const next = new Set([...detached.value].filter((id) => !among.includes(id)))
    for (const id of ids) next.add(id)
    detached.value = next
  }
  const unresolved = computed(() => list.value.filter((c) => !c.resolved))

  async function add(doc: string, quote: string, text: string, author: string, pos?: number) {
    const c: Comment = {
      id: `w-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      doc,
      quote: quote.trim(),
      ...(pos !== undefined ? { pos } : {}),
      text: text.trim(),
      author,
      source: 'writer',
      at: new Date().toISOString(),
    }
    await save([...list.value, c])
    active.value = c.id
    haptic('light')
    return c
  }
  const patch = (id: string, p: Partial<Comment>) =>
    save(list.value.map((c) => (c.id === id ? { ...c, ...p } : c)))
  const resolve = (id: string, resolved = true) => patch(id, { resolved })
  /** A reply in a thread; `waiting` while Shiro is answering there: it reads it next. */
  async function reply(id: string, text: string, author: string, waiting = false) {
    const c = list.value.find((x) => x.id === id)
    if (!c || !text.trim()) return
    await patch(id, {
      replies: [
        ...(c.replies ?? []),
        {
          author,
          text: text.trim(),
          at: new Date().toISOString(),
          ...(waiting ? { waiting: true as const } : {}),
        },
      ],
    })
  }
  /** The replies waiting for Shiro in a thread, oldest first. */
  const waitingIn = (id: string) =>
    (list.value.find((x) => x.id === id)?.replies ?? []).filter((r) => r.waiting)
  /**
   * Shiro reads the replies waiting in a thread: they stop waiting, and are returned. The list
   * changes at once (the file follows), so what Shiro says next lands under them.
   */
  function takeWaiting(id: string): CommentReply[] {
    const c = list.value.find((x) => x.id === id)
    const took = (c?.replies ?? []).filter((r) => r.waiting)
    if (!c || !took.length) return []
    void patch(id, {
      replies: (c.replies ?? []).map((r) => {
        if (!r.waiting) return r
        const { waiting: _w, ...rest } = r
        void _w
        return rest
      }),
    })
    return took
  }
  /** Takes one reply out of a thread (a waiting one the writer took back), by when it was sent. */
  async function removeReply(id: string, at: string, author: string) {
    const c = list.value.find((x) => x.id === id)
    if (!c) return
    await patch(id, {
      replies: (c.replies ?? []).filter((r) => r.at !== at || r.author !== author),
    })
  }
  const remove = (id: string) => save(list.value.filter((c) => c.id !== id))
  /**
   * A Carnet page's threads are kept by its id, or by its file (`path:`) while it has none. Once
   * the page has its id they go by it, so they follow the page when it is renamed or moved.
   */
  async function redoc(from: string, to: string) {
    if (from === to || !list.value.some((c) => c.doc === from)) return
    await save(list.value.map((c) => (c.doc === from ? { ...c, doc: to } : c)))
  }

  /** The Worklist: comments that are tasks, open first, soonest due first. */
  const tasks = computed(() => worklist(list.value))
  /** Makes a comment a task (with a pass and a due day), or takes it off the Worklist. */
  async function setTask(id: string, task: CommentTask | null) {
    await save(
      list.value.map((c) => {
        if (c.id !== id) return c
        const { task: _old, ...rest } = c
        void _old
        return task ? { ...rest, task } : rest
      }),
    )
  }
  /** Tasks the writer accepted from an editorial letter, one per scene they are about. */
  async function addTasks(
    found: { doc: string; quote: string; text: string; task: CommentTask }[],
    author: string,
  ) {
    const at = new Date().toISOString()
    const made: Comment[] = found.map((f, i) => ({
      id: `w-${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`,
      doc: f.doc,
      quote: f.quote,
      text: f.text.trim(),
      author,
      source: 'writer',
      at,
      task: f.task,
    }))
    if (made.length) await save([...list.value, ...made])
    return made
  }
  /** Shiro's answer in a thread, with one line of what it did. */
  async function replyAsShiro(
    id: string,
    text: string,
    meta: { receipts: string[]; model: string },
  ) {
    const c = list.value.find((x) => x.id === id)
    if (!c || !text.trim()) return
    // Above what the writer sent while it was answering: Shiro has not read that yet.
    const replies = [...(c.replies ?? [])]
    const at = replies.findIndex((r) => r.waiting)
    const said: CommentReply = {
      author: 'Shiro',
      text: text.trim(),
      at: new Date().toISOString(),
      shiro: meta,
    }
    replies.splice(at < 0 ? replies.length : at, 0, said)
    await patch(id, { replies })
  }
  /** Whether a message asks Shiro in: `@Shiro` anywhere in it. */
  const mentionsShiro = (text: string) => /(^|\s)@shiro\b/i.test(text)

  /** Asks Shiro Cloud for reviewers' comments on this project's links. Returns how many arrived. */
  async function pull(force = false): Promise<number> {
    const project = workspace.currentId
    if (!cloud?.token || !ai.hasCloud || !project) return 0
    if (!force && Date.now() - pulled < PULL_EVERY) return 0
    pulled = Date.now()
    const mine = await cloud.api.reviews(project).catch(() => null)
    if (!mine) return 0
    links.value = mine
    let next = list.value
    let added = 0
    for (const l of mine.filter((x) => x.comments > 0)) {
      const seen = next.filter((c) => c.review?.link === l.id).map((c) => c.at)
      const since = seen.length ? seen.sort().at(-1) : undefined
      const got = await cloud.api.reviewComments(l.id, since).catch(() => [])
      const m = mergeReviewComments(next, got)
      next = m.list
      added += m.added
    }
    if (added && workspace.currentId === project) await save(next)
    return added
  }
  if (typeof window !== 'undefined') window.addEventListener('focus', () => void pull())
  watch(
    () => ai.hasCloud,
    (on) => on && void pull(true),
  )

  /**
   * Starts a comment on a passage: beside its text when Write shows it there, else in the panel.
   * With `suggest`, the writer types new words for the passage instead; they wait as a proposal for
   * anyone in the project.
   */
  function start(doc: string, quote: string, suggest = false, pos?: number) {
    draft.value = {
      doc,
      quote: quote.trim(),
      ...(pos !== undefined ? { pos } : {}),
      ...(suggest ? { suggest: true } : {}),
    }
    if (!inMargin(doc)) open.value = true
  }

  /**
   * The open book's links for Shiro's chat and the desktop's MCP server (the beta_reads tool),
   * through the writer's Shiro Cloud account; null when signed out or on the free plan.
   */
  function betaReads(): BetaReads | null {
    const project = workspace.currentId
    const api = cloud?.api
    if (!api || !cloud?.token || !ai.hasCloud || !project) return null
    return {
      links: async () => (links.value = await api.reviews(project)),
      create: async (l) => {
        // What goes to readers is readable on Shiro Cloud: an encrypted book asks the writer
        // once first, whoever makes the link.
        if (!(await useEncryptionStore().mayShare()))
          throw new Error('The writer did not allow readable pages of this encrypted book.')
        const made = await api.createReview({ ...l, project })
        linkCreated(made)
        return made
      },
      putImage: (id, hash, data) => api.putReviewImage(id, hash, data),
      readers: (id) => api.reviewReaders(id),
      comments: (id) => api.reviewComments(id),
      invite: (id, readers) => api.inviteReaders(id, readers),
      revokeReader: (id, r) => api.revokeReader(id, r),
      release: async (id, upTo) => {
        const l = await api.releaseReview(id, upTo)
        linkUpdated(l)
        return l
      },
      update: async (id, patch) => {
        const l = await api.updateReview(id, patch)
        linkUpdated(l)
        return l
      },
    }
  }

  function linkCreated(l: ReviewLink) {
    links.value = [l, ...links.value]
  }
  function linkUpdated(l: ReviewLink) {
    links.value = links.value.map((x) => (x.id === l.id ? l : x))
  }
  async function revoke(id: string) {
    await cloud?.api.revokeReview(id)
    links.value = links.value.map((l) =>
      l.id === id ? { ...l, revokedAt: new Date().toISOString() } : l,
    )
  }

  return {
    list,
    filter,
    feedback,
    reader,
    shows,
    readerNames,
    betaReads,
    addShiro,
    replyAsShiro,
    waitingIn,
    takeWaiting,
    removeReply,
    mentionsShiro,
    load,
    share,
    isPrivate,
    links,
    active,
    open,
    draft,
    showMargin,
    inMargin,
    draftAnchors,
    start,
    forDoc,
    redoc,
    detached,
    setDetached,
    unresolved,
    add,
    reply,
    resolve,
    remove,
    tasks,
    setTask,
    addTasks,
    pull,
    linkCreated,
    linkUpdated,
    revoke,
  }
})
