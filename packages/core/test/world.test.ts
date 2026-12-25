import { describe, expect, it } from 'vitest'
import {
  appearances,
  citationText,
  claimStatus,
  coverImage,
  factAt,
  findMentions,
  listTrash,
  makeKey,
  MemoryFs,
  mentionMatcher,
  numberNotes,
  parseBibtex,
  parseCitations,
  parseDoi,
  parseIsbn,
  parseRis,
  lookupDoi,
  lookupIsbn,
  renameInText,
  renderInText,
  renderNote,
  renderReference,
  setFactAt,
  World,
  type CslItem,
} from '../src'

const ekirch: CslItem = {
  type: 'book',
  author: [{ family: 'Ekirch', given: 'A. Roger' }],
  title: 'At Day’s Close: Night in Times Past',
  publisher: 'W. W. Norton',
  'publisher-place': 'New York',
  issued: { 'date-parts': [[2005]] },
}
const lookup = (k: string) => (k === 'ekirch2005' ? ekirch : undefined)

describe('World entries', () => {
  it('takes a field’s AI dot off once it changes, and keeps the others', async () => {
    const w = await World.open(new MemoryFs(), 'World')
    const e = await w.create('character', 'Per', {
      role: 'Harbourmaster',
      want: 'Quiet',
      ai_filled: ['role', 'want', 'body'],
    })
    // The same value again leaves it Shiro's.
    let next = await w.update(e.id, { role: 'Harbourmaster' })
    expect(next.data.ai_filled).toEqual(['role', 'want', 'body'])
    next = await w.update(e.id, { role: 'Retired harbourmaster' })
    expect(next.data.ai_filled).toEqual(['want', 'body'])
    next = await w.update(e.id, {}, 'He knew Yann.')
    expect(next.data.ai_filled).toEqual(['want'])
    next = await w.update(e.id, { want: 'To be left alone' })
    expect(next.data.ai_filled).toBeUndefined()
    // Shiro writing says itself what it filled.
    next = await w.update(e.id, { want: 'Peace', ai_filled: ['want'] })
    expect(next.data.ai_filled).toEqual(['want'])
  })
  it('creates, reads, updates and renames entries as Markdown files', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const mara = await w.create('character', 'Mara Vey', { aliases: ['Mara'], age: 29 })
    expect(mara.path).toBe('World/Characters/Mara Vey.md')
    expect(await fs.read(mara.path)).toMatch(/type: character\naliases:\n {2}- Mara\nage: 29/)
    await w.update(mara.id, { appearance: 'Grey eyes' }, 'Never says sorry.')
    const again = await World.open(fs, 'World')
    const e = again.find('mara')!
    expect(e.data.appearance).toBe('Grey eyes')
    expect(e.body).toBe('Never says sorry.\n')
    const renamed = await again.rename(e.id, 'Mara Tamberlane')
    expect(renamed.path).toBe('World/Characters/Mara Tamberlane.md')
    expect(await fs.exists('World/Characters/Mara Vey.md')).toBe(false)
    expect(again.list('character').map((x) => x.name)).toEqual(['Mara Tamberlane'])
  })

  it('reads outside files, keeps the style sheet and accepts names in the spellchecker', async () => {
    const fs = new MemoryFs({
      'World/Places/Port Laurent.md': '---\naliases: [the Port]\n---\nA harbour town.\n',
      'World/Characters/Joss.md': 'No front matter.\n',
    })
    const w = await World.open(fs, 'World')
    expect(w.list().map((e) => [e.kind, e.name])).toEqual([
      ['character', 'Joss'],
      ['place', 'Port Laurent'],
    ])
    await w.saveStyle([{ word: 'Saltway', kind: 'invented' }])
    expect((await World.open(fs, 'World')).style).toEqual([{ word: 'Saltway', kind: 'invented' }])
    expect(w.knownWords()).toEqual(expect.arrayContaining(['Joss', 'Port', 'Laurent', 'Saltway']))
  })

  it('stores media beside entries and on boards', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const e = await w.create('character', 'Mara')
    const withImage = await w.addMedia(e.id, 'Portrait.webp', new Uint8Array([1, 2, 3]))
    expect(withImage.media).toEqual(['World/Characters/assets/Portrait.webp'])
    expect(await fs.readBytes(withImage.media[0]!)).toEqual(new Uint8Array([1, 2, 3]))
    const board = await w.createBoard('Port Laurent mood', ['Port Laurent'])
    const next = await w.addToBoard(board.id, 'Storm.mp4', new Uint8Array([9]))
    expect(next.items[0]).toMatchObject({ caption: 'Storm', type: 'video' })
    const re = await World.open(fs, 'World')
    expect(re.boards[0]).toMatchObject({ name: 'Port Laurent mood', links: ['Port Laurent'] })
  })
})

