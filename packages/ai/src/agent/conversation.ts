import { newId, type VaultFs } from '@shiro/core'
import type { ModelRef } from '../providers'
import type { Attachment } from './attachments'
import type { Usage } from '../types'
import type { ChangeSet } from './changes'
import type { Focus, SeesItem } from './context'
import type { ChatAction, IdeaKind } from './quick'

/**
 * Conversations are kept per project in `.shiro/conversations/<id>.json`, with their title,
 * compaction summaries and full text. Old conversations reach the model only through search.
 */

export type Card =
  | { kind: 'ideas'; items: { title: string; text: string; kind?: IdeaKind }[] }
  | {
      kind: 'ask'
      question: string
      options: string[]
      answer?: string
      confirm?: { tool: string; input: unknown }
    }
  | { kind: 'fallback'; text: string }
  | {
      kind: 'action'
      action: ChatAction
      instruction: string
      done?: boolean
      /** An Analyze action the chat ran itself: what it left, which opens it (AI spec 5.5). */
      result?: { to: 'comments' | 'fields' | 'world' | 'report'; n: number; scene?: string }
    }
  | { kind: 'summary'; text: string }
  /** An MCP Apps page a connector's tool sent: shown inline, sandboxed (plugins spec 8). */
  | {
      kind: 'app'
      connector: string
      source: string
      uri: string
      tool: string
      input: unknown
      result: { text: string; structured?: unknown }
    }

/**
 * A start card (docs/ai, "Guided starts"): a job begun from a button, with the inputs it needs.
 * The card waits on a new conversation until the writer sends it; the message it sends keeps it.
 */
export interface StartRecord {
  /** `outline`, or `skill:<name>` for a writer's skill that declares inputs. */
  id: string
  /** Each input's value: its text, or the options picked. */
  values: Record<string, string | string[]>
}

/** A passage the writer quoted from their text: the selection when they chose Ask Shiro. */
export interface Quote {
  text: string
  /** The scene it comes from. */
  scene?: string
  /** That scene's title, as the writer saw it. */
  label?: string
  /** The words come from one of Shiro's own replies in this conversation, not from the book. */
  reply?: true
}

/** The quoted passages as words for the model, ahead of the writer's message. */
export function quotedText(quotes: Quote[] | undefined): string {
  return (quotes ?? [])
    .filter((q) => q.text.trim())
    .map((q) =>
      q.reply
        ? `The writer quotes this from one of your replies above:\n<<<\n${q.text.trim()}\n>>>`
        : `The writer quotes this passage${q.label ? ` from "${q.label}"` : ''}${q.scene ? ` (id ${q.scene})` : ''}:\n<<<\n${q.text.trim()}\n>>>`,
    )
    .join('\n\n')
}

/**
 * A voice message's recording. The sound itself stays on the device that recorded it, under
 * `id`: the conversation keeps only its words (the turn's `text`), its length and the shape of
 * its sound, so the message draws the same on a device that cannot play it.
 */
export interface VoiceNote {
  id: string
  seconds: number
  /** How loud it was along its length, 0 to 1, for the waveform. */
  peaks: number[]
}

/**
 * A message the writer sent while a reply was still being written. It is read at the reply's next
 * step (between two tool calls), so Shiro changes course without dropping its work.
 */
export interface Incoming {
  text: string
  files?: Attachment[]
  quotes?: Quote[]
  /** The writer said it aloud (dictated, or a voice message). */
  spoken?: boolean
  voice?: VoiceNote
}

export type Turn =
  | {
      type: 'user'
      id: string
      text: string
      at: string
      sees: SeesItem[]
      focusText?: string
      /** The view the writer asked from, when Shiro could see it: ideas offer what fits there. */
      view?: Focus['view']
      /** Who wrote it, in a project with several writers. */
      author?: string
      /** Files the writer added to the message, saved in the project (attachments.ts). */
      files?: Attachment[]
      /** Passages the writer quoted from the text with Ask Shiro, sent ahead of their words. */
      quotes?: Quote[]
      /**
       * The writer said the message aloud: dictated into the box, or sent as a voice message.
       * `text` holds its words, and Shiro's reply to it is read aloud.
       */
      spoken?: true
      /** A voice message's recording, when it was sent as one. */
      voice?: VoiceNote
      /** Sent from a start card: the message shows as the card, read-only. */
      start?: StartRecord
    }
  | {
      type: 'divider'
      id: string
      label: string
      /** A With AI stage's name, cutting the setting up's chat like the rail (not a view). */
      stage?: true
    }
  | {
      type: 'assistant'
      id: string
      text: string
      at: string
      receipts: string[]
      changes?: ChangeSet
      cards: Card[]
      model: string
      usage?: Usage
      error?: string
      /**
       * Why Shiro Cloud stopped the call, when it did: the card that asks the writer says more.
       * `light` (the lighter model, retired) is on older replies only.
       */
      stopped?: 'plan' | 'credits' | 'paused' | 'light'
      /**
       * The writer cut this reply short, with Stop or by sending their next message over it. What
       * it had written and changed stays; it is not a failure.
       */
      interrupted?: true
      /** Skills Shiro loaded itself this turn. */
      loaded?: string[]
      /** A Max request becomes a task, run from this turn (AI System section 7). */
      task?: Task
    }

