import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  buildBook,
  chapterLabel,
  chapterOpening,
  cleanSource,
  marginsFor,
  numberWord,
  parseBody,
  partLabel,
  plain,
  presetSettings,
  printSettings,
  estimatePages,
  roman,
  kdpChecklist,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  uuidFrom,
  validIsbn,
  withSaved,
  type Block,
} from '../src'
import { penOf, sampleVault } from './fixtures/book'

const NOW = new Date('2027-03-01T10:00:00Z')

describe('compile markdown', () => {
  it('drops private notes and CriticMarkup deletions, keeps insertions', () => {
    expect(
      cleanSource('a%%x%%b {--c--}{++d++} {~~e~>f~~} {==g==}{>>h<<} [[Mara Vey|Mara]] [[Joss]]'),
    ).toBe('ab d f g Mara Joss')
  })

  it('numbers footnotes in reading order and keeps marks', () => {
    const ctx = { noteCount: 2, notes: [] }
    const blocks = parseBody(
      'One[^a] *two* <u>three</u>[^b]\n\n[^a]: First.\n[^b]: Second, *italic*.',
      ctx,
    )
    const p = blocks[0] as Extract<Block, { t: 'p' }>
    expect(p.runs.filter((r) => r.note).map((r) => r.note)).toEqual([3, 4])
    expect(p.runs.find((r) => r.em)?.text).toBe('two')
    expect(p.runs.find((r) => r.u)?.text).toBe('three')
    expect(ctx.notes.map((n: { runs: { text: string }[] }) => plain(n.runs as never))).toEqual([
      'First.',
      'Second, italic.',
    ])
  })

  it('reads scene breaks in their usual forms', () => {
    for (const b of ['***', '* * *', '#', '⁂'])
      expect(parseBody(`a\n\n${b}\n\nc`, { noteCount: 0, notes: [] }).map((x) => x.t)).toEqual([
        'p',
        'break',
        'p',
      ])
  })
})

describe('numbers', () => {
  it('writes chapter and part labels in English and French', () => {
    expect(chapterLabel(1, 'word', 'en')).toBe('Chapter One')
    expect(chapterLabel(21, 'word', 'en')).toBe('Chapter Twenty-One')
    expect(chapterLabel(1, 'word', 'fr')).toBe('Chapitre premier')
    expect(chapterLabel(71, 'word', 'fr')).toBe('Chapitre soixante et onze')
    expect(chapterLabel(4, 'roman', 'en')).toBe('IV')
    expect(partLabel(2, 'word', 'fr')).toBe('Deuxième partie')
    expect(partLabel(1, 'word', 'en')).toBe('Part One')
    expect(chapterLabel(21, 'word', 'de')).toBe('Kapitel einundzwanzig')
    expect(chapterLabel(21, 'word', 'es')).toBe('Capítulo veintiuno')
    expect(chapterLabel(3, 'number', 'de')).toBe('Kapitel 3')
    expect(partLabel(3, 'word', 'de')).toBe('Dritter Teil')
    expect(partLabel(2, 'word', 'es')).toBe('Segunda parte')
    expect(partLabel(2, 'roman', 'es')).toBe('Parte II')
    expect(numberWord(80, 'fr')).toBe('quatre-vingts')
    expect(numberWord(92, 'fr')).toBe('quatre-vingt-douze')
    expect(roman(1987)).toBe('MCMLXXXVII')
  })
})

