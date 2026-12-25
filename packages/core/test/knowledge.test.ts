import { describe, expect, it } from 'vitest'
import {
  BUILTIN_CHECKS,
  BUILTIN_FACT_TYPES,
  buildStoryData,
  factsOf,
  knowledgeAt,
  knownAtStart,
  MemoryFs,
  overlaps,
  runChecks,
  runQuery,
  readQuery,
  statementProposals,
  Vault,
  whoKnows,
  World,
  type Reading,
  type StoryEntry,
} from '../src'

const scene = (id: string, meta: string, body: string) =>
  `---\nid: ${id}\ntype: scene\n${meta}---\n\n${body}\n`

const FERRY = 'Mara stared at the water. “Oren forged the letter,” she told Joss. “I know it.”'
const ARCHIVE = 'In the archive Joss showed her the ledger, and Mara saw that Oren had forged it.'

async function book() {
  const v = await Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'B1',
        title: 'B1',
        type: 'novel',
        language: 'en',
      }),
      'Manuscript/01 One/01 Ferry.md': scene('S1', 'cast: ["[[Mara Vey]]"]\n', FERRY),
      'Manuscript/01 One/02 Archive.md': scene('S2', 'cast: ["[[Mara Vey]]"]\n', ARCHIVE),
      'Manuscript/02 Two/03 Fight.md': scene(
        'S3',
        'cast: ["[[Mara Vey]]"]\nkeywords: [Fight]\n',
        'Mara fought the guard on the stairs.',
      ),
      'Manuscript/02 Two/04 Rest.md': scene(
        'S4',
        'cast: ["[[Mara Vey]]"]\n',
        'Her arm had healed by the spring.',
      ),
      'Manuscript/02 Two/05 Fight again.md': scene(
        'S5',
        'cast: ["[[Mara Vey]]"]\nkeywords: [Fight]\n',
        'Mara fought again.',
      ),
    }),
  )
  const w = await World.open(new MemoryFs(), 'World')
  const mara = await w.create('character', 'Mara Vey', { aliases: ['Mara'] })
  const oren = await w.create('character', 'Oren', {})
  const letter = await w.create('secret', 'The forged letter', {
    statement: 'Oren forged the letter.',
    truth: 'true',
    about: ['[[Oren]]'],
  })
  return { v, w, mara: mara.id, oren: oren.id, letter: letter.id }
}

const entries = (w: World): StoryEntry[] =>
  w.list().map((e) => ({ id: e.id, name: e.name, kind: e.kind, aliases: e.aliases, data: e.data }))

let n = 0
const reading = (r: Partial<Reading> & Pick<Reading, 'subject' | 'key'>): Reading => ({
  id: `r${n++}`,
  by: 'knowledge',
  state: 'found',
  ...r,
})

