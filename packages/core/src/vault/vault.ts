import type { Calendar } from '../calendar'
import type { Document } from 'yaml'
import type { ProjectType } from '../project'
import {
  bookData,
  bookFromType,
  defaultExtensions,
  type Audience,
  type BookSettings,
  type ExtensionId,
  type BookFormat,
  type Shape,
} from '../book'
import {
  basename,
  dirname,
  FOLDER_ID_FILE,
  join,
  trashPath,
  type VaultEntry,
  type VaultFs,
} from './fs'
import { noteTrashed, takeFromTrash } from './trash'
import { parseFile, serializeFile } from './frontmatter'
import { newId } from './ids'
import {
  chapterTitle,
  isChapterTitle,
  isPartTitle,
  makeName,
  partTitle,
  safeTitle,
  newSceneTitle,
  splitName,
  autoSceneTitle,
  isBookWideNaming,
  isSceneNaming,
  type ChapterWord,
  type SceneNaming,
} from './names'
import { bookNames, type SceneWord } from '../book'
import { countWords } from './words'
import { merge3 } from '../diff'
import { History, type MetaChange } from '../history'
import { statusesFor, type LabelDef } from '../meta'
import { fieldDefaults, type KeywordDef, type SceneFieldDef } from '../fields'
import { builtinDefaultMeta } from '../details'
import type { Goals } from '../goals'
import type { BookTemplate, TemplateDefaults } from '../templates/parse'
import type { BookStructure, SceneStructure } from '../structures/parse'
import { parseBookmarks, type Bookmark } from '../bookmarks'
import type { HighlightKey } from '../markers'
import { parseStash, type StashItem } from '../stash'
import type { Collection } from '../collections'
import type { PlotlineDef } from '../plot'
import type { PassDef } from '../passes'
import type { Sprint } from '../sprints'
import { defaultSpelling, isSpellingOf, type Spelling } from '../spelling'
import { ChangeBus, type ChangeOrigin } from '../story/changes'
import { LedgerStore } from '../story/ledger'
import { Readings } from '../story/readings'

export const SCHEMA_VERSION = 1
/**
 * The newest `schema` this Shiro reads (docs/analysis section 25). Schema 2 has the ledger and
 * progressions: the first time Shiro writes either, it raises the project to 2, and a Shiro that
 * finds a newer schema than it knows opens the project with a notice to update.
 */
export const KNOWN_SCHEMA = 3
/**
 * A Carnet is made at schema 3 (docs/specs/2026-12-06-carnet.md), so a Shiro from before Carnets
 * opens one with its notice to update instead of reading it as a novel.
 */
export const CARNET_SCHEMA = 3
/** A Carnet being written in tells Home it changed this often at most. */
const CARNET_SUMMARY_EVERY = 60_000
export const LEDGER_SCHEMA = 2
export const META_DIR = '.shiro'
/** Where the book's pages before and after the story live (pages.ts), beside `Manuscript`. */
export const MATTER_FOLDERS = { front: 'Front matter', back: 'Back matter' } as const
export const TRASH_DIR = '.trash'
/** Sprints kept in the history, so it stays small enough to read on every launch. */
const MAX_SPRINTS = 1000

/** `.shiro/project.json`: what Markdown cannot hold. Unknown keys are preserved. */
export interface ProjectFile {
  id: string
  title: string
  /**
   * `carnet` for a Carnet (docs/specs/2026-12-06-carnet.md): folders and pages, no manuscript.
   * Absent for a book. Set when the project is made and never changed.
   */
  kind?: 'carnet'
  /** The book's settings (book.ts): read them with `bookOf`, never these keys one by one. */
  format?: BookFormat
  fiction?: boolean
  genre?: string | null
  shape?: Shape
  audience?: Audience
  /** The Notebook's name; absent for World or Research. */
  notebook?: string
  /** What the writer calls chapters and scenes; absent ones follow the book (book.ts `bookNames`). */
  names?: {
    /** One of `CHAPTER_WORDS`, or the writer's own word ("Lesson", "Day {n}"). */
    chapter?: ChapterWord | string
    scene?: SceneWord
    /** How Shiro names new scenes (docs/specs/2026-11-22-scene-names.md); absent: by the book. */
    newScenes?: SceneNaming
  }
  /**
   * How Shiro numbers chapters in a book with parts: on through the book (`book`, the default), or
   * from 1 again in each part (`part`). In Settings › Book; Export numbers them the same way.
   */
  chapterNumbers?: ChapterNumbers
  /** Shiro's extensions on in this book (book.ts); its series can turn on more. */
  extensions?: ExtensionId[]
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The spelling variant (`en-GB`). Absent (a plain folder): the language's default. See `spellingOf`. */
  spelling?: Spelling
  schema: number
  /** Numeric prefixes on file names (default). Off: order lives in `.shiro/order.json`. */
  prefixes?: boolean
  /**
   * An end-to-end encrypted book (docs/sync/e2e.md): the writer allowed Shiro's hosted AI in it,
   * so the passages a request needs leave the device readable for as long as the answer takes.
   * Absent or false: hosted AI is off in the book. Means nothing in a book that is not encrypted.
   */
  hostedAi?: boolean
  /**
   * An end-to-end encrypted book: the writer was told, once, that what they share from it (a
   * reader round, the author page, Send to Kindle) is stored readable on Shiro Cloud.
   */
  sharedReadable?: boolean
  createdAt?: string
  /**
   * Label names and their colours, in menu order; `[]` is no labels. New projects save `[]`. Absent
   * (older projects): see `labelsFor`.
   */
  labels?: LabelDef[]
  /** Status names in workflow order. Defaults per language when absent. */
  statuses?: string[]
  /** Scene keywords and their colours, in menu order (docs/fields). */
  keywords?: KeywordDef[]
  /** The project's own scene fields, in order; values live in each scene's front matter. */
  fields?: SceneFieldDef[]
  /** How scene details are grouped, named and shown (see details.ts). Absent: Shiro's defaults. */
  details?: {
    groups: { id: string; name?: string; fields: string[] }[]
    names?: Record<string, string>
    hidden?: string[]
    offCards?: string[]
    /** Front matter keys Shiro keeps in sync in no scene but those the writer handed back. */
    unsynced?: string[]
    /** What a new scene starts with, of Shiro's own details (details.ts BuiltinDefaults). */
    defaults?: { status?: string; label?: string; keywords?: string[]; inBook?: false }
  }
  /** The book's calendar entry, as a wikilink (docs/analysis 18.2). Absent: ISO dates and `Day N`. */
  calendar?: string
  /** Travel speeds per route mode, per day, in the maps' unit (docs/analysis 19.2). */
  travel?: Record<string, number>
  /** Plotlines for Board Grid and Timeline, in row order. */
  plotlines?: PlotlineDef[]
  goals?: Goals
  /** Revision passes, in order (see passes.ts). */
  passes?: PassDef[]
  /** The pass Revise writes in, if any. */
  activePass?: string | null
  /**
   * Cloud projects: an open scene follows the other writers' typing as it happens, and theirs
   * yours (docs/coediting/README.md). On unless set to false; the owner sets it.
   */
  liveEditing?: boolean
  /** What each highlight colour means, as the writer named it (see `readHighlightKey`). */
  highlights?: HighlightKey
  /** Days the trash keeps what comes into it (trash.ts); 0 keeps it until emptied. Absent: 30. */
  trashDays?: number
  /** The id of the book template the book was made from (docs/templates). */
  template?: string
  /**
   * That template's version when the book was made from it, or when the writer last took or
   * skipped what was new in it (docs/templates/README.md, “What's new”).
   */
  template_version?: string
  /**
   * The hash of each template file the book copied into `Templates/`, by path, as copied: a copy
   * that still has it was never edited (`templateCopiesOf`).
   */
  template_copies?: Record<string, string>
  /**
   * What New chapter, New scene, New note and New entry use in this book, by template id among
   * its own, `null` for the plain item (docs/templates/README.md, “Subtemplates”). Read it with
   * `templateDefaultsOf`.
   */
  template_defaults?: TemplateDefaults
  [key: string]: unknown
}

/** Whether live editing is on for a project (`ProjectFile.liveEditing`, on by default). */
export const liveEditingOn = (p: Pick<ProjectFile, 'liveEditing'> | null | undefined) =>
  p?.liveEditing !== false

export type NodeKind = 'folder' | 'scene' | 'note'

/** How chapters are numbered in a book with parts (`ProjectFile.chapterNumbers`). */
export type ChapterNumbers = 'book' | 'part'
export const CHAPTER_NUMBERS: readonly ChapterNumbers[] = ['book', 'part']

/**
 * A part of the book (`Vault.outline`): a folder that holds everything under it, its chapters and
 * the scenes it holds outside any chapter.
 */
export interface OutlinePart {
  node: BinderNode
  /** Its scenes outside any chapter, wherever they sit among its chapters. */
  loose: BinderNode[]
  chapters: BinderNode[]
  /** What it holds, in reading order: its chapters and the scenes outside them. */
  items: PartItem[]
}

/** What a part holds, in reading order: a chapter, or a scene outside any chapter. */
export type PartItem = { kind: 'chapter'; node: BinderNode } | { kind: 'scene'; node: BinderNode }

/** What is at the top of the manuscript, in reading order: a part, a chapter or a loose scene. */
export type OutlineItem =
  | { kind: 'part'; part: OutlinePart }
  | { kind: 'chapter'; node: BinderNode }
  | { kind: 'scene'; node: BinderNode }

/**
 * The book's shape (`Vault.outline`): parts, chapters, scenes. A part is a folder at the top of the
 * manuscript that holds a folder, or that Shiro made a part (`part` in its `FOLDER_ID_FILE`), so
 * an empty part stays one; the folders under it are its chapters. Any other folder at the top is a
 * chapter, and a folder inside a chapter belongs to it.
 */
export interface BookOutline {
  /** Scenes loose in the manuscript, before its chapters and parts. */
  loose: BinderNode[]
  parts: OutlinePart[]
  /** Every chapter, in reading order, those in parts too. */
  chapters: BinderNode[]
  /** The top of the manuscript, in reading order. */
  items: OutlineItem[]
}

/** File times before this are not times (a memory file system counts saves): Jan 1 2000. */
const EPOCH_2000 = 946_684_800_000

export interface BinderNode {
  /** Stable id: the file's front matter `id` (assigned on first save), or the folder path. */
  id: string
  kind: NodeKind
  title: string
  path: string
  /** Words in this scene, or in everything under this folder. */
  words: number
  /** Front matter, for scenes and notes. */
  meta: Record<string, unknown>
  children: BinderNode[]
  /** A folder's stable id, once it has one (`FOLDER_ID_FILE`): roles per chapter name it. */
  folderId?: string
}

export interface SceneDoc {
  id: string
  path: string
  title: string
  data: Record<string, unknown>
  body: string
  yaml: Document | null
}

export interface Snapshot {
  id: string
  /** ISO time the snapshot was taken. */
  at: string
  name?: string
  path: string
  /** Taken by Shiro on its own (first edit of the day, writing time, before a large change). */
  auto?: boolean
  /** Kept whatever thinning does. */
  pinned?: boolean
}

/** Automatic snapshots kept: every one of the last day, then one a day for a month, one a week after. */
const THIN_DAY = 24 * 3600 * 1000

export interface CreateOptions {
  title: string
  /** The book's settings; `type` is the short way (fiction or not, one book or a collection). */
  book?: Partial<BookSettings>
  type?: ProjectType
  /** Extensions on; absent: the genre's, else fiction's or non-fiction's defaults. */
  extensions?: ExtensionId[]
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The spelling variant. Absent: the language's default. */
  spelling?: Spelling
  /** Start with one chapter holding one empty scene. */
  /** `scene`: its title; absent, Shiro names it as the book's new scenes (`newSceneName`). */
  starter?: { chapter: string; scene?: string }
  /** Set the book up from its settings: passes, and the genre's structures and target. */
  start?: boolean
  /** A Carnet's first page (`Welcome.md`): its title and text, in the Carnet's language. */
  welcome?: { title: string; body: string }
  /**
   * Set the book up from its genre template too (binder, cast, notes, labels), with the answers
   * to its setup's questions; a book with no genre template gets the starter chapter instead.
   */
  setup?: {
    answers?: Record<string, string>
    /** The length the writer chose, in words, over the template's own. */
    target?: number
    /** One of Shiro's book templates of no genre, by id, in place of the genre's (Young adult). */
    template?: string
    /**
     * A book template of the writer's or a plugin's, whole, in place of the genre's: one with a
     * setup is set up on its own screen as Shiro's are (docs/templates/README.md, “Setup screens”).
     */
    from?: BookTemplate
    /** Its structures as the app has them, a plugin's own included. */
    structures?: { book: BookStructure | null; scene: SceneStructure | null }
  }
}

const MD = /\.md$/i

/** A Shiro project on a file system: a true Markdown vault. */
export interface SaveOptions {
  /** Count the words into today's writing (default on). */
  record?: boolean
  /** The text the writer's editor started from, to merge with changes made elsewhere since. */
  base?: string
  /** Saved as the writer types: one stretch of typing is one entry in the history. */
  typing?: boolean
  /** False: not an entry of its own in the history, as when an alternative action records itself. */
  history?: boolean
  /**
   * Live editing: the shared text the writer's editor is bound to (`VaultFs.liveText`). When that
   * is this file's own, the file holds every keystroke already, those typed since the save was
   * asked too: its text is kept as it is, and `body` is not merged into it.
   */
  live?: unknown
}

export interface SaveResult {
  node: BinderNode
  /** The text saved: the writer's, with changes made elsewhere merged in. */
  body: string
  /** Passages both sides changed; the writer's version was kept. */
  conflicts: number
  /** The file's text before the save, when it had changed elsewhere since `base`. */
  theirs: string | null
}

