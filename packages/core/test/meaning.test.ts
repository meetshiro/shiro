import { describe, expect, it } from 'vitest'
import {
  decodeIndex,
  encodeIndex,
  fuse,
  hiddenFromShiro,
  indexPath,
  meaningSources,
  MemoryFs,
  passages,
  preview,
  quantize,
  searchVault,
  shiroSees,
  shiroSeesMeta,
  similarity,
  stem,
  terms,
  unit,
  Vault,
  WordIndex,
  type Passage,
} from '../src'

const words = (n: number, w = 'tide') => Array.from({ length: n }, () => w).join(' ')

describe('passages', () => {
  it('gather paragraphs into passages and number them as the agent reads them', () => {
    const text = [words(100), words(100), words(100), words(30), words(400), words(10)].join('\n\n')
    const ps = passages({ kind: 'doc', id: 'S1', title: 'The Harbour', text }, 'space')
    expect(ps.map((p) => [p.from, p.to])).toEqual([
      [1, 2],
      [3, 4],
      [5, 5],
      [6, 6],
    ])
    expect(ps[0]!.title).toBe('The Harbour')
  })

  it('show their first words as they read, without the Markdown', () => {
    const text =
      '<u>Mara reached the harbour as the storm broke.</u> Rain came in *sideways* off [[Port Laurent|the port]], and “the lamps” swung.\n\nShe ran.'
    const [p] = passages({ kind: 'doc', id: 'S1', title: 'The Harbour', text }, 'space')
    expect(preview(p!)).toBe(
      'Mara reached the harbour as the storm broke. Rain came in sideways off the port, and “the lamps” swung. She ran.',
    )
    expect(preview(p!, 30)).toBe('Mara reached the harbour as…')
    // What is embedded and found is still the text as written.
    expect(p!.text).toBe(text)
  })

  it('keep a hash per text and space, so unchanged passages keep their vectors', () => {
    const a = passages({ kind: 'doc', id: 'S1', title: 'A', text: 'One.\n\nTwo.' }, 's')[0]!
    const b = passages({ kind: 'doc', id: 'S2', title: 'A', text: 'One.\n\nTwo.' }, 's')[0]!
    const c = passages({ kind: 'doc', id: 'S1', title: 'A', text: 'One.\n\nTwo.' }, 't')[0]!
    expect(a.hash).toBe(b.hash)
    expect(a.hash).not.toBe(c.hash)
    expect(Number.isSafeInteger(a.hash)).toBe(true)
  })

  it('cover scenes, notes and the entries this book may see', async () => {
    const v = await Vault.open(
      new MemoryFs({
        'Manuscript/01 A.md': '---\nid: S1\ntype: scene\n---\n\nRain on the harbour.\n',
        'Notes/01 B.md': '---\nid: N1\ntype: note\n---\n\nLow tide at six.\n',
      }),
    )
    const entry = (id: string, data: Record<string, unknown>, include = 'mentioned') => ({
      id,
      kind: 'character',
      name: id,
      path: '',
      aliases: ['the captain'],
      data,
      body: 'Keeps the light.',
      include,
      relations: [],
      media: [],
    })
    const world = {
      list: () => [
        entry('Mara', { age: { 1: 27, 2: 29 }, first_book: 1 }),
        entry('Later', { first_book: 3 }),
        entry('Hidden', {}, 'never'),
      ],
    }
    const src = meaningSources(v, world as never, 2)
    expect(src.map((s) => s.id)).toEqual(['S1', 'N1', 'Mara'])
    expect(src[2]!.text).toContain('also the captain')
    expect(src[2]!.text).toContain('age: 29')
    expect(src[2]!.text).toContain('Keeps the light.')
  })

  it('leave out a scene or note the writer hid from Shiro', async () => {
    const v = await Vault.open(
      new MemoryFs({
        'Manuscript/01 A.md': '---\nid: S1\ntype: scene\n---\n\nRain on the harbour.\n',
        'Manuscript/02 B.md': '---\nid: S2\ntype: scene\nai: never\n---\n\nThe secret.\n',
        'Notes/01 C.md': '---\nid: N1\ntype: note\nai: never\n---\n\nMy diary.\n',
      }),
    )
    expect(meaningSources(v, null, null).map((s) => s.id)).toEqual(['S1'])
  })
})

