import { diffText } from './diff'
import { join, type VaultFs } from './vault/fs'
import { META_DIR } from './vault/vault'

// The authorship record: how each scene's text arrived (typed by the writer, pasted, or accepted
// from Shiro), kept on this disk beside the project. Offsets are in the scene's plain text (blocks
// joined by a newline), which the editor package computes the same way from a document or from
// Markdown. Each save adds a line to a log of changes that can be replayed; every line carries the
// hash of the one before, so a process report can show the log was not rewritten afterwards.

export const AUTHORSHIP_DIR = join(META_DIR, 'authorship')
/** Log lines per file, so a save never rewrites more than this. */
export const LOG_CHUNK = 500

export type AuthorOrigin = 'typed' | 'pasted' | 'generated' | 'assisted'
/**
 * What a report counts: how the text arrived, Shiro's text the writer has changed since it was
 * accepted, or text from before the record started (or changed outside Shiro).
 */
export type AuthorKind = AuthorOrigin | 'edited' | 'unrecorded'
/** Display order, the writer's own text first. */
export const AUTHOR_KINDS: readonly AuthorKind[] = [
  'typed',
  'pasted',
  'edited',
  'assisted',
  'generated',
  'unrecorded',
]
export const AI_ORIGINS: readonly AuthorOrigin[] = ['generated', 'assisted']

/** A stretch of plain text with one origin. Pasted and Shiro text name the event they came from. */
export interface AuthorRun {
  from: number
  to: number
  o: AuthorOrigin
  id?: string
}

/** A paste or an accepted passage from Shiro. Typed text has no event: it is the default. */
export interface AuthorEvent {
  /** ISO time. */
  at: string
  o: AuthorOrigin
  /** Pasted: the app it came from when known ('gdocs', 'word' or a name). Shiro: the model or agent. */
  src?: string
  /** How it came: ghost text, a rewrite, the agent, a translation, a drag and drop. */
  via?: 'ghost' | 'rewrite' | 'agent' | 'translate' | 'paste' | 'drop'
  /** Characters that went in, to tell later whether the writer changed them. */
  chars: number
}

/**
 * Who wrote a stretch of a cloud scene's plain text: a member of the book (their id), from the
 * book's shared attribution (sync/authors.ts). Alongside how the text arrived, not instead of it:
 * pasted text or Shiro's keeps its origin, and says who brought it in.
 */
export interface PersonRun {
  from: number
  to: number
  by: string
}

export interface AuthorshipRecord {
  v: 1
  scene: string
  /** The scene's plain text when last recorded. */
  text: string
  runs: AuthorRun[]
  /**
   * Cloud scenes: who wrote each stretch. Not in the log, so the hash chain and local vaults are
   * as they were; Download as vault leaves it out.
   */
  people?: PersonRun[]
  events: Record<string, AuthorEvent>
  /** The log's last hash and its length. */
  head: string | null
  lines: number
  started: string
  updated: string
}

/** One saved change: `del` characters at `at` in the text before, replaced by `ins`. */
export interface LogLine {
  /** Milliseconds since 1970. */
  t: number
  at: number
  del: number
  ins: string
  /** Origins over `ins`, as [from, to, origin, event]. Characters outside them are unrecorded. */
  o?: [number, number, AuthorOrigin, string?][]
  /** Events first seen in this change. */
  ev?: Record<string, AuthorEvent>
  /** The hash of the previous line's hash and this line. */
  h: string
}

export type AuthorTally = Record<AuthorKind, number>

export const emptyTally = (): AuthorTally => ({
  typed: 0,
  pasted: 0,
  edited: 0,
  assisted: 0,
  generated: 0,
  unrecorded: 0,
})

export function addTally(a: AuthorTally, b: AuthorTally): AuthorTally {
  const out = emptyTally()
  for (const k of AUTHOR_KINDS) out[k] = a[k] + b[k]
  return out
}

export const tallyTotal = (t: AuthorTally) => AUTHOR_KINDS.reduce((n, k) => n + t[k], 0)

// ---------------------------------------------------------------- runs

