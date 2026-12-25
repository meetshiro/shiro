// What a compiled book must hold: text and structure an export once dropped.
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  bookImagePaths,
  buildBook,
  MemoryFs,
  parseBody,
  presetSettings,
  readBookImages,
  toDocx,
  toEpub,
  toHtml,
  toMarkdown,
  toPlainText,
  toTypst,
  Vault,
} from '../src'

async function vaultWith(body: string, chapter = 'One') {
  const v = await Vault.create(new MemoryFs(), { title: 'Book', type: 'novel', language: 'en' })
  const c = await v.createFolder(v.manuscript.id, chapter)
  const s = await v.createScene(c.id, 'S')
  await v.saveScene(s.id, body)
  return v
}
const textOf = (body: string) =>
  parseBody(body, { noteCount: 0, notes: [] })
    .map((b) => ('runs' in b ? b.runs.map((x) => x.text).join('') : ''))
    .join('|')

describe('the Word export', () => {
  it('writes the items of a list inside a list', async () => {
    const v = await vaultWith('Intro.\n\n- Fruit\n  - Apple\n  - Pear\n- Bread\n')
    const s = presetSettings('manuscript', 'en')
    const xml = strFromU8(
      unzipSync(await toDocx(buildBook({ vault: v, settings: s, publish: {} }), s))[
        'word/document.xml'
      ]!,
    )
    for (const word of ['Fruit', 'Apple', 'Pear', 'Bread']) expect(xml).toContain(word)
  })
})

describe('words in angle brackets', () => {
  it('are printed when they are no HTML', () => {
    expect(textOf('He typed <enter> and waited.')).toBe('He typed <enter> and waited.')
    expect(textOf('<Skill acquired>')).toBe('<Skill acquired>')
    expect(textOf('<<Bonjour>>, dit-elle.')).toBe('<<Bonjour>>, dit-elle.')
  })
  it('HTML still gives its text without its tags', () => {
    expect(textOf('Water is H<sub>2</sub>O, <span lang="fr">vraiment</span>.')).toBe(
      'Water is H2O, vraiment.',
    )
    expect(textOf('<div align="center">\nA centred line.\n</div>')).toBe('A centred line.')
    expect(textOf('Kept. <!-- a note to self --> Kept too.')).toBe('Kept.  Kept too.')
  })
})

describe('a chapter left out of the book', () => {
  it('stays out when another chapter is added before it, and when it is renamed', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'Book', type: 'novel', language: 'en' })
    const a = await v.createFolder(v.manuscript.id, 'Arrival')
    await v.saveScene((await v.createScene(a.id, 'S1')).id, 'Kept text.')
    const b = await v.createFolder(v.manuscript.id, 'Bonus')
    await v.saveScene((await v.createScene(b.id, 'S2')).id, 'Bonus text, not for the book.')
    // Left out as Publish does it: by the chapter's stable id.
    const s = { ...presetSettings('ebook', 'en'), exclude: [await v.folderId(b.id)] }
    const text = (vault: Vault) =>
      JSON.stringify(buildBook({ vault, settings: s, publish: {} }).sections.map((x) => x.blocks))
    expect(text(v)).not.toContain('Bonus text')
    const first = await v.createFolder(v.manuscript.id, 'Prologue', 0)
    await v.saveScene((await v.createScene(first.id, 'S0')).id, 'Before it all.')
    await v.rename(v.manuscript.children[2]!.id, 'Extras')
    const again = await Vault.open(fs)
    expect(again.manuscript.children.map((c) => c.path)).toEqual([
      'Manuscript/01 Prologue',
      'Manuscript/02 Arrival',
      'Manuscript/03 Extras',
    ])
    expect(text(again)).toContain('Kept text.')
    expect(text(again)).not.toContain('Bonus text')
  })

  it('a list saved before, by the chapter’s path, still leaves it out while the path is the same', async () => {
    const v = await Vault.create(new MemoryFs(), { title: 'Book', type: 'novel', language: 'en' })
    const b = await v.createFolder(v.manuscript.id, 'Bonus')
    await v.saveScene((await v.createScene(b.id, 'S2')).id, 'Bonus text, not for the book.')
    const s = { ...presetSettings('ebook', 'en'), exclude: [b.id] }
    const book = buildBook({ vault: v, settings: s, publish: {} })
    expect(JSON.stringify(book.sections.map((x) => x.blocks))).not.toContain('Bonus text')
  })
})

describe('a chapter’s own title', () => {
  const chapter = async (name: string) => {
    const v = await vaultWith('Text.', name)
    const book = buildBook({ vault: v, settings: presetSettings('ebook', 'en'), publish: {} })
    return book.sections.find((x) => x.kind === 'chapter')!
  }

  it('is printed when it is a word made of the letters of roman numerals, or "Part"', async () => {
    for (const name of ['Ici', 'Civil', 'Lili', 'Ill', 'Vic', 'Partie', 'Part', 'Clic'])
      expect((await chapter(name)).title, name).toBe(name)
  })

  it('is still left out when the chapter is only numbered', async () => {
    for (const name of ['Chapter 3', 'Chapitre III', '12', 'IV', 'xl', 'Part 2', 'Chapter'])
      expect((await chapter(name)).title, name).toBeUndefined()
  })
})