export class Vault {
  private nodes = new Map<string, BinderNode>()
  private docs = new Map<string, { yaml: Document | null; data: Record<string, unknown> }>()
  /** Text of every scene and note, kept in memory for search (a 300,000-word book is ~2 MB). */
  private bodies = new Map<string, string>()
  /**
   * When each scene's text last changed, in milliseconds: the file's time when the binder was read,
   * then the time Shiro saved it. Absent when the file system gives no time.
   */
  private edited = new Map<string, number>()
  manuscript!: BinderNode
  notes!: BinderNode
  /**
   * The book's pages before and after the story (pages.ts), each a folder at the vault's top,
   * `Front matter` and `Back matter`, made when a page first goes in; null until then.
   */
  frontMatter: BinderNode | null = null
  backMatter: BinderNode | null = null
  /** Files and folders the last scan could not read: left untouched, and not in the binder. */
  unreadable: string[] = []
  /** Every change to the binder, to list and undo (history.ts). Off until the app turns it on. */
  readonly history: History
  /** Every change to the book, from any source (docs/analysis section 10.1). */
  readonly changes = new ChangeBus()
  /** The book's ledger (docs/analysis section 5). */
  readonly ledger: LedgerStore
  /** The ledger as the writer changes it, with History. */
  readonly readings: Readings
  /** Set for the length of an import or a restore: what the bus says the changes came from. */
  private originOverride: ChangeOrigin | null = null
  /** The series this book is in, as its `.shiro/series.json` reads: for series-first fields. */
  series: {
    fields?: unknown
    marks?: unknown
    calendar?: unknown
    travel?: unknown
    /** Extensions on in every book of the series, and its genre (book.ts). */
    extensions?: unknown
    genre?: unknown
  } | null = null
  /**
   * The book's calendar (docs/analysis 18.2), resolved from the World by whoever opens the World:
   * the project's `calendar`, else the series'. Null for ISO dates and `Day N`.
   */
  calendar: Calendar | null = null

  private constructor(
    readonly fs: VaultFs,
    public project: ProjectFile,
  ) {
    this.history = new History(fs)
    this.ledger = new LedgerStore(fs)
    this.ledger.beforeFirstWrite = () => this.raiseSchema(LEDGER_SCHEMA)
    this.readings = new Readings(
      this.ledger,
      this.history,
      this.changes,
      (scope) => this.nodes.get(scope)?.title ?? scope,
    )
  }

  /** Where the change being made comes from: the batch under way, else the history's source. */
  origin(): ChangeOrigin {
    if (this.originOverride) return this.originOverride
    const b = this.history.batchEntry
    const source = b?.source ?? this.history.source
    if (source === 'plugin') return `plugin:${b?.label ?? 'unknown'}`
    if (source === 'shiro' || source === 'agent') return 'shiro'
    return 'writer'
  }

  /** Runs `fn` with its changes sent as one event of this origin (an import, a restore). */
  async asOrigin<T>(origin: ChangeOrigin, fn: () => Promise<T>): Promise<T> {
    const was = this.originOverride
    this.originOverride = origin
    try {
      return await this.changes.together(fn)
    } finally {
      this.originOverride = was
    }
  }

  /** A Carnet (docs/specs/2026-12-06-carnet.md): folders and pages, no manuscript. */
  get isCarnet(): boolean {
    return this.project.kind === 'carnet'
  }

  /** A project a newer Shiro wrote: it opens with a notice to update (section 25). */
  get newerSchema(): boolean {
    return typeof this.project.schema === 'number' && this.project.schema > KNOWN_SCHEMA
  }

  /** Raises the project's `schema`, once, before Shiro writes something older versions misread. */
  async raiseSchema(to: number): Promise<void> {
    if ((this.project.schema ?? 1) >= to) return
    await this.saveProject({ schema: to })
  }

  /** Sends a change to scenes on the bus. */
  private sent(ids: string[], text: boolean) {
    this.changes.emit({ scenes: ids, origin: this.origin(), text })
  }

  /**
   * Opens any folder as a project. Only `.shiro/` is created; no other file changes until the
   * writer edits. A folder with no `project.json` becomes what `kind` says (the app asks the
   * writer; `kindForFolder` guesses), a book when absent. `keep: false` reads a folder as a
   * Carnet without writing that down: a guess made for a command that only reads must not settle
   * for good what the folder is.
   */
  static async open(
    fs: VaultFs,
    fallbackTitle = 'Untitled',
    opts: { kind?: 'book' | 'carnet'; keep?: boolean } = {},
  ): Promise<Vault> {
    const path = join(META_DIR, 'project.json')
    let project: ProjectFile | null = null
    if (await fs.exists(path)) {
      project = await readJson<ProjectFile | null>(fs, path, null)
      if (project && (typeof project !== 'object' || Array.isArray(project))) project = null
    }
    if (project) {
      project.title ||= fallbackTitle
      project.language ||= 'en'
    } else if (opts.kind === 'carnet') {
      project = carnetProject(fallbackTitle, 'en')
      if (opts.keep !== false) {
        await fs.mkdir(META_DIR)
        await fs.write(path, `${JSON.stringify(project, null, 2)}\n`)
      }
    } else {
      project = {
        id: newId(),
        title: fallbackTitle,
        ...bookData(bookFromType('novel')),
        extensions: defaultExtensions(bookFromType('novel')),
        language: 'en',
        spelling: defaultSpelling('en'),
        schema: SCHEMA_VERSION,
        prefixes: true,
      }
      await fs.mkdir(META_DIR)
      // A project.json that could not be read was copied aside by readJson first.
      await fs.write(path, `${JSON.stringify(project, null, 2)}\n`)
    }
    const vault = new Vault(fs, project)
    await vault.scan({ surface: true })
    return vault
  }

  /** Creates a new vault with the standard folders. */
  static async create(fs: VaultFs, opts: CreateOptions): Promise<Vault> {
    const spelling = isSpellingOf(opts.language, opts.spelling)
      ? opts.spelling
      : defaultSpelling(opts.language)
    if (opts.type === 'carnet') {
      // A Carnet: no manuscript, no book settings, no starter; the Inbox and one page to begin.
      const project: ProjectFile = {
        ...carnetProject(opts.title, opts.language, opts.extensions ?? []),
        spelling,
      }
      for (const d of ['Inbox', META_DIR]) await fs.mkdir(d)
      await fs.write(join(META_DIR, 'project.json'), `${JSON.stringify(project, null, 2)}\n`)
      if (opts.welcome) {
        const name = `${safeTitle(opts.welcome.title)}.md`
        await fs.write(
          name,
          serializeFile({ id: newId(), created: new Date().toISOString() }, opts.welcome.body),
        )
      }
      const vault = new Vault(fs, project)
      await vault.scan()
      return vault
    }
    const book: BookSettings = {
      ...bookFromType(opts.type ?? 'novel'),
      ...opts.book,
    }
    const project: ProjectFile = {
      id: newId(),
      title: opts.title,
      ...bookData(book),
      extensions: opts.extensions ?? defaultExtensions(book),
      language: opts.language,
      spelling,
      schema: SCHEMA_VERSION,
      prefixes: true,
      createdAt: new Date().toISOString(),
      // Labels are the writer's own: a new project has none.
      labels: [],
    }
    const third = book.fiction ? 'World' : 'Research'
    for (const d of ['Manuscript', 'Notes', third, 'Templates', 'Inbox', META_DIR])
      await fs.mkdir(d)
    await fs.write(join(META_DIR, 'project.json'), `${JSON.stringify(project, null, 2)}\n`)
    const vault = new Vault(fs, project)
    await vault.scan()
    if (opts.start) await (await import('../booksave')).startBook(vault)
    const fromTemplate =
      !!opts.setup &&
      (await (
        await import('../templates/apply')
      ).applyGenreTemplate(vault, {
        answers: opts.setup.answers,
        ...(opts.setup.target ? { target: opts.setup.target } : {}),
        ...(opts.setup.template ? { template: opts.setup.template } : {}),
        ...(opts.setup.from ? { from: opts.setup.from } : {}),
        ...(opts.setup.structures ? { structures: opts.setup.structures } : {}),
        starter: opts.starter ?? { chapter: 'Chapter 1' },
      }))
    if (opts.starter && !fromTemplate) {
      const ch = await vault.createFolder(vault.manuscript.id, opts.starter.chapter, undefined, {
        auto: isChapterTitle(opts.language, opts.starter.chapter),
      })
      const first = opts.starter.scene
        ? { title: opts.starter.scene, meta: {} }
        : vault.newSceneName(ch.id)
      await vault.createScene(ch.id, first.title, undefined, '', first.meta)
    }
    return vault
  }

  private projectSaves: Promise<unknown> = Promise.resolve()
  private projectWaiting: Partial<ProjectFile>[] = []

  /**
   * Saves settings of the project. The patch goes onto the file as it is now, not as this window
   * read it when the project opened: a setting another device or window saved since then stays.
   * `project` has the patch at once; saves wait for each other.
   */
  saveProject(patch: Partial<ProjectFile> = {}): Promise<void> {
    this.project = { ...this.project, ...patch }
    this.projectWaiting.push(patch)
    const run = this.projectSaves.then(async () => {
      const path = join(META_DIR, 'project.json')
      try {
        const read = (await this.fs.exists(path))
          ? await readJson<ProjectFile | null>(this.fs, path, null)
          : null
        const now = read && typeof read === 'object' && !Array.isArray(read) ? read : this.project
        const next: ProjectFile = { ...now, ...patch }
        next.title ||= this.project.title
        next.language ||= this.project.language
        await this.fs.write(path, `${JSON.stringify(next, null, 2)}\n`)
        const later = this.projectWaiting.filter((p) => p !== patch)
        this.project = Object.assign(next, ...later) as ProjectFile
      } finally {
        this.projectWaiting = this.projectWaiting.filter((p) => p !== patch)
      }
    })
    this.projectSaves = run.catch(() => undefined)
    // Never awaited here: a page's own save is what changed it, and waits for this one.
    if ('publish' in patch) void run.then(() => this.mirrorFromDetails()).catch(() => undefined)
    return run
  }

  // ---------------------------------------------------------------- reading

  /**
   * Re-reads the binder from disk. Call after outside changes. `surface` (when the project opens):
   * what a move left under a temporary name, because the app was closed or a rename failed
   * half-way, gets its name back first, so no scene stays hidden (`surfaceMoving`).
   */
  scan(opts: { surface?: boolean } = {}): Promise<void> {
    // In its turn among the saves. A save that ran while the files were read worked on the
    // binder from before: its word counts, and the id a first save gives a file, were gone once
    // the new binder took its place (the day's words then counted the same words again).
    return this.inTurn(() => this.scanNow(opts))
  }

  private async scanNow(opts: { surface?: boolean } = {}): Promise<void> {
    // Built aside and put in place at once: whatever reads the binder meanwhile finds it whole.
    const into: ScanInto = {
      nodes: new Map(),
      docs: new Map(),
      bodies: new Map(),
      unreadable: [],
      known: new Map([...this.nodes.values()].map((n) => [n.id, n.path])),
      ...(opts.surface ? { surface: true } : {}),
    }
    // A Carnet has no binder: its folders and pages are its World's (`World` at the root), and a
    // folder named Manuscript or Notes there is the writer's, never read as scenes or notes.
    const carnet = this.isCarnet
    const manuscript = carnet
      ? emptyFolder('Manuscript', into)
      : await this.scanFolder('Manuscript', 'scene', into)
    const notes = carnet ? emptyFolder('Notes', into) : await this.scanFolder('Notes', 'note', into)
    const pagesIn = async (path: string) =>
      !carnet && (await this.fs.exists(path).catch(() => false))
        ? this.scanFolder(path, 'scene', into)
        : null
    const frontMatter = await pagesIn(MATTER_FOLDERS.front)
    const backMatter = await pagesIn(MATTER_FOLDERS.back)
    this.nodes = into.nodes
    this.docs = into.docs
    this.bodies = into.bodies
    this.edited = new Map(
      [...into.nodes.values()].flatMap((n) => {
        const t = into.mtimes?.get(n.path)
        return t && t > EPOCH_2000 ? [[n.id, t] as const] : []
      }),
    )
    this.unreadable = into.unreadable
    this.manuscript = manuscript
    this.notes = notes
    this.frontMatter = frontMatter
    this.backMatter = backMatter
    this.marks = null
    await this.renewCopies(into.copies ?? [])
  }

  /**
   * Two files with one id (a file copied outside Shiro): the copy (`isCopy`) gets a new id
   * (docs/analysis section 4.1), so positions, snapshots and the ledger stay with the original.
   * A copy that cannot be written keeps a path id until it is saved.
   */
  private async renewCopies(copies: { path: string; id: string }[]) {
    for (const c of copies) {
      const n = [...this.nodes.values()].find((x) => x.path === c.path)
      if (!n) continue
      try {
        const parsed = parseFile(await this.fs.read(c.path))
        const id = newId()
        await this.fs.write(c.path, serializeFile({ ...parsed.data, id }, parsed.body, parsed.yaml))
        this.nodes.delete(n.id)
        const doc = this.docs.get(n.id)
        const body = this.bodies.get(n.id)
        this.docs.delete(n.id)
        this.bodies.delete(n.id)
        n.id = id
        n.meta = { ...n.meta, id }
        this.nodes.set(id, n)
        if (doc) this.docs.set(id, { ...doc, data: { ...doc.data, id } })
        if (body !== undefined) this.bodies.set(id, body)
      } catch {
        // Read only (a viewer of a shared book): the copy keeps its place by path for now.
      }
    }
  }