/** Sorted, without empty runs, with neighbours of the same origin and event joined. */
export function normaliseRuns(runs: AuthorRun[]): AuthorRun[] {
  const out: AuthorRun[] = []
  for (const r of [...runs].sort((a, b) => a.from - b.from)) {
    if (r.to <= r.from) continue
    const last = out[out.length - 1]
    if (last && last.to === r.from && last.o === r.o && last.id === r.id) last.to = r.to
    else out.push({ ...r })
  }
  return out
}

/** The runs inside [from, to), counted from `from`. */
export function runsBetween(runs: AuthorRun[], from: number, to: number): AuthorRun[] {
  const out: AuthorRun[] = []
  for (const r of runs) {
    const a = Math.max(r.from, from)
    const b = Math.min(r.to, to)
    if (b > a) out.push({ ...r, from: a - from, to: b - from })
  }
  return out
}

/** Runs after `del` characters at `at` were replaced by `ins` characters with `insRuns`. */
export function spliceRuns(
  runs: AuthorRun[],
  at: number,
  del: number,
  ins: number,
  insRuns: AuthorRun[] = [],
): AuthorRun[] {
  const out: AuthorRun[] = []
  const shift = ins - del
  for (const r of runs) {
    if (r.to <= at) out.push({ ...r })
    else if (r.from >= at + del) out.push({ ...r, from: r.from + shift, to: r.to + shift })
    else {
      if (r.from < at) out.push({ ...r, to: at })
      if (r.to > at + del) out.push({ ...r, from: at + ins, to: r.to + shift })
    }
  }
  for (const r of insRuns) out.push({ ...r, from: r.from + at, to: r.to + at })
  return normaliseRuns(out)
}

/** The one changed stretch between two texts: their common start and end left out. */
export function textDelta(a: string, b: string): { at: number; del: number; ins: string } | null {
  if (a === b) return null
  let start = 0
  const max = Math.min(a.length, b.length)
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++
  let end = 0
  while (end < max - start && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end))
    end++
  return { at: start, del: a.length - start - end, ins: b.slice(start, b.length - end) }
}

/**
 * Carries runs from an older text to a newer one changed elsewhere (outside Shiro, or by Shiro's
 * agent while the scene was closed). Unchanged words keep their origin; what was added is asked
 * of `fill`, which can recognise Shiro's text from the AI log, or left unrecorded.
 */
export function carryRuns(
  before: string,
  after: string,
  runs: AuthorRun[],
  fill: (added: string) => AuthorRun[] = () => [],
): AuthorRun[] {
  if (before === after) return normaliseRuns(runs)
  const out: AuthorRun[] = []
  let a = 0
  let b = 0
  const same = (text: string) => {
    for (const r of runsBetween(runs, a, a + text.length))
      out.push({ ...r, from: r.from + b, to: r.to + b })
    a += text.length
    b += text.length
  }
  for (const block of diffText(before, after).blocks) {
    if (block.kind === 'same') same(block.text)
    else
      for (const p of block.parts) {
        if (p.kind === 'same') same(p.text)
        else {
          a += p.hunk.del.length
          for (const r of fill(p.hunk.add)) out.push({ ...r, from: r.from + b, to: r.to + b })
          b += p.hunk.add.length
        }
      }
  }
  // The diff should account for every character; if it ever does not, keep nothing doubtful.
  if (a !== before.length || b !== after.length) return []
  return normaliseRuns(out)
}

/** Runs where `runs` has none, taken from `known`: what is already recorded is never replaced. */
export function fillGaps(runs: AuthorRun[], known: AuthorRun[]): AuthorRun[] {
  const own = normaliseRuns(runs)
  if (!known.length) return own
  const out = [...own]
  let i = 0
  for (const k of normaliseRuns(known)) {
    let at = k.from
    while (i < own.length && own[i]!.to <= at) i++
    for (let j = i; j < own.length && own[j]!.from < k.to && at < k.to; j++) {
      if (own[j]!.from > at) out.push({ ...k, from: at, to: own[j]!.from })
      at = Math.max(at, own[j]!.to)
    }
    if (at < k.to) out.push({ ...k, from: at })
  }
  return normaliseRuns(out)
}

