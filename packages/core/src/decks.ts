import { LANGUAGES, langOf } from './language'
import type {
  DeckCard,
  DeckCardKind,
  DeckCategory,
  DeckEdition,
  DeckFile,
  DeckPack,
  DeckPlay,
  DeckRecipe,
} from './sync/api'

// Shiro Decks in the app (docs/decks.md): what a deck's cards are to each other, and the six ways
// of playing. Pure: no store, no network, so it is unit tested on its own (test/decks.test.ts).
// The cards themselves are paid content and never live in this repository; they come from Cloud.

/** The two cards on top of every deck, before its own codes. */
export const PATRON_CARD = 'patron'
export const HOW_CARD = 'how'
export type TopCard = typeof PATRON_CARD | typeof HOW_CARD

const KINDS: DeckCardKind[] = [
  'technique',
  'idea',
  'template',
  'flaw',
  'fix',
  'master',
  'you',
  'spark',
  'prescription',
  'anchor',
  'tip',
  'experiment',
  'profile',
  'chart',
  'knot',
  'logbook',
]
const PLAYS: DeckPlay[] = ['spine', 'interview', 'path', 'flaw-fix', 'diagnosis', 'practice']
const SHA = /^[0-9a-f]{64}$/

const str = (x: unknown): x is string => typeof x === 'string'
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every(str)
const faces = (x: unknown) => {
  const f = x as { front?: unknown; reverse?: unknown } | null
  return !!f && str(f.front) && SHA.test(f.front) && str(f.reverse) && SHA.test(f.reverse)
}

function parseCard(x: unknown): DeckCard | null {
  const c = x as Partial<DeckCard> | null
  if (!c || !str(c.id) || !str(c.name) || !str(c.category) || !faces(c)) return null
  if (!KINDS.includes(c.kind as DeckCardKind)) return null
  return {
    id: c.id,
    name: c.name,
    category: c.category,
    kind: c.kind as DeckCardKind,
    type: str(c.type) ? c.type : '',
    for: str(c.for) ? c.for : '',
    steps: strs(c.steps) ? c.steps : [],
    next: strs(c.next) ? c.next : [],
    front: c.front as string,
    reverse: c.reverse as string,
    ...(str(c.then) ? { then: c.then } : {}),
    ...(str(c.now) ? { now: c.now } : {}),
    ...(str(c.pair) ? { pair: c.pair } : {}),
    ...(typeof c.anchor === 'number' ? { anchor: c.anchor } : {}),
    ...(strs(c.passes) ? { passes: c.passes } : {}),
    ...(str(c.who) ? { who: c.who } : {}),
    ...(str(c.knot) ? { knot: c.knot } : {}),
    ...(str(c.asks) ? { asks: c.asks } : {}),
    ...(str(c.by) ? { by: c.by } : {}),
    ...(Array.isArray(c.line)
      ? { line: c.line.filter((r) => !!r && str(r.card) && str(r.text)) }
      : {}),
    ...(c.turned === true ? { turned: true as const } : {}),
  }
}

/** A recipe that can be shown: a problem, a cause and at least one question. */
function parseRecipe(x: unknown): DeckRecipe | null {
  const r = x as Partial<DeckRecipe> | null
  if (!r || !str(r.id) || !str(r.problem) || !r.problem || !str(r.cause)) return null
  const w = r.worksheet
  if (!w || !strs(w.rows) || !w.rows.length) return null
  const see = r.see
  return {
    id: r.id,
    problem: r.problem,
    cause: r.cause,
    read: strs(r.read) ? r.read : [],
    worksheet: { ...(str(w.from) ? { from: w.from } : {}), rows: w.rows },
    tonight: str(r.tonight) ? r.tonight : '',
    ...(see && str(see.card) && Array.isArray(see.rows)
      ? { see: { card: see.card, rows: see.rows.filter((n) => Number.isInteger(n) && n > 0) } }
      : {}),
    words: strs(r.words) ? r.words : [],
  }
}