export type TaskItemState = 'todo' | 'doing' | 'done' | 'skipped' | 'undone'

/** What a checklist item left: its recap and change sets (each starts with a snapshot). */
export interface Checkpoint {
  at: string
  recap: string
  /** What the item returned in words (a list, findings, options), when it is not the recap. */
  result?: string
  /** What the item was meant to leave and did not, when its tick was taken all the same. */
  short?: string[]
  /** Words Shiro wrote or changed in this item. */
  words: number
  /** Guard findings left on its change sets. */
  flags: number
}

export interface TaskItem {
  id: string
  text: string
  state: TaskItemState
  /** The item's change sets: its own, then one per sub-agent that edited. */
  changes: ChangeSet[]
  receipts: string[]
  checkpoint?: Checkpoint
  /** The phase of a long task it belongs to: Outline, Draft, Revision. */
  phase?: string
  /** The task waits for the writer once this item is done, before it goes on. */
  gate?: boolean
  /** It depends on no other open item: such items run side by side. */
  parallel?: boolean
  /** What must be there for the tick to count: scenes with their text, about so many words. */
  check?: { scenes?: string[]; words?: number }
  /** Tokens this item used, for the estimate of what is left. */
  usage?: Usage
  /** Fresh starts the item took after running out of steps. */
  passes?: number
  /** Ticks refused because its check was not met. */
  refused?: number
}

export type TaskState = 'waiting' | 'running' | 'paused' | 'stopped' | 'done' | 'failed'

export interface Task {
  id: string
  goal: string
  approach: string
  items: TaskItem[]
  skills: string[]
  /** What the task will not touch: locked scenes and anything the plan leaves out. */
  untouched: string[]
  /** Chapters the plan edits; more than one, or a deletion, needs the writer's OK. */
  chapters: string[]
  deletes: boolean
  needsOk: boolean
  model: string
  estimate: {
    inputTokens: number
    outputTokens: number
    minutes: number
    cost: number | null
    /** Worked out again from what the items done so far used. */
    revised?: boolean
  }
  state: TaskState
  usage: Usage
  /** Dollars on the writer's key, credits on Shiro Cloud, null for local models. */
  cost: number | null
  costUnit: 'usd' | 'credits' | null
  /**
   * Why the task paused, when Shiro paused it rather than the writer: Shiro Cloud asks (credits,
   * plan), Shiro asks (question), a gate of the plan was reached (the writer looks, then resumes),
   * the spending limit was reached (resuming raises it), or an item ran out of steps (stuck).
   */
  waitingFor?: 'credits' | 'plan' | 'question' | 'gate' | 'limit' | 'stuck'
  /** A question from the ask tool or a confirm-class action; the answer resumes the task. */
  question?: {
    text: string
    options: string[]
    confirm?: { tool: string; input: unknown }
    /** The item that ran out of steps: the options are keep going, skip it, stop. */
    stuck?: string
  }
  /** The item whose gate the task waits at. */
  gate?: string
  /**
   * What later items must know and cannot read back from the book: decisions, where the story
   * stands, promises to keep. Every item reads it and adds to it.
   */
  ledger?: string
  /**
   * The task pauses when its cost reaches this, in `costUnit`: three times the estimate unless the
   * writer set their own (`limitOwn`). Null: no limit (local models cost nothing).
   */
  limit?: number | null
  limitOwn?: boolean
  /** Answers and approvals given while the task ran. */
  answers: { question: string; answer: string }[]
  approved: { tool: string; input: unknown }[]
  /** The final review, once every item is done. */
  review?: string
  /** The writer pressed Keep all in the Review view. */
  kept?: boolean
  error?: string
  startedAt?: string
  endedAt?: string
}

