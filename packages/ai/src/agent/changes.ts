import {
  addLabels,
  createAlternative,
  deleteAlternative,
  findAlternative,
  listAlternatives,
  newId,
  readAlternative,
  saveAlternative,
  settleAlternative,
  updateAlternative,
  useAlternative,
  type AlternativeOrigin,
  type BinderNode,
  type Comment,
  type CommentTask,
  type Entry,
  type HistorySource,
} from '@shiro/core'
import type { Book } from './book'
import { findScene, isLocked } from './book'
import { readAllComments, writeAllComments } from './comments'
import type { GuardFinding } from './guards'
import { countWords, findAll, findOne } from './text'

/**
 * Change sets (AI System section 5): every turn's edits, with a title, the model and skills used,
 * and what is needed to undo them exactly. Text edits are stored as the quote they replaced and
 * the text Shiro wrote, so applying re-finds the quote in the current text and undoing re-finds
 * Shiro's text: if the writer has edited that passage since, it is left as the writer left it.
 */

export type Origin = 'generated' | 'assisted'

export type Op =
  | {
      kind: 'text'
      scene: string
      title: string
      /** Exact text replaced; empty with `at` for an insertion at the start or end. */
      old: string
      new: string
      /**
       * `plugin`: a plugin's suggestion, the writer's text, so the AI use report leaves it out.
       * `review`: suggestions already in the text accepted or rejected, nobody's new words.
       */
      origin: Origin | 'plugin' | 'review'
      /** For an insertion into an empty scene, the whole body. */
      full?: boolean
      /**
       * The words of `new` that are Shiro's when the rest is the writer's own text (a find and
       * replace across a scene): only these are logged and counted as Shiro's.
       */
      wrote?: string
      findings?: GuardFinding[]
      /** A parked alternative's text, by id, instead of the scene's. */
      alternative?: string
    }
  | {
      /** New text at one point, touching nothing around it (Write, the write tool). */
      kind: 'insert'
      scene: string
      title: string
      /** Up to 80 characters before and after the point, to find it again; empty at an edge. */
      before: string
      after: string
      /** Exactly what goes in, with the space or paragraph break that separates it. */
      text: string
      origin: Origin | 'plugin'
      findings?: GuardFinding[]
      /** A parked alternative's text, by id, instead of the scene's. */
      alternative?: string
    }
  | {
      kind: 'meta'
      scene: string
      title: string
      before: Record<string, unknown>
      after: Record<string, unknown>
    }
  | { kind: 'rename'; scene: string; before: string; after: string }
  | {
      kind: 'create-scene'
      scene: string
      title: string
      parent: string
      /** A chapter this change set creates first, by its op's index: `parent` is unknown till then. */
      parentOp?: number
      index?: number
      /** Its text, for scenes an importer proposes. */
      body?: string
      /** Its front matter to start with: synopsis, status and the other details. */
      meta?: Record<string, unknown>
    }
  | {
      kind: 'create-chapter'
      /** The chapter's stable folder id once created (its path changes as chapters move). */
      chapter: string
      title: string
      index?: number
      /** What the chapter is about. */
      summary?: string
      /** The part it goes in, by its stable folder id; the top of the book without one. */
      part?: string
    }
  | {
      kind: 'entry'
      entry: string
      name: string
      /** Null when Shiro created the entry. */
      before: { data: Record<string, unknown>; body: string } | null
      after: { data: Record<string, unknown>; body: string }
      /** A new entry's place: a folder of the writer's, a shelf. Its kind's folder by default. */
      where?: { folder?: string; shelf?: string; root?: boolean }
    }
  | {
      /** A scene's alternatives (the alternatives tool): one action on one of them. */
      kind: 'alternative'
      action: 'create' | 'update' | 'use' | 'delete' | 'settle'
      scene: string
      title: string
      /** The alternative's name: the new one's for create, else the one acted on. */
      name: string
      /** Its id: known when proposed, or once a create is applied. */
      alternative?: string
      /** create: where its text comes from (`current`, `empty`, an alternative) or the text. */
      from?: string
      text?: string
      note?: string
      pov?: string
      synopsis?: string
      origin?: AlternativeOrigin
      by?: string
      /** update: the fields it changes, before and after. */
      before?: AlternativeFields
      after?: AlternativeFields
      /** use and settle: the one in the book when proposed. */
      inBook?: string
      /** settle: keep the others as kept snapshots. */
      keep?: boolean
      /** delete and settle, once applied: what went, to bring back on undo. */
      removed?: RemovedAlternative[]
    }
  | { kind: 'memory'; before: string; after: string }
  | {
      /**
       * A comment Shiro adds on a passage or its reply in a thread, or a change to a comment: done
       * or open again, deleted, its text changed, made a task on the Worklist or taken off it (the
       * comments tool).
       */
      kind: 'comment'
      action: 'add' | 'reply' | 'resolve' | 'reopen' | 'delete' | 'edit' | 'task' | 'untask'
      scene: string
      title: string
      quote: string
      /** The comment's or reply's text: for edit, the new text. */
      text: string
      /** The thread a reply goes to, or the comment changed. */
      comment?: string
      /** A new comment that is also a task on the Worklist; for task, the task. */
      task?: CommentTask
      /** The comment made, once applied, for undo. */
      made?: string
      /** A change to a comment: the comment as it was, to tell a stale change and to undo it. */
      before?: Comment
    }
  | {
      /**
       * Anything else an outside agent asked to do in Manual (spec docs/agents/mcp.md section 3):
       * the tool call itself, run when the writer applies it, by the host the agent works on.
       */
      kind: 'action'
      tool: string
      input: Record<string, unknown>
      /** What it does, as the writer reads it in the review list. */
      summary: string
    }