function parseEdition(x: unknown): DeckEdition | null {
  const e = x as Partial<DeckEdition> | null
  if (!e || !str(e.title) || !str(e.box) || !SHA.test(e.box)) return null
  if (!faces(e.patronCard) || !faces(e.howCard) || !Array.isArray(e.categories)) return null
  if (!Array.isArray(e.cards)) return null
  const categories = e.categories.filter(
    (c): c is DeckEdition['categories'][number] => !!c && str(c.id) && str(c.name),
  )
  const cards = e.cards.map(parseCard).filter((c): c is DeckCard => !!c)
  return {
    title: e.title,
    tagline: str(e.tagline) ? e.tagline : '',
    patron: {
      name: str(e.patron?.name) ? e.patron.name : '',
      years: str(e.patron?.years) ? e.patron.years : '',
    },
    box: e.box,
    patronCard: e.patronCard!,
    howCard: e.howCard!,
    howTo: {
      name: str(e.howTo?.name) ? e.howTo.name : '',
      steps: strs(e.howTo?.steps) ? e.howTo.steps : [],
    },
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      hint: str(c.hint) ? c.hint : '',
      ...(c.extra === true ? { extra: true as const } : {}),
    })),
    ...(Array.isArray(e.recipes)
      ? { recipes: e.recipes.map(parseRecipe).filter((r): r is DeckRecipe => !!r) }
      : {}),
    ...(Array.isArray(e.rings)
      ? { rings: e.rings.filter((r) => !!r && str(r.id) && str(r.name) && strs(r.categories)) }
      : {}),
    cards,
    total: typeof e.total === 'number' ? e.total : cards.length,
    ...(e.workbook && str(e.workbook.file) && SHA.test(e.workbook.file)
      ? { workbook: e.workbook }
      : {}),
  }
}

/** A pack as Cloud or this device's cache gives it, checked; null when it can't be shown. */
export function parseDeckPack(x: unknown): DeckPack | null {
  const p = x as Partial<DeckPack> | null
  if (!p || !str(p.id) || !str(p.sku) || typeof p.version !== 'number') return null
  if (!PLAYS.includes(p.play as DeckPlay) || !p.colours || !p.editions) return null
  const editions: DeckPack['editions'] = {}
  for (const lang of LANGUAGES) {
    const e = parseEdition(p.editions[lang])
    if (e) editions[lang] = e
  }
  if (!Object.keys(editions).length) return null
  const c = p.colours
  if (![c.ink, c.night, c.glow, c.deep].every(str)) return null
  return {
    id: p.id,
    sku: p.sku,
    version: p.version,
    numeral: str(p.numeral) ? p.numeral : '',
    play: p.play as DeckPlay,
    colours: { ink: c.ink, night: c.night, glow: c.glow, deep: c.deep },
    editions,
    ...(str(p.course) ? { course: p.course } : {}),
  }
}

/** The edition in the writer's language, else the other one. */
export function editionOf(pack: DeckPack, lang: string): DeckEdition {
  return (pack.editions[langOf(lang)] ??
    pack.editions.en ??
    LANGUAGES.map((l) => pack.editions[l]).find(Boolean))!
}

/** Every file a pack names: `light` for what the shelf and the cards need, `heavy` for the rest. */
export function deckFiles(pack: DeckPack): { light: DeckFile[]; heavy: DeckFile[] } {
  const light = new Set<DeckFile>()
  const heavy = new Set<DeckFile>()
  for (const e of Object.values(pack.editions)) {
    if (!e) continue
    light.add(e.box)
    for (const f of [e.patronCard, e.howCard, ...e.cards]) {
      light.add(f.front)
      light.add(f.reverse)
    }
    if (e.workbook) heavy.add(e.workbook.file)
  }
  for (const f of light) heavy.delete(f)
  return { light: [...light], heavy: [...heavy] }
}

/** Just the box face of each edition: what the shelf needs before anything else. */
export const boxFiles = (pack: DeckPack): DeckFile[] => [
  ...new Set(Object.values(pack.editions).map((e) => e!.box)),
]