/** Whether the text has a stretch of at least `min` characters no run covers. */
export function hasGap(text: string, runs: AuthorRun[], min = 1): boolean {
  let at = 0
  for (const r of normaliseRuns(runs)) {
    if (r.from - at >= min && text.slice(at, r.from).trim().length >= min) return true
    at = Math.max(at, r.to)
  }
  return text.length - at >= min && text.slice(at).trim().length >= min
}

/**
 * A passage Shiro or an outside agent (over MCP) put in a scene, from the AI log, as plain text:
 * how its words are told from the writer's when they reached the scene some other way than the
 * editor (the agent writing into a closed scene, a scene the agent made, Shiro writing into an
 * open one). Newest first.
 */
export interface LoggedPassage {
  /** ISO time. */
  at: string
  o: AuthorOrigin
  /** The passage as the scene's plain text holds it (blocks joined by a newline). */
  text: string
  /** The model, or the agent's name. */
  src?: string
  /** Written by a change set (Shiro's chat, an outside agent), not accepted in the editor. */
  agent?: boolean
}

/** Shorter pieces could be anyone's words. */
export const LOG_MIN = 12

function hashText(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** The same passage always gets the same event, so filling again adds nothing. */
export const loggedEventId = (p: LoggedPassage) =>
  `x${Date.parse(p.at).toString(36)}${hashText(p.text)}`

/** A text with each stretch of white space as one space, and where each character came from. */
function squeeze(text: string): { s: string; pos: number[] } {
  let s = ''
  const pos: number[] = []
  let space = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (/\s/.test(c)) {
      if (!space && s) {
        s += ' '
        pos.push(i)
      }
      space = true
    } else {
      s += c
      pos.push(i)
      space = false
    }
  }
  return { s, pos }
}

const squeezed = (t: string) => t.replace(/\s+/g, ' ').trim()