export interface AlternativeFields {
  name?: string
  note?: string
  pov?: string
  synopsis?: string
}

export interface RemovedAlternative {
  name: string
  text: string
  note?: string
  pov?: unknown
  synopsis?: unknown
  inBook: boolean
}

/** The name the scene's own text takes when its first alternative is made (the same in French). */
export const originalName = (_b: Book) => 'Original'
/** A settled alternative's snapshot name (the same in French). */
const snapshotName = (_b: Book) => (n: string) => `${n} (alternative)`

/** An op's text: a parked alternative's, or the scene's. */
async function opBody(b: Book, op: { scene: string; alternative?: string }): Promise<string> {
  if (!op.alternative) return body(b, op.scene)
  return readAlternative(b.vault, op.scene, op.alternative)
}

/**
 * Saves an op's text. `from` is the text the change was made on (`opBody`): what the writer typed
 * and saved since it was read (a key pressed while the change landed) is merged in, where it was
 * written over before.
 */
async function saveOpBody(
  b: Book,
  op: { scene: string; alternative?: string },
  text: string,
  from: string,
): Promise<void> {
  if (!op.alternative) {
    const r = await b.vault.saveSceneMerged(op.scene, text, {}, { base: from })
    // Where both changed the same words, the change stands; the writer's are kept beside it.
    if (r.conflicts && r.theirs !== null)
      await b.vault.addSnapshot(r.node.id, r.theirs, new Date(), 'Other version').catch(() => {})
    return
  }
  // Shiro's words are not the writer's day.
  await saveAlternative(b.vault, op.scene, op.alternative, text, { record: false, base: from })
}

async function fieldsOf(b: Book, scene: string, id: string): Promise<AlternativeFields | null> {
  const a = findAlternative(await listAlternatives(b.vault, scene), id)
  if (!a) return null
  const meta = b.vault.node(scene)?.meta ?? {}
  const pov = a.inBook ? meta.pov : a.pov
  const synopsis = a.inBook ? meta.synopsis : a.synopsis
  return {
    name: a.name,
    note: a.note ?? '',
    pov: typeof pov === 'string' ? pov : '',
    synopsis: typeof synopsis === 'string' ? synopsis : '',
  }
}

async function applyAlternative(
  b: Book,
  cs: ChangeSet,
  op: Extract<Op, { kind: 'alternative' }>,
): Promise<'applied' | 'stale' | 'refused'> {
  const v = b.vault
  if (!findScene(b, op.scene)) return 'stale'
  const list = await listAlternatives(v, op.scene)
  const target =
    op.action === 'create' ? undefined : findAlternative(list, op.alternative ?? op.name)
  if (op.action !== 'create' && !target) return 'stale'
  switch (op.action) {
    case 'create': {
      if (findAlternative(list, op.name)) return 'stale'
      const made = await createAlternative(v, op.scene, {
        name: op.name,
        ...(op.note ? { note: op.note } : {}),
        ...(op.text !== undefined ? { text: op.text } : { from: op.from ?? 'current' }),
        origin:
          op.origin ??
          (cs.source === 'agent' ? 'agent' : cs.source === 'plugin' ? 'plugin' : 'shiro'),
        ...(op.by ? { by: op.by } : {}),
        ...(op.pov ? { pov: op.pov } : {}),
        ...(op.synopsis ? { synopsis: op.synopsis } : {}),
        currentName: originalName(b),
      })
      op.alternative = made.id
      if (op.text?.trim())
        await recordOrigin(
          b,
          { scene: op.scene, origin: 'generated', text: op.text, alternative: made.id },
          cs,
        )
      break
    }
    case 'update': {
      const now = await fieldsOf(b, op.scene, target!.id)
      for (const [k, was] of Object.entries(op.before ?? {}))
        if (now?.[k as keyof AlternativeFields] !== was) return 'stale'
      await updateAlternative(v, op.scene, target!.id, op.after ?? {})
      break
    }
    case 'use':
      if (target!.inBook) return 'stale'
      if (op.inBook && list.find((a) => a.inBook)?.id !== op.inBook) return 'stale'
      await useAlternative(v, op.scene, target!.id)
      break
    case 'delete':
      if (target!.inBook) return 'stale'
      op.removed = [await removed(b, op.scene, target!.id)]
      await deleteAlternative(v, op.scene, target!.id)
      break
    case 'settle': {
      if (op.inBook && list.find((a) => a.inBook)?.id !== op.inBook) return 'stale'
      op.removed = []
      for (const a of list) op.removed.push(await removed(b, op.scene, a.id))
      await settleAlternative(v, op.scene, target!.id, {
        keep: op.keep !== false,
        snapshotName: snapshotName(b),
      })
      break
    }
  }
  b.hooks?.changed?.(op.scene, [])
  b.hooks?.alternativesChanged?.(op.scene)
  return 'applied'
}