// ------------------------------------------------------------------------------- the card graph

/** What the cards of one edition are to each other: the Next links, both ways, and the pairs. */
export interface DeckGraph {
  card(id: string): DeckCard | undefined
  /** The deck's order: the patron card, the how-to-play card, then the cards as printed. */
  order: string[]
  /** The cards this one sends you to, in its printed order. Unknown or unpainted codes are left out. */
  next(id: string): DeckCard[]
  /** The cards that send you here. */
  before(id: string): DeckCard[]
  pair(id: string): DeckCard | undefined
  inCategory(category: string): DeckCard[]
}

export function deckGraph(e: DeckEdition): DeckGraph {
  const byId = new Map(e.cards.map((c) => [c.id, c]))
  const into = new Map<string, DeckCard[]>()
  for (const c of e.cards)
    for (const n of c.next) {
      if (!byId.has(n) || n === c.id) continue
      const list = into.get(n) ?? []
      if (!list.includes(c)) list.push(c)
      into.set(n, list)
    }
  // A pair named on one card only still pairs both ways.
  const pairs = new Map<string, string>()
  for (const c of e.cards)
    if (c.pair && byId.has(c.pair)) {
      pairs.set(c.id, c.pair)
      if (!pairs.has(c.pair)) pairs.set(c.pair, c.id)
    }
  const cats = new Map<string, DeckCard[]>()
  for (const c of e.cards) cats.set(c.category, [...(cats.get(c.category) ?? []), c])
  return {
    card: (id) => byId.get(id),
    order: [PATRON_CARD, HOW_CARD, ...e.cards.map((c) => c.id)],
    next: (id) =>
      (byId.get(id)?.next ?? [])
        .filter((n, i, all) => n !== id && all.indexOf(n) === i)
        .map((n) => byId.get(n))
        .filter((c): c is DeckCard => !!c),
    before: (id) => into.get(id) ?? [],
    pair: (id) => {
      const p = pairs.get(id)
      return p ? byId.get(p) : undefined
    },
    inCategory: (cat) => cats.get(cat) ?? [],
  }
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Cards whose code, name, problem, type or steps hold every word of the query. */
export function searchCards(e: DeckEdition, query: string): DeckCard[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const scored = e.cards
    .map((c) => {
      const head = fold(`${c.id} ${c.name}`)
      const body = fold(
        `${c.for} ${c.type} ${c.steps.join(' ')} ${c.then ?? ''} ${c.now ?? ''} ${c.who ?? ''}`,
      )
      if (!words.every((w) => head.includes(w) || body.includes(w))) return null
      return { c, score: words.filter((w) => head.includes(w)).length }
    })
    .filter((x): x is { c: DeckCard; score: number } => !!x)
  return scored.sort((a, b) => b.score - a.score).map((x) => x.c)
}

/** Problems whose words, cause or change hold every word of the query; a match in the problem first. */
export function searchRecipes(e: DeckEdition, query: string): DeckRecipe[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length || !e.recipes) return []
  return e.recipes
    .map((r) => {
      const head = fold(r.problem)
      const body = fold(`${r.cause} ${r.words.join(' ')} ${r.tonight}`)
      if (!words.every((w) => head.includes(w) || body.includes(w))) return null
      return { r, score: words.filter((w) => head.includes(w)).length }
    })
    .filter((x): x is { r: DeckRecipe; score: number } => !!x)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.r)
}

/** A card that lies beside the way of playing (its category is an extra): never dealt or laid. */
export const isExtra = (e: DeckEdition, c: DeckCard): boolean =>
  e.categories.some((k) => k.id === c.category && k.extra)

/**
 * A filled worksheet as one Inbox note (What's wrong, "Save to my book"): each question in bold
 * over its answer, then tonight's change, the cards and the deck's tag.
 */
