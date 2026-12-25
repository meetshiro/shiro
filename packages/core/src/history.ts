import {
  readAlternative,
  revertAlternative,
  saveAlternative,
  type AlternativeAction,
  type AlternativesState,
} from './alternatives'
import { mergeCanvas, parseCanvas, serializeCanvas } from './canvas'
import { merge3 } from './diff'
import { basename, join, type VaultFs } from './vault/fs'
import { newId } from './vault/ids'
import { takeFromTrash, trashAside } from './vault/trash'
import type { BinderNode, NodeKind, Vault } from './vault/vault'
import { countWords } from './vault/words'
import { LedgerStore, isReading, type Reading } from './story/ledger'
import type { World } from './world/world'

/**
 * The project's history (docs/history/README.md): every change to its scenes, notes and folders,
 * its World or Research entries and the readings the writer keeps, rejects or makes
 * (docs/analysis section 11.6), newest first, across the whole binder. A stretch of typing in one scene is one entry; a change
 * that touches many scenes at once (Replace all, a change set of Shiro's, a split) is one entry.
 * Any one entry can be undone, whatever came after it: text is taken back with a three-way merge,
 * so what was written since stays. An undo is an entry too, and undoing it is a redo.
 *
 * Entries are files in `.shiro/history/`, one per entry, so co-authors writing at once never
 * write over each other's. The text a change replaced is kept beside it, once per scene.
 */
export const HISTORY_DIR = '.shiro/history'

/** Typing in one scene stays one entry while pauses are shorter than this... */
const STRETCH_IDLE = 5 * 60_000
/** ...and the stretch is shorter than this (an automatic snapshot comes every half hour too). */
const STRETCH_MAX = 30 * 60_000

/** Who made a change. A co-author's name is in `by`. */
export type HistorySource = 'writer' | 'shiro' | 'plugin' | 'agent'

/**
 * What a change was, beyond what its ops say, for the app to put in words: `replace`, `split`,
 * `merge`, `restore`, `shiro` (a change set), `shiroUndo`, `plugin`, `renameEntity`, `undo`.
 */
export type HistoryWhat = string

export interface HistoryPlace {
  /** The folder's id then: its path. */
  parent: string
  /** The folder's lasting id (`.folder.json`), when it has one: its path can become another's. */
  folder?: string
  title: string
  index: number
}

/**
 * A folder's lasting id, on the ops about a folder that has one. A folder's `node` id is its
 * path, and when chapters are renumbered another chapter gets that path: undoing by path would
 * act on that other chapter.
 */
interface OfFolder {
  folder?: string
}

/** One front matter field: `from` or `to` is missing when the field was absent then. */
export interface MetaChange {
  key: string
  from?: unknown
  to?: unknown
}

export type HistoryOp =
  | {
      kind: 'text'
      node: string
      title: string
      /** The file in HISTORY_DIR that holds the text before. */
      blob: string
      /** The text after is the text before with [p, length - s) replaced by `mid`. */
      p: number
      s: number
      mid: string
      /** Words added less words removed. */
      words: number
      /** Typed in the editor (saved as the writer goes), rather than changed all at once. */
      typing?: boolean
      /** A parked alternative's text (alternatives.ts), not the scene's. */
      alt?: string
    }
  | ({ kind: 'meta'; node: string; title: string; changes: MetaChange[] } & OfFolder)
  | ({ kind: 'rename'; node: string; title: string; before: string; after: string } & OfFolder)
  | ({
      kind: 'move'
      node: string
      title: string
      from: HistoryPlace
      to: HistoryPlace
    } & OfFolder)
  | ({
      kind: 'arrange'
      node: string
      title: string
      before: string[]
      after: string[]
    } & OfFolder)
  | ({ kind: 'create'; node: string; title: string; nodeKind: NodeKind } & OfFolder)
  | {
      /** A scene's alternatives changed (alternatives.ts): undone by the inverse action. */
      kind: 'alternative'
      node: string
      title: string
      action: AlternativeAction
      /** The alternative's name. */
      name: string
      /** Files in HISTORY_DIR holding the AlternativesState before and after. */
      before: string
      after: string
    }
  | {
      /**
       * A World or Research entry's file changed (docs/analysis section 11.6). `before` and `after`
       * are files in HISTORY_DIR holding the text, null when there was no file: a new entry, or
       * one sent to the trash. `was` is where the file was before a move, `trashed` where the
       * trash keeps it.
       */
      kind: 'entry'
      node: string
      title: string
      path: string
      before: string | null
      after: string | null
      was?: string
      trashed?: string
    }
  | {
      /**
       * A whiteboard's cards and arrows changed (canvas.ts): its JSON Canvas file in the World,
       * before and after, kept as files in HISTORY_DIR. A stretch of arranging is one op, as
       * typing is. Undone card by card, so what was changed on the whiteboard since stays.
       */
      kind: 'whiteboard'
      /** The whiteboard's id: its page in the World. */
      node: string
      title: string
      /** The canvas file, in the World's file system. */
      path: string
      before: string
      after: string
      /** Cards added less cards taken off. */
      cards: number
    }
  | {
      /** One reading of the ledger, kept, rejected, made or removed by the writer. */
      kind: 'reading'
      node: string
      title: string
      scope: string
      before: Reading | null
      after: Reading | null
    }
  | {
      /**
       * What a template action wrote besides the binder and the World (docs/templates/README.md,
       * “History”): its files under `Templates/` and `.shiro/` (compile settings, styles, kinds,
       * structures, editions), each before and after as files in HISTORY_DIR (null for none), and
       * the keys of project.json it changed, before and after, in one file there.
       */
      kind: 'template'
      node: string
      title: string
      files: { path: string; before: string | null; after: string | null }[]
      project: string | null
    }
  | {
      kind: 'trash'
      node: string
      title: string
      nodeKind: NodeKind
      /** Where it was, and where it lies in `.trash/`. */
      path: string
      trashed: string
      parent: string | null
      /** The parent's lasting id, when it has one. */
      parentFolder?: string
      index: number
      words: number
    }

