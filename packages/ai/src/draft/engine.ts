import {
  bookOf,
  fieldsOf,
  fieldText,
  hash53,
  sceneBeatList,
  sceneFields,
  sceneInfo,
  sceneKeywords,
  tipsText,
  unwritten,
} from '@shiro/core'
import { isHidden, textOf, visibleEntries, type Book } from '../agent/book'
import { chapterLength } from '../agent/ideas'
import { outlineBlock, projectCard } from '../agent/context'
import type { ModelHandle } from '../agent/harness'
import { writtenIn } from '../agent/spelling'
import { structuredCall } from '../agent/structured'
import { tokens } from '../agent/text'
import type { SystemBlock, Usage } from '../types'

// The outline layer moved beside the project card, which Plan beats reads too.
export { outlineBlock }

/**
 * The first draft engine (docs/start-with-ai, "The first draft"): what lets a book drafted scene
 * after scene read as one story. Before each scene Shiro writes a short brief from the story so
 * far; each beat is written with that brief, the whole scene so far, the end of the scene before
 * and the start of the next; after the scene, Shiro notes what changed in a story ledger that every
 * later scene reads. The ledger is Shiro's working file, not the writer's: the writer steers the
 * draft through the book, their comments and the taste check, and the ledger follows the text.
 */

/**
 * Where the ledger is kept: with the writer's own files, as the drafts it was written from are. In
 * a cloud book its notes, held comments, checks and taste answer are this writer's, never synced to
 * co-authors, whose devices each wrote the whole file over the others' and could merge two of them
 * into one that no longer reads.
 */
export const LEDGER_FILE = '.shiro/private/story-ledger.json'
/** Where the ledger was kept before, shared with the book: still read when there is no other. */
export const SHARED_LEDGER_FILE = '.shiro/story-ledger.json'

export interface LedgerPerson {
  name: string
  /** Where they are when the last scene ends. */
  where: string
  /** How they are: hurt, angry, in love, hiding something. */
  state: string
  /** What they know that matters, and what they don't. */
  knows: string
  /** The scene that last changed them, so dropping that scene's draft can put them back. */
  from?: string
}

/**
 * What the ledger took from one scene, so it can be taken back when the scene's text goes (its
 * draft dropped, written again): the text it was read from, and what it added or changed.
 */
export interface SceneRead {
  /** A hash of the text the note was read from (`noteHash`): a note of other words is stale. */
  hash: string
  /** The facts it stated, as they stand in `facts`. */
  facts: string[]
  /** The threads it opened, and those it closed, as they were written. */
  opened: string[]
  closed: string[]
  /** The people it changed, each as they were before it (null: it brought them in). */
  people: { name: string; was: LedgerPerson | null }[]
}

export interface StoryLedger {
  version: 1
  /** What happened in each scene drafted or read, by scene id: one or two sentences. */
  scenes: Record<string, string>
  /**
   * What each scene's note took, by scene id: missing for notes from before it was kept, which
   * can only forget their summary.
   */
  read?: Record<string, SceneRead>
  /** The people on stage so far, as the last scene leaves them. */
  people: LedgerPerson[]
  /** Promises and questions the story opened and has not closed yet. */
  threads: string[]
  /** What no later scene may contradict: objects, wounds, time, weather, places, names. */
  facts: string[]
  /** What the drafts already used, so the next ones read fresh. */
  used: { openings: string[]; closings: string[]; phrases: string[] }
  /** A passage whose voice every scene keeps: the writer's own text, else the first draft's. */
  voice?: string
  /** What the chapter checks found in the drafts, by scene: each with the passage it quotes. */
  checks?: Record<string, DraftCheck[]>
  /**
   * The setups and payoffs plan (draft/plan.ts), each tied to a beat; missing until it is made.
   * An empty list: planned, and the book had nothing to plant.
   */
  payoffs?: Payoff[]
  /**
   * The taste check after the first chapter drafted: `asked` while the draft waits for the writer,
   * `done` once they said what to keep and change (or skipped it).
   */
  taste?: 'asked' | 'done'
  /** The characters Shiro drafted a voice for (draft/plan.ts): never drafted again. */
  cast?: string[]
  /**
   * Comments made while the whole draft is written, which Shiro takes up at the end of the
   * chapter it is on (docs/start-with-ai, "The first draft", pick 4B): their ids, in order.
   */
  held?: string[]
  /**
   * What the writer's comments ask of the rest of the book (pick 5A), as rules every later scene
   * keeps, each with the comment it came from so the writer can take it back.
   */
  notes?: LedgerNote[]
  /**
   * Written scenes the catch-up left unread, older than the ones it read before a draft (a long
   * manuscript drafted on from its end): never read later, or each scene drafted would read six
   * more of them, backwards, and fold their old states over the newer ones.
   */
  skipped?: string[]
  /**
   * How many times the setups and payoffs plan and the characters' voices were asked for and did
   * not come: asked again with the next scenes, a few times at most (`PLAN_TRIES`).
   */
  tried?: { payoffs?: number; cast?: number }
  /**
   * Scenes drafted in a shared book, where a draft is a proposal for the team: the proposal's id,
   * by scene, while it waits. The scene is not drafted again meanwhile; its note goes once the
   * proposal is turned down, as what never happened.
   */
  proposed?: Record<string, string>
}

/** The plan and the voices are asked for this many times at most, a scene after another. */
export const PLAN_TRIES = 3

/** A writer's comment that steers the rest of the draft, as one rule. */
export interface LedgerNote {
  comment: string
  rule: string
}

/** Where a setup is planted or pays off: a scene, and the beat of it (0 without beats). */
export interface PayoffAt {
  scene: string
  beat: number
  /** The beat's words when it was planned, to find it again when the beats move. */
  text: string
}

/** Something planted early that pays off later, both ends tied to a beat. */
export interface Payoff {
  id: string
  /** What is planted: an object, a skill, a line, a fear, a rule of the world. */
  what: string
  /** How it pays off. */
  pays: string
  setup: PayoffAt
  payoff: PayoffAt
  /** The setup's scene was drafted and planted it (false: drafted without it). */
  planted?: boolean
  /** The payoff's scene was drafted and paid it off. */
  paid?: boolean
}

export interface DraftCheck {
  id: string
  message: string
  quote: string
}

export function emptyLedger(): StoryLedger {
  return {
    version: 1,
    scenes: {},
    people: [],
    threads: [],
    facts: [],
    used: { openings: [], closings: [], phrases: [] },
  }
}