export function worksheetNote(o: {
  deck: string
  title: string
  rows: string[]
  answers: string[]
  tonight?: string
  cards: DeckCard[]
  /** The interface's words for the two headings. */
  labels: { tonight: string; cards: string }
}): { title: string; text: string } {
  const parts = o.rows.map((row, i) => `**${row}**\n${(o.answers[i] ?? '').trim()}`)
  if (o.tonight) parts.push(`**${o.labels.tonight}**\n${o.tonight}`)
  if (o.cards.length)
    parts.push(`${o.labels.cards}: ${o.cards.map((c) => `${c.id} ${c.name}`).join(', ')}`)
  parts.push(`#${o.deck}-deck`)
  return { title: o.title, text: parts.join('\n\n') }
}

/** The cards a recipe gives to read, in order; a card the edition does not have is left out. */
export function recipeCards(e: DeckEdition, r: DeckRecipe): DeckCard[] {
  const byId = new Map(e.cards.map((c) => [c.id, c]))
  return r.read.map((id) => byId.get(id)).filter((c): c is DeckCard => !!c)
}

// -------------------------------------------------------------------------------- the trail

/** The cards followed in one sitting, like a browser's history: back, forward, and where you are. */
export interface Trail {
  ids: string[]
  at: number
}

export const emptyTrail = (): Trail => ({ ids: [], at: -1 })

/** Goes to a card: drops what was ahead, and steps back onto it when it is the card just behind. */
export function follow(t: Trail, id: string): Trail {
  if (t.ids[t.at] === id) return t
  if (t.ids[t.at - 1] === id) return { ids: t.ids, at: t.at - 1 }
  if (t.ids[t.at + 1] === id) return { ids: t.ids, at: t.at + 1 }
  const ids = [...t.ids.slice(0, t.at + 1), id].slice(-40)
  return { ids, at: ids.length - 1 }
}

export const back = (t: Trail): Trail => (t.at > 0 ? { ids: t.ids, at: t.at - 1 } : t)
export const forward = (t: Trail): Trail =>
  t.at < t.ids.length - 1 ? { ids: t.ids, at: t.at + 1 } : t
/** Goes to the card at this place on the trail, keeping what is ahead of it. */
export const jump = (t: Trail, at: number): Trail =>
  at >= 0 && at < t.ids.length ? { ids: t.ids, at } : t

// --------------------------------------------------------------------- the ways of playing

/** A card laid on the table, with the line the writer wrote beside it. */
export interface Laid {
  id: string
  note: string
  done?: boolean
}

/** The spine (Story): the anchors in their places. */
export const anchors = (e: DeckEdition): DeckCard[] =>
  e.cards.filter((c) => c.anchor !== undefined).sort((a, b) => a.anchor! - b.anchor!)

/** A fresh spine: only the anchors, first to last. */
export const startSpine = (e: DeckEdition): Laid[] =>
  anchors(e).map((c) => ({ id: c.id, note: '' }))

/**
 * What to lay at a gap of the spine (between `line[at - 1]` and `line[at]`): first where the card
 * on the left says to go next and the cards that lead to the one on the right, then the rest of the
 * categories between the two anchors around the gap. Anchors and laid cards are left out.
 */
export function spineChoices(e: DeckEdition, line: Laid[], at: number): DeckCard[] {
  const g = deckGraph(e)
  const laid = new Set(line.map((l) => l.id))
  const before = line[at - 1]?.id
  const after = line[at]?.id
  const out: DeckCard[] = []
  const add = (c: DeckCard | undefined) => {
    if (c && !laid.has(c.id) && c.anchor === undefined && !out.includes(c) && !isExtra(e, c))
      out.push(c)
  }
  if (before) g.next(before).forEach(add)
  if (after) g.before(after).forEach(add)
  // The categories between the anchors around the gap. An anchor that opens its category (most
  // do) puts that category after it, so the gap before it stops at the category before.
  const cats = e.categories.map((c) => c.id)
  const anchorAt = (from: number, step: number) => {
    for (let i = from; i >= 0 && i < line.length; i += step) {
      const c = g.card(line[i]!.id)
      if (c?.anchor !== undefined) return c
    }
    return undefined
  }
  const left = anchorAt(at - 1, -1)
  const right = anchorAt(at, 1)
  const lo = left ? cats.indexOf(left.category) : 0
  let hi = right ? cats.indexOf(right.category) : cats.length - 1
  if (right && g.inCategory(right.category)[0] === right && hi > lo) hi--
  for (let i = lo; i <= hi; i++) g.inCategory(cats[i]!).forEach(add)
  return out
}