describe('shelves', () => {
  it('reads entries on shelves at any depth, with the kind from the folder under the root', async () => {
    const fs = new MemoryFs({
      'World/Characters/House Vey/Mara Vey.md': '---\nid: m1\n---\n',
      'World/Characters/House Vey/Cadets/Tom.md': 'No front matter.\n',
      'World/Characters/Joss.md': 'No front matter.\n',
      'World/Characters/assets/Portrait.md': 'Not an entry.\n',
      'World/Characters/.hidden/Ghost.md': 'Not an entry.\n',
      'World/Factions/The Tide.md': 'Their own kind.\n',
    })
    await fs.mkdir('World/Places/Northmarch')
    const w = await World.open(fs, 'World')
    expect(w.list().map((e) => [e.name, e.kind, e.folder, e.shelf])).toEqual([
      ['Joss', 'character', 'Characters', ''],
      ['Mara Vey', 'character', 'Characters', 'House Vey'],
      ['The Tide', 'custom', 'Factions', ''],
      ['Tom', 'character', 'Characters', 'House Vey/Cadets'],
    ])
    expect(w.shelves('Characters')).toEqual(['House Vey', 'House Vey/Cadets'])
    expect(w.shelves('Places')).toEqual(['Northmarch'])
    expect(w.folders()).toEqual(['Characters', 'Factions', 'Places'])
    // An update keeps the entry on its shelf and its kind.
    const mara = await w.update('m1', { age: 29 })
    expect(mara).toMatchObject({ kind: 'character', shelf: 'House Vey' })
  })

  it('creates on a shelf, moves between shelves and kinds, and keeps ids', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const shelf = await w.createShelf('Characters', 'House Vey')
    expect(shelf).toBe('House Vey')
    expect(await w.createShelf('Characters', 'Cadets', shelf)).toBe('House Vey/Cadets')
    const mara = await w.create('character', 'Mara Vey', {}, { shelf })
    expect(mara.path).toBe('World/Characters/House Vey/Mara Vey.md')
    const out = await w.move(mara.id, '')
    expect(out).toMatchObject({ id: mara.id, path: 'World/Characters/Mara Vey.md', shelf: '' })
    const place = await w.move(mara.id, 'Ruins', 'Places')
    expect(place).toMatchObject({ id: mara.id, kind: 'place', folder: 'Places', shelf: 'Ruins' })
    const folder = await w.createFolder('Factions')
    const tide = await w.create('custom', 'The Tide', {}, { folder })
    expect(tide.path).toBe('World/Factions/The Tide.md')
    const re = await World.open(fs, 'World')
    expect(re.get(mara.id)).toMatchObject({ kind: 'place', shelf: 'Ruins' })
    expect(re.shelves('Characters')).toEqual(['House Vey', 'House Vey/Cadets'])
  })

  it('makes an entry from a dropped text or Markdown file', async () => {
    const w = await World.open(new MemoryFs(), 'World')
    const plain = await w.importText('lore', 'The Salt Tithe.txt', 'Paid in spring.\r\n')
    expect(plain).toMatchObject({ name: 'The Salt Tithe', kind: 'lore', body: 'Paid in spring.\n' })
    const md = await w.importText(
      'character',
      'mara.md',
      '---\nid: theirs\ntype: place\nname: Mara Vey\nage: 29\n---\nNever says sorry.\n',
      { shelf: 'House Vey' },
    )
    expect(md).toMatchObject({ name: 'Mara Vey', kind: 'character', shelf: 'House Vey' })
    expect(md.id).not.toBe('theirs')
    expect(md.data.age).toBe(29)
    expect(md.body).toBe('Never says sorry.\n')
  })

  it('renames a shelf and removes one without losing its entries', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const a = await w.create('character', 'Mara', {}, { shelf: 'Vey' })
    const b = await w.create('character', 'Tom', {}, { shelf: 'Vey/Cadets' })
    expect(await w.renameShelf('Characters', 'Vey', 'House Vey')).toBe('House Vey')
    expect(w.get(a.id)?.shelf).toBe('House Vey')
    expect(w.get(b.id)?.shelf).toBe('House Vey/Cadets')
    await w.removeShelf('Characters', 'House Vey')
    expect(w.get(a.id)?.shelf).toBe('')
    expect(w.get(b.id)?.shelf).toBe('Cadets')
    expect(w.shelves('Characters')).toEqual(['Cadets'])
    expect(await fs.exists('World/Characters/House Vey')).toBe(false)
  })

  it('keeps a removed shelf that still holds a file deep inside', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    await w.create('character', 'Mara', {}, { shelf: 'Vey' })
    await fs.mkdir('World/Characters/Vey/Old/assets')
    await fs.writeBytes('World/Characters/Vey/Old/assets/map.png', new Uint8Array([1]))
    await w.removeShelf('Characters', 'Vey')
    expect(await fs.exists('World/Characters/Vey/Old/assets/map.png')).toBe(true)
  })
})

