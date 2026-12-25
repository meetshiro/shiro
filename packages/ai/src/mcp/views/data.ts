import {
  dailyTarget,
  diffText,
  localDay,
  netWords,
  ownWords,
  dayRun,
  rhythmOf,
  weeksInARow,
  type Rhythm,
  type Goals,
  cleanSource,
} from '@shiro/core'
import { findChapter, findScene, outline, readFor, type Book } from '../../agent/book'
import { paragraphs } from '../../agent/text'
import type { Op } from '../../agent/changes'
import { listProposals, readSettled, type Proposal } from '../proposals'

/**
 * What Shiro's views in Claude show (docs/agents/mcp.md section 8.1): the data a tool returns as
 * `structuredContent`, which the view draws, and the same as text for clients without views.
 * Kept small: Claude stops passing a tool result to its view past about 150,000 characters.
 */

const SYNOPSIS = 240
/** Unchanged text kept on each side of a change, so a diff reads in context. */
const CONTEXT = 140
/** The most text one change shows; the rest is cut with an ellipsis. */
const CHANGE = 4000
const MOST_PROPOSALS = 20

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

export interface SceneRow {
  id: string
  n: number
  title: string
  words: number
  status: string | null
  pov: string | null
  synopsis: string
  /** Hidden from Shiro: its place only. */
  hidden: boolean
  /** Left out of the published book. */
  leftOut: boolean
}

export interface ChapterRow {
  id: string
  title: string
  part: string | null
  words: number
  scenes: SceneRow[]
}

export interface OverviewData {
  view: 'overview'
  title: string
  words: number
  chapters: ChapterRow[]
  scenes: number
  /** Scenes by status, most first; scenes with none are under null. */
  statuses: { status: string | null; scenes: number; words: number }[]
  goals: {
    target: number | null
    deadline: string | null
    /** Today's words to write (the daily goal, or the deadline's share), 0 with none. */
    daily: number
    today: number
    /** The writer's run in this book, as they count (docs/goals): days or held weeks in a row. */
    run: { n: number; unit: 'days' | 'weeks' }
  }
  /** Proposals waiting for the writer. */
  waiting: number
}

export async function overviewOf(b: Book, rhythm?: Rhythm): Promise<OverviewData> {
  const v = b.vault
  const rows = outline(b)
  const chapters: ChapterRow[] = []
  for (const r of rows) {
    let c = chapters.at(-1)
    if (!c || c.id !== r.chapterId) {
      c = {
        id: r.chapterId,
        title: r.chapter || r.part || '',
        part: r.part ?? null,
        words: 0,
        scenes: [],
      }
      chapters.push(c)
    }
    c.words += r.words
    c.scenes.push({
      id: r.id,
      n: r.n,
      title: r.title,
      words: r.words,
      status: r.status,
      pov: r.pov,
      synopsis: cut(r.synopsis, SYNOPSIS),
      hidden: r.hidden,
      leftOut: r.leftOut,
    })
  }
  const by = new Map<string | null, { scenes: number; words: number }>()
  for (const r of rows) {
    const k = r.hidden ? null : r.status
    const s = by.get(k) ?? { scenes: 0, words: 0 }
    s.scenes++
    s.words += r.words
    by.set(k, s)
  }
  const g = (v.project.goals as Goals | undefined) ?? {}
  const stats = await v.dayStats().catch(() => ({}) as Awaited<ReturnType<typeof v.dayStats>>)
  const day = localDay()
  const words = v.words
  const r = rhythm ?? rhythmOf(undefined)
  return {
    view: 'overview',
    title: v.project.title || '',
    words,
    chapters,
    scenes: rows.length,
    statuses: [...by.entries()]
      .map(([status, s]) => ({ status, ...s }))
      .sort((x, y) => y.scenes - x.scenes),
    goals: {
      target: g.target ?? null,
      deadline: g.deadline ?? null,
      daily: dailyTarget(g, words, day, Math.max(0, netWords(stats[day])), {
        rhythm: r,
        days: stats,
      }),
      today: ownWords(stats[day]),
      run:
        r.mode === 'weekly'
          ? { n: weeksInARow(stats, day, r), unit: 'weeks' }
          : { n: dayRun(stats, day, r).days, unit: 'days' },
    },
    waiting: (await listProposals(b).catch(() => [])).filter(waits).length,
  }
}

