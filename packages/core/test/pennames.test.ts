import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import {
  authorOf,
  bookCopy,
  bookPenNameId,
  buildBook,
  cleanPenName,
  cleanPenNames,
  cleanReviewPenName,
  copyIsStale,
  isPenNameId,
  kdpChecklist,
  newPenName,
  penNameId,
  presetSettings,
  readBookPenName,
  sortNameFrom,
  surnameOf,
  toDocx,
  toEpub,
  type PenName,
  type PublishInfo,
} from '../src'
import { penOf, sampleVault } from './fixtures/book'
import { PNG } from './fixtures/images'

const NOW = new Date('2027-03-01T10:00:00Z')
const HASH = 'a'.repeat(64)

function mara(extra: Partial<PenName> = {}): PenName {
  return {
    ...newPenName('Mara Vell'),
    copyrightHolder: 'Vell Books Ltd',
    bio: { en: 'Mara Vell writes by the sea.', fr: 'Mara Vell écrit au bord de la mer.' },
    alsoBy: ['Gull Island', 'A Murder at Low Tide'],
    newsletter: { url: 'https://maravell.com/letters', text: 'A free story when you join.' },
    links: [
      { kind: 'website', url: 'https://www.maravell.com/' },
      { kind: 'bookbub', url: 'https://bookbub.com/authors/mara-vell' },
    ],
    ...extra,
  }
}

describe('the pen name model', () => {
  it('makes ids and names', () => {
    const id = penNameId()
    expect(isPenNameId(id)).toBe(true)
    expect(isPenNameId('pn_short')).toBe(false)
    expect(newPenName('  Mara Vell ')).toMatchObject({ name: 'Mara Vell', rev: 1, links: [] })
  })

  it('works out a sort name and a surname', () => {
    expect(sortNameFrom('Mara Vell')).toBe('Vell, Mara')
    expect(sortNameFrom('M. R. de Clare')).toBe('Clare, M. R. de')
    expect(sortNameFrom('Colette')).toBe('Colette')
    expect(surnameOf('Vell, Mara')).toBe('Vell')
    expect(surnameOf('Colette')).toBe('Colette')
  })

  it('cleans what clients and the server accept', () => {
    const p = cleanPenName({
      id: penNameId(),
      name: '  Mara Vell  ',
      sortName: '',
      bio: { en: ' Hello ', de: ' Hallo ', it: 'no' },
      alsoBy: ['A', 'A', '', 'B', 7],
      newsletter: { url: 'javascript:alert(1)' },
      links: [
        { kind: 'website', url: 'https://maravell.com' },
        { kind: 'myspace', url: 'https://myspace.com/mara' },
        { kind: 'x', url: 'not a url' },
      ],
      photo: { hash: HASH, type: 'image/gif', width: 10, height: 10 },
      rev: 4,
      extra: 'dropped',
    })
    expect(p).toEqual({
      id: p!.id,
      name: 'Mara Vell',
      bio: { en: 'Hello', de: 'Hallo' },
      alsoBy: ['A', 'B'],
      links: [
        { kind: 'website', url: 'https://maravell.com' },
        { kind: 'other', url: 'https://myspace.com/mara' },
      ],
      rev: 4,
    })
    expect(cleanPenName({ id: penNameId(), name: '   ' })).toBeNull()
    expect(cleanPenName({ id: 'nope', name: 'A' })).toBeNull()
    expect(cleanPenName({ id: penNameId(), name: 'x'.repeat(500) })!.name).toHaveLength(120)
    const ok = cleanPenName({
      id: penNameId(),
      name: 'A',
      photo: { hash: HASH, type: 'image/png', width: 600, height: 800 },
    })
    expect(ok!.photo).toEqual({ hash: HASH, type: 'image/png', width: 600, height: 800 })
  })

  it('keeps ids unique and the list bounded', () => {
    const a = mara()
    const list = cleanPenNames([a, a, ...Array.from({ length: 200 }, () => newPenName('B'))])
    expect(list[0]!.id).toBe(a.id)
    expect(list.filter((p) => p.id === a.id)).toHaveLength(1)
    expect(list).toHaveLength(100)
    expect(cleanPenNames('nope')).toEqual([])
  })

  it('gives a book its copy, with the photo in the book', () => {
    const p = mara({ photo: { hash: HASH, type: 'image/png', width: 600, height: 800 } })
    const copy = bookCopy(p)
    expect(copy.photo).toEqual({ ...p.photo, path: 'assets/author.png' })
    expect(readBookPenName(JSON.parse(JSON.stringify(copy)))).toEqual(copy)
    // A photo path outside the author's file is not taken.
    expect(
      readBookPenName({ ...copy, photo: { ...copy.photo, path: 'Manuscript/x.png' } })!.photo,
    ).toBeUndefined()
  })
})

