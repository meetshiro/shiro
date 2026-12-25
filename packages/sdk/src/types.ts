/** What plugins can read and send; the same shapes on desktop, web and phone. */
export interface ProjectInfo {
  id: string
  title: string
  type: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  words: number
  scenes: number
  /** The book's genre, when it has one (`romance`). */
  genre?: string
  /** The book's plotlines, the lanes its scenes run in. */
  plotlines?: { name: string; color: string }[]
  /** The setup the book was made with, from its genre template (docs/templates, "Beat cards"). */
  setup?: SetupInfo
}

/** What a book keeps of its setup: the answers, the reader's contract and the tropes picked. */
export interface SetupInfo {
  /** The book template's id (`romance`). */
  template: string
  answers: Record<string, string>
  /** The scenes readers of the genre count on, by slot, and where in the book (0-100) they fall. */
  promises: { slot: string; name: string; at: number }[]
  /** The tropes picked, with what readers expect of each and the cards (slots) it added. */
  tropes: {
    id: string
    name: string
    description?: string
    expect?: string
    fresh?: string
    cards: { slot: string; name: string; at: number; promise: boolean }[]
  }[]
}

/** One scene of the manuscript in reading order, with its chapter. */
export interface OutlineRow {
  id: string
  title: string
  chapter: string
  chapterId: string
  /** Position in the book, from 1. */
  n: number
  words: number
  synopsis?: string
  status?: string
  pov?: string
  locked: boolean
  /** What a book template set it up as (`beat.first-kiss`), when it did. */
  slot?: string
  /** The plotlines it runs in. */
  plotlines?: string[]
  /** Its scene fields' values, by key (`tension: 4`): those the book declares. */
  values?: Record<string, unknown>
}

export interface Scene {
  id: string
  title: string
  /** Markdown, as stored in the vault. */
  body: string
  meta: Record<string, unknown>
}

/** A change the plugin suggests; it waits for the writer in the Shiro panel, never applied. */
export interface Suggestion {
  scene: string
  find: string
  replace: string
  note?: string
}

export interface FetchAnswer {
  status: number
  headers: Record<string, string>
  body: string
}

export interface ExportResult {
  /** The file's text, or its bytes. */
  data: string | Uint8Array
}

/** A World entry as of the open scene's book (plugins spec section 6.2). */
export interface WorldEntryInfo {
  id: string
  name: string
  kind: string
  aliases: string[]
  fields: Record<string, unknown>
  notes: string
}

/** A comment thread; Shiro's private comments are never shown to plugins. */
export interface CommentInfo {
  id: string
  scene: string
  quote: string
  text: string
  author: string
  resolved: boolean
  replies: { author: string; text: string }[]
  /** Set when the comment is also a task on the Worklist. */
  task?: { pass?: string; due?: string }
}

/** Where the writer is. */
export interface FocusInfo {
  view: 'write' | 'board' | 'world' | 'publish' | 'none'
  scene?: string
  selection?: string
  /** The text right before the caret, in Write. */
  cursor?: string
  /** Write's posture: drafting, revising in a pass, or reading through. */
  mode?: 'draft' | 'revise' | 'read'
  /** The active revision pass, if any. */
  pass?: { id: string; name: string; color: string } | null
}

/** Where a scene is in one revision pass. */
export interface ScenePassInfo {
  step: 'todo' | 'doing' | 'done' | 'skip'
  /** Checklist items ticked, by index from 0. */
  checks: number[]
}

/** The project's revision passes and where every scene is in them. */
export interface PassesInfo {
  active: string | null
  passes: {
    id: string
    name: string
    color: string
    state: 'todo' | 'active' | 'paused' | 'done'
    checklist: string[]
    progress: { total: number; todo: number; doing: number; done: number; skip: number }
    /** The scenes the pass covers, in book order. */
    scenes: string[]
  }[]
  /** In book order; scenes the writer hid from plugins are left out. */
  scenes: { id: string; title: string; passes: Record<string, ScenePassInfo> }[]
}

/** A task on the writer's Worklist: a comment with a pass and a due day. */
export interface TaskDraft extends CommentDraft {
  /** A pass id. */
  pass?: string
  /** YYYY-MM-DD. */
  due?: string
}

/** New text after a passage; it waits for the writer like any insertion. */
export interface InsertSuggestion {
  scene: string
  /** The exact text it goes after; empty for the end of the scene. */
  after: string
  text: string
}

export interface FieldsSuggestion {
  scene: string
  values: Partial<Record<'synopsis' | 'pov' | 'location' | 'time' | 'cast' | 'beats', unknown>>
}

export interface WorldChange {
  entry: string
  kind?: string
  field: string
  value: string
  /** The sentence it comes from. */
  quote: string
  scene: string
}

export interface CommentDraft {
  scene: string
  /** The exact passage, or empty for the whole scene. */
  quote: string
  text: string
}

export type AiKind = 'write' | 'rewrite' | 'analyze' | 'chat'

