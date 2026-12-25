import type { SpotKind } from './beta'
import { hash53 } from './meaning'
import type { VaultFs } from './vault/fs'
import { trashAside } from './vault/trash'

// Whole-book reports (the manuscript report): Shiro reads the book, or a range of chapters,
// chapter by chapter, then writes an editorial letter from what each chapter's reading found. A
// run keeps every chapter's reading with the hash of the text it read, so the next run reads again
// only the chapters that changed and two runs compare honestly: what moved is what the writer
// changed. Runs are the writer's own (`.shiro/private/reports/`), never shared with co-authors
// until they choose to.

export const REPORTS_DIR = '.shiro/private/reports'

/** What one chapter's reading found, from the chapter's text and the book's outline around it. */
export interface ChapterReading {
  chapter: string
  title: string
  /** The hash of what was read: the chapter's visible scenes, their titles and text. */
  hash: string
  /** The readers and engine it was read with: a reading is reused only for the same ones. */
  key: string
  summary: string
  scenes: { id: string; tension: number | null; turn: string }[]
  /** Promises the chapter makes the reader: a mystery, a threat, a want. */
  setups: { what: string; quote: string; scene: string }[]
  /** Promises it keeps, with the earlier setup it answers when the reading could tell. */
  payoffs: { what: string; quote: string; scene: string; answers?: string }[]
  /** What the reader is left wondering at the chapter's end. */
  questions: string[]
  /** What a reader would stop believing, quoted. */
  doubts: { what: string; quote: string; scene: string }[]
  /** One line per character who changes or should, by name. */
  characters: { name: string; beat: string }[]
  /** How much a reader wants to go on, 1 to 10. */
  engagement: number | null
  /** Where a reader would put the book down, if anywhere in this chapter. */
  stop: { quote: string; scene: string; why: string } | null
  /** Notes in the text, each on an exact quote. */
  comments: { scene: string; quote: string; note: string; kind: string; reader?: string }[]
  /** Each reader persona's own reaction to the chapter. */
  readers?: Record<string, ReaderReaction>
}

/** One reader persona's reaction to a chapter, in the shape of a human beta reader's. */
export interface ReaderReaction {
  engagement: number | null
  /** Would they keep reading after this chapter. */
  goOn: 'yes' | 'unsure' | 'no'
  stop: { quote: string; scene: string; why: string } | null
  signals: Partial<Record<SpotKind, number>>
}

export type ReportFindingKind = 'hole' | 'setup' | 'stop' | 'doubt' | 'structure' | 'pacing' | 'arc'

/** Something the report says needs work, tied to passages; ids are stable across runs. */
export interface ReportFinding {
  id: string
  kind: ReportFindingKind
  message: string
  passages: { scene: string; quote?: string }[]
  /** A plot hole whose two passages Shiro read again side by side and found to clash. */
  checked?: boolean
  severity: 'high' | 'medium' | 'low'
}

/** The letter's sections, in Markdown, in the writer's language. */
export interface ReportLetter {
  premise: string
  structure: string
  pacing: string
  arcs: string
  setups: string
  holes: string
  stops: string
  /** The changes that matter most, in order, each with the scenes it is about. */
  priorities: { text: string; scenes: string[]; finding?: string }[]
}

export type ReportScope = { kind: 'book' } | { kind: 'chapters'; ids: string[] }

export interface ReportRun {
  v: 1
  id: string
  at: string
  /** Running (chapters still to read or the letter to write), done, or stopped by the writer. */
  state: 'running' | 'paused' | 'done' | 'failed'
  scope: ReportScope
  /** Reader persona ids that read along with the editor. */
  readers: string[]
  model: { reads: string; writes: string }
  /** The pass the book was in, and the snapshot it took, to place the run among drafts. */
  pass?: string
  snapshot?: string
  /** The chapters in reading order: those read so far, then those still to read. */
  chapters: ChapterReading[]
  /** Chapter ids still to read, when running or paused. */
  todo: string[]
  letter: ReportLetter | null
  findings: ReportFinding[]
  usage: { inputTokens: number; outputTokens: number }
  cost: { unit: 'credits' | 'usd'; spent: number; estimate: number; limit: number } | null
  /** How many chapters came from an earlier run, unchanged. */
  reused: number
  error?: string
}

