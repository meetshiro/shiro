import { describe, expect, it } from 'vitest'
import {
  encodeIndex,
  indexPath,
  meaningRefused,
  meaningSources,
  MemoryFs,
  openInboxGroup,
  openLibraryBook,
  openSeriesWorld,
  passages,
  quantize,
  searchBook,
  searchLibrary,
  unfinishedLibrary,
  unfinishedOf,
  unit,
  type LibrarySource,
  type LibrarySpace,
} from '../src'

const SPACE: LibrarySpace = { id: 'qwen3-embedding-0.6b', keep: 4 }

function tide(extra: Record<string, string> = {}) {
  return new MemoryFs({
    '.shiro/project.json': JSON.stringify({ title: 'The Tide Keepers', type: 'novel' }),
    'Manuscript/01 Arrival/01 The Harbour.md':
      '---\nid: S1\ntype: scene\nstatus: First draft\nsynopsis: Mara lands.\n---\n\nRain on the harbour. The innkeeper set down two cups.\n',
    'Manuscript/01 Arrival/02 The Inn.md':
      '---\nid: S2\ntype: scene\nstatus: Final\n---\n\nShe paid the innkeeper and went up. TK the room.\n',
    'Manuscript/02 Secret.md':
      '---\nid: S3\ntype: scene\nai: never\n---\n\nThe innkeeper hid the letter.\n',
    'Notes/01 Names.md': '---\nid: N1\ntype: note\n---\n\nThe innkeeper needs a name.\n',
    'World/Characters/Bran.md':
      '---\nid: E1\ntype: character\nname: Bran\naliases: [the innkeeper]\n---\n\nKeeps the Anchor.\n',
    'World/Places/Anchor.md':
      '---\nid: E2\ntype: place\nname: The Anchor\n---\n\nAn inn by the quay, kept by Bran the innkeeper.\n',
    'World/Characters/Ghost.md':
      '---\nid: E3\ntype: character\nname: Ghost innkeeper\ninclude: never\n---\n',
    'Inbox/2026-11-04 0712 innkeeper.md':
      '---\nid: I1\nat: 2026-11-04T07:12:00.000Z\nsource: phone\nkind: text\n---\n\nWhat if the innkeeper lies?\n',
    '.shiro/comments.json': JSON.stringify([
      { id: 'c1', doc: 'S1', quote: '', text: 'Check', author: 'me', source: 'writer', at: '' },
      {
        id: 'c2',
        doc: 'S1',
        quote: '',
        text: 'Done',
        author: 'me',
        source: 'writer',
        at: '',
        resolved: true,
      },
    ]),
    ...extra,
  })
}

const other = () =>
  new MemoryFs({
    '.shiro/project.json': JSON.stringify({ title: 'Winter Road', type: 'novel' }),
    'Manuscript/01 Road.md': '---\nid: R1\ntype: scene\nstatus: To do\n---\n\nSnow, and no inn.\n',
  })

const source = (id: string, fs: MemoryFs): LibrarySource => ({
  id,
  title: id,
  load: async () => ({ book: await openLibraryBook(fs, { id }) }),
})