/** A passage in pieces that can be found on their own: paragraphs, else their sentences. */
function pieces(text: string): string[][] {
  return text
    .split('\n')
    .map(squeezed)
    .filter((p) => p.length >= LOG_MIN)
    .map((p) => [
      p,
      ...(p.match(/[^.!?…]+(?:[.!?…]+[»”"’)]*|$)/g) ?? [])
        .map(squeezed)
        .filter((x) => x.length >= LOG_MIN),
    ])
}

/**
 * Marks the logged passages found in the text's unrecorded stretches as Shiro's (or the agent's):
 * paragraph by paragraph, or sentence by sentence where the writer changed a paragraph since.
 * Recorded stretches stay as they are. A passage found only in part counts as edited.
 */
export function fillFromLog(
  text: string,
  runs: AuthorRun[],
  events: Record<string, AuthorEvent>,
  passages: readonly LoggedPassage[],
): { runs: AuthorRun[]; events: Record<string, AuthorEvent> } {
  if (!passages.length || !hasGap(text, runs, LOG_MIN)) return { runs: normaliseRuns(runs), events }
  const { s, pos } = squeeze(text)
  let out = normaliseRuns(runs)
  const evs = { ...events }
  for (const p of passages) {
    if (p.o !== 'generated' && p.o !== 'assisted') continue
    const id = loggedEventId(p)
    const found: AuthorRun[] = []
    let whole = true
    for (const [para, ...sentences] of pieces(p.text)) {
      const hit = (piece: string) => {
        for (let k = s.indexOf(piece); k >= 0; k = s.indexOf(piece, k + 1)) {
          const r: AuthorRun = { from: pos[k]!, to: pos[k + piece.length - 1]! + 1, o: p.o, id }
          // Only where nothing is recorded yet: the first such place.
          const filled = fillGaps(out, [r])
          if (filled.some((x) => x.id === id && x.from < r.to && x.to > r.from)) {
            found.push(...filled.filter((x) => x.id === id))
            out = filled
            return true
          }
        }
        return false
      }
      if (hit(para!)) continue
      whole = false
      for (const x of sentences) if (x !== para) hit(x)
    }
    if (!found.length) continue
    out = normaliseRuns(out)
    // Counted as the editor counts a passage: its letters, not the breaks between blocks.
    const chars = out
      .filter((r) => r.id === id)
      .reduce((n, r) => n + text.slice(r.from, r.to).replace(/\n/g, '').length, 0)
    evs[id] ??= {
      at: p.at,
      o: p.o,
      ...(p.src ? { src: p.src } : {}),
      via: p.agent ? 'agent' : p.o === 'generated' ? 'ghost' : 'rewrite',
      // All of it found: as it went in. In part: more went in than is left, so it reads edited.
      chars: whole ? chars : Math.max(chars + 1, p.text.replace(/\n/g, '').length),
    }
  }
  return { runs: out, events: evs }
}

// ---------------------------------------------------------------- counting

/**
 * Shiro's passages the writer has changed since accepting them: fewer (or more) of their
 * characters left than went in, or the writer's own words typed inside them.
 */
export function editedPassages(
  runs: AuthorRun[],
  events: Record<string, AuthorEvent>,
): Set<string> {
  const span = new Map<string, { chars: number; from: number; to: number }>()
  for (const r of runs) {
    if (!r.id || !AI_ORIGINS.includes(r.o)) continue
    const s = span.get(r.id) ?? { chars: 0, from: r.from, to: r.to }
    s.chars += r.to - r.from
    s.from = Math.min(s.from, r.from)
    s.to = Math.max(s.to, r.to)
    span.set(r.id, s)
  }
  const out = new Set<string>()
  // Runs never overlap, so sorted by start they are sorted by end too: each passage looks only
  // at the runs inside its own span.
  const sorted = [...runs].sort((a, b) => a.from - b.from)
  for (const [id, s] of span) {
    const ev = events[id]
    if (ev && s.chars !== ev.chars) {
      out.add(id)
      continue
    }
    let lo = 0
    let hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sorted[mid]!.to <= s.from) lo = mid + 1
      else hi = mid
    }
    for (let j = lo; j < sorted.length && sorted[j]!.from < s.to; j++)
      if (sorted[j]!.id !== id) {
        out.add(id)
        break
      }
  }
  return out
}

/** What one run counts as. */
export function authorKindOf(r: AuthorRun | undefined, edited: Set<string>): AuthorKind {
  if (!r) return 'unrecorded'
  return r.id && AI_ORIGINS.includes(r.o) && edited.has(r.id) ? 'edited' : r.o
}

const WORD = /[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu

/** Words by origin. A word belongs to the origin of its middle letter. */
export function tallyWords(
  text: string,
  runs: AuthorRun[],
  events: Record<string, AuthorEvent>,
): AuthorTally {
  const out = emptyTally()
  const edited = editedPassages(runs, events)
  const sorted = normaliseRuns(runs)
  let i = 0
  for (const m of text.matchAll(WORD)) {
    const mid = m.index + Math.floor(m[0].length / 2)
    while (i < sorted.length && sorted[i]!.to <= mid) i++
    const r = sorted[i] && sorted[i]!.from <= mid ? sorted[i] : undefined
    out[authorKindOf(r, edited)]++
  }
  return out
}

export function countPlainWords(text: string): number {
  return [...text.matchAll(WORD)].length
}

// ---------------------------------------------------------------- hashes

const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function textSha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

/** JSON with keys in a fixed order, so the same value always hashes and signs the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`
}

export function lineHash(prev: string | null, line: Omit<LogLine, 'h'>): Promise<string> {
  const { h: _h, ...rest } = line as LogLine
  void _h
  return textSha256(`${prev ?? ''}\n${canonicalJson(rest)}`)
}

/** Checks every line's hash against the one before. `broken` is the first line that fails. */
export async function verifyChain(lines: LogLine[]): Promise<{ ok: boolean; broken?: number }> {
  let prev: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if ((await lineHash(prev, l)) !== l.h) return { ok: false, broken: i }
    prev = l.h
  }
  return { ok: true }
}

// ---------------------------------------------------------------- the files

const dirOf = (scene: string) => join(AUTHORSHIP_DIR, scene.replace(/[^\w-]/g, '_'))
const recordPath = (scene: string) => join(dirOf(scene), 'record.json')
const logPath = (scene: string, chunk: number) =>
  join(dirOf(scene), `log-${String(chunk).padStart(4, '0')}.jsonl`)

export async function readAuthorship(fs: VaultFs, scene: string): Promise<AuthorshipRecord | null> {
  const p = recordPath(scene)
  try {
    if (!(await fs.exists(p))) return null
    const r = JSON.parse(await fs.read(p)) as AuthorshipRecord
    return r.v === 1 && typeof r.text === 'string' ? r : null
  } catch {
    return null
  }
}

export async function readAuthorLog(fs: VaultFs, scene: string): Promise<LogLine[]> {
  const out: LogLine[] = []
  for (let chunk = 0; ; chunk++) {
    const p = logPath(scene, chunk)
    if (!(await fs.exists(p))) break
    for (const line of (await fs.read(p)).split('\n')) {
      if (!line.trim()) continue
      try {
        out.push(JSON.parse(line) as LogLine)
      } catch {
        // A line torn by a crash ends the readable log; the chain check will say so.
        return out
      }
    }
  }
  return out
}

/** Scenes that have a record. */
export async function recordedScenes(fs: VaultFs): Promise<string[]> {
  return (await fs.list(AUTHORSHIP_DIR)).filter((e) => e.kind === 'dir').map((e) => e.name)
}

export interface AuthorshipState {
  text: string
  runs: AuthorRun[]
  events: Record<string, AuthorEvent>
  /** Cloud scenes: who wrote what (see `PersonRun`). */
  people?: PersonRun[]
  /**
   * Text with no origin in `runs` keeps the one the last record gave it, where the text is the
   * same: an editor holds no origin for words that came in from elsewhere (a co-author, Shiro or
   * an agent writing the file), and saving them must not make them unrecorded.
   */
  keep?: boolean
}

/** Sorted, without empty stretches, neighbours by the same member joined. */
export function normalisePeople(people: PersonRun[]): PersonRun[] {
  const out: PersonRun[] = []
  for (const p of [...people].sort((a, b) => a.from - b.from)) {
    if (p.to <= p.from) continue
    const last = out[out.length - 1]
    if (last && last.to >= p.from && last.by === p.by) last.to = Math.max(last.to, p.to)
    else out.push({ ...p })
  }
  return out
}

const samePeople = (a: PersonRun[] | undefined, b: PersonRun[] | undefined) =>
  JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/** Who wrote what, carried from the text it was recorded on to the text as it is now. */
export function carryPeople(before: string, after: string, people: PersonRun[]): PersonRun[] {
  const ids = [...new Set(people.map((p) => p.by))]
  const runs = carryRuns(
    before,
    after,
    people.map((p) => ({
      from: p.from,
      to: p.to,
      o: 'typed' as const,
      id: String(ids.indexOf(p.by)),
    })),
  )
  return runs.flatMap((r) => (r.id ? [{ from: r.from, to: r.to, by: ids[Number(r.id)]! }] : []))
}

/** Words each member wrote in a text, by member id. */
export function peopleWords(text: string, people: PersonRun[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of people) out[p.by] = (out[p.by] ?? 0) + countPlainWords(text.slice(p.from, p.to))
  return out
}

/** A record as a local vault keeps it: without who wrote what, which only cloud books have. */
export function withoutPeople(path: string, text: string): string {
  if (!path.startsWith(`${AUTHORSHIP_DIR}/`) || !path.endsWith('.json')) return text
  try {
    const rec = JSON.parse(text) as Partial<AuthorshipRecord>
    if (!rec || typeof rec !== 'object' || !('people' in rec)) return text
    delete rec.people
    return JSON.stringify(rec)
  } catch {
    return text
  }
}

const sameRuns = (a: AuthorRun[], b: AuthorRun[]) =>
  a.length === b.length &&
  a.every(
    (r, i) => r.from === b[i]!.from && r.to === b[i]!.to && r.o === b[i]!.o && r.id === b[i]!.id,
  )

// Saves for the same scene run one after the other, so the chain never forks.
const queues = new WeakMap<VaultFs, Map<string, Promise<unknown>>>()

/**
 * Records a scene's text and origins as they are now: a log line for what changed since the last
 * record, then the record itself. Nothing is written when nothing changed.
 */
export function recordAuthorship(
  fs: VaultFs,
  scene: string,
  next: AuthorshipState,
  now = new Date(),
): Promise<AuthorshipRecord> {
  const q = queues.get(fs) ?? new Map<string, Promise<unknown>>()
  queues.set(fs, q)
  const run = (q.get(scene) ?? Promise.resolve())
    .catch(() => {})
    .then(() => write(fs, scene, next, now))
  q.set(scene, run)
  return run
}

async function write(
  fs: VaultFs,
  scene: string,
  next: AuthorshipState,
  now: Date,
): Promise<AuthorshipRecord> {
  const prev = await readAuthorship(fs, scene)
  let runs = normaliseRuns(next.runs)
  if (next.keep && prev?.runs.length && hasGap(next.text, runs)) {
    const d = textDelta(prev.text, next.text)
    runs = fillGaps(runs, d ? spliceRuns(prev.runs, d.at, d.del, d.ins.length) : prev.runs)
  }
  const iso = now.toISOString()
  // Only the events some text still points to, and every one the log has named before.
  const used = new Set(runs.map((r) => r.id).filter(Boolean))
  const events: Record<string, AuthorEvent> = { ...prev?.events }
  for (const [id, e] of Object.entries(next.events)) if (used.has(id)) events[id] = e
  const people = next.people ? normalisePeople(next.people) : prev?.people
  const record: AuthorshipRecord = {
    v: 1,
    scene,
    text: next.text,
    runs,
    ...(people ? { people } : {}),
    events,
    head: prev?.head ?? null,
    lines: prev?.lines ?? 0,
    started: prev?.started ?? iso,
    updated: iso,
  }
  if (
    prev &&
    prev.text === next.text &&
    sameRuns(prev.runs, runs) &&
    samePeople(prev.people, people)
  )
    return prev

  const delta = prev ? textDelta(prev.text, next.text) : { at: 0, del: 0, ins: next.text }
  if (delta && (delta.del || delta.ins)) {
    const o = runsBetween(runs, delta.at, delta.at + delta.ins.length).map(
      (r) => [r.from, r.to, r.o, ...(r.id ? [r.id] : [])] as NonNullable<LogLine['o']>[number],
    )
    const fresh: Record<string, AuthorEvent> = {}
    for (const x of o) if (x[3] && !prev?.events[x[3]] && events[x[3]]) fresh[x[3]] = events[x[3]]!
    const body: Omit<LogLine, 'h'> = {
      t: now.getTime(),
      at: delta.at,
      del: delta.del,
      ins: delta.ins,
      ...(o.length ? { o } : {}),
      ...(Object.keys(fresh).length ? { ev: fresh } : {}),
    }
    const h = await lineHash(record.head, body)
    const p = logPath(scene, Math.floor(record.lines / LOG_CHUNK))
    const before = (await fs.exists(p)) ? await fs.read(p) : ''
    await fs.write(p, `${before}${JSON.stringify({ ...body, h })}\n`)
    record.head = h
    record.lines++
  }
  await fs.write(recordPath(scene), JSON.stringify(record))
  return record
}

/**
 * After scenes were split or merged: each resulting scene takes the origins its text had in the
 * scenes it came from, so moving text between scenes never makes it unrecorded.
 */
export async function carryAuthorship(
  fs: VaultFs,
  sources: string[],
  targets: { id: string; text: string }[],
  now = new Date(),
): Promise<void> {
  let text = ''
  const runs: AuthorRun[] = []
  const events: Record<string, AuthorEvent> = {}
  for (const id of sources) {
    const rec = await readAuthorship(fs, id)
    if (!rec) continue
    if (text) text += '\n'
    for (const r of rec.runs)
      runs.push({ ...r, from: r.from + text.length, to: r.to + text.length })
    Object.assign(events, rec.events)
    text += rec.text
  }
  if (!text) return
  for (const t of targets)
    await recordAuthorship(
      fs,
      t.id,
      { text: t.text, runs: carryRuns(text, t.text, runs), events },
      now,
    )
}

/** Forgets one scene's record (the scene was deleted), or every scene's. */
export async function clearAuthorship(fs: VaultFs, scene?: string): Promise<void> {
  const dirs = scene
    ? [dirOf(scene)]
    : (await recordedScenes(fs)).map((d) => join(AUTHORSHIP_DIR, d))
  for (const d of dirs) {
    for (const f of await fs.list(d)) await fs.remove(join(d, f.name))
    await fs.remove(d).catch(() => {})
  }
}

// ---------------------------------------------------------------- replay

export interface ReplayFrame {
  t: number
  text: string
  runs: AuthorRun[]
  events: Record<string, AuthorEvent>
  /** Where this line changed the text, in the new text, and what it took out. */
  at: number
  ins: number
  removed: string
}

/**
 * The writing as it went: the text after each log line. Frames are rebuilt from the nearest
 * keyframe, so scrubbing back and forth through a long log stays quick.
 */
export class Replay {
  private keys = new Map<number, ReplayFrame>()
  private last: ReplayFrame | null = null
  constructor(
    readonly lines: LogLine[],
    private every = 100,
  ) {}

  get length() {
    return this.lines.length
  }

  frame(i: number): ReplayFrame {
    i = Math.max(0, Math.min(i, this.lines.length - 1))
    if (this.last && this.lastIndex === i) return this.last
    let start = -1
    let f: ReplayFrame = { t: 0, text: '', runs: [], events: {}, at: 0, ins: 0, removed: '' }
    if (this.last && this.lastIndex < i && i - this.lastIndex <= this.every) {
      start = this.lastIndex
      f = this.last
    } else {
      for (let k = Math.floor(i / this.every) * this.every; k >= 0; k -= this.every) {
        const key = this.keys.get(k)
        if (key) {
          start = k
          f = key
          break
        }
      }
    }
    for (let j = start + 1; j <= i; j++) {
      f = step(f, this.lines[j]!)
      if (j % this.every === 0) this.keys.set(j, f)
    }
    this.last = f
    this.lastIndex = i
    return f
  }
  private lastIndex = -1
}

function step(f: ReplayFrame, l: LogLine): ReplayFrame {
  const ins = (l.o ?? []).map(([from, to, o, id]) => ({ from, to, o, ...(id ? { id } : {}) }))
  return {
    t: l.t,
    text: f.text.slice(0, l.at) + l.ins + f.text.slice(l.at + l.del),
    runs: spliceRuns(f.runs, l.at, l.del, l.ins.length, ins),
    events: l.ev ? { ...f.events, ...l.ev } : f.events,
    at: l.at,
    ins: l.ins.length,
    removed: f.text.slice(l.at, l.at + l.del),
  }
}

export interface WritingSession {
  /** Log lines [first, last], inclusive. */
  first: number
  last: number
  start: number
  end: number
  /** Characters added by origin, and taken out. */
  added: Record<AuthorOrigin | 'unrecorded', number>
  removed: number
}

/** A pause longer than this starts a new session. */
export const SESSION_GAP = 30 * 60 * 1000
/** Pauses longer than this do not count as time spent writing. */
export const ACTIVE_GAP = 5 * 60 * 1000

export function writingSessions(lines: LogLine[], gap = SESSION_GAP): WritingSession[] {
  const out: WritingSession[] = []
  lines.forEach((l, i) => {
    let s = out[out.length - 1]
    if (!s || l.t - s.end > gap) {
      s = {
        first: i,
        last: i,
        start: l.t,
        end: l.t,
        added: { typed: 0, pasted: 0, generated: 0, assisted: 0, unrecorded: 0 },
        removed: 0,
      }
      out.push(s)
    }
    s.last = i
    s.end = l.t
    s.removed += l.del
    let known = 0
    for (const [from, to, o] of l.o ?? []) {
      s.added[o] += to - from
      known += to - from
    }
    s.added.unrecorded += Math.max(0, l.ins.length - known)
  })
  return out
}

/** Time spent writing: the gaps between saves, leaving out long pauses. */
export function activeMs(times: number[], gap = ACTIVE_GAP): number {
  const sorted = [...times].sort((a, b) => a - b)
  let ms = 0
  for (let i = 1; i < sorted.length; i++) {
    const d = sorted[i]! - sorted[i - 1]!
    if (d <= gap) ms += d
  }
  return ms
}

// ---------------------------------------------------------------- the process report

export const REPORT_FORMAT = 'shiro.process-report/1'

export interface ReportScene {
  id: string
  title: string
  words: number
  tally: AuthorTally
  /** current: the record matches the text; changed: the text changed outside Shiro since. */
  status: 'current' | 'changed' | 'none'
  /** The scene's plain text, hashed: a reader with the book can check it is the same text. */
  textSha256: string
  log: { lines: number; head: string | null; intact: boolean; started?: string; updated?: string }
}

export interface ProcessReport {
  format: typeof REPORT_FORMAT
  made: string
  app: string
  book: { title: string; author: string; language: string }
  words: number
  tally: AuthorTally
  process: {
    sessions: number
    activeMinutes: number
    first: string | null
    last: string | null
    changes: number
  }
  /** From the AI use report: KDP's answer for the text. */
  ai: { aiUse: 'none' | 'assisted' | 'generated'; models: string[] }
  scenes: ReportScene[]
  /** Cloud books: the words each member wrote, as the book's attribution has it. */
  people?: { id: string; name: string; words: number }[]
}

export interface ReportSignature {
  alg: 'ECDSA-P256-SHA256'
  /** The device's public key. */
  key: JsonWebKey
  /** The first 16 hex digits of the key's hash, to tell keys apart at a glance. */
  fingerprint: string
  /** The SHA-256 of the canonical report, which is what is signed. */
  digest: string
  value: string
}

export type SignedReport = ProcessReport & { signature: ReportSignature }

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' } as const
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const

export function makeSigningKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])
}