  private async scanFolder(
    path: string,
    leaf: 'scene' | 'note',
    into: ScanInto,
  ): Promise<BinderNode> {
    const node: BinderNode = {
      id: path,
      kind: 'folder',
      title: splitName(basename(path)).title,
      path,
      words: 0,
      meta: {},
      children: [],
    }
    into.nodes.set(node.id, node)
    let entries: Awaited<ReturnType<VaultFs['list']>> = []
    try {
      entries = await this.fs.list(path)
    } catch {
      // A folder that cannot be listed (no permission): left as it is, the rest still opens.
      into.unreadable.push(path)
    }
    if (into.surface && entries.some((e) => e.name.startsWith(MOVING))) {
      await this.surfaceMoving(path, entries)
      entries = await this.fs.list(path).catch(() => entries)
    }
    if (entries.some((e) => e.name === FOLDER_ID_FILE && e.kind === 'file')) {
      const text = await this.fs.read(join(path, FOLDER_ID_FILE)).catch(() => '')
      const id = readFolderId(text)
      if (id) node.folderId = id
      node.meta = readFolderInfo(text)
    }
    const order = await this.readOrder(path)
    const children = await Promise.all(
      entries
        .filter((e) => !e.name.startsWith('.'))
        .map(async (e): Promise<BinderNode | null> => {
          const p = join(path, e.name)
          if (e.kind === 'dir') return this.scanFolder(p, leaf, into)
          if (!MD.test(e.name)) return null
          let text: string
          try {
            text = await this.fs.read(p)
          } catch {
            // Not text Shiro can read (another encoding, no permission): never opened, so never
            // saved over. One such file does not keep the project from opening.
            into.unreadable.push(p)
            return null
          }
          const parsed = parseFile(text)
          const id =
            typeof parsed.data.id === 'string' && parsed.data.id ? parsed.data.id : `path:${p}`
          const kind = parsed.data.type === 'note' ? 'note' : leaf
          const n: BinderNode = {
            id,
            kind,
            title: splitName(e.name).title,
            path: p,
            words: countWords(parsed.body),
            meta: parsed.data,
            children: [],
          }
          const had = into.nodes.get(id)
          if (had && had.kind !== 'folder') {
            // One id in two files: one is a copy. Its id is renewed after the scan.
            const t0 = into.mtimes?.get(had.path) ?? 0
            const copied = isCopy(
              { path: p, mtime: e.mtime ?? 0 },
              { path: had.path, mtime: t0 },
              into.known?.get(id),
            )
            ;(into.copies ??= []).push(copied ? { path: p, id } : { path: had.path, id })
            if (copied) {
              n.id = `path:${p}`
              into.nodes.set(n.id, n)
              into.docs.set(n.id, { yaml: parsed.yaml, data: parsed.data })
              into.bodies.set(n.id, parsed.body)
              return n
            }
            had.id = `path:${had.path}`
            into.nodes.set(had.id, had)
            const d = into.docs.get(id)
            const b = into.bodies.get(id)
            if (d) into.docs.set(had.id, d)
            if (b !== undefined) into.bodies.set(had.id, b)
          }
          ;(into.mtimes ??= new Map()).set(p, e.mtime ?? 0)
          into.nodes.set(id, n)
          into.docs.set(id, { yaml: parsed.yaml, data: parsed.data })
          into.bodies.set(id, parsed.body)
          return n
        }),
    )
    node.children = children.filter((c): c is BinderNode => !!c)
    node.children.sort(
      (a, b) => sortKey(a, order) - sortKey(b, order) || a.path.localeCompare(b.path),
    )
    node.words = node.children.reduce((s, c) => s + c.words, 0)
    return node
  }

  private async readOrder(dir: string): Promise<string[]> {
    if (this.project.prefixes !== false) return []
    const all = await readJson<Record<string, string[]>>(this.fs, join(META_DIR, 'order.json'), {})
    const list = all && typeof all === 'object' ? all[dir] : undefined
    return Array.isArray(list) ? list : []
  }

  node(id: string): BinderNode | undefined {
    return this.nodes.get(id)
  }

  parentOf(id: string): BinderNode | undefined {
    const n = this.nodes.get(id)
    return n ? this.nodes.get(dirname(n.path)) : undefined
  }

  /** Scenes of the manuscript in reading order. */
  scenes(root: BinderNode = this.manuscript): BinderNode[] {
    return root.children.flatMap((c) =>
      c.kind === 'folder' ? this.scenes(c) : c.kind === 'scene' ? [c] : [],
    )
  }

  /**
   * The dedication and epigraph are one text each, written on their page in Write or in Publish ›
   * Details (`publish.dedication`, `publish.epigraph`): a save on either side copies it to the other.
   */
  private async mirrorToDetails(n: BinderNode, body: string): Promise<void> {
    const kind = n.meta.page
    if ((kind !== 'dedication' && kind !== 'epigraph') || !this.isMatter(n.id)) return
    const publish = (this.project.publish ?? {}) as Record<string, unknown>
    const text = body.trim()
    if ((publish[kind] ?? '') === text) return
    const next = { ...publish }
    if (text) next[kind] = text
    else delete next[kind]
    await this.saveProject({ publish: next })
  }

  /** Publish › Details changed the dedication or epigraph: its page in Write says the same. */
  private async mirrorFromDetails(): Promise<void> {
    const publish = (this.project.publish ?? {}) as Record<string, unknown>
    for (const kind of ['dedication', 'epigraph'] as const) {
      const page = this.frontMatter
        ? this.scenes(this.frontMatter).find((x) => x.meta.page === kind)
        : undefined
      if (!page) continue
      const text = typeof publish[kind] === 'string' ? (publish[kind] as string) : ''
      if (this.bodyOf(page.id).trim() === text.trim()) continue
      await this.saveScene(page.id, text)
    }
  }

  /** Whether a scene is one of the book's pages before or after the story (pages.ts). */
  isMatter(id: string): boolean {
    const p = this.nodes.get(id)?.path ?? ''
    return p.startsWith(`${MATTER_FOLDERS.front}/`) || p.startsWith(`${MATTER_FOLDERS.back}/`)
  }

  /** The folder of the book's pages on one side of the story, made when first asked for. */
  async matterFolder(side: 'front' | 'back'): Promise<BinderNode> {
    const have = side === 'front' ? this.frontMatter : this.backMatter
    if (have) return have
    const path = MATTER_FOLDERS[side]
    await this.fs.mkdir(path)
    const node: BinderNode = {
      id: path,
      kind: 'folder',
      title: path,
      path,
      words: 0,
      meta: {},
      children: [],
    }
    this.nodes.set(node.id, node)
    if (side === 'front') this.frontMatter = node
    else this.backMatter = node
    return node
  }

  /**
   * A new page before or after the story (pages.ts): a scene file in `Front matter` or `Back
   * matter` with only what a page needs in its front matter (`page`, and `off` while it waits to
   * be switched on), at `index` or at the end.
   */
  async createPage(
    side: 'front' | 'back',
    title: string,
    meta: Record<string, unknown>,
    body = '',
    index?: number,
  ): Promise<BinderNode> {
    const parent = await this.matterFolder(side)
    const id = newId()
    const path = await this.newPath(parent, title, '.md')
    if (splitName(basename(path)).title !== safeTitle(title))
      title = splitName(basename(path)).title
    const { id: _id, type: _type, ...extra } = meta
    void _id
    void _type
    const data = { id, type: 'scene', ...extra }
    await this.fs.write(path, serializeFile(data, body))
    const node: BinderNode = {
      id,
      kind: 'scene',
      title,
      path,
      words: countWords(body),
      meta: data,
      children: [],
    }
    this.nodes.set(id, node)
    this.docs.set(id, { yaml: parseFile(await this.fs.read(path)).yaml, data })
    this.bodies.set(id, body)
    this.edited.set(id, Date.now())
    parent.children.push(node)
    parent.words += node.words
    if (index !== undefined) await this.place(node, parent, index)
    await this.history.op({ kind: 'create', node: id, title, nodeKind: 'scene' })
    this.sent([id], true)
    return node
  }

  /** The text of a scene or note as last read or saved. */
  bodyOf(id: string): string {
    return this.bodies.get(id) ?? ''
  }

  /** When a scene's text last changed, in milliseconds, or null when nothing tells. */
  editedAt(id: string): number | null {
    return this.edited.get(id) ?? null
  }

  /** Every scene and note, manuscript first. */
  documents(): BinderNode[] {
    const all = (root: BinderNode): BinderNode[] =>
      root.children.flatMap((c) => (c.kind === 'folder' ? all(c) : [c]))
    return [...all(this.manuscript), ...all(this.notes)]
  }

  /**
   * Changes front matter only; the text stays as it is on disk. The text is read in its turn among
   * the saves (`inTurn`), so a text save made at the same moment is never written over with the
   * text from before it.
   */
  async updateMeta(id: string, patch: Record<string, unknown>): Promise<BinderNode> {
    return this.inTurn(async () => {
      const doc = await this.readSceneInTurn(id)
      return (await this.writeScene(id, doc.body, patch)).node
    })
  }

  /** The saves of scenes and notes under way and waiting: see `inTurn`. */
  private saves: Promise<unknown> = Promise.resolve()

  /**
   * Runs a save after the saves asked before it. A save reads the file, merges and writes: two at
   * once (the editor's text and a status set in the details panel, or two fields) would each read
   * the file as it was and the second would write the first one's change away.
   */
  private inTurn<T>(save: () => Promise<T>): Promise<T> {
    const next = this.saves.catch(() => undefined).then(save)
    this.saves = next
    return next
  }

  get words(): number {
    return this.manuscript.words
  }

  /**
   * A scene's or note's file, read. One whose file is no longer where this vault read it (another
   * device renamed, moved or renumbered it a moment ago, and the app has not read the binder
   * again yet) is found again by its id first, as a save finds it (`refind`): opening a scene in
   * that moment failed. One that is nowhere any more still fails, as before.
   */
  readScene(id: string): Promise<SceneDoc> {
    // The binder is read again in its turn among the saves (see `scan`).
    return this.readSceneAt(id, () => this.scan())
  }

  /** `readScene` for a save whose turn has come: `scan` would wait for that very save. */
  private readSceneInTurn(id: string): Promise<SceneDoc> {
    return this.readSceneAt(id, () => this.scanNow())
  }

  private async readSceneAt(id: string, rescan: () => Promise<void>): Promise<SceneDoc> {
    let n = this.require(id)
    let text: string
    try {
      text = await this.fs.read(n.path)
    } catch (e) {
      // Unreadable where it is, or its place cannot be told: nothing a new binder would mend.
      if ((await this.fs.exists(n.path).catch(() => null)) !== false) throw e
      await rescan()
      const found = this.nodes.get(id)
      if (!found) throw e
      n = found
      text = await this.fs.read(n.path)
    }
    const parsed = parseFile(text)
    this.docs.set(id, { yaml: parsed.yaml, data: parsed.data })
    this.bodies.set(id, parsed.body)
    return {
      id,
      path: n.path,
      title: n.title,
      data: parsed.data,
      body: parsed.body,
      yaml: parsed.yaml,
    }
  }

  // ---------------------------------------------------------------- writing

  /**
   * Saves a scene's text, and optionally front matter changes. Files added from outside get their
   * `id` on this first save, so moves and renames never break links or history.
   */
  async saveScene(
    id: string,
    body: string,
    patch: Record<string, unknown> = {},
    opts: SaveOptions = {},
  ): Promise<BinderNode> {
    return (await this.saveSceneMerged(id, body, patch, opts)).node
  }

  /**
   * Saves a scene as `saveScene` does, and says what happened. With `base` (the text the writer's
   * editor started from), a file someone else changed since (a co-author, another device, an
   * outside app) is merged three ways: their changes stay, the writer's go in, and where both
   * changed the same words the writer's win and `conflicts` counts them. Front matter is read
   * fresh from the file, so metadata changed elsewhere is never written back over.
   */
  async saveSceneMerged(
    id: string,
    body: string,
    patch: Record<string, unknown> = {},
    opts: SaveOptions = {},
  ): Promise<SaveResult> {
    return this.inTurn(() => this.writeScene(id, body, patch, opts))
  }

  /** `saveSceneMerged`, once its turn has come. */
  private async writeScene(
    id: string,
    body: string,
    patch: Record<string, unknown> = {},
    opts: SaveOptions = {},
  ): Promise<SaveResult> {
    let n = this.require(id)
    // Whether the file is where this vault read it; null when that cannot be told.
    let there = await this.fs.exists(n.path).catch(() => null)
    if (there === false) {
      // Moved by another device since the binder was read: found again first (`refind`).
      n = await this.refind(n)
      there = null
    }
    let doc = this.docs.get(id) ?? { yaml: null, data: {} }
    const known = this.bodies.get(id)
    let current: string | null = null
    try {
      if (there ?? (await this.fs.exists(n.path))) {
        const now = parseFile(await this.fs.read(n.path))
        doc = { yaml: now.yaml, data: now.data }
        current = now.body
      }
    } catch {
      // Unreadable: write as before.
    }
    let conflicts = 0
    let theirs: string | null = null
    // A file always ends with a line break; a text from a plain text field may not. Without the
    // same ending on both, a file nobody else touched reads as changed elsewhere at every save.
    const ended = (t: string) => (t === '' || t.endsWith('\n') ? t : `${t}\n`)
    // Live editing: the editor writes each keystroke into this file's shared text, so the file is
    // never behind the editor. `body` is that text as it was when the save was asked; a letter
    // typed since (while the save waited its turn) is in the file and not in `body`. Merged, it
    // would read as someone else's change beside the writer's own, lose to it, and be taken out
    // of the text under the writer's caret. The file's text is the one to keep.
    const bound =
      opts.live !== undefined && current !== null && this.fs.liveText?.(n.path)?.text === opts.live
    if (bound) body = current!
    else if (
      opts.base !== undefined &&
      current !== null &&
      ended(current) !== ended(opts.base) &&
      ended(current) !== ended(body)
    ) {
      const m = merge3(opts.base, body, current)
      theirs = current
      conflicts = m.conflicts
      body = m.text
    }
    const data: Record<string, unknown> = { ...doc.data, ...patch }
    // The writer typing in a page Shiro wrote (a note With AI made) makes its text theirs: the AI
    // dot goes, and nothing made by Shiro writes over it again.
    if (opts.typing && !('ai_filled' in patch) && Array.isArray(data.ai_filled)) {
      const left = (data.ai_filled as unknown[]).filter((k) => k !== 'body')
      if (left.length) data.ai_filled = left
      else data.ai_filled = undefined
    }
    let finalId = id
    if (id.startsWith('path:')) {
      finalId = newId()
      data.id = finalId
    }
    if (!data.type) data.type = n.kind
    const ordered = { id: data.id, type: data.type, ...data }
    await this.fs.write(n.path, serializeFile(ordered, body, doc.yaml))
    const parsed = parseFile(await this.fs.read(n.path))
    if (finalId !== id) {
      this.nodes.delete(id)
      this.docs.delete(id)
      this.bodies.delete(id)
      n.id = finalId
      this.nodes.set(finalId, n)
      // The version Shiro kept before this first change was kept under the id it had then.
      await this.followSnapshots(new Map([[id, finalId]]))
    }
    // Live, the file holds the writer's text already: what it held before is what this vault knew.
    const prior = current !== null && current !== body ? current : (known ?? current ?? '')
    if (opts.history !== false) await this.history.text(n, prior, parsed.body, opts.typing === true)
    const changes: MetaChange[] = []
    for (const key of Object.keys(patch)) {
      if (key === 'id' || key === 'type') continue
      const was = doc.data[key]
      const now = parsed.data[key]
      if (JSON.stringify(was) === JSON.stringify(now)) continue
      changes.push({
        key,
        ...(was !== undefined ? { from: was } : {}),
        ...(now !== undefined ? { to: now } : {}),
      })
    }
    if (opts.history !== false) await this.history.meta(n, changes)
    this.docs.set(finalId, { yaml: parsed.yaml, data: parsed.data })
    if (finalId !== id) {
      const was = this.edited.get(id)
      this.edited.delete(id)
      if (was) this.edited.set(finalId, was)
    }
    if (parsed.body !== prior) this.edited.set(finalId, Date.now())
    this.bodies.set(finalId, parsed.body)
    n.meta = parsed.data
    const delta = countWords(body) - n.words
    n.words += delta
    // A page before or after the story is no writing toward the book (pages.ts).
    if (n.kind === 'scene' && delta !== 0 && opts.record !== false && !this.isMatter(finalId))
      await this.recordWords(delta)
    for (let p = this.parentOf(finalId); p; p = this.parentOf(p.id)) p.words += delta
    if (n.kind === 'scene') await this.writeSummary(new Date(), n)
    else await this.writeSummary()
    await this.clearRecovery(id)
    if (finalId !== id) await this.clearRecovery(finalId)
    if (n.kind === 'scene') this.sent([finalId], parsed.body !== prior)
    await this.mirrorToDetails(n, parsed.body)
    return { node: n, body, conflicts, theirs }
  }

