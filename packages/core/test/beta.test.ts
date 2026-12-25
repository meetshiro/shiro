import { describe, expect, it } from 'vitest'
import {
  agreementTemplate,
  betaSummary,
  mergeReviewComments,
  MemoryFs,
  readerState,
  spotKindsOf,
  spotTasks,
  spotTaskText,
  Vault,
  type ReviewComment,
  type ReviewReader,
} from '../src'

const NOW = new Date('2026-11-20T12:00:00Z')
const link = {
  chapters: [
    { id: 'c1', title: 'Low tide', scenes: ['s1'] },
    { id: 'c2', title: 'Crossing', scenes: ['s2', 's3'] },
    { id: 'c3', title: 'Salt', scenes: ['s4'] },
    { id: 'c4', title: 'Home', scenes: ['s5'] },
  ],
  released: 3,
}

function reader(
  id: string,
  furthest: number,
  seenAt: string | null,
  o: Partial<ReviewReader> = {},
) {
  return {
    id,
    name: id[0]!.toUpperCase() + id.slice(1),
    url: `https://x/r/l/${id}`,
    via: 'invite',
    invitedAt: null,
    openedAt: seenAt,
    seenAt,
    furthest,
    comments: 0,
    downloads: 0,
    agreed: null,
    revokedAt: null,
    ...o,
  } satisfies ReviewReader
}

let n = 0
function note(o: Partial<ReviewComment>): ReviewComment {
  return {
    id: `n${++n}`,
    link: 'l',
    scene: 's2',
    paragraph: 3,
    quote: 'the tide came in',
    text: '',
    name: 'Ann',
    at: NOW.toISOString(),
    ...o,
  }
}

