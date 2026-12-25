import { describe, expect, it } from 'vitest'
import {
  back,
  deal,
  deckFiles,
  deckGraph,
  drawFrom,
  editionOf,
  momentOf,
  pileFor,
  pilesOf,
  todaysCard,
  checklistComplete,
  checklistLines,
  fanOf,
  gapAt,
  gather,
  handOf,
  intoLine,
  lineX,
  looseAt,
  noteOn,
  startTable,
  toHand,
  turnOver,
  emptyTrail,
  flawsOf,
  follow,
  forward,
  jump,
  parseDeckPack,
  prescriptionsOf,
  recipeCards,
  isExtra,
  searchRecipes,
  worksheetNote,
  ringsOf,
  searchCards,
  seeded,
  spineChoices,
  startSpine,
  type DeckCard,
  type DeckEdition,
  type DeckPack,
  type DeckRecipe,
} from '../src'

// A made-up deck: real decks are paid content and never live in this repository.
const h = (n: number) => n.toString(16).padStart(64, '0')
let next = 1
const card = (id: string, category: string, more: Partial<DeckCard> = {}): DeckCard => ({
  id,
  name: `Card ${id}`,
  category,
  kind: 'technique',
  type: 'Technique',
  for: `For problem ${id}.`,
  steps: [],
  next: [],
  front: h(next++),
  reverse: h(next++),
  ...more,
})

function edition(cards: DeckCard[], more: Partial<DeckEdition> = {}): DeckEdition {
  return {
    title: 'The Test Deck',
    tagline: 'A deck for tests.',
    patron: { name: 'A Patron', years: '1800–1870' },
    box: h(9001),
    patronCard: { front: h(9001), reverse: h(9002) },
    howCard: { front: h(9003), reverse: h(9004) },
    howTo: { name: 'The spine', steps: ['Lay an opening.', 'Lay an ending.'] },
    categories: [
      { id: 'openings', name: 'Openings', hint: 'First light' },
      { id: 'middles', name: 'Middles', hint: 'Afternoon' },
      { id: 'endings', name: 'Endings', hint: 'Night' },
    ],
    cards,
    total: cards.length,
    workbook: { file: h(9100) },
    ...more,
  }
}

const story = edition([
  card('S-01', 'openings', { kind: 'anchor', anchor: 1, next: ['S-10', 'S-54'] }),
  card('S-02', 'openings', { next: ['S-03', 'S-11'] }),
  card('S-03', 'openings', { name: 'The cold open', next: ['S-02'] }),
  card('S-10', 'middles', { kind: 'anchor', anchor: 2, next: ['S-11', 'S-99'] }),
  card('S-11', 'middles', {
    name: 'The want',
    for: 'For a hero things only happen to.',
    next: ['S-54'],
  }),
  card('S-54', 'endings', { kind: 'anchor', anchor: 3, next: ['S-01'] }),
])

const pack = (e: DeckEdition, more: Partial<DeckPack> = {}): DeckPack => ({
  id: 'test',
  sku: 'deck-test',
  version: 1,
  numeral: 'I',
  play: 'spine',
  colours: { ink: '#1d2552', night: '#141a3c', glow: '#6270be', deep: '#0c1028' },
  editions: { en: e },
  ...more,
})

describe('deck packs', () => {
  it('keeps a good pack and drops what it cannot show', () => {
    const p = parseDeckPack(JSON.parse(JSON.stringify(pack(story, { course: 'story' }))))
    expect(p?.editions.en?.cards).toHaveLength(6)
    expect(p?.course).toBe('story')
    expect(parseDeckPack({ ...pack(story), play: 'poker' })).toBeNull()
    expect(parseDeckPack({ ...pack(story), editions: {} })).toBeNull()
    const broken = pack(
      edition([card('X-1', 'openings'), { ...card('X-2', 'openings'), front: 'nope' }]),
    )
    expect(parseDeckPack(broken)?.editions.en?.cards.map((c) => c.id)).toEqual(['X-1'])
  })

  it('reads the edition in the writer’s language, else the other', () => {
    const fr = { ...story, title: 'Le jeu Histoire' }
    const both = pack(story, { editions: { en: story, fr } })
    expect(editionOf(both, 'fr-CA').title).toBe('Le jeu Histoire')
    expect(editionOf(both, 'en').title).toBe('The Test Deck')
    expect(editionOf(pack(story), 'fr').title).toBe('The Test Deck')
  })

  it('splits the files the cards need from the heavy ones', () => {
    const { light, heavy } = deckFiles(pack(story))
    expect(light).toContain(h(9001))
    expect(light).toContain(story.cards[0]!.front)
    expect(heavy).toEqual([h(9100)])
  })
})

