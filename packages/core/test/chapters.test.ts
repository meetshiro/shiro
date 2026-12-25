// A whole book in one scene (pasted, or imported as one file) splits into a scene per chapter,
// to the character: nothing is dropped, nothing doubled, and one snapshot keeps the whole.
import { describe, expect, it } from 'vitest'
import {
  chapterParts,
  COMMENTS_FILE,
  MemoryFs,
  readComments,
  splitIntoChapters,
  Vault,
  writeComments,
  type Comment,
} from '../src'

const project = JSON.stringify({ id: 'P', title: 'T', type: 'novel', language: 'en', schema: 1 })

async function oneScene(body: string, prefixes = true) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({ ...JSON.parse(project), prefixes }),
    'Manuscript/01 Book/01 Before.md': '---\nid: B0\ntype: scene\n---\n\nBefore.\n',
    'Manuscript/01 Book/02 Everything.md': `---\nid: S1\ntype: scene\nstatus: Draft\nlabels: [Red]\nsynopsis: The whole book\n---\n\n${body}`,
    'Manuscript/01 Book/03 After.md': '---\nid: A0\ntype: scene\n---\n\nAfter.\n',
  })
  return { fs, v: await Vault.open(fs) }
}

describe('chapterParts', () => {
  it('splits at the top headings, heading lines kept, back to the character', () => {
    const body = 'Epigraph.\n\n# One\n\nA.\n\n## Scene\n\nB.\n\n# Two\n\nC.\n'
    const parts = chapterParts(body)
    expect(parts.map((p) => p.title)).toEqual(['', 'One', 'Two'])
    expect(parts.map((p) => p.body).join('')).toBe(body)
    expect(parts[1]!.body).toBe('# One\n\nA.\n\n## Scene\n\nB.\n\n')
  })

  it('splits at lines alone that say Chapter, not at a wrapped line', () => {
    const body = 'CHAPTER I\n\nHe read the first\nchapter and slept.\n\nCHAPTER II\n\nMorning.\n'
    const parts = chapterParts(body)
    expect(parts.map((p) => p.title)).toEqual(['CHAPTER I', 'CHAPTER II'])
    expect(parts.map((p) => p.body).join('')).toBe(body)
  })

  it('finds no chapters in one chapter, nor in code', () => {
    expect(chapterParts('# Only one\n\nText.\n')).toEqual([])
    expect(chapterParts('Text.\n\n```\n# not\n```\n\n```\n# heading\n```\n')).toEqual([])
    expect(chapterParts('Just prose.\n')).toEqual([])
  })

  it('titles chapters without their Markdown marks', () => {
    const parts = chapterParts('# *The* [Harbour](x.md)\n\nA.\n\n# **Two**\n\nB.\n')
    expect(parts.map((p) => p.title)).toEqual(['The Harbour', 'Two'])
  })
})

describe('splitIntoChapters', () => {
  it('makes a scene per chapter right after it, keeping every word', async () => {
    const body = '# One\n\nFirst chapter.\n\n# Two\n\nSecond chapter.\n\n# Three\n\nThird.\n'
    const { v } = await oneScene(body)
    const before = v.words
    const made = await splitIntoChapters(v, 'S1')
    expect(made.map((m) => m.title)).toEqual(['Two', 'Three'])
    const book = v.manuscript.children[0]!
    expect(book.children.map((c) => c.title)).toEqual([
      'Before',
      'Everything',
      'Two',
      'Three',
      'After',
    ])
    const texts = await Promise.all(['S1', ...made.map((m) => m.id)].map((id) => v.readScene(id)))
    expect(texts.map((d) => d.body.trim()).join('\n\n')).toBe(body.trim())
    expect(v.words).toBe(before)
    // The labels and status come along; the synopsis of the whole book does not.
    expect(made[0]!.meta.labels).toEqual(['Red'])
    expect(made[0]!.meta.status).toBe('Draft')
    expect(made[0]!.meta.synopsis).toBe('')
    // The same, once the folder is read again from disk.
    await v.scan()
    expect(v.manuscript.children[0]!.children.map((c) => c.title)).toEqual([
      'Before',
      'Everything',
      'Two',
      'Three',
      'After',
    ])
  })

  it('keeps the whole scene in one snapshot first', async () => {
    const body = '# One\n\nA.\n\n# Two\n\nB.\n'
    const { v } = await oneScene(body)
    await splitIntoChapters(v, 'S1', { snapshot: 'Before splitting into chapters' })
    const snaps = await v.listSnapshots('S1')
    expect(snaps).toHaveLength(1)
    expect(await v.readSnapshot(snaps[0]!)).toBe(body)
  })

  it('moves comments with the text they quote', async () => {
    const { v, fs } = await oneScene('# One\n\nA ferry.\n\n# Two\n\nA lighthouse.\n')
    const c = (id: string, quote: string): Comment => ({
      id,
      doc: 'S1',
      quote,
      text: 'Note',
      author: 'Ana',
      source: 'writer',
      at: '2026-01-01T00:00:00.000Z',
    })
    await fs.write(COMMENTS_FILE, writeComments([c('c1', 'A ferry'), c('c2', 'A lighthouse')]))
    const [two] = await splitIntoChapters(v, 'S1')
    const list = readComments(await fs.read(COMMENTS_FILE))
    expect(list.map((x) => x.doc)).toEqual(['S1', two!.id])
  })

  it('works with numbered prefixes off', async () => {
    const { v } = await oneScene('# One\n\nA.\n\n# Two\n\nB.\n', false)
    await splitIntoChapters(v, 'S1')
    await v.scan()
    expect(v.manuscript.children[0]!.children.map((c) => c.title)).toEqual([
      'Before',
      'Everything',
      'Two',
      'After',
    ])
  })

  it('splits a book of 365 chapters in one go', async () => {
    const para = 'Well, Prince, so Genoa and Lucca are now just family estates of the Buonapartes.'
    const body = Array.from(
      { length: 365 },
      (_, i) => `CHAPTER ${i + 1}\n\n${Array.from({ length: 40 }, () => para).join('\n\n')}\n\n`,
    ).join('')
    const { v } = await oneScene(body)
    const before = v.words
    const t0 = performance.now()
    const made = await splitIntoChapters(v, 'S1')
    expect(performance.now() - t0).toBeLessThan(10_000)
    expect(made).toHaveLength(364)
    expect(v.words).toBe(before)
    await v.scan()
    expect(v.words).toBe(before)
    expect(v.manuscript.children[0]!.children.at(-1)!.title).toBe('After')
  })

  it('refuses a scene without chapters, changing nothing', async () => {
    const { v, fs } = await oneScene('Just prose.\n')
    const file = fs.files.get('Manuscript/01 Book/02 Everything.md')!.text
    await expect(splitIntoChapters(v, 'S1')).rejects.toThrow()
    expect(fs.files.get('Manuscript/01 Book/02 Everything.md')!.text).toBe(file)
  })
})