export async function keyFingerprint(key: JsonWebKey): Promise<string> {
  return (
    await textSha256(canonicalJson({ crv: key.crv, kty: key.kty, x: key.x, y: key.y }))
  ).slice(0, 16)
}

export async function signReport(
  report: ProcessReport,
  keys: CryptoKeyPair,
): Promise<SignedReport> {
  const body = canonicalJson(report)
  const sig = await crypto.subtle.sign(SIGN, keys.privateKey, new TextEncoder().encode(body))
  const jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
  const key = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } as JsonWebKey
  return {
    ...report,
    signature: {
      alg: 'ECDSA-P256-SHA256',
      key,
      fingerprint: await keyFingerprint(key),
      digest: await textSha256(body),
      value: b64(sig),
    },
  }
}

/** Whether a report is exactly as signed. It says nothing about who holds the key. */
export async function verifyReport(
  signed: unknown,
): Promise<{ valid: boolean; fingerprint: string | null; report: ProcessReport | null }> {
  const s = signed as Partial<SignedReport> | null
  if (!s || s.format !== REPORT_FORMAT || !s.signature?.key || !s.signature.value)
    return { valid: false, fingerprint: null, report: null }
  const { signature, ...report } = s as SignedReport
  try {
    const key = await crypto.subtle.importKey('jwk', signature.key, ECDSA, true, ['verify'])
    const valid = await crypto.subtle.verify(
      SIGN,
      key,
      unb64(signature.value),
      new TextEncoder().encode(canonicalJson(report)),
    )
    return { valid, fingerprint: await keyFingerprint(signature.key), report }
  } catch {
    return { valid: false, fingerprint: null, report }
  }
}
