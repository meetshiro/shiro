import type {
  BookFormat,
  LibraryKind,
  LibraryResult,
  CompileSettings,
  FontSource,
  ProjectType,
  Rhythm,
  SeriesMember,
  Spelling,
  VaultFs,
} from '@shiro/core'
import type { Book } from '../agent/book'
import type { Op } from '../agent/changes'
import type { BetaReads } from '../agent/beta-tools'
import type { ScriptProjects } from '../agent/adapt-tools'
import type { Focus } from '../agent/context'
import type { GuardSettings } from '../agent/guards'
import type { Skill } from '../agent/skills'
import type { ToolCtx } from '../agent/tools'
import type { LiveEdit } from '../agent/live'
import type { ImportedFile } from '../files'

/**
 * What a host gives Shiro's MCP server (spec docs/agents/mcp.md). One server definition serves
 * the CLI on any Markdown folder, the desktop app's local server and Shiro Cloud: each host sets
 * the members it can, and a tool whose member is missing is not offered.
 */
export interface McpHost {
  /** Shown in provenance and proposals: "Claude", "ChatGPT", "Cursor". */
  client: string
  /** The connected client's own id, kept on its proposals beside the name it gives itself. */
  clientId?: string
  /** Where the agent works: a cloud agent's actions are applied by Shiro Cloud. */
  surface?: 'local' | 'cloud'
  /**
   * Signs the actions of a proposal this host makes, so the host that applies them can tell they
   * are its own (`Proposal.seal`). Shiro Cloud sets it: there the proposal's file is shared, and
   * a member could write one by hand.
   */
  sealActions?: (proposal: string, actions: Op[]) => string
  /**
   * The agent only suggests (docs/agents/mcp.md principle 2): it is not offered the tools that
   * change the book, and makes every change with `suggest`, which leaves it as a proposal the
   * writer applies or rejects in Shiro. Set when the writer gave the agent the Suggests only
   * role, or when the writer's own role on a shared book only suggests (Shiro Cloud). Unset, the
   * agent edits as the writer would, History keeps every change, and it may still suggest one.
   */
  suggests?: boolean
  /** A token with the read scope only: the tools that change nothing, and no others. */
  readOnly?: boolean
  /**
   * The caller is the writer's own app or script (a device's session on Shiro Cloud), not an
   * agent: its calls are the writer's, so none waits for their yes (server.ts `WRITERS_YES`).
   */
  writersOwn?: boolean
  /** The project tools act on. */
  book(): Promise<Book>
  /** Projects this host can open, for hosts with more than one. */
  projects?(): Promise<{ id: string; title: string; type: string; words?: number }[]>
  open?(id: string): Promise<void>
  /**
   * Searches every project this host can open in one call (`project search`,
   * docs/search/projects.md section 5), as an agent sees them: what is hidden from Shiro stays
   * out. Never opens a book in the writer's editor.
   */
  searchProjects?(o: ProjectSearch): Promise<LibraryResult>
  create?(opts: {
    title: string
    type: ProjectType
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    spelling?: Spelling
    /** What the book is written as: prose by default, or a screenplay, a stage play, poetry. */
    format?: BookFormat
  }): Promise<string>
  /** The account's projects beyond the open one: duplicate, delete, restore (`project`). */
  lifecycle?: ProjectLifecycle
  /** Saves an exported file and says where it went (a path or a link); null when not saved. */
  saveExport?(name: string, data: Uint8Array, mime: string): Promise<string | null>
  /** Typst to PDF, where the host can run it (print PDF), with the style's fonts. */
  typstPdf?(
    source: string,
    files?: Record<string, Uint8Array>,
    fonts?: Uint8Array[],
  ): Promise<Uint8Array>
  /** The bundled font library's files, for export styles. */
  fonts?: FontSource
  /** The open book's series: its folder and books in reading order (box sets, bibles, links). */
  series?(): Promise<{
    name: string
    fs: VaultFs
    members: SeriesMember[]
    numbered?: boolean
    backMatter?: Partial<CompileSettings['back']>
  } | null>
  /** Starting, joining and ordering series (`series`): the desktop app's workspace. */
  seriesAdmin?: SeriesAdmin
  /** Called after a change, so an open app can reload. */
  changed?(): void
  /** Plays an edit in the app's open editor before it lands, as the agent writing it. */
  replay?(e: LiveEdit): Promise<void>
  /** The writer's account library (their own skills and those installed from the gallery). */
  skills?(): Promise<Skill[]>
  /** Saves a skill to the writer's library (`skill create` and `update`). */
  saveSkill?(skill: Skill): Promise<void>
  /** Removes one from the account library. */
  deleteSkill?(name: string): Promise<void>
  /**
   * `shiro plugin dev`: loads a plugin package into the app, replacing the same plugin, once the
   * writer said yes in Shiro's own dialog ({@link DevPluginAnswer}). Nothing outside answers it.
   */
  devPlugin?(pkg: unknown): Promise<DevPluginAnswer>
  /** The plugins in the app (`plugins`). */
  plugins?: PluginsHost
  /** The open book's beta reads on Shiro Cloud, where the writer is signed in to it. */
  betaReads?(): Promise<BetaReads>
  /** The writer's own inbox on Shiro Cloud: the inbox tool reads and files its Unsorted items. */
  personalInbox?(): Promise<VaultFs | null>
  /** The writer's other projects, for the adapt tool: opens and creates the linked script. */
  scripts?: ScriptProjects
  /** What the inbox tool writes as an item's source (the CLI says `cli`). */
  captureSource?: 'agent' | 'cli'
  /** Generates prose with the writer's Write model, for the write tool. */
  writeProse?(book: Book, instructions: string, before: string): Promise<string>
  /** Search by meaning with the app's index; without it, `meaning` ranks passages by words. */
  searchMeaning?: ToolCtx['searchMeaning']
  /** Variables the plugins on in this project provide, for `read what: plugin`. */
  pluginVariables?: ToolCtx['pluginVariables']
  /** The writer's guard settings and banned words; Shiro's defaults without them. */
  guards?(): Promise<GuardSettings>
  /** Where the writer is in the app: the scene, the selection, the view (`project focus`). */
  focus?(): Promise<Focus | null>
  /**
   * Where the writer is in Shiro whichever book they have open, for a host whose agent works on
   * one book of several while the writer may have another open (Shiro Cloud, from the place their
   * apps share). Null when no app of theirs has a book open.
   */
  whereWriter?(): Promise<WriterPlace | null>
  /**
   * A line for the agent to read with a tool's result, when the host has something it should know
   * now: the writer has another book open than the one it works on. Each host says how often.
   */
  notice?(): Promise<string | null>
  /** Reaches a link an agent gives, to bring a file into the project. */
  fetch?: typeof fetch
  /** Download links for the project's files, and upload links the writer drops a file on. */
  links?: FileLinks
  /** The writer's plan, storage, credits, and tool calls used and left (`account`). */
  account?(): Promise<Record<string, unknown>>
  /** Stores an agent's report for Shiro's team (`feedback`); returns its id. */
  feedback?(report: FeedbackReport): Promise<string>
  /** Who shares the open book, on Shiro Cloud (`members`). */
  members?: Members
  /** The writer's pen names and author pages (`pen_names`). */
  penNames?: PenNames
  /**
   * How the writer counts their writing (`rhythm`, docs/goals): daily or weekly, writing days,
   * sessions a week, a minimum, forgiving a slip, breaks. The writer's, for every book.
   */
  rhythm?: RhythmHost
  /** The reader list from author pages and readers' questions (`readers`). */
  readers?: Readers
  /** Emails an EPUB to the writer's Kindle address; returns the address. */
  kindle?(name: string, epub: Uint8Array): Promise<string>
  /** Shiro Cloud's automatic history of a scene (`snapshots versions`). */
  versions?: SceneVersions
  /**
   * Applying and rejecting proposals for the writer from Shiro's view inside the client (MCP Apps,
   * docs/agents/mcp.md section 8.1). Set only for a client that keeps these calls to its views,
   * out of its model's reach, such as Claude: the writer's click is the yes, as in Shiro's panel.
   */
  review?: ProposalReview
}