describe('facts as of a book', () => {
  it('shows the value at a book, what it was before, and hides later books', () => {
    const age = { 1: 27, 2: 29, 3: 30 }
    expect(factAt(age, 2)).toEqual({
      value: 29,
      since: 2,
      before: { book: 1, value: 27 },
      changesLater: true,
    })
    expect(factAt(age, 1)).toMatchObject({ value: 27, changesLater: true })
    expect(factAt({ 2: 'Captain' }, 1)).toMatchObject({ value: null })
    expect(factAt('Grey eyes', 2)).toEqual({ value: 'Grey eyes', changesLater: false })
  })

  it('turns a plain value into a per-book map when a later book changes it', () => {
    expect(setFactAt(27, 29, 2)).toEqual({ 1: 27, 2: 29 })
    expect(setFactAt({ 1: 27, 2: 29 }, 30, 3)).toEqual({ 1: 27, 2: 29, 3: 30 })
    expect(setFactAt(27, 28, null)).toBe(28)
    expect(setFactAt(undefined, 'x', 2)).toBe('x')
  })
})

describe('mentions', () => {
  const m = mentionMatcher([
    { id: 'm', name: 'Mara Vey', aliases: ['Mara'] },
    { id: 'j', name: 'Joss Tamberlane', aliases: ['Joss'] },
    { id: 'p', name: 'Port Laurent', aliases: [] },
  ])

  it('finds whole names and aliases, longest first', () => {
    const text = 'Mara Vey saw Joss at Port Laurent. Mara’s coat. Marathon. [[Joss]]'
    expect(findMentions(text, m).map((x) => [x.id, x.text])).toEqual([
      ['m', 'Mara Vey'],
      ['j', 'Joss'],
      ['p', 'Port Laurent'],
      ['m', 'Mara'],
      ['j', 'Joss'],
    ])
  })

  it('lists appearances per entry', () => {
    const a = appearances(
      [
        { id: 's1', body: 'Mara alone.' },
        { id: 's2', body: 'Joss and Mara.' },
      ],
      m,
    )
    expect(a.get('m')).toEqual(['s1', 's2'])
    expect(a.get('j')).toEqual(['s2'])
  })

  it('renames words and wikilinks', () => {
    expect(renameInText('Mara saw [[Mara|her]] and [[Mara]]. Marable.', 'Mara', 'Maren')).toEqual({
      body: 'Maren saw [[Maren|her]] and [[Maren]]. Marable.',
      count: 3,
    })
  })
})