/** A ledger read from its file, every list there whatever the file held. */
export function readLedger(raw: string | null | undefined): StoryLedger {
  const out = emptyLedger()
  if (!raw) return out
  try {
    const v = JSON.parse(raw) as Partial<StoryLedger>
    const strings = (x: unknown) =>
      Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && !!s.trim()) : []
    const person = (p: Partial<LedgerPerson>): LedgerPerson => ({
      name: String(p.name),
      where: String(p.where ?? ''),
      state: String(p.state ?? ''),
      knows: String(p.knows ?? ''),
      ...(typeof p.from === 'string' && p.from ? { from: p.from } : {}),
    })
    if (v.scenes && typeof v.scenes === 'object')
      for (const [k, s] of Object.entries(v.scenes)) if (typeof s === 'string') out.scenes[k] = s
    if (Array.isArray(v.people))
      out.people = v.people
        .filter((p) => p && typeof p.name === 'string' && p.name.trim())
        .map(person)
    if (v.read && typeof v.read === 'object') {
      const read: Record<string, SceneRead> = {}
      for (const [k, x] of Object.entries(v.read)) {
        if (!x || typeof x.hash !== 'string') continue
        read[k] = {
          hash: x.hash,
          facts: strings(x.facts),
          opened: strings(x.opened),
          closed: strings(x.closed),
          people: Array.isArray(x.people)
            ? x.people.flatMap((c) =>
                c && typeof c.name === 'string'
                  ? [{ name: c.name, was: c.was?.name ? person(c.was) : null }]
                  : [],
              )
            : [],
        }
      }
      if (Object.keys(read).length) out.read = read
    }
    out.threads = strings(v.threads)
    out.facts = strings(v.facts)
    out.used = {
      openings: strings(v.used?.openings),
      closings: strings(v.used?.closings),
      phrases: strings(v.used?.phrases),
    }
    if (typeof v.voice === 'string' && v.voice.trim()) out.voice = v.voice
    if (v.checks && typeof v.checks === 'object') {
      const checks: Record<string, DraftCheck[]> = {}
      for (const [k, list] of Object.entries(v.checks)) {
        if (!Array.isArray(list)) continue
        const ok = list.filter(
          (c): c is DraftCheck =>
            !!c && typeof c.message === 'string' && typeof c.quote === 'string',
        )
        if (ok.length)
          checks[k] = ok.map((c) => ({
            id: String(c.id ?? ''),
            message: c.message,
            quote: c.quote,
          }))
      }
      if (Object.keys(checks).length) out.checks = checks
    }
    const held = strings(v.held)
    if (held.length) out.held = held
    const skipped = strings(v.skipped)
    if (skipped.length) out.skipped = skipped
    const count = (x: unknown) => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : 0)
    const tried = { payoffs: count(v.tried?.payoffs), cast: count(v.tried?.cast) }
    if (tried.payoffs || tried.cast) out.tried = tried
    if (Array.isArray(v.notes)) {
      const notes = v.notes.flatMap((x) =>
        x && typeof x.comment === 'string' && typeof x.rule === 'string' && x.rule.trim()
          ? [{ comment: x.comment, rule: x.rule.trim() }]
          : [],
      )
      if (notes.length) out.notes = notes
    }
    if (Array.isArray(v.payoffs)) {
      const at = (x: unknown): PayoffAt | null => {
        const o = x as Partial<PayoffAt> | null
        return o && typeof o.scene === 'string' && o.scene
          ? {
              scene: o.scene,
              beat: Number.isInteger(o.beat) && o.beat! >= 0 ? o.beat! : 0,
              text: String(o.text ?? ''),
            }
          : null
      }
      out.payoffs = v.payoffs.flatMap((p) => {
        const setup = at(p?.setup)
        const payoff = at(p?.payoff)
        if (!p || typeof p.what !== 'string' || !p.what.trim() || !setup || !payoff) return []
        return [
          {
            id: String(p.id ?? ''),
            what: p.what,
            pays: String(p.pays ?? ''),
            setup,
            payoff,
            ...(typeof p.planted === 'boolean' ? { planted: p.planted } : {}),
            ...(typeof p.paid === 'boolean' ? { paid: p.paid } : {}),
          },
        ]
      })
    }
    if (v.taste === 'asked' || v.taste === 'done') out.taste = v.taste
    if (Array.isArray(v.cast)) out.cast = strings(v.cast)
    if (v.proposed && typeof v.proposed === 'object') {
      const proposed: Record<string, string> = {}
      for (const [k, x] of Object.entries(v.proposed))
        if (typeof x === 'string' && x) proposed[k] = x
      if (Object.keys(proposed).length) out.proposed = proposed
    }
  } catch {
    // A broken ledger starts again.
  }
  return out
}

/**
 * How many of each list of what the drafts used a ledger keeps: the newest stay. Facts and threads
 * are all kept; what a prompt gets of them is cut to the model's room when it is written out
 * (`ledgerBlock`).
 */
export const LEDGER_LIMITS = { openings: 16, closings: 16, phrases: 40 }

/** Words in a text, as a list. */
const words = (s: string) => s.split(/\s+/).filter(Boolean)
/** The last `n` words of a text, from a paragraph's start when one is near. */
export function lastWords(s: string, n: number): string {
  const w = words(s)
  if (w.length <= n) return s.trim()
  const cut = w.slice(-n).join(' ')
  const at = s.lastIndexOf(cut.slice(0, 40))
  return (at >= 0 ? s.slice(at) : cut).trim()
}

/** The scenes Shiro may read, in book order. */
function scenesOf(b: Book) {
  return b.vault.scenes().filter((s) => !isHidden(b, s.id))
}

/** What a prompt's ledger is cut to: the room it has, and the scene the call is about. */
export interface LedgerView {
  /** Tokens the ledger may take at most (`ledgerBudget`); none: the whole ledger. */
  budget?: number
  /** The scene being written or read: its chapter stays scene by scene, its people in full. */
  scene?: string
}

/**
 * Tokens the ledger may take in a call to a model with this context window: an eighth of it,
 * between 1,200 and 12,000. The rest is the outline, the scene before, the brief and the scene.
 */
export const ledgerBudget = (window: number): number =>
  Math.round(Math.min(12_000, Math.max(1_200, window / 8)))

/** The ledger's view for a call on this model about this scene. */
export const ledgerView = (m: ModelHandle | null | undefined, scene?: string): LedgerView => ({
  ...(m ? { budget: ledgerBudget(m.profile.context) } : {}),
  ...(scene ? { scene } : {}),
})

/**
 * Who a name in the ledger is: the Notebook's name for it (an entry's name or one of its aliases),
 * else the one full name it opens among the Notebook's characters and `known` ("Anna" is "Anna
 * Keller" when no other full name starts with Anna), else the name itself.
 */