/** A stable short id from parts: the same finding in two runs gets the same id. */
export function reportId(...parts: string[]): string {
  return hash53(parts.join('\u0000')).toString(36)
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/[“”«»„"'’‘]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** A finding's id from what it is about: its kind, its scenes, and the start of its first quote. */
export function findingKey(kind: ReportFindingKind, passages: { scene: string; quote?: string }[]) {
  const scenes = [...new Set(passages.map((p) => p.scene))].sort()
  const q = normal(passages.find((p) => p.quote)?.quote ?? '').slice(0, 40)
  return `${kind}:${reportId(kind, ...scenes, kind === 'stop' || kind === 'hole' ? '' : q)}`
}

const path = (id: string) => `${REPORTS_DIR}/${id}.json`

export async function saveReport(fs: VaultFs, run: ReportRun): Promise<void> {
  if (!(await fs.exists(REPORTS_DIR))) await fs.mkdir(REPORTS_DIR)
  await fs.write(path(run.id), JSON.stringify(run, null, 2))
}

export async function readReport(fs: VaultFs, id: string): Promise<ReportRun | null> {
  try {
    const raw = JSON.parse(await fs.read(path(id))) as ReportRun
    return raw && raw.v === 1 && Array.isArray(raw.chapters) ? raw : null
  } catch {
    return null
  }
}

/** Every run, newest first. */
export async function listReports(fs: VaultFs): Promise<ReportRun[]> {
  if (!(await fs.exists(REPORTS_DIR))) return []
  const out: ReportRun[] = []
  for (const { name } of await fs.list(REPORTS_DIR)) {
    if (!name.endsWith('.json')) continue
    const r = await readReport(fs, name.slice(0, -5))
    if (r) out.push(r)
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** Deletes a run: into the trash, as everything the writer deletes. */
export async function deleteReport(fs: VaultFs, id: string): Promise<void> {
  await trashAside(fs, path(id), 'deleted')
}

/** What changed between two runs, the older first. */
export interface ReportComparison {
  fixed: ReportFinding[]
  added: ReportFinding[]
  kept: ReportFinding[]
  chapters: {
    chapter: string
    title: string
    /** The chapter's text changed between the runs. */
    changed: boolean
    tension: [number | null, number | null]
    engagement: [number | null, number | null]
    stop: [boolean, boolean]
  }[]
  /** Setups open in the older run that the newer one pays off. */
  paid: string[]
}

const meanTension = (c?: ChapterReading) => {
  const t = (c?.scenes ?? []).map((s) => s.tension).filter((x): x is number => x != null)
  return t.length ? Math.round((t.reduce((a, b) => a + b, 0) / t.length) * 10) / 10 : null
}

export function compareReports(older: ReportRun, newer: ReportRun): ReportComparison {
  const a = new Map(older.findings.map((f) => [f.id, f]))
  const b = new Map(newer.findings.map((f) => [f.id, f]))
  const ids = [...new Set([...older.chapters, ...newer.chapters].map((c) => c.chapter))]
  const order = newer.chapters.map((c) => c.chapter)
  ids.sort((x, y) => {
    const i = order.indexOf(x)
    const j = order.indexOf(y)
    return (i < 0 ? 1e9 : i) - (j < 0 ? 1e9 : j)
  })
  const openIn = (r: ReportRun) =>
    new Set(r.findings.filter((f) => f.kind === 'setup').map((f) => f.id))
  const wasOpen = openIn(older)
  const nowOpen = openIn(newer)
  return {
    fixed: older.findings.filter((f) => !b.has(f.id)),
    added: newer.findings.filter((f) => !a.has(f.id)),
    kept: newer.findings.filter((f) => a.has(f.id)),
    chapters: ids.map((id) => {
      const x = older.chapters.find((c) => c.chapter === id)
      const y = newer.chapters.find((c) => c.chapter === id)
      return {
        chapter: id,
        title: y?.title ?? x?.title ?? id,
        changed: !x || !y || x.hash !== y.hash,
        tension: [meanTension(x), meanTension(y)],
        engagement: [x?.engagement ?? null, y?.engagement ?? null],
        stop: [!!x?.stop, !!y?.stop],
      }
    }),
    paid: [...wasOpen].filter((id) => !nowOpen.has(id)).map((id) => a.get(id)!.message),
  }
}

/** The pacing map's points: one per chapter read, in order. */
export function pacingMap(run: ReportRun) {
  return run.chapters.map((c) => ({
    chapter: c.chapter,
    title: c.title,
    tension: meanTension(c),
    engagement: c.engagement,
    stop: !!c.stop,
    readersStop: Object.entries(c.readers ?? {})
      .filter(([, r]) => !!r.stop || r.goOn === 'no')
      .map(([id]) => id),
  }))
}

/** A pass the report suggests: which template, which scenes, from which findings. */
export interface SuggestedPass {
  template: 'structure' | 'character' | 'scene' | 'pace' | 'fair-play'
  scenes: string[]
  findings: ReportFinding[]
}

const PASS_OF: Record<ReportFindingKind, SuggestedPass['template']> = {
  hole: 'structure',
  structure: 'structure',
  setup: 'structure',
  doubt: 'character',
  arc: 'character',
  stop: 'scene',
  pacing: 'scene',
}

/**
 * The passes a finished report suggests, in the order editors work: structure first, then
 * characters, then scenes. Each covers only the scenes its findings are about. `genrePass` is
 * the book's genre's own pass (pace for a thriller, fair play for a mystery), which takes the
 * scene pass's place for stops and pacing, and setups in a mystery.
 */
export function suggestPasses(
  run: Pick<ReportRun, 'findings'>,
  genrePass?: string | null,
): SuggestedPass[] {
  const ORDER: SuggestedPass['template'][] = [
    'structure',
    'fair-play',
    'character',
    'pace',
    'scene',
  ]
  const by = new Map<SuggestedPass['template'], SuggestedPass>()
  for (const f of run.findings) {
    let t = PASS_OF[f.kind]
    if (t === 'scene' && genrePass === 'pace') t = 'pace'
    if (f.kind === 'setup' && genrePass === 'fair-play') t = 'fair-play'
    const s = by.get(t) ?? { template: t, scenes: [], findings: [] }
    s.findings.push(f)
    for (const p of f.passages) if (!s.scenes.includes(p.scene)) s.scenes.push(p.scene)
    by.set(t, s)
  }
  return ORDER.flatMap((t) => (by.has(t) ? [by.get(t)!] : []))
}