describe('the extras and the recipes', () => {
  const recipe = (more: Partial<DeckRecipe> = {}): DeckRecipe => ({
    id: 'it-drags',
    problem: 'It drags in the middle.',
    cause: 'Nothing is at stake between the turns.',
    read: ['S-11', 'S-99'],
    worksheet: { rows: ['When must your hero be done?'] },
    tonight: 'Put a deadline in.',
    words: ['slow', 'boring'],
    ...more,
  })
  const withExtras = edition(
    [
      ...story.cards,
      card('S-61', 'knots', {
        kind: 'knot',
        knot: 'The reef knot: each half holds the other.',
        asks: 'What has it set loose?',
        turned: true,
      }),
      card('S-67', 'logbooks', {
        kind: 'logbook',
        by: 'A Novel, An Author, 1844',
        line: [
          { card: 'S-01', text: 'At nineteen.' },
          { card: 'S-10', text: 'Arrested.' },
        ],
      }),
    ],
    {
      categories: [
        ...story.categories,
        { id: 'knots', name: 'Knots', hint: 'Between two cards', extra: true },
        { id: 'logbooks', name: 'Logbooks', hint: 'Laid in full', extra: true },
      ],
      recipes: [recipe(), recipe({ id: 'no-problem', problem: '' })],
    },
  )
  const parsed = parseDeckPack(JSON.parse(JSON.stringify(pack(withExtras))))!.editions.en!

  it('keeps knots, logbooks and the categories beside the line', () => {
    const knot = parsed.cards.find((c) => c.id === 'S-61')!
    expect(knot).toMatchObject({ kind: 'knot', asks: 'What has it set loose?', turned: true })
    expect(knot.knot).toBe('The reef knot: each half holds the other.')
    const log = parsed.cards.find((c) => c.id === 'S-67')!
    expect(log.by).toBe('A Novel, An Author, 1844')
    expect(log.line).toEqual([
      { card: 'S-01', text: 'At nineteen.' },
      { card: 'S-10', text: 'Arrested.' },
    ])
    expect(parsed.categories.filter((c) => c.extra).map((c) => c.id)).toEqual(['knots', 'logbooks'])
    expect(parsed.categories[0]!.extra).toBeUndefined()
  })

  it('drops a logbook row that is not a card and its text', () => {
    const bad = edition([
      card('S-67', 'logbooks', {
        kind: 'logbook',
        line: [{ card: 'S-01', text: 'Fine.' }, { card: 3 } as never, null as never],
      }),
    ])
    const e = parseDeckPack(JSON.parse(JSON.stringify(pack(bad))))!.editions.en!
    expect(e.cards[0]!.line).toEqual([{ card: 'S-01', text: 'Fine.' }])
  })

  it('keeps the recipes that can be shown, and none on a deck without them', () => {
    expect(parsed.recipes?.map((r) => r.id)).toEqual(['it-drags'])
    expect(parsed.recipes?.[0]).toEqual(recipe())
    const noRows = edition(story.cards, { recipes: [recipe({ worksheet: { rows: [] } })] })
    expect(parseDeckPack(pack(noRows))!.editions.en!.recipes).toEqual([])
    expect(parseDeckPack(pack(story))!.editions.en!.recipes).toBeUndefined()
  })

  it('gives a recipe its cards to read, leaving out a card the deck does not have', () => {
    expect(recipeCards(parsed, parsed.recipes![0]!).map((c) => c.id)).toEqual(['S-11'])
  })

  it('finds a recipe by its own words, a problem match first', () => {
    const two = {
      ...parsed,
      recipes: [
        recipe({ id: 'ending', problem: 'My ending just stops.', words: ['middle'] }),
        recipe(),
      ],
    }
    expect(searchRecipes(two, 'boring').map((r) => r.id)).toEqual(['it-drags'])
    expect(searchRecipes(two, 'Middle').map((r) => r.id)).toEqual(['it-drags', 'ending'])
    expect(searchRecipes(two, '  ')).toEqual([])
    expect(searchRecipes(story, 'boring')).toEqual([])
  })

  it('keeps the extras out of the hand and out of what the spine offers', () => {
    const knot = parsed.cards.find((c) => c.id === 'S-61')!
    expect(isExtra(parsed, knot)).toBe(true)
    expect(isExtra(parsed, parsed.cards[0]!)).toBe(false)
    const hand = handOf(parsed, startTable(parsed, 't', 'T', 0)).map((c) => c.id)
    expect(hand).not.toContain('S-61')
    expect(hand).not.toContain('S-67')
    expect(hand).toContain('S-11')
    const pointing = {
      ...parsed,
      cards: parsed.cards.map((c) => (c.id === 'S-01' ? { ...c, next: ['S-61', 'S-02'] } : c)),
    }
    const offered = spineChoices(pointing, startSpine(pointing), 1).map((c) => c.id)
    expect(offered).toContain('S-02')
    expect(offered).not.toContain('S-61')
  })

  it('writes a worksheet as one Inbox note', () => {
    const note = worksheetNote({
      deck: 'story',
      title: 'It drags in the middle.',
      rows: ['When must your hero be done?', 'What could you take away?'],
      answers: ['By the harvest.'],
      tonight: 'Put a deadline in.',
      cards: [parsed.cards.find((c) => c.id === 'S-11')!],
      labels: { tonight: 'Tonight', cards: 'Cards' },
    })
    expect(note.title).toBe('It drags in the middle.')
    expect(note.text).toBe(
      [
        '**When must your hero be done?**',
        'By the harvest.',
        '',
        '**What could you take away?**',
        '',
        '',
        '**Tonight**',
        'Put a deadline in.',
        '',
        'Cards: S-11 The want',
        '',
        '#story-deck',
      ].join('\n'),
    )
  })
})