/** Where the writer is in Shiro: the book they have open, its lens, and the scene or page in it. */
export interface WriterPlace {
  project: { id: string; title: string }
  /** The lens open: board, write, world, research, publish; absent when the app does not say. */
  lens?: string
  /** The scene (or note) open in Write, by id. */
  scene?: string
  /** The World or Research page open: `entry:<id>`, `board:<id>`, `folder:<key>`, `view:<name>`, `home`. */
  page?: string
  /** No key or click for a while, or the window hidden: the book is still open. */
  away?: boolean
}

export interface ProjectSearch {
  query: string
  mode?: 'text' | 'meaning'
  /** Project ids; every project when absent. */
  projects?: string[]
  kind?: LibraryKind
  /** Hits per project. */
  limit?: number
}

export interface ProposalReview {
  apply(
    id: string,
    op?: number,
  ): Promise<{ applied: number; stale: number; refused: string[]; skipped?: string }>
  reject(id: string, op?: number): Promise<void>
  /**
   * The view's ticket (views/tools.ts): handed to Shiro's view in the `_meta` of the overview and
   * review results, which the client gives the view and never the model, and asked back by the
   * Apply and Reject buttons. A host that serves each request on a fresh server (Shiro Cloud)
   * signs it, so it holds across requests; without these, one ticket per host is kept in memory.
   */
  ticket?(): string
  /** Whether a ticket is one this host gave. */
  takes?(ticket: string): boolean
}

export interface ProjectLifecycle {
  /** Tells the account the open project's new title (the project file already has it). */
  renamed?(id: string, title: string): Promise<void>
  duplicate?(id: string, title?: string): Promise<string>
  /** To Recently deleted, where it waits 30 days. */
  remove?(id: string): Promise<void>
  deleted?(): Promise<{ id: string; title: string; deletedAt: string }[]>
  restore?(id: string): Promise<void>
  /** The id of the open project. */
  current?(): Promise<string | null>
}