describe('citations', () => {
  it('parses Pandoc citations with locators, prefixes and suffixes', () => {
    const c = parseCitations('As shown [see @ekirch2005, p. 301, for a critique; -@smith04].')
    expect(c).toHaveLength(1)
    expect(c[0]!.items).toEqual([
      {
        key: 'ekirch2005',
        prefix: 'see',
        locator: 'p. 301',
        suffix: 'for a critique',
        suppressAuthor: false,
      },
      { key: 'smith04', prefix: '', locator: '', suffix: '', suppressAuthor: true },
    ])
    expect(citationText(c[0]!.items)).toBe('[see @ekirch2005, p. 301, for a critique; -@smith04]')
    expect(parseCitations('mail me at a@b.com [not a cite]')).toEqual([])
  })

  it('renders in-text citations in each author-date style', () => {
    const [c] = parseCitations('[@ekirch2005, p. 301]')
    expect(renderInText(c!, 'chicago-author-date', lookup)).toBe('(Ekirch 2005, 301)')
    expect(renderInText(c!, 'apa', lookup)).toBe('(Ekirch, 2005, p. 301)')
    expect(renderInText(c!, 'harvard', lookup)).toBe('(Ekirch, 2005, p. 301)')
    expect(renderInText(c!, 'mla', lookup)).toBe('(Ekirch 301)')
  })

  it('renders notes with full form, short form and Ibid.', () => {
    const [c] = parseCitations('[@ekirch2005, p. 301]')
    const seen = new Set<string>()
    expect(renderNote(c!, lookup, seen, null)).toBe(
      'A. Roger Ekirch, *At Day’s Close: Night in Times Past* (New York: W. W. Norton, 2005), 301.',
    )
    expect(renderNote(c!, lookup, seen, 'ekirch2005')).toBe('Ibid., 301.')
    expect(renderNote(c!, lookup, seen, 'other')).toBe('Ekirch, *At Day’s Close*, 301.')
  })

  it('renders bibliography entries', () => {
    expect(renderReference(ekirch, 'chicago-notes')).toBe(
      'Ekirch, A. Roger. *At Day’s Close: Night in Times Past.* New York: W. W. Norton, 2005.',
    )
    expect(renderReference(ekirch, 'apa')).toBe(
      'Ekirch, A. R. (2005). *At Day’s Close: Night in Times Past.* W. W. Norton.',
    )
    expect(renderReference(ekirch, 'mla')).toBe(
      'Ekirch, A. Roger. *At Day’s Close: Night in Times Past.* W. W. Norton, 2005.',
    )
  })

  it('numbers notes per chapter or per book', () => {
    const chapters = [[{ id: 'a', body: '[@x] and [@y]' }], [{ id: 'b', body: '[@z]' }]]
    expect([...numberNotes(chapters)]).toEqual([
      ['a', [1, 2]],
      ['b', [1]],
    ])
    expect(numberNotes(chapters, true).get('b')).toEqual([3])
  })

  it('makes unique keys', () => {
    expect(makeKey(ekirch)).toBe('ekirch2005')
    expect(makeKey(ekirch, new Set(['ekirch2005']))).toBe('ekirch2005a')
  })

  it('marks claims without a verified source', () => {
    const claim = (data: Record<string, unknown>) =>
      ({ data }) as unknown as Parameters<typeof claimStatus>[0]
    expect(claimStatus(claim({}))).toBe('needs-source')
    expect(claimStatus(claim({ sources: ['ekirch2005'] }))).toBe('needs-source')
    expect(claimStatus(claim({ sources: ['ekirch2005'], verdict: 'verified' }))).toBe('verified')
    expect(claimStatus(claim({ sources: ['x'], verdict: 'disputed' }))).toBe('disputed')
  })
})

describe('adding sources', () => {
  it('recognises DOIs and checks ISBNs', () => {
    expect(parseDoi('https://doi.org/10.1093/ahr/106.2.343.')).toBe('10.1093/ahr/106.2.343')
    expect(parseIsbn('978-0-393-05089-9')).toBe('9780393050899')
    expect(parseIsbn('978-0-393-05089-2')).toBeNull()
    expect(parseIsbn('0-393-05089-0')).toBe('0393050890')
  })

  it('looks up a DOI as CSL JSON and an ISBN with Open Library', async () => {
    const urls: string[] = []
    const fetch = async (url: string) => {
      urls.push(url)
      return {
        ok: true,
        json: async () =>
          url.includes('doi.org')
            ? {
                type: 'article-journal',
                title: 'Sleep We Have Lost',
                author: [{ family: 'Ekirch', given: 'A. Roger' }],
                issued: { 'date-parts': [[2001]] },
                extra: 'dropped',
              }
            : {
                'ISBN:9780393050892': {
                  title: 'At Day’s Close',
                  authors: [{ name: 'A. Roger Ekirch' }],
                  publishers: [{ name: 'Norton' }],
                  publish_date: '2005',
                },
              },
      }
    }
    const a = await lookupDoi('10.1093/ahr/106.2.343', fetch)
    expect(a).toEqual({
      type: 'article-journal',
      title: 'Sleep We Have Lost',
      author: [{ family: 'Ekirch', given: 'A. Roger' }],
      issued: { 'date-parts': [[2001]] },
    })
    const b = await lookupIsbn('9780393050892', fetch)
    expect(b).toMatchObject({
      title: 'At Day’s Close',
      author: [{ given: 'A. Roger', family: 'Ekirch' }],
      publisher: 'Norton',
    })
    expect(urls[0]).toBe('https://doi.org/10.1093/ahr/106.2.343')
  })

  it('imports BibTeX and RIS', () => {
    const bib = parseBibtex(`@book{ekirch2005,
      author = {Ekirch, A. Roger},
      title = {At Day's Close: {Night} in Times Past},
      publisher = {W. W. Norton},
      year = 2005
    }`)
    expect(bib).toEqual([
      {
        key: 'ekirch2005',
        item: {
          type: 'book',
          author: [{ family: 'Ekirch', given: 'A. Roger' }],
          title: "At Day's Close: Night in Times Past",
          publisher: 'W. W. Norton',
          issued: { 'date-parts': [[2005]] },
        },
      },
    ])
    const ris = parseRis(
      'TY  - JOUR\nAU  - Ekirch, A. Roger\nTI  - Sleep We Have Lost\nJO  - AHR\nPY  - 2001\nER  - \n',
    )
    expect(ris[0]!.item).toMatchObject({
      type: 'article-journal',
      title: 'Sleep We Have Lost',
      'container-title': 'AHR',
    })
  })
})

