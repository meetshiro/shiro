import {
  applySeriesImport,
  adoptBoardCanvas,
  changeFromPaths,
  HISTORY_DIR,
  findConflictCopies,
  mergeConflictCopies,
  snapshotVault,
  bookSummary,
  dailyTarget,
  duplicateVault,
  localDay,
  mentionMatcher,
  namesOf,
  netWords,
  ownWords,
  readCast,
  readJson,
  relink,
  renamedCast,
  shiroSeesMeta,
  spellingOf,
  indexBook,
  Vault,
  World,
  linkTarget,
  parseCalendar,
  vaultLabels,
  languageCode,
  mergeWords,
  readLexicon,
  typeOf,
  notebookRoot,
  type Calendar,
  type CopyPart,
  type ImportPlan,
  type CastMember,
  type DayStats,
  type Goals,
  type LabelDef,
  type ProjectSummary,
  type SeriesFile,
  type ShiroSees,
  type StoryIndex,
  type VaultFs,
  type LanguageWords,
  type LexWord,
  liftCustomKinds,
  readCustomKinds,
  applyMerge,
  planJoin,
  previewSide,
  rewriteEntryIds,
  undoMerge,
  undoRewrite,
  type MergeChoices,
  type MergePlan,
  type RewriteResult,
  tidyTrash,
  type CustomKind,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import {
  summarize,
  useBackend,
  type Backend,
  type GroupInfo,
  type WatchFrom,
} from '../backend/types'
import { bookDraftKey, forgetSparkDraft } from '../composables/useSparkDraft'
import { rememberSettingUp } from '../settingUpCache'
import { regionalWords, WorkerSpellChecker } from '../spell'
import { forgetCoverPictures } from '../coverPictures'
import { useAccountStore } from './account'
import { useEncryptionStore } from './encryption'
import { useDictionariesStore } from './dictionaries'
import { usePenNamesStore } from './pennames'
import { useRhythmStore } from './rhythm'
import { writerDays } from './writerDays'
import { carnetOn } from '../flags'

/**
 * The projects this device knows and the one that is open. The open vault is kept raw (not
 * reactive); `version` ticks whenever its binder changes so views can recompute.
 */
const SKILLS_DIR = '.shiro/skills'

/** Where Home's selection joins: a new series of this name, or the series this book is in. */
export type JoinTarget = { name: string } | { series: string }

/** One joining book in the review step: what its join would do. */
export interface JoinPreview {
  id: string
  title: string
  /** Its number in the series once joined. */
  number: number
  plan: MergePlan
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const backend = useBackend()
  /**
   * Shiro Cloud, when this app has it. For code that runs after a component's setup (an undo, a
   * restore), where `useBackend` has nothing to read the backend from.
   */
  const cloud = () => backend.cloud ?? null
  // Read which dictionaries are on this device while projects load, so Write knows at once.
  const dictionaries = useDictionariesStore()
  const projects = ref<ProjectSummary[]>([])
  const loaded = ref(false)
  const error = ref<string | null>(null)
  const currentId = ref<string | null>(null)
  const vault = shallowRef<Vault | null>(null)
  const version = ref(0)
  /** Ticks when files under .shiro/skills change outside Shiro. */
  const skillsVersion = ref(0)
  /** Ticks when an entry of the project's history is added or changes. */
  const historyVersion = ref(0)
  let unwatch: (() => void) | null = null
  let unhistory: (() => void) | null = null
  let unbus: (() => void) | null = null
  /** The scene the editor saved last, for plugins' `scene-saved` (docs/analysis section 20.3). */
  const saved = ref<{ scene: string; n: number } | null>(null)
  function editorSaved(scene: string) {
    saved.value = { scene, n: (saved.value?.n ?? 0) + 1 }
  }
  /** A project a newer Shiro wrote (docs/analysis section 25): opened with a notice to update. */
  const newerSchema = ref(false)

  const current = computed(() => {
    if (!vault.value || !currentId.value)
      return projects.value.find((p) => p.id === currentId.value) ?? null
    void version.value
    const base = projects.value.find((p) => p.id === currentId.value)
    return {
      ...summarize(vault.value, currentId.value),
      storage: base?.storage ?? 'local',
      series: base?.series,
      updatedAt: base?.updatedAt ?? '',
      ...(base?.sharedBy !== undefined ? { sharedBy: base.sharedBy } : {}),
      ...(base?.e2e ? { e2e: true as const } : {}),
    }
  })

  async function refresh() {
    try {
      projects.value = await backend.list()
      error.value = null
    } catch (e) {
      error.value = String(e)
    } finally {
      loaded.value = true
    }
  }

  /**
   * A book that is not one of the writer's, in memory, which `open` opens by its id like any other
   * (Edit template, docs/templates/README.md, “Edit template”): never listed, synced, backed up or
   * watched, and gone once let go (`letGo`).
   */
  const temporary = shallowRef<{ id: string; fs: VaultFs; title: string } | null>(null)
  function holdTemporary(t: { id: string; fs: VaultFs; title: string }) {
    temporary.value = markRaw(t)
  }
  /** Lets the temporary book go, closing it when it is open. */
  function letGo() {
    if (temporary.value && currentId.value === temporary.value.id) close()
    temporary.value = null
  }

  /** Opens a project by id. Resolves false when the project does not exist. */
  async function open(id: string): Promise<boolean> {
    if (currentId.value === id && vault.value) return true
    const temp = temporary.value?.id === id ? temporary.value : null
    const known = loaded.value
    if (!known) await refresh()
    let summary = projects.value.find((p) => p.id === id)
    if (temp) return openTemporary(temp)
    // The list was read before this book was in it (just signed in, or made on another device).
    if (!summary && known) {
      await refresh()
      summary = projects.value.find((p) => p.id === id)
    }
    if (!summary) return false
    if (summary.e2e) {
      // An end-to-end encrypted book opens on an unlocked device only (docs/sync/e2e.md): the
      // writer sets encryption up or unlocks first, and its own title comes with the key.
      if (!(await useEncryptionStore().ready())) return false
      summary = projects.value.find((p) => p.id === id) ?? summary
    }
    close()
    const v = await Vault.open(await backend.fs(id), summary.title)
    // The project's history (docs/history): on for the book the writer works in, with their name
    // on each change in a shared one.
    v.history.enabled = true
    if (summary.storage === 'cloud') {
      const a = useAccountStore().account
      v.history.by = a ? a.name || a.email.split('@')[0] : undefined
    }
    unhistory = v.history.onChange(() => historyVersion.value++)
    vault.value = markRaw(v)
    currentId.value = id
    await loadWorld()
    // The Board's one canvas, from before whiteboards, becomes a whiteboard of the World. A reader
    // of a shared book may not write: it waits for someone who may.
    // It keeps the name it had on the Board, and the book's in a series' shared World.
    const w0 = world.value
    const was = {
      en: 'Canvas',
      fr: 'Toile',
      de: 'Leinwand',
      es: 'Lienzo',
      hi: 'कैनवास',
      ja: 'キャンバス',
    }[v.project.language]
    if (w0)
      await adoptBoardCanvas(v.fs, w0, w0.fs === v.fs ? was : `${was}, ${v.project.title}`)
        .then((made) => made && worldVersion.value++)
        .catch(() => undefined)
    // The book's copy of its pen name, brought up to date from the writer's list.
    await usePenNamesStore().syncOpen()
    version.value++
    void refreshToday()
    backend.touch?.(id)
    backend.backups?.opened(id)
    // What the trash has kept past the book's days goes for good (Publish › Trash), the series'
    // World's trash too. A reader of a shared book may not: nothing happens.
    // Only on the owner's devices: a co-author never empties the shared trash (never lose a file).
    if (current.value?.sharedBy === undefined) {
      void tidyTrash(v.fs, v.project).catch(() => undefined)
      const wfs = world.value?.fs
      if (wfs && wfs !== v.fs) void tidyTrash(wfs, v.project).catch(() => undefined)
    }
    newerSchema.value = v.newerSchema
    // A co-author's or another device's change moves the UI's counters; Shiro's own views
    // already move them, and a save from the editor must not redraw the editor under the caret.
    unbus = v.changes.on((c) => {
      if (c.origin !== 'sync' && c.origin !== 'co-author' && c.origin !== 'external') return
      // Entries another History wrote (an agent through Shiro Cloud, another device): this one
      // had them read when the book opened, so the news of what agents did, the history list and
      // the Board's marks would wait for the book to open again.
      if (c.files.some((f) => f.startsWith(`${HISTORY_DIR}/`))) void v.history.reread(c.files)
      if (c.origin === 'external') return
      if (c.scenes.length || c.files.length) version.value++
      if (c.entries.length) worldVersion.value++
    })
    // Conflict copies another sync tool left while the book was closed (section 5.2).
    if (summary.storage === 'local')
      void findConflictCopies(v.fs).then((copies) => mergeConflictCopies(v.fs, copies))
    if (backend.watch) {
      let rescan: ReturnType<typeof setTimeout> | null = null
      let waiting: { paths: Set<string>; typed: Set<string> } = {
        paths: new Set(),
        typed: new Set(),
      }
      /** Files changed outside Shiro: read again, then one event on the bus (section 10.1). */
      const outside = async (paths: string[], from: WatchFrom = {}) => {
        const norm = paths.map((p) => p.replace(/\\/g, '/'))
        // A skill folder dropped into .shiro/skills shows up without reopening the project.
        if (norm.some((p) => p.startsWith(SKILLS_DIR))) skillsVersion.value++
        if (norm.every((p) => p.startsWith(SKILLS_DIR))) return
        const w = world.value
        if (from.sync) {
          // A cloud project: another device's or co-author's change. The open editor follows
          // live text itself; the binder is read again once the burst is over.
          norm.forEach((p) => waiting.paths.add(p))
          from.typed?.forEach((p) => waiting.typed.add(p))
          if (rescan) clearTimeout(rescan)
          rescan = setTimeout(() => {
            rescan = null
            const batch = waiting
            waiting = { paths: new Set(), typed: new Set() }
            void (async () => {
              if (vault.value !== v) return
              const before = snapshotVault(v)
              await v.scan()
              const all = [...batch.paths]
              await (w?.carnet ? w.scanPaths(all) : w?.scan())
              const typed = all.filter((p) => batch.typed.has(p))
              const rest = all.filter((p) => !batch.typed.has(p))
              const entryAt = (p: string) => w?.list().find((e) => e.path === p)?.id
              if (typed.length)
                v.changes.emit({
                  ...changeFromPaths(v, before, typed, entryAt),
                  origin: 'co-author',
                })
              if (rest.length)
                v.changes.emit({ ...changeFromPaths(v, before, rest, entryAt), origin: 'sync' })
            })()
          }, 1000)
          return
        }
        // Folders another tool syncs: conflict copies of Shiro's files merge into them.
        const fs = from.group
          ? (groups.value.find((g) => g.file.level === from.group)?.fs ?? null)
          : v.fs
        if (fs) await mergeConflictCopies(fs, norm)
        const before = snapshotVault(v)
        await v.scan()
        // A Carnet's World is the whole project: it reads again only the pages that changed.
        await (w?.carnet && !from.group ? w.scanPaths(norm) : w?.scan())
        // Paths from the series' folder are relative to it, as the World's are.
        const entryAt = (p: string) => w?.list().find((e) => e.path === p)?.id
        const change = from.group
          ? {
              scenes: [],
              entries: norm.map(entryAt).filter((x): x is string => !!x),
              files: norm,
              text: false,
            }
          : changeFromPaths(v, before, norm, entryAt)
        v.changes.emit({ ...change, origin: 'external' })
        version.value++
        worldVersion.value++
        // Only a change to the book's own files reloads the open scene.
        if (!norm.every((p) => p.startsWith('.shiro/'))) externalChange.value++
      }
      unwatch = await backend.watch(id, (paths, from) => void outside(paths, from))
    }
    return true
  }

  /** The temporary book: its own World, no series, nothing the backend keeps. */
  async function openTemporary(t: { id: string; fs: VaultFs; title: string }): Promise<boolean> {
    close()
    const v = await Vault.open(t.fs, t.title)
    vault.value = markRaw(v)
    currentId.value = t.id
    await loadWorld()
    newerSchema.value = false
    version.value++
    void refreshToday()
    return true
  }

  // ---------------------------------------------------------------- World and series

  /** The series, then the universe, that hold the open project. Empty for a standalone. */
  const groups = shallowRef<GroupInfo[]>([])
  /** The World (or Research) of the highest level that exists: universe, series or the book. */
  const world = shallowRef<World | null>(null)
  /** Ticks whenever an entry, board or the style sheet changes. */
  const worldVersion = ref(0)
  /** The writer's own kinds (`.shiro/kinds`), kept beside the World they belong to. */
  const customKinds = shallowRef<CustomKind[]>([])
  async function loadCustomKinds() {
    const w = world.value
    customKinds.value = w ? markRaw(await readCustomKinds(w.fs)) : []
  }
  /** Which book's truth World shows; the open book by default. */
  const asOfBook = ref<number | null>(null)

  const series = computed(() => groups.value.find((g) => g.file.level === 'series') ?? null)
  const universe = computed(() => groups.value.find((g) => g.file.level === 'universe') ?? null)
  /** The open book's number in its series, from 1. */
  const bookIndex = computed(() => {
    const s = series.value
    if (!s) return null
    const i = s.members.filter((m) => m.kind === 'book').findIndex((m) => m.id === currentId.value)
    return i >= 0 ? i + 1 : null
  })
  /**
   * The book's folder from the root of the series or universe that holds its World, for paths on
   * whiteboards; empty for a standalone book.
   */
  const canvasPrefix = computed(() => {
    const s = series.value
    const book = s?.members.find((m) => m.kind === 'book' && m.id === currentId.value)
    if (!s || !book) return ''
    const u = universe.value
    if (!u) return book.folder
    const own = u.members.find((m) => m.kind === 'series' && m.title === s.file.name)
    return own ? `${own.folder}/${book.folder}` : book.folder
  })
  /** Ticks when Shiro changed a whiteboard's cards, so the open whiteboard joins them in. */
  const canvasVersion = ref(0)
  const worldOwner = computed(() =>
    universe.value
      ? { level: 'universe' as const, name: universe.value.file.name }
      : series.value
        ? { level: 'series' as const, name: series.value.file.name }
        : { level: 'book' as const, name: vault.value?.project.title ?? '' },
  )

  async function loadWorld() {
    const v = vault.value
    const id = currentId.value
    if (!v || !id) return
    groups.value = markRaw(temporary.value?.id === id ? [] : ((await backend.groups?.(id)) ?? []))
    // Series-first fields (docs/analysis 4.3): the book reads the series' definitions.
    v.series = groups.value.find((g) => g.file.level === 'series')?.file ?? null
    const owner = groups.value[groups.value.length - 1]
    // A series made before the custom kinds went up with the World left them in the book. Not
    // moved now (a read-only folder): they stay where they are and are tried again next time.
    if (owner) await liftCustomKinds(v.fs, owner.fs).catch(() => [])
    const root = notebookRoot(v.project)
    const w = await World.open(owner?.fs ?? v.fs, root)
    // Each change to an entry is History, and an event on the bus (docs/analysis 10.1, 11.6).
    w.history = v.history
    w.bus = v.changes
    w.origin = () => v.origin()
    world.value = markRaw(w)
    await loadCustomKinds()
    asOfBook.value = bookIndex.value
    worldVersion.value++
    void loadEarlier()
    void loadSeriesVaults()
  }

  /**
   * The book's calendar (docs/analysis 18.2): the calendar entry the project names, else the one
   * the series names; null for ISO dates and `Day N`. The vault reads story times in it.
   */
  const calendar = computed<Calendar | null>(() => {
    void worldVersion.value
    void version.value
    const v = vault.value
    const w = world.value
    if (!v || !w) return null
    const ref =
      v.project.calendar ?? (typeof v.series?.calendar === 'string' ? v.series.calendar : undefined)
    if (!ref) return null
    const e = w.find(linkTarget(ref) ?? ref)
    if (!e || e.kind !== 'calendar') return null
    const c = parseCalendar(e.data, e.name, e.id).calendar
    return c ? markRaw(c) : null
  })
  watch(
    calendar,
    (c) => {
      if (vault.value) vault.value.calendar = c
    },
    { immediate: true },
  )

  /** Summaries of the series' books before the open one, for Shiro across books. */
  const earlier = shallowRef<{ book: number; title: string; summary: string }[]>([])
  async function loadEarlier() {
    const s = series.value
    const n = bookIndex.value
    earlier.value = []
    if (!s || !n || n < 2) return
    const books = s.members.filter((m) => m.kind === 'book').slice(0, n - 1)
    const out = await Promise.all(
      books.map(async (m, i) => {
        let summary = ''
        try {
          if (m.id) summary = bookSummary(await Vault.open(await backend.fs(m.id)))
        } catch {
          // A book that cannot be opened is left out.
        }
        return { book: i + 1, title: m.title, summary }
      }),
    )
    if (series.value === s) earlier.value = out.filter((x) => x.summary)
  }

  /**
   * The series' other books, opened read-only for the story index and for checks and views over
   * the series (docs/analysis 4.3). A book whose folder is not on this device is left out.
   */
  const seriesVaults = shallowRef<Map<string, Vault>>(new Map())
  async function loadSeriesVaults() {
    const s = series.value
    const out = new Map<string, Vault>()
    if (s)
      await Promise.all(
        s.members
          .filter((m) => m.kind === 'book' && m.id && m.id !== currentId.value)
          .map(async (m) => {
            try {
              out.set(m.id!, await Vault.open(await backend.fs(m.id!)))
            } catch {
              // Not on this device, or unreadable: the index goes without it.
            }
          }),
      )
    if (series.value === s) seriesVaults.value = out
  }

  /** The open book's vault and the series' others, in reading order. */
  function storyVaults(): Vault[] {
    const v = vault.value
    if (!v) return []
    const s = series.value
    if (!s) return [v]
    return s.members
      .filter((m) => m.kind === 'book' && m.id)
      .flatMap((m) => (m.id === currentId.value ? [v] : (seriesVaults.value.get(m.id!) ?? [])))
  }

  /** Positions for facts that change from a scene: the series' books, its orders by book id. */
  function storyIndexNow(): StoryIndex {
    const vaults = storyVaults()
    const s = series.value
    // Orders name books by folder; the index by project id.
    const byFolder = new Map(
      s?.members.flatMap((m) => {
        const bv =
          m.id === currentId.value ? vault.value : m.id ? seriesVaults.value.get(m.id) : null
        return bv ? [[m.folder, bv.project.id] as const] : []
      }) ?? [],
    )
    const ids = (folders: string[] | undefined) =>
      folders?.map((f) => byFolder.get(f)).filter((x): x is string => !!x)
    // A book not on this device keeps its place, empty, so "book 2" stays book 2 (7.2).
    const books = s
      ? s.members
          .filter((m) => m.kind === 'book')
          .map((m) => {
            const bv =
              m.id === currentId.value ? vault.value : m.id ? seriesVaults.value.get(m.id) : null
            return bv
              ? indexBook(bv)
              : { id: m.id ?? `folder:${m.folder}`, title: m.title, scenes: [] }
          })
      : vaults.map(indexBook)
    return {
      books,
      ...(s?.file.chronology ? { chronology: ids(s.file.chronology) } : {}),
      ...(s?.file.releases
        ? {
            release: ids(
              [...s.file.releases]
                .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
                .map((r) => r.folder),
            ),
          }
        : {}),
    }
  }

  /** Call after any change made through the World. Refreshes the spellchecker's names too. */
  function touchWorld() {
    worldVersion.value++
    // A Carnet's World rewrote links in other pages when one was renamed or moved (`relinked`):
    // a page open in an editor reads its text again.
    const w = world.value
    if (w?.relinked.length) {
      w.relinked = []
      textChange.value++
    }
    void speller?.add(...(world.value?.knownWords() ?? []))
  }

  /** The open book's cast: entries it uses, each with a role in this book. */
  const cast = computed<CastMember[]>(() => {
    void version.value
    return readCast(vault.value?.project.cast)
  })
  async function setCast(list: CastMember[]) {
    await vault.value?.saveProject({ cast: list })
    version.value++
  }

  /** Names and aliases of every entry, matched in the text. */
  const matcher = computed(() => {
    void worldVersion.value
    return mentionMatcher(world.value?.list() ?? [])
  })

  /** Text of every book in the series (the open one from memory), for appearances across books. */
  async function seriesDocs(): Promise<
    { book: number; id: string | null; docs: { id: string; body: string }[] }[]
  > {
    const v = vault.value
    if (!v) return []
    const docs = (vault: Vault) =>
      vault.scenes().map((n) => ({ id: n.id, body: vault.bodyOf(n.id) }))
    const s = series.value
    if (!s) return [{ book: 1, id: currentId.value, docs: docs(v) }]
    const books = s.members.filter((m) => m.kind === 'book')
    return Promise.all(
      books.map(async (m, i) => {
        if (m.id === currentId.value) return { book: i + 1, id: m.id, docs: docs(v) }
        if (!m.id) return { book: i + 1, id: null, docs: [] }
        try {
          return { book: i + 1, id: m.id, docs: docs(await Vault.open(await backend.fs(m.id))) }
        } catch {
          return { book: i + 1, id: m.id, docs: [] }
        }
      }),
    )
  }

  async function startSeries(name: string) {
    const id = currentId.value
    if (!id || !backend.startSeries) return
    const next = await backend.startSeries(id, name)
    close()
    await refresh()
    await open(next)
  }

  /** Changes the series file (`.shiro/series.json`); every book in the series sees it. */
  async function saveSeries(patch: Partial<SeriesFile>) {
    const s = series.value
    if (!s) return
    const file = { ...s.file, ...patch }
    await s.fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    groups.value = markRaw(groups.value.map((g) => (g === s ? { ...g, file } : g)))
    if (vault.value) vault.value.series = file
    version.value++
  }

  /** After something else wrote the series file through the open book (its fields, 4.3). */
  function seriesWritten() {
    const s = series.value
    const v = vault.value
    if (!s || !v?.series) return
    const file = { ...s.file, ...(v.series as Partial<SeriesFile>) }
    groups.value = markRaw(groups.value.map((g) => (g === s ? { ...g, file } : g)))
  }

  /** Adds a book to the open series; `fill` sets it up (a template) instead of an empty book. */
  async function addBook(
    title: string,
    fill?: (fs: VaultFs) => Promise<unknown>,
  ): Promise<string | null> {
    const s = series.value
    const v = vault.value
    if (!s || !v || !backend.addBook) return null
    const id = await backend.addBook(s, {
      title,
      type: typeOf(v.project),
      language: v.project.language,
      ...(fill ? { fill } : {}),
    })
    await refresh()
    groups.value = markRaw((await backend.groups?.(currentId.value!)) ?? [])
    return id
  }

  /**
   * The writer's other projects for the adapt tool (docs/script, "Adapt"): opens one by its
   * project.json id, and makes the script project beside the open book, in its series when it has
   * one (so the two share the World), else standalone with a World of its own.
   */
  /** Projects by their project.json id, as read: links between projects (an adaptation) use it. */
  const projectIds = new Map<string, string>()
  /** The id on this list of the project whose project.json id is `pid`, if this device has it. */
  async function findProject(pid: string): Promise<string | null> {
    if (vault.value?.project.id === pid && currentId.value) return currentId.value
    if (!loaded.value) await refresh()
    const known = projectIds.get(pid)
    if (known && projects.value.some((p) => p.id === known)) return known
    for (const p of projects.value) {
      if ([...projectIds.values()].includes(p.id)) continue
      try {
        const fs = await backend.fs(p.id)
        const id = (JSON.parse(await fs.read('.shiro/project.json')) as { id?: string }).id
        if (id) projectIds.set(id, p.id)
        if (id === pid) return p.id
      } catch {
        // A project that can't be read is not the one.
      }
    }
    return null
  }

  function scriptProjects() {
    const openOne = async (summary: string) => {
      const p = projects.value.find((x) => x.id === summary)
      return p ? markRaw(await Vault.open(await backend.fs(summary), p.title)) : null
    }
    return {
      async open(id: string): Promise<Vault | null> {
        if (vault.value?.project.id === id) return vault.value
        const summary = await findProject(id)
        return summary ? openOne(summary) : null
      },
      async create(o: {
        title: string
        format: 'screenplay' | 'stage-play'
        language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      }): Promise<{ vault: Vault; shared: boolean }> {
        const s = series.value
        const opts = {
          title: o.title,
          type: 'novel' as const,
          language: o.language,
          book: { format: o.format },
        }
        let id: string | null
        const shared = !!(s && backend.addBook)
        if (s && backend.addBook) {
          id = await backend.addBook(s, opts)
          groups.value = markRaw((await backend.groups?.(currentId.value!)) ?? [])
        } else {
          const here = projects.value.find((p) => p.id === currentId.value)
          id = await backend.create({
            ...opts,
            ...(here ? { storage: here.storage, ...(here.e2e ? { e2e: true } : {}) } : {}),
          })
        }
        if (!id) throw new Error('The script project was not made.')
        await refresh()
        const made = await openOne(id)
        if (!made) throw new Error('The script project was not made.')
        projectIds.set(made.project.id, id)
        return { vault: made, shared }
      },
    }
  }

  /** The scene last open in Write, ringed on the Board. */
  const lastScene = ref<string | null>(null)

  /** Ticks when files change outside Shiro, so the open scene can reload. */
  const externalChange = ref(0)
  /** Ticks when Shiro itself rewrites scene text outside the editor (replace, restore). */
  const textChange = ref(0)

  /**
   * The writer's own words today in the open project, for the goal ring: words accepted from
   * Shiro are not theirs, and cutting never lowers it.
   */
  const today = ref(0)
  /** Today's full tally: the writer's words, Shiro's, the cut and the final change. */
  const todayStats = ref<DayStats>({ added: 0, removed: 0 })
  /** The open project's words added and removed per day, as of the last save. */
  const days = ref<Record<string, DayStats>>({})
  /** Ticks when today's words reach the daily goal while the writer works (the heron's flight). */
  const goalReached = ref(0)
  /**
   * The share of its target the open book just passed while the writer worked (a quarter, half,
   * three quarters, or all of it), with a tick so the same share twice is told twice.
   */
  const bookMark = ref<{ share: number; at: number } | null>(null)
  let counted: Vault | null = null
  let countedWords = 0
  async function refreshToday() {
    const v = vault.value
    // Only a count that rises in the same project counts, never the first one after opening it.
    const same = !!v && counted === v
    const below = same && today.value < dailyGoal.value
    const stats = v ? await v.dayStats() : {}
    if (vault.value !== v) return
    const d = stats[localDay()]
    days.value = stats
    today.value = ownWords(d)
    todayStats.value = d ? { ...d } : { added: 0, removed: 0 }
    if (below && dailyGoal.value > 0 && today.value >= dailyGoal.value) goalReached.value++
    const words = v?.words ?? 0
    const target = goals.value.target ?? 0
    if (same && target > 0)
      for (const share of [0.25, 0.5, 0.75, 1])
        if (countedWords < share * target && words >= share * target)
          bookMark.value = { share, at: (bookMark.value?.at ?? 0) + 1 }
    countedWords = words
    counted = v
  }
  /**
   * Takes the book's words as they are now as counted, so text that came in all at once (an
   * upload, its undo) never reads as a quarter, a half or all of the book's target reached.
   */
  function settleWords() {
    const v = vault.value
    if (!v || counted !== v) return
    countedWords = v.words
  }

  /**
   * The project's scene labels, in menu order. Read once here for every card and menu: a project
   * that never saved its own list shows the old default labels its scenes use (`labelsFor`).
   */
  const labels = computed<LabelDef[]>(() => {
    void version.value
    return vault.value ? vaultLabels(vault.value) : []
  })

  const goals = computed<Goals>(() => {
    void version.value
    return (vault.value?.project.goals as Goals | undefined) ?? {}
  })
  /**
   * Today's target: the book's words a day (a session, in a weekly rhythm), or the words left spread
   * over the writing days or sessions to the deadline.
   */
  const dailyGoal = computed(() => {
    void version.value
    // The book's words at the start of the day are today's words less the day's final change.
    return dailyTarget(
      goals.value,
      vault.value?.words ?? 0,
      localDay(),
      Math.max(0, netWords(todayStats.value)),
      // Sessions already this week are the writer's, from every book.
      { rhythm: useRhythmStore().rhythm, days: writerDays.value },
    )
  })
  async function setGoals(g: Goals) {
    await vault.value?.saveProject({ goals: g })
    version.value++
    await refreshToday()
  }

  /**
   * The open project's spellchecker, started the first time Write needs it. Null until the
   * dictionary for the project's spelling is on this device (downloaded from Settings).
   */
  let speller: WorkerSpellChecker | null = null
  let spellerFor: string | null = null
  async function spellChecker(): Promise<WorkerSpellChecker | null> {
    const v = vault.value
    if (!v || typeof Worker === 'undefined') return null
    // A new spelling, or a dictionary downloaded or removed, starts a new checker.
    const spelling = spellingOf(v.project)
    const key = `${currentId.value}:${spelling}:${dictionaries.version}`
    if (speller && spellerFor === key) return speller
    speller?.dispose()
    speller = spellerFor = null
    // Without its dictionary there is no checker: Write offers the download instead.
    const files = (await dictionaries.has(spelling)) ? await dictionaries.files(spelling) : null
    if (!files || vault.value !== v) return null
    speller = new WorkerSpellChecker(
      files,
      [...(await v.readDictionary()), ...(world.value?.knownWords() ?? [])],
      regionalWords(spelling),
    )
    spellerFor = key
    return speller
  }
  /** The World's invented languages, by code, for the spellchecker and look-ups in Write. */
  const languages = computed(() => {
    void worldVersion.value
    return new Map<string, LanguageWords>((world.value?.languages() ?? []).map((l) => [l.code, l]))
  })
  /** Adds a word to the lexicon of the language with this code (replacing one spelled the same). */
  async function addToLexicon(code: string, word: LexWord) {
    const w = world.value
    const e = w?.list('language').find((x) => languageCode(x) === code)
    if (!w || !e) return
    await w.update(e.id, { lexicon: mergeWords(readLexicon(e.data), [word]) })
    touchWorld()
  }
  async function addToDictionary(word: string) {
    // The spellchecker first, so text typed while the file is written is not underlined.
    await speller?.add(word)
    await vault.value?.addToDictionary(word)
  }

  function close() {
    if (currentId.value && currentId.value !== temporary.value?.id)
      backend.backups?.closed(currentId.value)
    speller?.dispose()
    speller = spellerFor = null
    unwatch?.()
    unwatch = null
    unhistory?.()
    unhistory = null
    unbus?.()
    unbus = null
    newerSchema.value = false
    vault.value = null
    world.value = null
    groups.value = []
    currentId.value = null
    lastScene.value = null
  }

  /** Call after any binder change made through the vault. */
  /** Sets what Shiro sees of a scene or note: always, when asked, or never. */
  async function setShiroSees(id: string, s: ShiroSees) {
    const v = vault.value
    if (!v?.node(id)) return
    await v.updateMeta(id, shiroSeesMeta(s))
    touch()
  }
  function touch() {
    version.value++
  }

  /** A book's files to change from Home: the open book's own vault, else the book opened for it. */
  async function bookVault(id: string): Promise<Vault> {
    if (currentId.value === id && vault.value) return vault.value
    return Vault.open(await backend.fs(id))
  }

  /**
   * Renames a book from Home: its project file takes the new title, as Publish › Details would,
   * so a cloud book's other devices and Shiro Cloud learn it with the book. Its folder keeps its
   * name. Resolves false when there was nothing to change.
   */
  async function retitle(id: string, title: string): Promise<boolean> {
    const next = title.trim()
    const p = projects.value.find((x) => x.id === id)
    if (!p || !next || next === p.title) return false
    const v = await bookVault(id)
    await v.saveProject({ title: next })
    if (v === vault.value) touch()
    await refresh()
    return true
  }

  /** Links in the text changed on disk: open editors read them again. */
  function relinked(changed: string[]) {
    if (!changed.length) return
    textChange.value++
    if (changed.some((id) => world.value?.get(id))) touchWorld()
  }
  /**
   * Renames a scene, note or folder, and points the wikilinks to a scene or note at its new
   * title, in every scene, note and entry.
   */
  async function renameDoc(id: string, title: string) {
    const v = vault.value
    const n = v?.node(id)
    if (!v || !n) return
    const from = n.kind === 'folder' ? [] : namesOf(n)
    await v.rename(id, title)
    relinked(from.length ? await relink(v, world.value, from, title) : [])
    touch()
  }
  /** Renames a World or Research entry, its wikilinks following it. */
  async function renameEntry(id: string, name: string) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e) return
    const from = namesOf({ title: e.name, path: e.path })
    await w.rename(id, name)
    relinked(await relink(vault.value, w, from, name))
    await recast(from, name)
    touchWorld()
  }
  /**
   * A renamed entry keeps its place and role in the cast, which names it (project.json `cast`): in
   * the open book and, as the series shares its World, in the series' other books on this device.
   */
  async function recast(from: string[], to: string) {
    const here = renamedCast(vault.value?.project.cast, from, to)
    if (here) await setCast(here)
    const books = series.value?.members.filter(
      (m) => m.kind === 'book' && m.id && m.id !== currentId.value,
    )
    await Promise.all(
      (books ?? []).map(async (m) => {
        try {
          const fs = await backend.fs(m.id!)
          const file = await readJson<{ cast?: unknown } | null>(fs, '.shiro/project.json', null)
          const cast = renamedCast(file?.cast, from, to)
          if (!cast) return
          // The book opened for the series' index saves it, so it has it too.
          await (seriesVaults.value.get(m.id!) ?? (await Vault.open(fs))).saveProject({ cast })
        } catch {
          // Not on this device, or unreadable: that book's cast stays as it was.
        }
      }),
    )
  }

  /**
   * Makes a project. With `series`, it becomes book 1 of a new series of that name (Home's New
   * series), on this device or on Shiro Cloud as the book is. Returns its id after the move.
   */
  async function create(
    opts: Parameters<Backend['create']>[0],
    more: { series?: string } = {},
  ): Promise<string | null> {
    let id = await backend.create(opts)
    if (id && more.series && backend.startSeries) {
      // A series that could not start leaves the book standalone, made and listed: "Make this
      // book 1 of a series" on its menu tries again, and the writer does not get a second copy.
      id = await backend.startSeries(id, more.series).catch(() => id)
    }
    if (id) await refresh()
    return id
  }

  /** Whether this platform can make a series: an imported one is made with the same calls. */
  const canMakeSeries = !!(backend.startSeries && backend.addBook && backend.groups)

  /**
   * Imports a whole series (a plan from `planImport` with a series picked): book 1 as a project,
   * the series around it, then its other books, as Home makes a series. Returns book 1's id.
   */
  async function importSeries(plan: ImportPlan, title: string): Promise<string | null> {
    const { startSeries, addBook, groups } = backend
    if (!startSeries || !addBook || !groups) throw new Error('Series cannot be made here')
    let first = ''
    const seriesOf = async () => {
      const g = (await groups.call(backend, first)).find((x) => x.file.level === 'series')
      if (!g) throw new Error('The series was not made')
      return g
    }
    try {
      return await applySeriesImport(
        plan,
        {
          create: async (b, fill) => {
            const id = await backend.create({ ...b, fill })
            if (!id) throw new Error('Cancelled')
            return id
          },
          start: async (id, name) => {
            first = await startSeries.call(backend, id, name)
            return { id: first, fs: (await seriesOf()).fs }
          },
          // A fresh look at the series each time: a backend adds the book to the list it is given.
          add: async (b, fill) => addBook.call(backend, await seriesOf(), { ...b, fill }),
        },
        { title },
      )
    } finally {
      await refresh()
    }
  }

  /** The question Open folder asks of a folder that is not a Shiro project yet (HomeView). */
  const openingAs = ref<{
    guess: 'carnet' | 'book'
    answer: (k: 'carnet' | 'book' | null) => void
  } | null>(null)
  async function openFolder(): Promise<string | null> {
    const id =
      (await backend.openFolder?.(
        // With the Carnet hidden (flags.ts), a new folder opens as a book without a question.
        carnetOn
          ? (guess) => new Promise((answer) => (openingAs.value = { guess, answer }))
          : async () => 'book',
      )) ?? null
    openingAs.value = null
    if (id) await refresh()
    return id
  }

  /**
   * Copies a project next to the original (same storage) under a new title, without the parts in
   * `leave`. Returns the copy's id.
   */
  async function duplicate(
    id: string,
    title: string,
    leave: readonly CopyPart[] = [],
  ): Promise<string | null> {
    const copy = await copyOne(id, title, leave)
    if (copy) await refresh()
    return copy
  }

  /**
   * Copies several projects at once (Home's selection), each whole, next to its original, and reads
   * the list once at the end. `title` names each copy; `step` hears how many are done. Returns the
   * ids that could not be copied.
   */
  async function duplicateMany(
    ids: string[],
    title: (p: ProjectSummary) => string,
    step?: (done: number) => void,
  ) {
    const failed: string[] = []
    let done = 0
    for (const id of ids) {
      const p = projects.value.find((x) => x.id === id)
      try {
        if (!p || !(await copyOne(id, title(p)))) throw new Error('Not copied')
      } catch {
        failed.push(id)
      }
      step?.(++done)
    }
    await refresh()
    return failed
  }

  async function copyOne(id: string, title: string, leave: readonly CopyPart[] = []) {
    const p = projects.value.find((x) => x.id === id)
    if (!p) return null
    const from = await backend.fs(id)
    return backend.create({
      title,
      type: p.type,
      language: p.language,
      storage: p.storage,
      // A copy of an encrypted book is encrypted too.
      ...(p.e2e ? { e2e: true } : {}),
      fill: (to) => duplicateVault(from, to, title, leave),
    })
  }

  /**
   * Takes a project off this list: a local folder is forgotten and stays on disk, a cloud project
   * is deleted, and a shared one is left (the owner keeps it).
   */
  async function remove(id: string) {
    const p = projects.value.find((x) => x.id === id)
    if (!p) return
    await takeOff(p)
    await refresh()
  }

  /**
   * Takes several projects off this list at once (Home's selection), each as `remove` would, and
   * reads the list once at the end. Returns the ids that could not be taken off; the others are.
   */
  async function removeMany(ids: string[]) {
    const failed: string[] = []
    for (const id of ids) {
      const p = projects.value.find((x) => x.id === id)
      if (!p) continue
      try {
        await takeOff(p)
      } catch {
        failed.push(id)
      }
    }
    await refresh()
    return failed
  }

  // ---------------------------------------------------------------- joining books into a series

  /** The folder a book gets inside a series: its own folder's name (desktop) or its title. */
  function joinFolder(id: string, title: string, taken: Set<string>) {
    const at = backend.location?.(id)
    const own = at
      ? (at
          .replace(/[\\/]+$/, '')
          .split(/[\\/]/)
          .pop() ?? title)
      : title
    const base = own.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Book'
    let folder = base
    for (let n = 2; taken.has(folder); n++) folder = `${base} ${n}`
    taken.add(folder)
    return folder
  }

  /** A book's folder from the root of its World's owner, for whiteboard paths (`canvasPrefix`). */
  function joinPrefix(groupsOf: GroupInfo[], folder: string) {
    const s = groupsOf.find((g) => g.file.level === 'series')
    const u = groupsOf.find((g) => g.file.level === 'universe')
    const own = u?.members.find((m) => m.kind === 'series' && m.title === s?.file.name)
    return own ? `${own.folder}/${folder}` : folder
  }

  async function seriesAround(id: string) {
    const all = (await backend.groups?.(id)) ?? []
    const s = all.find((g) => g.file.level === 'series')
    if (!s) throw new Error('Not in a series')
    return { series: s, all }
  }

  /**
   * What joining these books would do, book by book, in this order (Home's Make a series and Add
   * to a series, docs/series/joining-books.md). Each book is planned against the series as the
   * books before it leave it, with their answers, in memory: nothing is written. With `name`, the
   * first book starts the series and is not planned.
   */
  async function previewJoin(
    target: JoinTarget,
    books: { id: string; choices?: MergeChoices }[],
  ): Promise<JoinPreview[]> {
    const make = 'name' in target
    const first = make ? books[0] : undefined
    const base = make ? await backend.fs(first!.id) : (await seriesAround(target.series)).series.fs
    const preview = await previewSide(base)
    const known = make ? null : await seriesAround(target.series)
    const taken = new Set(known?.series.members.map((m) => m.folder) ?? [])
    let number = known ? known.series.members.filter((m) => m.kind === 'book').length : 0
    if (first) {
      const p = projects.value.find((x) => x.id === first.id)
      joinFolder(first.id, p?.title ?? '', taken)
      number = 1
    }
    const out: JoinPreview[] = []
    for (const b of make ? books.slice(1) : books) {
      const p = projects.value.find((x) => x.id === b.id)
      if (!p) continue
      const from = await backend.fs(b.id)
      number++
      const plan = await planJoin(preview, from, number)
      const folder = joinFolder(b.id, p.title, taken)
      out.push({ id: b.id, title: p.title, number, plan })
      await applyMerge(plan, b.choices ?? {}, {
        into: preview,
        from,
        bookNumber: number,
        bookTitle: p.title,
        language: p.language,
        prefix: folder,
        media: false,
      })
    }
    return out
  }

  /**
   * Joins books into a series in this order: with `name`, the first becomes book 1 of a new
   * series and the rest follow; else all go at the end of the series `target.series` is in. Each
   * book is backed up, its World merged into the series' with the writer's answers, its own ids
   * pointed at the series', then moved. A book that fails is left standalone and the series as it
   * was. Reads the list once at the end. Returns the ids that could not join.
   */
  async function joinSeries(
    target: JoinTarget,
    books: { id: string; choices?: MergeChoices }[],
    step?: (done: number) => void,
  ): Promise<string[]> {
    if (!backend.joinSeries || !backend.groups) return books.map((b) => b.id)
    if (currentId.value && books.some((b) => b.id === currentId.value)) close()
    const failed: string[] = []
    let done = 0
    let member: string
    let rest = books
    if ('name' in target) {
      const first = books[0]
      if (!first || !backend.startSeries) return books.map((b) => b.id)
      try {
        await backupFirst(first.id)
        member = await backend.startSeries(first.id, target.name)
      } catch {
        await refresh()
        return books.map((b) => b.id)
      }
      step?.(++done)
      rest = books.slice(1)
    } else member = target.series
    for (const b of rest) {
      try {
        member = await joinOne(member, b.id, b.choices ?? {})
      } catch {
        failed.push(b.id)
      }
      step?.(++done)
    }
    await refresh()
    if (vault.value) await loadWorld()
    return failed
  }

  /** Backs a book up before it changes; a backup that fails stops the change. */
  async function backupFirst(id: string) {
    const backups = backend.backups
    // A cloud book keeps its own history and snapshots on Shiro Cloud: nothing to copy here.
    if (!backups || projects.value.find((x) => x.id === id)?.storage === 'cloud') return
    const state = await backups.now(id)
    if (state.enabled && state.status[id]?.error) throw new Error('Not backed up')
  }

  /** Joins one book to the series `member` is in. Returns the book's id after the move. */
  async function joinOne(member: string, id: string, choices: MergeChoices): Promise<string> {
    const p = projects.value.find((x) => x.id === id)
    if (!p || p.series || p.e2e) throw new Error('Not a standalone book')
    const { series, all } = await seriesAround(member)
    // A series is all on this device or all on Shiro Cloud (docs/series/cloud.md 3).
    const where = projects.value.find((x) => series.members.some((m) => m.id === x.id))?.storage
    if (where && where !== p.storage) throw new Error('Not where the series is')
    await backupFirst(id)
    const from = await backend.fs(id)
    const folder = joinFolder(id, p.title, new Set(series.members.map((m) => m.folder)))
    const bookNumber = series.members.filter((m) => m.kind === 'book').length + 1
    const plan = await planJoin(series.fs, from, bookNumber)
    const merged = await applyMerge(plan, choices, {
      into: series.fs,
      from,
      bookNumber,
      bookTitle: p.title,
      language: p.language,
      prefix: joinPrefix(all, folder),
    })
    let rewritten: RewriteResult | null = null
    try {
      rewritten = await rewriteEntryIds(from, merged.ids, merged.boards)
      return await backend.joinSeries!(series, id, folder)
    } catch (e) {
      // Nothing is lost: the series and the book go back as they were.
      await undoMerge(series.fs, merged).catch(() => {})
      if (rewritten) await undoRewrite(from, rewritten).catch(() => {})
      throw e
    }
  }

  async function takeOff(p: ProjectSummary) {
    if (currentId.value === p.id) close()
    // What this device kept for the book goes with it: its idea's draft, its Home line.
    void forgetSparkDraft(bookDraftKey(p.id))
    rememberSettingUp(p.id, null)
    if (p.storage === 'local') await backend.forget?.(p.id)
    else if (p.sharedBy !== undefined) await backend.cloud?.leave(p.id)
    else await backend.cloud?.remove(p.id)
    // With AI's covers kept on this device for the book go with it.
    void forgetCoverPictures(p.id)
  }

  return {
    temporary,
    holdTemporary,
    letGo,
    projects,
    loaded,
    error,
    saved,
    editorSaved,
    newerSchema,
    currentId,
    current,
    vault,
    version,
    labels,
    skillsVersion,
    externalChange,
    cloud,
    textChange,
    historyVersion,
    lastScene,
    today,
    days,
    goals,
    dailyGoal,
    setGoals,
    refreshToday,
    settleWords,
    todayStats,
    goalReached,
    bookMark,
    refresh,
    open,
    close,
    touch,
    bookVault,
    retitle,
    renameDoc,
    renameEntry,
    setShiroSees,
    create,
    canMakeSeries,
    importSeries,
    openFolder,
    openingAs,
    duplicate,
    duplicateMany,
    remove,
    removeMany,
    spellChecker,
    addToDictionary,
    languages,
    addToLexicon,
    groups,
    series,
    universe,
    world,
    worldVersion,
    customKinds,
    loadCustomKinds,
    calendar,
    worldOwner,
    canvasPrefix,
    canvasVersion,
    asOfBook,
    bookIndex,
    touchWorld,
    loadWorld,
    cast,
    setCast,
    matcher,
    seriesDocs,
    earlier,
    startSeries,
    addBook,
    scriptProjects,
    findProject,
    previewJoin,
    joinSeries,
    saveSeries,
    seriesWritten,
    seriesVaults,
    storyVaults,
    storyIndexNow,
  }
})