export interface HistoryEntry {
  /** Sortable by time (a ULID). */
  id: string
  /** When it started and when its last change came. */
  at: string
  end: string
  source: HistorySource
  /** The co-author who made it, in a shared project. */
  by?: string
  what?: HistoryWhat
  /** Words that go with `what`: a change set's title, the words replaced, a plugin's name. */
  label?: string
  /** More words, where `what` takes two: what the words were replaced with. */
  detail?: string
  ops: HistoryOp[]
  /** This entry undid that one. */
  undoes?: string
  /** That entry undid this one. */
  undoneBy?: string
  /** The key of a lasting batch (`BatchInfo.lasting`), which joins it later, after a restart too. */
  key?: string
}

export interface BatchInfo {
  /**
   * Batches with the same key make one entry while it stays recent: one change set of Shiro's,
   * applied op by op as it works, is one change.
   */
  key?: string
  /**
   * With `key`: the batch joins the last entry with this key however long ago it was made and
   * whatever came between, as long as it is not undone (a whole first draft, scene by scene, over
   * an hour or a restart). The key is kept on the entry for that.
   */
  lasting?: boolean
  what?: HistoryWhat
  label?: string
  detail?: string
  source?: HistorySource
  by?: string
  undoes?: string
  /** Told the entry's id once it is saved (an upload offers Undo by it); not for a joined batch. */
  onEntry?: (id: string) => void
}

type Op = HistoryOp
const isText = (o: Op): o is Extract<Op, { kind: 'text' }> => o.kind === 'text'

/**
 * Where `before` and `after` differ, as a text op keeps it: one span, the rest shared. The same
 * as authorship's `textDelta`, which this module cannot import (the vault imports it first).
 */
function span(before: string, after: string): { p: number; s: number; mid: string } {
  const max = Math.min(before.length, after.length)
  let p = 0
  while (p < max && before.charCodeAt(p) === after.charCodeAt(p)) p++
  let s = 0
  while (
    s < max - p &&
    before.charCodeAt(before.length - 1 - s) === after.charCodeAt(after.length - 1 - s)
  )
    s++
  return { p, s, mid: after.slice(p, after.length - s) }
}