describe('pages at the root, folders at any depth, and order', () => {
  it('reads pages at the root with no kind, and makes them there', async () => {
    const fs = new MemoryFs({
      'World/Ideas.md': 'Loose notes.\n',
      'World/style-sheet.md': '---\nwords: []\n---\n',
      'World/Lore/Tithe.md': 'Paid in spring.\n',
    })
    const w = await World.open(fs, 'World')
    expect(w.list().map((e) => [e.name, e.kind, e.folder, e.shelf])).toEqual([
      ['Ideas', 'custom', '', ''],
      ['Tithe', 'lore', 'Lore', ''],
    ])
    const page = await w.create('custom', 'Shipwreck', {}, { root: true })
    expect(page).toMatchObject({ path: 'World/Shipwreck.md', folder: '', kind: 'custom' })
    expect(page.data.created).toBeTruthy()
    // Turned into a place, it goes to the Places folder.
    const place = await w.moveInto(page.id, 'Places')
    expect(place).toMatchObject({ id: page.id, kind: 'place', folder: 'Places' })
    // And back to the root, a page again.
    expect(await w.moveInto(page.id, '')).toMatchObject({ folder: '', kind: 'custom' })
  })

  it('moves a folder into another, across kinds, with its files still linked', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const ships = await w.createFolder('Ships')
    const gull = await w.create('custom', 'The Gull', {}, { folder: ships })
    await w.addMedia(gull.id, 'gull.png', new Uint8Array([1, 2]))
    const sea = (await w.addMedia(gull.id, 'sea.png', new Uint8Array([3]))).media[1]!
    await w.update(gull.id, { cover_image: sea })
    const magic = await w.createFolderIn('Lore', 'Magic')
    expect(magic).toBe('Lore/Magic')
    const wards = await w.createFolderIn(magic, 'Wards')
    const salt = await w.create('lore', 'Salt ward', {}, { shelf: 'Magic/Wards' })
    expect(w.allFolders()).toEqual(['Lore', 'Lore/Magic', 'Lore/Magic/Wards', 'Ships'])

    // A folder of the writer's goes inside a kind's: its entries take the kind, files follow.
    expect(await w.moveFolder(ships, 'Lore/Magic')).toBe('Lore/Magic/Ships')
    const moved = w.get(gull.id)!
    expect(moved).toMatchObject({ kind: 'lore', folder: 'Lore', shelf: 'Magic/Ships' })
    expect(moved.media).toEqual([
      'World/Lore/Magic/Ships/assets/gull.png',
      'World/Lore/Magic/Ships/assets/sea.png',
    ])
    expect(await fs.exists(moved.media[0]!)).toBe(true)
    // Its cover follows too.
    expect(coverImage(moved)).toBe('World/Lore/Magic/Ships/assets/sea.png')

    // A shelf goes to the root, as a folder of the writer's.
    expect(await w.moveFolder(wards, '')).toBe('Wards')
    expect(w.get(salt.id)).toMatchObject({ kind: 'custom', folder: 'Wards', shelf: '' })
    await expect(w.moveFolder('Lore', 'Wards')).rejects.toThrow()
    await expect(w.moveFolder('Wards', 'Wards')).rejects.toThrow()

    // Renamed, then deleted keeping what it holds: the entry goes up to the root.
    expect(await w.renameFolder('Wards', 'Old wards')).toBe('Old wards')
    await w.removeFolder('Old wards', 'up')
    expect(w.get(salt.id)).toMatchObject({ folder: '', shelf: '' })
    expect(w.allFolders()).not.toContain('Old wards')
  })

  it('deletes a folder with its entries into the trash', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const f = await w.createFolderIn('Lore', 'Rites')
    const a = await w.create('lore', 'Ash rite', {}, { shelf: 'Rites' })
    await w.removeFolder(f, 'trash')
    expect(w.get(a.id)).toBeUndefined()
    expect(await fs.exists('World/Lore/Rites')).toBe(false)
    expect(await fs.exists('.trash/World/Lore/Rites/Ash rite.md')).toBe(true)
  })

  it('keeps each folder’s sort and own order, through moves and renames', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const a = await w.create('lore', 'A', {}, { shelf: 'Magic' })
    const b = await w.create('lore', 'B', {}, { shelf: 'Magic' })
    await w.setOrder('Lore/Magic', { sort: 'own', order: [`e:${b.id}`, `e:${a.id}`] })
    await w.setOrder('Lore', { sort: 'own', order: ['f:Magic'] })
    expect(await w.renameFolder('Lore/Magic', 'Spells')).toBe('Lore/Spells')
    expect(w.orderOf('Lore/Spells')).toEqual({ sort: 'own', order: [`e:${b.id}`, `e:${a.id}`] })
    expect(w.orderOf('Lore').order).toEqual(['f:Spells'])
    const copy = await w.duplicate(a.id, 'A copy')
    expect(w.orderOf('Lore/Spells').order).toEqual([`e:${b.id}`, `e:${a.id}`, `e:${copy.id}`])
    await w.sortAll('name')
    const re = await World.open(fs, 'World')
    expect(re.orderOf('Lore/Spells').sort).toBe('name')
    expect(re.orderOf('').sort).toBe('name')
    expect(re.list().map((e) => e.name)).toEqual(['A', 'A copy', 'B'])
  })
})