export interface AiRequest {
  /** Which of the writer's models runs it; plugins never choose a model. */
  kind?: AiKind
  prompt: string
  system?: string
  /** JSON Schema: the answer comes back as parsed JSON. */
  schema?: Record<string, unknown>
  temperature?: number
}

export interface ImageRequest {
  prompt: string
  aspect?: '3:4' | '1:1' | '4:3' | '16:9'
}

export interface VideoRequest {
  /** An image a plugin made, by its url. */
  image: string
  seconds?: 5 | 10
  aspect?: '16:9' | '9:16' | '1:1'
}

/** An image or a clip, as a URL the plugin's panels can show. */
export interface MediaResult {
  url: string
  mime: string
}

export interface ImportFile {
  name: string
  text: string
}

/** What an importer found; Shiro proposes it, scene by scene and entry by entry. */
export interface ImportResult {
  scenes: { title: string; body: string; chapter?: string; synopsis?: string }[]
  entries?: { kind: string; name: string; fields?: Record<string, string>; notes?: string }[]
}

export interface AnalyzerComment {
  scene: string
  quote: string
  note: string
  kind?: string
}

export type PluginEvent =
  /** The editor saved a scene: `{ scene }`, the scene it saved, only from the editor. */
  | 'scene-saved'
  | 'scene-opened'
  | 'selection'
  /** Write's posture changed: `{ mode }`. */
  | 'mode-changed'
  /** A pass started, paused or finished: `{ pass }` (null when none is active). */
  | 'pass-changed'
  /**
   * Scenes changed, from any source (docs/analysis section 20.3): `{ scenes, origin, text }`.
   * Scenes hidden from Shiro are left out.
   */
  | 'scene-changed'
  /** World or Research entries changed: `{ entries, origin }`, without hidden entries. */
  | 'entry-changed'
  /** Story data changed, by anyone: `{ facts, fields, marks }`, counts of what changed. */
  | 'data-changed'
  /** Checks found or cleared findings: `{ added, removed }`, by finding id. */
  | 'findings-changed'
  /** An analyzer finished a job: `{ analyzer, scope, written }`. */
  | 'analysis-done'

export const PLUGIN_EVENTS: readonly PluginEvent[] = [
  'scene-saved',
  'scene-opened',
  'selection',
  'mode-changed',
  'pass-changed',
  'scene-changed',
  'entry-changed',
  'data-changed',
  'findings-changed',
  'analysis-done',
]

/** A front-matter value a plugin writes directly, in a field its manifest declares. */
export interface FieldChange {
  scene: string
  field: string
  /** `null` removes the field. */
  value: unknown
}

/** An empty scene a plugin adds, with only its synopsis and the fields it declares. */
export interface NewScene {
  /** The scene it comes after, in its chapter; empty for the start of the book. */
  after: string
  title: string
  synopsis?: string
  fields?: Record<string, unknown>
}

/**
 * The book laid out by a book structure (docs/structures): the book's own, or the one a check is
 * showing, with the beats the check found.
 */
export interface StructureView {
  structure: {
    id: string
    name: string
    by?: string
    parts: { name: string; to: number }[]
    beats: { name: string; at: number; text: string }[]
  }
  /** A check is showing: nothing here is saved, and the tags are the check's. */
  check: {
    notes: Record<string, string>
    /** A few sentences on how the draft fits. */
    summary: string
    /** The structure checked is the book's own. */
    own: boolean
  } | null
  /** Shares are measured against the target length, else against the words written. */
  target: number | null
  written: number
  /** Where beats land against their aims on average (0.72 is early); null with too few. */
  ratio: number | null
  /** The length the book heads for, rounded to the thousand; needs a target. */
  projected: number | null
  /** Every scene, in manuscript order. */
  scenes: { id: string; title: string; words: number; chapter: string }[]
  beats: {
    name: string
    aim: number
    /** The scene that carries it, or null for an empty beat. */
    scene: string | null
    /** Where that scene starts, as a share of the book. */
    lands: number | null
    /** An empty beat due after the written part. */
    future: boolean
  }[]
  parts: {
    name: string
    /** How much of the book it should hold, and how much of what is written it holds. */
    aim: number
    share: number
    items: ({ beat: string } | { scene: string })[]
  }[]
}

/** One entry of a `board` column: a card, or a divider between cards. */
export type BoardItem =
  | {
      kind: 'card'
      id: string
      title: string
      detail?: string
      /** A scene id: choosing the card opens the scene. */
      scene?: string
    }
  | {
      kind: 'divider'
      id: string
      title: string
      detail?: string
      /** Drawn dashed: something that is not there yet. */
      empty?: boolean
      /** The writer can drop it onto a card. */
      draggable?: boolean
      actions?: { title: string; action: string }[]
    }