/** A small seeded random, so a deal can be told again (tests) and is fair otherwise. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}

/**
 * The interview (Character): five cards dealt from the sparks, the questions in the character's
 * voice. A deck without enough sparks deals from its other cards too.
 */
export function deal(e: DeckEdition, n = 5, random: () => number = Math.random): DeckCard[] {
  const sparks = e.cards.filter((c) => c.kind === 'spark')
  const rest = e.cards.filter((c) => c.kind !== 'spark' && c.kind !== 'anchor')
  const draw = (from: DeckCard[], k: number) => {
    const pool = [...from]
    const got: DeckCard[] = []
    while (got.length < k && pool.length)
      got.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!)
    return got
  }
  const first = draw(sparks, n)
  return [...first, ...draw(rest, n - first.length)]
}

/** The path (Knowledge): its rings in order with their cards. A deck without rings is one ring. */
export function ringsOf(e: DeckEdition): { id: string; name: string; cards: DeckCard[] }[] {
  const rings = e.rings?.length
    ? e.rings
    : [{ id: 'all', name: e.howTo.name || e.title, categories: e.categories.map((c) => c.id) }]
  const order = e.categories.map((c) => c.id)
  return rings.map((r) => ({
    id: r.id,
    name: r.name,
    cards: e.cards
      .filter((c) => r.categories.includes(c.category))
      .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)),
  }))
}

/** Flaw and fix (Style): each flaw with the fix it turns to. A flaw without a painted fix waits. */
export function flawsOf(e: DeckEdition): { flaw: DeckCard; fix: DeckCard | undefined }[] {
  const g = deckGraph(e)
  return e.cards.filter((c) => c.kind === 'flaw').map((flaw) => ({ flaw, fix: g.pair(flaw.id) }))
}

/** The practice (the Practice Deck): its piles, each a feeling, with their cards in order. */
export function pilesOf(e: DeckEdition): (DeckCategory & { cards: DeckCard[] })[] {
  return e.categories.map((c) => ({ ...c, cards: e.cards.filter((x) => x.category === c.id) }))
}

/**
 * What the app knows of the writer's days, to guess the pile that fits before a session. Only
 * their own books count (no sample, nothing shared with them).
 */
export interface MomentSignals {
  /** Today, on the writer's clock: `YYYY-MM-DD`. */
  today: string
  /** Words of their own across their own books, ever. */
  words: number
  /** The last day with words of their own, `YYYY-MM-DD`. */
  lastDay?: string
  /** The first day with words in the own book begun most lately, `YYYY-MM-DD`. */
  newestBook?: string
}

/**
 * Shiro's guess at the writer's moment, and why: `nothing` (no words of their own yet: New),
 * `fresh` (a book begun in the last two days: New), `away` (five days or more since the last
 * words: Away, `days` saying how many), `usual` (an ordinary day: Ready). Restless and Stuck are
 * feelings only the writer can name; the app never guesses them.
 */
export interface Moment {
  pile: 'new' | 'ready' | 'away'
  why: 'nothing' | 'fresh' | 'away' | 'usual'
  days?: number
}

/** Below this many words of their own, a writer is still starting out. */
export const STARTING_WORDS = 250
/** Days without words of their own that make a writer away. */
export const AWAY_DAYS = 5

const dayNumber = (d: string) => Math.floor(Date.parse(`${d.slice(0, 10)}T00:00:00Z`) / 86_400_000)