describe('words', () => {
  it('stem English and French and leave the stop words out', () => {
    const en = (w: string) => stem(w, 'en')
    expect(['burns', 'burned', 'burning'].map(en)).toEqual(['burn', 'burn', 'burn'])
    expect(['candle', 'candles', 'glass', 'letters'].map(en)).toEqual([
      'candl',
      'candl',
      'glass',
      'letter',
    ])
    expect(terms('the scene where she burns the letter', 'en', true)).toEqual(['burn', 'letter'])
    expect(terms('Elle brûlait les lettres', 'fr')).toEqual(['brul', 'lettr'])
    expect(terms('la lettre brûlée', 'fr')).toEqual(['lettr', 'brul'])
  })

  it('rank passages by BM25, where the old search finds nothing for a sentence', async () => {
    const v = await Vault.open(
      new MemoryFs({
        'Manuscript/01 A.md':
          '---\nid: S1\ntype: scene\n---\n\nShe burned the letter over the candle.\n',
        'Manuscript/02 B.md': '---\nid: S2\ntype: scene\n---\n\nThe letter came at noon.\n',
        'Manuscript/03 C.md': '---\nid: S3\ntype: scene\n---\n\nRain on the harbour.\n',
      }),
    )
    const q = 'the scene where she burns the letter'
    expect(searchVault(v, q)).toEqual([])
    const all = meaningSources(v, null, null).flatMap((s) => passages(s, 'words'))
    const hits = new WordIndex(all).search(q)
    expect(hits.map((h) => h.passage.source)).toEqual(['S1', 'S2'])
    expect(new WordIndex(all).search(q, 5, (p) => p.source !== 'S1')).toHaveLength(1)
  })
})

describe('vectors', () => {
  it('shorten to the kept length and make the vector unit length again', () => {
    const v = unit([3, 4, 12], 2)
    expect([...v].map((x) => +x.toFixed(3))).toEqual([0.6, 0.8])
  })

  it('compare a query and a stored passage by cosine, within int8 precision', () => {
    const a = unit([0.2, -0.5, 0.7, 0.1])
    const b = unit([0.25, -0.4, 0.75, 0])
    const exact = a.reduce((s, x, i) => s + x * b[i]!, 0)
    expect(similarity(a, quantize(b))).toBeCloseTo(exact, 2)
  })

  it('write and read an index file', () => {
    const q = quantize(unit([1, 2, 3, 4]))
    const file = {
      kind: 'entry' as const,
      id: 'Élise',
      dims: 4,
      rows: [{ hash: 2 ** 52 + 7, from: 3, to: 5, ...q }],
    }
    const back = decodeIndex(encodeIndex(file))!
    expect(back.kind).toBe('entry')
    expect(back.id).toBe('Élise')
    expect(back.rows[0]!.hash).toBe(2 ** 52 + 7)
    expect([back.rows[0]!.from, back.rows[0]!.to]).toEqual([3, 5])
    expect([...back.rows[0]!.q]).toEqual([...q.q])
    expect(decodeIndex(new Uint8Array([1, 2, 3]))).toBeNull()
  })

  it('name index files after plain ids, and hash the rest', () => {
    expect(indexPath('s', 'doc', '01J9ZK')).toBe('.shiro/index/s/01J9ZK.bin')
    expect(indexPath('s', 'entry', 'Mara')).toBe('.shiro/index/s/e.Mara.bin')
    expect(indexPath('s', 'doc', 'Manuscript/01 A')).toMatch(/^\.shiro\/index\/s\/h[0-9a-z]+\.bin$/)
  })
})

describe('fusion', () => {
  const p = (source: string, from: number): Passage => ({
    kind: 'doc',
    source,
    title: source,
    from,
    to: from,
    text: '',
    hash: 0,
  })
  it('favour passages both lists found, and keep two per document', () => {
    const words = [p('A', 1), p('B', 1), p('A', 2), p('A', 3)].map((x) => ({
      passage: x,
      score: 1,
    }))
    const meaning = [p('C', 1), p('B', 1)].map((x) => ({ passage: x, score: 1 }))
    const out = fuse([words, meaning])
    expect(out[0]!.passage.source).toBe('B')
    expect(out.filter((h) => h.passage.source === 'A')).toHaveLength(2)
  })
})

describe('what Shiro sees', () => {
  it('reads always, never or the default from the front matter, and writes no key for it', () => {
    const n = (ai?: unknown) => ({ meta: ai === undefined ? {} : { ai } })
    expect(shiroSees(n('always'))).toBe('always')
    expect(shiroSees(n('never'))).toBe('never')
    expect(shiroSees(n())).toBe('request')
    expect(shiroSees(n('sometimes'))).toBe('request')
    expect(hiddenFromShiro(n('always'))).toBe(false)
    expect(shiroSeesMeta('request')).toEqual({ ai: undefined })
    expect(shiroSeesMeta('always')).toEqual({ ai: 'always' })
  })
})