describe('book', () => {
  it('builds parts and chapters in binder order, leaving out excluded scenes', async () => {
    const v = await sampleVault()
    const s = presetSettings('kdp-paperback', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    const body = book.sections.filter((x) => x.role === 'body')
    expect(body.map((x) => [x.kind, x.label, x.title])).toEqual([
      ['part', 'Part One', 'Arrival'],
      ['chapter', 'Chapter One', 'The Harbour'],
      ['chapter', 'Chapter Two', undefined],
      ['part', 'Part Two', 'Departure'],
      ['chapter', 'Chapter Three', 'Open Water'],
    ])
    const text = JSON.stringify(book)
    expect(text).not.toContain('left out')
    expect(text).not.toContain('check tide')
    expect(text).not.toContain('too slow')
    expect(text).toContain('Nobody came for her.')
    expect(body[1]!.notes).toHaveLength(1)
    // Scenes are joined by a break; the first paragraph after a break has no indent.
    const kinds = body[1]!.blocks.map((b) => b.t)
    expect(kinds.filter((k) => k === 'break')).toHaveLength(2)
    const afterBreak = body[1]!.blocks[kinds.indexOf('break') + 1] as Extract<Block, { t: 'p' }>
    expect(afterBreak.first).toBe(true)
    expect(book.sections[0]!.kind).toBe('title')
    expect(book.sections.map((x) => x.kind)).toContain('copyright')
  })

  it('follows French conventions: numbered chapters and contents at the end', async () => {
    const v = await sampleVault('fr')
    const book = buildBook({
      vault: v,
      settings: presetSettings('print-6x9', 'fr'),
      publish: { penName: penOf('Ada Lark'), isbn: '978-0-306-40615-7' },
      now: NOW,
    })
    expect(book.sections.find((x) => x.kind === 'chapter')!.label).toBe('Chapitre 1')
    expect(book.sections[book.sections.length - 1]!.kind).toBe('toc')
    const copyright = JSON.stringify(book.sections.find((x) => x.kind === 'copyright'))
    expect(copyright).toContain('ISBN : 978-0-306-40615-7')
  })

  it('leaves out excluded folders and adds the AI disclosure when chosen', async () => {
    const v = await sampleVault()
    const s = presetSettings('kdp-ebook', 'en')
    s.exclude = [v.manuscript.children[1]!.id]
    s.aiDisclosure = true
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('A'), aiUse: 'assisted' },
      now: NOW,
    })
    expect(book.sections.filter((x) => x.kind === 'part')).toHaveLength(1)
    expect(JSON.stringify(book)).toContain('AI tools for feedback')
  })

  it('spaces the French AI disclosure as France does, or as Quebec does', async () => {
    const disclosure = async (spelling: 'fr-FR' | 'fr-CA') => {
      const v = await sampleVault('fr')
      await v.saveProject({ spelling })
      const s = presetSettings('kdp-ebook', 'fr')
      s.aiDisclosure = true
      const book = buildBook({
        vault: v,
        settings: s,
        publish: { penName: penOf('A'), aiUse: 'assisted' },
        now: NOW,
      })
      return JSON.stringify(book.sections.find((x) => x.kind === 'copyright'))
    }
    expect(await disclosure('fr-FR')).toContain('la correction ; le texte')
    expect(await disclosure('fr-CA')).toContain('la correction; le texte')
  })

  it('merges saved changes over a preset', () => {
    const s = withSaved(presetSettings('kdp-paperback', 'en'), {
      trim: '6x9',
      front: { toc: false },
      bogus: 1,
    })
    expect(s.trim).toBe('6x9')
    expect(s.front.toc).toBe(false)
    expect(s.front.title).toBe(true)
    expect('bogus' in s).toBe(false)
  })

  it('splits a chapter opening for drop caps and small capitals', () => {
    const o = chapterOpening([{ text: '“You’re late,” Joss said to her.' }], 3)
    expect(o.initial).toBe('“Y')
    expect(plain(o.lead)).toBe('ou’re late,” Joss')
    expect(plain(o.rest)).toBe(' said to her.')
  })
})

describe('identifiers', () => {
  it('checks ISBNs and makes stable UUIDs', () => {
    expect(validIsbn('978-0-306-40615-7')).toBe(true)
    expect(validIsbn('978-0-306-40615-6')).toBe(false)
    expect(validIsbn('0-306-40615-2')).toBe(true)
    expect(uuidFrom('abc')).toBe(uuidFrom('abc'))
    expect(uuidFrom('abc')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
  })
})

describe('print margins', () => {
  it('never goes below KDP minimums', () => {
    for (const pages of [24, 151, 301, 501, 701, 828]) {
      const m = marginsFor('5.5x8.5', pages, false)
      const gutter =
        pages <= 150
          ? 0.375
          : pages <= 300
            ? 0.5
            : pages <= 500
              ? 0.625
              : pages <= 700
                ? 0.75
                : 0.875
      expect(m.inside).toBeGreaterThanOrEqual(gutter)
      expect(m.outside).toBeGreaterThanOrEqual(0.25)
      expect(m.top).toBeGreaterThanOrEqual(0.25)
    }
    expect(marginsFor('6x9', 100, true).outside).toBeGreaterThanOrEqual(0.375)
  })
})

describe('epub', () => {
  it('writes a valid package: stored mimetype first, nav, NCX and one file per section', async () => {
    const v = await sampleVault()
    const s = presetSettings('kdp-ebook', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark'), ebookIsbn: '9780306406157' },
      now: NOW,
    })
    const bytes = toEpub(book, s)
    // "mimetype" is the first entry, stored: its content sits at byte 38.
    expect(strFromU8(bytes.slice(30, 38))).toBe('mimetype')
    expect(strFromU8(bytes.slice(38, 58))).toBe('application/epub+zip')
    const files = unzipSync(bytes)
    expect(Object.keys(files)).toContain('OEBPS/nav.xhtml')
    expect(Object.keys(files)).toContain('OEBPS/toc.ncx')
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('urn:isbn:9780306406157')
    expect(opf).toContain('<dc:language>en-US</dc:language>')
    const ch = Object.entries(files).find(([k]) => k.includes('chapter'))!
    const html = strFromU8(ch[1])
    expect(html).toContain('epub:type="chapter"')
    expect(html).toContain('role="doc-noteref"')
    expect(html).toContain('<span class="sc">')
  })

  it('carries the precise language tag of a British project', async () => {
    const v = await sampleVault()
    await v.saveProject({ spelling: 'en-GB' })
    const s = presetSettings('kdp-ebook', 'en')
    const files = unzipSync(toEpub(buildBook({ vault: v, settings: s, publish: {}, now: NOW }), s))
    const opf = strFromU8(files['OEBPS/content.opf']!)
    expect(opf).toContain('<dc:language>en-GB</dc:language>')
    expect(opf).toContain('xml:lang="en-GB"')
    const ch = Object.entries(files).find(([k]) => k.includes('chapter'))!
    expect(strFromU8(ch[1])).toContain('lang="en-GB" xml:lang="en-GB"')
    expect(strFromU8(files['OEBPS/toc.ncx']!)).toContain('xml:lang="en-GB"')
  })
})

