import { describe, expect, it } from 'vitest'
import {
  MemoryFs,
  Vault,
  bookMarkers,
  cleanSource,
  countMarkers,
  countWords,
  findMarkers,
  markerTally,
  parseStash,
  readHighlightKey,
  stashAdd,
  stashRemove,
} from '../src'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function book() {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      type: 'novel',
      language: 'en',
      schema: 1,
      prefixes: true,
    }),
    'Manuscript/01 Chapter 1/01 Salt Flats.md': scene(
      'A',
      'The flats ran ==white== in [[TK: check the month]]. TK.',
    ),
    'Manuscript/01 Chapter 1/02 The Ferry.md': scene('B', 'Rousse said nothing.'),
    'Manuscript/02 Chapter 2/01 Harbour.md': scene(
      'C',
      'The <mark class="green">lamp</mark> swung. The <mark class="green">lamp</mark> again. {++Then.++}',
    ),
    'Notes/Ideas.md': '---\nid: N\ntype: note\n---\n\nTK a ferry that ==sinks==?\n',
  })
  return { fs, vault: await Vault.open(fs) }
}

describe('markers', () => {
  it('finds placeholders, highlights by colour and open suggestions, in reading order', () => {
    const md =
      'A TK here, [[TK: the date]] there. ==Check **this**== and <mark class="red">that</mark>. ' +
      '{==critic==} {~~old~>new~~} <mark class="nope">not one</mark>'
    expect(findMarkers(md).map((m) => [m.kind, m.color ?? null, m.text])).toEqual([
      ['tk', null, 'TK'],
      ['tk', null, '[[TK: the date]]'],
      ['highlight', 'yellow', 'Check this'],
      ['highlight', 'red', 'that'],
      ['suggestion', null, 'critic'],
      ['suggestion', null, 'old → new'],
    ])
    expect(countMarkers(md)).toBe(6)
  })

  it('leaves out what is not a marker', () => {
    expect(findMarkers('TKO, STK and \\=\\=escaped\\=\\=, a == b == c, ====')).toEqual([])
    expect(findMarkers('==one\n\ntwo==')).toEqual([])
    expect(findMarkers('==one\ntwo==')[0]?.text).toBe('one two')
  })

  it('lists a highlight before a placeholder inside it', () => {
    expect(findMarkers('==TK==').map((m) => m.kind)).toEqual(['highlight', 'tk'])
  })

  it('lists the markers of the manuscript scene by scene, with which repeat each one is', async () => {
    const { vault } = await book()
    const list = bookMarkers(vault)
    expect(list.map((s) => [s.id, s.chapter, s.markers.length])).toEqual([
      ['A', 'Chapter 1', 3],
      ['C', 'Chapter 2', 3],
    ])
    expect(list[1]!.markers.map((m) => [m.text, m.nth])).toEqual([
      ['lamp', 0],
      ['lamp', 1],
      ['Then.', 0],
    ])
    expect(markerTally(list)).toMatchObject({
      all: 6,
      tk: 2,
      suggestion: 1,
      colors: { yellow: 1, green: 2 },
    })
    // Kinds filter after counting repeats, so the count still matches Write's list.
    expect(bookMarkers(vault, { kinds: ['highlight'] })[1]!.markers.map((m) => m.nth)).toEqual([
      0, 1,
    ])
    // What compile leaves out is not checked before publishing.
    expect(bookMarkers(vault, { compiled: { exclude: ['C'] } }).map((s) => s.id)).toEqual(['A'])
  })

  it('compiles highlights as their words, and does not count their tags as words', () => {
    expect(cleanSource('a ==b== <mark class="green">c</mark> {==d==}')).toBe('a b c d')
    expect(countWords('<mark class="green">two words</mark> and <u>more</u>')).toBe(4)
    expect(countWords('one<br>two')).toBe(2)
  })

  it('reads the colour key, keeping names of known colours only', () => {
    expect(readHighlightKey({ yellow: ' Check ', teal: 'x', green: '', blue: 3 })).toEqual({
      yellow: 'Check',
    })
    expect(readHighlightKey(null)).toEqual({})
  })
})

describe('stash', () => {
  it('keeps passages newest first, and reads back what it wrote', async () => {
    const { vault, fs } = await book()
    expect(await vault.readStash()).toEqual([])
    let list = stashAdd([], { text: 'First cut.', from: 'A', title: 'Salt Flats' })
    list = stashAdd(list, { text: '\nSecond *cut*.\n' })
    list = stashAdd(list, { text: '   ' })
    expect(list.map((x) => x.text)).toEqual(['Second *cut*.', 'First cut.'])
    await vault.saveStash(list)
    expect(await fs.exists('.shiro/stash.json')).toBe(true)
    expect(await vault.readStash()).toEqual(list)
    expect(stashRemove(list, list[0]!.id).map((x) => x.text)).toEqual(['First cut.'])
  })

  it('drops what a broken file cannot give', () => {
    expect(parseStash('nope')).toEqual([])
    expect(parseStash('{}')).toEqual([])
    expect(
      parseStash(JSON.stringify([{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }, { text: 'z' }])),
    ).toEqual([{ id: 'a', text: 'x', at: new Date(0).toISOString() }])
  })
})