describe('the card graph', () => {
  const g = deckGraph(story)

  it('follows Next, leaving out codes the deck does not have', () => {
    expect(g.next('S-01').map((c) => c.id)).toEqual(['S-10', 'S-54'])
    expect(g.next('S-10').map((c) => c.id)).toEqual(['S-11'])
  })

  it('knows which cards lead to a card', () => {
    expect(g.before('S-54').map((c) => c.id)).toEqual(['S-01', 'S-11'])
    expect(g.before('S-02').map((c) => c.id)).toEqual(['S-03'])
  })

  it('pairs both ways when only one card names its pair', () => {
    const e = edition([
      card('Y-01', 'openings', { kind: 'flaw', pair: 'Y-02' }),
      card('Y-02', 'openings', { kind: 'fix' }),
    ])
    expect(deckGraph(e).pair('Y-02')?.id).toBe('Y-01')
  })

  it('puts the two top cards first', () => {
    expect(g.order.slice(0, 3)).toEqual(['patron', 'how', 'S-01'])
  })

  it('finds cards by name first, then by the problem they solve', () => {
    expect(searchCards(story, 'cold').map((c) => c.id)).toEqual(['S-03'])
    expect(searchCards(story, 'hero')[0]?.id).toBe('S-11')
    expect(searchCards(story, 's-11')[0]?.id).toBe('S-11')
    expect(searchCards(story, '  ')).toEqual([])
  })
})