describe('language tags in every output', () => {
  it('names the language and region in Word, Typst and HTML', async () => {
    const v = await sampleVault()
    const s = presetSettings('manuscript', 'en')
    const build = () => buildBook({ vault: v, settings: s, publish: {}, now: NOW })
    const styles = async () => strFromU8(unzipSync(await toDocx(build(), s))['word/styles.xml']!)
    expect(await styles()).toContain('<w:lang w:val="en-US"/>')
    await v.saveProject({ spelling: 'en-AU' })
    expect(await styles()).toContain('<w:lang w:val="en-AU"/>')
    expect(toTypst(build(), presetSettings('kdp-paperback', 'en'), 30)).toContain(
      'lang: "en", region: "AU",',
    )
    expect(toHtml(build(), presetSettings('markdown', 'en'))).toContain('<html lang="en-AU">')
  })
})

describe('word and text outputs', () => {
  it('writes suggestions as tracked changes and notes as comments, for an editor in Word', async () => {
    const v = await sampleVault()
    const scene = v.scenes()[0]!
    await v.saveScene(
      scene.id,
      'She {++quietly ++}left {--early--}. {==Here==}{>>Why here?<<} it {~~rained~>poured~~}.',
    )
    const s = { ...presetSettings('manuscript', 'en'), format: 'docx' as const, trackChanges: true }
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    const files = unzipSync(await toDocx(book, s))
    const doc = strFromU8(files['word/document.xml']!)
    expect(doc).toContain('<w:ins')
    expect(doc).toContain('<w:del ')
    expect(doc).toContain('w:delText')
    expect(doc).toContain('w:commentRangeStart')
    expect(strFromU8(files['word/comments.xml']!)).toContain('Why here?')
    // Without the setting, the suggestions are taken as they would read.
    const plain = { ...s, trackChanges: false }
    const flat = strFromU8(
      unzipSync(
        await toDocx(buildBook({ vault: v, settings: plain, publish: {}, now: NOW }), plain),
      )['word/document.xml']!,
    )
    expect(flat).not.toContain('<w:ins')
    expect(flat).toContain('quietly')
  })

  it('writes a standard manuscript with a word count, running head and real footnotes', async () => {
    const v = await sampleVault()
    const s = presetSettings('manuscript', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    const files = unzipSync(await toDocx(book, s))
    const doc = strFromU8(files['word/document.xml']!)
    expect(strFromU8(files['word/styles.xml']!)).toContain('Times New Roman')
    expect(doc).toContain('SALT AND SILENCE')
    expect(doc).toMatch(/about \d[\d,]* words/)
    expect(doc).toContain('w:footnoteReference')
    expect(strFromU8(files['word/footnotes.xml']!)).toContain('ran twice a day')
    const header = Object.entries(files).find(
      ([k, f]) => k.startsWith('word/header') && strFromU8(f).includes('Lark'),
    )
    expect(header).toBeTruthy()
    // Italics are underlined in manuscript format.
    expect(doc).toMatch(/<w:u [^>]*\/>(?:(?!<\/w:r>).)*ferry/s)
  })

  it('writes Markdown with footnotes and plain text without markup', async () => {
    const v = await sampleVault()
    const s = presetSettings('markdown', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    const md = toMarkdown(book, s)
    expect(md).toContain('# Salt and Silence')
    expect(md).toContain('## Chapter One: The Harbour')
    expect(md).toContain('*ferry*')
    expect(md).toMatch(/\[\^1\]: The Port Laurent ferry/)
    const txt = toPlainText(book, s)
    expect(txt).not.toContain('*ferry*')
    expect(txt).toContain('CHAPTER ONE: THE HARBOUR')
    const html = toHtml(book, s)
    expect(html).toContain('<html lang="en-US">')
    expect(html).toContain('<em>ferry</em>')
  })
})

describe('KDP checklist', () => {
  it('lists what KDP asks for and what is missing', () => {
    const list = kdpChecklist({
      title: 'Salt and Silence',
      language: 'en',
      publish: {
        penName: penOf('Ada Lark'),
        cover: 'cover.jpg',
        keywords: ['sea'],
        aiUse: 'none',
        isbn: '978-0-306-40615-6',
      },
      cover: { width: 1600, height: 2560 },
      toc: true,
      series: { name: 'The Tide Keepers', books: [] },
      print: { trim: '5.5x8.5', pages: 12, binding: 'paperback' },
    })
    const state = Object.fromEntries(list.map((c) => [c.id, c.state]))
    expect(state).toMatchObject({
      title: 'ok',
      author: 'ok',
      description: 'todo',
      cover: 'ok',
      coverSize: 'ok',
      series: 'todo',
      isbn: 'todo',
      ai: 'ok',
      trim: 'ok',
      pages: 'todo',
    })
    expect(list.find((c) => c.id === 'toc')).toBeUndefined()
  })

  it('follows KDP’s form, Details then Content, for each format', () => {
    const base = {
      title: 'Salt and Silence',
      language: 'en' as const,
      publish: { description: 'x'.repeat(4001), ebookIsbn: '', isbn: '978-0-306-40615-7' },
      toc: true,
      markers: 0,
    }
    const ebook = kdpChecklist(base)
    expect(ebook.map((c) => [c.id, c.page])).toEqual([
      ['language', 'details'],
      ['title', 'details'],
      ['author', 'details'],
      ['description', 'details'],
      ['keywords', 'details'],
      ['toc', 'content'],
      ['markers', 'content'],
      ['cover', 'content'],
      ['ai', 'content'],
      ['isbn', 'content'],
    ])
    const state = (l: typeof ebook) => Object.fromEntries(l.map((c) => [c.id, c.state]))
    // Too long for KDP's box; the ebook has no ISBN of its own, which Kindle doesn't need.
    expect(state(ebook)).toMatchObject({ description: 'todo', isbn: 'optional' })
    expect(ebook.find((c) => c.id === 'description')!.vars).toMatchObject({
      count: 4001,
      hint: 'descriptionLong',
    })
    // Print: no contents page to check, the print ISBN, and a page count not yet measured.
    const paper = kdpChecklist({
      ...base,
      print: { trim: '5.5x8.5', pages: null, binding: 'paperback' },
    })
    expect(paper.map((c) => c.id)).not.toContain('toc')
    expect(state(paper)).toMatchObject({ trim: 'ok', pages: 'todo' })
    expect(paper.find((c) => c.id === 'pages')!.vars).toMatchObject({ hint: 'pagesTodo' })
    expect(paper.find((c) => c.id === 'isbn')!.vars).toMatchObject({ hint: 'isbn' })
  })
})

describe('print settings for the page estimate', () => {
  it('follows the print preset chosen in Publish, with its changes', async () => {
    const v = await sampleVault()
    await v.saveProject({ publish: { preset: 'print-6x9' } })
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write('.shiro/compile/print-6x9.json', JSON.stringify({ trim: '6.14x9.21' }))
    const s = await printSettings(v)
    expect(s.preset).toBe('print-6x9')
    expect(s.trim).toBe('6.14x9.21')
    expect(s.fontSize).toBe(11.5)
  })

  it('falls back to the KDP paperback, with its changes, when the choice does not print', async () => {
    const v = await sampleVault()
    expect((await printSettings(v)).preset).toBe('kdp-paperback')
    await v.saveProject({ publish: { preset: 'kdp-ebook' } })
    await v.fs.mkdir('.shiro/compile')
    await v.fs.write('.shiro/compile/kdp-paperback.json', JSON.stringify({ trim: '5x8' }))
    const s = await printSettings(v)
    expect(s.preset).toBe('kdp-paperback')
    expect(s.trim).toBe('5x8')
  })

  it('counts more pages on a smaller trim and in large print', () => {
    const words = 80000
    const small = estimatePages(words, presetSettings('kdp-paperback', 'en'))
    const big = estimatePages(words, presetSettings('print-6x9', 'en'))
    const large = estimatePages(words, presetSettings('large-print', 'en'))
    expect(small).toBeGreaterThan(big)
    expect(large).toBeGreaterThan(big)
  })
})
