import {
  historyItems,
  historyWords,
  undoHistory,
  type HistoryEntry,
  type HistoryOp,
} from '@shiro/core'
import { z } from 'zod'
import { isHidden, isLocked, type Book } from './book'
import { asks, clip, fail, ok, tool } from './toolkit'

/**
 * The project's change history (docs/history): every change to the book as one entry, with who
 * made it (the writer or a co-author, Shiro, an outside agent, a plugin), what it touched and when.
 * An agent lists and reads entries, and undoes one, which always asks the writer. Changes to what
 * the writer hid from Shiro are left out, and an entry that touches one is not an agent's to undo.
 */

/** Whether an op is about something the writer keeps from Shiro. */
function hiddenOp(b: Book, op: HistoryOp): boolean {
  if (op.kind === 'entry') return b.world?.get(op.node)?.include === 'never'
  if (op.kind === 'whiteboard' || op.kind === 'reading') return false
  return isHidden(b, op.node)
}

const visibleOps = (b: Book, e: HistoryEntry) => e.ops.filter((o) => !hiddenOp(b, o))

const WHO: Record<HistoryEntry['source'], string> = {
  writer: 'the writer',
  shiro: 'Shiro',
  agent: 'an agent',
  plugin: 'a plugin',
}

function who(e: HistoryEntry): string {
  if (e.source === 'writer') return e.by ? e.by : WHO.writer
  // An agent's or plugin's change carries its name in the label ("Claude: edit").
  if ((e.source === 'agent' || e.source === 'plugin') && e.label) {
    const name = e.label.split(':')[0]!.trim()
    return `${e.source === 'agent' ? 'the agent' : 'the plugin'} ${name}`
  }
  return WHO[e.source]
}

/** One op in a few words. */
function opLine(op: HistoryOp): string {
  switch (op.kind) {
    case 'text':
      return `${op.alt ? 'an alternative of ' : ''}${op.title}: ${op.words >= 0 ? '+' : ''}${op.words} words${op.typing ? ', typed' : ''}`
    case 'meta':
      return `${op.title}: ${op.changes.map((c) => c.key).join(', ')}`
    case 'rename':
      return `renamed ${op.before} to ${op.after}`
    case 'move':
      return `moved ${op.title} from ${op.from.title} to ${op.to.title}`
    case 'arrange':
      return `reordered ${op.title}`
    case 'create':
      return `made the ${op.nodeKind} ${op.title}`
    case 'trash':
      return `deleted the ${op.nodeKind} ${op.title}`
    case 'alternative':
      return `alternative ${op.name} of ${op.title}: ${op.action}`
    case 'entry':
      return `${op.before === null ? 'made' : op.after === null ? 'deleted' : 'changed'} the entry ${op.title}`
    case 'whiteboard':
      return `whiteboard ${op.title}: ${op.cards >= 0 ? '+' : ''}${op.cards} cards`
    case 'reading':
      return `reading ${op.title}`
    case 'template':
      return `the template ${op.title}: ${op.files.map((f) => f.path).join(', ') || 'no files'}${op.project ? ', and settings' : ''}`
  }
}

const value = (x: unknown) =>
  x === undefined ? '(none)' : clip(Array.isArray(x) ? x.join(', ') : String(x))

/** One op in full, for read: the text taken out and put in, the fields before and after. */
async function opDetail(b: Book, op: HistoryOp): Promise<string> {
  if (op.kind === 'text') {
    const t = await b.vault.history.texts(op)
    if (!t) return `${opLine(op)} (its text is no longer kept)`
    const removed = t.before.slice(op.p, t.before.length - op.s)
    const cut = (s: string) => (s.length > 600 ? `${s.slice(0, 600)}…` : s)
    return `${opLine(op)}\n  − ${cut(removed.trim()) || '(nothing)'}\n  + ${cut(op.mid.trim()) || '(nothing)'}`
  }
  if (op.kind === 'meta')
    return `${op.title}:\n${op.changes.map((c) => `  ${c.key}: ${value(c.from)} → ${value(c.to)}`).join('\n')}`
  return opLine(op)
}