describe('the trail', () => {
  it('goes back and forward like a browser', () => {
    let t = emptyTrail()
    t = follow(t, 'S-01')
    t = follow(t, 'S-10')
    t = follow(t, 'S-11')
    expect(t.ids[t.at]).toBe('S-11')
    t = back(t)
    expect(t.ids[t.at]).toBe('S-10')
    t = forward(t)
    expect(t.ids[t.at]).toBe('S-11')
    t = back(back(t))
    t = follow(t, 'S-54')
    expect(t.ids).toEqual(['S-01', 'S-54'])
  })

  it('steps back onto the card just behind instead of repeating it', () => {
    let t = follow(follow(emptyTrail(), 'S-01'), 'S-10')
    t = follow(t, 'S-01')
    expect(t).toEqual({ ids: ['S-01', 'S-10'], at: 0 })
  })

  it('jumps to a card of the trail and keeps what is ahead', () => {
    let t = emptyTrail()
    for (const id of ['S-01', 'S-10', 'S-11', 'S-12']) t = follow(t, id)
    t = jump(t, 0)
    expect(t).toEqual({ ids: ['S-01', 'S-10', 'S-11', 'S-12'], at: 0 })
    // Following the card it is on changes nothing (the address catching up).
    expect(follow(t, 'S-01')).toBe(t)
    expect(jump(t, 9)).toBe(t)
    expect(jump(t, -1)).toBe(t)
  })
})

describe('the ways of playing', () => {
  it('lays a spine of the anchors, and offers what leads between them', () => {
    const line = startSpine(story)
    expect(line.map((l) => l.id)).toEqual(['S-01', 'S-10', 'S-54'])
    // Between S-01 and S-10: nothing in S-01's Next but anchors; the openings fill in.
    expect(spineChoices(story, line, 1).map((c) => c.id)).toEqual(['S-02', 'S-03'])
    // Between S-10 and S-54: S-10 goes to S-11, which leads to S-54.
    expect(spineChoices(story, line, 2)[0]?.id).toBe('S-11')
    const laid = [...line.slice(0, 2), { id: 'S-11', note: '' }, line[2]!]
    expect(spineChoices(story, laid, 2).map((c) => c.id)).not.toContain('S-11')
  })

  it('deals five sparks, then other cards when the sparks run out', () => {
    const e = edition([
      ...['C-1', 'C-2', 'C-3'].map((id) => card(id, 'openings', { kind: 'spark' })),
      ...['C-4', 'C-5', 'C-6', 'C-7'].map((id) => card(id, 'middles')),
    ])
    const hand = deal(e, 5, seeded(7))
    expect(hand).toHaveLength(5)
    expect(new Set(hand.map((c) => c.id)).size).toBe(5)
    expect(hand.slice(0, 3).every((c) => c.kind === 'spark')).toBe(true)
    expect(deal(e, 5, seeded(7)).map((c) => c.id)).toEqual(hand.map((c) => c.id))
  })

  it('climbs the rings in order, or one ring when a deck has none', () => {
    const e = edition(story.cards, {
      rings: [
        { id: 'core', name: 'Core ring', categories: ['openings'] },
        { id: 'structure', name: 'Structure ring', categories: ['middles', 'endings'] },
      ],
    })
    const rings = ringsOf(e)
    expect(rings.map((r) => r.cards.length)).toEqual([3, 3])
    expect(ringsOf(story)).toHaveLength(1)
  })

  it('pairs each flaw with its fix', () => {
    const e = edition([
      card('Y-03', 'openings', { kind: 'flaw', pair: 'Y-04' }),
      card('Y-04', 'openings', { kind: 'fix', pair: 'Y-03' }),
      card('Y-13', 'middles', { kind: 'flaw', pair: 'Y-14' }),
    ])
    expect(flawsOf(e).map((f) => [f.flaw.id, f.fix?.id])).toEqual([
      ['Y-03', 'Y-04'],
      ['Y-13', undefined],
    ])
  })

  it('gives each prescription its passes, and names the ones not in the deck yet', () => {
    const e = edition([
      card('R-01', 'openings'),
      card('R-P1', 'middles', { kind: 'prescription', passes: ['R-14', 'R-01'] }),
    ])
    const [p] = prescriptionsOf(e)
    expect(p?.passes.map((c) => c.id)).toEqual(['R-01'])
    expect(p?.unpainted).toEqual(['R-14'])
  })
})