describe('an entry saved twice at the same time', () => {
  it('keeps the notes typed while a field is set', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const e = await w.create('character', 'Mara')
    await w.update(e.id, {}, 'Old notes.\n')
    // The notes are saved as they are typed; a field is set before that save has ended.
    await Promise.all([
      w.update(e.id, {}, 'Old notes. And a paragraph of backstory just typed.\n'),
      w.update(e.id, { role: 'Lighthouse keeper' }),
    ])
    const text = await fs.read(w.get(e.id)!.path)
    expect(text).toContain('backstory just typed')
    expect(text).toContain('role: Lighthouse keeper')
    expect(w.get(e.id)).toMatchObject({
      body: 'Old notes. And a paragraph of backstory just typed.\n',
    })
  })

  it('gives a file from another editor one id, and keeps both changes', async () => {
    const fs = new MemoryFs({ 'World/Characters/Mara.md': 'A keeper of the light.\n' })
    const w = await World.open(fs, 'World')
    const [e] = w.list()
    expect(e!.id).toMatch(/^path:/)
    const [a, b] = await Promise.all([
      w.update(e!.id, {}, 'A keeper of the light. She never sleeps.\n'),
      w.update(e!.id, { role: 'Keeper' }),
    ])
    expect(b.id).toBe(a.id)
    expect(w.list()).toHaveLength(1)
    const text = await fs.read('World/Characters/Mara.md')
    expect(text).toContain('She never sleeps.')
    expect(text).toContain('role: Keeper')
  })

  it('goes on after an update that failed', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const e = await w.create('character', 'Mara')
    await expect(w.update('nobody', { role: 'x' })).rejects.toThrow()
    expect((await w.update(e.id, { role: 'Keeper' })).data.role).toBe('Keeper')
  })
})