describe('the pen name a review link carries', () => {
  it('keeps what the reader page shows, and nothing else', () => {
    const id = penNameId()
    expect(
      cleanReviewPenName({
        id,
        name: ' Mara Vell ',
        bio: 'By the sea.',
        links: [{ kind: 'website', url: 'https://maravell.com' }, { url: 'ftp://x' }],
        photo: HASH,
        email: 'mara@example.com',
      }),
    ).toEqual({
      id,
      name: 'Mara Vell',
      bio: 'By the sea.',
      links: [{ kind: 'website', url: 'https://maravell.com' }],
      photo: HASH,
    })
    expect(cleanReviewPenName({ id, name: '' })).toBeNull()
    expect(cleanReviewPenName({ id, name: 'A', photo: 'nope' })).toEqual({
      id,
      name: 'A',
      links: [],
    })
  })
})

describe('which pen name a book has', () => {
  it('follows the book, then the series, then the copy', () => {
    const a = mara()
    const b = newPenName('J. K. Ashdown')
    const own: PublishInfo = { penName: bookCopy(a), penNameOwn: true }
    expect(bookPenNameId(own, b.id)).toBe(a.id)
    expect(bookPenNameId({ penName: bookCopy(a) }, b.id)).toBe(b.id)
    expect(bookPenNameId({ penName: bookCopy(a) }, null)).toBe(a.id)
    expect(bookPenNameId({}, null)).toBeNull()
  })

  it('knows when the copy is out of date', () => {
    const a = mara()
    expect(copyIsStale({}, a)).toBe(true)
    expect(copyIsStale({ penName: bookCopy(a) }, a)).toBe(false)
    expect(copyIsStale({ penName: bookCopy(a) }, { ...a, rev: 2 })).toBe(true)
    expect(copyIsStale({ penName: bookCopy(a) }, newPenName('Other'))).toBe(true)
  })
})

describe('who the author is', () => {
  it('takes the pen name, with what the book sets for itself', () => {
    const pub: PublishInfo = { penName: bookCopy(mara()) }
    expect(authorOf(pub, 'en')).toMatchObject({
      name: 'Mara Vell',
      sortName: 'Vell, Mara',
      copyright: 'Vell Books Ltd',
      bio: 'Mara Vell writes by the sea.',
      bioFrom: 'penName',
      alsoBy: ['Gull Island', 'A Murder at Low Tide'],
      newsletterFrom: 'penName',
    })
    expect(authorOf(pub, 'fr').bio).toBe('Mara Vell écrit au bord de la mer.')
    const own = authorOf(
      {
        ...pub,
        own: {
          bio: 'Written for this book.',
          alsoBy: ['Gull Island', 'The Ledger'],
          newsletter: { url: 'https://maravell.com/salt' },
        },
      },
      'en',
    )
    expect(own).toMatchObject({
      bio: 'Written for this book.',
      bioFrom: 'own',
      alsoBy: ['Gull Island', 'A Murder at Low Tide', 'The Ledger'],
      newsletter: { url: 'https://maravell.com/salt' },
      newsletterFrom: 'own',
    })
  })

  it('is no one without a pen name, and has no bio in a language it lacks', () => {
    expect(authorOf({}, 'en')).toMatchObject({ name: '', copyright: '', alsoBy: [], penName: null })
    expect(authorOf({ penName: penOf('Ada Lark') }, 'fr').bio).toBeUndefined()
  })
})