async function removed(b: Book, scene: string, id: string): Promise<RemovedAlternative> {
  const a = findAlternative(await listAlternatives(b.vault, scene), id)!
  const meta = b.vault.node(scene)?.meta ?? {}
  return {
    name: a.name,
    text: await readAlternative(b.vault, scene, id),
    ...(a.note ? { note: a.note } : {}),
    pov: a.inBook ? meta.pov : a.pov,
    synopsis: a.inBook ? meta.synopsis : a.synopsis,
    inBook: a.inBook,
  }
}

/** Takes back one applied alternative op. False when the writer changed it since. */
async function undoAlternative(
  b: Book,
  op: Extract<Op, { kind: 'alternative' }>,
): Promise<boolean> {
  const v = b.vault
  if (!v.node(op.scene)) return false
  const list = await listAlternatives(v, op.scene)
  const a = op.alternative ? findAlternative(list, op.alternative) : undefined
  let done = false
  switch (op.action) {
    case 'create':
      if (a && !a.inBook) {
        await deleteAlternative(v, op.scene, a.id)
        done = true
      }
      break
    case 'update': {
      if (!a) break
      const now = await fieldsOf(b, op.scene, a.id)
      const same = Object.entries(op.after ?? {}).every(
        ([k, x]) => (now?.[k as keyof AlternativeFields] ?? '') === (x ?? ''),
      )
      if (!same) break
      await updateAlternative(v, op.scene, a.id, op.before ?? {})
      done = true
      break
    }
    case 'use': {
      const back = op.inBook ? findAlternative(list, op.inBook) : undefined
      if (a?.inBook && back) {
        await useAlternative(v, op.scene, back.id)
        done = true
      }
      break
    }
    case 'delete':
    case 'settle': {
      const gone = (op.removed ?? []).filter((r) => !findAlternative(list, r.name))
      if (!gone.length) break
      // With no alternatives left, the scene's text is the one settled on: it keeps that name.
      const settled =
        op.action === 'settle' ? (op.removed ?? []).find((r) => r.name === op.name) : null
      for (const r of gone) {
        if (settled && r.name === settled.name) continue
        await createAlternative(v, op.scene, {
          name: r.name,
          text: r.text,
          ...(r.note ? { note: r.note } : {}),
          ...(r.pov !== undefined ? { pov: r.pov } : {}),
          ...(r.synopsis !== undefined ? { synopsis: r.synopsis } : {}),
          origin: 'typed',
          currentName: settled?.name ?? originalName(b),
        })
      }
      const was = (op.removed ?? []).find((r) => r.inBook)
      const now = await listAlternatives(v, op.scene)
      const wasThere = was ? findAlternative(now, was.name) : undefined
      if (wasThere && !wasThere.inBook) await useAlternative(v, op.scene, wasThere.id)
      done = true
      break
    }
  }
  if (done) {
    b.hooks?.changed?.(op.scene, [])
    b.hooks?.alternativesChanged?.(op.scene)
  }
  return done
}

export type ChangeState = 'proposed' | 'applied' | 'undone' | 'rejected' | 'stale'

export interface ChangeSet {
  id: string
  title: string
  ops: Op[]
  /** Per op, for proposals: applied, rejected or still waiting. */
  opState: ('waiting' | 'applied' | 'rejected' | 'stale')[]
  state: ChangeState
  model: string
  skills: string[]
  at: string
  findings: GuardFinding[]
  /** Scenes snapshotted before the first edit. */
  snapshots: string[]
  /** Who made it, for the project's history: Shiro unless an outside agent or a plugin did. */
  source?: HistorySource
  /** The ops the last undo took back, by index: what a redo puts in place again. */
  undone?: number[]
}

/** Makes what `fn` does to the vault the change set's one entry in the project's history. */
function inHistory<T>(b: Book, cs: ChangeSet, undo: boolean, fn: () => Promise<T>): Promise<T> {
  const source = cs.source ?? 'shiro'
  return b.vault.history.batch(
    {
      key: `${undo ? 'undo:' : ''}${cs.id}`,
      what: undo ? 'shiroUndo' : source === 'shiro' ? 'shiro' : source,
      label: cs.title,
      source: undo ? 'writer' : source,
    },
    fn,
  )
}