describe('search across projects by words', () => {
  it('finds the words in scenes, notes, entries and the Inbox, names first', async () => {
    const b = await openLibraryBook(tide(), { id: 'tide' })
    const hits = searchBook(b, { query: 'the innkeeper' })
    expect(hits[0]).toMatchObject({ kind: 'entry', id: 'E1', match: 'name', root: 'World' })
    const kinds = hits.map((h) => `${h.kind}:${h.id}`)
    expect(kinds).toEqual(
      expect.arrayContaining(['scene:S1', 'scene:S2', 'note:N1', 'entry:E2', 'inbox:I1']),
    )
    const s1 = hits.find((h) => h.id === 'S1')!
    expect(s1).toMatchObject({ match: 'text', where: 'Arrival', status: 'First draft' })
    expect(s1.snippet.slice(s1.at, s1.at + s1.length).toLowerCase()).toBe('the innkeeper')
    expect(typeof s1.offset).toBe('number')
    expect(s1.nth).toBe(0)
    // The writer's own search finds what is hidden from Shiro.
    expect(kinds).toContain('scene:S3')
    expect(searchBook(b, { query: 'ghost' }).map((h) => h.id)).toEqual(['E3'])
  })

  it('keeps what is hidden from Shiro out of an agent’s search', async () => {
    const b = await openLibraryBook(tide(), { id: 'tide' })
    const ids = searchBook(b, { query: 'innkeeper', agent: true, limit: 50 }).map((h) => h.id)
    expect(ids).not.toContain('S3')
    expect(ids).not.toContain('E3')
    expect(ids).toContain('S1')
  })

  it('filters by kind and by status', async () => {
    const b = await openLibraryBook(tide(), { id: 'tide' })
    expect(searchBook(b, { query: 'innkeeper', kinds: ['inbox'] }).map((h) => h.id)).toEqual(['I1'])
    expect(searchBook(b, { query: 'innkeeper', status: ['first draft'] }).map((h) => h.id)).toEqual(
      ['S1'],
    )
  })

  it('searches every book in order, with those that could not be opened apart', async () => {
    const seen: string[] = []
    const r = await searchLibrary(
      [
        source('tide', tide()),
        { id: 'sealed', title: 'Sealed', load: async () => ({ skip: 'e2e' }) },
        {
          id: 'broken',
          title: 'Broken',
          load: async () => {
            throw new Error('gone')
          },
        },
        source('road', other()),
      ],
      { query: 'innkeeper' },
      { onBook: (b) => seen.push(b.id) },
    )
    expect(r.books.map((b) => [b.id, b.searched, b.hits.length > 0])).toEqual([
      ['tide', 'text', true],
      ['road', 'text', false],
    ])
    expect(seen).toEqual(['tide', 'road'])
    expect(r.skipped).toEqual([
      { id: 'sealed', title: 'Sealed', why: 'e2e' },
      { id: 'broken', title: 'Broken', why: 'unreadable' },
    ])
  })

  it('stops when cancelled, the books not reached said so', async () => {
    const ctl = new AbortController()
    const r = await searchLibrary(
      [source('tide', tide()), source('road', other())],
      { query: 'innkeeper' },
      { signal: ctl.signal, onBook: () => ctl.abort() },
    )
    expect(r.books.map((b) => b.id)).toEqual(['tide'])
    expect(r.skipped).toEqual([{ id: 'road', title: 'road', why: 'cancelled' }])
  })

  it('closes each book it opened', async () => {
    const closed: string[] = []
    await searchLibrary(
      [
        {
          id: 'tide',
          title: 'tide',
          load: async () => ({
            book: await openLibraryBook(tide(), { id: 'tide' }),
            close: async () => void closed.push('tide'),
          }),
        },
      ],
      { query: 'x' },
      { concurrency: 4 },
    )
    expect(closed).toEqual(['tide'])
  })

  it('searches a series’ World and the personal inbox as groups of their own', async () => {
    const series = new MemoryFs({
      'World/Characters/Bran.md':
        '---\nid: E1\ntype: character\nname: Bran\naliases: [the innkeeper]\n---\n',
    })
    const w = await openSeriesWorld(series, { id: 'series:tide', title: 'Tide', root: 'World' })
    expect(searchBook(w, { query: 'innkeeper' }).map((h) => h.id)).toEqual(['E1'])
    const inbox = await openInboxGroup(
      new MemoryFs({
        'Inbox/2026-11-04 0712 a.md':
          '---\nid: U1\nat: 2026-11-04T07:12:00.000Z\n---\n\nThe innkeeper’s dog.\n',
      }),
      { id: 'unsorted', title: 'Unsorted' },
    )
    expect(searchBook(inbox, { query: 'innkeeper' }).map((h) => h.id)).toEqual(['U1'])
  })
})

/** A book read for search: each passage's vector is `[1,0,0,0]` for S1, else `[0,1,0,0]`. */
async function indexed(fs: MemoryFs, space = SPACE) {
  const b = await openLibraryBook(fs, { id: 'tide' })
  const list = meaningSources(b.vault!, b.world, null).flatMap((s) => passages(s, space.id))
  const by = new Map<string, typeof list>()
  for (const p of list)
    by.set(indexPath(space.id, p.kind, p.source), [
      ...(by.get(indexPath(space.id, p.kind, p.source)) ?? []),
      p,
    ])
  for (const [path, ps] of by) {
    const rows = ps.map((p) => {
      const { scale, q } = quantize(unit(p.source === 'S1' ? [1, 0, 0, 0] : [0, 1, 0, 0]))
      return { hash: p.hash, from: p.from, to: p.to, scale, q }
    })
    await fs.writeBytes(
      path,
      encodeIndex({ kind: ps[0]!.kind, id: ps[0]!.source, dims: space.keep, rows }),
    )
  }
  return fs
}