describe('the table', () => {
  const fresh = () => startTable(story, 't1', 'First draft', 1)

  it('starts with the anchors in line and every other card in the hand', () => {
    const l = fresh()
    expect(l.line.map((c) => c.id)).toEqual(['S-01', 'S-10', 'S-54'])
    expect(handOf(story, l).map((c) => c.id)).toEqual(['S-02', 'S-03', 'S-11'])
  })

  it('narrows the fan by search, best match first, or by category', () => {
    const hand = handOf(story, fresh())
    expect(fanOf(story, hand, 'cold').map((c) => c.id)).toEqual(['S-03'])
    expect(fanOf(story, hand, '', 'middles').map((c) => c.id)).toEqual(['S-11'])
    expect(fanOf(story, hand, '')).toHaveLength(3)
    // A card on the table is not in the fan, even when it matches.
    expect(fanOf(story, handOf(story, intoLine(fresh(), 'S-03', 1, 2)), 'cold')).toEqual([])
  })

  it('moves a card between the hand, the line and the loose cards, keeping its line and side', () => {
    let l = intoLine(fresh(), 'S-11', 2, 2)
    expect(l.line.map((c) => c.id)).toEqual(['S-01', 'S-10', 'S-11', 'S-54'])
    l = turnOver(noteOn(l, 'S-11', 'He wants the letter back.', 3), 'S-11', 4)
    l = looseAt(l, 'S-11', { x: 2, z: 3, yaw: 0.1 }, 5)
    expect(l.line.map((c) => c.id)).toEqual(['S-01', 'S-10', 'S-54'])
    expect(l.loose[0]).toMatchObject({
      id: 'S-11',
      note: 'He wants the letter back.',
      down: true,
      layer: 0,
    })
    l = intoLine(l, 'S-11', 0, 6)
    expect(l.loose).toEqual([])
    expect(l.line[0]).toMatchObject({ id: 'S-11', down: true })
    expect(l.at).toBe(6)
    l = toHand(l, 'S-11', 7)
    expect(handOf(story, l).map((c) => c.id)).toContain('S-11')
  })

  it('lays a loose card on top of the ones it overlaps', () => {
    let l = looseAt(fresh(), 'S-02', { x: 0, z: 3, yaw: 0 }, 2)
    l = looseAt(l, 'S-03', { x: 0.4, z: 3.2, yaw: 0 }, 3)
    l = looseAt(l, 'S-11', { x: 5, z: 3, yaw: 0 }, 4)
    expect(l.loose.map((c) => c.layer)).toEqual([0, 1, 0])
  })

  it('gathers everything back but the anchors', () => {
    let l = intoLine(fresh(), 'S-11', 1, 2)
    l = looseAt(l, 'S-02', { x: 0, z: 3, yaw: 0 }, 3)
    l = toHand(l, 'S-54', 4)
    l = gather(story, l, 5)
    expect(l.line.map((c) => c.id)).toEqual(['S-01', 'S-10', 'S-54'])
    expect(l.loose).toEqual([])
  })

  it('finds the gap under a held card', () => {
    const xs = [0, 1, 2].map((i) => lineX(i, 3, 1.2))
    expect(xs).toEqual([-1.2, 0, 1.2])
    expect(gapAt(xs, -5)).toBe(0)
    expect(gapAt(xs, 0.5)).toBe(2)
    expect(gapAt(xs, 9)).toBe(3)
  })
})