export function personNamer(b: Book, known: string[]): (name: string) => string {
  const entries = visibleEntries(b)
  const full = new Map<string, string>()
  for (const n of [...entries.filter((e) => e.kind === 'character').map((e) => e.name), ...known]) {
    const w = n.trim().split(/\s+/)
    if (w.length < 2) continue
    const k = w[0]!.toLowerCase()
    const had = full.get(k)
    if (had === undefined) full.set(k, n.trim())
    else if (had && !same(had, n)) full.set(k, '')
  }
  const notebook = (n: string) => {
    const e = b.world?.find(n)
    return e && entries.includes(e) ? e.name : null
  }
  return (name) => {
    const t = name.trim()
    const own = notebook(t)
    if (own) return own
    const opens = /\s/.test(t) ? '' : full.get(t.toLowerCase())
    return opens ? (notebook(opens) ?? opens) : t
  }
}

/** How hard a ledger is cut to fit, from nothing cut to the most. */
interface Cut {
  /** Chapters right before the scene's own kept scene by scene; older ones fold to a line each. */
  chapters: number
  /** Words a folded chapter's line gets. */
  fold: number
  /** Scenes of the scene's own chapter kept scene by scene, the latest; the earlier ones fold. */
  own: number
  /** The newest facts and threads kept whole; the older ones, past the founding ones, compacted. */
  facts: number
  threads: number
  /** Words a compacted fact or thread keeps. */
  compact: number
  /** People not in the scene: their name and where they are only. */
  brief: boolean
}
const ALL = Number.POSITIVE_INFINITY
const CUTS: Cut[] = [
  { chapters: ALL, fold: 0, own: ALL, facts: ALL, threads: ALL, compact: 0, brief: false },
  { chapters: 1, fold: 60, own: ALL, facts: ALL, threads: ALL, compact: 0, brief: false },
  { chapters: 0, fold: 40, own: ALL, facts: 40, threads: 15, compact: 12, brief: false },
  { chapters: 0, fold: 25, own: ALL, facts: 20, threads: 8, compact: 8, brief: true },
  { chapters: 0, fold: 12, own: 3, facts: 10, threads: 5, compact: 5, brief: true },
]
/** The book's first facts and its first open threads (its main question) stay whole, always. */
const FOUNDING = { facts: 5, threads: 2 }

/** The first `n` words of a text, marked when cut. */
const clip = (s: string, n: number) => {
  const w = words(s)
  return w.length > n ? `${w.slice(0, n).join(' ')}…` : s.trim()
}

/**
 * The ledger as the model reads it: what happened so far, who is where, what stays open, what no
 * scene may contradict. With a budget it is cut to fit, the same way every time for the same
 * ledger: chapters well behind the scene fold to a line each, the older facts and threads are
 * compacted (the founding ones stay whole), and people not in the scene keep only where they
 * are. Only what is sent is cut; the ledger keeps everything.
 */
export function ledgerBlock(b: Book, l: StoryLedger, o: LedgerView = {}): string {
  const shape = ledgerShape(b, l, o)
  let text = ''
  for (const cut of CUTS) {
    text = renderLedger(shape, cut, NONE)
    if (!o.budget || tokens(text) <= o.budget) return text
  }
  // Still too long at the hardest cut: the oldest of what is in brief is left out of this prompt,
  // a line at a time, from whichever list has the most left to give: the people not in the scene
  // that no scene moved for longest, the earliest chapters, the older facts and threads.
  const cut = CUTS[CUTS.length - 1]!
  const most = shape.droppable(cut)
  const out = { ...NONE }
  const kinds = ['people', 'chapters', 'facts', 'threads'] as const
  for (;;) {
    const k = kinds.reduce((a, x) => (most[x] - out[x] > most[a] - out[a] ? x : a), kinds[0])
    if (most[k] - out[k] <= 0) return text
    out[k]++
    text = renderLedger(shape, cut, out)
    if (!o.budget || tokens(text) <= o.budget) return text
  }
}

type Dropped = { chapters: number; facts: number; threads: number; people: number }
const NONE: Dropped = { chapters: 0, facts: 0, threads: 0, people: 0 }

interface LedgerShape {
  /** The scenes noted, by chapter in book order, and where the scene's own chapter is. */
  chapters: { title: string; scenes: { title: string; text: string }[] }[]
  at: number
  /** `moved`: where the scene that last changed them comes in the book (-1: not known). */
  people: (LedgerPerson & { here: boolean; moved: number })[]
  facts: string[]
  threads: string[]
  droppable(c: Cut): Dropped
}

/** What the ledger holds, in the order it is written out, people merged by who they are. */
function ledgerShape(b: Book, l: StoryLedger, o: LedgerView): LedgerShape {
  const chapters: LedgerShape['chapters'] = []
  const ids: (string | null)[] = []
  const all = scenesOf(b)
  const chapterOf = (id: string) => b.vault.chapterOf(id)?.id ?? null
  for (const s of all) {
    if (!l.scenes[s.id]) continue
    const ch = chapterOf(s.id)
    if (ids[ids.length - 1] !== ch || !chapters.length) {
      ids.push(ch)
      chapters.push({ title: b.vault.chapterOf(s.id)?.title || 'Loose scenes', scenes: [] })
    }
    chapters[chapters.length - 1]!.scenes.push({ title: s.title, text: l.scenes[s.id]! })
  }
  // The scene's chapter, else the chapter of the last scene noted.
  const own = o.scene && b.vault.node(o.scene) ? chapterOf(o.scene) : ids[ids.length - 1]
  const order = [...new Set(all.map((s) => chapterOf(s.id)))]
  const rank = (ch: string | null | undefined) => order.indexOf(ch ?? null)
  // Chapters noted before the scene's own: how far behind each is.
  const at = ids.filter((x) => rank(x) < rank(own)).length
  const name = personNamer(
    b,
    l.people.map((p) => p.name),
  )
  const node = o.scene ? b.vault.node(o.scene) : undefined
  const info = node ? sceneInfo(node) : null
  const here = new Set(
    [info?.pov, ...(info?.cast ?? [])]
      .filter((x): x is string => !!x?.trim())
      .map((x) => name(x).toLowerCase()),
  )
  const people: LedgerShape['people'] = []
  for (const p of l.people) {
    const n = name(p.name)
    const i = people.findIndex((x) => same(x.name, n))
    const was = people[i]
    const merged = {
      name: n,
      where: p.where || was?.where || '',
      state: p.state || was?.state || '',
      knows: p.knows || was?.knows || '',
      here: here.has(n.toLowerCase()),
      moved: Math.max(was?.moved ?? -1, p.from ? all.findIndex((s) => s.id === p.from) : -1),
    }
    if (was) people[i] = merged
    else people.push(merged)
  }
  return {
    chapters,
    at,
    people,
    facts: l.facts,
    threads: l.threads,
    droppable: (c) => ({
      chapters: Math.max(0, at - c.chapters),
      facts: Math.max(0, l.facts.length - FOUNDING.facts - c.facts),
      threads: Math.max(0, l.threads.length - FOUNDING.threads - c.threads),
      people: people.filter((p) => !p.here).length,
    }),
  }
}