/** Shiro's components for a plugin's panel (plugins spec section 7.1), as plain data. */
export type UiNode =
  | { type: 'stack'; children: UiNode[]; gap?: 'small' | 'medium' }
  | { type: 'list'; items: UiNode[]; empty?: UiNode }
  | {
      type: 'item'
      title: string
      subtitle?: string
      detail?: string
      actions?: UiNode[]
      /** An action id, run when the item is chosen. */
      action?: string
    }
  | { type: 'detail'; markdown: string }
  | { type: 'heading'; text: string }
  | { type: 'text'; text: string; tone?: 'muted' | 'danger' }
  | {
      type: 'form'
      fields: {
        id: string
        type: 'text' | 'longtext' | 'choice' | 'toggle' | 'number' | 'entry' | 'scene'
        label: string
        options?: string[]
        value?: unknown
      }[]
      submit: { title: string; action: string }
    }
  | { type: 'button'; title: string; action: string; primary?: boolean }
  | { type: 'action'; title: string; action: string }
  | { type: 'tabs'; tabs: { id: string; title: string; children: UiNode[] }[] }
  | { type: 'image'; url: string; alt: string }
  | { type: 'video'; url: string; alt: string }
  | { type: 'progress'; value: number; label?: string }
  | { type: 'empty'; title: string; text?: string }
  | { type: 'chart'; kind: 'bar' | 'line'; label: string; points: { x: string; y: number }[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | {
      type: 'board'
      /** Above the columns: a line of text, buttons. */
      header?: UiNode[]
      columns: { id: string; title: string; detail?: string; items: BoardItem[] }[]
      /** Run with `{ item, onto }` when the writer drops a draggable divider onto a card. */
      drop?: string
    }

/**
 * Paragraphs a checker reads as the writer types (plugins spec section 6.5). Text Shiro never
 * checks (links, notes, CriticMarkup, citations) is blanked with spaces, so offsets still match.
 */
export interface CheckRequest {
  /** The project's language: the rules to run. */
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /**
   * The project's spelling, a BCP 47 tag (`en-GB`, `fr-CA`), for rules that follow a region:
   * Quebec French puts no space before ; ! and ?. Absent from older hosts: read it as the
   * language's first variant.
   */
  spelling?: string
  /** The writer's interface language: the language of the messages. */
  locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  paragraphs: string[]
}

/** A problem a checker found, underlined in the text until the writer acts on it. */
export interface CheckIssue {
  /** Index in `paragraphs`. */
  paragraph: number
  /** UTF-16 offsets in that paragraph, `end` excluded. */
  start: number
  end: number
  /** One of the checker's rules, as declared in the manifest. */
  rule: string
  /** What is wrong here, in one sentence. */
  message: string
  /** Fixes offered as buttons, best first. */
  replacements?: string[]
}

// ---------------------------------------------------------------- story data (docs/analysis 20)

/** A scene as story data gives it to a plugin: never a hidden one. */
export interface StoryScene {
  id: string
  title: string
  book: string
  chapter: string | null
  /** Its place in reading order across the series, from 0. */
  index: number
  storyTime?: string
  fields: Record<string, unknown>
}

export interface StoryEntryInfo {
  id: string
  name: string
  kind: string
  aliases: string[]
}

/** A fact (docs/analysis 7): kept, found or derived. */
export interface StoryFact {
  subject: string
  type: string
  value: unknown
  from?: string
  until?: string
  scene?: string
  quote?: string
  stance?: string
  state: 'kept' | 'found'
  derived?: boolean
}

export interface StoryFinding {
  id: string
  check: string
  severity: 'error' | 'warning' | 'note'
  message: string
  passages: { scene: string; title?: string; quote?: string }[]
  subjects?: string[]
}

/** What a script check or template is given. `query` runs a query (section 9) on the same data. */
export interface StoryCheckContext {
  scenes: StoryScene[]
  entries: StoryEntryInfo[]
  facts: StoryFact[]
  /** Scenes and entries changed since its last run; empty on a first run. */
  changed: { scenes: string[]; entries: string[] }
  /** A template's parameters, as the writer filled them in. */
  params: Record<string, unknown>
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  query(q: string | object): Promise<StoryQueryResult>
}

/** What a script check returns: findings on passages of the scenes it was given. */
export interface StoryCheckFinding {
  /** Stable, so a dismissal holds: what the finding is about. */
  key: string
  message: string
  passages: { scene: string; quote?: string }[]
  subjects?: string[]
  severity?: 'error' | 'warning' | 'note'
}

export interface StoryQueryResult {
  items: { id: string; source: string; label: string; value?: unknown }[]
  count: number
}

/** A date read by a calendar engine: minutes from its own origin. */
export interface EngineDate {
  minutes: number
  /** Whether a time of day was given. */
  timed?: boolean
}

/** A calendar engine (docs/analysis 18.1, 20.2): dates no rules can express. */
export interface CalendarEngine {
  /** Reads a story time; null when it is not a date of this calendar. */
  parse(text: string): EngineDate | null
  /** Writes minutes as a date. */
  format(minutes: number): string
  /** Optional moons: each one's phase, 0 new to 0.5 full, at a minute. */
  moons?(minutes: number): { name: string; phase: number }[]
}

/** A reading a plugin adds: it waits for the writer as a proposal (section 5.1). */
export interface ReadingDraft {
  scope: string
  key: string
  value: unknown
  subject?: string
  quote?: string
  from?: string
  until?: string
}