  /**
   * A scene or note whose file is no longer where this vault read it: another device or a
   * co-author renamed, moved or renumbered it, and the binder has not been read again yet (the
   * app does so a moment after such a change, and a save can come first). Written at its old
   * path, the scene would be in the book twice, and the writer's next words in the wrong one.
   * So the binder is read again here, and the file found by its id.
   *
   * One that is nowhere any more (trashed or removed elsewhere while it was open here) is written
   * again where it was, as it always was: the writer's text is never dropped.
   */
  private async refind(n: BinderNode): Promise<BinderNode> {
    await this.scanNow()
    const found = this.nodes.get(n.id)
    if (found) return found
    // Back in the binder, counted from nothing: the save counts its words into its folders.
    n.words = 0
    this.nodes.set(n.id, n)
    const parent = this.nodes.get(dirname(n.path))
    if (parent?.kind === 'folder' && !parent.children.includes(n)) parent.children.push(n)
    return n
  }

  /**
   * A new folder. `auto`: a chapter named by Shiro ("Chapter 3"), whose number follows its place in
   * the book (`renameChapters`) until the writer gives it a name of their own. `part`: a part of
   * the book, in the manuscript, which stays one while it holds no chapter yet (see `outline`).
   */
  async createFolder(
    parentId: string,
    title: string,
    index?: number,
    opts: { auto?: boolean; part?: boolean } = {},
  ): Promise<BinderNode> {
    const parent = this.requireFolder(parentId)
    const path = await this.newPath(parent, title, '')
    await this.fs.mkdir(path)
    const node: BinderNode = {
      id: path,
      kind: 'folder',
      title:
        splitName(basename(path)).title === safeTitle(title)
          ? title
          : splitName(basename(path)).title,
      path,
      words: 0,
      meta: {},
      children: [],
    }
    if (opts.auto || opts.part) {
      node.meta = { ...(opts.auto ? { auto: true } : {}), ...(opts.part ? { part: true } : {}) }
      node.folderId = newId()
      await this.fs.write(join(path, FOLDER_ID_FILE), folderFile(node.folderId, node.meta))
    }
    this.nodes.set(node.id, node)
    parent.children.push(node)
    if (index !== undefined) await this.place(node, parent, index)
    else if (this.numbersIn(parent)) await this.renameChapters()
    await this.history.op({
      kind: 'create',
      node: node.id,
      title: node.title,
      nodeKind: 'folder',
      ...lasting(node),
    })
    this.changes.emit({ files: [node.path], origin: this.origin() })
    return node
  }

  /** `meta`: front matter to start with, written in the same go (an id or type in it is ignored). */
  async createScene(
    parentId: string,
    title: string,
    index?: number,
    body = '',
    meta: Record<string, unknown> = {},
  ): Promise<BinderNode> {
    const parent = this.requireFolder(parentId)
    const kind: NodeKind = parent.path.startsWith('Notes') ? 'note' : 'scene'
    const id = newId()
    const path = await this.newPath(parent, title, '.md')
    // A name that was taken got a number: the title follows the file, as it will on the next open.
    if (splitName(basename(path)).title !== safeTitle(title))
      title = splitName(basename(path)).title
    const { id: _id, type: _type, ...extra } = meta
    void _id
    void _type
    // A new file starts with the defaults the writer set in Fields (docs/fields).
    const start = fieldDefaults(this, kind)
    const data =
      kind === 'scene'
        ? {
            id,
            type: kind,
            status: statusesFor(this.project)[0],
            synopsis: '',
            ...builtinDefaultMeta(this.project),
            ...start,
            ...extra,
          }
        : { id, type: kind, ...start, ...extra }
    await this.fs.write(path, serializeFile(data, body))
    const node: BinderNode = {
      id,
      kind,
      title,
      path,
      words: countWords(body),
      meta: data,
      children: [],
    }
    this.nodes.set(id, node)
    this.docs.set(id, { yaml: parseFile(await this.fs.read(path)).yaml, data })
    this.bodies.set(id, body)
    this.edited.set(id, Date.now())
    parent.children.push(node)
    // Its words count in its chapter and the book from the start, as a scan would find them.
    for (let p: BinderNode | undefined = parent; p; p = this.parentOf(p.id)) p.words += node.words
    if (index !== undefined) await this.place(node, parent, index)
    // "Day 5" at the end of a chapter: the days in the chapters after it move on by one.
    else if (isBookWideNaming(this.sceneNaming(node))) await this.renameScenes(parent)
    await this.history.op({ kind: 'create', node: id, title: node.title, nodeKind: kind })
    if (kind === 'scene') this.sent([id], true)
    return node
  }

  /** The folder that has this lasting id (`.folder.json`), wherever it is now. */
  folderWith(lasting: string): BinderNode | undefined {
    for (const n of this.nodes.values()) if (n.folderId === lasting) return n
    return undefined
  }

  /** Renames a scene or folder: the file or folder on disk is renamed too. */
  async rename(id: string, title: string): Promise<void> {
    const n = this.require(id)
    const before = n.title
    // A chapter or part the writer names keeps that name wherever it moves, even "Chapter 2".
    if (n.kind === 'folder' && n.meta.auto !== false && this.numbersIn(this.parentOf(n.id))) {
      n.meta = { ...n.meta, auto: false }
      n.folderId ??= newId()
      await this.fs.write(join(n.path, FOLDER_ID_FILE), folderFile(n.folderId, n.meta))
    }
    const { order, ext } = splitName(basename(n.path))
    const to = join(dirname(n.path), makeName(title, order, ext))
    if (to !== n.path) await this.relocate(n, to)
    n.title = title
    if (before !== title) {
      // A scene Shiro named is the writer's once they name it, even "4" (docs/specs/2026-11-22-scene-names.md).
      if (n.kind === 'scene' && this.sceneNaming(n))
        await this.inTurn(async () => {
          const doc = await this.readSceneInTurn(id)
          await this.writeScene(id, doc.body, { auto_title: undefined }, { history: false })
        })
      await this.history.op({
        kind: 'rename',
        node: n.id,
        title,
        before,
        after: title,
        ...lasting(n),
      })
      if (n.kind === 'scene') this.sent([n.id], false)
    }
  }

  /**
   * A folder's stable id, written into the folder the first time it is asked for. It survives
   * renaming and reordering, where the folder's path does not.
   */
  async folderId(id: string): Promise<string> {
    const n = this.requireFolder(id)
    if (n.folderId) return n.folderId
    const made = newId()
    await this.fs.write(join(n.path, FOLDER_ID_FILE), folderFile(made, n.meta))
    n.folderId = made
    return made
  }

  /**
   * A chapter's or part's own details, kept in the folder's `FOLDER_ID_FILE` with its stable id:
   * what it is about, the words it aims for, for a part the epigraph printed under its title, and
   * the templates its new scenes and chapters use (docs/templates/README.md, “Defaults”), and the
   * prompts a chapter template left it (`brief`). An empty summary, brief or epigraph, a null
   * target, or a null or empty template, removes it.
   */
  async updateFolder(id: string, patch: FolderInfo): Promise<BinderNode> {
    const n = this.requireFolder(id)
    const next: Record<string, unknown> = { ...n.meta }
    for (const k of ['template', 'chapter_template'] as const) {
      if (patch[k] === undefined) continue
      if (patch[k] && FOLDER_TEMPLATE_ID.test(patch[k])) next[k] = patch[k]
      else delete next[k]
    }
    if (patch.summary !== undefined) {
      if (patch.summary.trim()) next.summary = patch.summary
      else delete next.summary
    }
    if (patch.brief !== undefined) {
      if (patch.brief.trim()) next.brief = patch.brief
      else delete next.brief
    }
    if (patch.epigraph !== undefined) {
      if (patch.epigraph.trim()) next.epigraph = patch.epigraph
      else delete next.epigraph
    }
    if (patch.target !== undefined) {
      if (patch.target && patch.target > 0) next.target = Math.round(patch.target)
      else delete next.target
    }
    const fid = n.folderId ?? newId()
    await this.fs.write(join(n.path, FOLDER_ID_FILE), folderFile(fid, next))
    n.folderId = fid
    n.meta = next
    return n
  }

  /** Moves a node to `index` inside `parentId` and renumbers the prefixes there. */
  async move(id: string, parentId: string, index: number): Promise<void> {
    const n = this.require(id)
    const from = this.parentOf(id)
    const to = this.requireFolder(parentId)
    const was = from
      ? { parent: from.id, title: from.title, index: from.children.indexOf(n), ...lasting(from) }
      : null
    await this.place(n, to, index)
    const at = { parent: to.id, title: to.title, index: to.children.indexOf(n), ...lasting(to) }
    if (was && (was.parent !== at.parent || was.index !== at.index))
      await this.history.op({
        kind: 'move',
        node: n.id,
        title: n.title,
        from: was,
        to: at,
        ...lasting(n),
      })
  }

  /**
   * Moves several items into `parentId`, one after the other from `index`, in the order of `ids`,
   * renumbering each folder once: a part taking in the chapters under it, say, where moving each
   * would rename the book's chapters every time. History keeps a move for each, as `move` does.
   */
  async moveAll(ids: string[], parentId: string, index: number): Promise<void> {
    const nodes = ids.map((id) => this.require(id))
    const to = this.requireFolder(parentId)
    const moved: { n: BinderNode; from: BinderNode; index: number }[] = []
    const held = new Set<BinderNode>()
    this.held = held
    try {
      let at = index
      for (const n of nodes) {
        const from = this.parentOf(n.id)
        const was = from ? from.children.indexOf(n) : -1
        await this.place(n, to, at)
        at = to.children.indexOf(n) + 1
        if (from && (from !== to || was !== at - 1)) moved.push({ n, from, index: was })
      }
    } finally {
      this.held = null
      // The folders that gave first: renumbering one can rename the other (see `place`).
      for (const f of held) if (f !== to) await this.renumber(f)
      if (held.has(to)) await this.renumber(to)
    }
    for (const { n, from, index: was } of moved)
      await this.history.op({
        kind: 'move',
        node: n.id,
        title: n.title,
        from: { parent: from.id, title: from.title, index: was, ...lasting(from) },
        to: { parent: to.id, title: to.title, index: to.children.indexOf(n), ...lasting(to) },
        ...lasting(n),
      })
  }

  /** Folders whose renumbering waits for the end of a `moveAll`; null outside one. */
  private held: Set<BinderNode> | null = null

  /** Moves a node as `move` does, without a history entry: part of another change. */
  private async place(n: BinderNode, to: BinderNode, index: number): Promise<void> {
    const from = this.parentOf(n.id)
    if (n.kind === 'folder' && (to.path === n.path || to.path.startsWith(`${n.path}/`)))
      throw new Error('A folder cannot move into itself')
    // A part stays a part when its last chapter leaves, and a folder taking a chapter becomes one.
    if (n.kind === 'folder' && from && from !== to) {
      if (this.isPart(from)) await this.markPart(from)
      if (this.parentOf(to.id)?.id === this.manuscript.id) await this.markPart(to)
    }
    // Into its new folder on disk first: renumbering one folder can rename the other, and order.json
    // (prefixes off) only orders the files a folder holds.
    if (from && from !== to) {
      const name = this.project.prefixes === false ? basename(n.path) : movingName(n.path)
      await this.relocate(n, join(to.path, name))
    }
    if (from) from.children = from.children.filter((c) => c !== n)
    const clamped = Math.max(0, Math.min(index, to.children.length))
    to.children.splice(clamped, 0, n)
    try {
      if (from && from !== to) {
        from.words -= n.words
        to.words += n.words
        await this.renumber(from)
      }
      await this.renumber(to)
    } catch (e) {
      // Renumbering stopped before the item got its name in its new folder: it gets one now.
      await this.surface(n).catch(() => undefined)
      throw e
    }
  }

  /**
   * Puts a folder's items in the order of `ids`, renumbering once: for many items at a time,
   * where moving each one would renumber the folder every time. `ids` must be its items.
   */
  async arrange(folderId: string, ids: string[]): Promise<void> {
    const folder = this.requireFolder(folderId)
    const byId = new Map(folder.children.map((c) => [c.id, c]))
    if (
      ids.length !== byId.size ||
      new Set(ids).size !== ids.length ||
      ids.some((i) => !byId.has(i))
    )
      throw new Error(`Not the items of ${folderId}`)
    const before = folder.children.map((c) => c.id)
    folder.children = ids.map((i) => byId.get(i)!)
    await this.renumber(folder)
    const after = folder.children.map((c) => c.id)
    if (before.join('\u0000') !== after.join('\u0000'))
      await this.history.op({
        kind: 'arrange',
        node: folder.id,
        title: folder.title,
        before,
        after,
        ...lasting(folder),
      })
  }

