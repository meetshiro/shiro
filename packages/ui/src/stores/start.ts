import {
  checklistOf,
  isCloudStop,
  materialBudget,
  outlineChapters,
  partialJsonStrings,
  prepareMaterial,
  proposeAnswer,
  proposeEntries,
  proposeRows,
  proposeSteps,
  proposeStyles,
  readAttachment,
  readMaterial,
  startReserve,
  STYLE_DESCRIBE,
  STYLE_OWN,
  STYLE_OWN_ANSWER,
  STYLE_PAGES,
  STYLE_STEP,
  startCatalogue,
  templateAnswers,
  writtenIn,
  WORDS_MAX,
  WORDS_MIN,
  type Attachment,
  type CoverIdea,
  type CoverTypeface,
  type FileContent,
  type Material,
  type ModelHandle,
  type ModelRef,
  type OutlineCard,
  type OutlineScaffold,
  type Reading,
  type OfferedStyle,
  type StartSteps,
  type UnseenWhy,
} from '@shiro/ai'
import {
  addFromTemplate,
  answerWords,
  beatCards,
  bookOf,
  beatOutline,
  builtinStructures,
  builtinTemplates,
  cardScene,
  castNames,
  resolvedPlan,
  chapterWordsOf,
  defaultExtensions,
  draftAims,
  entryKindsOn,
  EXTENSION_IDS,
  extensionsOn,
  fillNames,
  fold,
  genreDef,
  genreTemplate,
  hash53,
  hiddenFromShiro,
  isBookTemplate,
  keptPeople,
  langOf,
  listRows,
  listText,
  manyList,
  manyText,
  numberOf,
  PARTS_DEFAULT,
  readPublish,
  movedPath,
  newId,
  readSetup,
  saveBook,
  sceneInfo,
  renderTemplateBody,
  setBookStructure,
  startBook,
  templateStructures,
  writeSetup,
  type BinderNode,
  type BookStructure,
  type BookTemplate,
  type CastMember,
  type EntryKind,
  type ExtensionId,
  type SetupPerson,
  type SetupQuestion,
  type TextTemplate,
  type Vault,
  type VaultFs,
  type World,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { SecretLockedError } from '../backend/types'
import { pdfText } from '../chatUploads'
import { useOutlineDraftStore, type OutlineSeeds } from './outlineDraft'
import { useActionsStore } from './actions'
import { useAiStore } from './ai'
import { useNextScenesStore } from './nextScenes'
import { inOrder, stepFailed, useSceneJob } from './sceneJob'
import { useSettingUpStore } from './settingUp'
import { useStartCoverStore } from './startCover'
import { forgetCoverPictures } from '../coverPictures'
import { useShiroStore } from './shiro'
import { prosePages, styleOffered, useBookStyle } from '../composables/useBookStyle'
import { bookDraftKey, forgetSparkDraft } from '../composables/useSparkDraft'
import { useStructuresStore } from './structures'
import { useTemplatesStore } from './templates'
import { useWorkspaceStore } from './workspace'

/**
 * What With AI's steps wait with until the book is made (docs/start-with-ai, "On disk"), kept in
 * `.shiro/setting-up.json` at every change.
 */
export interface StartState {
  braindump: string
  files: Attachment[]
  reading?: Reading
  /** The steps Shiro wrote for the book, after the first step (The book), which is the app's. */
  written?: StartSteps
  /** The kind the steps were written for: changed on the first step, they are written again. */
  writtenFor?: 'fiction' | 'non-fiction'
  /**
   * The template the steps were written for (null: none). A template picked whose steps could not
   * be written is asked again at the next press, where it passed for done.
   */
  writtenWith?: string | null
  /**
   * What Make the book has done so far, by phase (the book's ground, the cast, the Notebook, the
   * notes, the style, the cover), each with a hash of the answers it was made from: made again
   * after the window closed or a later phase failed, a phase is made again only when those changed.
   * (A list of phases, from before the hashes, counts as nothing done.)
   */
  makeDone?: Record<string, string> | string[]
  /** Make the book's entry in History, by key: a press after a stop joins it. */
  makeKey?: string
  /** Every answer: Shiro's, until the writer changes one. `kind` and `words` are the first step's. */
  answers?: Record<string, string>
  /** The questions the writer answered: theirs, kept when the steps are written again. */
  touched?: string[]
  /** Rows of a list the writer let go of (✕, or replaced by Another), by question: to take back. */
  aside?: Record<string, string[]>
  /** Rows Shiro also sees for a list, beside it, by question: to add with one click. */
  extras?: Record<string, string[]>
  /** The step open, by id. */
  at?: string
  /**
   * The cover (docs/start-with-ai, "The cover"): Shiro's three ideas, the writer's own words for
   * one, and the card picked. The pictures are not kept: their links do not last.
   */
  cover?: {
    ideas?: CoverIdea[]
    own?: string
    /** The typeface each card's title is set in, where the writer changed Shiro's. */
    types?: Record<string, CoverTypeface>
    /** The writer has reached the step: its few seconds of making are not played again. */
    seen?: boolean
    /** The kind of book the ideas were described for: another, and the step offers new ones. */
    kind?: 'fiction' | 'non-fiction'
  }
}

/**
 * Why a step stopped: no model, the keychain locked, Shiro Cloud's credits (its card asks, and the
 * step runs again once the writer goes on), nothing usable back, or an error (`failure` holds its
 * words, said by ShiroError as everywhere else). `unloaded`: the saved state could not be read, so
 * nothing is read with the model or written until Try again loads it.
 */
export type StartFailure =
  'off' | 'model' | 'locked' | 'credits' | 'none' | 'error' | 'unread' | 'unloaded'

/**
 * Nothing the writer gave reaches the model (an image to a model that cannot see, files too long
 * for its window, files gone), and there are no notes: a call could only fail, so none is sent.
 */
class Unreadable extends Error {
  constructor(readonly why: UnseenWhy) {
    super('Nothing the writer gave can be read by this model')
  }
}

/**
 * Make the book stopped: Stop pressed, another book opened, or a failure already said (no model).
 * Nothing more is written, and nothing is said of it but what was said.
 */
class MakeStopped extends Error {
  constructor() {
    super('Make the book stopped')
  }
}

/** A list's Set aside with rows let go of added: the newest first, none twice, twenty at most. */
const setAside = (was: string[], gone: string[]) =>
  [...new Set([...gone.filter((g) => g.trim()), ...was])].slice(0, 20)

/** The steps' names as Home and the strip say them, by kind. */
const LABELS: Record<string, string> = {
  spark: 'start.steps.spark',
  reading: 'start.steps.reading',
  setup: 'start.steps.setup',
  make: 'start.steps.make',
  outline: 'start.steps.outline',
  beats: 'start.steps.beats',
  draft: 'start.steps.draft',
}
export const stepLabelKey = (step: string) => LABELS[step] ?? 'start.steps.reading'

/**
 * The five stages With AI shows on its rail (2026-12-03, pick 2A): its steps as the writer
 * thinks of them. Reading, the questions and making the book are one stage, Questions.
 */
export const STAGES = ['idea', 'questions', 'outline', 'beats', 'draft'] as const
export type Stage = (typeof STAGES)[number]
export function stageOf(step: string): Stage {
  if (step === 'spark') return 'idea'
  if (step === 'outline' || step === 'beats' || step === 'draft') return step
  return 'questions'
}

/** What Make the book does, in order, for its list. */
export const MAKE_PHASES = ['book', 'cast', 'notes', 'style', 'cover', 'outline'] as const
export type MakePhase = (typeof MAKE_PHASES)[number]

/**
 * What Make the book has made so far, for its screen (the book filling up): the book's shape and
 * length, each Notebook entry and each note as it lands.
 */
export interface MakeLog {
  structure: string
  chapters: number
  words: number
  entries: { kind: EntryKind; name: string }[]
  notes: string[]
  /** The style the book is written in, when the style question turned one on. */
  style?: string
  /** The style picked could not be made (no model to learn a voice, a call that failed). */
  styleMissed?: boolean
}
const emptyLog = (): MakeLog => ({ structure: '', chapters: 0, words: 0, entries: [], notes: [] })

/** A hash of what a phase of Make the book was made from, to tell when it changed. */
const hashOf = (x: unknown) => hash53(JSON.stringify(x) ?? '').toString(36)

/**
 * The entry the Notebook has for a name: by name or alias whatever the case, else the same name
 * with its accents left out ("Zoe" is "Zoé").
 */
function sameEntry(w: World, name: string) {
  const n = fold(name.trim())
  return (
    w.find(name) ?? w.list().find((e) => fold(e.name) === n || e.aliases.some((a) => fold(a) === n))
  )
}

/** One run of Make the book: the book it started in, and its way to stop. */
interface MakeRun {
  v: Vault
  w: World
  /** The state it was started with. */
  s: StartState
  /** Throws once the run is stopped or another book is open. */
  check: () => void
  /** A wait let go of once the run is stopped. */
  until: <T>(p: Promise<T>) => Promise<T>
  signal: AbortSignal
}

/**
 * With AI in the open book (docs/start-with-ai): what the writer gave, Reading, the steps Shiro
 * writes for the book with every answer given, and Make the book, which writes the answers into the
 * book and asks for the outline. Every step is one structured call; nothing lands before Make.
 */
export const useStartStore = defineStore('start', () => {
  const workspace = useWorkspaceStore()
  const settingUp = useSettingUpStore()
  const ai = useAiStore()
  const templates = useTemplatesStore()

  const state = ref<StartState | null>(null)
  const busy = ref(false)
  const failed = ref<StartFailure | null>(null)
  /** The error's own words when `failed` is `error`, for ShiroError and its Details. */
  const failure = ref('')
  /** A step stopped: what went wrong, in the words ShiroError reads. */
  function fail(e: unknown) {
    if (e instanceof SecretLockedError) return void (failed.value = 'locked')
    if (e instanceof Unreadable) {
      unreadable.value = e.why
      failed.value = 'unread'
      return
    }
    // Shiro Cloud's stop is a question to the writer, not an error: its card is up already, and
    // going on there clears this, so the dialog runs the step again (as useAiAsk does).
    if (isCloudStop(e) && e.kind !== 'paused') {
      failed.value = 'credits'
      ai.waitFor({
        what: 'action',
        resume: () => {
          if (failed.value === 'credits') failed.value = null
        },
      })
      return
    }
    console.error('Shiro: With AI step failed', e)
    failure.value = e instanceof Error ? e.message : String(e)
    failed.value = 'error'
  }
  /** The braindump and the files' text, as the marks read them. */
  const material = ref('')
  /** The writer's own prose among the files, never the notes: what Like your pages learns from. */
  const pages = ref('')
  /** Why nothing the writer gave reaches the model, when `failed` is `unread`. */
  const unreadable = ref<UnseenWhy | null>(null)
  /** What the last call cut to fit the model: '' for the notes, else a file's name. */
  const cut = ref<string[]>([])
  let abort: AbortController | null = null

  // ---------------------------------------------------------------- loading and keeping

  /** The state's save, waiting for a pause in the changes. */
  let timer: ReturnType<typeof setTimeout> | undefined
  /** The book the state in memory is of, and the files it is kept in. */
  let loadedFor: string | null = null
  let loadedFs: VaultFs | null = null
  /** Loads begun: a read that ends after another load began is not this book's any more. */
  let loads = 0
  async function load() {
    // The same book's setting up starting (From an idea): the state just given is the newest, and
    // the idea box opening in this same flush reads it. Emptied, the box started without the files.
    if (state.value && loadedFor === workspace.currentId && settingUpOf() === 'ai') return
    // A change still waiting to be kept is written to its own book, never later into this one.
    if (loadedFor !== workspace.currentId) void flush()
    else clearTimeout(timer)
    timer = undefined
    loadedFor = workspace.currentId
    loadedFs = workspace.vault?.fs ?? null
    const mine = ++loads
    // A call still running was for the book before: its reply is dropped, never kept in this one.
    cancel()
    failed.value = null
    failure.value = ''
    state.value = null
    material.value = ''
    pages.value = ''
    const v = workspace.vault
    if (!v || settingUpOf() !== 'ai') return
    let saved: StartState | null
    try {
      saved = await readSetup<StartState>(v.fs)
    } catch (e) {
      // Not "nothing there": begun again from empty, the start would read the title alone and
      // write over the notes and the answers. It stays unloaded, and Try again loads it again.
      if (mine !== loads) return
      console.error('Shiro: With AI could not read its saved state', e)
      failure.value = e instanceof Error ? e.message : String(e)
      failed.value = 'unloaded'
      return
    }
    // Another book opened while this one's file was read (a slow cloud read): its state is not
    // this book's, and kept here it would be written into it at the next change.
    if (mine !== loads) return
    state.value = saved ?? { braindump: '', files: [] }
    cut.value = []
    void readMaterialText()
  }
  const settingUpOf = () => settingUp.current?.by ?? null
  // Loaded when another book opens or its setting up starts: each value compared on its own, so
  // a change elsewhere in the book never reads a state older than the one held.
  watch([() => workspace.currentId, () => settingUp.current?.by], () => void load(), {
    immediate: true,
  })

  /** Keeps the state in the book, soon after a change. */
  function keep() {
    clearTimeout(timer)
    timer = setTimeout(() => void keepNow(), 400)
  }
  async function keepNow() {
    clearTimeout(timer)
    timer = undefined
    // In the book the state is of: written as another opens, it goes to its own.
    const fs = loadedFor === workspace.currentId ? workspace.vault?.fs : loadedFs
    if (fs && state.value) await writeSetup(fs, state.value).catch(() => {})
  }
  /** Writes now what waits to be kept, if anything does: the tab closing, the sheet closed. */
  async function flush() {
    if (timer !== undefined) await keepNow()
  }
  // The last keystrokes before the tab closes or the app goes away are kept, not lost with the wait.
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => void flush())
  function patch(p: Partial<StartState>) {
    if (!state.value) return
    state.value = { ...state.value, ...p }
    keep()
  }

  /**
   * The Notebook the files are in, once it is open: the book's opens just after the book, and this
   * store loads as soon as the book does. Null when another book opens meanwhile, or on Stop.
   */
  async function notebook(signal?: AbortSignal): Promise<World | null> {
    const v = workspace.vault
    if (workspace.world || !v) return workspace.world
    return new Promise((done) => {
      const end = (w: World | null) => {
        stop()
        signal?.removeEventListener('abort', aborted)
        done(w)
      }
      const aborted = () => end(null)
      const stop = watch([() => workspace.world, () => workspace.vault], ([w, now]) => {
        if (now !== v) end(null)
        else if (w) end(w)
      })
      signal?.addEventListener('abort', aborted)
    })
  }

  /**
   * What each file holds, read once for the Notebook it is in (`readAttachment`): every call sends
   * the material again, and the marks read the files' text, so a Word file is unzipped, a PDF run
   * through PDF.js and an image encoded once. A file added, removed or replaced (another path or
   * size) is read anew; one no longer given is let go.
   */
  let contents: { world: World; files: Map<string, Promise<FileContent>> } | null = null
  const fileKey = (f: Attachment) => `${f.path}\u0000${f.size}\u0000${f.kind}`
  function contentOf(w: World, files: Attachment[]): Promise<FileContent>[] {
    if (contents?.world !== w) contents = { world: w, files: new Map() }
    const kept = contents.files
    const keys = files.map(fileKey)
    for (const k of [...kept.keys()]) if (!keys.includes(k)) kept.delete(k)
    return files.map((f, i) => {
      let c = kept.get(keys[i]!)
      if (!c) kept.set(keys[i]!, (c = readAttachment(f, w.fs, { pdfText })))
      return c
    })
  }

  /** The marks' material: the braindump and the files' text, read once the Notebook is open. */
  async function readMaterialText() {
    const s = state.value
    if (!workspace.vault || !s) return
    // The braindump alone until the Notebook is open.
    if (!workspace.world) {
      material.value = s.braindump
      pages.value = ''
    }
    const w = await notebook()
    if (!w || state.value?.files !== s.files || state.value.braindump !== s.braindump) return
    const texts = (await Promise.all(contentOf(w, s.files))).map((c) => c.text ?? '')
    if (state.value?.files !== s.files) return
    material.value = [s.braindump, ...texts].filter(Boolean).join('\n\n')
    pages.value = prosePages(texts)
  }
  // The Notebook opened, or opened again elsewhere (its folder moved with the kind): the files'
  // text is read from it.
  watch(
    () => workspace.world,
    (w) => {
      if (w && state.value) void readMaterialText()
    },
  )

  /**
   * Files handed to the idea box as it opens (dropped on the chat's box): it takes them as its own
   * Add files does, saving each and saying why one is refused.
   */
  const handed = shallowRef<File[]>([])
  /**
   * Begins With AI in the open book (From an idea): its Spark first, with any files given. The book
   * was there before: `existing` says so, for Not now and for Make.
   */
  async function begin(files: Attachment[] = [], hand: File[] = []) {
    state.value = { braindump: '', files }
    handed.value = hand
    await keepNow()
    await settingUp.save({ by: 'ai', step: 'spark', workflow: 'idea-to-draft', existing: true })
    settingUp.showing = true
  }

  /** What the writer gave, from Spark in the open book: then Reading. */
  async function spark(braindump: string, files: Attachment[], label?: string) {
    state.value = { braindump, files }
    await keepNow()
    // The book holds the notes now: the idea's draft is let go of before the step moves on, while
    // its key is still the one it was kept under.
    if (workspace.currentId) await forgetSparkDraft(bookDraftKey(workspace.currentId))
    await readMaterialText()
    await go('reading', label)
  }

  // ---------------------------------------------------------------- Reading

  const lang = computed(() => langOf(workspace.vault?.project.language))
  const bookStyle = useBookStyle()
  const language = () => (workspace.vault ? writtenIn(workspace.vault.project) : 'English')
  /** The templates a new book may start from, in the book's language: merged once, not per read. */
  const newProjectTemplates = computed(() => templates.forNewProject(lang.value).projects)
  /** The template Reading picked, by id: looked up again only when the id changes. */
  const templateId = computed(() => state.value?.reading?.template ?? null)
  const template = computed<BookTemplate | null>(() => {
    const id = templateId.value
    if (!id) return null
    return (newProjectTemplates.value.find((t) => t.id === id) as BookTemplate) ?? null
  })
  const checklist = computed(() => checklistOf(template.value))

  /** Moves to a step, with the name Home and the strip give it. */
  async function go(step: string, label?: string) {
    await settingUp.step(step, label)
  }

  async function model(): Promise<ModelHandle | null> {
    // AI off, or on in the chat only: said as that, with Turn AI on, never as "choose a model".
    if (ai.toolsOff) {
      failed.value = 'off'
      return null
    }
    let m = await ai.handle('start')
    if (!m) {
      await ai.discover()
      m = await ai.handle('start')
    }
    // A locked keychain is said as that, with its Allow, never as "choose a model".
    if (!m) failed.value = ai.locked ? 'locked' : 'model'
    return m
  }

  /**
   * The writer's words and files, and the book's title, as this model reads them: one budget for
   * the notes and the files, from the model's window less what the calls send besides, so every
   * call sends the same material (a prefix a provider caches). What was cut is said on the sheet.
   * Waits for the Notebook the files are in. Nothing readable, a call could only fail: it throws.
   */
  async function partsFor(
    m: ModelHandle,
    signal?: AbortSignal,
    s: StartState = state.value!,
  ): Promise<Material> {
    const w = s.files.length ? await notebook(signal) : null
    const given = w
      ? await Promise.all(
          contentOf(w, s.files).map(async (c, i) => ({ file: s.files[i]!, content: await c })),
        )
      : []
    const budget = materialBudget(
      m.profile,
      startReserve(startCatalogue(lang.value), m.profile.context),
    )
    const r = prepareMaterial(s.braindump, given, m.profile, budget)
    cut.value = r.cut
    if (!r.readable && (s.braindump.trim() || s.files.length))
      throw new Unreadable(
        r.unseen.find((u) => u.why === 'window')?.why ??
          r.unseen.find((u) => u.why === 'image')?.why ??
          'unread',
      )
    // The title goes with them: it often names the subject ("The Art of Meditation").
    const p = workspace.vault?.project
    const subtitle = p ? readPublish(p).subtitle : undefined
    return {
      text: r.notes,
      parts: r.parts,
      ...(p?.title ? { title: p.title } : {}),
      ...(subtitle ? { subtitle } : {}),
    }
  }

  /**
   * Runs one call: busy, failures said in place, Stop. `busy` is taken before anything is awaited,
   * so two callers in the same tick never both run, and it is let go only once `run` has kept what
   * came back: nothing that watches `busy` sees the call over with its result still missing. The
   * call belongs to the book it started in: another one opened meanwhile, its reply is dropped.
   */
  async function ask<T>(
    run: (m: ModelHandle, signal: AbortSignal) => Promise<T | null>,
    what: 'reading' | 'writing' | 'again' | null = null,
  ) {
    if (busy.value) return null
    busy.value = true
    failed.value = null
    failure.value = ''
    if (what) doing.value = what
    const mine = new AbortController()
    abort = mine
    try {
      const m = await model()
      if (!m || mine.signal.aborted) return null
      const r = await run(m, mine.signal)
      if (mine.signal.aborted) return null
      if (!r) failed.value = 'none'
      return r
    } catch (e) {
      if (!mine.signal.aborted) fail(e)
      return null
    } finally {
      busy.value = false
      if (what) doing.value = null
      if (abort === mine) abort = null
    }
  }
  /** Stops the call running, if any: its reply is dropped and nothing is said of it. */
  function cancel() {
    abort?.abort()
  }

  /** What Reading has found so far, as its reply streams in: shown before it is kept. */
  const foundSoFar = ref<string[]>([])
  /** What Shiro is doing: reading, writing the steps, or answering one question again. */
  const doing = ref<'reading' | 'writing' | 'again' | null>(null)
  /** The question Shiro is answering again. */
  const asking = ref<string | null>(null)
  /** What of the list being asked Shiro writes: all of it, one row, or more rows beside it. */
  const askingPart = ref<'all' | 'more' | number | null>(null)
  /** The words of the row being written again: the row held, wherever it moves meanwhile. */
  const askingRow = ref<string | null>(null)

  /**
   * Reading: what the material settles and what it leaves open, then the steps for the book
   * (docs/start-with-ai, "Reading"). The kind is kept inside the call, so nothing moves on while
   * the Notebook's folder moves.
   */
  async function read() {
    // Nothing loaded (a saved state that could not be read): nothing to read from.
    if (!state.value) return null
    let found: Reading | null = null
    foundSoFar.value = []
    await ask(async (m, signal) => {
      const r = await readMaterial(
        m,
        await partsFor(m, signal),
        startCatalogue(lang.value),
        language(),
        signal,
        (raw) => {
          const f = partialJsonStrings(raw, 'found')
          if (!signal.aborted && f.join('\n') !== foundSoFar.value.join('\n')) foundSoFar.value = f
        },
      )
      if (!r || signal.aborted) return null
      patch({
        reading: r,
        written: undefined,
        writtenFor: undefined,
        answers: undefined,
        touched: undefined,
        at: undefined,
      })
      if (kindAtReading()) await applyKind(r)
      if (signal.aborted) return null
      found = r
      // The steps in the same call: nothing else asks for them between the two.
      doing.value = 'writing'
      return stepsWith(m, signal)
    }, 'reading')
    if (!found) foundSoFar.value = []
    return found as Reading | null
  }

  /**
   * In a book New project's With AI made before Reading, the kind is kept as soon as Reading finds
   * it, so its Notebook lens can show. In a book that was there before (From an idea), at Make.
   */
  const kindAtReading = () => !!settingUp.current?.kind

  /**
   * The kind of book Reading found (docs/start-with-ai, "What the material settles"): fiction or
   * not, the genre, and the extensions they start with. Those of the kind before go, those of the
   * new one come, and the others stay as the writer left them. The Notebook's folder follows
   * fiction (World or Research), and its lens shows from here. Returns the extensions the writer
   * turned on beyond the defaults, for a template that lists its own.
   */
  async function applyKind(r: Reading, v = workspace.vault): Promise<ExtensionId[]> {
    if (!v) return []
    const current = extensionsOn(v.project)
    const was = defaultExtensions(bookOf(v.project, v.series))
    // An empty genre is never saved over one the book has of the same kind.
    const kept = v.project.genre && genreDef(v.project.genre)?.fiction === r.fiction
    const { moved } = await saveBook(v, {
      fiction: r.fiction,
      genre: r.genre || (kept ? v.project.genre : null),
    })
    const now = defaultExtensions(bookOf(v.project, v.series))
    const on = new Set([
      ...current.filter((x) => now.includes(x) || !was.includes(x)),
      ...now.filter((x) => !was.includes(x)),
    ])
    const next = EXTENSION_IDS.filter((x) => on.has(x))
    if (next.join() !== current.join()) await v.saveProject({ extensions: next })
    if (settingUp.current?.kind === 'unread')
      await settingUp.save({ ...settingUp.current, kind: 'read' })
    if (moved) {
      // The files given with the material moved with the folder.
      const from = moved === 'Research' ? 'World' : 'Research'
      if (state.value) {
        state.value = {
          ...state.value,
          files: state.value.files.map((f) => ({ ...f, path: movedPath(f.path, from, moved) })),
        }
        await keepNow()
      }
      await workspace.refresh()
      await workspace.loadWorld()
    }
    workspace.touch()
    return current.filter((x) => !was.includes(x))
  }

  // ---------------------------------------------------------------- the steps Shiro writes

  /** The answers so far: the writer's, else the ones Shiro gave. */
  const answers = computed<Record<string, string>>(() => state.value?.answers ?? {})
  /** The questions Shiro wrote, after the first step's. */
  const written = computed<SetupQuestion[]>(() => state.value?.written?.ask ?? [])

  /** The book's kind as the writer left it on the first step, else as Reading found it. */
  /**
   * A book that was there before (From an idea) starts from its own kind, genre and length, and
   * Reading fills only what it lacks (docs/start-with-ai, "What the material settles").
   */
  const theBook = computed(() => {
    const p = settingUp.current?.existing ? workspace.vault?.project : undefined
    return {
      fiction: typeof p?.fiction === 'boolean' ? p.fiction : undefined,
      genre: typeof p?.genre === 'string' && p.genre ? p.genre : undefined,
      words:
        typeof p?.goals?.target === 'number' && p.goals.target > 0 ? p.goals.target : undefined,
    }
  })
  const fiction = computed(() =>
    answers.value.kind
      ? answers.value.kind === 'fiction'
      : (theBook.value.fiction ?? state.value?.reading?.fiction ?? true),
  )

  /**
   * The templates the first step offers (docs/start-with-ai, "The book"): Shiro's pick, the
   * genre's, the writer's own and the plain one for the kind, in that order; the step adds None.
   */
  const templateChoices = computed(() => {
    const r = state.value?.reading
    if (!r) return []
    const all = newProjectTemplates.value.filter(
      (t) => (t.fiction ?? true) === fiction.value && t.shape !== 'collection',
    )
    const byId = (id: string | null | undefined) => all.find((t) => t.id === id)
    const g =
      genreId.value && genreDef(genreId.value)?.fiction === fiction.value ? genreId.value : null
    const genreOwn = g ? all.find((t) => t.genre === g && t.where === 'builtin') : undefined
    const list = [
      byId(r.template),
      genreOwn,
      ...all.filter((t) => t.where !== 'builtin'),
      byId(fiction.value ? 'novel' : 'non-fiction-proposal'),
    ].filter((t): t is NonNullable<typeof t> => !!t)
    return [...new Map(list.map((t) => [t.id, { id: t.id, label: t.name }])).values()].slice(0, 6)
  })

  /**
   * Each question's answer: the writer's where they answered it before (the same id, which Shiro's
   * key or the same words gave it, and the same kind), else Shiro's. `carried` holds the questions
   * whose answer is the writer's: only they stay theirs.
   */
  function answersFor(ask: SetupQuestion[], was: SetupQuestion[]) {
    const s = state.value
    const touched = new Set(s?.touched ?? [])
    const out: Record<string, string> = {}
    const carried = new Set<string>()
    for (const q of ask) {
      const old = was.find((x) => x.id === q.id)
      const mine = s?.answers?.[q.id]
      if (old && touched.has(q.id) && mine !== undefined && old.type === q.type) {
        out[q.id] = sameChoices(old, q, mine)
        carried.add(q.id)
      } else out[q.id] = q.default
    }
    return { answers: out, carried }
  }
  /** An answer moved onto its question asked again: its picks found again by their label. */
  function sameChoices(was: SetupQuestion, now: SetupQuestion, a: string) {
    if (now.type !== 'choice' && now.type !== 'many') return a
    const label = (id: string) => was.choices.find((c) => c.id === id)?.label ?? id
    const id = (x: string) => now.choices.find((c) => c.label === label(x))?.id ?? label(x)
    return now.type === 'choice' ? id(a) : manyText(manyList(a).map(id))
  }

  /**
   * The steps for this book (docs/start-with-ai, "The steps Shiro writes"): what the writer
   * answered goes back to Shiro to keep word for word, and stays answered when asked again.
   * `note` is Other questions' direction.
   */
  async function writeSteps(note?: string) {
    if (!state.value?.reading) return null
    return ask((m, signal) => stepsWith(m, signal, note), 'writing')
  }
  /** The steps asked of `m` and kept, inside a call that is already running. */
  async function stepsWith(m: ModelHandle, signal: AbortSignal, note?: string) {
    const s = state.value
    if (!s?.reading) return null
    const touched = new Set(s.touched ?? [])
    const keepThese = written.value
      .filter((q) => touched.has(q.id))
      .map((q) => ({
        key: q.id,
        question: q.question,
        type: q.type,
        answer: answerWords(q, s.answers?.[q.id]),
      }))
    const kind = fiction.value ? 'fiction' : 'non-fiction'
    const r = await proposeSteps(
      m,
      {
        material: await partsFor(m, signal),
        reading: { ...s.reading, fiction: fiction.value },
        checklist: checklist.value,
        language: language(),
        words: words.value,
        ...(keepThese.length ? { keep: keepThese } : {}),
        ...(note?.trim() ? { note: note.trim() } : {}),
        styles: offeredStyles(),
      },
      signal,
    )
    if (!r || signal.aborted || !state.value) return null
    const now = state.value
    const { answers: kept, carried } = answersFor(r.ask, written.value)
    const first = Object.fromEntries(
      (['kind', 'template', 'words', 'chapters'] as const).flatMap((k) =>
        now.answers?.[k] !== undefined ? [[k, now.answers[k]!]] : [],
      ),
    )
    // The style the writer picked stays picked, while it is still offered (a style Shiro wrote
    // keeps its id when it writes it again under the same name).
    const style = now.answers?.[STYLE_STEP]
    const styleKept =
      style !== undefined &&
      now.touched?.includes(STYLE_STEP) &&
      (!style.startsWith('style-') || r.style?.written.some((w) => w.id === style))
    if (styleKept) {
      first[STYLE_STEP] = style
      if (now.answers?.[STYLE_OWN_ANSWER] !== undefined)
        first[STYLE_OWN_ANSWER] = now.answers[STYLE_OWN_ANSWER]
    }
    patch({
      written: r,
      writtenFor: kind,
      writtenWith: s.reading.template ?? null,
      answers: { ...first, ...kept, ...coverAnswer(now) },
      // Only the answers carried over stay the writer's: a question that came back as another
      // kind gets Shiro's answer, which is never sent back later as the writer's words.
      touched: (now.touched ?? []).filter(
        (id) =>
          id === 'kind' ||
          id === 'template' ||
          id === 'words' ||
          id === 'chapters' ||
          carried.has(id) ||
          (id in first && (id === STYLE_STEP || id === STYLE_OWN_ANSWER)) ||
          id === 'cover',
      ),
      // The step open stays open when it is still there: the first step, one of Shiro's that came
      // back, or the app's own last ones (how it reads, the cover), where the last look is.
      at:
        now.at === 'book' ||
        now.at === STYLE_STEP ||
        now.at === 'cover' ||
        r.steps.some((x) => x.id === now.at)
          ? now.at
          : undefined,
    })
    return r
  }

  /** The cover the writer picked stays picked when the steps are written again. */
  const coverAnswer = (s: StartState): Record<string, string> =>
    s.answers?.cover !== undefined ? { cover: s.answers.cover } : {}

  // ---------------------------------------------------------------- how it reads

  /** The style skills the style step offers: the library's and Shiro's, in the book's language. */
  const offeredStyles = (): OfferedStyle[] => styleOffered(lang.value)
  /**
   * The writer's pages are enough to learn a voice from (docs/start-with-ai, "How it reads"): a
   * page of their prose, the notes not counted.
   */
  const pagesEnough = computed(() => bookStyle.enoughPages(pages.value))

  /** Shiro's pick for the style, else the first card: the writer's pages, Shiro's first style. */
  function styleDefault(): string {
    const o = state.value?.written?.style
    if (!o) return ''
    if (o.pick && (o.pick !== STYLE_PAGES || (o.prose && pagesEnough.value))) return o.pick
    if (o.prose && pagesEnough.value) return STYLE_PAGES
    return o.written[0]?.id ?? 'own'
  }

  /**
   * Write two others: two new styles in place of Shiro's, unlike those shown. A style of Shiro's
   * the writer picked goes with them, so their pick moves to the first new one; another pick (the
   * writer's pages, Shiro's own) stays. While another answer is being written, it waits.
   */
  async function writeStyles() {
    const s = state.value
    if (!s?.reading || !s.written?.style || busy.value) return false
    asking.value = STYLE_STEP
    try {
      const was = s.written.style
      const r = await ask(async (m, signal) =>
        proposeStyles(
          m,
          {
            material: await partsFor(m, signal),
            reading: { ...s.reading!, fiction: fiction.value },
            language: language(),
            avoid: was.written.map((w) => `${w.name} (${w.line})`),
            ...(logline.value ? { about: logline.value } : {}),
          },
          signal,
        ),
      )
      if (!r || !state.value?.written?.style) return false
      const now = state.value
      const picked = now.answers?.[STYLE_STEP]
      const gone = !!picked && was.written.some((w) => w.id === picked)
      // Shiro's pick moves only when the style it pointed at was replaced.
      const o = now.written!.style!
      const pick = was.written.some((w) => w.id === o.pick) ? r[0]!.id : o.pick
      patch({
        written: { ...now.written!, style: { ...o, written: r, pick } },
        ...(gone ? { answers: { ...now.answers, [STYLE_STEP]: r[0]!.id } } : {}),
      })
      return true
    } finally {
      if (asking.value === STYLE_STEP) asking.value = null
    }
  }

  /**
   * The writer's answers as they change: those they changed are theirs to keep. Set in place, the
   * reading and the steps left as they are: a keystroke changes the answers alone, and what reads
   * only the reading or the steps (the template, the steps' list) is not worked out again.
   */
  function setAnswers(next: Record<string, string>) {
    const s = state.value
    if (!s) return
    const was = s.answers ?? {}
    const changed = Object.keys(next).filter((k) => next[k] !== was[k])
    if (!changed.length) return
    s.answers = { ...was, ...next }
    const touched = s.touched ?? []
    if (changed.some((k) => !touched.includes(k)))
      s.touched = [...new Set([...touched, ...changed])]
    keep()
  }

  /** The step open, kept so the book comes back to it; Home says its name. */
  async function at(step: string, label?: string) {
    if (state.value?.at !== step) patch({ at: step })
    await go('setup', label)
  }

  /**
   * On from the first step, and before the book is made: a kind or a template changed (on the
   * first step, or in place on the last look) is kept in the book (where New project made it), and
   * the steps after it are written again for it, the writer's answers kept. False when they could
   * not be.
   */
  /**
   * How many questions Shiro wrote again for the kind or template confirmed last (0: none): on the
   * last look, the sheet stays and says so, and the book is made at the next press.
   */
  const rewrote = ref(0)
  /** The steps written again by `confirmBook`: how many questions are Shiro's now. */
  async function rewrite() {
    const ok = !!(await writeSteps())
    const mine = new Set(state.value?.touched ?? [])
    if (ok) rewrote.value = written.value.filter((q) => !mine.has(q.id)).length
    return ok
  }
  async function confirmBook() {
    rewrote.value = 0
    const s = state.value
    if (!s?.reading || !s.written) return true
    const now = fiction.value ? 'fiction' : 'non-fiction'
    if ((s.writtenFor ?? (s.reading.fiction ? 'fiction' : 'non-fiction')) === now) {
      // The same kind, another template: its questions, the writer's answers kept.
      const picked = answers.value.template
      const id = picked === 'none' ? null : (picked ?? s.reading.template ?? null)
      // Against the template the steps were written for, not the one kept for the book: kept
      // before its steps were asked for, a call that failed left questions written for the old one.
      const wrote = s.writtenWith !== undefined ? s.writtenWith : (s.reading.template ?? null)
      if (id === wrote && id === (s.reading.template ?? null)) return true
      if (id !== (s.reading.template ?? null))
        patch({ reading: { ...s.reading, template: id, answers: {} } })
      return rewrite()
    }
    // Another kind: the templates offered are its own. One the writer picked among them (on this
    // visit, or after a rewrite that failed) is kept; a pick left over from the kind before goes,
    // and Shiro's pick among the new kind's is made again.
    const picked = s.answers?.template
    const kept =
      picked === 'none' ||
      newProjectTemplates.value.some(
        (t) => t.id === picked && (t.fiction ?? true) === fiction.value,
      )
    if (picked !== undefined && !kept) {
      const rest = { ...s.answers }
      delete rest.template
      patch({ answers: rest, touched: (s.touched ?? []).filter((x) => x !== 'template') })
    }
    const g = s.reading.genre
    const r: Reading = {
      ...s.reading,
      fiction: fiction.value,
      genre: g && genreDef(g)?.fiction === fiction.value ? g : null,
      template: kept && picked !== 'none' ? picked! : null,
      answers: {},
    }
    patch({ reading: r })
    if (kindAtReading()) await applyKind(r)
    return rewrite()
  }

  /**
   * Another answer to one of Shiro's questions (Another, docs/start-with-ai), from the rest as they
   * stand, with what the writer said should change (`note`). A list is written again whole, or one
   * of its rows (`row`), or only grows rows beside it (`more`, Shiro also sees); the rows Another
   * replaces go to the list's Set aside. A row is found by its words (`text`) when given, else by
   * its place; `rewrote` hears the row's new words. Stopped (`signal`), the reply is dropped.
   */
  async function again(
    q: SetupQuestion,
    o: {
      note?: string
      row?: number
      text?: string
      more?: boolean
      signal?: AbortSignal
      rewrote?: (row: string) => void
    } = {},
  ) {
    const s = state.value
    if (!s || busy.value || o.signal?.aborted) return null
    const context = settled(q.id)
    const current = s.answers?.[q.id] ?? q.default
    const rows = listRows(current).filter((r) => r.trim())
    // The row asked about by its words, where the rows may have moved since the comment.
    const row =
      o.text !== undefined && q.type === 'list'
        ? rows.findIndex((r) => r === o.text!.trim())
        : o.row
    if (row !== undefined && row < 0) return null
    asking.value = q.id
    askingPart.value = o.more ? 'more' : (row ?? 'all')
    askingRow.value = row !== undefined ? (rows[row] ?? null) : null
    doing.value = 'again'
    // Stop on the comment stops this call: its reply is dropped (cancel stops the call running).
    const stop = () => cancel()
    o.signal?.addEventListener('abort', stop)
    try {
      if (q.type === 'list') {
        const aside = s.aside?.[q.id] ?? []
        const r = await ask(async (m, signal) =>
          proposeRows(
            m,
            {
              material: await partsFor(m, signal),
              question: q,
              rows,
              aside,
              context,
              language: language(),
              note: o.note,
              ask: o.more ? { more: true } : row !== undefined ? { row } : { all: true },
            },
            signal,
          ),
        )
        const now = state.value
        if (!r || !now) return null
        const extras = { ...(now.extras ?? {}) }
        if (o.more) {
          extras[q.id] = [...(extras[q.id] ?? []), ...r.more].slice(-4)
          patch({ extras })
          return current
        }
        let next: string[]
        let gone: string[]
        if (row !== undefined) {
          // One row: put in the list as it is now, where the writer may have changed other rows
          // meanwhile, at the row asked about (found by its words should the rows have moved).
          // The list stays the writer's when it was: only that row is Shiro's.
          const was = rows[row]
          const cur = listRows(now.answers?.[q.id] ?? q.default)
          const at = was === undefined ? -1 : cur[row] === was ? row : cur.indexOf(was)
          if (!r.rows[0] || at < 0) return null
          next = cur.map((x, i) => (i === at ? r.rows[0]! : x))
          gone = [was!]
          o.rewrote?.(r.rows[0])
        } else {
          next = r.rows
          gone = rows.filter((x) => !next.includes(x))
          extras[q.id] = r.more
        }
        const text = listText(next)
        patch({
          answers: { ...(now.answers ?? {}), [q.id]: text },
          ...(row === undefined ? { touched: (now.touched ?? []).filter((x) => x !== q.id) } : {}),
          aside: { ...(now.aside ?? {}), [q.id]: setAside(now.aside?.[q.id] ?? [], gone) },
          extras,
        })
        return text
      }
      const r = await ask(async (m, signal) =>
        proposeAnswer(
          m,
          {
            material: await partsFor(m, signal),
            question: q,
            current,
            context,
            language: language(),
            note: o.note,
          },
          signal,
        ),
      )
      // An answer the writer changed meanwhile (on the last look, say) keeps their words.
      if (r === null || !state.value || (state.value.answers?.[q.id] ?? q.default) !== current)
        return null
      patch({
        answers: { ...(state.value.answers ?? {}), [q.id]: r },
        touched: (state.value.touched ?? []).filter((x) => x !== q.id),
      })
      return r
    } finally {
      o.signal?.removeEventListener('abort', stop)
      asking.value = null
      askingPart.value = null
      askingRow.value = null
      doing.value = null
    }
  }

  /** A list's Set aside and Shiro also sees, as the writer changes them. */
  function setRows(which: 'aside' | 'extras', id: string, rows: string[]) {
    const s = state.value
    if (!s) return
    patch({ [which]: { ...(s[which] ?? {}), [id]: rows } })
  }

  /** The questions whose answers go to one place (`into`). */
  const into = (where: string) => written.value.filter((q) => q.into === where)
  const answerOf = (q: SetupQuestion) => state.value?.answers?.[q.id] ?? q.default
  /** The people kept on the cast step. */
  const people = computed<SetupPerson[]>(() => into('cast').flatMap((q) => keptPeople(answerOf(q))))
  /** The logline as the writer left it. */
  const logline = computed(
    () =>
      into('logline')
        .map((q) => answerOf(q).replace(/\s+/g, ' ').trim())
        .find(Boolean) ?? '',
  )
  /** The movements of the story, or the parts of what the book argues. */
  const movements = computed(() =>
    into('synopsis')
      .flatMap((q) => (q.type === 'list' ? listRows(answerOf(q)) : [answerOf(q).trim()]))
      .filter(Boolean),
  )
  /** The questions the book answers, kept. */
  const questions = computed(() =>
    into('questions')
      .flatMap((q) => answerWords(q, answerOf(q)).split('\n'))
      .filter(Boolean),
  )

  /** The book's genre as Reading found it, for the length. */
  const genreId = computed(() => {
    const g = theBook.value.genre
    return g && genreDef(g)?.fiction === fiction.value ? g : (state.value?.reading?.genre ?? null)
  })
  const genre = computed(() => genreDef(genreId.value))
  /**
   * The length the writer gave, within the length question's bounds: one typed anywhere, or kept
   * from before the bounds held, never makes a book of 7 words or of millions.
   */
  function ownWords() {
    const x = numberOf(state.value?.answers?.words)
    return x === null ? null : Math.min(WORDS_MAX, Math.max(WORDS_MIN, x))
  }
  /** The length: the writer's, else the book's own, else the material's, else the genre's. */
  const words = computed<number>(
    () =>
      ownWords() ??
      theBook.value.words ??
      state.value?.reading?.words ??
      genre.value?.target ??
      (fiction.value ? 80000 : 60000),
  )
  /** The chapters as the length's words make them, before the writer says how many. */
  const chaptersGuess = computed(() =>
    outlineChapters({ words: words.value, chapterWords: genre.value?.chapterWords }),
  )
  /** How many chapters the writer set beside the length (2026-12-03), if they did. */
  const chaptersSet = computed(() => {
    const c = numberOf(state.value?.answers?.chapters)
    return c && c > 0 ? Math.min(60, Math.round(c)) : null
  })
  /** The chapters: the writer's, else the guess from the length. */
  const chapters = computed(() => chaptersSet.value ?? chaptersGuess.value)
  /** A chapter's words: the length over the writer's chapters, else the genre's. */
  const perChapter = computed(() =>
    chaptersSet.value
      ? Math.max(300, Math.round(words.value / chaptersSet.value))
      : chapterWordsOf({ genre: genreId.value }),
  )

  // ---------------------------------------------------------------- making the book

  const making = ref(false)
  /** How far Make the book has gone, for its list. */
  const made = ref<MakePhase | null>(null)
  const makeLog = ref<MakeLog>(emptyLog())
  /**
   * Make the book (docs/start-with-ai, "Make the book"): the template where one is used, the cast
   * into World with their roles, the movements as the book's description, the logline, the other
   * answers as notes named after their step, the braindump as a note. Then the outline is asked
   * for, and waits on the Board. `steps` names each step's note.
   */
  async function make(labels: {
    braindump: string
    logline: string
    /** The movements' note, when the book's description is the writer's own. */
    synopsis?: string
    outline: string
    step: string
    steps: Record<string, string>
    /** The setting up's chat, by name ("Setting up The Heron"). */
    chat?: string
    /** The outline stage's name, cutting the setting up's chat (2A). */
    stage?: string
    /** The chat's answer: the outline's chapters, and the ratings Shiro proposed by name. */
    reply: (n: number, rated: string[]) => string
    /** A described style's skill title ("The book's style"). */
    styleTitle?: string
    /** Its entry in History ("Make the book"). */
    history?: string
  }) {
    const v = workspace.vault
    const s = state.value
    if (!v || !workspace.world || !s?.reading || making.value) return false
    making.value = true
    made.value = 'book'
    makeLog.value = emptyLog()
    failed.value = null
    // The run belongs to the book it started in: Stop, or another book opening, ends it, and from
    // then on nothing is written into the book open nor kept in its state.
    const stop = new AbortController()
    makeStop = stop
    const id = workspace.currentId
    const check = () => {
      if (stop.signal.aborted || workspace.currentId !== id || workspace.vault !== v)
        throw new MakeStopped()
    }
    /** A wait the run lets go of once it is stopped (a slow or hung model, a voice learned). */
    const until = <T>(p: Promise<T>) =>
      new Promise<T>((done, no) => {
        const off = () => no(new MakeStopped())
        if (stop.signal.aborted) return off()
        stop.signal.addEventListener('abort', off, { once: true })
        p.then(done, no).finally(() => stop.signal.removeEventListener('abort', off))
      })
    try {
      await keepNow()
      check()
      const r: Reading = { ...s.reading, fiction: fiction.value, genre: genreId.value }
      const t = template.value
      const l = lang.value
      const cast = people.value
      const line = logline.value
      // What an earlier press already made (the window closed, or a later phase failed), each
      // phase with a hash of what it was made from: one whose answers changed since (a person
      // added, the length, a note's answer, the kind or the template) is made again, the others
      // are not made a second time.
      const done: Record<string, string> =
        s.makeDone && !Array.isArray(s.makeDone) ? { ...s.makeDone } : {}
      const mark = async (phase: string, from: string) => {
        check()
        if (done[phase] === from) return
        done[phase] = from
        patch({ makeDone: { ...done } })
        await keepNow()
      }
      // Everything Make writes is one lasting entry of Shiro's in History, "Make the book", which
      // a press after a stop joins: one Undo takes the book back (as Fill the beats does).
      let key = s.makeKey
      if (!key) patch({ makeKey: (key = newId()) })
      const entry = <T>(fn: () => Promise<T>) =>
        v.history.batch(
          {
            key,
            lasting: true,
            what: 'shiro',
            label: labels.history ?? 'Make the book',
            source: 'shiro',
          },
          fn,
        )
      // Kept at Reading in a book New project made; here in the others, and again in those.
      const own = await entry(() => applyKind(r, v))
      check()
      const w = workspace.world
      if (!w) return false
      const run: MakeRun = { v, w, s, check, until, signal: stop.signal }
      // The Notebook as it was before this press: a page with text then is the writer's.
      const before = new Map(w.list().map((e) => [e.id, !!e.body.trim()]))
      let tAnswers: Record<string, string> = {}
      let structure: BookStructure | null = null
      // The structure the writer named, over the template's and the genre's.
      const named = r.structure
        ? builtinStructures(l).find((x) => x.kind === 'book' && x.id === r.structure)
        : undefined
      if (t) {
        tAnswers = {
          ...templateAnswers(t, {
            characters: cast.map((p) => ({ name: p.name, slot: p.slot ?? null, facts: [] })),
            ...(line ? { premise: line } : {}),
            choices: r.answers,
          }),
          // The template's own questions Shiro asked (`ask.<id>`), as the writer left them.
          ...Object.fromEntries(
            written.value.flatMap((q) => {
              const id = q.into?.startsWith('ask.') ? q.into.slice(4) : ''
              const a = answerWords(q, answerOf(q))
              return id && a && t.ask.some((x) => x.id === id) ? [[id, a]] : []
            }),
          ),
        }
        structure = named?.kind === 'book' ? named : templateStructures(t, l).book
      }
      const bookFrom = hashOf({
        fiction: r.fiction,
        genre: r.genre,
        template: t?.id ?? null,
        structure: r.structure,
        words: words.value,
        tAnswers,
      })
      if (done.book !== bookFrom)
        await entry(async () => {
          if (t) {
            const st = templateStructures(t, l)
            // Set before the template, which keeps the structure a book has.
            if (named?.kind === 'book') await setBookStructure(v, named)
            check()
            // Made a second time, the template is added to what it made the first time (the book
            // has it now): nothing it made is made twice.
            await addFromTemplate(v, {
              template: t,
              answers: tAnswers,
              available: templates.forNewProject(l).items,
              book: st.book,
              scene: st.scene,
              world: w,
              makes: true,
              start: 'structure',
              // Nothing of the template's own outline: Shiro's waits on its own page until kept.
              shiroOutlines: true,
              target: words.value,
            })
            check()
            // A template of no genre takes the book's away: the genre Reading found comes back.
            if (!t.genre && r.genre && genreDef(r.genre)?.fiction === r.fiction && !v.project.genre)
              await saveBook(v, { genre: r.genre })
            // Added to a book of the writer's own chapters, the template leaves its length alone.
            if (v.project.goals?.target !== words.value)
              await v.saveProject({ goals: { ...v.project.goals, target: words.value } })
            // A template that lists its extensions sets exactly those: the writer's own stay on.
            const after = extensionsOn(v.project)
            if (own.some((x) => !after.includes(x)))
              await v.saveProject({
                extensions: EXTENSION_IDS.filter((x) => after.includes(x) || own.includes(x)),
              })
          } else {
            // The genre's passes, structures and length, as a new book of it starts with; in a book
            // that was there before, only those it lacks.
            await startBook(v, { lacking: !!settingUp.current?.existing })
            check()
            // And its usual labels, as its template has them; a novel's or a non-fiction book's for
            // a genre with none (docs/start-with-ai, "Make the book").
            if (!v.project.labels?.length) {
              const plain = builtinTemplates(l).find(
                (x) => isBookTemplate(x) && x.id === (r.fiction ? 'novel' : 'non-fiction-proposal'),
              )
              const kind = genreTemplate(bookOf(v.project, v.series), l) ?? plain
              const labels = kind && isBookTemplate(kind) ? (kind.labels ?? []) : []
              if (labels.length) await v.saveProject({ labels: labels.map((x) => ({ ...x })) })
            }
            if (named?.kind === 'book') await setBookStructure(v, named)
            await v.saveProject({ goals: { ...v.project.goals, target: words.value } })
          }
        })
      if (!t && named) makeLog.value.structure = named.name
      await mark('book', bookFrom)
      if (structure) makeLog.value.structure = structure.name
      makeLog.value.chapters = chapters.value ?? 0
      makeLog.value.words = words.value
      // The Notebook: the cast, then the places, ideas and sources the steps settled. Shiro's call
      // for those is the slow part, so it shows under its own step.
      made.value = 'cast'
      const castFrom = hashOf(cast)
      if (done.cast !== castFrom) await entry(() => writeCast(run, cast, before))
      await mark('cast', castFrom)
      const context = settled()
      const entriesFrom = hashOf({ fiction: r.fiction, context })
      if (done.entries !== entriesFrom) await entry(() => writeEntries(run, r.fiction, context))
      await mark('entries', entriesFrom)
      made.value = 'notes'
      const notesFrom = hashOf({
        answers: s.answers ?? {},
        touched: s.touched ?? [],
        steps: labels.steps,
        braindump: s.braindump,
        line,
        movements: movements.value,
      })
      if (done.notes !== notesFrom)
        await entry(async () => {
          if (movements.value.length) {
            const pub = readPublish(v.project)
            const text = movements.value.join('\n\n')
            // The book's description is the movements, unless the writer has one of their own; the
            // one an earlier press wrote is written again. Theirs kept, the movements are a note.
            if (!pub.description?.trim() || done.description === hashOf(pub.description.trim())) {
              await v.saveProject({
                publish: { ...(v.project.publish as object), description: text },
              })
              done.description = hashOf(text)
            } else {
              const typed = into('synopsis').some((q) => s.touched?.includes(q.id))
              const name = labels.synopsis ?? 'Synopsis'
              await note(run, name, `${text}\n`, typed ? {} : { ai_filled: ['body'] })
              makeLog.value.notes.push(name)
            }
          }
          await writeNotes(run, labels.steps)
          // The logline: in the template's premise note when it has one, else a note of its own,
          // as when the book held that note already and the template added nothing to it.
          const typed = into('logline').some((q) => s.touched?.includes(q.id))
          const bodies = (n: BinderNode): string[] =>
            n.kind === 'folder' ? n.children.flatMap(bodies) : [v.bodyOf(n.id)]
          const placed =
            t &&
            checklist.value.story.some((x) => x.into === 'note.premise') &&
            v.notes.children.flatMap(bodies).some((b) => b.includes(line))
          if (line && !placed) {
            await note(run, labels.logline, `${line}\n`, typed ? {} : { ai_filled: ['body'] })
            makeLog.value.notes.push(labels.logline)
          }
          if (s.braindump.trim()) {
            await note(run, labels.braindump, `${s.braindump.trim()}\n`, {})
            makeLog.value.notes.push(labels.braindump)
          }
        })
      await mark('notes', notesFrom)
      workspace.touch()
      workspace.touchWorld()
      await useStructuresStore().reload()
      check()
      // The structure the book has once made: the template's, or the book's own that it kept.
      structure = useStructuresStore().book ?? structure
      // How it reads (docs/start-with-ai, "How it reads"): the style skill goes in before the
      // outline is asked, so the outline, the beats and the draft all read it.
      made.value = 'style'
      const styleId = answers.value[STYLE_STEP] ?? styleDefault()
      const described = styleId === STYLE_DESCRIBE ? (answers.value[STYLE_OWN_ANSWER] ?? '') : ''
      const styleFrom = hashOf({
        styleId,
        described,
        written: s.written?.style?.written ?? [],
      })
      if (done.style !== styleFrom) {
        const turnOn = (id: string) =>
          until(
            bookStyle.apply(id, {
              written: s.written?.style?.written ?? [],
              described: id === STYLE_DESCRIBE ? described : '',
              pages: pages.value,
              lang: l,
              describedTitle: labels.styleTitle ?? 'The book’s style',
              // A voice learned while another book opened is not this one's to keep.
              still: () => !stop.signal.aborted && workspace.vault === v,
            }),
          )
        let styled = await entry(() => turnOn(styleId))
        check()
        // A style picked that could not be made (no model to learn a voice from the pages, a call
        // that failed) is said in the making list, and the book takes Shiro's pick in its place.
        if (!styled && styleId && styleId !== STYLE_OWN && styleId !== STYLE_DESCRIBE) {
          makeLog.value.styleMissed = true
          const o = s.written?.style
          const instead = [o?.pick, o?.written[0]?.id].find(
            (x) => x && x !== styleId && x !== STYLE_PAGES && x !== STYLE_OWN,
          )
          if (instead) styled = await entry(() => turnOn(instead))
          check()
        }
        if (styled) makeLog.value.style = styled
      }
      await mark('style', styleFrom)
      // The cover picked on its step, when there is one: never a reason to stop. A picture still on
      // its way is waited for, a while.
      const cover = useStartCoverStore()
      const coverFrom = hashOf(answers.value.cover ?? '')
      if (done.cover !== coverFrom && cover.keeps) {
        made.value = 'cover'
        await entry(() => until(cover.keep()))
      }
      await mark('cover', coverFrom)
      // The pictures kept on the device for the step are not needed any more.
      if (id) void forgetCoverPictures(id)
      made.value = 'outline'
      // What the outline is built on, read now: the state goes once the book is made.
      const outline = outlineAsk(t, structure, tAnswers, labels)
      // The request and the next step are kept before the state goes: a window closed in between
      // left a made book still on its questions, reading its title alone as its notes.
      await useOutlineDraftStore().keepRequest({
        message: labels.outline,
        ...(labels.chat ? { title: labels.chat } : {}),
        ...(labels.stage ? { stage: labels.stage } : {}),
        outline: {
          premise: outline.premise,
          options: outline.options,
          title: outline.title,
          seeds: outline.seeds,
        },
      })
      check()
      await go('outline', labels.step)
      check()
      await writeSetup(v.fs, null)
      state.value = null
      void useShiroStore().proposeOutline(labels.outline, outline, labels.chat, labels.stage)
      return true
    } catch (e) {
      // Stopped, or another book opened: nothing is said (a failure was said where it came).
      if (!(e instanceof MakeStopped)) fail(e)
      return false
    } finally {
      if (makeStop === stop) makeStop = null
      making.value = false
      made.value = null
    }
  }
  /** Make the book's Stop: what is made stays, and the next press goes on from there. */
  let makeStop: AbortController | null = null
  function stopMake() {
    makeStop?.abort()
  }
  // Make the book is its book's: another one opened, it stops there, and what it said of it (a
  // style that could not be made) is not said over another book's outline.
  watch(
    () => workspace.currentId,
    () => {
      stopMake()
      makeLog.value = emptyLog()
      rewrote.value = 0
    },
  )

  /**
   * Each person kept in World, with their role in the book's cast and what is known of them. A
   * person the Notebook has already (by name or alias, whatever the case or the accents) is that
   * entry, and their row in the cast is under the entry's own name, with the role the card gives.
   */
  async function writeCast(run: MakeRun, list: SetupPerson[], before: Map<string, boolean>) {
    const { v, w } = run
    const cast: CastMember[] = [...workspace.cast]
    // Each person's line as Shiro wrote it on the card, before the writer changed any.
    const shiros = new Map(
      into('cast')
        .flatMap((q) => keptPeople(q.default))
        .map((p) => [p.name.trim(), p.line.trim()]),
    )
    for (const p of list) {
      const name = p.name.trim()
      // A template role was made by the template, named from the answers.
      let e = sameEntry(w, name)
      if (!e) e = await w.create('character', name, {})
      run.check()
      // Their line once: a book made a second time added it to their page again.
      const line = p.line.trim()
      const body =
        line && e.body.includes(line)
          ? e.body.trim()
          : [e.body.trim(), line].filter(Boolean).join('\n\n')
      // A page the writer had already written stays theirs, whatever role the template gave it:
      // Shiro's line joins it unmarked. A page the template made, or one Shiro marked, is Shiro's.
      // A line the writer typed on the card is theirs too.
      const filled = Array.isArray(e.data.ai_filled) && e.data.ai_filled.includes('body')
      const theirs = !!before.get(e.id) && !filled
      const typed = !!line && shiros.get(name) !== line
      await w.update(
        e.id,
        line && !theirs && !typed ? { ai_filled: ['body'] } : {},
        body ? `${body}\n` : undefined,
      )
      run.check()
      const at = cast.findIndex((m) => m.entry === e.name)
      if (at < 0) cast.push({ entry: e.name, role: p.role })
      else cast[at] = { ...cast[at]!, role: p.role }
      makeLog.value.entries.push({ kind: e.kind, name: e.name })
    }
    await v.saveProject({ cast })
  }

  /** The answers given, one a line, but the question `but`'s: what is settled, as Shiro reads it. */
  function settled(but?: string, only: (q: SetupQuestion) => boolean = () => true): string {
    const s = state.value
    return written.value
      .filter((x) => x.id !== but && only(x))
      .map((x) => [x.question, answerWords(x, s?.answers?.[x.id])] as const)
      .filter(([, a]) => a)
      .map(([question, a]) => `${question}: ${a.replace(/\n/g, '; ')}`)
      .join('\n')
  }

  /**
   * The rest of the Notebook the steps settled (docs/start-with-ai, "Make the book"): places,
   * groups and objects in fiction; ideas, sources, people and tools outside it. Each with its line
   * and the AI dot, in the kinds the book shows. The outline then sets its scenes in those places.
   * Done only on an answer: no model, a credit stop or an error stops Make, said as any step's
   * failure, and the next press asks again.
   */
  async function writeEntries(run: MakeRun, fictionBook: boolean, context: string) {
    const { v, w } = run
    const want: EntryKind[] = fictionBook
      ? ['place', 'group', 'item']
      : ['idea', 'source', 'character', 'item']
    const on = entryKindsOn(v.project, v.series)
    const kinds = want.filter((k) => on.includes(k))
    if (!kinds.length) return
    const m = await run.until(model())
    run.check()
    // No model, AI off, the keychain locked: said by `model()`.
    if (!m) throw new MakeStopped()
    const material = await run.until(partsFor(m, run.signal, run.s))
    run.check()
    const ideas = await run.until(
      proposeEntries(
        m,
        {
          material,
          context,
          kinds,
          known: w.list().map((e) => e.name),
          fiction: fictionBook,
          language: language(),
        },
        run.signal,
      ),
    )
    for (const e of ideas) {
      run.check()
      if (sameEntry(w, e.name)) continue
      const made = await w.create(e.kind, e.name, {})
      if (e.line) await w.update(made.id, { ai_filled: ['body'] }, `${e.line}\n`)
      makeLog.value.entries.push({ kind: e.kind, name: e.name })
    }
  }

  /**
   * The other answers as notes, one a step, named after it: each question, then its answer. One
   * that holds an answer of Shiro's carries the AI dot until the writer edits it (typing in it takes
   * the dot away, and Make never writes over it after).
   */
  async function writeNotes(run: MakeRun, names: Record<string, string>) {
    const steps = run.s.written?.steps ?? []
    for (const st of steps) {
      const body = written.value
        .filter((q) => q.step === st.id && (q.into === 'note' || q.into === 'questions'))
        .map((q) => [q.question, answerWords(q, answerOf(q))] as const)
        .filter(([, a]) => a)
        .map(
          ([q, a]) =>
            `**${q}**\n\n${
              a.includes('\n')
                ? a
                    .split('\n')
                    .map((x) => `- ${x}`)
                    .join('\n')
                : a
            }`,
        )
        .join('\n\n')
      if (body) {
        const name = names[st.id] ?? st.title
        // Shiro's while one of its answers is: a note of the writer's answers alone is theirs.
        const touched = new Set(run.s.touched ?? [])
        const shiros = written.value.some(
          (q) =>
            q.step === st.id &&
            (q.into === 'note' || q.into === 'questions') &&
            answerWords(q, answerOf(q)) &&
            !touched.has(q.id),
        )
        await note(run, name, `${body}\n`, shiros ? { ai_filled: ['body'] } : {})
        makeLog.value.notes.push(name)
      }
    }
  }
  /**
   * A note With AI makes, once: one of that name that reads the same, or that Shiro wrote and the
   * writer has not touched, is that note (the book was made a second time), not a second one.
   */
  async function note(run: MakeRun, title: string, body: string, meta: Record<string, unknown>) {
    run.check()
    const v = run.v
    const same = v.notes.children.find((n) => n.kind !== 'folder' && n.title === title)
    if (same && v.bodyOf(same.id).trim() === body.trim()) return
    const shiros = Array.isArray(same?.meta.ai_filled) && same.meta.ai_filled.includes('body')
    if (same && shiros) await v.saveScene(same.id, body)
    else await v.createScene(v.notes.id, title, undefined, body, meta)
  }

  /** The outline's request: the brief, the length, the scaffold and what its cards seed. */
  function outlineAsk(
    t: BookTemplate | null,
    structure: BookStructure | null,
    tAnswers: Record<string, string>,
    labels: { outline: string; reply: (n: number, rated: string[]) => string },
  ) {
    const s = state.value!
    const r = s.reading!
    const l = lang.value
    const chapterWords = perChapter.value
    const seeds: OutlineSeeds = {}
    let scaffold: OutlineScaffold | undefined
    let povs: string[] = []
    if (r.plan) scaffold = { kind: 'writer', outline: r.plan }
    else if (t && structure) {
      const cards = beatCards(t, structure, tAnswers)
      if (t.start === 'beats' && cards.length) {
        const names = castNames(t, tAnswers)
        const lanes = new Map(t.lanes.map((x) => [x.id, fillNames(x.name, names)]))
        scaffold = {
          kind: 'cards',
          cards: cards.map((c): OutlineCard => ({
            id: c.id,
            name: fillNames(c.name, names),
            at: c.at,
            ...(c.beat ? { beat: c.beat } : {}),
            ...(c.text ? { text: fillNames(c.text, names) } : {}),
          })),
        }
        seeds.cards = Object.fromEntries(
          cards.map((c) => {
            const seed = cardScene(c, names, l, c.lane ? lanes.get(c.lane) : undefined)
            // A card written for one lead's point of view keeps it, as the template's own books do.
            const pov = c.pov ? names.get(c.pov) : undefined
            return [c.id, pov ? { ...seed, meta: { ...seed.meta, pov } } : seed]
          }),
        )
        // The template's turns of point of view (a dual-POV romance's two leads), by name.
        const turns = resolvedPlan(t, tAnswers)
          .pov.map((x) => names.get(x))
          .filter((x): x is string => !!x)
        if (turns.length > 1) povs = turns
      }
    }
    // Outside fiction, each section on a section template where one fits (How-to section, Case
    // study), with its prompts (docs/start-with-ai, "The outline").
    let sections: { id: string; name: string }[] = []
    if (!fiction.value && t?.subtemplates.scenes.length) {
      const own = templates
        .forNewProject(l)
        .items.filter(
          (x): x is typeof x & TextTemplate =>
            x.kind === 'scene' && t.subtemplates.scenes.includes(x.id),
        )
      sections = own.map((x) => ({ id: x.id, name: x.name }))
      seeds.templates = Object.fromEntries(
        own.map((x) => [
          x.id,
          { meta: { template: x.id }, body: renderTemplateBody(x.body), label: x.name },
        ]),
      )
    }
    if (!scaffold && structure) {
      // Laid on the chapters the outline's rules ask for (60 at most), never on more: a beat on
      // chapter 71 of 80 was never asked. More beats than that raise the count to theirs.
      const plan = beatOutline(structure, {
        target:
          (outlineChapters({
            words: words.value,
            chapterWords,
            ...(chaptersSet.value ? { chapters: chaptersSet.value } : {}),
          }) ?? 0) * Math.max(500, chapterWords),
        chapterWords,
        parts: genre.value?.parts ?? PARTS_DEFAULT,
      })
      scaffold = {
        kind: 'structure',
        chapters: plan.chapters.map((c) => ({
          ...(c.part !== null && plan.parts[c.part] ? { part: plan.parts[c.part]!.name } : {}),
          beats: c.beats.map((b) => b.name),
        })),
      }
    }
    const asked = questions.value.length
      ? `Questions the book answers, each in the section that answers it:\n${questions.value.map((q) => `- ${q}`).join('\n')}`
      : ''
    const castLine = people.value.length
      ? `Cast: ${people.value.map((p) => (p.line ? `${p.name} (${p.role}): ${p.line}` : `${p.name} (${p.role})`)).join('; ')}`
      : ''
    // The movements once: the book's description holds them when Make put them there, and the
    // outline's brief sends it. The writer's notes only where there are none.
    const story = movements.value.join('\n\n')
    const described = readPublish(workspace.vault!.project).description?.trim() === story.trim()
    const long = movements.value.length ? (described ? '' : story) : s.braindump
    // The cast and the questions before the long text, which is cut to fit.
    const premise = [logline.value, castLine, asked, long].filter(Boolean).join('\n\n') || story
    // Every other answer (how it ends, the stakes, the tone, the setting), as the Notebook's call
    // reads them: the ones above are in the premise already.
    const inPremise = new Set(['cast', 'logline', 'synopsis', 'questions'])
    const other = settled(undefined, (q) => !inPremise.has(q.into ?? ''))
    return {
      premise,
      options: {
        ...(other ? { settled: other } : {}),
        words: words.value,
        chapterWords,
        ...(chaptersSet.value ? { chapters: chaptersSet.value } : {}),
        ...(scaffold ? { scaffold } : {}),
        ...(sections.length ? { templates: sections } : {}),
        ...(povs.length ? { povs } : {}),
        // Up to two properties of Shiro's own, for a book with none (docs/start-with-ai).
        invent: true,
        parts: genre.value?.parts ?? PARTS_DEFAULT,
      },
      title: labels.outline,
      reply: (o: { chapters: { scenes: unknown[] }[]; fields?: { name: string }[] } | null) =>
        labels.reply(o ? o.chapters.length : 0, o?.fields?.map((f) => f.name) ?? []),
      seeds,
    }
  }

  // ---------------------------------------------------------------- after the book is made

  const actions = useActionsStore()
  /** Fill the beats (docs/start-with-ai, "Beats"): Plan beats on each scene, three at a time. */
  const beatsJob = useSceneJob(
    async (id, signal) => {
      const a = actions.find('beats')
      if (!a) return false
      // At its turn, the scene as the book has it now: deleted, given beats meanwhile (by hand,
      // the ensō, the chat) or out of Shiro's reach, it is left. Planned again, the writer's
      // beats were written over and marked as Shiro's.
      const n = workspace.vault?.node(id)
      // Planned again from its card meanwhile: that call is its plan, not a second one.
      if (!n || !plannable(n) || replans.has(id)) return true
      let why = ''
      const words = sceneAim(id)
      const ok = await actions.runAndDeliver(a, {
        place: { scene: id },
        signal,
        ...(words ? { words } : {}),
        ...(beatsModel ? { model: beatsModel } : {}),
        again: beatsAgain,
        lighter: beatsLighter,
        onError: (m) => (why = m),
        delivering: (go) => deliverBeats(a.title, go),
      })
      // The sheet shows each scene's beats as they come: no "Filled 1 field" for every one.
      actions.notice = null
      // Shiro Cloud said no: the run waits as a whole, where each call in flight left its own way
      // on and the last one won, planning one scene outside the run once the writer had paid.
      if (!ok && !signal.aborted && useAiStore().waiting?.resume === beatsAgain) {
        beatsShort.value = true
        beatsJob.pause()
        return false
      }
      if (signal.aborted) return false
      // What stops every scene alike stops the run; one scene's trouble is noted and the run goes
      // on. An answer that left the scene without beats is no plan: it counted as done.
      if (!ok) return stepFailed(why || 'empty')
      const after = workspace.vault?.node(id)
      return !after || hasBeats(after) ? true : { failed: 'empty' }
    },
    {
      parallel: 3,
      order: (ids) => inOrder(ids, workspace.vault?.scenes().map((s) => s.id) ?? []),
      backoff: [5000, 15000],
      finish: true,
    },
  )
  /**
   * The words the draft will aim for in this scene (the plan alone, as nothing is written yet):
   * Plan beats sizes the plan to it, so a short scene does not get eight beats to write.
   */
  function sceneAim(id: string): number | undefined {
    const v = workspace.vault
    if (!v) return undefined
    const t = v.project.goals?.target
    const plan = useStructuresStore().progress?.aims ?? {}
    const scenes = v.scenes().map((s) => {
      const own = sceneInfo(s).target
      return { id: s.id, words: 0, aim: plan[s.id] ?? null, own: own && own > 0 ? own : null }
    })
    const aims = draftAims(
      typeof t === 'number' && t > 0 ? t : null,
      scenes,
      scenes.map((s) => s.id),
    )
    return aims[id]
  }
  /**
   * The run's beats go into the book one scene at a time, all in one entry in History for the
   * run (joined by its key, whatever came between): answers that came back together shared one
   * change, a field the writer set at that moment was recorded inside Shiro's, and a long book got
   * a "Plan beats" entry a scene. Fill the beats again on what is left joins it too.
   */
  let beatsRun = ''
  let delivering: Promise<unknown> = Promise.resolve()
  function deliverBeats(label: string, go: () => Promise<boolean>): Promise<boolean> {
    const v = workspace.vault
    const run = (beatsRun ||= newId())
    const next = delivering.then(() =>
      v
        ? v.history.batch({ key: run, lasting: true, what: 'shiro', label, source: 'shiro' }, go)
        : go(),
    )
    delivering = next.catch(() => {})
    return next
  }
  /** The run waits for Shiro Cloud's credits: paused, and it goes on by itself once there are some. */
  const beatsShort = ref(false)
  /** The run goes on Shiro's lighter model, the way on the writer took at the credit stop. */
  let beatsModel: ModelRef | null = null
  const beatsAgain = () => {
    beatsShort.value = false
    beatsJob.resume()
  }
  const beatsLighter = (m: ModelRef) => {
    beatsModel = m
    beatsAgain()
  }
  watch(
    () => beatsJob.job.value?.state,
    (st) => {
      if (st !== 'paused') beatsShort.value = false
      // The lighter model was the way on for this run only: the next one, here or in another
      // book, runs on the book's own.
      if (st !== 'paused' && st !== 'running') beatsModel = null
    },
  )
  // The run is its book's: another one opened, it stops, and what its calls bring back is dropped.
  watch(
    () => workspace.currentId,
    () => {
      beatsJob.reset()
      beatsRun = ''
      beatsModel = null
    },
  )
  const hasBeats = (n: BinderNode) => {
    const beats = n.meta.beats
    return Array.isArray(beats) ? beats.length > 0 : !!String(beats ?? '').trim()
  }
  /** Shiro may plan it: not hidden from it, not locked, no beats yet, a synopsis to plan from. */
  const plannable = (n: BinderNode) =>
    !hiddenFromShiro(n) &&
    !useShiroStore().isLocked(n.id) &&
    !hasBeats(n) &&
    !!String(n.meta.synopsis ?? '').trim()
  /**
   * The scenes that have a synopsis and no beats, Shiro may read, in the book's order. One being
   * planned again from its card is not among them: Fill the beats would ask for it a second time.
   */
  function unplanned(): string[] {
    void replanning.value
    const v = workspace.vault
    if (!v) return []
    return v
      .scenes()
      .filter((n) => plannable(n) && !replans.has(n.id))
      .map((n) => n.id)
  }
  /**
   * Scenes Shiro may plan but has nothing to plan from: no synopsis, no beats. Fill the beats
   * leaves them, and the foot says how many, where it said "Beats filled".
   */
  function unsynopsised(): number {
    const v = workspace.vault
    if (!v) return 0
    return v
      .scenes()
      .filter(
        (n) =>
          !hiddenFromShiro(n) &&
          !useShiroStore().isLocked(n.id) &&
          !hasBeats(n) &&
          !String(n.meta.synopsis ?? '').trim(),
      ).length
  }
  /**
   * After Keep: on to the beats in `book`, the book the keep started in. Another one open by then
   * (the palette changed books while the outline was written), nothing is set or planned there.
   */
  async function fillBeats(label: string, book = workspace.currentId) {
    if (!book || workspace.currentId !== book) return
    await go('beats', label)
    if (workspace.currentId !== book) return
    beatsModel = null
    beatsRun = newId()
    await beatsJob.start(unplanned())
  }

  /** Scenes planned again one at a time, from the ensō on their card: the stop of each. */
  const replans = new Map<string, AbortController>()
  const replanning = ref<string[]>([])
  /** Why planning a scene again failed, by scene, until it is asked again. */
  const replanFailed = ref<Record<string, string>>({})
  /** Scenes planned again that wait for Shiro Cloud's credits: they go on by themselves after. */
  const replanShort = ref<string[]>([])
  /** The way on each of those left at the credit stop. */
  const replanAgain = new Map<string, () => void>()
  /** Undo for the beats a Plan again gave, by scene, on its card: the notice that had it is not shown. */
  const replanUndo = shallowRef<Record<string, () => Promise<void>>>({})
  const dropUndo = (id?: string) => {
    replanUndo.value = id
      ? Object.fromEntries(Object.entries(replanUndo.value).filter(([k]) => k !== id))
      : {}
  }
  async function undoPlanAgain(id: string) {
    const u = replanUndo.value[id]
    dropUndo(id)
    await u?.()
    actions.notice = null
  }
  /**
   * Plan beats on one scene again, with what the writer said should change. The way on waits for
   * it (a late answer changed the beats under a draft already started); it can be cancelled, and
   * a failure is said on the card. Stopped for credits, it waits on its card and runs again by
   * itself, with the same guards, once the writer has paid.
   */
  async function planAgain(id: string, guide = '', model?: ModelRef) {
    const a = actions.find('beats')
    if (!a || replans.has(id)) return
    const ac = new AbortController()
    replans.set(id, ac)
    replanning.value = [...replanning.value, id]
    const failed = { ...replanFailed.value }
    delete failed[id]
    replanFailed.value = failed
    dropUndo(id)
    let why = ''
    let waits = false
    const release = () => {
      if (replans.get(id) !== ac) return
      replans.delete(id)
      replanAgain.delete(id)
      replanning.value = replanning.value.filter((x) => x !== id)
      replanShort.value = replanShort.value.filter((x) => x !== id)
    }
    const again = (m?: ModelRef) => {
      if (replanAgain.get(id) !== resume || ac.signal.aborted) return
      release()
      void planAgain(id, guide, m)
    }
    const resume = () => again()
    try {
      const words = sceneAim(id)
      const ok = await actions.runAndDeliver(a, {
        place: { scene: id },
        signal: ac.signal,
        ...(guide ? { guide } : {}),
        ...(words ? { words } : {}),
        ...(model ? { model } : {}),
        again: resume,
        lighter: (m) => again(m),
        onError: (m) => (why = m),
      })
      const undo = actions.notice?.undo
      actions.notice = null
      if (!ok && !ac.signal.aborted && useAiStore().waiting?.resume === resume) {
        waits = true
        replanAgain.set(id, resume)
        replanShort.value = [...replanShort.value, id]
        ac.signal.addEventListener('abort', release, { once: true })
        return
      }
      const after = ok ? workspace.vault?.node(id) : null
      // An answer that left the scene without beats is no plan, as in the run.
      if (ok && after && !hasBeats(after)) why = 'empty'
      if ((!ok || why === 'empty') && !ac.signal.aborted && why)
        replanFailed.value = { ...replanFailed.value, [id]: why }
      else if (ok && undo) replanUndo.value = { ...replanUndo.value, [id]: undo }
    } finally {
      if (!waits) release()
    }
  }
  // Something else took the credit stop's way on: the scene waiting there is not run again.
  watch(
    () => useAiStore().waiting,
    (w) => {
      for (const [id, f] of replanAgain) if (w?.resume !== f) replans.get(id)?.abort()
    },
  )
  function cancelPlanAgain(id?: string) {
    for (const [k, ac] of replans) if (!id || k === id) ac.abort()
  }
  // Another book opened: what was asked again for this one is dropped with it.
  watch(
    () => workspace.currentId,
    () => {
      cancelPlanAgain()
      replanFailed.value = {}
      dropUndo()
    },
  )
  /**
   * The first draft (docs/start-with-ai, "The first draft"): every scene with a plan and no text,
   * from the book's first, written into the book on the setup sheet.
   */
  async function writeDraft(label: string, kept = '') {
    beatsJob.reset()
    cancelPlanAgain()
    dropUndo()
    await go('draft', label)
    await useNextScenesStore().writeBook(kept)
  }
  /**
   * The draft is the writer's: the setting up ends. From the draft step, every draft goes into the
   * book first, as one change of Shiro's named `kept` (History takes it all back). The scene to
   * open Write on, or null.
   */
  async function finish(kept?: string): Promise<string | null> {
    const next = useNextScenesStore()
    // It ends the book it was pressed in: another opened meanwhile keeps its setting up.
    const v = workspace.vault
    const gone = () => workspace.vault !== v
    next.endBook()
    beatsJob.reset()
    if (kept && settingUp.drafting) await next.keepAll(kept)
    if (gone()) return null
    await next.settleInBook()
    if (gone()) return null
    await settingUp.save(null)
    return v?.scenes()[0]?.id ?? null
  }
  /** The writer takes it from here: the setting up ends, what was made stays, drafts included. */
  async function leave(kept?: string) {
    cancel()
    beatsJob.reset()
    const next = useNextScenesStore()
    next.endBook()
    if (kept && settingUp.drafting) await next.keepAll(kept)
    await next.settleInBook()
    // What the steps waited with goes with them.
    clearTimeout(timer)
    timer = undefined
    const v = workspace.vault
    if (v && state.value) await writeSetup(v.fs, null).catch(() => {})
    if (workspace.currentId) await forgetSparkDraft(bookDraftKey(workspace.currentId))
    await settingUp.drop()
  }

  const files = shallowRef<Attachment[]>([])
  watch(
    () => state.value?.files,
    (f) => (files.value = f ?? []),
  )

  return {
    state,
    busy,
    failed,
    failure,
    making,
    made,
    makeLog,
    material,
    cut,
    unreadable,
    doing,
    foundSoFar,
    asking,
    askingPart,
    askingRow,
    template,
    templateChoices,
    checklist,
    fiction,
    answers,
    written,
    words,
    chapters,
    chaptersGuess,
    chaptersSet,
    chapterWords: perChapter,
    genre,
    people,
    logline,
    movements,
    questions,
    begin,
    handed,
    spark,
    go,
    read,
    writeSteps,
    writeStyles,
    pagesEnough,
    setAnswers,
    at,
    confirmBook,
    rewrote,
    again,
    setRows,
    patch,
    flush,
    load,
    make,
    stopMake,
    cancel,
    beatsJob,
    beatsShort,
    fillBeats,
    unplanned,
    unsynopsised,
    planAgain,
    cancelPlanAgain,
    replanning,
    replanFailed,
    replanShort,
    replanUndo,
    undoPlanAgain,
    writeDraft,
    finish,
    leave,
    files,
  }
})
