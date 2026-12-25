import { describe, expect, it } from 'vitest'
import {
  addressFrom,
  addressProblem,
  authorPageFrom,
  authorPageGroups,
  authorPageImages,
  cleanAuthorPage,
  cleanAuthorPageChoices,
  defaultAuthorPageChoices,
  hideByDefault,
  newPenName,
  type AuthorPageSource,
} from '../src'

const H = (c: string) => c.repeat(64)

const mara = {
  ...newPenName('Mara Vell'),
  bio: { en: 'Writes about salt.', fr: 'Écrit sur le sel.' },
  links: [{ kind: 'website' as const, url: 'https://maravell.com' }],
  newsletter: { url: 'https://list.example/mara', text: 'Letters' },
  alsoBy: ['Winter Pilots'],
  photo: { hash: H('a'), type: 'image/jpeg' as const, width: 900, height: 1200 },
}

const books: AuthorPageSource[] = [
  {
    id: 'p3',
    title: 'The Lantern Tide',
    language: 'en',
    series: { name: 'The Salt Road', index: 3 },
  },
  {
    id: 'p1',
    title: 'The Salt Road',
    language: 'en',
    series: { name: 'The Salt Road', index: 1 },
    cover: H('b'),
    stores: { kindle: 'https://amazon.com/dp/1', kobo: 'https://kobo.com/1' },
    description: 'A ferrywoman inherits a debt.',
  },
  { id: 'n1', title: 'Notebook', language: 'en' },
  {
    id: 'p2',
    title: 'The Glass Harbour',
    language: 'en',
    series: { name: 'The Salt Road', index: 2 },
    cover: H('c'),
  },
]

describe('author page addresses', () => {
  it('proposes an address from the name', () => {
    expect(addressFrom('Mara Vell')).toBe('mara-vell')
    expect(addressFrom('Élodie  Brûlé!')).toBe('elodie-brule')
    expect(addressFrom('Jo')).toBe('jo-page')
  })
  it('says why an address is refused', () => {
    expect(addressProblem('mara-vell')).toBeNull()
    expect(addressProblem('ab')).toBe('short')
    expect(addressProblem('Mara')).toBe('chars')
    expect(addressProblem('-mara')).toBe('chars')
    expect(addressProblem('ma--ra')).toBe('chars')
    expect(addressProblem('help')).toBe('reserved')
    expect(addressProblem('a'.repeat(41))).toBe('long')
  })
})

describe('authorPageFrom', () => {
  it('builds the page in series order and leaves hidden books out', () => {
    const choices = {
      ...defaultAuthorPageChoices(mara),
      hidden: hideByDefault(defaultAuthorPageChoices(mara), books),
    }
    expect(choices.hidden).toEqual(['p3', 'n1'])
    const page = authorPageFrom(mara, choices, books)
    expect(page.books.map((b) => b.id)).toEqual(['p1', 'p2'])
    expect(page.photo).toBe(H('a'))
    expect(page.bio.fr).toBe('Écrit sur le sel.')
    expect(authorPageImages(page)).toEqual([H('a'), H('b'), H('c')])
  })
  it('follows the switches', () => {
    const page = authorPageFrom(
      mara,
      {
        ...defaultAuthorPageChoices(mara),
        showBio: false,
        showLinks: false,
        showNewsletter: false,
        showAlsoBy: false,
      },
      books,
    )
    expect(page.bio).toEqual({})
    expect(page.links).toEqual([])
    expect(page.newsletter).toBeUndefined()
    expect(page.alsoBy).toEqual([])
    expect(page.books.map((b) => b.id)).toEqual(['p1', 'p2', 'p3', 'n1'])
  })
  it('groups series books, then the rest', () => {
    const page = authorPageFrom(mara, defaultAuthorPageChoices(mara), books)
    expect(authorPageGroups(page.books).map((g) => [g.series, g.books.length])).toEqual([
      ['The Salt Road', 3],
      [null, 1],
    ])
  })
})

describe('cleanAuthorPage', () => {
  it('keeps what the page shows and drops the rest', () => {
    const r = cleanAuthorPage({
      ...authorPageFrom(mara, defaultAuthorPageChoices(mara), books),
      secret: 'x',
      books: [
        {
          id: 'p1',
          title: ' The Salt Road ',
          stores: { kindle: 'javascript:alert(1)', kobo: 'https://kobo.com/1' },
          cover: 'nope',
        },
      ],
    })
    if (!('page' in r)) throw new Error('refused')
    expect(r.page.books).toEqual([
      { id: 'p1', title: 'The Salt Road', language: 'en', stores: { kobo: 'https://kobo.com/1' } },
    ])
    expect('secret' in r.page).toBe(false)
  })
  it('refuses a bad address or a missing name', () => {
    expect(cleanAuthorPage({ address: 'x', name: 'Mara' })).toEqual({ problem: 'address' })
    expect(cleanAuthorPage({ address: 'mara-vell', name: ' ' })).toEqual({ problem: 'name' })
  })
  it('reads stored choices back, with defaults', () => {
    expect(cleanAuthorPageChoices({ address: 'Bad Address', theme: 'neon' }, mara)).toMatchObject({
      address: 'mara-vell',
      theme: 'paper',
      showBio: true,
    })
  })
})