/** The text after a text op, from the text before it. */
export function textAfter(before: string, op: { p: number; s: number; mid: string }): string {
  return before.slice(0, op.p) + op.mid + before.slice(before.length - op.s)
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The journal of one open vault. Off until the app turns it on for the project it opens. */
export class History {
  /** Imports, new projects and copies are not history: the app turns it on for the open book. */
  enabled = false
  /** Who acts when a batch does not say: the writer at the keyboard, or an agent on the CLI. */
  source: HistorySource = 'writer'
  /** The co-author's name in a shared project. */
  by: string | undefined
  /**
   * What is kept: the newest `max` entries, none older than `days` (cloud history keeps 90 days
   * too). Each text change keeps the scene's text before it, and a cloud project carries the
   * folder to every device, so the list stays bounded. Changes to the outline
   * (`isOutlineChange`) are small and few, and typing would push them out within weeks: they
   * count against `outline` instead, so the Board keeps its 90 days.
   */
  keep: { max: number; days: number; outline?: number } = { max: 300, days: 90, outline: 1000 }
  /** For tests. */
  clock: () => Date = () => new Date()

  /** The batch under way: every change but typing joins it. */
  private current: HistoryEntry | null = null
  /** The newest entry of one change, which more of the same change can join (a typing stretch). */
  private last: { entry: HistoryEntry; touched: number } | null = null
  /** Texts before, for the entries still growing. */
  private before = new Map<string, string>()
  private entries: Map<string, HistoryEntry> | null = null
  private writes: Promise<unknown> = Promise.resolve()
  private made = false
  private pruned = false
  private listeners = new Set<() => void>()
  private stamp = 0
  /** The last keyed batch, which a batch with the same key joins. */
  private keyed: { key: string; entry: HistoryEntry; touched: number } | null = null
  /** The entry of each lasting key met in this window (`BatchInfo.lasting`); null for none kept. */
  private lasting = new Map<string, HistoryEntry | null>()

  constructor(private readonly fs: VaultFs) {}

  /** Calls back when an entry is added or changes. Returns the way out. */
  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  /** The batch under way, if any. */
  get batchEntry(): HistoryEntry | null {
    return this.current
  }

  /**
   * Makes every change `fn` makes one entry (typing in the editor meanwhile keeps its own). A
   * batch inside a batch joins it.
   */
  async batch<T>(info: BatchInfo, fn: () => Promise<T>): Promise<T> {
    if (this.current || !this.enabled) return fn()
    const key = info.key
    if (key && info.lasting && !this.lasting.has(key)) {
      // Not met in this window yet (the app restarted): the entry is looked for among those kept.
      // Then the batch starts as any other would at this moment.
      this.lasting.set(key, await this.lastWithKey(key))
      return this.batch(info, fn)
    }
    const now = this.clock().getTime()
    const k = this.keyed
    const kept = key && info.lasting ? this.lasting.get(key) : null
    // The newest version of it: the list read again may hold it undone since.
    const had = kept ? (this.entries?.get(kept.id) ?? kept) : null
    const joins = had
      ? !had.undoneBy && had.ops.length > 0
      : !!key &&
        k?.key === key &&
        !k.entry.undoneBy &&
        now - k.touched < STRETCH_MAX &&
        k.entry.ops.length > 0
    const entry = joins ? (had ?? k!.entry) : this.newEntry(info)
    if (key) this.keyed = { key, entry, touched: now }
    if (key && info.lasting) {
      entry.key = key
      this.lasting.set(key, entry)
    }
    this.current = entry
    this.last = null
    try {
      return await fn()
    } finally {
      this.current = null
      this.last = null
      this.before.clear()
      if (entry.ops.length) {
        await this.save(entry)
        if (!joins) info.onEntry?.(entry.id)
      }
    }
  }

  // ---------------------------------------------------------------- recording (the vault calls these)

  /** A scene's or note's text changed. Never throws: history never stops a save. */
  async text(
    node: BinderNode,
    before: string,
    after: string,
    typing = false,
    /** A parked alternative's text, by id. */
    alt?: string,
  ): Promise<void> {
    if (!this.enabled || before === after) return
    try {
      const { entry, op } = this.slot('text', node.id, typing, (o) => isText(o) && o.alt === alt)
      const words = (b: string) => countWords(after) - countWords(b)
      if (op && isText(op)) {
        const was = await this.blobText(op.blob)
        if (was === null) return
        if (was === after) entry.ops = entry.ops.filter((o) => o !== op)
        else Object.assign(op, span(was, after), { words: words(was), title: node.title })
      } else {
        const blob = `${entry.id}.${newId().slice(-8)}.txt`
        await this.ensureDir()
        await this.fs.write(join(HISTORY_DIR, blob), before)
        this.before.set(blob, before)
        entry.ops.push({
          kind: 'text',
          node: node.id,
          title: node.title,
          blob,
          ...span(before, after),
          words: words(before),
          ...(typing ? { typing: true } : {}),
          ...(alt ? { alt } : {}),
        })
      }
      await this.touched(entry)
    } catch {
      // History is a help; a save goes on without it.
    }
  }

  /** Front matter fields changed. */
  async meta(node: BinderNode, changes: MetaChange[]): Promise<void> {
    if (!this.enabled || !changes.length) return
    try {
      const keys = changes
        .map((c) => c.key)
        .sort()
        .join('\u0000')
      const { entry, op } = this.slot('meta', node.id, false, (o) =>
        o.kind === 'meta'
          ? o.changes
              .map((c) => c.key)
              .sort()
              .join('\u0000') === keys
          : false,
      )
      if (op && op.kind === 'meta') {
        for (const c of changes) {
          const had = op.changes.find((x) => x.key === c.key)
          if (!had) op.changes.push(c)
          else if ('to' in c) had.to = c.to
          else delete had.to
        }
        op.changes = op.changes.filter((c) => 'from' in c !== 'to' in c || !same(c.from, c.to))
        op.title = node.title
        if (!op.changes.length) entry.ops = entry.ops.filter((o) => o !== op)
      } else
        entry.ops.push({
          kind: 'meta',
          node: node.id,
          title: node.title,
          changes,
          ...(node.folderId ? { folder: node.folderId } : {}),
        })
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /** An alternative action: the states before and after it are kept beside the entry. */
  async alternative(
    node: BinderNode,
    action: AlternativeAction,
    name: string,
    before: AlternativesState,
    after: AlternativesState,
  ): Promise<void> {
    if (!this.enabled || JSON.stringify(before) === JSON.stringify(after)) return
    try {
      const { entry } = this.slot('alternative', node.id, false, () => false)
      await this.ensureDir()
      const keep = async (state: AlternativesState) => {
        const blob = `${entry.id}.${newId().slice(-8)}.alt.json`
        await this.fs.write(join(HISTORY_DIR, blob), JSON.stringify(state))
        return blob
      }
      entry.ops.push({
        kind: 'alternative',
        node: node.id,
        title: node.title,
        action,
        name,
        before: await keep(before),
        after: await keep(after),
      })
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /** The states before and after an alternative op. Null when their files are gone. */
  async alternativeStates(
    op: Extract<HistoryOp, { kind: 'alternative' }>,
  ): Promise<{ before: AlternativesState; after: AlternativesState } | null> {
    try {
      const read = async (blob: string) =>
        JSON.parse(await this.fs.read(join(HISTORY_DIR, blob))) as AlternativesState
      return { before: await read(op.before), after: await read(op.after) }
    } catch {
      return null
    }
  }

  /**
   * A World or Research entry's file changed: its text before and after (null when it had no
   * file), and where it was before a move. Several changes to one entry in a batch are one op.
   */
  async entry(
    id: string,
    name: string,
    change: {
      path: string
      before: string | null
      after: string | null
      was?: string
      trashed?: string
    },
  ): Promise<void> {
    if (!this.enabled) return
    if (change.before === change.after && (!change.was || change.was === change.path)) return
    try {
      const { entry } = this.slot('entry', id, false, () => false)
      const had = entry.ops.find(
        (o): o is Extract<Op, { kind: 'entry' }> => o.kind === 'entry' && o.node === id,
      )
      await this.ensureDir()
      const keep = async (text: string | null) => {
        if (text === null) return null
        const blob = `${entry.id}.${newId().slice(-8)}.entry.md`
        await this.fs.write(join(HISTORY_DIR, blob), text)
        return blob
      }
      if (had) {
        had.after = await keep(change.after)
        had.path = change.path
        had.title = name
        if (change.trashed) had.trashed = change.trashed
      } else
        entry.ops.push({
          kind: 'entry',
          node: id,
          title: name,
          path: change.path,
          before: await keep(change.before),
          after: await keep(change.after),
          ...(change.was && change.was !== change.path ? { was: change.was } : {}),
          ...(change.trashed ? { trashed: change.trashed } : {}),
        })
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /**
   * A template action's files and settings (docs/templates/README.md, “History”), in the entry
   * being made. Never throws: history never stops a template action.
   */
  async template(
    id: string,
    name: string,
    files: { path: string; before: string | null; after: string | null }[],
    project: { before: Record<string, unknown>; after: Record<string, unknown> } | null,
  ): Promise<void> {
    if (!this.enabled || (!files.length && !project)) return
    try {
      const { entry } = this.slot('template', id, false, () => false)
      await this.ensureDir()
      const keep = async (text: string | null, ext: string) => {
        if (text === null) return null
        const blob = `${entry.id}.${newId().slice(-8)}.${ext}`
        await this.fs.write(join(HISTORY_DIR, blob), text)
        return blob
      }
      const kept: Extract<Op, { kind: 'template' }>['files'] = []
      for (const f of files)
        kept.push({
          path: f.path,
          before: await keep(f.before, 'template'),
          after: await keep(f.after, 'template'),
        })
      entry.ops.push({
        kind: 'template',
        node: id,
        title: name,
        files: kept,
        project: project ? await keep(JSON.stringify(project), 'json') : null,
      })
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /** The text a template op kept: a file's, or its settings' as JSON. Null for none. */
  async templateText(blob: string | null): Promise<string | null> {
    return blob === null ? null : this.blobText(blob)
  }

  /** The text of an entry op's file then: before or after it. Null for no file. */
  async entryText(blob: string | null): Promise<string | null> {
    return blob === null ? null : this.blobText(blob)
  }

  /**
   * A whiteboard's canvas file was written: its text before and after. Arranging cards in a
   * stretch (no pause over five minutes) is one op, as typing is.
   */
  async whiteboard(
    id: string,
    name: string,
    path: string,
    before: string,
    after: string,
  ): Promise<void> {
    if (!this.enabled || before === after) return
    try {
      const { entry, op } = this.slot(
        'whiteboard',
        id,
        false,
        (o) => o.kind === 'whiteboard' && o.node === id,
      )
      const cards = (text: string) => parseCanvas(text).nodes.length
      await this.ensureDir()
      if (op && op.kind === 'whiteboard') {
        const was = await this.blobText(op.before)
        if (was === null) return
        if (was === after) entry.ops = entry.ops.filter((o) => o !== op)
        else {
          await this.fs.write(join(HISTORY_DIR, op.after), after)
          Object.assign(op, { path, title: name, cards: cards(after) - cards(was) })
        }
      } else {
        const keep = async (text: string) => {
          const blob = `${entry.id}.${newId().slice(-8)}.canvas`
          await this.fs.write(join(HISTORY_DIR, blob), text)
          return blob
        }
        entry.ops.push({
          kind: 'whiteboard',
          node: id,
          title: name,
          path,
          before: await keep(before),
          after: await keep(after),
          cards: cards(after) - cards(before),
        })
      }
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /** The canvas texts before and after a whiteboard op. Null when their files are gone. */
  async whiteboardTexts(
    op: Extract<HistoryOp, { kind: 'whiteboard' }>,
  ): Promise<{ before: string; after: string } | null> {
    const before = await this.blobText(op.before)
    const after = await this.blobText(op.after)
    return before === null || after === null ? null : { before, after }
  }

  /** One reading changed by the writer: Keep, Reject, a mark, Record a fact. */
  async reading(
    scope: string,
    title: string,
    before: Reading | null,
    after: Reading | null,
  ): Promise<void> {
    if (!this.enabled || same(before, after)) return
    try {
      const id = (after ?? before)!.id
      const { entry } = this.slot('reading', scope, false, () => false)
      const had = entry.ops.find(
        (o): o is Extract<Op, { kind: 'reading' }> =>
          o.kind === 'reading' && o.scope === scope && (o.after ?? o.before)?.id === id,
      )
      if (had) had.after = after
      else entry.ops.push({ kind: 'reading', node: scope, title, scope, before, after })
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /** Anything else: a rename, a move, a new item, the trash. */
  async op(
    op: Exclude<
      HistoryOp,
      | { kind: 'text' }
      | { kind: 'meta' }
      | { kind: 'alternative' }
      | { kind: 'entry' }
      | { kind: 'reading' }
      | { kind: 'whiteboard' }
    >,
  ): Promise<void> {
    if (!this.enabled) return
    try {
      const { entry } = this.slot(op.kind, op.node, false, () => false)
      entry.ops.push(op)
      await this.touched(entry)
    } catch {
      // As above.
    }
  }

  /**
   * The entry a change goes in, and the op of the same kind on the same item it adds to: the
   * batch under way, or the last entry while the same change goes on (typing, a synopsis being
   * typed), or a new entry.
   */
  private slot(
    kind: Op['kind'],
    node: string,
    typing: boolean,
    joins: (o: Op) => boolean,
  ): { entry: HistoryEntry; op?: Op } {
    if (this.current && !typing) {
      const op =
        kind === 'text' || kind === 'meta' || kind === 'whiteboard'
          ? this.current.ops.find((o) => o.kind === kind && o.node === node && joins(o))
          : undefined
      return { entry: this.current, op }
    }
    const now = this.clock().getTime()
    const l = this.last
    if (l && l.entry.ops.length === 1 && !l.entry.undoneBy) {
      const op = l.entry.ops[0]!
      const fresh = now - l.touched < STRETCH_IDLE && now - Date.parse(l.entry.at) < STRETCH_MAX
      const continues =
        op.kind === kind &&
        op.node === node &&
        (kind === 'text'
          ? typing && isText(op) && !!op.typing && joins(op)
          : (kind === 'meta' || kind === 'whiteboard') && joins(op))
      if (fresh && continues) {
        l.touched = now
        return { entry: l.entry, op }
      }
    }
    if (!this.current) this.before.clear()
    const entry = this.newEntry({})
    this.last = { entry, touched: now }
    return { entry }
  }

  private newEntry(info: BatchInfo): HistoryEntry {
    const at = this.clock().toISOString()
    const by = info.by ?? this.by
    // Ids sort in the order entries were made, even two in the same millisecond.
    this.stamp = Math.max(this.clock().getTime(), this.stamp + 1)
    return {
      id: newId(this.stamp),
      at,
      end: at,
      source: info.source ?? this.source,
      ...(by ? { by } : {}),
      ...(info.what ? { what: info.what } : {}),
      ...(info.label ? { label: info.label } : {}),
      ...(info.detail !== undefined ? { detail: info.detail } : {}),
      ...(info.undoes ? { undoes: info.undoes } : {}),
      ops: [],
    }
  }

  private async touched(entry: HistoryEntry) {
    entry.end = this.clock().toISOString()
    // A batch is written once, when it ends.
    if (entry === this.current) return
    if (entry.ops.length) await this.save(entry)
    else await this.drop(entry)
  }

  // ---------------------------------------------------------------- storage

  private async ensureDir() {
    if (this.made) return
    await this.fs.mkdir(HISTORY_DIR)
    this.made = true
  }

  /** Writes an entry; writes go one at a time, in order. */
  async save(entry: HistoryEntry): Promise<void> {
    this.entries?.set(entry.id, entry)
    const text = JSON.stringify(entry)
    const write = this.writes.then(async () => {
      await this.ensureDir()
      await this.fs.write(join(HISTORY_DIR, `${entry.id}.json`), text)
    })
    this.writes = write.catch(() => {})
    await this.writes
    this.listeners.forEach((cb) => cb())
  }

  /** An entry whose changes cancelled out (typed, then deleted again). */
  private async drop(entry: HistoryEntry) {
    this.entries?.delete(entry.id)
    if (this.last?.entry === entry) this.last = null
    const path = join(HISTORY_DIR, `${entry.id}.json`)
    this.writes = this.writes
      .then(async () => {
        if (await this.fs.exists(path)) await this.fs.remove(path)
      })
      .catch(() => {})
    await this.writes
    this.listeners.forEach((cb) => cb())
  }

  /**
   * Every entry, newest first. `fresh` reads them again from the project (a co-author's, in a
   * shared one); otherwise the ones read before stand, with this window's own since.
   */
  async list(opts: { fresh?: boolean } = {}): Promise<HistoryEntry[]> {
    if (!this.entries || opts.fresh) {
      await this.writes
      const files = await this.fs.list(HISTORY_DIR).catch(() => [])
      const read = await Promise.all(
        files
          .filter((f) => f.kind === 'file' && f.name.endsWith('.json'))
          .map(async (f) => {
            try {
              const e = JSON.parse(await this.fs.read(join(HISTORY_DIR, f.name))) as HistoryEntry
              return e && typeof e.id === 'string' && Array.isArray(e.ops) ? e : null
            } catch {
              return null
            }
          }),
      )
      const map = new Map<string, HistoryEntry>()
      for (const e of read) if (e) map.set(e.id, e)
      // This window's entries are the newest version of themselves.
      const own = this.last?.entry
      if (own && map.has(own.id)) map.set(own.id, own)
      this.entries = map
      if (!this.pruned) {
        this.pruned = true
        await this.prune(files.map((f) => f.name))
      }
    }
    return [...this.entries.values()].sort(
      (a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id),
    )
  }

  /**
   * Entries another History wrote over the same files (Shiro Cloud's, for an agent; another
   * device's; the CLI's) came in: they are read again, then everyone listening is told, as for
   * this window's own.
   */
  async reread(paths: string[]): Promise<void> {
    const mine = paths.filter((p) => p.startsWith(`${HISTORY_DIR}/`) && p.endsWith('.json'))
    if (!mine.length) return
    await this.writes
    if (this.entries)
      for (const path of mine) {
        const e = await this.fs
          .read(path)
          .then((text) => JSON.parse(text) as HistoryEntry)
          .catch(() => null)
        const id = path.slice(HISTORY_DIR.length + 1, -'.json'.length)
        // This window's own stretch is the newest version of itself.
        if (this.last?.entry.id === id || this.current?.id === id) continue
        if (e && typeof e.id === 'string' && Array.isArray(e.ops)) this.entries.set(e.id, e)
        else if (!(await this.fs.exists(path).catch(() => true))) this.entries.delete(id)
      }
    this.listeners.forEach((cb) => cb())
  }

  /** The newest entry a lasting batch with this key made, if it is still kept. */
  private async lastWithKey(key: string): Promise<HistoryEntry | null> {
    try {
      return (await this.list()).find((e) => e.key === key) ?? null
    } catch {
      return null
    }
  }

  async get(id: string): Promise<HistoryEntry | null> {
    if (this.current?.id === id) return this.current
    return (await this.list()).find((e) => e.id === id) ?? null
  }

  /** The text before and after a text op. Null when its file is gone. */
  async texts(
    op: Extract<HistoryOp, { kind: 'text' }>,
  ): Promise<{ before: string; after: string } | null> {
    const before = await this.blobText(op.blob)
    return before === null ? null : { before, after: textAfter(before, op) }
  }

  private async blobText(blob: string): Promise<string | null> {
    const kept = this.before.get(blob)
    if (kept !== undefined) return kept
    try {
      return await this.fs.read(join(HISTORY_DIR, blob))
    } catch {
      return null
    }
  }

  /** Old entries go, and the texts of entries that are gone. */
  private async prune(names: string[]) {
    if (!this.entries) return
    const cutoff = this.clock().getTime() - this.keep.days * 24 * 3600 * 1000
    const sorted = [...this.entries.values()].sort((a, b) => b.at.localeCompare(a.at))
    let text = 0
    let outline = 0
    const gone = sorted.filter((e) => {
      if (Date.parse(e.end) < cutoff) return true
      if (isOutlineChange(e)) return ++outline > (this.keep.outline ?? this.keep.max)
      return ++text > this.keep.max
    })
    for (const e of gone) this.entries.delete(e.id)
    const keep = new Set(this.entries.keys())
    for (const name of names) {
      const id = name.slice(0, name.indexOf('.'))
      if (id && !keep.has(id) && this.current?.id !== id && this.last?.entry.id !== id)
        await this.fs.remove(join(HISTORY_DIR, name)).catch(() => {})
    }
  }
}

// ---------------------------------------------------------------- the outline's changes

/** The binder's own changes: where scenes and chapters are, what they are called, their details. */
const OUTLINE_OPS = new Set<HistoryOp['kind']>([
  'move',
  'arrange',
  'create',
  'rename',
  'trash',
  'meta',
])
/** Of those, the ones about where a scene is and what it is called, not about the scene itself. */
const PLACE_OPS = new Set<HistoryOp['kind']>(['move', 'arrange', 'create', 'rename', 'trash'])

/**
 * A change to the outline (docs/history, "Where history shows"): scenes and chapters added, moved,
 * reordered, renamed, deleted or merged and split, and the details on their cards. Never typing,
 * an edit of the text, Replace all, a restored version, a World entry, a whiteboard (a page of the
 * World) or Shiro's readings: those are the scene's or the book's. Merging and splitting change the text
 * too, as the cards they reshape; a text op rides along only beside an outline op, never typed.
 * `isNote` leaves notes out: they are not on the Board.
 */
export function isOutlineChange(e: HistoryEntry, isNote: (id: string) => boolean = () => false) {
  if (!e.ops.length) return false
  let outline = false
  for (const o of e.ops) {
    if (o.kind === 'create' ? o.nodeKind === 'note' : isNote(o.node)) return false
    if (OUTLINE_OPS.has(o.kind)) outline = true
    else if (o.kind !== 'text' || o.typing || o.alt) return false
  }
  return outline
}

/** Only about where the scene is or what it is called: the outline's, not the scene's own. */
export const isPlaceOp = (o: HistoryOp) => PLACE_OPS.has(o.kind)

// ---------------------------------------------------------------- undo

export interface UndoReport {
  /** The entry the undo made, or null when nothing could be undone. */
  entry: HistoryEntry | null
  /** Changes taken back. */
  undone: number
  /** Changes left as they are because they were changed again since. */
  kept: number
  /** Changes to items that are gone. */
  missing: number
}

type Reverted = 'done' | 'partial' | 'kept' | 'missing'

/**
 * Undoes one entry, newest change first, and records the undo as an entry of its own. Text
 * changed since is merged: the writer's later words stay, and where they overlap the change, the
 * passage is left as it is now. Undoing an undo puts the change back.
 */
export interface UndoContext {
  /** The World or Research the entries of the history are in. Without it they are missing. */
  world?: World | null
  /** The ledger; the project's own by default. */
  ledger?: LedgerStore
  /** Who undoes it, for the undo's own entry: the writer by default, `agent` for an agent. */
  source?: HistorySource
}

export async function undoHistory(
  vault: Vault,
  id: string,
  ctx: UndoContext = {},
): Promise<UndoReport> {
  const h = vault.history
  const target = await h.get(id)
  if (!target) throw new Error(`No history entry ${id}`)
  if (target.undoneBy) throw new Error(`Already undone: ${id}`)
  const report: UndoReport = { entry: null, undone: 0, kept: 0, missing: 0 }
  let made: HistoryEntry | null = null
  await h.batch(
    {
      what: 'undo',
      undoes: target.id,
      ...(target.label ? { label: target.label } : {}),
      source: ctx.source ?? 'writer',
    },
    async () => {
      for (const op of [...target.ops].reverse()) {
        let r: Reverted
        try {
          r = await revert(vault, op, ctx)
        } catch {
          r = 'missing'
        }
        if (r === 'done') report.undone++
        else if (r === 'partial') {
          report.undone++
          report.kept++
        } else if (r === 'kept') report.kept++
        else report.missing++
      }
      made = h.batchEntry
    },
  )
  const entry = made as HistoryEntry | null
  if (entry && entry.ops.length) {
    report.entry = entry
    target.undoneBy = entry.id
    await h.save(target)
    // Undoing an undo: the change it took back is in place again.
    if (target.undoes) {
      const first = await h.get(target.undoes)
      if (first && first.undoneBy === target.id) {
        delete first.undoneBy
        await h.save(first)
      }
    }
  }
  return report
}

async function revert(vault: Vault, op: HistoryOp, ctx: UndoContext): Promise<Reverted> {
  switch (op.kind) {
    case 'template':
      return revertTemplate(vault, op)
    case 'entry':
      return ctx.world ? revertEntry(vault.history, ctx.world, op) : 'missing'
    case 'whiteboard':
      return ctx.world ? revertWhiteboard(vault.history, ctx.world, op) : 'missing'
    case 'reading': {
      const store = ctx.ledger ?? new LedgerStore(vault.fs)
      const want = op.before
      const id = (op.after ?? op.before)!.id
      let r = 'kept' as Reverted
      await store.update(op.scope, (f) => {
        const i = f.readings.findIndex((x) => isReading(x) && x.id === id)
        const now = i >= 0 ? (f.readings[i] as Reading) : null
        // Changed again since (kept, then rejected elsewhere): left as it is.
        if (!same(now, op.after)) return null
        const readings = f.readings.slice()
        if (want && i >= 0) readings[i] = want
        else if (want) readings.push(want)
        else readings.splice(i, 1)
        r = 'done'
        return { ...f, readings }
      })
      if (r === 'done') await vault.history.reading(op.scope, op.title, op.after, op.before)
      return r
    }
    case 'text': {
      if (!vault.node(op.node)) return 'missing'
      const t = await vault.history.texts(op)
      if (!t) return 'missing'
      if (op.alt) {
        // A parked alternative's text: merged the same way, in its own file.
        let was: string
        try {
          was = await readAlternative(vault, op.node, op.alt)
        } catch {
          return 'missing'
        }
        const m =
          was === t.after ? { text: t.before, conflicts: 0 } : merge3(t.after, was, t.before)
        if (m.text === was) return 'kept'
        await saveAlternative(vault, op.node, op.alt, m.text, { record: false })
        return m.conflicts ? 'partial' : 'done'
      }
      const cur = (await vault.readScene(op.node)).body
      if (cur === t.after) {
        await vault.saveScene(op.node, t.before)
        return 'done'
      }
      // Changed since: take back this change and keep the later ones, which win where both met.
      const m = merge3(t.after, cur, t.before)
      if (m.text === cur) return 'kept'
      await vault.saveScene(op.node, m.text)
      return m.conflicts ? 'partial' : 'done'
    }
    case 'meta': {
      const n = nodeOf(vault, op)
      if (!n) return 'missing'
      const patch: Record<string, unknown> = {}
      let kept = 0
      for (const c of op.changes) {
        const now = n.meta[c.key]
        if ('to' in c ? same(now, c.to) : now === undefined) patch[c.key] = c.from
        else kept++
      }
      if (!Object.keys(patch).length) return 'kept'
      await vault.updateMeta(n.id, patch)
      return kept ? 'partial' : 'done'
    }
    case 'rename': {
      const n = nodeOf(vault, op)
      if (!n) return 'missing'
      if (n.title !== op.after) return 'kept'
      await vault.rename(n.id, op.before)
      return 'done'
    }
    case 'move': {
      const n = nodeOf(vault, op)
      const from = nodeOf(vault, { node: op.from.parent, folder: op.from.folder })
      if (!n || !from) return 'missing'
      const to = nodeOf(vault, { node: op.to.parent, folder: op.to.folder })
      if (!to || vault.parentOf(n.id) !== to) return 'kept'
      await vault.move(n.id, from.id, op.from.index)
      return 'done'
    }
    case 'arrange': {
      const f = nodeOf(vault, op)
      if (!f) return 'missing'
      if (
        !same(
          f.children.map((c) => c.id),
          op.after,
        )
      )
        return 'kept'
      await vault.arrange(f.id, op.before)
      return 'done'
    }
    case 'create': {
      const n = nodeOf(vault, op)
      if (!n) return 'missing'
      await vault.trash(n.id)
      return 'done'
    }
    case 'alternative': {
      const st = await vault.history.alternativeStates(op)
      if (!st) return 'missing'
      return revertAlternative(vault, op.node, op.action, op.name, st.before, st.after)
    }
    case 'trash': {
      if (vault.node(op.node) && op.nodeKind !== 'folder') return 'kept'
      // Back into the folder it was in, wherever that folder is now.
      const parent = op.parentFolder ? vault.folderWith(op.parentFolder) : undefined
      const back = parent
        ? await vault.untrash(op.trashed, join(parent.path, basename(op.path)), parent.id, op.index)
        : await vault.untrash(op.trashed, op.path, op.parent, op.index)
      return back ? 'done' : 'missing'
    }
  }
}

/** The node an op is about: a folder by its lasting id when the op has it, else by its id. */
function nodeOf(vault: Vault, op: { node: string; folder?: string }): BinderNode | undefined {
  return op.folder ? vault.folderWith(op.folder) : vault.node(op.node)
}

/**
 * Takes back a change to a whiteboard's cards, card by card: what was moved, added or taken off
 * since stays, and a card changed both then and since is left as it is now.
 */
async function revertWhiteboard(
  h: History,
  world: World,
  op: Extract<HistoryOp, { kind: 'whiteboard' }>,
): Promise<Reverted> {
  const texts = await h.whiteboardTexts(op)
  if (!texts) return 'missing'
  let now: string
  try {
    if (!(await world.fs.exists(op.path))) return 'missing'
    now = await world.fs.read(op.path)
  } catch {
    return 'missing'
  }
  const result =
    now === texts.after
      ? texts.before
      : serializeCanvas(
          mergeCanvas(parseCanvas(texts.after), parseCanvas(now), parseCanvas(texts.before)),
        )
  if (result === now) return 'kept'
  await world.fs.write(op.path, result)
  await h.whiteboard(op.node, op.title, op.path, now, result)
  return 'done'
}

/**
 * A template action's files and settings put back as they were, each one still as the action left
 * it: a file or a key changed since is kept, and said so.
 */
async function revertTemplate(
  vault: Vault,
  op: Extract<HistoryOp, { kind: 'template' }>,
): Promise<Reverted> {
  const h = vault.history
  const fs = vault.fs
  let done = 0
  let kept = 0
  const undone: { path: string; before: string | null; after: string | null }[] = []
  for (const f of op.files) {
    const before = await h.templateText(f.before)
    const after = await h.templateText(f.after)
    const now = (await fs.exists(f.path)) ? await fs.read(f.path) : null
    if (now !== after) {
      kept++
      continue
    }
    // Through the trash, as every file a writer may want back (docs/files/never-lose-a-file.md).
    if (before === null) await trashAside(fs, f.path, 'undone')
    else await fs.write(f.path, before)
    undone.push({ path: f.path, before: after, after: before })
    done++
  }
  let project: { before: Record<string, unknown>; after: Record<string, unknown> } | null = null
  const text = await h.templateText(op.project)
  if (text) {
    const p = JSON.parse(text) as {
      before: Record<string, unknown>
      after: Record<string, unknown>
    }
    const patch: Record<string, unknown> = {}
    const now = vault.project as Record<string, unknown>
    for (const k of Object.keys(p.after)) {
      if (JSON.stringify(now[k]) !== JSON.stringify(p.after[k])) {
        kept++
        continue
      }
      patch[k] = p.before[k]
      done++
    }
    if (Object.keys(patch).length) {
      await vault.saveProject(patch as never)
      project = {
        before: Object.fromEntries(Object.keys(patch).map((k) => [k, p.after[k]])),
        after: patch,
      }
    }
  }
  await h.template(op.node, op.title, undone, project)
  return done && kept ? 'partial' : done ? 'done' : kept ? 'kept' : 'missing'
}

/** Takes back a change to an entry's file, merging what was written since, as for text. */
async function revertEntry(
  h: History,
  world: World,
  op: Extract<HistoryOp, { kind: 'entry' }>,
): Promise<Reverted> {
  const fs = world.fs
  const before = await h.entryText(op.before)
  const after = await h.entryText(op.after)
  if ((op.before && before === null) || (op.after && after === null)) return 'missing'
  const read = async (p: string) => {
    try {
      return (await fs.exists(p)) ? await fs.read(p) : null
    } catch {
      return null
    }
  }
  const was = op.was ?? op.path
  let result: Reverted
  if (after === null) {
    // Sent to the trash: back where it was, unless something is there now.
    if ((await read(was)) !== null) return 'kept'
    if (op.trashed && (await fs.exists(op.trashed))) {
      await takeFromTrash(fs, op.trashed)
      await fs.mkdir(dirnameOf(was))
      await fs.rename(op.trashed, was)
    } else if (before !== null) await fs.write(was, before)
    else return 'missing'
    await h.entry(op.node, op.title, { path: was, before: null, after: before })
    await world.scan()
    return 'done'
  }
  const now = await read(op.path)
  if (now === null) return 'missing'
  if (before === null) {
    // A new entry: undone by the trash, unless it was written on since.
    if (now !== after) return 'kept'
    const e = world.get(op.node)
    if (e) await world.trash(e.id)
    else return 'missing'
    return 'done'
  }
  if (now === after) {
    if (before !== now) await fs.write(op.path, before)
    result = 'done'
  } else {
    const m = merge3(after, now, before)
    if (m.text === now) result = 'kept'
    else {
      await fs.write(op.path, m.text)
      result = m.conflicts ? 'partial' : 'done'
    }
  }
  if (op.was && op.was !== op.path && !(await fs.exists(op.was))) await fs.rename(op.path, op.was)
  if (result !== 'kept')
    await h.entry(op.node, op.title, {
      path: op.was ?? op.path,
      was: op.path,
      before: now,
      after: (await read(op.was ?? op.path)) ?? now,
    })
  await world.scan()
  return result
}

const dirnameOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

/** The scenes, notes and folders an entry touched, without repeats. */
export function historyItems(e: HistoryEntry): { node: string; title: string }[] {
  const seen = new Map<string, string>()
  for (const op of e.ops) if (!seen.has(op.node)) seen.set(op.node, op.title)
  return [...seen].map(([node, title]) => ({ node, title }))
}

/** Words added less words removed, over the whole entry. */
export function historyWords(e: HistoryEntry): number {
  // A parked alternative's words are not the book's.
  return e.ops.reduce((s, o) => s + (o.kind === 'text' && !o.alt ? o.words : 0), 0)
}