describe('beta rounds', () => {
  it('says where each reader is', () => {
    expect(readerState(reader('a', -1, null), link, NOW)).toBe('waiting')
    expect(readerState(reader('a', 1, '2026-11-19T00:00:00Z'), link, NOW)).toBe('reading')
    expect(readerState(reader('a', 1, '2026-11-01T00:00:00Z'), link, NOW)).toBe('stalled')
    expect(readerState(reader('a', 2, '2026-11-01T00:00:00Z'), link, NOW)).toBe('caughtUp')
    expect(readerState(reader('a', 3, '2026-11-01T00:00:00Z'), link, NOW)).toBe('finished')
  })

  it('counts reactions and topics as kinds of feedback', () => {
    expect(spotKindsOf({ reaction: 'confusing', topic: 'unclear' })).toEqual(['confusing'])
    expect(spotKindsOf({ reaction: 'love', topic: 'typo' })).toEqual(['loved', 'typo'])
    expect(spotKindsOf({})).toEqual([])
  })

  it('counts how far readers got, where they stopped and what several flagged', () => {
    const readers = [
      reader('ann', 3, '2026-11-19T00:00:00Z'),
      reader('ben', 1, '2026-11-02T00:00:00Z'),
      reader('cy', 1, '2026-11-03T00:00:00Z'),
      reader('dee', -1, null),
      reader('eve', 0, '2026-11-02T00:00:00Z', { revokedAt: '2026-11-05T00:00:00Z' }),
    ]
    const notes = [
      note({ reader: 'ann', name: 'Ann', reaction: 'confusing', text: 'Who is Mara?' }),
      note({ reader: 'ben', name: 'Ben', topic: 'unclear', text: 'Lost here' }),
      note({ reader: 'ben', name: 'Ben', reaction: 'confusing' }),
      note({ name: 'Open link Olga', reaction: 'slow', scene: 's4', paragraph: 0, quote: 'Salt' }),
      note({
        reader: 'cy',
        name: 'Cy',
        reaction: 'love',
        scene: 's1',
        paragraph: 1,
        quote: 'Gulls',
      }),
      note({ reader: 'cy', name: 'Cy', answer: 'c1', scene: 's1', paragraph: 9, text: 'Yes' }),
    ]
    const s = betaSummary(link, readers, notes, NOW)
    expect(s).toMatchObject({ readers: 4, opened: 3, finished: 1, caughtUp: 0, stalled: 2 })
    expect(s.chapters.map((c) => [c.reached, c.stopped])).toEqual([
      [3, 0],
      [3, 2],
      [1, 0],
      [1, 0],
    ])
    expect(s.chapters[1]!.signals).toEqual({ confusing: 2 })
    expect(s.chapters[0]!.notes).toBe(2)
    // Most readers first: the stop and the unclear passage, two readers each.
    expect(s.spots.slice(0, 2).map((x) => [x.id, x.readers])).toEqual([
      ['confusing:s2:3', ['Ann', 'Ben']],
      ['stopped:c2', ['Ben', 'Cy']],
    ])
    expect(s.spots[0]!.notes).toEqual([
      { name: 'Ann', text: 'Who is Mara?' },
      { name: 'Ben', text: 'Lost here' },
    ])
    expect(s.spots.map((x) => x.kind).sort()).toEqual(['confusing', 'loved', 'slow', 'stopped'])
  })

  it('makes each spot a task once, in the book’s language', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'La Route du sel', type: 'novel', language: 'fr' })
    const ch = await v.createFolder(v.manuscript.id, 'Marée basse')
    const sc = await v.createScene(ch.id, 'La vente')
    const spots = [
      {
        id: `confusing:${sc.id}:0`,
        kind: 'confusing' as const,
        chapter: ch.id,
        scene: sc.id,
        paragraph: 0,
        quote: 'la marée',
        readers: ['Ann', 'Ben'],
        notes: [{ name: 'Ann', text: 'Qui est Mara ?' }],
      },
      {
        id: `stopped:${ch.id}`,
        kind: 'stopped' as const,
        chapter: ch.id,
        quote: '',
        readers: ['Cy'],
        notes: [],
      },
      {
        id: 'slow:gone:0',
        kind: 'slow' as const,
        chapter: '',
        scene: 'gone',
        quote: '',
        readers: ['Cy'],
        notes: [],
      },
    ]
    const rows = spotTasks(v, spots, [], { pass: 'p1' })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      doc: sc.id,
      quote: 'la marée',
      task: { from: 'readers', spot: spots[0]!.id, pass: 'p1' },
    })
    expect(rows[0]!.text).toBe(
      '2 lecteurs ont trouvé ce passage confus (Ann, Ben).\nAnn : “Qui est Mara ?”',
    )
    // A chapter-wide spot sits on the chapter's first scene.
    expect(rows[1]).toMatchObject({ doc: sc.id, quote: '' })
    const again = spotTasks(
      v,
      spots,
      rows.map((r, i) => ({
        id: `w${i}`,
        doc: r.doc,
        quote: '',
        text: '',
        author: 'me',
        source: 'writer',
        at: '',
        task: r.task,
      })),
    )
    expect(again).toEqual([])
    expect(spotTaskText(spots[1]!, 'en')).toBe('1 reader stopped in this chapter (Cy).')
  })

  it('carries a reader’s topic into the manuscript’s comments', () => {
    const { list } = mergeReviewComments([], [note({ topic: 'pacing', text: 'Drags' })])
    expect(list[0]!.review).toMatchObject({ topic: 'pacing' })
  })

  it('offers plain-words terms in English and French', () => {
    expect(agreementTemplate('en', 'The Salt Road', 'Mara Vell')).toContain(
      'not to share, copy, forward or post any part of it',
    )
    const fr = agreementTemplate('fr', 'La Route du sel', '')
    expect(fr).toContain('Avant de lire La Route du sel')
    expect(fr).toContain('vous acceptez :')
    expect(fr).toContain('l’auteur')
    expect(fr).toContain('Ce manuscrit n’est pas publié. L’auteur vous le confie')
  })
})