const n = (x: number) => x.toLocaleString('en-US')

export function overviewText(o: OverviewData): string {
  const lines = [
    `${o.title || 'Untitled'}: ${n(o.words)} words, ${o.chapters.length} chapters, ${o.scenes} scenes.`,
  ]
  const g = o.goals
  if (g.target) lines.push(`Target ${n(g.target)} words${g.deadline ? ` by ${g.deadline}` : ''}.`)
  if (g.daily || g.today)
    lines.push(
      `Today ${n(g.today)}${g.daily ? ` of ${n(g.daily)}` : ''} words; ${g.run.n} ${g.run.unit} in a row.`,
    )
  if (o.waiting) lines.push(`${o.waiting} proposals wait for the writer (review).`)
  for (const c of o.chapters) {
    lines.push(
      '',
      `${c.part && c.part !== c.title ? `${c.part} › ` : ''}${c.title || '(no chapter)'} · ${n(c.words)} words`,
    )
    for (const s of c.scenes)
      lines.push(
        `  ${s.n}. ${s.title} [${s.id}] · ${n(s.words)} words${s.status ? ` · ${s.status}` : ''}${s.pov ? ` · POV ${s.pov}` : ''}${s.leftOut ? ' · left out' : ''}`,
      )
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- review

/** A run of text in a diff: kept as it was, taken out, or put in. */
export type Piece = { t: 'same' | 'del' | 'add'; s: string }

export interface ChangeRow {
  op: number
  state: string
  kind: Op['kind']
  /** What it is, for the writer: "Edit", "New scene", "Comment"… as a key the view translates. */
  what: string
  /** What it changes: a scene, an entry, a chapter. */
  target: string
  /** The text before and after, as a diff, where there is text. */
  diff?: Piece[]
  /** Fields before and after, for details. */
  fields?: { name: string; before: string; after: string }[]
  /** A comment's quote, or what an action does. */
  note?: string
  /** Why the agent suggests it, in its words (`suggest`'s note). */
  why?: string
}

export interface ProposalRow {
  id: string
  title: string
  from: string
  at: string
  changes: ChangeRow[]
}

/** A proposal the writer settled lately, here or in Shiro: what became of each change. */
export interface SettledRow {
  id: string
  title: string
  from: string
  /** applied (some or all of it), rejected, or stale. */
  state: string
  /** Each change's state, by its index. */
  ops: string[]
  settledAt: string
}

export interface ReviewData {
  view: 'review'
  /** Whether the writer can apply and reject here, or does it in Shiro. */
  canApply: boolean
  proposals: ProposalRow[]
  /** Proposals waiting beyond those shown. */
  more: number
  /**
   * Proposals settled in the last hour, newest first: a view that showed one sees what the writer
   * did with it in Shiro, and the model learns it.
   */
  settled: SettledRow[]
}

/** How long a settled proposal is still told about, and how many at most. */
const SETTLED_FOR_MS = 60 * 60_000
const MOST_SETTLED = 20

const waits = (p: Proposal) => p.change.opState.some((s) => s === 'waiting')

/** A diff in pieces, long unchanged runs cut to their edges. */
export function pieces(before: string, after: string): Piece[] {
  const out: Piece[] = []
  for (const b of diffText(before, after).blocks) {
    if (b.kind === 'same') out.push({ t: 'same', s: b.text })
    else
      for (const p of b.parts) {
        if (p.kind === 'same') out.push({ t: 'same', s: p.text })
        else {
          if (p.hunk.del) out.push({ t: 'del', s: p.hunk.del })
          if (p.hunk.add) out.push({ t: 'add', s: p.hunk.add })
        }
      }
  }
  return trimPieces(merged(out))
}

/** Pieces of one kind side by side, as one. */
function merged(ps: Piece[]): Piece[] {
  const out: Piece[] = []
  for (const p of ps) {
    const last = out.at(-1)
    if (last && last.t === p.t) last.s += p.s
    else out.push({ ...p })
  }
  return out
}

function trimPieces(ps: Piece[]): Piece[] {
  const out: Piece[] = []
  ps.forEach((p, i) => {
    if (p.t !== 'same') {
      out.push({ t: p.t, s: cut(p.s, CHANGE) })
      return
    }
    const first = i === 0
    const last = i === ps.length - 1
    let s = p.s
    if (first && last) s = cut(s, CONTEXT * 2)
    else if (first) s = s.length > CONTEXT ? `…${s.slice(-CONTEXT).trimStart()}` : s
    else if (last) s = cut(s, CONTEXT)
    else if (s.length > CONTEXT * 2)
      s = `${s.slice(0, CONTEXT).trimEnd()} … ${s.slice(-CONTEXT).trimStart()}`
    if (s) out.push({ t: 'same', s })
  })
  return out
}

const show = (v: unknown) =>
  v === undefined || v === null || v === '' ? '' : typeof v === 'string' ? v : JSON.stringify(v)

function fieldsOf(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  return keys
    .filter((k) => show(before[k]) !== show(after[k]))
    .map((k) => ({ name: k, before: cut(show(before[k]), 400), after: cut(show(after[k]), 400) }))
}

function change(op: Op, i: number, state: string): ChangeRow {
  const row = { op: i, state, kind: op.kind }
  switch (op.kind) {
    case 'text':
      return {
        ...row,
        what: op.full ? 'write' : 'edit',
        target: op.title,
        diff: pieces(op.old, op.new),
      }
    case 'insert':
      return {
        ...row,
        what: 'insert',
        target: op.title,
        diff: trimPieces([
          ...(op.before ? [{ t: 'same' as const, s: op.before }] : []),
          { t: 'add', s: op.text },
          ...(op.after ? [{ t: 'same' as const, s: op.after }] : []),
        ]),
      }
    case 'meta':
      return { ...row, what: 'details', target: op.title, fields: fieldsOf(op.before, op.after) }
    case 'rename':
      return {
        ...row,
        what: 'rename',
        target: op.before,
        fields: [{ name: 'title', before: op.before, after: op.after }],
      }
    case 'create-scene':
      return {
        ...row,
        what: 'scene',
        target: op.title,
        ...(op.body ? { diff: [{ t: 'add' as const, s: cut(op.body, CHANGE) }] } : {}),
      }
    case 'create-chapter':
      return {
        ...row,
        what: 'chapter',
        target: op.title,
        ...(op.summary ? { note: cut(op.summary, 600) } : {}),
      }
    case 'entry':
      return {
        ...row,
        what: op.before ? 'entry' : 'newEntry',
        target: op.name,
        ...(op.before?.body !== op.after.body
          ? { diff: pieces(op.before?.body ?? '', op.after.body) }
          : {}),
        fields: fieldsOf(op.before?.data ?? {}, op.after.data),
      }
    case 'alternative':
      return {
        ...row,
        what: `alternative.${op.action}`,
        target: `${op.title} · ${op.name}`,
        ...(op.note ? { note: cut(op.note, 600) } : {}),
      }
    case 'memory':
      return { ...row, what: 'memory', target: '', diff: pieces(op.before, op.after) }
    case 'comment':
      return {
        ...row,
        what: `comment.${op.action}`,
        target: op.title,
        note: cut(op.text, 1200),
        ...(op.quote ? { fields: [{ name: 'quote', before: '', after: cut(op.quote, 400) }] } : {}),
      }
    case 'action':
      return { ...row, what: 'action', target: op.tool, note: cut(op.summary, 600) }
    default:
      return { ...row, what: 'other', target: '' }
  }
}

/**
 * A proposal's title for the writer: what it changes ("The Harbour", "The Harbour and 2 more")
 * when its own title only names the tool ("Claude: edit"), else that title without the agent's
 * name, which the view shows beside it.
 */
function titleOf(p: Proposal, changes: ChangeRow[]): string {
  const own = p.change.title.replace(
    new RegExp(`^${p.client.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*`),
    '',
  )
  // A title that only names the tool ("edit") or counts ("3 changes", "a suggestion").
  if (!/^[\w-]+$|^\d+ changes$|^a suggestion$/.test(own)) return own
  const targets = [...new Set(changes.map((c) => c.target).filter(Boolean))]
  if (!targets.length) return own
  return targets.length > 2
    ? `${targets.slice(0, 2).join(', ')} +${targets.length - 2}`
    : targets.join(', ')
}

/** The settled proposals of the last hour, newest first, with the title the review gave them. */
async function settledOf(b: Book, now = Date.now()): Promise<SettledRow[]> {
  const list = await readSettled(b).catch(() => [])
  return list
    .filter((s) => now - new Date(s.settledAt).getTime() < SETTLED_FOR_MS)
    .sort((x, y) => y.settledAt.localeCompare(x.settledAt))
    .slice(0, MOST_SETTLED)
    .map((s) => ({
      id: s.id,
      title: s.title.replace(
        new RegExp(`^${s.client.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*`),
        '',
      ),
      from: s.client,
      state: s.state,
      ops: s.ops,
      settledAt: s.settledAt,
    }))
}

export async function reviewOf(b: Book, canApply: boolean): Promise<ReviewData> {
  const all = (await listProposals(b)).filter(waits).sort((x, y) => y.at.localeCompare(x.at))
  return {
    view: 'review',
    canApply,
    settled: await settledOf(b),
    more: Math.max(0, all.length - MOST_PROPOSALS),
    proposals: all.slice(0, MOST_PROPOSALS).map((p) => {
      const changes = p.change.ops.map((op, i) => {
        const row = change(op, i, p.change.opState[i] ?? 'waiting')
        const why = p.notes?.[i]
        return why ? { ...row, why: cut(why, 600) } : row
      })
      return { id: p.change.id, title: titleOf(p, changes), from: p.client, at: p.at, changes }
    }),
  }
}

const quoted = (ps: Piece[]) =>
  ps.map((p) => (p.t === 'same' ? p.s : p.t === 'del' ? `[-${p.s}-]` : `{+${p.s}+}`)).join('')

/** What the writer did lately, for the model: one line a proposal, each change's outcome. */
function settledText(r: ReviewData): string[] {
  if (!r.settled.length) return []
  return [
    '',
    'Settled in the last hour (by the writer, here or in Shiro):',
    ...r.settled.map(
      (s) =>
        `  Proposal ${s.id}: ${s.title} (from ${s.from}): ${s.ops.length > 1 ? s.ops.map((o, i) => `${i}. ${o}`).join(', ') : s.state}`,
    ),
  ]
}

export function reviewText(r: ReviewData): string {
  if (!r.proposals.length) return ['Nothing waits for the writer.', ...settledText(r)].join('\n')
  const lines = [
    `${r.proposals.length + r.more} proposals wait for the writer${r.canApply ? ', who can apply or reject them here' : ', who applies or rejects them in Shiro'}.`,
  ]
  for (const p of r.proposals) {
    lines.push('', `Proposal ${p.id}: ${p.title} (from ${p.from}, ${p.at})`)
    for (const c of p.changes) {
      lines.push(`  ${c.op}. ${c.what}${c.target ? ` · ${c.target}` : ''} [${c.state}]`)
      if (c.diff) lines.push(`     ${quoted(c.diff).replace(/\n/g, '\n     ')}`)
      for (const f of c.fields ?? [])
        lines.push(`     ${f.name}: ${f.before || '—'} → ${f.after || '—'}`)
      if (c.note) lines.push(`     ${c.note}`)
      if (c.why) lines.push(`     Why: ${c.why}`)
    }
  }
  if (r.more) lines.push('', `And ${r.more} more.`)
  lines.push(...settledText(r))
  return lines.join('\n')
}

// ---------------------------------------------------------------- reading

/**
 * The most text one reading carries, in characters: well under what Claude passes to a view. A
 * longer chapter goes on from the next scene, with a button in the view.
 */
const READING = 100_000

export interface ReadingScene {
  id: string
  n: number
  title: string
  words: number
  status: string | null
  pov: string | null
  /** Hidden from Shiro: its place only, never its text. */
  hidden: boolean
  leftOut: boolean
  /** Its text as paragraphs of Markdown, without notes, comments or template prompts. */
  paragraphs: string[]
}

export interface ReadingData {
  view: 'reading'
  title: string
  chapter: { id: string; title: string; part: string | null; words: number; scenes: number }
  scenes: ReadingScene[]
  /** The scene the reading opens on, when one was asked for. */
  focus: string | null
  /** Where the chapter goes on, by its scene number in the chapter, when it was too long. */
  more: number | null
  prev: { id: string; title: string } | null
  next: { id: string; title: string } | null
}

/** The chapters of the book in reading order, as the overview groups them. */
function chaptersOf(rows: ReturnType<typeof outline>) {
  const out: { id: string; title: string; part: string | null; rows: typeof rows }[] = []
  for (const r of rows) {
    let c = out.at(-1)
    if (!c || c.id !== r.chapterId) {
      c = { id: r.chapterId, title: r.chapter || r.part || '', part: r.part ?? null, rows: [] }
      out.push(c)
    }
    c.rows.push(r)
  }
  return out
}

/**
 * A chapter to read, by its id or name, or the chapter of a scene (then it opens on that scene).
 * `from`: the scene of the chapter it starts at, 1-based, for a chapter longer than one reading.
 * Null when there is no such chapter or scene.
 */
export async function readingOf(
  b: Book,
  ask: { chapter?: string; scene?: string; from?: number },
): Promise<ReadingData | null> {
  const rows = outline(b)
  const chapters = chaptersOf(rows)
  let at: number
  let focus: string | null = null
  if (ask.scene) {
    const s =
      rows.find((r) => r.id === ask.scene) ??
      rows.find((r) => r.id === findScene(b, ask.scene!)?.id)
    if (!s) return null
    focus = s.id
    at = chapters.findIndex((c) => c.id === s.chapterId)
  } else if (ask.chapter) {
    at = chapters.findIndex((c) => c.id === ask.chapter)
    if (at < 0) {
      const f = findChapter(b, ask.chapter)
      at = f ? chapters.findIndex((c) => c.id === f.id) : -1
    }
  } else at = 0
  const c = chapters[at]
  if (!c) return null
  let start = Math.max(1, Math.min(ask.from ?? 1, c.rows.length))
  // Opening on a scene further in than one reading carries: the reading starts at that scene.
  if (focus && !ask.from) {
    const i = c.rows.findIndex((r) => r.id === focus)
    const before = c.rows.slice(0, i + 1).reduce((k, r) => k + r.words * 6, 0)
    if (before > READING) start = i + 1
  }
  const scenes: ReadingScene[] = []
  let size = 0
  let more: number | null = null
  for (let k = start - 1; k < c.rows.length; k++) {
    const r = c.rows[k]!
    let paras: string[] = []
    if (!r.hidden) {
      await b.hooks?.flush?.(r.id)
      paras = paragraphs(cleanSource(await readFor(b, r.id)))
    }
    const len = paras.reduce((n, p) => n + p.length, 0)
    if (scenes.length && size + len > READING) {
      more = k + 1
      break
    }
    size += len
    scenes.push({
      id: r.id,
      n: r.n,
      title: r.title,
      words: r.words,
      status: r.status,
      pov: r.pov,
      hidden: r.hidden,
      leftOut: r.leftOut,
      // One scene longer than a reading on its own is cut, and says so.
      paragraphs: len > READING ? cutParagraphs(paras, READING) : paras,
    })
  }
  const near = (x: (typeof chapters)[number] | undefined) =>
    x ? { id: x.id, title: x.title } : null
  return {
    view: 'reading',
    title: b.vault.project.title || '',
    chapter: {
      id: c.id,
      title: c.title,
      part: c.part,
      words: c.rows.reduce((n, r) => n + r.words, 0),
      scenes: c.rows.length,
    },
    scenes,
    focus,
    more,
    prev: near(chapters[at - 1]),
    next: near(chapters[at + 1]),
  }
}

function cutParagraphs(paras: string[], most: number): string[] {
  const out: string[] = []
  let n = 0
  for (const p of paras) {
    if (n + p.length > most) break
    out.push(p)
    n += p.length
  }
  out.push('…')
  return out
}

/** What the model is told when it shows the writer a chapter: not the text, which it reads with read. */
export function readingText(r: ReadingData): string {
  const c = r.chapter
  const shown = r.scenes.map((s) => `${s.n}. ${s.title} [${s.id}]`).join(', ')
  return `Showing the writer ${c.title || 'the chapter'} [${c.id}] (${n(c.words)} words, ${c.scenes} scenes) in Shiro’s reader: ${shown}.${r.more ? ` It goes on from scene ${r.more} of the chapter.` : ''} To read the text yourself, use read what chapter, id ${c.id}.`
}
