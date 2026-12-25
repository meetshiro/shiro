import {
  bookReading,
  proseToSave,
  readProse,
  type BinderNode,
  type BookReading,
  type ReadingPart,
  type ProseCounts,
  type ProseFinding,
  type ProseRange,
  type ProseReport,
  type ProseRule,
  type ProseSettings,
} from '@shiro/core'
import {
  proseCurrent,
  proseFix,
  proseReveal,
  proseStep,
  setProse,
  type ProseConfig,
  type ProseFocus,
  type ProseResult,
} from '@shiro/editor'
import type { EditorView } from '@tiptap/pm/view'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, triggerRef, watch } from 'vue'
import { proseEngine, type ProseEngine } from '../prose/engine'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** Saved scenes reach the book's word counts after this pause, so typing never waits on them. */
const BOOK_DELAY = 2000

/**
 * The prose report in Write: readability and style checks over the text being written, with no
 * model. One editor at a time reads (the scene, or the chapter or book as one text); the panel
 * shows what it found and moves through it. The counting happens in a worker, which also keeps
 * the whole book's word counts, scene by scene. Thresholds, word lists and the passages ignored
 * belong to the project.
 */
export const useProseStore = defineStore('prose', () => {
  const ui = useUiStore()
  const workspace = useWorkspaceStore()

  const result = shallowRef<ProseResult | null>(null)
  /** What the focus keeps bright; for this session only. */
  const focus = ref<ProseFocus | null>(null)
  /** The text read may be changed: a check that knows the fix offers it. */
  const canEdit = ref(false)
  /** The finding last stepped to, per check: "3 of 12". */
  const position = ref<{ rule: ProseRule; index: number; total: number } | null>(null)
  /** The finding being looked at, stepped to or clicked: the one "Ignore here" ignores. */
  const current = shallowRef<ProseFinding | null>(null)
  /** A check whose card the writer asked to see by clicking a passage. */
  const opened = ref<{ rule: ProseRule; n: number } | null>(null)

  const saved = ref(0)
  const settings = computed<ProseSettings>(() => {
    void saved.value
    void workspace.currentId
    return readProse(workspace.vault?.project ?? {})
  })
  const lang = computed(() => workspace.vault?.project.language ?? 'en')
  /** The Notebook's names and terms: never rare words. */
  const known = computed(() => {
    void workspace.worldVersion
    return workspace.world?.knownWords() ?? []
  })

  // ---- the worker, and the book it knows

  let engine: ProseEngine | null = null
  /** Each scene's Markdown as last sent: only scenes that changed are sent again. */
  const sent = new Map<string, string>()
  let sentFor: string | null = null
  /** Bumped when the book's counts change, so the open text is read again against them. */
  const revision = ref(0)
  const bookWords = ref(0)
  /** Each scene's counts for its reading grade, as the worker last read it (the Board's). */
  const counts = shallowRef(new Map<string, ProseCounts>())
  /** Every scene of the open book has been counted once. */
  const counted = ref(false)
  /** Views that show the book's grades (the Board's Reading level): the worker counts for them. */
  const watchers = ref(0)
  const wanted = computed(() => on.value || watchers.value > 0)
  let sentLang: string | null = null
  async function syncBook() {
    const v = workspace.vault
    if (!v || !wanted.value) return
    engine ??= proseEngine()
    if (sentFor !== workspace.currentId || sentLang !== v.project.language) {
      sent.clear()
      counts.value = new Map()
      counted.value = false
      sentFor = workspace.currentId
      sentLang = v.project.language
    }
    const changed: Record<string, string | null> = {}
    const ids = new Set<string>()
    let words = 0
    for (const s of v.scenes()) {
      ids.add(s.id)
      words += s.words
      const body = v.bodyOf(s.id)
      if (sent.get(s.id) === body) continue
      sent.set(s.id, body)
      changed[s.id] = body
    }
    for (const id of [...sent.keys()])
      if (!ids.has(id)) {
        sent.delete(id)
        changed[id] = null
      }
    bookWords.value = words
    if (!Object.keys(changed).length) return
    const from = engine
    const got = await engine.book(v.project.language, changed)
    // Another project opened meanwhile: its worker counts afresh.
    if (from !== engine) return
    for (const [id, c] of Object.entries(got))
      if (c) counts.value.set(id, c)
      else counts.value.delete(id)
    triggerRef(counts)
    counted.value = true
    revision.value++
  }
  /** The Board shows the book's grades: count them while it does. Returns the stop. */
  function watchGrades() {
    watchers.value++
    void syncBook()
    let stopped = false
    return () => {
      if (!stopped) watchers.value--
      stopped = true
    }
  }

  /** The open book's reading grades: each scene, each chapter as one text, the whole book. */
  const reading = computed<BookReading | null>(() => {
    void workspace.version
    const v = workspace.vault
    if (!v || !counted.value) return null
    const map = counts.value
    // Each chapter, those in parts too (Vault.outline); a part's own scenes read as one of its own.
    const o = v.outline()
    const group = (id: string, scenes: BinderNode[]) => ({ id, scenes: scenes.map((s) => s.id) })
    const chapters = [
      ...(o.loose.length ? [group(v.manuscript.id, o.loose)] : []),
      ...o.items.flatMap((i) =>
        i.kind === 'chapter'
          ? [group(i.node.id, v.scenes(i.node))]
          : i.kind === 'part'
            ? [
                ...(i.part.loose.length ? [group(i.part.node.id, i.part.loose)] : []),
                ...i.part.chapters.map((c) => group(c.id, v.scenes(c))),
              ]
            : [],
      ),
    ]
    return bookReading(chapters, (id) => map.get(id), v.project.language, settings.value)
  })
  /** Each scene's reading grade, by id, from `reading`. */
  const sceneReading = computed(() => {
    const out = new Map<string, ReadingPart>()
    for (const ch of reading.value?.chapters ?? []) for (const s of ch.scenes) out.set(s.id, s)
    return out
  })
  let bookTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    () => workspace.version,
    () => {
      clearTimeout(bookTimer)
      bookTimer = setTimeout(() => void syncBook(), BOOK_DELAY)
    },
  )

  /** The rest of the book is long enough to tell an overused word from a common one. */
  const hasBaseline = computed(
    () => !!result.value && bookWords.value >= result.value.report.stats.words * 2,
  )

  // ---- passages ignored where they are

  const ignored = ref<string[]>([])
  async function loadIgnored() {
    ignored.value = (await workspace.vault?.readProseIgnored()) ?? []
  }
  async function saveIgnored(ids: string[]) {
    ignored.value = ids
    await workspace.vault?.saveProseIgnored(ids)
  }
  /** Ignores the finding being looked at, there only: the same words in the same sentence. */
  async function ignoreHere() {
    const f = current.value
    if (!f || ignored.value.includes(f.id)) return
    current.value = null
    position.value = null
    await saveIgnored([...ignored.value, f.id])
  }
  const forgetIgnored = () => saveIgnored([])

  // ---- the editor that reads

  const on = computed(() => ui.markingProse)
  /** The first scene of the text being read: the scenes before it are what the reader met. */
  const readingFrom = ref<string | null>(null)
  const before = computed(() => {
    void workspace.version
    const v = workspace.vault
    const from = readingFrom.value
    if (!v || !from) return []
    const ids = v.scenes().map((s) => s.id)
    const at = ids.indexOf(from)
    return at > 0 ? ids.slice(0, at) : []
  })
  /**
   * The scene whose page is open, in a view that holds several: the report reads it alone, as
   * the panel says. Null on a chapter's or the book's page, which read all of the text.
   */
  const scene = ref<string | null>(null)
  const config = computed<ProseConfig>(() => ({
    on: on.value,
    scene: scene.value,
    lang: lang.value,
    settings: settings.value,
    dismissed: ignored.value,
    known: known.value,
    before: before.value,
    revision: revision.value,
    show: ui.prose.show,
    focus: focus.value,
  }))

  /** Counts the report in the worker; the editor calls it a moment after typing stops. */
  /** The report on a text, for a summary line: nothing is marked up. */
  async function summarize(text: string): Promise<ProseReport> {
    return analyze(text, config.value)
  }
  async function analyze(text: string, c: ProseConfig): Promise<ProseReport> {
    engine ??= proseEngine()
    return engine.analyze(text, {
      lang: c.lang,
      settings: c.settings ?? settings.value,
      dismissed: [...(c.dismissed ?? [])],
      known: [...(c.known ?? known.value)],
      before: [...(c.before ?? before.value)],
    })
  }

  let view: EditorView | null = null
  /** The editor that reads: Write's scene, or its continuous view. Notes beside it do not. */
  function attach(v: EditorView, from: string | null = null) {
    view = v
    readingFrom.value = from
    position.value = null
    current.value = null
    if (on.value) void syncBook()
    setProse(v, config.value)
  }
  /** The editor that reads now shows text from another first scene. */
  function readFrom(v: EditorView, from: string | null) {
    if (v === view) readingFrom.value = from
  }
  function detach(v: EditorView) {
    if (view !== v) return
    view = null
    result.value = null
  }
  function report(v: EditorView, r: ProseResult | null) {
    if (v !== view) return
    result.value = r
    canEdit.value = v.editable
    current.value = proseCurrent(v.state)
  }
  watch(wanted, (now) => now && void syncBook())
  watch(config, (c) => view && !view.isDestroyed && setProse(view, c))
  watch(
    () => workspace.currentId,
    () => {
      focus.value = null
      current.value = null
      void loadIgnored()
      // Another project: a fresh worker, with none of the last book's counts or paragraphs.
      engine?.dispose()
      engine = null
      sent.clear()
      sentFor = null
      counts.value = new Map()
      counted.value = false
      if (wanted.value) void syncBook()
    },
    { immediate: true },
  )

  function step(rule: ProseRule, dir: 1 | -1) {
    if (!view) return
    const s = proseStep(view, rule, dir)
    position.value = s && { rule, index: s.index, total: s.total }
    current.value = s?.mark ?? null
  }
  /** Writes the fix a check knows, for one finding or for all of them. How many were written. */
  function fix(rule: ProseRule, one: ProseFinding | null = null): number {
    if (!view?.editable) return 0
    const n = proseFix(view, rule, one)
    if (n) {
      current.value = null
      position.value = null
    }
    return n
  }
  function reveal(range: ProseRange) {
    if (!view) return
    position.value = null
    current.value = null
    proseReveal(view, range)
  }
  /** A highlighted passage was clicked: its check's card opens in the panel. */
  function clicked(mark: ProseFinding) {
    current.value = mark
    position.value = null
    opened.value = { rule: mark.rule, n: (opened.value?.n ?? 0) + 1 }
  }
  function toggle(rule: ProseRule) {
    const show = ui.prose.show.includes(rule)
      ? ui.prose.show.filter((r) => r !== rule)
      : [...ui.prose.show, rule]
    ui.setProse({ show })
  }

  async function save(next: ProseSettings) {
    const v = workspace.vault
    if (!v) return
    await v.saveProject({ prose: proseToSave(next, v.project) })
    saved.value++
  }

  return {
    result,
    scene,
    focus,
    position,
    current,
    opened,
    settings,
    lang,
    hasBaseline,
    reading,
    sceneReading,
    watchGrades,
    ignored,
    attach,
    readFrom,
    detach,
    report,
    analyze,
    summarize,
    canEdit,
    step,
    fix,
    reveal,
    clicked,
    toggle,
    save,
    ignoreHere,
    forgetIgnored,
  }
})