  /** Moves a node to `.trash/`, keeping its path so it can be restored. Returns where it lies. */
  async trash(id: string): Promise<string> {
    const n = this.require(id)
    const parent = this.parentOf(id)
    const index = parent ? parent.children.indexOf(n) : 0
    const path = n.path
    const trashed = await trashPath(this.fs, n.path)
    await this.fs.mkdir(dirname(trashed))
    await this.fs.rename(n.path, trashed)
    await noteTrashed(this.fs, trashed, path)
    if (parent) {
      parent.children = parent.children.filter((c) => c !== n)
      for (let p: BinderNode | undefined = parent; p; p = this.parentOf(p.id)) p.words -= n.words
    }
    this.forget(n)
    if (n.kind === 'folder' && this.numbersIn(parent)) await this.renameChapters()
    // The scenes Shiro numbered after it close the gap.
    if (n.kind === 'scene' && parent) await this.renameScenes(parent)
    await this.history.op({
      kind: 'trash',
      node: n.id,
      title: n.title,
      nodeKind: n.kind,
      path,
      trashed,
      parent: parent?.id ?? null,
      ...(parent?.folderId ? { parentFolder: parent.folderId } : {}),
      index,
      words: n.words,
    })
    const gone = n.kind === 'folder' ? this.scenes(n).map((x) => x.id) : [n.id]
    if (n.kind !== 'note') this.changes.emit({ scenes: gone, files: [path], origin: this.origin() })
    return trashed
  }

  /**
   * Brings an item back from the trash to where it was (`path`), at `index` in its folder: a free
   * name is found if another item took its place meanwhile. Null when it is not in the trash.
   */
  async untrash(
    trashed: string,
    path: string,
    parentId: string | null = null,
    index?: number,
  ): Promise<BinderNode | null> {
    if (!(await this.fs.exists(trashed))) return null
    await takeFromTrash(this.fs, trashed)
    await this.fs.mkdir(dirname(path))
    let to = path
    if (await this.fs.exists(to)) {
      const { ext } = splitName(basename(path))
      const stem = ext ? path.slice(0, -ext.length) : path
      for (let i = 2; await this.fs.exists(to); i++) to = `${stem} (${i})${ext}`
    }
    await this.fs.rename(trashed, to)
    await this.scan()
    const n = [...this.nodes.values()].find((x) => x.path === to)
    if (!n) return null
    const parent = (parentId ? this.nodes.get(parentId) : undefined) ?? this.parentOf(n.id)
    if (parent?.kind === 'folder') {
      const want = index ?? parent.children.length
      if (this.parentOf(n.id) === parent) {
        // Back in its own folder: in its old place, numbered like its neighbours.
        parent.children = parent.children.filter((c) => c !== n)
        parent.children.splice(Math.min(want, parent.children.length), 0, n)
        await this.renumber(parent)
      } else await this.place(n, parent, want)
    }
    await this.writeSummary()
    await this.history.op({
      kind: 'create',
      node: n.id,
      title: n.title,
      nodeKind: n.kind,
      ...lasting(n),
    })
    const back = n.kind === 'folder' ? this.scenes(n).map((x) => x.id) : [n.id]
    if (n.kind !== 'note') this.changes.emit({ scenes: back, text: true, origin: this.origin() })
    return n
  }

  private forget(n: BinderNode) {
    this.nodes.delete(n.id)
    this.docs.delete(n.id)
    this.bodies.delete(n.id)
    n.children.forEach((c) => this.forget(c))
  }

  /**
   * The number a new item's file takes: after every item of the folder. Past the highest number
   * in use, not the count: once an item is trashed the others keep their numbers, and the count
   * would give the new file the number, and with the same title the file, of one that is there.
   */
  private nextOrder(folder: BinderNode): number | null {
    if (this.project.prefixes === false) return null
    const used = folder.children.map((c) => splitName(basename(c.path)).order ?? 0)
    return Math.max(folder.children.length, ...used) + 1
  }

  /**
   * Where a new item of `folder` goes on disk: its name by `title`, and never a path that is
   * taken (by an item the binder shows or by any other file), which writing would replace.
   */
  private async newPath(folder: BinderNode, title: string, ext: string): Promise<string> {
    return freePath(this.fs, join(folder.path, makeName(title, this.nextOrder(folder), ext)))
  }

  /** Renumbers a folder's file prefixes, and in the book its chapters and parts named by Shiro. */
  private async renumber(folder: BinderNode): Promise<void> {
    if (this.held) {
      this.held.add(folder)
      return
    }
    await this.keepingLinks(async () => {
      await this.renumberFiles(folder)
      await this.renameScenes(folder)
      if (this.numbersIn(folder)) await this.renameChapters()
    })
  }

  /** The manuscript or one of its parts: the folders that hold the chapters Shiro numbers. */
  private numbersIn(folder: BinderNode | undefined): boolean {
    return !!folder && (folder.id === this.manuscript.id || this.isPart(folder))
  }

  /**
   * Whether a folder is a part of the book: at the top of the manuscript, holding a folder or made
   * a part by Shiro (`part` in its `FOLDER_ID_FILE`). Export prints it as a part (compile/book.ts).
   */
  isPart(n: BinderNode | undefined): boolean {
    return (
      !!n &&
      n.kind === 'folder' &&
      this.parentOf(n.id)?.id === this.manuscript.id &&
      (n.meta.part === true || n.children.some((c) => c.kind === 'folder'))
    )
  }

  /** Writes down that a folder is a part, so it stays one with no chapter in it. */
  private async markPart(n: BinderNode): Promise<void> {
    if (n.meta.part === true || n.id === this.manuscript.id) return
    n.meta = { ...n.meta, part: true }
    n.folderId ??= newId()
    await this.fs.write(join(n.path, FOLDER_ID_FILE), folderFile(n.folderId, n.meta))
  }

  /** The book's parts, chapters and loose scenes, in reading order (`BookOutline`). */
  outline(): BookOutline {
    const out: BookOutline = { loose: [], parts: [], chapters: [], items: [] }
    for (const c of this.manuscript.children) {
      if (c.kind === 'scene') {
        out.loose.push(c)
        out.items.push({ kind: 'scene', node: c })
      } else if (c.kind !== 'folder') continue
      else if (this.isPart(c)) {
        const part: OutlinePart = {
          node: c,
          loose: c.children.filter((x) => x.kind === 'scene'),
          chapters: c.children.filter((x) => x.kind === 'folder'),
          items: c.children.flatMap((x): PartItem[] =>
            x.kind === 'folder'
              ? [{ kind: 'chapter', node: x }]
              : x.kind === 'scene'
                ? [{ kind: 'scene', node: x }]
                : [],
          ),
        }
        out.parts.push(part)
        out.chapters.push(...part.chapters)
        out.items.push({ kind: 'part', part })
      } else {
        out.chapters.push(c)
        out.items.push({ kind: 'chapter', node: c })
      }
    }
    return out
  }

  /**
   * The book's parts and chapters in reading order, for pickers: a chapter in a part is named with
   * it ("Arrival › The harbour"). `parts: false` leaves the parts out, for what only a chapter takes.
   */
  bookFolders(
    opts: { parts?: boolean } = {},
  ): { node: BinderNode; title: string; part?: BinderNode }[] {
    const out: { node: BinderNode; title: string; part?: BinderNode }[] = []
    for (const item of this.outline().items) {
      if (item.kind === 'chapter') out.push({ node: item.node, title: item.node.title })
      else if (item.kind === 'part') {
        const part = item.part.node
        if (opts.parts !== false) out.push({ node: part, title: part.title })
        for (const c of item.part.chapters)
          out.push({ node: c, title: `${part.title} › ${c.title}`, part })
      }
    }
    return out
  }

  /**
   * The book's scenes by chapter, in reading order: the scenes loose in the book (named after it),
   * a part's own scenes (named after the part), then each chapter's, those in a part named with
   * it. Groups with no scene are left out.
   */
  sceneGroups(): { folder: BinderNode; title: string; scenes: BinderNode[] }[] {
    const out: { folder: BinderNode; title: string; scenes: BinderNode[] }[] = []
    const add = (folder: BinderNode, title: string, scenes: BinderNode[]) => {
      if (scenes.length) out.push({ folder, title, scenes })
    }
    const o = this.outline()
    add(this.manuscript, this.manuscript.title, o.loose)
    for (const item of o.items) {
      if (item.kind === 'chapter') add(item.node, item.node.title, this.scenes(item.node))
      else if (item.kind === 'part') {
        const part = item.part.node
        add(part, part.title, item.part.loose)
        for (const c of item.part.chapters) add(c, `${part.title} › ${c.title}`, this.scenes(c))
      }
    }
    return out
  }

  /** The chapter a scene or folder is in (or is), or undefined for what is loose in the book or a part. */
  chapterOf(id: string): BinderNode | undefined {
    for (let n = this.nodes.get(id); n && n.id !== this.manuscript.id; n = this.parentOf(n.id)) {
      const parent = this.parentOf(n.id)
      if (n.kind === 'folder' && !this.isPart(n) && this.numbersIn(parent)) return n
    }
    return undefined
  }

  /** The part a scene, chapter or part is in (or is), if any. */
  partOf(id: string): BinderNode | undefined {
    for (let n = this.nodes.get(id); n && n.id !== this.manuscript.id; n = this.parentOf(n.id))
      if (this.isPart(n)) return n
    return undefined
  }

  /**
   * Where a part the writer makes goes, and what it takes in: a part holds everything under it, so
   * a new one takes what follows it. The book's first part starts at its first chapter and takes
   * the book from there (the scenes before the first chapter stay in front of it). After that, a
   * part starts after `from`, the scene, chapter or part the writer is at: in a part, it goes after
   * that part and takes what follows `from` in it; outside parts, it takes what follows `from` up
   * to the next part. From a part's own page, or with no `from`, it takes nothing: what follows a
   * part was left outside it. `index` is its place in the manuscript.
   */
  newPartPlace(from?: string): { index: number; take: BinderNode[] } {
    const book = this.manuscript
    const kids = book.children
    const end = { index: kids.length, take: [] as BinderNode[] }
    if (!kids.some((c) => this.isPart(c))) {
      const first = kids.findIndex((c) => c.kind === 'folder')
      return first < 0 ? end : { index: first, take: kids.slice(first) }
    }
    const at = from ? this.nodes.get(from) : undefined
    if (!at || at === book) return end
    // What holds `at` in `folder`: `at` itself, or the chapter it is in.
    const under = (folder: BinderNode) => {
      let n: BinderNode | undefined = at
      while (n && this.parentOf(n.id) !== folder) n = this.parentOf(n.id)
      return n
    }
    const part = this.partOf(at.id)
    if (part) {
      const index = kids.indexOf(part) + 1
      const held = at === part ? undefined : under(part)
      return { index, take: held ? part.children.slice(part.children.indexOf(held) + 1) : [] }
    }
    const top = under(book)
    if (!top) return end
    const rest = kids.slice(kids.indexOf(top) + 1)
    const next = rest.findIndex((c) => this.isPart(c))
    return { index: kids.indexOf(top) + 1, take: next < 0 ? rest : rest.slice(0, next) }
  }

  /**
   * A new part at `index` in the manuscript, named by Shiro ("Part 2") until the writer names it,
   * with a first chapter that holds one empty scene. Gives the part, its chapter and the scene.
   */
  async createPart(
    index?: number,
  ): Promise<{ part: BinderNode; chapter: BinderNode; scene: BinderNode }> {
    const parts = this.outline().parts.length
    const part = await this.createFolder(
      this.manuscript.id,
      partTitle(this.project.language, parts + 1),
      index,
      {
        auto: true,
        part: true,
      },
    )
    const chapter = await this.createFolder(part.id, this.chapterTitle(1), undefined, {
      auto: true,
    })
    const first = this.newSceneName(chapter.id)
    const scene = await this.createScene(chapter.id, first.title, undefined, '', first.meta)
    return { part, chapter, scene }
  }

  /**
   * The number Shiro gives each chapter, as `chapterNumbers` says: on through the book, or from 1
   * in each part, where the chapters outside parts are numbered among themselves.
   */
  chapterNumbers(): Map<BinderNode, number> {
    const perPart = this.project.chapterNumbers === 'part'
    const out = new Map<BinderNode, number>()
    let book = 0
    for (const item of this.outline().items) {
      if (item.kind === 'chapter') out.set(item.node, ++book)
      else if (item.kind === 'part') {
        let n = perPart ? 0 : book
        for (const c of item.part.chapters) out.set(c, ++n)
        if (!perPart) book = n
      }
    }
    return out
  }

  /** The name Shiro gives the chapter at `n`, with the book's word for chapters: "Story 3". */
  chapterTitle(n: number): string {
    const names = bookNames(this.project, this.series)
    return chapterTitle(this.project.language, n, names.chapter, names.ownWord)
  }

  /** The title of a new scene, with the book's word for scenes: "New section". */
  newSceneTitle(): string {
    return newSceneTitle(this.project.language, bookNames(this.project, this.series).scene)
  }

  /**
   * The name and front matter of a scene Shiro names in `folderId`
   * (docs/specs/2026-11-22-scene-names.md): by `naming`, else the book's (`bookNames().newScenes`),
   * for the place it takes, its folder's end unless `index`. `auto_title` keeps how, so the name
   * follows the scene's place. A folder in Notes holds notes: they keep "New scene".
   */
  newSceneName(
    folderId: string,
    naming?: string | null,
    index?: number,
  ): { title: string; meta: Record<string, unknown> } {
    const folder = this.requireFolder(folderId)
    if (folder.path === 'Notes' || folder.path.startsWith('Notes/'))
      return { title: this.newSceneTitle(), meta: {} }
    const how = isSceneNaming(naming) ? naming : bookNames(this.project, this.series).newScenes
    const before = index === undefined ? folder.children : folder.children.slice(0, index)
    const n = isBookWideNaming(how)
      ? this.namedBefore(how, folder, index) + 1
      : before.filter((c) => c.kind === 'scene').length + 1
    return { title: this.autoSceneTitle(how, n), meta: { auto_title: how } }
  }

  /** The book's scenes named by `how` before `index` in `folder`, in the book's order. */
  private namedBefore(how: string, folder: BinderNode, index?: number): number {
    let count = 0
    let done = false
    const walk = (f: BinderNode) => {
      for (const [i, c] of f.children.entries()) {
        if (done || (f === folder && index !== undefined && i >= index)) break
        if (c.kind === 'folder') walk(c)
        else if (c.kind === 'scene' && this.sceneNaming(c) === how) count++
      }
      if (f === folder) done = true
    }
    walk(this.manuscript)
    return count
  }

  /** How Shiro named a scene (its `auto_title`); null when the name is the writer's. */
  sceneNaming(n: BinderNode): SceneNaming | string | null {
    const how = n.kind === 'scene' ? n.meta.auto_title : undefined
    return isSceneNaming(how) ? how : null
  }