describe('the compiled book', () => {
  it('prints the pen name and the copyright holder', async () => {
    const v = await sampleVault()
    const s = presetSettings('kdp-ebook', 'en')
    const book = buildBook({
      vault: v,
      settings: s,
      publish: { penName: bookCopy(mara()) },
      now: NOW,
    })
    const title = book.sections.find((x) => x.kind === 'title')!
    expect(JSON.stringify(title.blocks)).toContain('Mara Vell')
    const copyright = book.sections.find((x) => x.kind === 'copyright')!
    expect(JSON.stringify(copyright.blocks)).toContain('Copyright © 2027 Vell Books Ltd')
    expect(book.sections.find((x) => x.kind === 'also-by')!.title).toBe('Also by Mara Vell')
    const opf = strFromU8(unzipSync(toEpub(book, s))['OEBPS/content.opf']!)
    expect(opf).toContain('<dc:creator id="author">Mara Vell</dc:creator>')
    expect(opf).toContain('<meta refines="#author" property="file-as">Vell, Mara</meta>')
    expect(opf).toContain('<dc:rights>Copyright © 2027 Vell Books Ltd</dc:rights>')
  })

  it('ends with About the author: photo, bio and links', async () => {
    const v = await sampleVault()
    await v.fs.mkdir('assets')
    await v.fs.writeBytes('assets/author.png', PNG)
    const s = presetSettings('kdp-ebook', 'en')
    const p = mara({ photo: { hash: HASH, type: 'image/png', width: 2, height: 2 } })
    const book = buildBook({ vault: v, settings: s, publish: { penName: bookCopy(p) }, now: NOW })
    const about = book.sections.find((x) => x.kind === 'about')!
    expect(about.blocks[0]).toMatchObject({
      t: 'image',
      src: 'assets/author.png',
      alt: 'Mara Vell',
    })
    expect(JSON.stringify(about.blocks)).toContain('Mara Vell writes by the sea.')
    const links = about.blocks.at(-1) as { t: 'p'; runs: { text: string; href?: string }[] }
    expect(links.runs.map((r) => r.text).join('')).toBe(
      'maravell.com · bookbub.com/authors/mara-vell',
    )
    expect(links.runs[0]!.href).toBe('https://www.maravell.com/')
    const newsletter = book.sections.find((x) => x.kind === 'newsletter')!
    expect(JSON.stringify(newsletter.blocks)).toContain('maravell.com/letters')
    // No bio and no photo: no page.
    const bare = buildBook({
      vault: v,
      settings: s,
      publish: { penName: penOf('Ada Lark') },
      now: NOW,
    })
    expect(bare.sections.some((x) => x.kind === 'about')).toBe(false)
  })

  it('heads a manuscript with the sort name before its comma', async () => {
    const v = await sampleVault()
    const s = presetSettings('manuscript', 'en')
    const p = mara({ name: 'M. R. de Clare', sortName: 'de Clare, M. R.' })
    const files = unzipSync(
      await toDocx(
        buildBook({ vault: v, settings: s, publish: { penName: bookCopy(p) }, now: NOW }),
        s,
      ),
    )
    const header = Object.entries(files).find(([k]) => k.startsWith('word/header'))!
    expect(strFromU8(header[1])).toContain('de Clare / SALT AND SILENCE /')
  })

  it('asks KDP for a pen name', () => {
    const check = (publish: PublishInfo) =>
      kdpChecklist({ title: 'T', language: 'en', publish, toc: true }).find(
        (c) => c.id === 'author',
      )!.state
    expect(check({})).toBe('todo')
    expect(check({ penName: penOf('Ada Lark') })).toBe('ok')
  })
})