export function momentOf(s: MomentSignals): Moment {
  if (s.words < STARTING_WORDS || !s.lastDay) return { pile: 'new', why: 'nothing' }
  const today = dayNumber(s.today)
  if (s.newestBook && today - dayNumber(s.newestBook) <= 2) return { pile: 'new', why: 'fresh' }
  const days = today - dayNumber(s.lastDay)
  if (Number.isFinite(days) && days >= AWAY_DAYS) return { pile: 'away', why: 'away', days }
  return { pile: 'ready', why: 'usual' }
}

/** The pile for a moment in this edition: the guessed one when the deck has it, else the first. */
export const pileFor = (e: DeckEdition, m: Moment): string =>
  e.categories.find((c) => c.id === m.pile)?.id ?? e.categories[0]?.id ?? ''

/** What has come out of the piles, kept per deck on the device. */
export interface PracticeState {
  /** The cards drawn from each pile since it last gave all of its cards. */
  seen?: Record<string, string[]>
  /** The card drawn for today's session, which stays on the table until the day is over. */
  today?: { id: string; pile: string; day: string }
}

/**
 * Draws a card from a pile: one not drawn since the pile last went round, so a pile gives all its
 * cards before any comes again, and never the card just drawn twice in a row.
 */
export function drawFrom(
  e: DeckEdition,
  pile: string,
  seen: readonly string[],
  random: () => number = Math.random,
): { card: DeckCard; seen: string[] } | null {
  const cards = e.cards.filter((c) => c.category === pile)
  if (!cards.length) return null
  let pool = cards.filter((c) => !seen.includes(c.id))
  let kept = seen.filter((id) => cards.some((c) => c.id === id))
  if (!pool.length) {
    const last = kept[kept.length - 1]
    pool = cards.filter((c) => c.id !== last)
    if (!pool.length) pool = cards
    kept = []
  }
  const card = pool[Math.floor(random() * pool.length) % pool.length]!
  return { card, seen: [...kept, card.id] }
}

/** Today's card, while it is still today and still in the deck. */
export function todaysCard(e: DeckEdition, p: PracticeState, today: string): DeckCard | null {
  if (!p.today || p.today.day !== today) return null
  return e.cards.find((c) => c.id === p.today!.id) ?? null
}

/** The diagnosis (Revision): each prescription, a problem named, and the passes it gives. */
export function prescriptionsOf(
  e: DeckEdition,
): { card: DeckCard; passes: DeckCard[]; unpainted: string[] }[] {
  const g = deckGraph(e)
  return e.cards
    .filter((c) => c.kind === 'prescription')
    .map((card) => {
      const ids = card.passes ?? []
      return {
        card,
        passes: ids.map((id) => g.card(id)).filter((c): c is DeckCard => !!c),
        unpainted: ids.filter((id) => !g.card(id)),
      }
    })
}

// ------------------------------------------------------------------------------- the table

/**
 * The table (docs/decks.md, "The table"): the deck played on a 3D table. A writer keeps several
 * tables per deck, each with its line (the spine, in order) and the cards left loose on the table
 * around it. Positions are in table units, a card being one unit wide. Pure: the scene only draws
 * what this says, and each move it makes is one of the functions below.
 */
export interface TableCard extends Laid {
  /** Turned over: its reverse is up. */
  down?: boolean
}
export interface LooseCard extends TableCard {
  x: number
  z: number
  yaw: number
  /** Which card lies on which, where they overlap. */
  layer: number
}
export interface TableLayout {
  id: string
  name: string
  /** Last changed, in ms. */
  at: number
  line: TableCard[]
  loose: LooseCard[]
}

/** A fresh table: the spine anchors in their line, nothing loose. */
export const startTable = (e: DeckEdition, id: string, name: string, at: number): TableLayout => ({
  id,
  name,
  at,
  line: startSpine(e),
  loose: [],
})

/** The ids on the table, in the line or loose. */
export const onTable = (l: TableLayout): Set<string> =>
  new Set([...l.line.map((c) => c.id), ...l.loose.map((c) => c.id)])