function renderLedger(shape: LedgerShape, cut: Cut, drop: Dropped): string {
  const parts: string[] = []
  const fold = (title: string, scenes: { text: string }[]) => {
    // Each scene in brief; with too few words for that, how the chapter starts and how it ends.
    const each = Math.floor(cut.fold / scenes.length)
    const ends = [scenes[0]!, scenes[scenes.length - 1]!]
    const said =
      each >= 6 || scenes.length < 3
        ? scenes.map((x) => clip(x.text, Math.max(6, each))).join(' ')
        : ends.map((x) => clip(x.text, Math.max(6, Math.floor(cut.fold / 2)))).join(' … ')
    return `- ${title} (${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}): ${said}`
  }
  const story: string[] = []
  let folded = false
  let left = 0
  shape.chapters.forEach((ch, i) => {
    const behind = shape.at - i
    if (i < shape.at && behind > cut.chapters) {
      folded = true
      if (i < drop.chapters) left++
      else story.push(fold(ch.title, ch.scenes))
      return
    }
    // The scene's own chapter: its earlier scenes fold when only the latest are kept.
    const own = i === shape.at && ch.scenes.length > cut.own ? ch.scenes.length - cut.own : 0
    if (own) {
      folded = true
      story.push(fold(`Earlier in ${ch.title}`, ch.scenes.slice(0, own)))
    }
    for (const x of ch.scenes.slice(own)) story.push(`- ${x.title}: ${x.text}`)
  })
  if (left)
    story.unshift(`- (${left} earlier ${left === 1 ? 'chapter' : 'chapters'} left out for room)`)
  if (story.length)
    parts.push(
      `${folded ? 'The story so far, the earlier chapters in brief, then scene by scene' : 'The story so far, scene by scene'}:\n${story.join('\n')}`,
    )
  const people = shape.people.filter((p) => p.here || !cut.brief) as typeof shape.people
  const away = shape.people.filter((p) => !p.here)
  // Left out for room: those no scene moved for longest, the earliest listed first among equals.
  const gone = new Set(
    [...away]
      .sort((a, b) => a.moved - b.moved || away.indexOf(a) - away.indexOf(b))
      .slice(0, drop.people),
  )
  const others = cut.brief ? away.filter((p) => !gone.has(p)) : []
  const row = (p: LedgerPerson, full: boolean) =>
    `- ${p.name}${p.where ? `, ${p.where}` : ''}${full && p.state ? `. ${p.state}` : ''}${full && p.knows ? `. Knows: ${p.knows}` : ''}`
  if (people.length || others.length)
    parts.push(
      `Where everyone is now:\n${[...people.map((p) => row(p, true)), ...others.map((p) => row(p, false))].join('\n')}`,
    )
  const list = (all: string[], founding: number, whole: number, dropped: number, label: string) => {
    if (all.length <= founding + whole) return all.map((x) => `- ${x}`)
    const first = all.slice(0, founding)
    const middle = all.slice(founding, all.length - whole).slice(dropped)
    const last = all.slice(all.length - whole)
    return [
      ...first.map((x) => `- ${x}`),
      ...(middle.length || dropped
        ? [
            `- ${label}: ${middle.map((x) => clip(x.replace(/[.;]+\s*$/, ''), cut.compact)).join('; ')}${dropped ? ` (and ${dropped} older, left out for room)` : ''}`,
          ]
        : []),
      ...last.map((x) => `- ${x}`),
    ]
  }
  if (shape.threads.length)
    parts.push(
      `Still open:\n${list(shape.threads, FOUNDING.threads, cut.threads, drop.threads, 'Also open, in short').join('\n')}`,
    )
  if (shape.facts.length)
    parts.push(
      `Never contradict:\n${list(shape.facts, FOUNDING.facts, cut.facts, drop.facts, 'And, in short').join('\n')}`,
    )
  return parts.length
    ? `The story ledger, kept as the book is drafted.\n\n${parts.join('\n\n')}`
    : ''
}

/** What the scene should not reuse: openings, closings and phrases the drafts already have. */
export function freshnessBlock(l: StoryLedger): string {
  const u = l.used
  const lists = [
    u.openings.length && `Openings already used:\n${u.openings.map((x) => `- ${x}`).join('\n')}`,
    u.closings.length &&
      `Closing lines already used:\n${u.closings.map((x) => `- ${x}`).join('\n')}`,
    u.phrases.length && `Phrases already used too often: ${u.phrases.join('; ')}`,
  ].filter(Boolean)
  return lists.length
    ? `Keep the prose fresh: do not open, close or phrase anything like these again.\n${lists.join('\n')}`
    : ''
}

/**
 * The layers every call of a drafting run shares, after Shiro's own: the outline, the voice to
 * keep and the ledger. All stable. The outline and the voice are the same for the whole book, so
 * the last of them ends a cached prefix of its own that the next scene reads again; the ledger
 * changes after every scene and is cached with the scene's beats. In a collection, `id`'s piece
 * is all of the ledger it reads.
 */
export function draftSystem(b: Book, l: StoryLedger, view: LedgerView = {}): SystemBlock[] {
  const out: SystemBlock[] = [{ text: outlineBlock(b), stable: true, label: 'project' }]
  if (l.voice?.trim())
    out.push({
      text: `Keep this voice: the same rhythm, register, distance and kind of detail as this passage, never its events or words.\n<<<\n${l.voice.trim()}\n>>>`,
      stable: true,
      label: 'skills',
    })
  out[out.length - 1]!.breakpoint = true
  const ledger = ledgerBlock(b, view.scene ? inPiece(b, l, view.scene) : l, view)
  if (ledger) out.push({ text: ledger, stable: true, label: 'memory' })
  return out
}

/** Whether the book is a collection: separate pieces (stories, essays), each standing alone. */
export const isCollection = (b: Book): boolean =>
  bookOf(b.vault.project, b.vault.series).shape === 'collection'

/** The scenes of `id`'s piece in a collection (its chapter), in order; the whole book otherwise. */
function pieceOf(b: Book, id: string) {
  const all = scenesOf(b)
  if (!isCollection(b)) return all
  const chapter = b.vault.chapterOf(id)?.id ?? null
  return all.filter((s) => (b.vault.chapterOf(s.id)?.id ?? null) === chapter)
}