export function newChangeSet(title: string, model: string, skills: string[] = []): ChangeSet {
  return {
    id: newId(),
    title,
    ops: [],
    opState: [],
    state: 'proposed',
    model,
    skills,
    at: new Date().toISOString(),
    findings: [],
    snapshots: [],
  }
}

export interface ApplyReport {
  applied: number
  stale: number
  refused: string[]
  /** Why nothing was applied: the one change asked for no longer waits (`applyProposal`). */
  skipped?: string
}

/**
 * Runs an action op's tool call where the agent's host lives (the app's own MCP host, or Shiro
 * Cloud for a cloud agent). Without one, action ops wait.
 */
export type ActionRunner = (
  tool: string,
  input: Record<string, unknown>,
) => Promise<{ ok: boolean; text: string }>

async function body(b: Book, scene: string): Promise<string> {
  await b.hooks?.flush?.(scene)
  return (await b.vault.readScene(scene)).body
}

async function snapshot(b: Book, cs: ChangeSet, scene: string) {
  if (cs.snapshots.includes(scene)) return
  await b.hooks?.flush?.(scene)
  // An outside agent's change is named for the agent ("Before Claude’s change", shown in the
  // writer's language by the app's snapshotLabel).
  await b.vault.takeSnapshot(
    scene,
    cs.source === 'agent' ? `Before ${cs.model}’s change` : `Shiro: ${cs.title}`,
  )
  cs.snapshots.push(scene)
}

/** Lands one op. Text ops re-find their quote in the current text; a missing quote is stale. */
export function applyOp(
  b: Book,
  cs: ChangeSet,
  i: number,
  run?: ActionRunner,
): Promise<'applied' | 'stale' | 'refused' | 'waiting'> {
  const op = cs.ops[i]!
  if (op.kind === 'action') {
    if (!run) return Promise.resolve('waiting')
    return run(op.tool, op.input).then((r) => (r.ok ? 'applied' : 'refused'))
  }
  return inHistory(b, cs, false, () => applyOpNow(b, cs, i)).then((r) => {
    if (r === 'applied' && OUTLINE_OPS.has(op.kind)) b.hooks?.outlineChanged?.()
    return r
  })
}

/** The ops that change the book's outline, not only a scene's text or details. */
const OUTLINE_OPS = new Set<Op['kind']>(['create-chapter', 'create-scene', 'rename'])