/** The cards in the writer's hand: every card not on the table, in the deck's printed order. */
export const handOf = (e: DeckEdition, l: TableLayout): DeckCard[] => {
  const on = onTable(l)
  return e.cards.filter((c) => !on.has(c.id) && !isExtra(e, c))
}

/**
 * What the fan shows: the hand narrowed by a search (best matches first, as Find a card does) or
 * else by one category. An empty search and no category keep the whole hand.
 */
export function fanOf(e: DeckEdition, hand: DeckCard[], query: string, category = ''): DeckCard[] {
  if (query.trim()) {
    const ids = new Set(hand.map((c) => c.id))
    return searchCards(e, query).filter((c) => ids.has(c.id))
  }
  return category ? hand.filter((c) => c.category === category) : hand
}

const without = (l: TableLayout, id: string) => ({
  line: l.line.filter((c) => c.id !== id),
  loose: l.loose.filter((c) => c.id !== id),
})
const kept = (l: TableLayout, id: string): TableCard => {
  const c = l.line.find((x) => x.id === id) ?? l.loose.find((x) => x.id === id)
  return c ? { id, note: c.note, ...(c.down ? { down: true } : {}) } : { id, note: '' }
}

/** Puts a card into the line at `at` (0 = before the first), from wherever it was. */
export function intoLine(l: TableLayout, id: string, at: number, now: number): TableLayout {
  const card = kept(l, id)
  const rest = without(l, id)
  const line = [...rest.line]
  line.splice(Math.max(0, Math.min(at, line.length)), 0, card)
  return { ...l, ...rest, line, at: now }
}

/** Leaves a card loose at a spot, on top of the cards it overlaps. */
export function looseAt(
  l: TableLayout,
  id: string,
  spot: { x: number; z: number; yaw: number },
  now: number,
  size = { w: 1, h: 120 / 70 },
): TableLayout {
  const card = kept(l, id)
  const rest = without(l, id)
  const under = rest.loose.filter(
    (c) => Math.abs(c.x - spot.x) < size.w * 0.95 && Math.abs(c.z - spot.z) < size.h * 0.95,
  )
  const layer = under.length ? Math.max(...under.map((c) => c.layer)) + 1 : 0
  return { ...l, ...rest, loose: [...rest.loose, { ...card, ...spot, layer }], at: now }
}

/** Takes a card back into the hand. Its line goes with it. */
export const toHand = (l: TableLayout, id: string, now: number): TableLayout => ({
  ...l,
  ...without(l, id),
  at: now,
})

const edit = (l: TableLayout, id: string, f: (c: TableCard) => TableCard, now: number) => ({
  ...l,
  line: l.line.map((c) => (c.id === id ? f(c) : c)),
  loose: l.loose.map((c) => (c.id === id ? { ...c, ...f(c) } : c)),
  at: now,
})

/** Turns a card over. */
export const turnOver = (l: TableLayout, id: string, now: number) =>
  edit(l, id, (c) => ({ ...c, down: !c.down }), now)

/** The line written beside a card. */
export const noteOn = (l: TableLayout, id: string, note: string, now: number) =>
  edit(l, id, (c) => ({ ...c, note }), now)

/** Back to the hand, every card but the anchors, which go back into their line. */
export function gather(e: DeckEdition, l: TableLayout, now: number): TableLayout {
  const anchorIds = new Set(anchors(e).map((c) => c.id))
  const line = l.line.filter((c) => anchorIds.has(c.id))
  for (const a of anchors(e))
    if (!line.some((c) => c.id === a.id)) line.push({ id: a.id, note: '' })
  return { ...l, line, loose: [], at: now }
}

/** Where a card held at `x` goes in a line whose cards sit at `xs` (left to right). */
export const gapAt = (xs: number[], x: number): number => xs.filter((v) => v < x).length

/** The x of the i-th of n line cards, the line centred on 0. */
export const lineX = (i: number, n: number, step: number): number => (i - (n - 1) / 2) * step