describe('deleting a folder of the World and keeping what it holds', () => {
  const entry = (id: string, notes: string) => `---\nid: ${id}\ntype: custom\n---\n\n${notes}\n`
  const texts = (fs: MemoryFs) => [...fs.files.values()].map((f) => f.text).join('\n')

  it('never deletes for good a file in it that is not an entry', async () => {
    const fs = new MemoryFs({
      'World/Bestiary/sources.txt': 'My hand-written list of sources.',
      'World/Bestiary/Old/draft.txt': 'An old draft.',
      'World/Bestiary/Coast.board.json': '{"id":"B1","name":"Coast","links":[],"items":[]}',
    })
    const w = await World.open(fs, 'World')
    await w.removeFolder('Bestiary', 'up')
    expect(await fs.exists('World/Bestiary')).toBe(false)
    // The folder inside went up whole; the rest is in the trash, one item to restore.
    expect(await fs.read('World/Old/draft.txt')).toBe('An old draft.')
    expect(await fs.read('.trash/World/Bestiary/sources.txt')).toContain('hand-written list')
    expect(await fs.exists('.trash/World/Bestiary/Coast.board.json')).toBe(true)
    expect(await listTrash(fs)).toMatchObject([{ path: '.trash/World/Bestiary', folder: true }])
    expect(w.boards).toEqual([])
  })

  it('keeps a second file that has the id of an entry in it', async () => {
    const fs = new MemoryFs({
      'World/Bestiary/Wyrm.md': entry('E1', 'Notes.'),
      'World/Bestiary/Wyrm copy.md': entry('E1', 'A duplicate, then rewritten by hand.'),
    })
    const w = await World.open(fs, 'World')
    await w.removeFolder('Bestiary', 'up')
    expect(texts(fs)).toContain('Notes.')
    expect(texts(fs)).toContain('rewritten by hand')
    // Both are entries, and both went up.
    expect(
      w
        .list()
        .map((e) => e.path)
        .sort(),
    ).toEqual(['World/Wyrm copy.md', 'World/Wyrm.md'])
  })

  it('still removes a folder that holds nothing else', async () => {
    const fs = new MemoryFs({ 'World/Bestiary/Wyrm.md': entry('E1', 'Notes.') })
    const w = await World.open(fs, 'World')
    await w.removeFolder('Bestiary', 'up')
    expect(await fs.exists('World/Bestiary')).toBe(false)
    expect(await fs.exists('.trash/World/Bestiary')).toBe(false)
    expect(w.list().map((e) => e.path)).toEqual(['World/Wyrm.md'])
  })
})

describe('an entry file copied outside Shiro', () => {
  const file = (notes: string) => `---\nid: E1\ntype: character\n---\n\n${notes}\n`

  it('is listed beside the original, which keeps its id', async () => {
    const fs = new MemoryFs({
      'World/Characters/Mara (old draft).md': file('Old notes I still want to see.'),
      'World/Characters/Mara.md': file('The current notes.'),
    })
    const w = await World.open(fs, 'World')
    expect(
      w
        .list()
        .map((e) => e.path)
        .sort(),
    ).toEqual(['World/Characters/Mara (old draft).md', 'World/Characters/Mara.md'])
    expect(w.get('E1')).toMatchObject({
      path: 'World/Characters/Mara.md',
      body: 'The current notes.\n',
    })
    // The copy gets an id of its own at its first save; the original's file is not touched.
    const copy = w.list().find((e) => e.path.includes('old draft'))!
    const saved = await w.update(copy.id, { role: 'Keeper' })
    expect(saved.id).not.toBe('E1')
    expect(saved.id.startsWith('path:')).toBe(false)
    expect(await fs.read('World/Characters/Mara.md')).toBe(file('The current notes.'))
    const again = await World.open(fs, 'World')
    expect(again.list()).toHaveLength(2)
    expect(again.get('E1')!.path).toBe('World/Characters/Mara.md')
  })

  it('lists both when the names say nothing about which is the copy', async () => {
    const fs = new MemoryFs({
      'World/Characters/Mara.md': file('One.'),
      'World/Characters/Sister.md': file('Two.'),
    })
    const w = await World.open(fs, 'World')
    expect(w.list()).toHaveLength(2)
    expect(w.get('E1')!.path).toBe('World/Characters/Mara.md')
  })
})