async function applyOpNow(
  b: Book,
  cs: ChangeSet,
  i: number,
): Promise<'applied' | 'stale' | 'refused'> {
  const op = cs.ops[i]!
  if ('scene' in op && op.kind !== 'create-scene' && isLocked(b, op.scene)) return 'refused'
  switch (op.kind) {
    case 'text': {
      const node = findScene(b, op.scene)
      if (!node) return 'stale'
      let cur: string
      try {
        cur = await opBody(b, op)
      } catch {
        return 'stale'
      }
      let next: string
      if (op.full) {
        if (cur.trim() && cur.trim() !== op.old.trim()) return 'stale'
        next = op.new
      } else {
        const hit = findOne(cur, op.old)
        if (!hit.ok) return 'stale'
        next = cur.slice(0, hit.match.from) + op.new + cur.slice(hit.match.to)
      }
      if (!op.alternative) await snapshot(b, cs, op.scene)
      await saveOpBody(b, op, next, cur)
      if (op.origin !== 'plugin' && op.origin !== 'review') await recordOrigin(b, op, cs)
      if (op.alternative) b.hooks?.changed?.(op.scene, [added(op)])
      else b.hooks?.changed?.(op.scene, [added(op)], [{ old: op.old, new: op.new }])
      if (op.alternative) b.hooks?.alternativesChanged?.(op.scene)
      return 'applied'
    }
    case 'insert': {
      if (!findScene(b, op.scene)) return 'stale'
      let cur: string
      try {
        cur = await opBody(b, op)
      } catch {
        return 'stale'
      }
      const at = insertionPoint(cur, op.before, op.after)
      if (at === null) return 'stale'
      if (!op.alternative) await snapshot(b, cs, op.scene)
      await saveOpBody(b, op, cur.slice(0, at) + op.text + cur.slice(at), cur)
      if (op.origin !== 'plugin') await recordOrigin(b, op, cs)
      if (op.alternative) b.hooks?.changed?.(op.scene, [op.text.trim()])
      else b.hooks?.changed?.(op.scene, [op.text.trim()], [{ old: '', new: op.text.trim() }])
      if (op.alternative) b.hooks?.alternativesChanged?.(op.scene)
      return 'applied'
    }
    case 'alternative':
      return applyAlternative(b, cs, op)
    case 'meta':
      // null clears a detail: the key leaves the front matter rather than staying as `null`.
      await b.vault.updateMeta(
        op.scene,
        Object.fromEntries(Object.entries(op.after).map(([k, x]) => [k, x ?? undefined])),
      )
      // A label the project does not have yet joins its list, with the next colour.
      if (typeof op.after.label === 'string' && op.after.label.trim())
        await addLabels(b.vault, [op.after.label])
      b.hooks?.changed?.(op.scene, [])
      return 'applied'
    case 'rename':
      await b.vault.rename(op.scene, op.after)
      return 'applied'
    case 'create-scene': {
      if (op.parentOp !== undefined) {
        const ch = cs.ops[op.parentOp]
        if (ch?.kind !== 'create-chapter') return 'stale'
        // Applying a scene on its own lands the chapter it goes in first.
        if (cs.opState[op.parentOp] === 'waiting') {
          const r = await applyOpNow(b, cs, op.parentOp)
          cs.opState[op.parentOp] =
            r === 'applied' ? 'applied' : r === 'stale' ? 'stale' : 'rejected'
        }
        const made = cs.opState[op.parentOp] === 'applied' ? chapterNode(b, ch.chapter) : undefined
        if (!made) return 'stale'
        op.parent = made.id
      }
      if (!b.vault.node(op.parent)) return 'stale'
      const n = await b.vault.createScene(op.parent, op.title, op.index, op.body, op.meta)
      if (typeof op.meta?.label === 'string' && op.meta.label.trim())
        await addLabels(b.vault, [op.meta.label])
      op.scene = n.id
      return 'applied'
    }
    case 'create-chapter': {
      // The part by its stable id: its path changes when it is renamed or another moves before it.
      const parent = op.part ? chapterNode(b, op.part) : b.vault.manuscript
      if (!parent) return 'stale'
      const n = await b.vault.createFolder(parent.id, op.title, op.index)
      if (op.summary?.trim()) await b.vault.updateFolder(n.id, { summary: op.summary })
      op.chapter = await b.vault.folderId(n.id)
      return 'applied'
    }
    case 'entry': {
      const w = b.world
      if (!w) return 'refused'
      const e = w.get(op.entry)
      if (!e) {
        const kind = (op.after.data.type as Entry['kind']) ?? 'custom'
        const created = await w.create(kind, op.name, stripMeta(op.after.data), op.where ?? {})
        if (op.after.body) await w.update(created.id, {}, op.after.body)
        op.entry = created.id
      } else {
        if (e.data.locked === true) return 'refused'
        // Only what the op changes, and only where the entry is still as the op found it: notes
        // or fields the writer changed while the proposal waited are theirs.
        const step = entryStep(e, op.before ?? { data: {}, body: '' }, op.after)
        if (step.clash) return 'stale'
        await w.update(e.id, step.patch, step.body)
      }
      b.hooks?.worldChanged?.()
      return 'applied'
    }
    case 'memory':
      await writeMemory(b, op.after)
      return 'applied'
    case 'comment': {
      const list = await readAllComments(b)
      const at = new Date().toISOString()
      const author = commentAuthor(cs)
      if (op.action === 'reply') {
        const c = list.find((x) => x.id === op.comment)
        if (!c) return 'stale'
        c.replies = [...(c.replies ?? []), { author, text: op.text, at }]
        op.made = at
      } else if (op.action === 'add') {
        // A scene's text, or a Carnet page's: the passage must still be there.
        const text = b.vault.node(op.scene)
          ? b.vault.bodyOf(op.scene)
          : (b.world?.get(op.scene)?.body ?? '')
        if (op.quote && !findAll(text, op.quote).length) return 'stale'
        const id = `s-${newId()}`
        list.push({
          id,
          doc: op.scene,
          quote: op.quote,
          text: op.text,
          author,
          // An outside agent's comment stays private to the writer until shared, as Shiro's does.
          source: 'shiro',
          shiro: {
            action: cs.source === 'agent' ? 'agent' : 'chat',
            model: cs.model,
            askedBy: b.hooks?.writer?.() ?? 'me',
          },
          at,
          ...(op.task ? { task: op.task } : {}),
        })
        op.made = id
      } else {
        const c = list.find((x) => x.id === op.comment)
        // Changed since it was proposed: the writer's version stands.
        if (!c || (op.before && c.text !== op.before.text)) return 'stale'
        if (op.action === 'delete') list.splice(list.indexOf(c), 1)
        else changeComment(c, op)
      }
      await writeAllComments(b, list)
      return 'applied'
    }
    case 'action':
      // Run by applyOp with the host's runner, never inside the book's own history entry.
      return 'refused'
  }
}

/** Who a comment or reply is by: an outside agent by its own name, else Shiro. */
export function commentAuthor(cs: Pick<ChangeSet, 'source' | 'model'>): string {
  return cs.source === 'agent' && cs.model ? cs.model : 'Shiro'
}

