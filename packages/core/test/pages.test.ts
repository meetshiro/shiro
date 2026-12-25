import { describe, expect, it } from 'vitest'
import {
  addPage,
  bookPages,
  buildBook,
  genreDef,
  MemoryFs,
  moveToBackMatter,
  presetSettings,
  setPageOff,
  Vault,
} from '../src'

// The book's pages before and after the story (pages.ts, docs/write/book-pages.md): a template
// book starts with the pages its kind has, a blank book with none; export prints them in their
// order, made pages from Details and written ones from their files.

async function make(
  genre: string | null,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
) {
  const g = genre ? genreDef(genre)! : null
  return Vault.create(new MemoryFs(), {
    title: 'Salt Marsh',
    book: {
      ...(genre ? { genre } : {}),
      fiction: g?.fiction ?? true,
      shape: genre === 'essays' ? 'collection' : 'book',
      format: g?.format ?? 'prose',
    },
    language,
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
    ...(genre ? { setup: { answers: {} } } : {}),
  })
}

const kinds = (v: Vault, side: 'front' | 'back') =>
  bookPages(v)[side].map((p) => (p.off ? `(${p.kind})` : p.kind))

describe('book pages', () => {
  it('gives a template book the pages of its kind, and a blank book none', async () => {
    const romance = await make('romance')
    expect(kinds(romance, 'front')).toEqual([
      'copyright',
      '(content-note)',
      'dedication',
      '(epigraph)',
      'contents',
    ])
    expect(kinds(romance, 'back')).toEqual([
      'acknowledgements',
      'about',
      'also-by',
      'teaser',
      'newsletter',
    ])
    const fantasy = await make('fantasy', 'fr')
    expect(kinds(fantasy, 'front')).toContain('map')
    expect(fantasy.frontMatter!.children.map((n) => n.title)).toContain('Carte')
    expect(kinds(await make('feature-film'), 'front')).toEqual([])
    expect(kinds(await make('academic'), 'front')).toEqual([
      'abstract',
      'acknowledgements',
      'contents',
    ])
    const blank = await make(null)
    expect(blank.frontMatter).toBeNull()
    expect(blank.backMatter).toBeNull()
  })

  it('keeps written pages out of the book and its day', async () => {
    const v = await make('literary')
    const thanks = bookPages(v).back.find((p) => p.kind === 'acknowledgements')!
    const before = v.words
    await v.saveScene(thanks.node.id, 'Thanks to everyone who read this early and often.')
    expect(v.words).toBe(before)
    expect(v.scenes().some((s) => s.id === thanks.node.id)).toBe(false)
    expect(v.isMatter(thanks.node.id)).toBe(true)
    const days = await v.dayStats()
    expect(Object.values(days).reduce((n, d) => n + d.added, 0)).toBe(0)
  })

  it('keeps the dedication page and Details one text', async () => {
    const v = await make('literary')
    const page = bookPages(v).front.find((p) => p.kind === 'dedication')!
    await v.saveScene(page.node.id, 'For M.')
    expect(v.project.publish).toMatchObject({ dedication: 'For M.' })
    await v.saveProject({ publish: { ...(v.project.publish ?? {}), dedication: 'For N.' } })
    await new Promise((r) => setTimeout(r, 20))
    expect(v.bodyOf(page.node.id).trim()).toBe('For N.')
  })

  it('prints the pages in their order, written ones only once written', async () => {
    const v = await make('literary')
    await v.saveScene(v.scenes()[0]!.id, 'The tide came in.')
    const back = bookPages(v).back
    const thanks = back.find((p) => p.kind === 'acknowledgements')!
    const s = presetSettings('ebook', 'en')
    const publish = { dedication: 'For M.', own: { bio: 'Writes by the sea.' } }
    const order = () =>
      buildBook({ vault: v, settings: s, publish })
        .sections.filter((x) => x.role !== 'body')
        .map((x) => x.page ?? x.kind)
    // Acknowledgements has nothing in it yet: no page for it.
    expect(order()).toEqual(['title', 'copyright', 'dedication', 'toc', 'about'])
    await v.saveScene(thanks.node.id, 'Thanks to the harbour master.')
    expect(order()).toEqual([
      'title',
      'copyright',
      'dedication',
      'toc',
      'acknowledgements',
      'about',
    ])
    // Moved after About: printed after it.
    await v.move(thanks.node.id, v.backMatter!.id, v.backMatter!.children.length)
    expect(order().slice(-2)).toEqual(['about', 'acknowledgements'])
    // Off, or skipped in this edition: left out.
    await setPageOff(v, thanks.node.id, true)
    expect(order()).not.toContain('acknowledgements')
    await setPageOff(v, thanks.node.id, false)
    expect(order()).toContain('acknowledgements')
    const skipping = { ...s, skipPages: [thanks.node.id] }
    expect(
      buildBook({ vault: v, settings: skipping, publish }).sections.map((x) => x.page ?? x.kind),
    ).not.toContain('acknowledgements')
  })

  it('adds a page where it usually goes, and takes a folder of the writer into the back', async () => {
    const v = await make(null)
    await v.saveScene(v.scenes()[0]!.id, 'Body.')
    const thanks = await addPage(v, 'acknowledgements')
    await addPage(v, 'afterword')
    await addPage(v, 'about')
    expect(kinds(v, 'back')).toEqual(['afterword', 'acknowledgements', 'about'])
    expect(v.backMatter!.children[1]!.id).toBe(thanks.id)
    // The same made page twice is one page.
    await addPage(v, 'about')
    expect(kinds(v, 'back')).toEqual(['afterword', 'acknowledgements', 'about'])

    const annexes = await v.createFolder(v.manuscript.id, 'Annexes')
    const sc = await v.createScene(annexes.id, 'Inside her')
    await v.saveScene(sc.id, 'A letter.')
    await moveToBackMatter(v, annexes.id)
    expect(v.outline().chapters.map((c) => c.title)).not.toContain('Annexes')
    const s = presetSettings('ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    const last = book.sections.at(-1)!
    expect(last.title).toBe('Annexes')
    expect(last.role).toBe('back')
  })
})