  /**
   * What to call a scene where its chapter is not beside it (a tab): a scene named only by a
   * number says its chapter's name too, "Chapter 3 · 2". `join` puts the two together.
   */
  numberedLabel(n: BinderNode, join: (chapter: string, title: string) => string): string {
    if (n.kind !== 'scene' || !/^\d+$/.test(n.title)) return n.title
    const parent = this.parentOf(n.id)
    return parent && parent.id !== this.manuscript.id ? join(parent.title, n.title) : n.title
  }

  private autoSceneTitle(how: string, n: number): string {
    return autoSceneTitle(this.project.language, how, n, bookNames(this.project, this.series).scene)
  }

  /**
   * Names each scene Shiro named in `folder` after its place among the folder's scenes, as its
   * `auto_title` says ("3", "Scene 3", "Day 3"), so a new, moved or trashed scene never leaves two
   * "2"s; a pattern that counts through the book (`Day {n:book}`) renames its scenes in every
   * folder. Without `folder`, every folder's. The writer's own names stay, a name one of them
   * already has is not taken, and links to the scenes renamed follow them (`keepingLinks`).
   */
  async renameScenes(folder?: BinderNode): Promise<void> {
    await this.keepingLinks(async () => {
      const bookWide = this.bookWideNumbers()
      const folders = folder && !bookWide.size ? [folder] : this.folders()
      for (const f of folders) await this.renameScenesIn(f, bookWide)
    })
  }

  /** Each scene named by a pattern that counts through the book, by id: its place among its own. */
  private bookWideNumbers(): Map<string, number> {
    const out = new Map<string, number>()
    const count = new Map<string, number>()
    for (const s of this.scenes()) {
      const how = this.sceneNaming(s)
      if (!isBookWideNaming(how)) continue
      const n = (count.get(how) ?? 0) + 1
      count.set(how, n)
      out.set(s.id, n)
    }
    return out
  }

  /** The manuscript and every folder in it, in the book's order. */
  private folders(root: BinderNode = this.manuscript): BinderNode[] {
    return [root, ...root.children.flatMap((c) => (c.kind === 'folder' ? this.folders(c) : []))]
  }

  /**
   * Runs `change`, which Shiro's own renaming makes (a renumbering), so that the links in the book's
   * scenes and notes still reach the scenes and notes it renamed or moved (`relinkMoved`). Within
   * another, it only runs: the outermost one puts the links right once.
   */
  private async keepingLinks(change: () => Promise<void>): Promise<void> {
    if (this.linksKept++ > 0) {
      try {
        return await change()
      } finally {
        this.linksKept--
      }
    }
    try {
      const docs = this.documents()
      if (!docs.some((n) => this.bodyOf(n.id).includes('[['))) return await change()
      const links = await import('../links')
      const before = new links.LinkIndex(links.linkTargets(this, []))
      const was = new Map(docs.map((n) => [n.id, `${n.path}\u0000${n.title}`]))
      await change()
      const moved = new Set(
        this.documents()
          .filter((n) => was.has(n.id) && was.get(n.id) !== `${n.path}\u0000${n.title}`)
          .map((n) => n.id),
      )
      await links.relinkMoved(this, before, moved)
    } finally {
      this.linksKept--
    }
  }

  /** How deep in `keepingLinks` Shiro's renaming is. */
  private linksKept = 0

  private async renameScenesIn(folder: BinderNode, bookWide: Map<string, number>): Promise<void> {
    const moves: Move[] = []
    let i = 0
    for (const c of folder.children) {
      if (c.kind !== 'scene') continue
      i++
      const how = this.sceneNaming(c)
      if (!how) continue
      const title = this.autoSceneTitle(how, bookWide.get(c.id) ?? i)
      if (title === c.title) continue
      // With order prefixes off, "3.md" is a name, not a place.
      const prefix =
        this.project.prefixes === false ? null : /^(\d{1,4})[ ._-]+/.exec(basename(c.path))
      const { ext } = splitName(basename(c.path))
      const order = prefix ? Number(prefix[1]) : null
      moves.push({
        node: c,
        to: join(folder.path, makeName(title, order, ext, prefix?.[1]!.length ?? 2)),
        title,
      })
    }
    // A scene whose new name another keeps stays as it is, and keeps its own name from the others.
    let free = moves
    for (;;) {
      const moving = new Set(free.map((m) => m.node.path))
      const stays = new Set(folder.children.map((c) => c.path).filter((p) => !moving.has(p)))
      const next = free.filter((m) => !stays.has(m.to))
      if (next.length === free.length) break
      free = next
    }
    if (!free.length) return
    await this.relocateAll(free)
    if (this.project.prefixes === false) await this.renumberFiles(folder)
  }

  /** Every folder's scenes named by Shiro, again: after the book's word for scenes changed. */
  async renameAllScenes(): Promise<void> {
    await this.renameScenes()
  }

  /** A chapter or part still named by Shiro: made so, or never named by the writer and of that shape. */
  autoNamed(n: BinderNode): boolean {
    if (n.kind !== 'folder') return false
    // A chapter Shiro named that came to hold folders keeps its name: only parts Shiro made, or
    // never named by the writer and of the shape "Part 2", follow their place.
    if (this.isPart(n))
      return typeof n.meta.auto === 'boolean'
        ? n.meta.auto && n.meta.part === true
        : isPartTitle(this.project.language, n.title)
    if (typeof n.meta.auto === 'boolean') return n.meta.auto
    return isChapterTitle(
      this.project.language,
      n.title,
      bookNames(this.project, this.series).ownWord,
    )
  }

  /**
   * Names each chapter Shiro named after its place among the book's chapters ("Chapter 3"), and
   * each part after its place among the parts ("Part 2"), so a new, moved or trashed one never
   * leaves two "Chapter 2"s. Chapters number on through the book or in each part
   * (`chapterNumbers`). The writer's own names stay.
   */
  async renameChapters(named?: Set<BinderNode>): Promise<void> {
    await this.keepingLinks(() => this.renameChaptersNow(named))
  }

  /**
   * The chapters Shiro named now: before the book's word for chapters changes, so the ones named
   * with the old word ("Lesson 3") take the new one too (`renameChapters(named)`).
   */
  autoChapters(): Set<BinderNode> {
    return new Set([...this.chapterNumbers().keys()].filter((c) => this.autoNamed(c)))
  }

  private async renameChaptersNow(named?: Set<BinderNode>): Promise<void> {
    const want: [BinderNode, string][] = []
    this.outline().parts.forEach((p, i) => {
      const title = partTitle(this.project.language, i + 1)
      if (this.autoNamed(p.node) && p.node.title !== title) want.push([p.node, title])
    })
    // Parts first: renaming a part moves its chapters, whose paths then follow.
    await this.renameFolders(want)
    const chapters: [BinderNode, string][] = []
    for (const [c, n] of this.chapterNumbers()) {
      const title = this.chapterTitle(n)
      if ((named?.has(c) || this.autoNamed(c)) && c.title !== title) chapters.push([c, title])
    }
    await this.renameFolders(chapters)
  }

  /** Renames folders in their own folders, through temporary names so two can swap theirs. */
  private async renameFolders(want: [BinderNode, string][]): Promise<void> {
    if (!want.length) return
    // Through temporary names first, so "Chapter 3" can become "Chapter 2" while that one leaves.
    const moves: Move[] = []
    const parents = new Set<string>()
    for (const [c, title] of want) {
      const dir = dirname(c.path)
      parents.add(dir)
      const prefix = /^(\d{1,4})[ ._-]+/.exec(basename(c.path))
      const order = prefix ? Number(prefix[1]) : null
      moves.push({
        node: c,
        to: join(dir, makeName(title, order, '', prefix?.[1]!.length ?? 2)),
        title,
      })
    }
    await this.relocateAll(moves)
    if (this.project.prefixes === false)
      for (const dir of parents) {
        const folder =
          this.nodes.get(dir) ?? (dir === this.manuscript.path ? this.manuscript : undefined)
        if (folder) await this.renumberFiles(folder)
      }
  }

  private async renumberFiles(folder: BinderNode): Promise<void> {
    if (this.project.prefixes === false) {
      const p = join(META_DIR, 'order.json')
      const read = await readJson<Record<string, string[]>>(this.fs, p, {})
      const all = read && typeof read === 'object' && !Array.isArray(read) ? read : {}
      all[folder.path] = folder.children.map((c) => basename(c.path))
      await this.fs.write(p, `${JSON.stringify(all, null, 2)}\n`)
      return
    }
    const width = Math.max(2, String(folder.children.length).length)
    const moves: Move[] = []
    folder.children.forEach((c, i) => {
      const { ext } = splitName(basename(c.path))
      const want = join(folder.path, makeName(c.title, i + 1, ext, width))
      if (want !== c.path) moves.push({ node: c, to: want })
    })
    await this.relocateAll(moves)
  }

  /**
   * Renames each item to its new path, in two passes through temporary names, so swapping "01 A"
   * and "02 B" never collides. A temporary name is hidden from the binder, so a rename that fails
   * half-way (a file another program holds, a full disk) must not leave an item under one: what is
   * still there goes back to the name it had, or on to its new one once the first pass is over,
   * and the error is thrown again. What a closed app leaves is put right when the project opens
   * (`surfaceMoving`).
   */
  private async relocateAll(moves: Move[]): Promise<void> {
    const moved: (Move & { from: string })[] = []
    let onward = false
    const arrive = async (m: Move) => {
      await this.relocate(m.node, m.to)
      if (m.title !== undefined) m.node.title = m.title
    }
    try {
      for (const m of moves) {
        const from = m.node.path
        await this.relocate(m.node, join(dirname(m.to), movingName(m.to)))
        moved.push({ ...m, from })
      }
      onward = true
      for (const m of moved) await arrive(m)
    } catch (e) {
      for (const m of moved) {
        if (!isMoving(m.node.path)) continue
        const back = () => (isMoving(m.from) ? this.surface(m.node) : this.relocate(m.node, m.from))
        await (onward ? arrive(m).catch(back) : back().catch(() => arrive(m))).catch(() =>
          this.surface(m.node).catch(() => undefined),
        )
      }
      throw e
    }
  }

  /** Gives an item left under a temporary name a name the binder shows, in the folder it is in. */
  private async surface(n: BinderNode): Promise<void> {
    if (!isMoving(n.path)) return
    const dir = dirname(n.path)
    const kind = n.kind === 'folder' ? 'dir' : 'file'
    await this.relocate(
      n,
      await freePath(this.fs, join(dir, surfacedName(n.path, kind, this.project))),
    )
  }

  /**
   * Puts back what a move left under a temporary name in `dir`, when the project opens: the name
   * it was going to when the temporary name says it, else "Recovered". A name already taken gets a
   * number, so nothing is written over. A folder that cannot be changed (a viewer's) stays as it is.
   */
  private async surfaceMoving(dir: string, entries: VaultEntry[]): Promise<void> {
    for (const e of entries) {
      if (!e.name.startsWith(MOVING)) continue
      const from = join(dir, e.name)
      try {
        await this.fs.rename(
          from,
          await freePath(this.fs, join(dir, surfacedName(from, e.kind, this.project))),
        )
      } catch {
        // Read only, or gone meanwhile.
      }
    }
  }

  private async relocate(n: BinderNode, to: string): Promise<void> {
    const from = n.path
    // The same name with other capitals, or the same accents written another way: on a Mac or
    // Windows disk the item "exists" under the new name, and it is the item itself.
    const itself = to.toLowerCase().normalize('NFC') === from.toLowerCase().normalize('NFC')
    if (!itself && (await this.fs.exists(to))) throw new Error(`Already exists: ${to}`)
    await this.fs.rename(from, to)
    // A folder's id is its path, as is a file's without an id in its front matter.
    const renamed = new Map<string, string>()
    const rewrite = (node: BinderNode) => {
      const old = node.id
      node.path = to + node.path.slice(from.length)
      if (node.kind === 'folder') {
        this.nodes.delete(old)
        node.id = node.path
        this.nodes.set(node.id, node)
      } else if (old.startsWith('path:')) {
        this.nodes.delete(old)
        const doc = this.docs.get(old)
        const body = this.bodies.get(old)
        const edited = this.edited.get(old)
        this.docs.delete(old)
        this.bodies.delete(old)
        this.edited.delete(old)
        node.id = `path:${node.path}`
        this.nodes.set(node.id, node)
        if (doc) this.docs.set(node.id, doc)
        // Its text and its date go with it: export and search read them by id.
        if (body !== undefined) this.bodies.set(node.id, body)
        if (edited !== undefined) this.edited.set(node.id, edited)
      }
      if (node.id !== old) renamed.set(old, node.id)
      node.children.forEach(rewrite)
    }
    rewrite(n)
    await this.followBookmarks(renamed)
    await this.followSnapshots(renamed)
  }

  /** A document's snapshots follow it when its id changes (one without an id in its file). */
  private async followSnapshots(renamed: Map<string, string>): Promise<void> {
    for (const [from, to] of renamed) {
      const a = join(META_DIR, 'snapshots', snapshotKey(from))
      const b = join(META_DIR, 'snapshots', snapshotKey(to))
      try {
        if (!(await this.fs.exists(a)) || (await this.fs.exists(b))) continue
        await this.fs.rename(a, b)
      } catch {
        // The snapshots stay where they were; the text is safe either way.
      }
    }
  }

  // ---------------------------------------------------------------- dictionary

  /** Words the writer added to this project's dictionary, one per line in `.shiro/dictionary.txt`. */
  async readDictionary(): Promise<string[]> {
    const p = join(META_DIR, 'dictionary.txt')
    if (!(await this.fs.exists(p))) return []
    return (await this.fs.read(p))
      .split(/\r?\n/)
      .map((w) => w.trim())
      .filter(Boolean)
  }

  async addToDictionary(word: string): Promise<void> {
    const words = new Set(await this.readDictionary())
    words.add(word.trim())
    const sorted = [...words].sort((a, b) => a.localeCompare(b))
    await this.fs.write(join(META_DIR, 'dictionary.txt'), `${sorted.join('\n')}\n`)
  }

  // ---------------------------------------------------------------- summary cache

  /** Words and last change, so Home can list projects without scanning every vault. */
  async writeSummary(now = new Date(), scene?: BinderNode): Promise<void> {
    const prev = scene ? null : await Vault.readSummary(this.fs)
    const chapter = scene ? this.parentOf(scene.id) : undefined
    const summary: VaultSummary = {
      words: this.words,
      updatedAt: now.toISOString(),
      last: scene
        ? {
            id: scene.id,
            scene: scene.title,
            chapter: chapter && chapter.id !== this.manuscript.id ? chapter.title : '',
            line: lastLine(this.bodyOf(scene.id)),
          }
        : prev?.last,
      // A Carnet's card counts pages (`writeCarnetSummary`): what it knew stays.
      ...(typeof prev?.pages === 'number' ? { pages: prev.pages } : {}),
      ...(prev?.lastPage ? { lastPage: prev.lastPage } : {}),
    }
    await this.fs.write(join(META_DIR, 'cache', 'summary.json'), `${JSON.stringify(summary)}\n`)
  }