describe('who knows what (docs/analysis 8)', () => {
  it('finds a character naming the forger before learning it, and a mistaken mark takes it off', async () => {
    const b = await book()
    const used = reading({
      subject: `entry:${b.mara}`,
      key: 'uses',
      value: `entry:${b.letter}`,
      quote: '“Oren forged the letter,” she told Joss.',
    })
    const learned = reading({
      subject: `entry:${b.mara}`,
      key: 'knows',
      value: `entry:${b.letter}`,
      how: 'saw',
      quote: 'Mara saw that Oren had forged it.',
    })
    const readings = new Map<string, Reading[]>([
      ['S1', [used]],
      ['S2', [learned]],
    ])
    const data = () =>
      buildStoryData({
        books: [{ vault: b.v, readings }],
        entries: entries(b.w),
        types: [...BUILTIN_FACT_TYPES],
      })
    const found = runChecks(data(), BUILTIN_CHECKS).filter((f) => f.check === 'known-before-used')
    expect(found).toHaveLength(1)
    expect(found[0]!.message).toBe('Mara Vey uses The forged letter before learning it.')
    expect(found[0]!.passages[0]).toMatchObject({ scene: 'S1' })
    expect(found[0]!.restsOn).toEqual([used.id])

    // The writer marks the passage as a mistaken belief: knowledge checks keep off it.
    readings.set('S1', [
      used,
      reading({
        subject: 'passage',
        key: 'mistaken',
        by: 'writer:me',
        state: 'kept',
        quote: '“Oren forged the letter,” she told Joss. “I know it.”',
      }),
    ])
    const d = data()
    expect(runChecks(d, BUILTIN_CHECKS).filter((f) => f.check === 'known-before-used')).toEqual([])
    // And the use inside it reads as a belief.
    expect(factsOf(d, 'uses')[0]).toMatchObject({ stance: 'believes' })
    // Marks are what queries read too.
    const marks = runQuery(d, readQuery('marks mistaken', {})!)
    expect(marks.items).toHaveLength(1)
  })

  it('does not fire on a belief or a pretence, nor in a scene framed as a dream', async () => {
    const b = await book()
    const readings = new Map<string, Reading[]>([
      [
        'S1',
        [
          reading({
            subject: `entry:${b.mara}`,
            key: 'uses',
            value: `entry:${b.letter}`,
            stance: 'pretends',
            quote: '“Oren forged the letter,” she told Joss.',
          }),
        ],
      ],
    ])
    const d = buildStoryData({
      books: [{ vault: b.v, readings }],
      entries: entries(b.w),
      types: [...BUILTIN_FACT_TYPES],
    })
    expect(runChecks(d, BUILTIN_CHECKS).filter((f) => f.check === 'known-before-used')).toEqual([])
    // A frame works as a mark over the whole scene: an unreliable one keeps knowledge checks off.
    await b.v.updateMeta('S1', { frame: 'unreliable' })
    readings.set('S1', [
      reading({
        subject: `entry:${b.mara}`,
        key: 'uses',
        value: `entry:${b.letter}`,
        quote: '“Oren forged the letter,” she told Joss.',
      }),
    ])
    const framed = buildStoryData({
      books: [{ vault: b.v, readings }],
      entries: entries(b.w),
      types: [...BUILTIN_FACT_TYPES],
    })
    expect(
      runChecks(framed, BUILTIN_CHECKS).filter((f) => f.check === 'known-before-used'),
    ).toEqual([])
  })

  it('reads what each holder knows as of a scene, the reader in reading order', async () => {
    const b = await book()
    const readings = new Map<string, Reading[]>([
      [
        'S1',
        [
          reading({
            subject: 'reader',
            key: 'knows',
            value: `entry:${b.letter}`,
            quote: '“Oren forged the letter,” she told Joss.',
          }),
        ],
      ],
      [
        'S2',
        [
          reading({
            subject: `entry:${b.mara}`,
            key: 'knows',
            value: `entry:${b.letter}`,
            quote: 'Mara saw that Oren had forged it.',
          }),
          reading({
            subject: `entry:${b.mara}`,
            key: 'knows',
            value: 'Joss keeps the ledger',
            quote: 'Joss showed her the ledger',
          }),
        ],
      ],
      [
        'S3',
        [
          reading({
            subject: `entry:${b.mara}`,
            key: 'uses',
            value: 'Joss keeps the ledger',
            quote: 'Mara fought the guard',
          }),
        ],
      ],
    ])
    const d = buildStoryData({
      books: [{ vault: b.v, readings }],
      entries: entries(b.w),
      types: [...BUILTIN_FACT_TYPES],
    })
    expect(knowledgeAt(d, 'S1').get(b.mara)).toBeUndefined()
    expect(
      knowledgeAt(d, 'S2')
        .get(b.mara)
        ?.map((k) => k.value),
    ).toEqual([`entry:${b.letter}`, 'Joss keeps the ledger'])
    expect(knowledgeAt(d, 'S2', { before: true }).get(b.mara)).toBeUndefined()
    expect(knownAtStart(d, 'S3', [b.mara])).toBe(
      '- Mara Vey: The forged letter, learned in "Archive"; Joss keeps the ledger, learned in "Archive"',
    )
    const m = whoKnows(d)
    expect(m.columns.map((c) => c.label)).toEqual(['The forged letter'])
    expect(m.rows.map((r) => r.label)).toEqual(['Mara Vey', 'The reader'])
    expect(m.cells.reader?.[b.letter]).toMatchObject({ scene: 'S1' })
    // The reader knows before any character: dramatic irony.
    expect(m.irony[b.letter]).toBe('more')
    // A statement in two scenes is proposed as a secret.
    const p = statementProposals(d)
    expect(p).toHaveLength(1)
    expect(p[0]!.data).toEqual({ secret: 'Joss keeps the ledger' })
  })
})

describe('marks (docs/analysis 14)', () => {
  it('tells overlapping passages', () => {
    expect(overlaps('she told Joss.', '“Oren forged the letter,” she told Joss.')).toBe(true)
    expect(overlaps('the stairs', 'the water')).toBe(false)
  })
})