/**
 * The ledger as `id`'s piece reads it, in a collection: what happened in its own scenes only, and
 * the people, the open threads and the facts those scenes' notes brought (no one and nothing
 * until the piece has a scene of its own in it). A scene whose note is from before notes kept
 * what they took cannot say what is its own: the piece then reads everyone and everything. What
 * the drafts already used stays, so no piece opens or closes like another. A book that is not a
 * collection reads the whole ledger.
 */
export function inPiece(b: Book, l: StoryLedger, id: string): StoryLedger {
  if (!isCollection(b)) return l
  const own = new Set(pieceOf(b, id).map((s) => s.id))
  const scenes = Object.fromEntries(Object.entries(l.scenes).filter(([k]) => own.has(k)))
  const noted = Object.keys(scenes).filter((k) => k !== id)
  if (!noted.length) return { ...l, scenes, people: [], threads: [], facts: [] }
  const reads = noted.map((k) => l.read?.[k])
  if (reads.some((r) => !r)) return { ...l, scenes }
  const facts = new Set(reads.flatMap((r) => r!.facts))
  const opened = new Set(reads.flatMap((r) => r!.opened))
  const names = new Set(reads.flatMap((r) => r!.people.map((p) => p.name)))
  return {
    ...l,
    scenes,
    people: l.people.filter((p) => names.has(p.name) || (p.from != null && own.has(p.from))),
    threads: l.threads.filter((t) => opened.has(t)),
    facts: l.facts.filter((f) => facts.has(f)),
  }
}

/** The scene's neighbours: the one before (its text or draft) and the one after (its plan). */
export function neighbours(
  b: Book,
  id: string,
  drafts: Record<string, string>,
): {
  at: number
  total: number
  chapter: string
  previous: { title: string; text: string } | null
  next: { title: string; synopsis: string; beat: string } | null
} {
  // In a collection the neighbours are the piece's: the story or essay before is another one.
  const all = pieceOf(b, id)
  const i = all.findIndex((s) => s.id === id)
  const prev = i > 0 ? all[i - 1]! : null
  const next = i >= 0 && i < all.length - 1 ? all[i + 1]! : null
  const text = (sid: string) => {
    // A template's headings alone are no text: the draft stands in for them.
    const own = textOf(b, sid)
    return (unwritten(own) ? '' : own.trim()) || drafts[sid]?.trim() || ''
  }
  return {
    at: i + 1,
    total: all.length,
    chapter: b.vault.chapterOf(id)?.title ?? '',
    previous: prev ? { title: prev.title, text: text(prev.id) } : null,
    next: next
      ? {
          title: next.title,
          synopsis: sceneInfo(next).synopsis,
          beat: sceneBeatList(next).find((x) => x.trim()) ?? '',
        }
      : null,
  }
}

/** Words of the scene before a draft reads: enough to carry its voice, its last image and mood. */
export const PREVIOUS_WORDS = 1500

/**
 * What a drafting call adds to its task: where the scene sits, the end of the scene before, where
 * the story goes next, the brief, and what not to reuse.
 */
export function draftContext(
  b: Book,
  l: StoryLedger,
  id: string,
  o: { brief: string; drafts: Record<string, string>; chapterWords?: number },
): string {
  const n = neighbours(b, id, o.drafts)
  const piece = isCollection(b)
  const parts = [
    piece
      ? `This is scene ${n.at} of ${n.total} of ${n.chapter ? `"${n.chapter}"` : 'its piece'}, one piece of a collection: it stands alone, and nothing of the other pieces carries into it.`
      : `This is scene ${n.at} of ${n.total}${n.chapter ? `, in ${n.chapter}` : ''}.`,
    // How long its chapter runs (the writer's chapters, With AI): its scenes share it.
    o.chapterWords && o.chapterWords > 0
      ? `Its chapter runs about ${chapterLength(o.chapterWords)} words in all; this scene is its share of that, no more.`
      : '',
    n.previous?.text
      ? `The scene before, "${n.previous.title}", ends like this (pick up its thread, never repeat it):\n<<<\n${lastWords(n.previous.text, PREVIOUS_WORDS)}\n>>>`
      : '',
    n.next
      ? `The scene after this one, "${n.next.title}": ${n.next.synopsis || 'not planned yet'}${n.next.beat ? ` It opens on: ${n.next.beat}` : ''}. Set it up, never write it.`
      : piece
        ? 'This is the piece’s last scene: end the piece.'
        : 'This is the book’s last scene.',
    o.brief.trim() ? `The brief for this scene:\n${o.brief.trim()}` : '',
    notesBlock(l),
    freshnessBlock(l),
  ]
  return parts.filter(Boolean).join('\n\n')
}

/** The writer's notes for the rest of the book, from their comments on the draft so far. */
export function notesBlock(l: StoryLedger): string {
  const rules = (l.notes ?? []).map((x) => x.rule).filter(Boolean)
  return rules.length
    ? `What the writer asked of the rest of the book while reading the draft (keep every one):\n${rules.map((r) => `- ${r}`).join('\n')}`
    : ''
}

/** Whether the book is fiction: a story with characters, not a book that explains or argues. */
export const isFiction = (b: Book): boolean => bookOf(b.vault.project, b.vault.series).fiction

/**
 * The scene's own plan, as both calls read it: what happens, who and where, its label, plotlines,
 * keywords and properties (tension 7/10, heat 3/10), its beats, and the tips of its plan with the
 * writer's answers (docs/templates, “The scene's plan”).
 */