  /**
   * A Carnet's summary: its pages and the page last opened, so Home lists it without reading it.
   * The app writes it as the Carnet's World changes (a Carnet has no words to count). `edited`
   * says a page changed, which is what Home's "last changed" follows: opening the Carnet or
   * going from page to page does not move it. Nothing is written when nothing differs, and a
   * Carnet being typed in is written at most once a minute. Returns whether it wrote.
   */
  async writeCarnetSummary(
    pages: number,
    lastPage?: { id: string; name: string },
    opts: { edited?: boolean; now?: Date } = {},
  ): Promise<boolean> {
    const now = opts.now ?? new Date()
    const prev = await Vault.readSummary(this.fs)
    const last = lastPage ?? prev?.lastPage
    const same =
      !!prev &&
      prev.pages === pages &&
      prev.lastPage?.id === last?.id &&
      prev.lastPage?.name === last?.name
    const since = prev ? now.getTime() - Date.parse(prev.updatedAt) : Infinity
    if (same && (!opts.edited || since < CARNET_SUMMARY_EVERY)) return false
    const summary: VaultSummary = {
      words: 0,
      updatedAt: opts.edited || !prev ? now.toISOString() : prev.updatedAt,
      pages,
      ...(last ? { lastPage: last } : {}),
    }
    await this.fs.write(join(META_DIR, 'cache', 'summary.json'), `${JSON.stringify(summary)}\n`)
    return true
  }

  static async readSummary(fs: VaultFs): Promise<VaultSummary | null> {
    const p = join(META_DIR, 'cache', 'summary.json')
    try {
      return (await fs.exists(p)) ? (JSON.parse(await fs.read(p)) as VaultSummary) : null
    } catch {
      return null
    }
  }

  // ---------------------------------------------------------------- daily words

  private days: Record<string, DayStats> | null = null

  private async loadDays(): Promise<Record<string, DayStats>> {
    if (this.days) return this.days
    const read = await readJson<Record<string, DayStats>>(
      this.fs,
      join(META_DIR, 'stats', 'days.json'),
      {},
    )
    this.days = read && typeof read === 'object' && !Array.isArray(read) ? read : {}
    return this.days
  }

  /** Words added and removed per local day. */
  async dayStats(): Promise<Record<string, DayStats>> {
    return { ...(await this.loadDays()) }
  }

  // ---------------------------------------------------------------- prose report

  /**
   * Findings of the prose report the writer ignored where they are, as ids (see
   * proseFindingId), in `.shiro/prose-ignored.json`: each its check, words and sentence.
   */
  async readProseIgnored(): Promise<string[]> {
    const p = join(META_DIR, 'prose-ignored.json')
    if (!(await this.fs.exists(p))) return []
    try {
      const list = JSON.parse(await this.fs.read(p)) as {
        rule: string
        text: string
        sentence: string
      }[]
      return list.map((x) => [x.rule, x.text, x.sentence].join('\u0001'))
    } catch {
      return []
    }
  }

  async saveProseIgnored(ids: string[]): Promise<void> {
    const list = ids.map((id) => {
      const [rule, text, sentence] = id.split('\u0001')
      return { rule, text, sentence }
    })
    await this.fs.write(join(META_DIR, 'prose-ignored.json'), `${JSON.stringify(list, null, 2)}\n`)
  }

  // ---------------------------------------------------------------- collections

  async readCollections(): Promise<Collection[]> {
    const p = join(META_DIR, 'collections.json')
    if (!(await this.fs.exists(p))) return []
    try {
      return JSON.parse(await this.fs.read(p)) as Collection[]
    } catch {
      return []
    }
  }

  async saveCollections(list: Collection[]): Promise<void> {
    await this.fs.write(join(META_DIR, 'collections.json'), `${JSON.stringify(list, null, 2)}\n`)
  }

  // ---------------------------------------------------------------- bookmarks

  /** `.shiro/bookmarks.json` as last read or saved; read again after a scan. */
  private marks: Bookmark[] | null = null

  async readBookmarks(): Promise<Bookmark[]> {
    if (!this.marks)
      this.marks = parseBookmarks(await this.listFile(join(META_DIR, 'bookmarks.json')))
    return [...this.marks]
  }

  async saveBookmarks(list: Bookmark[]): Promise<void> {
    this.marks = [...list]
    await this.fs.write(join(META_DIR, 'bookmarks.json'), `${JSON.stringify(list, null, 2)}\n`)
  }

  // ---------------------------------------------------------------- stash

  /** Passages cut to keep for later, newest first (`.shiro/stash.json`, see stash.ts). */
  async readStash(): Promise<StashItem[]> {
    return parseStash(await this.listFile(join(META_DIR, 'stash.json')))
  }

  /**
   * A list kept as JSON, as text. A file that cannot be read as JSON (cut short, a sync conflict
   * written into it) is set aside first (`readJson`): the next save would write a list of one
   * item over everything it held.
   */
  private async listFile(path: string): Promise<string> {
    return JSON.stringify(await readJson<unknown>(this.fs, path, []))
  }

  async saveStash(list: StashItem[]): Promise<void> {
    await this.fs.write(join(META_DIR, 'stash.json'), `${JSON.stringify(list, null, 2)}\n`)
  }

  /** Points bookmarks at the new ids of folders, and of files without an id, that moved. */
  private async followBookmarks(renamed: Map<string, string>): Promise<void> {
    if (!renamed.size) return
    const list = await this.readBookmarks()
    if (!list.some((b) => b.kind !== 'entry' && b.kind !== 'board' && renamed.has(b.id))) return
    await this.saveBookmarks(
      list.map((b) =>
        b.kind !== 'entry' && b.kind !== 'board' && renamed.has(b.id)
          ? { ...b, id: renamed.get(b.id)! }
          : b,
      ),
    )
  }

  /** Adds a change in manuscript words to today's tally (local date). */
  async recordWords(delta: number, day = localDay()): Promise<void> {
    const days = await this.loadDays()
    const d = (days[day] ??= { added: 0, removed: 0 })
    if (delta > 0) {
      d.added += delta
      if (day === localDay()) addHour(d, delta)
    } else d.removed -= delta
    await this.fs.write(join(META_DIR, 'stats', 'days.json'), `${JSON.stringify(days)}\n`)
  }

  /**
   * Adds words the writer accepted from Shiro to today's tally. They are already in `added` (the
   * save counted them); this says which part of it was Shiro's.
   */
  async recordAiWords(words: number, day = localDay()): Promise<void> {
    if (words <= 0) return
    const days = await this.loadDays()
    const d = (days[day] ??= { added: 0, removed: 0 })
    d.ai = (d.ai ?? 0) + words
    // The save already counted them in this hour as the writer's: they were Shiro's.
    if (day === localDay()) addHour(d, -words)
    await this.fs.write(join(META_DIR, 'stats', 'days.json'), `${JSON.stringify(days)}\n`)
  }

  /** Words written on a day: deleting never makes it negative. */
  async wordsOn(
    day = localDay(),
  ): Promise<{ net: number; gross: number; own: number; ai: number }> {
    const d = (await this.loadDays())[day]
    if (!d) return { net: 0, gross: 0, own: 0, ai: 0 }
    return {
      net: Math.max(0, d.added - d.removed),
      gross: d.added,
      own: ownWords(d),
      ai: d.ai ?? 0,
    }
  }

  // ---------------------------------------------------------------- sprints

  /** Finished writing sprints, oldest first. */
  async readSprints(): Promise<Sprint[]> {
    const p = join(META_DIR, 'stats', 'sprints.json')
    try {
      return (await this.fs.exists(p)) ? (JSON.parse(await this.fs.read(p)) as Sprint[]) : []
    } catch {
      return []
    }
  }

  /** Leaves a note on the sprint started at `at` (an empty one takes it off). */
  async noteSprint(at: string, note: string): Promise<void> {
    const list = await this.readSprints()
    const s = list.find((x) => x.at === at)
    if (!s) return
    const text = note.trim().slice(0, 500)
    if (text) s.note = text
    else delete s.note
    await this.fs.write(join(META_DIR, 'stats', 'sprints.json'), `${JSON.stringify(list)}\n`)
  }

  async addSprint(sprint: Sprint): Promise<void> {
    const list = [...(await this.readSprints()), sprint].slice(-MAX_SPRINTS)
    await this.fs.write(join(META_DIR, 'stats', 'sprints.json'), `${JSON.stringify(list)}\n`)
  }

  // ---------------------------------------------------------------- snapshots

  async takeSnapshot(
    id: string,
    name?: string,
    now = new Date(),
    opts: { auto?: boolean } = {},
  ): Promise<Snapshot> {
    const n = this.require(id)
    const text = await this.fs.read(n.path)
    return this.writeSnapshot(id, text, now, name, opts.auto)
  }

  private async writeSnapshot(
    id: string,
    text: string,
    now: Date,
    name?: string,
    auto?: boolean,
  ): Promise<Snapshot> {
    const at = now.toISOString()
    const file = snapshotFile(at, name, auto)
    const path = join(META_DIR, 'snapshots', snapshotKey(id), file)
    await this.fs.mkdir(dirname(path))
    await this.fs.write(path, text)
    if (auto) await this.thinSnapshots(id, now).catch(() => {})
    return { id: file, at, name, path, ...(auto ? { auto } : {}) }
  }

  /** A snapshot of text not saved yet (the editor's), as before a large change from Shiro. */
  async snapshotText(id: string, body: string, name: string, now = new Date()): Promise<Snapshot> {
    this.require(id)
    return this.writeSnapshot(id, bodyAsFile(body), now, name, true)
  }

  /** Renames a snapshot; its time stays. */
  async renameSnapshot(id: string, snapshot: Snapshot, name: string): Promise<Snapshot> {
    const file = snapshotFile(snapshot.at, name.trim() || undefined, snapshot.auto)
    const path = join(META_DIR, 'snapshots', snapshotKey(id), file)
    if (path !== snapshot.path) await this.fs.rename(snapshot.path, path)
    const pins = await this.readPins(id)
    if (pins.has(snapshot.id)) {
      pins.delete(snapshot.id)
      pins.add(file)
      await this.writePins(id, pins)
    }
    return { ...snapshot, id: file, path, name: name.trim() || undefined }
  }

  async deleteSnapshot(id: string, snapshot: Snapshot): Promise<void> {
    await this.fs.remove(snapshot.path)
    const pins = await this.readPins(id)
    if (pins.delete(snapshot.id)) await this.writePins(id, pins)
  }

  /** Pins a snapshot so thinning never takes it, or unpins it. */
  async pinSnapshot(id: string, snapshot: Snapshot, pinned: boolean): Promise<void> {
    const pins = await this.readPins(id)
    if (pinned) pins.add(snapshot.id)
    else pins.delete(snapshot.id)
    await this.writePins(id, pins)
  }

  private pinsPath(id: string) {
    return join(META_DIR, 'snapshots', snapshotKey(id), 'pinned.json')
  }
  private async readPins(id: string): Promise<Set<string>> {
    try {
      const p = this.pinsPath(id)
      return (await this.fs.exists(p))
        ? new Set(JSON.parse(await this.fs.read(p)) as string[])
        : new Set()
    } catch {
      return new Set()
    }
  }
  private async writePins(id: string, pins: Set<string>) {
    await this.fs.mkdir(dirname(this.pinsPath(id)))
    await this.fs.write(this.pinsPath(id), `${JSON.stringify([...pins])}\n`)
  }

  /**
   * Thins a scene's automatic snapshots: every one from the last day stays, then the newest of
   * each day for thirty days, then the newest of each week. Named, manual and pinned ones stay.
   */
  async thinSnapshots(id: string, now = new Date()): Promise<number> {
    const list = (await this.listSnapshots(id)).filter((s) => s.auto && !s.pinned)
    const keep = new Set<string>()
    for (const s of list) {
      const age = now.getTime() - Date.parse(s.at)
      const bucket =
        age < THIN_DAY
          ? s.id
          : age < 30 * THIN_DAY
            ? `d${Math.floor(age / THIN_DAY)}`
            : `w${Math.floor(age / (7 * THIN_DAY))}`
      // The list is newest first: the first in each bucket is kept.
      if (![...keep].some((k) => k.startsWith(`${bucket}|`))) keep.add(`${bucket}|${s.id}`)
    }
    const kept = new Set([...keep].map((k) => k.slice(k.indexOf('|') + 1)))
    let gone = 0
    for (const s of list)
      if (!kept.has(s.id)) {
        await this.fs.remove(s.path)
        gone++
      }
    return gone
  }

  /** Adds an older version of a scene's text, as when importing a project's snapshots. */
  async addSnapshot(id: string, body: string, at: Date, name?: string): Promise<Snapshot> {
    const stamp = Number.isNaN(at.getTime()) ? new Date(0) : at
    const iso = stamp.toISOString()
    const file = snapshotFile(iso, name)
    const path = join(META_DIR, 'snapshots', snapshotKey(id), file)
    await this.fs.mkdir(dirname(path))
    await this.fs.write(path, bodyAsFile(body))
    return { id: file, at: iso, name, path }
  }