describe('the EPUB', () => {
  const PNG = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    ),
    (c) => c.charCodeAt(0),
  )
  it('holds no character that XML forbids, whatever a paste left in the text', async () => {
    // A form feed between pages, a vertical tab for a soft return, a stray byte.
    const v = await vaultWith('Page one.\u000c\n\nA soft\u000breturn and a stray \u0001 byte.')
    const s = presetSettings('ebook', 'en')
    const files = unzipSync(toEpub(buildBook({ vault: v, settings: s, publish: {} }), s))
    const forbidden = (text: string) =>
      [...text].some((c) => c.charCodeAt(0) < 32 && !'\t\n\r'.includes(c))
    for (const [name, data] of Object.entries(files))
      if (/\.(xhtml|opf|ncx)$/.test(name)) expect(forbidden(strFromU8(data)), name).toBe(false)
    expect(
      Object.values(files)
        .map((d) => strFromU8(d))
        .join(''),
    ).toContain('A softreturn and a stray')
  })

  it('has the picture that is inside a letter, a callout or verse', async () => {
    const v = await vaultWith(
      'Text.\n\n> [!letter]\n> Dear Mara,\n>\n> ![Signature](assets/images/a.png)\n\n> [!note]\n> ![Map](assets/images/b.png)\n\nMore.',
    )
    await v.fs.writeBytes('assets/images/a.png', PNG)
    await v.fs.writeBytes('assets/images/b.png', PNG)
    const s = presetSettings('ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    expect(bookImagePaths(book).sort()).toEqual(['assets/images/a.png', 'assets/images/b.png'])
    const files = unzipSync(toEpub(book, s, { images: await readBookImages(book, v.fs) }))
    expect(Object.keys(files).filter((f) => f.startsWith('OEBPS/images/'))).toHaveLength(2)
  })
})

describe('a numbered list that does not start at 1', () => {
  it('keeps its numbers in every format', async () => {
    const v = await vaultWith('Steps one and two are above.\n\n3. Third step\n4. Fourth step\n')
    const s = presetSettings('ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    const epub = unzipSync(toEpub(book, s))
    const pages = Object.entries(epub)
      .filter(([name]) => name.endsWith('.xhtml'))
      .map(([, data]) => strFromU8(data))
      .join('')
    expect(pages).toMatch(/<ol start="3"><li><p[^>]*>Third step/)
    expect(toHtml(book, s)).toContain('<ol start="3">')
    expect(toMarkdown(book, s)).toContain('3. Third step\n4. Fourth step')
    expect(toPlainText(book, s)).toMatch(/3\. Third step\n+4\. Fourth step/)
    expect(toTypst(book, s, 30)).toContain('#enum(start: 3, [')
    const docx = unzipSync(await toDocx(book, presetSettings('manuscript', 'en')))
    const xml = strFromU8(docx['word/document.xml']!)
    expect(xml).toContain('3. ')
    expect(xml).toContain('4. ')
    expect(xml).not.toContain('>1. <')
  })

  it('is written as before when it starts at 1', async () => {
    const v = await vaultWith('1. First\n2. Second\n')
    const s = presetSettings('ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: {} })
    expect(toHtml(book, s)).toContain('<ol><li>')
    expect(toTypst(book, s, 30)).toContain('#enum([')
  })
})

describe('a footnote on one of the book’s own pages', () => {
  const NOTE = 'The sea is the same everywhere.[^1]\n\n[^1]: Logbook, 1952.'
  const page = (files: Record<string, Uint8Array>, name: string) =>
    strFromU8(files[Object.keys(files).find((f) => f.endsWith(`-${name}.xhtml`))!]!)

  it('is printed with the epigraph and the dedication, and its call leads to it', async () => {
    const v = await vaultWith('Text.')
    const s = presetSettings('ebook', 'en')
    const publish = { epigraph: NOTE, dedication: 'For Mara.[^1]\n\n[^1]: Who waited.' }
    const book = buildBook({ vault: v, settings: s, publish })
    expect(book.sections.find((x) => x.kind === 'epigraph')!.notes).toHaveLength(1)
    const files = unzipSync(toEpub(book, s))
    const all = Object.entries(files)
      .filter(([name]) => name.endsWith('.xhtml'))
      .map(([, data]) => strFromU8(data))
      .join('')
    expect(all).toContain('Logbook, 1952.')
    expect(all).toContain('Who waited.')
    for (const name of ['epigraph', 'dedication']) {
      const href = /href="([^"#]*)#(n[\w-]+)"/.exec(page(files, name))
      expect(href, name).not.toBeNull()
      expect(all, name).toContain(`id="${href![2]}"`)
    }
    expect(toPlainText(book, s)).toContain('Logbook, 1952.')
  })

  it('leaves a page without notes as it was', async () => {
    const v = await vaultWith('Text.[^1]\n\n[^1]: A note of the chapter.')
    const s = presetSettings('ebook', 'en')
    const book = buildBook({ vault: v, settings: s, publish: { epigraph: 'No note here.' } })
    expect(book.sections.find((x) => x.kind === 'epigraph')!.notes).toEqual([])
    expect(book.sections.find((x) => x.kind === 'chapter')!.notes).toHaveLength(1)
  })
})