/** Makes one change to a comment: done or open, its text, its task. */
function changeComment(c: Comment, op: Extract<Op, { kind: 'comment' }>) {
  if (op.action === 'resolve') c.resolved = true
  else if (op.action === 'reopen') delete c.resolved
  else if (op.action === 'edit') c.text = op.text
  else if (op.action === 'task') c.task = { ...(op.before?.task ?? {}), ...(op.task ?? {}) }
  else if (op.action === 'untask') delete c.task
}

/** A manuscript folder by its stable folder id. */
export function chapterNode(b: Book, folderId: string): BinderNode | undefined {
  const walk = (n: BinderNode): BinderNode | undefined => {
    for (const c of n.children) {
      if (c.kind !== 'folder') continue
      if (c.folderId === folderId) return c
      const deeper = walk(c)
      if (deeper) return deeper
    }
    return undefined
  }
  return walk(b.vault.manuscript)
}

function stripMeta(d: Record<string, unknown>) {
  const rest = { ...d }
  for (const k of ['id', 'type', 'name']) delete rest[k]
  return rest
}

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Notes are the same whatever blank lines end them: a file always ends in one line break. */
const sameNotes = (a: string, b: string) => a.trimEnd() === b.trimEnd()

/**
 * What takes an entry from one side of an op to the other, on the entry as it is now: the fields
 * and the notes the two sides differ in, where the entry still reads as `from`. A field or the
 * notes that are neither as `from` nor already as `to` were changed by the writer since: they are
 * left alone and `clash` says so. Everything the op never touched is never written.
 */
function entryStep(
  e: { data: Record<string, unknown>; body: string },
  from: { data: Record<string, unknown>; body: string },
  to: { data: Record<string, unknown>; body: string },
): { patch: Record<string, unknown>; body?: string; clash: boolean } {
  const a = stripMeta(from.data)
  const b = stripMeta(to.data)
  const patch: Record<string, unknown> = {}
  let clash = false
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (sameValue(a[k], b[k])) continue
    if (sameValue(e.data[k], a[k])) patch[k] = b[k]
    else if (!sameValue(e.data[k], b[k])) clash = true
  }
  let body: string | undefined
  if (!sameNotes(from.body, to.body)) {
    if (sameNotes(e.body, from.body)) body = to.body
    else if (!sameNotes(e.body, to.body)) clash = true
  }
  return { patch, ...(body !== undefined ? { body } : {}), clash }
}

/**
 * Where `before` ends and `after` starts in `text`: at the start or the end when one is empty,
 * else the one place where both meet. Null when the writer changed the text around it.
 */
export function insertionPoint(text: string, before: string, after: string): number | null {
  const b = before.trim()
  const a = after.trim()
  if (!b && !a) return text.length
  if (!b) {
    const hits = findAll(text, a)
    return hits.length ? hits[0]!.from : null
  }
  const hits = findAll(text, b)
  const fits = hits.filter((h) => {
    if (!a) return !text.slice(h.to).trim() || hits.length === 1
    return findAll(text.slice(h.to, h.to + a.length + 40), a).some(
      (x) => !text.slice(h.to, h.to + x.from).trim(),
    )
  })
  return fits.length === 1 ? fits[0]!.to : fits.length ? fits[fits.length - 1]!.to : null
}

function added(op: Extract<Op, { kind: 'text' }> | Extract<Op, { kind: 'insert' }>): string {
  if (op.kind === 'insert') return op.text.trim()
  if (op.wrote !== undefined) return op.wrote
  // The passage Shiro wrote, without the anchor it was inserted next to.
  if (op.old && op.new.startsWith(op.old)) return op.new.slice(op.old.length).trim()
  if (op.old && op.new.endsWith(op.old)) return op.new.slice(0, -op.old.length).trim()
  return op.new
}

/** Applies every waiting op. Used for Auto, and for Apply all in Manual. */
export async function applyAll(b: Book, cs: ChangeSet, run?: ActionRunner): Promise<ApplyReport> {
  const r = await inHistory(b, cs, false, () => applyAllNow(b, cs))
  // Actions run after the book's own ops, each through its host, outside this history entry.
  for (let i = 0; i < cs.ops.length; i++) {
    if (cs.opState[i] !== 'waiting' || cs.ops[i]!.kind !== 'action' || !run) continue
    const res = await applyOp(b, cs, i, run)
    if (res === 'applied') {
      cs.opState[i] = 'applied'
      r.applied++
    } else if (res === 'refused') {
      cs.opState[i] = 'rejected'
      r.refused.push(opTarget(cs.ops[i]!))
    }
  }
  settle(cs)
  return r
}