describe('an entry’s name', () => {
  it('keeps the signs a file name cannot hold, when the World is read again', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    const tom = await w.create('character', 'Tom')
    const renamed = await w.rename(tom.id, 'Tom "The Knife" Harlan')
    const place = await w.create('place', 'Où est-ce ?')
    const pair = await w.create('character', 'Dr Jekyll / Mr Hyde')
    expect([renamed.name, place.name, pair.name]).toEqual([
      'Tom "The Knife" Harlan',
      'Où est-ce ?',
      'Dr Jekyll / Mr Hyde',
    ])
    const again = await World.open(fs, 'World')
    expect(again.get(tom.id)!.name).toBe('Tom "The Knife" Harlan')
    expect(again.get(place.id)!.name).toBe('Où est-ce ?')
    expect(again.get(pair.id)!.name).toBe('Dr Jekyll / Mr Hyde')
    // A name its file can have is the file's name alone, as before.
    const plain = await w.create('character', 'Mara')
    expect(await fs.read(plain.path)).not.toContain('name:')
  })

  it('keeps the name when another entry has the file name', async () => {
    const fs = new MemoryFs()
    const w = await World.open(fs, 'World')
    await w.create('place', 'Anna')
    const anne = await w.create('place', 'Anne')
    const renamed = await w.rename(anne.id, 'Anna')
    expect(renamed.path).toBe('World/Places/Anna 2.md')
    expect((await World.open(fs, 'World')).get(anne.id)!.name).toBe('Anna')
  })

  it('changes only its capitals on a disk that takes them for the same name', async () => {
    class NoCase extends MemoryFs {
      override async exists(path: string) {
        const p = path.toLowerCase()
        const same = (k: string) => k.toLowerCase() === p
        return [...this.files.keys()].some(same) || [...this.dirs].some(same)
      }
    }
    const fs = new NoCase({
      'World/Characters/anna.md': '---\nid: E1\ntype: character\n---\n\nx\n',
    })
    const w = await World.open(fs, 'World')
    const e = await w.rename('E1', 'Anna')
    expect(e).toMatchObject({ path: 'World/Characters/Anna.md', name: 'Anna' })
  })
})

describe('finding a name that has an apostrophe or an accent', () => {
  const ids = (text: string, name: string) =>
    findMentions(text, mentionMatcher([{ id: 'e1', name, aliases: [] }])).map((x) => x.id)

  it('finds it with the apostrophe the editor types, and with a straight one', () => {
    // The name was typed in a field, with a straight apostrophe; the prose has a curly one.
    expect(ids('Ils montèrent à bord de L’Aube.', "L'Aube")).toEqual(['e1'])
    expect(ids("Ils montèrent à bord de L'Aube.", 'L’Aube')).toEqual(['e1'])
    expect(ids('Then O’Brien spoke, and Jeanne d’Arc too.', "O'Brien")).toEqual(['e1'])
  })

  it('finds it when the text has its accents apart from their letters, and not inside another name', () => {
    const decomposed = 'Élise parla à René.'.normalize('NFD')
    expect(ids(decomposed, 'Élise')).toEqual(['e1'])
    expect(ids(decomposed, 'Rene')).toEqual([])
    expect(ids('Élise parla.', 'Élise'.normalize('NFD'))).toEqual(['e1'])
  })

  it('finds an ordinary name as before, with its place in the text', () => {
    const m = mentionMatcher([{ id: 'e1', name: 'Mara', aliases: ['Mara Vey'] }])
    expect(findMentions('Mara Vey left; Mara’s boat stayed.', m)).toEqual([
      { id: 'e1', from: 0, to: 8, text: 'Mara Vey' },
      { id: 'e1', from: 15, to: 19, text: 'Mara' },
    ])
  })
})

describe('renaming a name in the text', () => {
  it('leaves link addresses and picture paths as they are', () => {
    const body =
      'Paris slept. ![Map of Paris](assets/Paris.png) See [the guide](https://example.org/wiki/Paris).'
    const out = renameInText(body, 'Paris', 'Lutèce')
    expect(out.body).toBe(
      'Lutèce slept. ![Map of Lutèce](assets/Paris.png) See [the guide](https://example.org/wiki/Paris).',
    )
  })

  it('finds the name with the apostrophe the editor writes, and counts what it changes', () => {
    const out = renameInText("À bord de L’Aube, puis [[L'Aube|le bateau]].", "L'Aube", 'La Nuit')
    expect(out).toEqual({ body: 'À bord de La Nuit, puis [[La Nuit|le bateau]].', count: 2 })
    // Asked only to count (the same name twice), it changes nothing.
    expect(renameInText('Mara and *Mara*.', 'Mara', 'Mara')).toEqual({
      body: 'Mara and *Mara*.',
      count: 2,
    })
  })
})