export interface Conversation {
  id: string
  title: string
  /** The writer named it: Shiro never retitles it. */
  named?: boolean
  /** One line on what the chat is about, written by the titles model (docs/new-chat). */
  description?: string
  /** How many messages from the writer the description had read when it was written. */
  describedAt?: number
  mode: 'manual' | 'auto' | 'max'
  /** This conversation's model; null follows the Chat default. */
  model: ModelRef | null
  /**
   * Set when picking Max moved the conversation to a model that can run it: the model it had
   * before, put back when the writer leaves Max.
   */
  beforeMax?: { model: ModelRef | null }
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  skills: string[]
  pinned: {
    kind: 'scene' | 'chapter' | 'entry' | 'note' | 'comment'
    id: string
    label: string
    /** A pinned comment carries its thread, as the writer saw it. */
    text?: string
  }[]
  /** World entries the writer left out of this conversation, from the context inspector. */
  excluded?: string[]
  /**
   * `comment`: a thread with Shiro on a comment (AI spec section 5.4), kept out of the
   * conversation list. `setup`: With AI's own, where Shiro says each stage while it sets a book
   * up; With AI talks through comments, so it stays out of the list too. Absent means a chat.
   */
  kind?: 'chat' | 'comment' | 'setup'
  comment?: { id: string; doc: string; quote: string }
  /** The writer removed the view from the Sees line. */
  viewOff?: boolean
  /** A start card waiting to be sent, first in an empty conversation (docs/ai, "Guided starts"). */
  start?: StartRecord
  turns: Turn[]
  /** Turns before this index were compacted into the last summary card. */
  compactedAt?: number
  /** What the last rewind removed, for /redo. */
  redo?: Turn[]
  createdAt: string
  updatedAt: string
}

export function newConversation(mode: Conversation['mode'] = 'manual'): Conversation {
  const now = new Date().toISOString()
  return {
    id: newId(),
    title: '',
    mode,
    model: null,
    skills: [],
    pinned: [],
    turns: [],
    createdAt: now,
    updatedAt: now,
  }
}

const DIR = '.shiro/conversations'

export async function listConversations(fs: VaultFs): Promise<Conversation[]> {
  if (!(await fs.exists(DIR))) return []
  const out: Conversation[] = []
  for (const f of await fs.list(DIR)) {
    if (f.kind !== 'file' || !f.name.endsWith('.json')) continue
    try {
      out.push(JSON.parse(await fs.read(`${DIR}/${f.name}`)) as Conversation)
    } catch {
      // A damaged file is skipped, not fatal.
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

/** `touch: false` keeps the date, for a change that is not new activity (a description). */
export async function saveConversation(
  fs: VaultFs,
  c: Conversation,
  opts: { touch?: boolean } = {},
) {
  if (!c.turns.length) return
  if (opts.touch !== false) c.updatedAt = new Date().toISOString()
  await fs.mkdir(DIR)
  await fs.write(`${DIR}/${c.id}.json`, JSON.stringify(c))
}

export async function deleteConversation(fs: VaultFs, id: string) {
  const p = `${DIR}/${id}.json`
  if (await fs.exists(p)) await fs.remove(p)
}

// ---------------------------------------------------------------- status

/**
 * What the chat list says about a chat (docs/new-chat, section 10), read from what the chat
 * already stores. One at a time, in this order; a chat with none shows nothing.
 */
export type ChatStatus = 'running' | 'question' | 'review' | 'paused' | 'failed'

export function chatStatus(c: Pick<Conversation, 'turns'>): ChatStatus | null {
  let task: Task | undefined
  let last: Extract<Turn, { type: 'assistant' }> | undefined
  let proposed = false
  for (const t of c.turns) {
    if (t.type !== 'assistant') continue
    last = t
    if (t.task) task = t.task
    if (t.changes?.state === 'proposed') proposed = true
  }
  if (task?.state === 'running') return 'running'
  if (task?.state === 'paused' && (task.waitingFor === 'question' || task.waitingFor === 'stuck'))
    return 'question'
  const planWaits = task?.state === 'waiting' && task.needsOk
  if (proposed || planWaits || (task?.state === 'paused' && task.waitingFor === 'gate'))
    return 'review'
  if (task?.state === 'paused' || (task?.state === 'waiting' && !task.needsOk)) return 'paused'
  // A failure counts while it is the last word: a retry or a new answer clears it.
  if (last?.error || last?.task?.state === 'failed') return 'failed'
  return null
}

/** The statuses in the order the list shows them. */
export const CHAT_STATUSES: readonly ChatStatus[] = [
  'running',
  'question',
  'review',
  'paused',
  'failed',
]

/** Title from the first message until Shiro writes a better one. */
export function provisionalTitle(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > 48 ? `${t.slice(0, 47).trimEnd()}…` : t
}

/** Full-text search over titles and turns, with a snippet around the hit. */
export function searchConversations(
  list: Conversation[],
  query: string,
): { id: string; title: string; snippet: string }[] {
  const q = query.toLowerCase().trim()
  if (!q) return []
  const out: { id: string; title: string; snippet: string }[] = []
  for (const c of list) {
    if (c.title.toLowerCase().includes(q)) {
      out.push({ id: c.id, title: c.title, snippet: c.title })
      continue
    }
    for (const t of c.turns) {
      const text = t.type === 'divider' ? '' : t.text
      const at = text.toLowerCase().indexOf(q)
      if (at >= 0) {
        out.push({ id: c.id, title: c.title, snippet: text.slice(Math.max(0, at - 60), at + 80) })
        break
      }
    }
  }
  return out
}