async function applyAllNow(b: Book, cs: ChangeSet): Promise<ApplyReport> {
  const r: ApplyReport = { applied: 0, stale: 0, refused: [] }
  for (let i = 0; i < cs.ops.length; i++) {
    if (cs.opState[i] !== 'waiting' || cs.ops[i]!.kind === 'action') continue
    const res = await applyOp(b, cs, i)
    if (res === 'waiting') continue
    if (res === 'applied') {
      cs.opState[i] = 'applied'
      r.applied++
    } else if (res === 'stale') {
      cs.opState[i] = 'stale'
      r.stale++
    } else {
      cs.opState[i] = 'rejected'
      r.refused.push(opTarget(cs.ops[i]!))
    }
  }
  settle(cs)
  return r
}

export function settle(cs: ChangeSet) {
  const s = cs.opState
  if (s.every((x) => x === 'rejected')) cs.state = 'rejected'
  else if (s.some((x) => x === 'waiting')) cs.state = 'proposed'
  else if (s.some((x) => x === 'applied')) cs.state = 'applied'
  else cs.state = 'stale'
}

export function opTarget(op: Op): string {
  return op.kind === 'entry'
    ? op.name
    : op.kind === 'create-chapter'
      ? op.title
      : op.kind === 'action'
        ? op.summary
        : op.kind === 'memory'
          ? 'memory'
          : 'scene' in op
            ? op.scene
            : ''
}

export interface UndoReport {
  undone: number
  /** Passages the writer edited after Shiro changed them, left as they are. */
  kept: number
}

/** Reverses a change set's applied ops, newest first. */
export async function undoChangeSet(b: Book, cs: ChangeSet): Promise<UndoReport> {
  const outline = cs.ops.some((op, i) => cs.opState[i] === 'applied' && OUTLINE_OPS.has(op.kind))
  const r = await inHistory(b, cs, true, () => undoChangeSetNow(b, cs))
  if (outline) b.hooks?.outlineChanged?.()
  return r
}

async function undoChangeSetNow(b: Book, cs: ChangeSet): Promise<UndoReport> {
  const r: UndoReport = { undone: 0, kept: 0 }
  const took: number[] = []
  for (let i = cs.ops.length - 1; i >= 0; i--) {
    if (cs.opState[i] !== 'applied') continue
    const op = cs.ops[i]!
    let ok = true
    switch (op.kind) {
      case 'text': {
        let cur: string
        try {
          cur = await opBody(b, op)
        } catch {
          ok = false
          break
        }
        if (op.full && cur === op.new) await saveOpBody(b, op, op.old, cur)
        else {
          const hit = findOne(cur, op.new)
          if (!hit.ok) ok = false
          else
            await saveOpBody(
              b,
              op,
              cur.slice(0, hit.match.from) + op.old + cur.slice(hit.match.to),
              cur,
            )
        }
        if (ok) b.hooks?.changed?.(op.scene, [])
        break
      }
      case 'insert': {
        let cur: string
        try {
          cur = await opBody(b, op)
        } catch {
          ok = false
          break
        }
        const hit = findOne(cur, op.text.trim())
        if (!hit.ok) ok = false
        else {
          // Takes the separator that came with it too.
          const lead = op.text.length - op.text.trimStart().length
          let from = hit.match.from
          while (from > 0 && hit.match.from - from < lead && /\s/.test(cur[from - 1]!)) from--
          await saveOpBody(b, op, cur.slice(0, from) + cur.slice(hit.match.to), cur)
          b.hooks?.changed?.(op.scene, [])
        }
        break
      }
      case 'meta': {
        // Each detail Shiro set goes back, unless the writer has changed it since.
        const now = b.vault.node(op.scene)?.meta ?? {}
        const back: Record<string, unknown> = {}
        for (const k of Object.keys(op.after)) {
          if (sameValue(now[k], op.after[k] ?? undefined)) back[k] = op.before[k] ?? undefined
          else if (!sameValue(now[k], op.before[k] ?? undefined)) ok = false
        }
        if (Object.keys(back).length) await b.vault.updateMeta(op.scene, back)
        b.hooks?.changed?.(op.scene, [])
        break
      }
      case 'rename':
        await b.vault.rename(op.scene, op.before)
        break
      case 'create-scene':
        if (b.vault.node(op.scene)) await b.vault.trash(op.scene)
        break
      case 'create-chapter': {
        // Its scenes went first (newest first); one the writer put in since keeps it.
        const n = chapterNode(b, op.chapter)
        if (n?.children.length) ok = false
        else if (n) await b.vault.trash(n.id)
        break
      }
      case 'entry': {
        const w = b.world
        if (!w) break
        if (!op.before) await w.trash(op.entry)
        else {
          const e = w.get(op.entry)
          if (e) {
            // What Shiro changed goes back; what the writer wrote or changed since stays.
            const step = entryStep(e, op.after, op.before)
            await w.update(e.id, step.patch, step.body)
            if (step.clash) ok = false
          }
        }
        b.hooks?.worldChanged?.()
        break
      }
      case 'memory':
        if ((await readMemory(b)) === op.after) await writeMemory(b, op.before)
        else ok = false
        break
      case 'alternative':
        ok = await undoAlternative(b, op)
        break
      case 'comment': {
        const list = await readAllComments(b)
        if (op.action === 'add')
          await writeAllComments(
            b,
            list.filter((c) => c.id !== op.made),
          )
        else if (op.action === 'reply') {
          const c = list.find((x) => x.id === op.comment)
          const author = commentAuthor(cs)
          if (c)
            c.replies = (c.replies ?? []).filter((r) => !(r.author === author && r.at === op.made))
          await writeAllComments(b, list)
        } else ok = await undoComment(b, op, list)
        break
      }
      case 'action':
        // What an action did lives outside the book's change set: its own tool undoes it.
        ok = false
        break
    }
    if (ok) {
      cs.opState[i] = 'rejected'
      took.push(i)
      r.undone++
    } else r.kept++
  }
  cs.state = 'undone'
  cs.undone = took
  return r
}

