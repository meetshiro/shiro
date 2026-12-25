import {
  addCapture,
  clipCapture,
  discardCapture,
  editCapture,
  fileCapture,
  INBOX_DIR,
  listInbox,
  moveCapture,
  pinCapture,
  previewCapture,
  tagCapture,
  tidyTrash,
  type CaptureDestination,
  type CaptureInput,
  type Filed,
  type InboxItem,
  type VaultFs,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { detectPlatform } from '../platform'
import { transcribeMemo } from '../dictation/transcribe'
import { linkCard, pageGetter } from '../clip'
import { useAiHistoryStore } from './aiHistory'
import { useUiStore } from './ui'
import { useOnboardingStore } from './onboarding'
import { useWorkspaceStore } from './workspace'

/** Where this copy of Shiro runs, as a capture's source. */
function here(): CaptureInput['source'] {
  const ua = globalThis.navigator?.userAgent ?? ''
  if (/iPhone|iPad|Android/.test(ua)) return 'phone'
  return detectPlatform().kind === 'desktop' ? 'desktop' : 'web'
}

/**
 * The Inbox: what the writer caught before it has a place. The open project's `Inbox/` folder, and
 * the writer's personal inbox on Shiro Cloud ("Unsorted") when they are signed in. Both hold the
 * same files (core/src/inbox.ts); Move to files an item into the open project.
 */
export const useInboxStore = defineStore('inbox', () => {
  const workspace = useWorkspaceStore()
  const open = ref(false)
  /** Text to start the capture field with: a passage sent from Write. */
  const draft = ref('')
  /**
   * How the sheet opens, once: recording a memo, or with the camera at hand (a widget or a
   * `shiro://capture` link). The sheet takes it and clears it.
   */
  const mode = ref<'voice' | 'photo' | null>(null)
  /** Who asked for the captures made while the sheet is open, when not this app itself. */
  const via = ref<CaptureInput['source'] | null>(null)
  const items = ref<InboxItem[]>([])
  /** The personal inbox's file system, set by the cloud client once the writer is signed in. */
  const personalFs = shallowRef<VaultFs | null>(null)
  const unsorted = ref<InboxItem[]>([])

  const fs = computed(() => workspace.vault?.fs ?? null)

  // Signed in, the personal inbox opens with the account and goes with it.
  const backend = useBackend()
  const ui = useUiStore()
  const cloud = backend.cloud ?? null
  watch(
    () => cloud?.state.account?.id ?? null,
    async (me) => {
      personalFs.value = me ? await cloud!.inbox().catch(() => null) : null
    },
    { immediate: true },
  )
  const count = computed(() => items.value.length + unsorted.value.length)

  /** The personal inbox's trash empties itself after the default days, once a session. */
  const tidied = new WeakSet<VaultFs>()
  async function load() {
    const f = fs.value
    items.value = f ? await listInbox(f).catch(() => []) : []
    const p = personalFs.value
    unsorted.value = p ? await listInbox(p).catch(() => []) : []
    if (p && !tidied.has(p)) {
      tidied.add(p)
      void tidyTrash(p, {}).catch(() => undefined)
    }
  }
  watch([fs, personalFs, () => workspace.externalChange], () => void load(), { immediate: true })

  // Shared from another app (the phone's share sheet): into Unsorted when signed in, otherwise
  // the open project's Inbox; with neither, the shell keeps them until there is one.
  const sharedCount = ref(0)
  let taking = false
  async function takeShared() {
    const target = personalFs.value ?? fs.value
    if (!backend.shared || !target || taking) return
    taking = true
    try {
      const got = await backend.shared.take().catch(() => [])
      let kept = 0
      for (const s of got) {
        const text = [s.subject && s.subject !== s.url ? s.subject : '', s.text ?? '']
          .filter(Boolean)
          .join('\n\n')
        const item = await addCapture(target, {
          text,
          source: 'share',
          // A shared page is a link, which can be clipped, its title as its text.
          ...(s.url ? { url: s.url, ...(s.files.length ? {} : { kind: 'link' as const }) } : {}),
          ...(s.files.length ? { files: s.files } : {}),
          ...(s.at ? { at: new Date(s.at) } : {}),
        })
        if (item) kept++
        // A recording shared from another app (Voice Memos) is written out as a memo is.
        if (item?.kind === 'voice' && canTranscribe.value)
          void transcribe(item).catch(() => undefined)
      }
      if (kept) {
        await load()
        sharedCount.value = kept
        open.value = true
      }
    } finally {
      taking = false
    }
  }
  watch([fs, personalFs], () => void takeShared(), { immediate: true })
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void takeShared()
  })
  // A cloud project's Inbox fills from other devices without a file event: look again now and then.
  let timer: ReturnType<typeof setInterval> | null = null
  watch(
    () => workspace.current?.storage === 'cloud' || !!personalFs.value,
    (poll) => {
      if (timer) clearInterval(timer)
      timer = poll ? setInterval(() => void load(), 15_000) : null
    },
    { immediate: true },
  )

  /** Which inbox an item lives in. */
  const fsOf = (item: InboxItem) =>
    unsorted.value.some((x) => x.path === item.path && x.id === item.id)
      ? personalFs.value
      : fs.value

  /**
   * Keeps a capture in the open project's Inbox, or in Unsorted outside a project; `to` names
   * Unsorted or the open project when the Inbox page shows one of them. A link caught here gets its
   * card (the writer caught it: Shiro reads the page now, as Clip the page does).
   */
  async function add(
    input: Omit<CaptureInput, 'source'> & { source?: CaptureInput['source'] },
    to?: 'unsorted' | 'project',
  ) {
    const f =
      to === 'unsorted'
        ? personalFs.value
        : to === 'project'
          ? fs.value
          : (fs.value ?? personalFs.value)
    if (!f) return null
    const item = await addCapture(f, { source: via.value ?? here(), ...input })
    // The welcome checklist's Inbox line: a note kept anywhere but in a sample.
    const open = useWorkspaceStore().currentId
    if (item && !(open && f === fs.value && useOnboardingStore().isSample(open)))
      useOnboardingStore().check('inbox')
    await load()
    if (item?.kind === 'link' && item.url) void card(item).catch(() => undefined)
    return item
  }

  // ---------------------------------------------------------------- tags, pins, link cards

  const getPage = pageGetter()
  /** Links whose card is being read now, by path. */
  const carding = ref<string[]>([])
  /** Reads a link's page for its card: title, site and picture. */
  async function card(item: InboxItem) {
    const f = fsOf(item)
    if (!f || !item.url || carding.value.includes(item.path)) return null
    carding.value = [...carding.value, item.path]
    try {
      const c = await linkCard(item.url, getPage)
      if (!c.title && !c.image) return null
      const next = await previewCapture(f, item, c)
      await load()
      return next
    } finally {
      carding.value = carding.value.filter((p) => p !== item.path)
    }
  }

  async function pin(item: InboxItem, on: boolean) {
    const f = fsOf(item)
    if (!f) return
    await pinCapture(f, item, on)
    await load()
  }

  async function tag(item: InboxItem, tags: string[]) {
    const f = fsOf(item)
    if (!f) return
    await tagCapture(f, item, tags)
    await load()
  }

  // ---------------------------------------------------------------- other books' Inboxes

  /** How many items wait in each book's Inbox, read when the Inbox page asks (`countBooks`). */
  const bookCounts = ref<Record<string, number>>({})
  async function countBooks() {
    const out: Record<string, number> = {}
    for (const p of workspace.projects) {
      if (p.e2e) continue
      try {
        const f = p.id === workspace.current?.id && fs.value ? fs.value : await backend.fs(p.id)
        const list = await f.list(INBOX_DIR).catch(() => [])
        out[p.id] = list.filter(
          (e) =>
            e.kind === 'file' && e.name.toLowerCase().endsWith('.md') && !e.name.startsWith('.'),
        ).length
      } catch {
        // A book that can't be read here (another device's local book) shows no number.
      }
    }
    bookCounts.value = out
  }
  watch(
    () => items.value.length,
    (n) => {
      const id = workspace.current?.id
      if (id && bookCounts.value[id] !== undefined)
        bookCounts.value = { ...bookCounts.value, [id]: n }
    },
  )

  /**
   * Moves an item into another Inbox: Unsorted or a book's (dropped on it on the Inbox page, or
   * Move to › Another Inbox). It waits there to be filed.
   */
  async function moveToInbox(item: InboxItem, to: string): Promise<boolean> {
    const from = fsOf(item)
    if (!from) return false
    const dest =
      to === 'unsorted'
        ? personalFs.value
        : to === workspace.current?.id && fs.value
          ? fs.value
          : await backend.fs(to).catch(() => null)
    if (!dest || dest === from) return false
    await moveCapture(from, item, dest)
    await load()
    if (to !== 'unsorted' && bookCounts.value[to] !== undefined)
      bookCounts.value = { ...bookCounts.value, [to]: bookCounts.value[to]! + 1 }
    return true
  }

  /**
   * Keeps a capture in a chosen Inbox: Unsorted, or a book's by its id, open or not (a deck's
   * worksheet, "Save to my book"). Null when that Inbox can't be written to here.
   */
  async function addTo(to: string, input: Omit<CaptureInput, 'source'>): Promise<InboxItem | null> {
    if (to === 'unsorted' || to === workspace.current?.id)
      return add(input, to === 'unsorted' ? 'unsorted' : 'project')
    const dest = await backend.fs(to).catch(() => null)
    if (!dest) return null
    const item = await addCapture(dest, { source: via.value ?? here(), ...input })
    if (item && bookCounts.value[to] !== undefined)
      bookCounts.value = { ...bookCounts.value, [to]: bookCounts.value[to]! + 1 }
    return item
  }

  async function edit(item: InboxItem, text: string) {
    const f = fsOf(item)
    if (!f) return
    await editCapture(f, item, text)
    await load()
  }

  async function discard(item: InboxItem) {
    const f = fsOf(item)
    if (!f) return
    await discardCapture(f, item)
    await load()
  }

  /** Brings an Unsorted item into the open project's Inbox. */
  async function bringIn(item: InboxItem) {
    const p = personalFs.value
    const f = fs.value
    if (!p || !f) return
    await moveCapture(p, item, f)
    await load()
  }

  /** A link item becomes a clip: the page's article and copy join it. */
  async function clip(item: InboxItem, c: Parameters<typeof clipCapture>[2]) {
    const f = fsOf(item)
    if (!f) return null
    const next = await clipCapture(f, item, c)
    await load()
    return next
  }

  /** Whether memos can be transcribed on this device (the desktop app, the phone apps). */
  const canTranscribe = computed(() => !!backend.dictation?.transcribe)
  /** Voice memos being transcribed now, by path. */
  const transcribing = ref<string[]>([])

  /**
   * Writes a voice memo's words into its item, on this device, with dictation's recogniser and
   * the book's names. The recording stays with it. Fails with dictation's codes.
   */
  async function transcribe(item: InboxItem): Promise<string> {
    const native = backend.dictation
    const f = fsOf(item)
    const audio = item.attachments.find((p) => /\.(mp3|m4a|wav|ogg|webm|aac)$/i.test(p))
    if (!native?.transcribe || !f || !audio)
      throw Object.assign(new Error('unavailable'), { reason: 'unavailable' })
    transcribing.value = [...transcribing.value, item.path]
    try {
      const names = [
        ...new Set(
          (workspace.world?.list() ?? []).flatMap((e) => [e.name, ...e.aliases]).filter(Boolean),
        ),
      ].slice(0, 100)
      const words = await transcribeMemo(f, item, native, {
        language: workspace.vault?.project.language,
        model: ui.dictation.model,
        names,
        heard: (d) => useAiHistoryStore().speech(d),
      })
      if (words) await load()
      return words
    } finally {
      transcribing.value = transcribing.value.filter((p) => p !== item.path)
    }
  }

  /** Files an item into the open project. */
  async function file(item: InboxItem, dest: CaptureDestination): Promise<Filed | null> {
    const v = workspace.vault
    const f = fsOf(item)
    if (!v || !f) return null
    const done = await fileCapture(item, dest, { vault: v, world: workspace.world, fs: f })
    workspace.version++
    workspace.worldVersion++
    await load()
    return done
  }

  /**
   * Opens the sheet with a line in the field (a passage sent from Write), or as a link asked
   * (`captureLink`): recording a memo, the camera at hand, its captures marked as the link's.
   */
  function openWith(
    ask: string | { text?: string; mode?: 'voice' | 'photo'; via?: CaptureInput['source'] } = '',
  ) {
    const a = typeof ask === 'string' ? { text: ask } : ask
    draft.value = a.text ?? ''
    mode.value = a.mode ?? null
    via.value = a.via ?? null
    open.value = true
  }
  // The sheet closed: what comes next is this app's own again.
  watch(open, (on) => {
    if (!on) {
      via.value = null
      mode.value = null
    }
  })

  return {
    addTo,
    open,
    draft,
    mode,
    via,
    items,
    unsorted,
    personalFs,
    count,
    load,
    add,
    edit,
    discard,
    bringIn,
    clip,
    canTranscribe,
    sharedCount,
    takeShared,
    transcribing,
    fsOf,
    card,
    carding,
    pin,
    tag,
    bookCounts,
    countBooks,
    moveToInbox,
    transcribe,
    file,
    openWith,
  }
})