describe('the practice', () => {
  const practice = edition(
    ['new', 'ready', 'restless', 'stuck', 'away'].flatMap((pile, p) =>
      [1, 2, 3].map((k) =>
        card(`P-${p * 3 + k}`, pile, {
          kind: k === 1 ? 'tip' : k === 2 ? 'experiment' : 'profile',
        }),
      ),
    ),
    {
      categories: ['New', 'Ready', 'Restless', 'Stuck', 'Away'].map((name) => ({
        id: name.toLowerCase(),
        name,
        hint: '',
      })),
    },
  )

  it('lays out a pile per feeling, with its cards in order', () => {
    const piles = pilesOf(practice)
    expect(piles.map((p) => p.id)).toEqual(['new', 'ready', 'restless', 'stuck', 'away'])
    expect(piles[3]!.cards.map((c) => c.id)).toEqual(['P-10', 'P-11', 'P-12'])
  })

  it('guesses the moment from the writer’s days, never Restless or Stuck', () => {
    const today = '2026-11-14'
    expect(momentOf({ today, words: 0 })).toEqual({ pile: 'new', why: 'nothing' })
    expect(momentOf({ today, words: 120, lastDay: '2026-11-13' }).pile).toBe('new')
    expect(
      momentOf({ today, words: 9000, lastDay: '2026-11-01', newestBook: '2026-11-13' }),
    ).toEqual({ pile: 'new', why: 'fresh' })
    expect(momentOf({ today, words: 9000, lastDay: '2026-11-05' })).toEqual({
      pile: 'away',
      why: 'away',
      days: 9,
    })
    expect(momentOf({ today, words: 9000, lastDay: '2026-11-10' })).toEqual({
      pile: 'ready',
      why: 'usual',
    })
    expect(pileFor(practice, { pile: 'away', why: 'away' })).toBe('away')
    expect(pileFor(story, { pile: 'away', why: 'away' })).toBe('openings')
  })

  it('gives every card of a pile before one comes again, never the same twice in a row', () => {
    const random = seeded(7)
    let seen: string[] = []
    const got: string[] = []
    for (let i = 0; i < 9; i++) {
      const d = drawFrom(practice, 'stuck', seen, random)!
      got.push(d.card.id)
      seen = d.seen
    }
    for (let round = 0; round < 3; round++)
      expect(new Set(got.slice(round * 3, round * 3 + 3)).size).toBe(3)
    for (let i = 1; i < got.length; i++) expect(got[i]).not.toBe(got[i - 1])
    expect(drawFrom(practice, 'nowhere', [])).toBeNull()
  })

  it('keeps today’s card until the day is over', () => {
    const p = { today: { id: 'P-4', pile: 'ready', day: '2026-11-14' } }
    expect(todaysCard(practice, p, '2026-11-14')?.id).toBe('P-4')
    expect(todaysCard(practice, p, '2026-11-15')).toBeNull()
    expect(todaysCard(practice, {}, '2026-11-14')).toBeNull()
  })

  it('takes the new kinds and the practice way of playing in a pack', () => {
    const pack = parseDeckPack({
      id: 'practice',
      sku: 'deck-practice',
      version: 1,
      numeral: '0',
      play: 'practice',
      colours: { ink: '#1f5a5c', night: '#173a40', glow: '#78aeb4', deep: '#0a1619' },
      editions: {
        en: { ...practice, cards: [{ ...practice.cards[0]!, who: 'A Writer, 1800–1870' }] },
      },
    })
    expect(pack?.play).toBe('practice')
    expect(pack?.editions.en?.cards[0]).toMatchObject({ kind: 'tip', who: 'A Writer, 1800–1870' })
  })
})

describe('the welcome checklist', () => {
  it('is done once every line of the writer’s own list is', () => {
    const at = '2026-11-14T10:00:00Z'
    expect(checklistComplete(null)).toBe(false)
    expect(checklistComplete({ level: 'first', ai: true, checked: 'sample,start' })).toBe(false)
    const first = checklistLines({ first: true, ai: true }).join(',')
    expect(checklistComplete({ at, level: 'first', ai: true, checked: first })).toBe(true)
    // A book behind them, AI off: starting a book ticks the import line too.
    expect(
      checklistComplete({
        at,
        level: 'some',
        ai: false,
        checked: 'start,board,words,version,goal,nook',
      }),
    ).toBe(false)
    expect(
      checklistComplete({
        at,
        level: 'some',
        ai: false,
        checked: 'start,board,words,version,goal,nook,inbox',
      }),
    ).toBe(true)
    // An AI command run and Shiro asked, then AI switched off: the lines in their place are done.
    expect(
      checklistComplete({
        at,
        level: 'some',
        ai: false,
        checked: 'start,board,words,command,goal,nook,ask',
      }),
    ).toBe(true)
    // Never the other way: with AI on, a version and an Inbox note are not AI lines.
    expect(
      checklistComplete({
        at,
        level: 'some',
        ai: true,
        checked: 'start,board,words,version,goal,nook,inbox',
      }),
    ).toBe(false)
  })
})