/**
 * Takes back a change to a comment: a deleted one comes back, the others get back what the change
 * took, unless the writer changed that again since.
 */
async function undoComment(
  b: Book,
  op: Extract<Op, { kind: 'comment' }>,
  list: Comment[],
): Promise<boolean> {
  const was = op.before
  if (!was) return false
  const c = list.find((x) => x.id === op.comment)
  if (op.action === 'delete') {
    if (c) return false
    list.push(was)
  } else {
    if (!c) return false
    const now = { ...c }
    changeComment(now, op)
    const same = (k: 'resolved' | 'text' | 'task') =>
      JSON.stringify(c[k]) === JSON.stringify(now[k])
    const key =
      op.action === 'edit'
        ? 'text'
        : op.action === 'task' || op.action === 'untask'
          ? 'task'
          : 'resolved'
    if (!same(key)) return false
    if (was[key] === undefined) delete c[key]
    else Object.assign(c, { [key]: was[key] })
  }
  await writeAllComments(b, list)
  return true
}

// ---------------------------------------------------------------- memory and provenance

export const MEMORY_FILE = '.shiro/memory.md'

export async function readMemory(b: Book): Promise<string> {
  const fs = b.vault.fs
  return (await fs.exists(MEMORY_FILE)) ? fs.read(MEMORY_FILE) : ''
}

export async function writeMemory(b: Book, text: string) {
  await b.vault.fs.write(MEMORY_FILE, text)
  b.hooks?.worldChanged?.()
}

/**
 * The AI use report's log (AI System section 10): one line per accepted passage, with its
 * origin. Generated text stays generated however much the writer edits it later.
 */
export const PROVENANCE_FILE = '.shiro/provenance.jsonl'

async function recordOrigin(
  b: Book,
  op:
    | Extract<Op, { kind: 'text' }>
    | Extract<Op, { kind: 'insert' }>
    | { scene: string; origin: Origin; text: string; alternative: string },
  cs: ChangeSet,
) {
  const fs = b.vault.fs
  const text = 'kind' in op ? added(op) : op.text.trim()
  const line = JSON.stringify({
    at: new Date().toISOString(),
    scene: op.scene,
    origin: op.origin,
    words: countWords(text),
    text,
    model: cs.model,
    skills: cs.skills,
    change: cs.id,
    // Text in an alternative: in the AI use report only while that alternative is in the book.
    ...(op.alternative ? { alternative: op.alternative } : {}),
  })
  const prev = (await fs.exists(PROVENANCE_FILE)) ? await fs.read(PROVENANCE_FILE) : ''
  await fs.write(PROVENANCE_FILE, `${prev}${line}\n`)
  // Today's tally tells Shiro's words from the writer's own: the goal and the streak count theirs.
  // Words in an alternative not in the book were never counted today, so none of them is Shiro's.
  if (!op.alternative) await b.vault.recordAiWords(countWords(text))
}

/**
 * Logs text the writer accepted from Write or Rewrite in the editor (ghost text, inline
 * changes), which never went through a change set.
 */
export async function logAccepted(
  b: Book,
  entry: {
    scene: string
    text: string
    origin: Origin
    model: string
    skills?: string[]
    /** Kept as this alternative of the scene, not in the book (docs/alternatives). */
    alternative?: string
  },
) {
  const fs = b.vault.fs
  const line = JSON.stringify({
    at: new Date().toISOString(),
    scene: entry.scene,
    origin: entry.origin,
    words: countWords(entry.text),
    text: entry.text.trim(),
    model: entry.model,
    skills: entry.skills ?? [],
    change: null,
    ...(entry.alternative ? { alternative: entry.alternative } : {}),
  })
  const prev = (await fs.exists(PROVENANCE_FILE)) ? await fs.read(PROVENANCE_FILE) : ''
  await fs.write(PROVENANCE_FILE, `${prev}${line}\n`)
  // Kept as an alternative, the words were not today's writing: none of them counts as Shiro's.
  if (!entry.alternative) await b.vault.recordAiWords(countWords(entry.text))
}
