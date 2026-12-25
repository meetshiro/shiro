import { describe, expect, it } from 'vitest'
import { merge3 } from '../src/diff'

describe('three-way merge', () => {
  const base = 'Mara ran to the door. The rain came down. She waited.\n'
  it('keeps changes both sides made to different passages', () => {
    const mine = 'Mara ran to the old door. The rain came down. She waited.\n'
    const theirs = 'Mara ran to the door. The rain came down. She waited a while.\n'
    expect(merge3(base, mine, theirs)).toEqual({
      text: 'Mara ran to the old door. The rain came down. She waited a while.\n',
      conflicts: 0,
    })
  })
  it('takes the other side when mine is unchanged, and mine when theirs is', () => {
    expect(merge3(base, base, 'x')).toEqual({ text: 'x', conflicts: 0 })
    expect(merge3(base, 'y', base)).toEqual({ text: 'y', conflicts: 0 })
  })
  it('counts a conflict and keeps mine where both changed the same words', () => {
    const mine = 'Mara walked to the door. The rain came down. She waited.\n'
    const theirs = 'Mara crept to the door. The rain came down. She waited!\n'
    const r = merge3(base, mine, theirs)
    expect(r.conflicts).toBe(1)
    expect(r.text).toBe('Mara walked to the door. The rain came down. She waited!\n')
  })
  it('makes the same change once', () => {
    const both = 'Mara ran to the door. Rain fell. She waited.\n'
    expect(merge3(base, both, both).text).toBe(both)
    const mine = 'Mara ran to the door. Rain fell. She waited. End.\n'
    expect(merge3(base, mine, both)).toEqual({ text: mine, conflicts: 0 })
  })
  it('keeps two insertions at different places', () => {
    const mine = 'Mara ran to the door. The rain came down hard. She waited.\n'
    const theirs = 'Mara ran to the door. The rain came down. She waited.\n\nThen night.\n'
    expect(merge3(base, mine, theirs).text).toBe(
      'Mara ran to the door. The rain came down hard. She waited.\n\nThen night.\n',
    )
  })
})

describe('device store for cloud recovery copies', () => {
  it('keeps recovery copies across a reload of the project', async () => {
    const Y = await import('yjs')
    const { YDocFs, MemoryBlobStore } = await import('../src/sync/doc')
    const saved: Record<string, string> = {}
    const store = {
      load: () => ({ ...saved }),
      save: (p: string, t: string | null) => (t === null ? delete saved[p] : (saved[p] = t)),
    }
    const doc = new Y.Doc()
    const a = new YDocFs(doc, new MemoryBlobStore(), undefined, store)
    await a.write('.shiro/cache/recovery/S1.md', 'Typed before the crash.')
    const b = new YDocFs(new Y.Doc(), new MemoryBlobStore(), undefined, store)
    expect(await b.read('.shiro/cache/recovery/S1.md')).toBe('Typed before the crash.')
    await b.remove('.shiro/cache/recovery/S1.md')
    expect(saved).toEqual({})
  })
})

describe('suggestions from a writer who may suggest', () => {
  it('lets through a change made only of suggestions', async () => {
    const { onlySuggestions } = await import('../src/critic')
    expect(onlySuggestions('She left.', 'She {++quietly ++}left.')).toBe(true)
    expect(onlySuggestions('She left.', 'She {~~left~>ran~~}.{>>why<<}')).toBe(true)
    expect(onlySuggestions('She left.', 'She ran.')).toBe(false)
  })
})

describe('a change both sides made, next to words that repeat', () => {
  it('a doubled word both sides fixed keeps one of the two', () => {
    expect(
      merge3(
        'They went to the the harbour.',
        'We went to the harbour.',
        'They went to the harbour.',
      ),
    ).toEqual({ text: 'We went to the harbour.', conflicts: 0 })
  })
  it('a word both sides added once is there once', () => {
    expect(
      merge3(
        'Soon. No, no, she said.',
        'Later. No, no, no, she said.',
        'Soon. No, no, no, she said.',
      ),
    ).toEqual({ text: 'Later. No, no, no, she said.', conflicts: 0 })
  })
  it('an extra blank line both sides removed leaves the paragraph break', () => {
    expect(
      merge3(
        'First paragraph.\n\n\nSecond paragraph.\n',
        'The first paragraph.\n\nSecond paragraph.\n',
        'First paragraph.\n\nSecond paragraph.\n',
      ),
    ).toEqual({ text: 'The first paragraph.\n\nSecond paragraph.\n', conflicts: 0 })
  })
  // The writer's text holds everything the other side changed, and more: it is the merge.
  const cases: [string, string, string, string][] = [
    [
      'a paragraph added, with an edit before it',
      'A one.\n\nB two.\n',
      'Xavier. A one.\n\nNew para.\n\nB two.\n',
      'A one.\n\nNew para.\n\nB two.\n',
    ],
    [
      'a sentence added',
      'It rained. She left.',
      'Then it rained. It poured. She left.',
      'It rained. It poured. She left.',
    ],
    [
      'a dot added to an ellipsis',
      'Wait.. she said. Then left.',
      'No. Wait... she said. Then left.',
      'Wait... she said. Then left.',
    ],
    [
      'a line of dialogue said again',
      '"No," she said.\n\n"Yes," he said.\n',
      'Well. "No," she said.\n\n"No," she said.\n\n"Yes," he said.\n',
      '"No," she said.\n\n"No," she said.\n\n"Yes," he said.\n',
    ],
    [
      'a scene break added',
      'One.\n\nTwo.\n\nThree.\n',
      'Zero. One.\n\n***\n\nTwo.\n\nThree.\n',
      'One.\n\n***\n\nTwo.\n\nThree.\n',
    ],
  ]
  for (const [name, base, mine, theirs] of cases)
    it(name, () => expect(merge3(base, mine, theirs)).toEqual({ text: mine, conflicts: 0 }))

  it('random texts: words the other side added and the writer has too are never there twice', () => {
    let seed = 7
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const pool = ['the', 'the', 'no,', 'she', 'said.', '\n\n', '***', '.', 'rain', 'rain']
    const text = (n: number) =>
      Array.from({ length: n }, () => pool[Math.floor(rand() * pool.length)]!).join(' ')
    const add = (s: string) => {
      const w = s.split(' ')
      w.splice(Math.floor(rand() * (w.length + 1)), 0, pool[Math.floor(rand() * pool.length)]!)
      return w.join(' ')
    }
    for (let k = 0; k < 2000; k++) {
      const base = text(12)
      const theirs = add(base)
      // The writer has their word, then one more of their own.
      const mine = add(theirs)
      expect(merge3(base, mine, theirs), JSON.stringify([base, mine, theirs])).toEqual({
        text: mine,
        conflicts: 0,
      })
    }
  })
})