  async listSnapshots(id: string): Promise<Snapshot[]> {
    const dir = join(META_DIR, 'snapshots', snapshotKey(id))
    const entries = await this.fs.list(dir)
    const pins = await this.readPins(id)
    return entries
      .filter((e) => e.kind === 'file' && e.name.endsWith('.md'))
      .map((e) => {
        const m = /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)( \[auto\])?(?: (.*))?\.md$/.exec(
          e.name,
        )
        const at = m ? m[1]!.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/, 'T$1:$2:$3.$4Z') : ''
        return {
          id: e.name,
          at,
          name: m?.[3],
          path: join(dir, e.name),
          ...(m?.[2] ? { auto: true } : {}),
          ...(pins.has(e.name) ? { pinned: true } : {}),
        }
      })
      .sort((a, b) => b.at.localeCompare(a.at))
  }

  async readSnapshot(snapshot: Snapshot): Promise<string> {
    return parseFile(await this.fs.read(snapshot.path)).body
  }

  /** Restores a snapshot's text, after snapshotting the current text so restoring can be undone. */
  async restoreSnapshot(id: string, snapshot: Snapshot): Promise<void> {
    await this.takeSnapshot(id, 'Before restore')
    const text = await this.readSnapshot(snapshot)
    const label = snapshot.name ? { label: snapshot.name } : {}
    await this.history.batch({ what: 'restore', ...label }, () => this.saveScene(id, text))
  }

  // ---------------------------------------------------------------- crash recovery

  /** Keeps unsaved text safe between autosaves. Cleared on a successful save. */
  async writeRecovery(id: string, body: string): Promise<void> {
    await this.fs.mkdir(join(META_DIR, 'cache', 'recovery'))
    await this.fs.write(recoveryPath(id), body)
  }

  async readRecovery(id: string): Promise<string | null> {
    const p = recoveryPath(id)
    return (await this.fs.exists(p)) ? this.fs.read(p) : null
  }

  async clearRecovery(id: string): Promise<void> {
    const p = recoveryPath(id)
    if (await this.fs.exists(p)) await this.fs.remove(p)
  }

  /** Scenes that have text newer than their file, left by a crash. */
  async pendingRecoveries(): Promise<string[]> {
    const entries = await this.fs.list(join(META_DIR, 'cache', 'recovery'))
    return entries.map((e) => decodeURIComponent(e.name.replace(/\.md$/, '')))
  }

  // ---------------------------------------------------------------- helpers

  private require(id: string): BinderNode {
    const n = this.nodes.get(id)
    if (!n) throw new Error(`Unknown binder item: ${id}`)
    return n
  }

  private requireFolder(id: string): BinderNode {
    const n = this.require(id)
    if (n.kind !== 'folder') throw new Error(`Not a folder: ${id}`)
    return n
  }
}

/**
 * A JSON file of the vault, or `fallback` when it is missing. One that cannot be parsed (cut short
 * by another app, edited by hand) is copied aside as `<name>.broken-<time>` before anything
 * writes over it, and `fallback` is used: a damaged settings file never keeps a project shut or
 * its saves failing.
 */
export async function readJson<T>(fs: VaultFs, path: string, fallback: T): Promise<T> {
  let text: string
  try {
    if (!(await fs.exists(path))) return fallback
    text = await fs.read(path)
  } catch {
    return fallback
  }
  try {
    return JSON.parse(text) as T
  } catch {
    const aside = `${path}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`
    try {
      await fs.write(aside, text)
      // Copied: the file starts again from `fallback`, so it is set aside only once.
      if (fallback !== null) await fs.write(path, `${JSON.stringify(fallback, null, 2)}\n`)
    } catch {
      // Read-only: used as `fallback` this time, and kept as it is.
    }
    return fallback
  }
}

/** One rename of `relocateAll`: the item, where it goes and, for a folder Shiro names, its new title. */
interface Move {
  node: BinderNode
  to: string
  title?: string
}

/**
 * The start of the temporary name an item has between the two passes of a renumbering, or on its
 * way into another folder. Hidden, so a scan in the middle of a move shows no half-moved item.
 */
const MOVING = '.moving-'
/** Names longer than this keep the short temporary name, so the longer one never passes a file system's limit. */
const MOVING_NAME_MAX = 120

const isMoving = (path: string) => basename(path).startsWith(MOVING)

/**
 * A temporary name on the way to `to`: `.moving-<id>~<the name it is going to>`. The name it is
 * going to is in it so that a move the app never finished can be put right on the next open.
 */
function movingName(to: string): string {
  const name = basename(to)
  const { ext } = splitName(name)
  return name.length > MOVING_NAME_MAX || isMoving(to)
    ? `${MOVING}${newId()}${ext}`
    : `${MOVING}${newId()}~${name}`
}

const RECOVERED: Record<string, string> = {
  fr: 'Retrouvé',
  de: 'Wiederhergestellt',
  es: 'Recuperado',
  hi: 'वापस मिला',
  ja: '復元',
}

/** The name an item under a temporary name gets back: the one it was going to, else "Recovered". */
function surfacedName(
  path: string,
  kind: 'file' | 'dir',
  project: Pick<ProjectFile, 'language'>,
): string {
  const name = basename(path)
  const tilde = name.indexOf('~')
  const meant = tilde < 0 ? '' : name.slice(tilde + 1)
  if (meant && !meant.startsWith('.')) return meant
  return makeName(RECOVERED[project.language] ?? 'Recovered', null, kind === 'dir' ? '' : '.md')
}

/** `path`, or the same name with a number when something is already there. */
async function freePath(fs: VaultFs, path: string): Promise<string> {
  if (!(await fs.exists(path))) return path
  const { ext } = splitName(basename(path))
  const stem = ext ? path.slice(0, -ext.length) : path
  for (let i = 2; ; i++) {
    const next = `${stem} (${i})${ext}`
    if (!(await fs.exists(next))) return next
  }
}

interface ScanInto {
  /** Give back their names to items a move left under a temporary one (`Vault.surfaceMoving`). */
  surface?: boolean
  nodes: Map<string, BinderNode>
  docs: Map<string, { yaml: Document | null; data: Record<string, unknown> }>
  bodies: Map<string, string>
  unreadable: string[]
  /** Files whose id another file also has: their ids are renewed after the scan. */
  copies?: { path: string; id: string }[]
  /** Where each id's file was at the last scan: that file is the original. */
  known?: Map<string, string>
  mtimes?: Map<string, number>
}

export interface VaultSummary {
  words: number
  updatedAt: string
  /** Where the writer stopped, for Continue writing on Home. */
  last?: { id: string; scene: string; chapter: string; line: string }
  /** A Carnet's pages, for its card on Home (docs/specs/2026-12-06-carnet.md). */
  pages?: number
  /** The Carnet's page last opened, for Continue on Home. */
  lastPage?: { id: string; name: string }
}

/** The last sentence of a text, without Markdown marks, for "where I stopped". */
/** The id in a folder's id file, or null when it holds none. */
/** What a chapter or part folder keeps besides its id: see `Vault.updateFolder`. */
export interface FolderInfo {
  /**
   * What the chapter is about, in the writer's own words, as Markdown (bold, italics, lists, typed
   * in a rich text field), never a prompt.
   */
  summary?: string
  /**
   * What a chapter template asks of the chapter (docs/templates/README.md, “Chapter templates”):
   * its prompts, one a line, shown faint where the summary goes until the writer writes one. Never
   * the summary.
   */
  brief?: string
  target?: number | null
  /**
   * A part's epigraph, as Markdown: a quote, its lines as typed, its last line "— Name" its
   * attribution, as the book's.
   */
  epigraph?: string
  /**
   * The scene template New scene uses in this folder and the folders under it, by id among the
   * book's own (`sceneDefaults`); the deepest folder's wins.
   */
  template?: string | null
  /** A part's: the chapter template New chapter uses in it, by id. */
  chapter_template?: string | null
}

/** A template id, as a folder's file names one (templates/parse.ts `TEMPLATE_ID`). */
const FOLDER_TEMPLATE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * A folder's summary, brief, target, epigraph, templates and flags from its `FOLDER_ID_FILE`, as
 * the folder node's meta.
 */
export function readFolderInfo(text: string): Record<string, unknown> {
  try {
    const d = JSON.parse(text) as {
      summary?: unknown
      brief?: unknown
      target?: unknown
      epigraph?: unknown
      auto?: unknown
      part?: unknown
      template?: unknown
      chapter_template?: unknown
    }
    const out: Record<string, unknown> = {}
    if (typeof d.auto === 'boolean') out.auto = d.auto
    if (d.part === true) out.part = true
    for (const k of ['template', 'chapter_template'] as const) {
      const id = d[k]
      if (typeof id === 'string' && FOLDER_TEMPLATE_ID.test(id)) out[k] = id
    }
    if (typeof d.summary === 'string' && d.summary.trim()) out.summary = d.summary
    if (typeof d.brief === 'string' && d.brief.trim()) out.brief = d.brief
    if (typeof d.epigraph === 'string' && d.epigraph.trim()) out.epigraph = d.epigraph
    if (typeof d.target === 'number' && Number.isFinite(d.target) && d.target > 0)
      out.target = Math.round(d.target)
    return out
  } catch {
    return {}
  }
}

/**
 * Whether file `a` is the copy of file `b`, when both have one id. In this order:
 * - the file the vault already knew under that id is the original;
 * - a file named after the other with something added ("Harbour copy", "Harbour (2)", "Harbour
 *   backup") is the copy, also when the writer went on writing in the original since;
 * - the newer file is the copy; then the longer name; then the later path.
 */
function isCopy(
  a: { path: string; mtime: number },
  b: { path: string; mtime: number },
  known?: string,
): boolean {
  if (known === b.path) return true
  if (known === a.path) return false
  const [ta, tb] = [a, b].map((f) => splitName(basename(f.path)).title.toLowerCase()) as [
    string,
    string,
  ]
  if (ta !== tb && ta.startsWith(tb)) return true
  if (ta !== tb && tb.startsWith(ta)) return false
  if (a.mtime !== b.mtime) return a.mtime > b.mtime
  if (ta.length !== tb.length) return ta.length > tb.length
  return a.path > b.path
}

/** A folder's lasting id, for the history ops about it (history.ts `OfFolder`). */
const lasting = (n: BinderNode) => (n.kind === 'folder' && n.folderId ? { folder: n.folderId } : {})

function folderFile(id: string, meta: Record<string, unknown>): string {
  const info = readFolderInfo(JSON.stringify(meta))
  return `${JSON.stringify({ id, ...info })}\n`
}

export function readFolderId(text: string): string | null {
  try {
    const id = (JSON.parse(text) as { id?: unknown }).id
    return typeof id === 'string' && /^[\w-]{1,64}$/.test(id) ? id : null
  } catch {
    return null
  }
}

export function lastLine(body: string): string {
  const para =
    body
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p && p !== '***')
      .pop() ?? ''
  const plain = para
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const sentences = plain.match(/[^.!?…]+[.!?…]+[”’"»)]*\s*|[^.!?…]+$/g) ?? [plain]
  const last = (sentences.pop() ?? '').trim()
  return last.length > 160 ? `…${last.slice(-160).trimStart()}` : last
}

/**
 * A day's words in the manuscript. `added` holds every word that went in, `ai` the part of it the
 * writer accepted from Shiro, and `removed` the words cut. The writer's own words are `added - ai`;
 * the final change to the book is `added - removed`.
 */
export interface DayStats {
  added: number
  removed: number
  /** Words accepted from Shiro (generated or assisted), out of `added`. */
  ai?: number
  /**
   * The writer's own words by hour of the day (local time, 24 slots): what went in less what came
   * from Shiro. Kept since November 2026, so older days have none.
   */
  hours?: number[]
}

/** Adds words to the current hour of a day's tally, never below zero. */
function addHour(d: DayStats, words: number, hour = new Date().getHours()) {
  const h = (d.hours ??= Array<number>(24).fill(0))
  h[hour] = Math.max(0, (h[hour] ?? 0) + words)
}

/** The writer's own words on a day: what went in less what came from Shiro. Cuts never lower it. */
export function ownWords(s: DayStats | undefined): number {
  return s ? Math.max(0, s.added - (s.ai ?? 0)) : 0
}

/** The day's final change to the book: what went in less what was cut. */
export function netWords(s: DayStats | undefined): number {
  return s ? s.added - s.removed : 0
}

/** Whether the writer worked on the book that day: wrote words of their own, or cut some. */
export function workedOn(s: DayStats | undefined): boolean {
  return ownWords(s) > 0 || (s?.removed ?? 0) > 0
}

/** Today's date as YYYY-MM-DD in local time. */
export function localDay(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

function sortKey(n: BinderNode, order: string[]): number {
  const i = order.indexOf(basename(n.path))
  if (i >= 0) return i
  const o = splitName(basename(n.path)).order
  return o ?? 10_000
}

/** A snapshot's file name: its time, whether Shiro took it on its own, and its name. */
function snapshotFile(at: string, name?: string, auto?: boolean): string {
  const safe = name ? ` ${name.replace(/[\\/:*?"<>|]/g, ' ')}` : ''
  return `${at.replace(/[:.]/g, '-')}${auto ? ' [auto]' : ''}${safe}.md`
}

/**
 * A text with no front matter as the file a snapshot keeps. `readSnapshot` reads a snapshot as a
 * file, so a text that opens like front matter (a rule, lines with a colon, a rule) would lose
 * those lines: it gets an empty front matter of its own, and comes back whole.
 */
function bodyAsFile(body: string): string {
  return parseFile(body).body === body ? body : `---\n{}\n---\n\n${body}`
}

function snapshotKey(id: string): string {
  return encodeURIComponent(id)
}

function recoveryPath(id: string): string {
  return join(META_DIR, 'cache', 'recovery', `${encodeURIComponent(id)}.md`)
}

/** A Carnet's `project.json`: none of a book's settings, only what a Carnet uses. */
function carnetProject(
  title: string,
  language: ProjectFile['language'],
  extensions: ExtensionId[] = [],
): ProjectFile {
  return {
    id: newId(),
    kind: 'carnet',
    title,
    extensions,
    language,
    spelling: defaultSpelling(language),
    schema: CARNET_SCHEMA,
    createdAt: new Date().toISOString(),
  }
}

/** An empty binder folder, for what a Carnet does not have (its manuscript, its notes). */
function emptyFolder(path: string, into: { nodes: Map<string, BinderNode> }): BinderNode {
  const node: BinderNode = {
    id: path,
    kind: 'folder',
    title: path,
    path,
    words: 0,
    meta: {},
    children: [],
  }
  into.nodes.set(node.id, node)
  return node
}

/**
 * What a folder with no `project.json` most likely is, for code that cannot ask the writer (the
 * CLI, `shiro mcp`): a Carnet when it is an Obsidian vault or has no `Manuscript/`, else a book.
 */
export async function kindForFolder(fs: VaultFs): Promise<'book' | 'carnet'> {
  if (await fs.exists(join(META_DIR, 'project.json')).catch(() => false)) {
    const p = await readJson<{ kind?: unknown } | null>(fs, join(META_DIR, 'project.json'), null)
    return p && typeof p === 'object' && p.kind === 'carnet' ? 'carnet' : 'book'
  }
  if (await fs.exists('.obsidian').catch(() => false)) return 'carnet'
  return (await fs.exists('Manuscript').catch(() => false)) ? 'book' : 'carnet'
}