const meaning = (route: 'local' | 'cloud' = 'local') => {
  let calls = 0
  return {
    space: SPACE,
    route,
    vector: async () => {
      calls++
      return unit([1, 0, 0, 0])
    },
    calls: () => calls,
  }
}

describe('search across projects by meaning', () => {
  it('compares the query, embedded once, with each book’s own index', async () => {
    const m = meaning()
    const fs1 = await indexed(tide({ '.shiro/settings.json': '{"ai":{"meaning":"any"}}' }))
    const fs2 = await indexed(tide({ '.shiro/settings.json': '{"ai":{"meaning":"any"}}' }))
    const r = await searchLibrary(
      [source('a', fs1), source('b', fs2)],
      { query: 'a harbour in the rain', mode: 'meaning' },
      { meaning: m },
    )
    expect(r.books.map((b) => b.searched)).toEqual(['meaning', 'meaning'])
    expect(r.books[0]!.hits[0]).toMatchObject({ id: 'S1', match: 'passage', from: 1, to: 1 })
    expect(m.calls()).toBe(1)
  })

  it('falls back to words, saying why, for each book that does not allow it', async () => {
    const m = meaning('cloud')
    const books = {
      off: await indexed(tide({ '.shiro/settings.json': '{"ai":{"off":true}}' })),
      local: await indexed(tide()),
      none: tide({ '.shiro/settings.json': '{"ai":{"meaning":"any"}}' }),
      elsewhere: await indexed(tide({ '.shiro/settings.json': '{"ai":{"meaning":"any"}}' }), {
        id: 'text-embedding-3-small',
        keep: 4,
      }),
    }
    const r = await searchLibrary(
      Object.entries(books).map(([id, fs]) => source(id, fs)),
      { query: 'the innkeeper and the letter', mode: 'meaning' },
      { meaning: m },
    )
    expect(r.books.map((b) => [b.id, b.searched, b.why])).toEqual([
      ['off', 'words', 'ai-off'],
      ['local', 'words', 'local-only'],
      ['none', 'words', 'no-index'],
      ['elsewhere', 'words', 'other-space'],
    ])
    // No book allowed the route: the query was never sent.
    expect(m.calls()).toBe(0)
    // Words still rank the passages, and never what is hidden from Shiro.
    const ids = r.books[1]!.hits.map((h) => h.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids).not.toContain('S3')
  })

  it('with no search model, ranks by words', async () => {
    const r = await searchLibrary([source('tide', tide())], {
      query: 'innkeeper letter',
      mode: 'meaning',
    })
    expect(r.books[0]).toMatchObject({ searched: 'words', why: 'no-model' })
  })

  it('reads the rules as the book’s own search does', () => {
    expect(meaningRefused({}, 'local')).toBeNull()
    expect(meaningRefused({}, 'cloud')).toBe('local-only')
    expect(meaningRefused({ meaning: 'any' }, 'cloud')).toBeNull()
    expect(meaningRefused({ meaning: 'any', local: true }, 'key')).toBe('local-only')
    expect(meaningRefused({ meaning: 'off' }, 'local')).toBe('ai-off')
  })

  it('skips a book with AI off from an agent’s search', async () => {
    const fs = tide({ '.shiro/settings.json': '{"ai":{"off":true}}' })
    const r = await searchLibrary([source('tide', fs)], { query: 'innkeeper', agent: true })
    expect(r.skipped).toEqual([{ id: 'tide', title: 'tide', why: 'ai-off' }])
  })
})

describe('what is unfinished', () => {
  it('counts scenes not final, markers, open comments and Inbox items', async () => {
    const u = unfinishedOf(await openLibraryBook(tide(), { id: 'tide' }))
    expect(u.scenes).toEqual([
      { id: 'S1', title: 'The Harbour', where: 'Arrival', status: 'First draft' },
    ])
    expect(u).toMatchObject({ tk: 1, comments: 1, inbox: 1 })
    expect(u.total).toBe(4)
  })

  it('lists books most first, leaving out those with nothing left', async () => {
    const done = new MemoryFs({
      'Manuscript/01 A.md': '---\nid: D1\ntype: scene\nstatus: Final\n---\n\nThe end.\n',
    })
    const r = await unfinishedLibrary([
      source('road', other()),
      source('tide', tide()),
      source('done', done),
    ])
    expect(r.books.map((b) => b.id)).toEqual(['tide', 'road'])
  })
})