export interface FileLinks {
  /** A link to download a file of the open project, by its path in the project. */
  link(path: string): Promise<{ url: string; expiresAt: string }>
  /** A page where the writer drops a file from their device; the file comes in by its id. */
  upload(): Promise<{ id: string; url: string; expiresAt: string }>
  /** The file dropped on an upload link, once; null while none was dropped. */
  take(id: string): Promise<ImportedFile | null>
}

export const FEEDBACK_KINDS = ['missing_tool', 'bug', 'confusing', 'wrong_result'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

export interface FeedbackReport {
  kind: FeedbackKind
  message: string
  tool?: string
  client: string
}

export type MemberRole = 'viewer' | 'commenter' | 'editor' | 'coauthor'
export const MEMBER_ROLES: readonly MemberRole[] = ['viewer', 'commenter', 'editor', 'coauthor']

export interface Members {
  list(): Promise<Record<string, unknown>>
  invite(o: {
    email: string
    role: MemberRole
    chapters?: string[]
  }): Promise<Record<string, unknown>>
  /** A member's role, or a pending invite's. */
  role(id: string, role: MemberRole, chapters?: string[]): Promise<Record<string, unknown>>
  /** Revokes a pending invite. */
  revoke(inviteId: string): Promise<void>
  remove(memberId: string): Promise<void>
}

export interface PenNames {
  list(): Promise<Record<string, unknown>[]>
  create(fields: Record<string, unknown>): Promise<Record<string, unknown>>
  update(id: string, fields: Record<string, unknown>): Promise<Record<string, unknown>>
  remove(id: string): Promise<void>
  /** The pen name's author page, published or not. */
  page(id: string): Promise<Record<string, unknown> | null>
  /** Saves and publishes the author page. */
  publishPage(id: string, page: Record<string, unknown>): Promise<Record<string, unknown>>
  takeDown(id: string): Promise<void>
}

export interface RhythmHost {
  get(): Promise<Rhythm>
  /** Changes what is given and returns the rhythm as it now is. */
  set(patch: Partial<Rhythm>): Promise<Rhythm>
}

export interface Readers {
  list(penName?: string): Promise<Record<string, unknown>[]>
  questions(): Promise<Record<string, unknown>[]>
  /** Saves a draft answer the writer sends from Shiro. */
  answer(questionId: string, text: string): Promise<Record<string, unknown>>
  remove(readerId: string): Promise<void>
}

export interface SceneVersions {
  list(scene: string): Promise<{ id: string; at: string; words?: number; by?: string }[]>
  text(scene: string, version: string): Promise<string>
}

/**
 * What became of a plugin sent from outside Shiro (`POST /plugins/dev`). The writer installs it
 * in Shiro's own dialog, which names it and lists what it asks for; until then nothing of it runs.
 * - `loaded`: installed (the writer said yes, now or earlier in this session for the same client
 *   and the same permissions);
 * - `waiting`: the dialog is open and the writer has not answered yet;
 * - `cancelled`: the writer said no, and nothing was installed;
 * - `busy`: Shiro is already asking the writer about another plugin.
 */
export type DevPluginAnswer = {
  status: 'loaded' | 'waiting' | 'cancelled' | 'busy'
  name: string
}

export interface PluginsHost {
  list(): Promise<
    {
      id: string
      name: string
      on: boolean
      /** It asks for `media` (it makes pictures or clips with AI): no agent runs its commands. */
      media?: boolean
      commands: { id: string; title: string }[]
    }[]
  >
  /** On or off in the open project. */
  set(id: string, on: boolean): Promise<void>
  /**
   * Runs one of a plugin's commands; returns what it said. It refuses every command of a plugin
   * that asks for `media` ({@link pluginMediaRefusal}): no agent causes image or video generation.
   */
  run(id: string, command: string): Promise<string>
}

/** Why an agent cannot run a command of a plugin that asks for `media`. */
export const pluginMediaRefusal = (plugin: string) =>
  `${plugin} can make images or video with AI, so an agent cannot run its commands. The writer can run them in Shiro, from the command palette.`

export interface SeriesAdmin {
  /** The series the open book is in, with its books in order; null when none. */
  get(): Promise<Record<string, unknown> | null>
  /** Starts a series with the open book as its first. */
  create(name: string): Promise<Record<string, unknown>>
  /** Puts the open book into a series of the workspace. */
  join(series: string): Promise<Record<string, unknown>>
  /** Adds another project of the workspace to the open book's series. */
  add(project: string): Promise<Record<string, unknown>>
  /** The books in reading order, by project id. */
  order(projects: string[]): Promise<Record<string, unknown>>
  /** Name, numbering, genre, pen name of the series. */
  set(fields: Record<string, unknown>): Promise<Record<string, unknown>>
}