export function planOf(b: Book, id: string): string {
  const node = b.vault.node(id)
  if (!node) return ''
  const info = sceneInfo(node)
  const beats = sceneBeatList(node).filter((x) => x.trim())
  const plotlines = Array.isArray(node.meta.plotlines)
    ? node.meta.plotlines.map(String).filter(Boolean)
    : []
  const keywords = sceneKeywords(node)
  const tips = tipsText(node.meta)
  const unit = isFiction(b) ? 'Scene' : 'Section'
  return [
    `${unit}: ${node.title}`,
    info.synopsis && `${isFiction(b) ? 'What happens' : 'What it covers'}: ${info.synopsis}`,
    info.pov && `Point of view: ${info.pov}`,
    info.cast.length ? `In it: ${info.cast.join(', ')}` : '',
    info.location && `Where: ${info.location}`,
    info.label && `Label: ${info.label}`,
    plotlines.length ? `Plotlines: ${plotlines.join(', ')}` : '',
    keywords.length ? `Keywords: ${keywords.join(', ')}` : '',
    // A property's help says what its value means ("from 1, calm, to 5, can't breathe").
    ...sceneFields(node, fieldsOf(b.vault)).map(
      (f) => `${f.def.name}: ${fieldText(f.def, f.value)}${f.def.help ? ` (${f.def.help})` : ''}`,
    ),
    beats.length ? `Beats:\n${beats.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : '',
    tips ? `Tips from its plan (a question, then the writer's answer):\n${tips}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * The shared system for the brief and the ledger: the card, the outline, the ledger. The card
 * leaves out the counts, which change with every scene that lands: the note after a scene reads
 * the cache its brief wrote, and the next scene's brief reads it up to the outline.
 */
function notesSystem(b: Book, l: StoryLedger, view: LedgerView): SystemBlock[] {
  return [
    {
      text: isFiction(b)
        ? 'You are Shiro, a novelist’s story editor. You keep track of a book while it is drafted scene by scene, so every scene agrees with what came before and sets up what comes next.'
        : 'You are Shiro, a writer’s editor. You keep track of a book while it is drafted section by section, so every section builds on what the reader already has and prepares what comes next.',
      stable: true,
      label: 'instructions',
    },
    { text: projectCard(b, { counts: false }), stable: true, label: 'project' },
    ...draftSystem(b, { ...l, voice: undefined }, view),
  ]
}

export interface SceneBrief {
  going_in: string
  goal: string
  turn: string
  last_image: string
  threads: string[]
  avoid: string
}

/** A brief as the drafting call reads it. */
export function briefText(r: SceneBrief, fiction = true): string {
  return [
    r.going_in && `${fiction ? 'Going in' : 'What the reader has already'}: ${r.going_in}`,
    r.goal &&
      `${fiction ? 'What the point of view character wants here' : 'What the reader comes away with'}: ${r.goal}`,
    r.turn && `${fiction ? 'The turn' : 'The key idea'}: ${r.turn}`,
    r.last_image && `End on: ${r.last_image}`,
    r.threads.length ? `Threads to touch: ${r.threads.join('; ')}` : '',
    r.avoid && `Avoid: ${r.avoid}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Before a scene is drafted: a short brief from the ledger, the scene's plan and its neighbours.
 * What the characters carry in, what the scene turns on, the image it ends on.
 */
export async function briefScene(
  m: ModelHandle,
  b: Book,
  l: StoryLedger,
  id: string,
  drafts: Record<string, string>,
  signal?: AbortSignal,
): Promise<{ brief: string; parts: SceneBrief | null; usage: Usage }> {
  const n = neighbours(b, id, drafts)
  const text = [
    planOf(b, id),
    n.previous?.text
      ? `The scene before, "${n.previous.title}", ends:\n<<<\n${lastWords(n.previous.text, 400)}\n>>>`
      : isCollection(b)
        ? 'This is the first scene of its piece.'
        : 'This is the first scene.',
    n.next
      ? `The scene after: "${n.next.title}": ${n.next.synopsis || 'not planned yet'}`
      : isCollection(b)
        ? 'This is the last scene of its piece.'
        : 'This is the last scene.',
    isFiction(b)
      ? `Write a brief for drafting this scene, so it agrees with the story so far and sets up what comes next. Each field one or two short sentences, in ${writtenIn(b.vault.project)}. going_in: where the point of view character stands and what they carry from earlier scenes (wounds, knowledge, mood). goal: what they want in this scene. turn: what changes, the scene's reversal. last_image: the concrete image or line to end on, leading into the next scene. threads: open threads from the ledger this scene should touch (at most 3). avoid: anything the ledger says this scene must not contradict or repeat.`
      : `Write a brief for drafting this section, so it builds on what the reader already has and prepares what comes next. Each field one or two short sentences, in ${writtenIn(b.vault.project)}. going_in: what the reader already knows or believes from earlier sections. goal: what the reader should understand, be able to do or be convinced of by its end. turn: the section's key idea, the shift in how the reader sees it. last_image: the line, example or question to end on, leading into the next section. threads: ideas, promises or examples from the ledger this section should take up (at most 3). avoid: anything the ledger says this section must not contradict or explain again.`,
  ].join('\n\n')
  const r = await structuredCall<SceneBrief>(
    m,
    {
      system: notesSystem(b, l, ledgerView(m, id)),
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      maxTokens: 700,
    },
    {
      name: 'scene_brief',
      schema: {
        type: 'object',
        properties: {
          going_in: { type: 'string' },
          goal: { type: 'string' },
          turn: { type: 'string' },
          last_image: { type: 'string' },
          threads: { type: 'array', items: { type: 'string' } },
          avoid: { type: 'string' },
        },
        required: ['going_in', 'goal', 'turn', 'last_image', 'threads', 'avoid'],
      },
    },
    (v) => (v && typeof (v as SceneBrief).turn === 'string' ? null : 'turn must be a string'),
    signal,
  )
  const v = r.value
  const parts: SceneBrief | null = v
    ? {
        going_in: String(v.going_in ?? ''),
        goal: String(v.goal ?? ''),
        turn: String(v.turn ?? ''),
        last_image: String(v.last_image ?? ''),
        threads: Array.isArray(v.threads) ? v.threads.map(String).slice(0, 3) : [],
        avoid: String(v.avoid ?? ''),
      }
    : null
  return { brief: parts ? briefText(parts, isFiction(b)) : '', parts, usage: r.usage }
}

interface LedgerUpdate {
  happened: string
  delivered?: string[]
  people: LedgerPerson[]
  opened: string[]
  closed: string[]
  facts: string[]
  opening: string
  closing: string
  phrases: string[]
}

/** The first and last sentence of a text. */
function firstSentence(s: string) {
  return (s.trim().match(/^[^.!?…]+[.!?…]+/)?.[0] ?? s.trim().slice(0, 140)).trim()
}
function lastSentence(s: string) {
  const t = s.trim()
  const all = t.match(/[^.!?…]+[.!?…]+["”»]?/g)
  return (all?.[all.length - 1] ?? t.slice(-140)).trim()
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const keep = <T>(list: T[], n: number) => (list.length > n ? list.slice(-n) : list)

/** A hash of a scene's text as the ledger reads it: the spaces at its ends and between words aside. */
export const noteHash = (text: string): string =>
  hash53(text.trim().replace(/\s+/g, ' ')).toString(36)

/**
 * The ledger's note of a scene was read from this text. A note of other words is stale: the
 * scene was written again or changed. A note from before the hash was kept counts as current.
 */
export function notedFrom(l: StoryLedger, id: string, text: string): boolean {
  if (!l.scenes[id]) return false
  const r = l.read?.[id]
  return !r || r.hash === noteHash(text)
}

/**
 * A ledger with a scene's update folded in: people by who they are (`name`), threads opened and
 * closed.
 *
 * `late`: the scene comes before one the ledger already read (the writer changed an early scene
 * during a pause, or it was written again for a check). Only what is the scene's own is taken: what
 * happened in it, its facts and its phrases, and people the ledger did not know. Where everyone is
 * and what is still open stay as the furthest scene left them: read at scene 20, a change in scene
 * 3 sent everyone back to the end of scene 3 and reopened what had closed since.
 *
 * What the scene added or changed is kept beside it (`read`), with `hash`, the hash of the text it
 * was read from; a scene read again first gives back what its last note took.
 */
export function foldLedger(
  before: StoryLedger,
  id: string,
  u: LedgerUpdate,
  o: { late?: boolean; hash?: string; name?: (name: string) => string } = {},
): StoryLedger {
  const l = before.read?.[id] ? forgetScene(before, id) : before
  const late = !!o.late
  // Who a name is (`personNamer`): "Anna" finds "Anna Keller", who keeps the name she has.
  const who = o.name ?? ((n: string) => n.trim())
  const people = [...l.people]
  const changed: SceneRead['people'] = []
  for (const p of u.people) {
    if (!p.name?.trim()) continue
    const i = people.findIndex((x) => same(x.name, p.name) || same(who(x.name), who(p.name)))
    if (late && i >= 0) continue
    const merged: LedgerPerson = {
      name: i >= 0 ? people[i]!.name : p.name.trim(),
      where: p.where?.trim() || people[i]?.where || '',
      state: p.state?.trim() || people[i]?.state || '',
      knows: p.knows?.trim() || people[i]?.knows || '',
      from: id,
    }
    if (!changed.some((c) => same(c.name, merged.name)))
      changed.push({ name: merged.name, was: i >= 0 ? people[i]! : null })
    if (i >= 0) people[i] = merged
    else people.push(merged)
  }
  const closed = u.closed.map((c) => c.trim().toLowerCase()).filter(Boolean)
  const ends = late
    ? []
    : l.threads.filter((t) => closed.some((c) => same(t, c) || t.toLowerCase().includes(c)))
  const opened = late
    ? []
    : u.opened.filter(
        (x, k) =>
          x.trim() &&
          !l.threads.some((t) => same(t, x)) &&
          u.opened.findIndex((y) => same(y, x)) === k,
      )
  const threads = late ? l.threads : [...l.threads.filter((t) => !ends.includes(t)), ...opened]
  const facts = [...l.facts, ...u.facts.filter((f) => f.trim() && !l.facts.some((x) => same(x, f)))]
  // The facts it states: its new ones, and those another scene's note states too. A fact already
  // there that no note claims comes from a note older than `read`, and stays that note's.
  const claimed = (f: string) =>
    Object.entries(l.read ?? {}).some(([k, r]) => k !== id && r.facts.some((x) => same(x, f)))
  const stated = u.facts.filter(
    (f, k) =>
      f.trim() &&
      u.facts.findIndex((x) => same(x, f)) === k &&
      (!l.facts.some((x) => same(x, f)) || claimed(f)),
  )
  const phrases = [
    ...l.used.phrases,
    ...u.phrases.filter((p) => p.trim() && !l.used.phrases.some((x) => same(x, p))),
  ]
  return {
    ...l,
    scenes: { ...l.scenes, [id]: u.happened.trim() },
    read: {
      ...l.read,
      [id]: { hash: o.hash ?? '', facts: stated, opened, closed: ends, people: changed },
    },
    people,
    threads,
    facts,
    used: {
      // The newest scenes' openings and closings are the ones not to repeat.
      openings: late
        ? l.used.openings
        : keep([...l.used.openings, u.opening].filter(Boolean), LEDGER_LIMITS.openings),
      closings: late
        ? l.used.closings
        : keep([...l.used.closings, u.closing].filter(Boolean), LEDGER_LIMITS.closings),
      phrases: keep(phrases, LEDGER_LIMITS.phrases),
    },
  }
}

/**
 * The ledger without what a scene's note took: its draft was dropped, or the scene is written or
 * read again. Its summary goes, the facts only it stated, the threads it opened; the threads it
 * closed are open again, and the people it changed are as they were before it, unless a later
 * scene changed them since. A note from before `read` was kept takes only its summary with it.
 */
export function forgetScene(l: StoryLedger, id: string): StoryLedger {
  const scenes = { ...l.scenes }
  delete scenes[id]
  const read = { ...l.read }
  delete read[id]
  const r = l.read?.[id]
  // Whether the plan's ends in it were delivered is not known any more.
  const payoffs = l.payoffs?.map((p) => {
    if (p.setup.scene === id && p.planted !== undefined) {
      const { planted: _p, ...rest } = p
      void _p
      return rest
    }
    if (p.payoff.scene === id && p.paid !== undefined) {
      const { paid: _p, ...rest } = p
      void _p
      return rest
    }
    return p
  })
  const out: StoryLedger = {
    ...l,
    scenes,
    ...(l.read ? { read } : {}),
    ...(payoffs ? { payoffs } : {}),
  }
  if (!r) return out
  const others = Object.values(read)
  const people = [...l.people]
  for (const c of r.people) {
    const i = people.findIndex((p) => same(p.name, c.name))
    if (i < 0 || people[i]!.from !== id) continue
    if (c.was) people[i] = c.was
    else people.splice(i, 1)
  }
  return {
    ...out,
    people,
    facts: l.facts.filter(
      (f) =>
        !r.facts.some((x) => same(x, f)) || others.some((o) => o.facts.some((x) => same(x, f))),
    ),
    threads: [
      ...l.threads.filter((t) => !r.opened.some((x) => same(x, t))),
      ...r.closed.filter((c) => !l.threads.some((t) => same(t, c))),
    ],
  }
}

/** The scene comes before one the ledger has already read, in the book's order. */
export function readLate(b: Book, l: StoryLedger, id: string): boolean {
  const order = scenesOf(b).map((s) => s.id)
  const at = order.indexOf(id)
  if (at < 0) return false
  return order.slice(at + 1).some((x) => !!l.scenes[x])
}

/** The setups and payoffs a scene plants or pays off, in plan order. */
export function payoffsIn(l: StoryLedger, id: string): Payoff[] {
  return (l.payoffs ?? []).filter((p) => p.setup.scene === id || p.payoff.scene === id)
}

/** Words of a scene the ledger reads at most: a long scene is read from its start and its end. */
const LEDGER_READS = 6000

/**
 * After a scene is drafted (or found written): what happened, who is where, what opened and
 * closed, what no later scene may contradict. Folded into the ledger.
 */
export async function noteScene(
  m: ModelHandle,
  b: Book,
  l: StoryLedger,
  id: string,
  text: string,
  signal?: AbortSignal,
): Promise<{
  ledger: StoryLedger
  /**
   * The note folded into another ledger: the ledger as it stands when the call comes back, so
   * what was kept meanwhile (a comment held, a check found, another scene's note) stays.
   */
  apply: (l: StoryLedger) => StoryLedger
  usage: Usage
} | null> {
  const w = words(text)
  const read =
    w.length > LEDGER_READS
      ? `${w.slice(0, LEDGER_READS / 2).join(' ')}\n[…]\n${w.slice(-LEDGER_READS / 2).join(' ')}`
      : text.trim()
  if (!read) return null
  const due = payoffsIn(l, id)
  const prompt = [
    planOf(b, id),
    `The scene as written:\n<<<\n${read}\n>>>`,
    due.length
      ? `Setups and payoffs planned for this scene:\n${due.map((p) => `- [${p.id}] ${p.setup.scene === id ? `plant: ${p.what}` : `pay off: ${p.pays}`}`).join('\n')}\ndelivered: the ids of those the scene as written really plants or pays off, on the page, not only hinted at in the plan.`
      : '',
    isFiction(b)
      ? `Update the story ledger from this scene, in ${writtenIn(b.vault.project)}. happened: what happened in it, one or two sentences, with the names. people: only those in this scene or whose situation it changes, each with where they are at its end, how they are (state), and what they now know that matters (knows); leave a field empty when it did not change. opened: promises, questions or dangers this scene opens. closed: threads from "Still open" this scene settles, copied as they are written there. facts: concrete details a later scene must not contradict (an object, a wound, the time of day, the weather, a name, a promise made), short. phrases: wording this scene leans on that later scenes should not reuse (a gesture, an image, a tic), at most 5. Copy nothing that is only planned.`
      : `Update the book's ledger from this section, in ${writtenIn(b.vault.project)}. happened: what it covers and what the reader now has from it, one or two sentences. people: only the people it names whose part matters later (a case, a source, an expert, the author), each with what the reader now knows of them (knows); leave where and state empty unless the section says them. opened: questions, promises to the reader or ideas this section raises and leaves for later. closed: threads from "Still open" this section answers, copied as they are written there. facts: what a later section must not contradict or explain again (a term and its meaning, a figure, a claim, an example, a source), short. phrases: wording this section leans on that later sections should not reuse (an image, a turn of phrase), at most 5. Copy nothing that is only planned.`,
    isCollection(b)
      ? 'This book is a collection: note only what belongs to this piece. Nothing of it carries into another piece.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  const r = await structuredCall<LedgerUpdate>(
    m,
    {
      system: notesSystem(b, l, ledgerView(m, id)),
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      maxTokens: 1500,
    },
    {
      name: 'story_ledger',
      schema: {
        type: 'object',
        properties: {
          happened: { type: 'string' },
          people: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                where: { type: 'string' },
                state: { type: 'string' },
                knows: { type: 'string' },
              },
              required: ['name', 'where', 'state', 'knows'],
            },
          },
          opened: { type: 'array', items: { type: 'string' } },
          closed: { type: 'array', items: { type: 'string' } },
          facts: { type: 'array', items: { type: 'string' } },
          phrases: { type: 'array', items: { type: 'string' } },
          delivered: { type: 'array', items: { type: 'string' } },
        },
        required: ['happened', 'people', 'opened', 'closed', 'facts', 'phrases'],
      },
    },
    (v) =>
      v && typeof (v as LedgerUpdate).happened === 'string' ? null : 'happened must be a string',
    signal,
  )
  const v = r.value
  if (!v) return null
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : [])
  const u: LedgerUpdate = {
    happened: String(v.happened ?? ''),
    people: Array.isArray(v.people)
      ? v.people.map((p) => ({
          name: String(p?.name ?? ''),
          where: String(p?.where ?? ''),
          state: String(p?.state ?? ''),
          knows: String(p?.knows ?? ''),
        }))
      : [],
    opened: list(v.opened),
    closed: list(v.closed),
    facts: list(v.facts),
    phrases: list(v.phrases).slice(0, 5),
    opening: firstSentence(text),
    closing: lastSentence(text),
  }
  // An id as the model wrote it back: "[p1]", " p1 " and "P1" are p1.
  const key = (x: string) => x.replace(/[\s[\]]/g, '').toLowerCase()
  const done = new Set(list(v.delivered).map(key))
  const apply = (cur: StoryLedger): StoryLedger => {
    const ledger = foldLedger(cur, id, u, {
      late: readLate(b, cur, id),
      hash: noteHash(text),
      name: personNamer(
        b,
        [...cur.people, ...u.people].map((p) => p.name),
      ),
    })
    if (due.length && cur.payoffs)
      ledger.payoffs = cur.payoffs.map((p) =>
        p.setup.scene === id
          ? { ...p, planted: done.has(key(p.id)) }
          : p.payoff.scene === id
            ? { ...p, paid: done.has(key(p.id)) }
            : p,
      )
    return ledger
  }
  return { ledger: apply(l), apply, usage: r.usage }
}

/** Words of the voice passage every scene keeps. */
export const VOICE_WORDS = 350

/**
 * The passage whose voice the drafts keep: the writer's own longest scene when the book has one,
 * else nothing yet (the first draft written becomes it).
 */
export function writersVoice(b: Book, drafted: ReadonlySet<string>): string {
  let best = ''
  for (const s of scenesOf(b)) {
    if (drafted.has(s.id)) continue
    const own = textOf(b, s.id)
    const t = unwritten(own) ? '' : own.trim()
    if (words(t).length > words(best).length) best = t
  }
  return words(best).length >= 150 ? firstWords(best, VOICE_WORDS) : ''
}

/** The first `n` words of a text, ending on a sentence when one is near. */
export function firstWords(s: string, n: number): string {
  const w = words(s)
  if (w.length <= n) return s.trim()
  const cut = w.slice(0, n).join(' ')
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'))
  return (end > cut.length / 2 ? cut.slice(0, end + 1) : cut).trim()
}

/**
 * The book as a continuity check reads it while drafting: an empty scene reads as its draft. Only
 * reading goes through; nothing is written to the book.
 */
export function withDrafts(b: Book, drafts: Record<string, string>): Book {
  const vault = new Proxy(b.vault, {
    get(target, key) {
      if (key === 'bodyOf')
        return (id: string) => {
          const own = target.bodyOf(id)
          return own.trim() ? own : (drafts[id] ?? own)
        }
      const v = Reflect.get(target, key, target) as unknown
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v
    },
  })
  return { ...b, vault }
}

/** The scenes of `id`'s chapter, in order, and whether `id` is its last. */
export function chapterScenes(b: Book, id: string): { ids: string[]; last: boolean } {
  const all = b.vault.scenes()
  const chapter = b.vault.chapterOf(id)?.id ?? null
  const ids = all.filter((s) => (b.vault.chapterOf(s.id)?.id ?? null) === chapter).map((s) => s.id)
  return { ids, last: ids[ids.length - 1] === id }
}