function entryLine(b: Book, e: HistoryEntry): string {
  const ops = visibleOps(b, e)
  const items = historyItems({ ...e, ops })
  const words = historyWords({ ...e, ops })
  const when = e.end.slice(0, 16).replace('T', ' ')
  const label = e.what === 'undo' ? `undo of ${e.undoes ?? 'a change'}` : (e.label ?? e.what ?? '')
  return `[${e.id}] ${when} · ${who(e)}${label ? ` · ${clip(label)}` : ''}: ${items
    .slice(0, 6)
    .map((x) => x.title)
    .join(
      ', ',
    )}${items.length > 6 ? ` and ${items.length - 6} more` : ''}${words ? ` (${words > 0 ? '+' : ''}${words} words)` : ''}${e.undoneBy ? ' (undone)' : ''}`
}

const schema = z.object({
  action: z.enum(['list', 'read', 'undo']),
  id: z.string().optional().describe('For read and undo: the entry, by the id list gives.'),
  who: z
    .enum(['writer', 'shiro', 'agent', 'plugin'])
    .optional()
    .describe(
      'For list: only changes made by the writer (and co-authors), Shiro, agents or plugins.',
    ),
  scene: z
    .string()
    .optional()
    .describe('For list: only changes to this scene, chapter or note (id or title).'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('For list: how many, newest first (20).'),
})

const history = tool({
  name: 'history',
  description:
    "The project's change history: every change to the book as one entry, with who made it (the writer or a co-author, Shiro, an outside agent, a plugin), what it touched and when, newest first. list (filter by who and scene), read one entry (the words taken out and put in, the details before and after), or undo one: the change is taken back, and what was written since stays. Undo always asks the writer.",
  schema,
  async run(i, ctx) {
    const b = ctx.book
    const h = b.vault.history
    const all = (await h.list({ fresh: true })).filter((e) => visibleOps(b, e).length)
    if (i.action === 'list') {
      let node: string | null = null
      if (i.scene) {
        const t = i.scene.trim().toLowerCase()
        const n =
          b.vault.node(i.scene) ?? b.vault.documents().find((d) => d.title.toLowerCase() === t)
        if (!n || isHidden(b, n.id)) return fail(`No scene "${i.scene}".`)
        node = n.id
      }
      const shown = all
        .filter((e) => !i.who || e.source === i.who)
        .filter((e) => !node || visibleOps(b, e).some((o) => o.node === node))
        .slice(0, i.limit ?? 20)
      return ok(
        shown.map((e) => entryLine(b, e)).join('\n') || 'No changes in the history.',
        `Listed ${shown.length} changes`,
      )
    }
    const e = all.find((x) => x.id === i.id)
    if (!e) return fail(`No change ${i.id ?? ''} in the history. List it for ids.`)
    if (i.action === 'read') {
      const details = await Promise.all(visibleOps(b, e).map((o) => opDetail(b, o)))
      return ok(`${entryLine(b, e)}\n${details.join('\n')}`, `Read a change by ${who(e)}`)
    }
    if (e.undoneBy) return ok('This change is already undone.', 'Already undone')
    if (e.ops.some((o) => hiddenOp(b, o)))
      return fail('This change touches something the writer hid from Shiro: only they can undo it.')
    const locked = e.ops.find((o) => b.vault.node(o.node) && isLocked(b, o.node))
    if (locked) return fail(`${locked.title} is locked. Only the writer can unlock it.`)
    const wait = asks(ctx, 'history', i, `Undo this change by ${who(e)}: ${entryLine(b, e)}?`)
    if (wait) return wait
    const r = await undoHistory(b.vault, e.id, {
      world: b.world,
      source: ctx.changes.source === 'agent' ? 'agent' : 'shiro',
    })
    for (const o of e.ops) {
      if (o.kind === 'entry') b.hooks?.worldChanged?.()
      else if (o.kind === 'whiteboard') b.hooks?.canvasChanged?.()
      else if (o.kind === 'alternative' || (o.kind === 'text' && o.alt))
        b.hooks?.alternativesChanged?.(o.node)
      else if (b.vault.node(o.node)?.kind !== 'folder') b.hooks?.changed?.(o.node, [])
    }
    if (!r.entry)
      return ok(
        'Nothing could be undone: everything it changed was changed again since.',
        'Nothing undone',
      )
    const kept = r.kept
      ? ` ${r.kept} changed again since ${r.kept === 1 ? 'was' : 'were'} left as ${r.kept === 1 ? 'it is' : 'they are'}.`
      : ''
    const missing = r.missing ? ` ${r.missing} ${r.missing === 1 ? 'is' : 'are'} gone.` : ''
    return ok(`Undid the change [${r.entry.id}].${kept}${missing}`, `Undid a change by ${who(e)}`)
  },
})

export const HISTORY_TOOLS = [history]
