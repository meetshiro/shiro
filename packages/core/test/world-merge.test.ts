import { describe, expect, it } from 'vitest'
import {
  applyMerge,
  matchName,
  mergeCounts,
  mergeValueText,
  notesHeading,
  MemoryFs,
  parseCanvas,
  parseLedger,
  planJoin,
  readCustomKinds,
  readingId,
  rewriteEntryIds,
  sameEntry,
  undoMerge,
  undoRewrite,
  World,
  type MergeChoices,
  type VaultFs,
} from '../src'

// Joining a book's World into a series' (docs/series/joining-books.md).

const md = (front: Record<string, unknown>, body = '') =>
  `---\n${Object.entries(front)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')}\n---\n\n${body}`

async function join(
  series: Record<string, string>,
  book: Record<string, string>,
  choices: MergeChoices = {},
  opts: { title?: string; number?: number; prefix?: string } = {},
) {
  const into = new MemoryFs(series)
  const from = new MemoryFs(book)
  const plan = await planJoin(into, from)
  const result = await applyMerge(plan, choices, {
    into,
    from,
    bookNumber: opts.number ?? 2,
    bookTitle: opts.title ?? 'Low Water',
    prefix: opts.prefix ?? 'Low Water',
  })
  const world = await World.open(into, 'World')
  return { into, from, plan, result, world }
}

const byName = (w: World, name: string) =>
  w.list(undefined, { pages: true }).filter((e) => e.name === name)

describe('matching entries', () => {
  it('compares names trimmed, in any case, NFC, with either apostrophe', () => {
    expect(matchName('  O’Brien ')).toBe(matchName("o'brien"))
    expect(matchName('Mára')).toBe(matchName('Mára'))
    expect(matchName('Old   Harbour')).toBe('old harbour')
  })

  it('is the same entry by name or alias, either way, of one kind only', () => {
    const a = { kind: 'character', name: 'Mara Vey', aliases: ['Mara'] }
    expect(sameEntry(a, { kind: 'character', name: 'Mara', aliases: [] })).toBe(true)
    expect(sameEntry({ kind: 'character', name: 'Mara', aliases: [] }, a)).toBe(true)
    expect(sameEntry(a, { kind: 'place', name: 'Mara Vey', aliases: [] })).toBe(false)
    // Sharing an alias only is not enough.
    expect(
      sameEntry(
        { kind: 'character', name: 'Ines', aliases: ['the Keeper'] },
        { kind: 'character', name: 'Tobias', aliases: ['the Keeper'] },
      ),
    ).toBe(false)
  })
})

describe('planning a join', () => {
  it('pairs the same entries, offers a choice when several match, and shows clashes', async () => {
    const into = new MemoryFs({
      'World/Characters/Mara Vey.md': md({ id: 'S1', type: 'character', aliases: ['Mara'] }),
      'World/Characters/Mara Lind.md': md({ id: 'S2', type: 'character', aliases: ['Mara'] }),
      'World/Characters/Ines.md': md({ id: 'S3', type: 'character', aliases: ['the Keeper'] }),
      'World/Places/Harbour.md': md({ id: 'S4', type: 'place' }),
      'World/Characters/Tobias.md': md({ id: 'S5', type: 'character' }),
    })
    const from = new MemoryFs({
      'World/Characters/Mara.md': md({ id: 'B1', type: 'character' }),
      'World/Characters/mara vey.md': md({ id: 'B2', type: 'character' }),
      'World/Characters/Harbour.md': md({ id: 'B3', type: 'character' }),
      'World/Characters/Pell.md': md({ id: 'B4', type: 'character', aliases: ['the Keeper'] }),
      'World/Characters/TOBIAS.md': md({ id: 'S5', type: 'character', name: ' tobias ' }),
      'World/Characters/Wren.md': md({ id: 'S1', type: 'character' }),
    })
    const plan = await planJoin(into, from)
    const r = plan.roots[0]!
    expect(r.pairs.map((p) => [p.incoming.id, p.into.id]).sort()).toEqual([
      ['B2', 'S1'],
      ['S5', 'S5'],
    ])
    expect(r.choices.map((c) => [c.incoming.id, c.candidates.map((x) => x.id).sort()])).toEqual([
      ['B1', ['S1', 'S2']],
    ])
    expect(r.clashes.map((c) => [c.incoming.name, c.into.name, c.why]).sort()).toEqual([
      ['Harbour', 'Harbour', 'kind'],
      ['Pell', 'Ines', 'alias'],
    ])
    // Wren matches nothing but its id is taken (a template's copy): it gets a new one.
    expect(r.asIs.map((e) => e.name).sort()).toEqual(['Harbour', 'Pell', 'Wren'])
    expect(r.newIds).toEqual(['S1'])
    expect(mergeCounts(plan)).toMatchObject({ merged: 2, keptApart: 1, asIs: 3, newIds: 1 })
    expect(mergeCounts(plan, { pick: { B1: 'S2' }, keepApart: ['B2'] })).toMatchObject({
      merged: 2,
      keptApart: 1,
    })
  })
})

describe('applying a join', () => {
  it('copies what matches nothing, its id kept, or a new one when the series uses it', async () => {
    const { world, result } = await join(
      { 'World/Characters/Mara.md': md({ id: 'A', type: 'character' }) },
      {
        'World/Characters/Wren.md': md({ id: 'A', type: 'character' }, 'Wren keeps the light.'),
        'World/Places/Harbour.md': md({ id: 'H', type: 'place' }),
      },
    )
    const wren = byName(world, 'Wren')[0]!
    expect(wren.id).not.toBe('A')
    expect(wren.body).toContain('Wren keeps the light.')
    expect(result.ids.get('A')).toBe(wren.id)
    expect(world.get('H')?.name).toBe('Harbour')
    expect(result.ids.has('H')).toBe(false)
  })

  it('gives the same new id in a preview and in the join', async () => {
    const series = { 'World/Characters/Mara.md': md({ id: 'A', type: 'character' }) }
    const book = { 'World/Characters/Wren.md': md({ id: 'A', type: 'character' }) }
    const one = await join(series, book)
    const two = await join(series, book)
    expect(one.result.ids.get('A')).toBe(two.result.ids.get('A'))
  })

  it('merges the same entry: aliases, relations, notes and fields per book', async () => {
    const { world, result, into } = await join(
      {
        'World/Characters/Mara Vey.md': md(
          {
            id: 'S1',
            type: 'character',
            aliases: ['Mara'],
            age: 27,
            role: 'Keeper',
            eyes: 'grey',
            relations: [{ to: 'Ines', kind: 'sister' }],
          },
          'Born on the lighthouse.',
        ),
      },
      {
        'World/Characters/Mara.md': md(
          {
            id: 'B1',
            type: 'character',
            aliases: ['the Keeper', 'mara vey'],
            age: 29,
            role: 'Keeper',
            hair: 'red',
            relations: [
              { to: 'Ines', kind: 'sister' },
              { to: 'Pell', kind: 'rival', from: 'book:low' },
            ],
          },
          'Left the island.',
        ),
      },
      {},
      { number: 3 },
    )
    const mara = world.get('S1')!
    expect(world.list().length).toBe(1)
    expect(result.ids.get('B1')).toBe('S1')
    expect(mara.aliases).toEqual(['Mara', 'the Keeper'])
    expect(mara.relations).toEqual([
      { to: 'Ines', kind: 'sister' },
      { to: 'Pell', kind: 'rival', from: 'book:low' },
    ])
    expect(mara.data.age).toEqual({ 1: 27, 3: 29 })
    expect(mara.data.role).toBe('Keeper')
    expect(mara.data.eyes).toBe('grey')
    expect(mara.data.hair).toBe('red')
    expect(mara.body).toContain('Born on the lighthouse.')
    expect(mara.body).toContain('## From Low Water\n\nLeft the island.')
    expect(result.changed.has('World/Characters/Mara Vey.md')).toBe(true)
    // Nothing of the incoming file is left as a second entry.
    expect(await into.exists('World/Characters/Mara.md')).toBe(false)
  })

  it('keeps an existing per-book map, and notes an incoming one rather than guess', async () => {
    const { world } = await join(
      {
        'World/Characters/Mara.md': md({
          id: 'S1',
          type: 'character',
          age: { 1: 27, 2: 28 },
          title: 'Keeper',
        }),
      },
      {
        'World/Characters/Mara.md': md({
          id: 'B1',
          type: 'character',
          age: 31,
          title: { 1: 'Cadet', 2: 'Keeper' },
        }),
      },
      {},
      { number: 4 },
    )
    const mara = world.get('S1')!
    expect(mara.data.age).toEqual({ 1: 27, 2: 28, 4: 31 })
    expect(mara.data.title).toBe('Keeper')
    expect(mara.body).toContain('title: {"1":"Cadet","2":"Keeper"}')
  })

  it('keeps an entry apart under a name of its own, without its old name as an alias', async () => {
    const { world, result } = await join(
      { 'World/Characters/Mara.md': md({ id: 'S1', type: 'character' }) },
      { 'World/Characters/Mara.md': md({ id: 'B1', type: 'character', aliases: ['M'] }) },
      { keepApart: ['B1'] },
    )
    const apart = world.get('B1')!
    expect(apart.name).toBe('Mara (Low Water)')
    expect(apart.path).toBe('World/Characters/Mara (Low Water).md')
    expect(apart.aliases).toEqual(['M'])
    expect(world.get('S1')!.name).toBe('Mara')
    expect(result.ids.size).toBe(0)
  })

  it('merges into the candidate picked, and keeps apart one left unpicked', async () => {
    const series = {
      'World/Characters/Mara Vey.md': md({ id: 'S1', type: 'character', aliases: ['Mara'] }),
      'World/Characters/Mara Lind.md': md({ id: 'S2', type: 'character', aliases: ['Mara'] }),
    }
    const book = { 'World/Characters/Mara.md': md({ id: 'B1', type: 'character' }) }
    const picked = await join(series, book, { pick: { B1: 'S2' } })
    expect(picked.result.ids.get('B1')).toBe('S2')
    expect(picked.world.list().length).toBe(2)
    const unpicked = await join(series, book)
    expect(unpicked.world.get('B1')?.name).toBe('Mara (Low Water)')
  })

  it('joins the same name of another kind, and a shared alias, as they are', async () => {
    const { world } = await join(
      {
        'World/Places/Harbour.md': md({ id: 'S1', type: 'place' }),
        'World/Characters/Ines.md': md({ id: 'S2', type: 'character', aliases: ['the Keeper'] }),
      },
      {
        'World/Characters/Harbour.md': md({ id: 'B1', type: 'character' }),
        'World/Characters/Pell.md': md({ id: 'B2', type: 'character', aliases: ['the Keeper'] }),
      },
    )
    expect(
      byName(world, 'Harbour')
        .map((e) => e.kind)
        .sort(),
    ).toEqual(['character', 'place'])
    expect(world.get('B2')?.aliases).toEqual(['the Keeper'])
  })

  it('copies media, renaming a file the series has with other bytes', async () => {
    const into = new MemoryFs({
      'World/Characters/Mara.md': md({
        id: 'S1',
        type: 'character',
        media: ['World/Characters/assets/portrait.png'],
      }),
    })
    await into.writeBytes('World/Characters/assets/portrait.png', new Uint8Array([1, 2, 3]))
    const from = new MemoryFs({
      'World/Characters/Wren.md': md({
        id: 'B1',
        type: 'character',
        media: ['World/Characters/assets/portrait.png'],
      }),
      'World/Characters/Mara.md': md({
        id: 'B2',
        type: 'character',
        media: ['World/Characters/assets/same.png'],
      }),
    })
    await from.writeBytes('World/Characters/assets/portrait.png', new Uint8Array([9, 9]))
    await from.writeBytes('World/Characters/assets/same.png', new Uint8Array([7]))
    const plan = await planJoin(into, from)
    await applyMerge(
      plan,
      {},
      { into, from, bookNumber: 2, bookTitle: 'Low Water', prefix: 'Low Water' },
    )
    const w = await World.open(into, 'World')
    expect(w.get('B1')!.media).toEqual(['World/Characters/assets/portrait 2.png'])
    expect([...(await into.readBytes('World/Characters/assets/portrait 2.png'))]).toEqual([9, 9])
    expect([...(await into.readBytes('World/Characters/assets/portrait.png'))]).toEqual([1, 2, 3])
    expect(w.get('S1')!.media).toEqual([
      'World/Characters/assets/portrait.png',
      'World/Characters/assets/same.png',
    ])
  })

  it('combines the style sheets, and says which words are spelled two ways', async () => {
    const sheet = (rows: string) => `---\nwords:\n${rows}---\n\n`
    const { plan, result, world } = await join(
      {
        'World/style-sheet.md': sheet(
          '  - word: Kaer\n    kind: invented\n  - word: grey\n    kind: spelling\n',
        ),
      },
      {
        'World/style-sheet.md': sheet(
          '  - word: Kaer\n    kind: invented\n    note: the old city\n  - word: KAER\n    kind: capitals\n  - word: Ostra\n    kind: invented\n',
        ),
      },
    )
    expect(plan.roots[0]!.styleClashes).toEqual(['Kaer'])
    expect(result.styleClashes).toEqual(['KAER'])
    expect(world.style.map((r) => r.word).sort()).toEqual(['grey', 'Kaer', 'KAER', 'Ostra'].sort())
    expect(world.style.find((r) => r.word === 'Kaer')?.note).toBe('the old city')
  })

  it('matches custom kinds by name, retyping entries, and adds the others', async () => {
    const { into, world, plan } = await join(
      {
        '.shiro/kinds/ships.md': md({ name: 'Ships' }),
        'World/Ships/Albatross.md': md({ id: 'S1', type: 'ships' }),
      },
      {
        '.shiro/kinds/vessels.md': md({ name: 'ships' }),
        '.shiro/kinds/spells.md': md({ name: 'Spells' }),
        'World/Ships/Albatross.md': md({ id: 'B1', type: 'vessels', crew: 12 }),
        'World/Ships/Petrel.md': md({ id: 'B2', type: 'vessels' }),
        'World/Spells/Tide call.md': md({ id: 'B3', type: 'spells' }),
      },
    )
    expect(plan.kinds).toEqual([
      { from: 'vessels', to: 'ships', name: 'Ships', added: false },
      { from: 'spells', to: 'spells', name: 'Spells', added: true },
    ])
    expect((await readCustomKinds(into)).map((k) => k.id)).toEqual(['ships', 'spells'])
    expect(world.get('S1')!.data.crew).toBe(12)
    expect(world.get('B2')!.data.type).toBe('ships')
    expect(world.get('B3')!.data.type).toBe('spells')
  })

  it('gives a custom kind a new key when the series uses its key for another', async () => {
    const { plan, world } = await join(
      { '.shiro/kinds/ships.md': md({ name: 'Ships' }) },
      {
        '.shiro/kinds/ships-x.md': md({ name: 'Boats' }),
        'World/Boats/Skiff.md': md({ id: 'B1', type: 'ships-x' }),
      },
    )
    expect(plan.kinds[0]).toMatchObject({ from: 'ships-x', to: 'ships-x', added: true })
    expect(world.get('B1')!.data.type).toBe('ships-x')
  })

  it('carries whiteboards: ids mapped, the book’s own files under its folder', async () => {
    const canvas = JSON.stringify({
      nodes: [
        {
          id: 'n1',
          type: 'file',
          file: 'World/Characters/Mara.md',
          shiroId: 'B1',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
        },
        {
          id: 'n2',
          type: 'file',
          file: 'Manuscript/01 Arrival.md',
          shiroId: 'SC',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
        },
        {
          id: 'n3',
          type: 'file',
          file: 'World/Whiteboards/assets/map.png',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
        },
      ],
      edges: [],
    })
    const into = new MemoryFs({
      'World/Characters/Mara Vey.md': md({ id: 'S1', type: 'character', aliases: ['Mara'] }),
      'World/Whiteboards/Plot.md': md({ id: 'W0', type: 'whiteboard' }),
      'World/Whiteboards/Plot.canvas': '{"nodes":[],"edges":[]}',
    })
    const from = new MemoryFs({
      'World/Characters/Mara.md': md({ id: 'B1', type: 'character' }),
      'World/Whiteboards/Plot.md': md({ id: 'W1', type: 'whiteboard' }),
      'World/Whiteboards/Plot.canvas': canvas,
    })
    await from.writeBytes('World/Whiteboards/assets/map.png', new Uint8Array([5]))
    const plan = await planJoin(into, from)
    await applyMerge(
      plan,
      {},
      { into, from, bookNumber: 2, bookTitle: 'Low Water', prefix: 'Low Water' },
    )
    const w = await World.open(into, 'World')
    const boards = w.list('whiteboard')
    expect(boards.map((b) => b.path).sort()).toEqual([
      'World/Whiteboards/Plot 2.md',
      'World/Whiteboards/Plot.md',
    ])
    const mine = w.get('W1')!
    expect(mine.data.canvas).toBe('Plot 2.canvas')
    expect(await into.read('World/Whiteboards/Plot.canvas')).toBe('{"nodes":[],"edges":[]}')
    const nodes = parseCanvas(await into.read('World/Whiteboards/Plot 2.canvas')).nodes
    expect(nodes.map((n) => [n.file, n.shiroId])).toEqual([
      ['World/Characters/Mara Vey.md', 'S1'],
      ['Low Water/Manuscript/01 Arrival.md', 'SC'],
      ['World/Whiteboards/assets/map.png', undefined],
    ])
  })

  it('appends the incoming entries to the folders’ order, ids mapped', async () => {
    const { world, result } = await join(
      {
        'World/Characters/Mara.md': md({ id: 'S1', type: 'character' }),
        'World/Characters/Ines.md': md({ id: 'S2', type: 'character' }),
        'World/.order.json': JSON.stringify({
          Characters: { sort: 'own', order: ['e:S2', 'e:S1'] },
        }),
      },
      {
        'World/Characters/Mara.md': md({ id: 'B1', type: 'character' }),
        'World/Characters/Wren.md': md({ id: 'S2', type: 'character' }),
        'World/Places/Harbour.md': md({ id: 'H', type: 'place' }),
        'World/.order.json': JSON.stringify({
          Characters: { sort: 'own', order: ['e:S2', 'e:B1'] },
          Places: { sort: 'own', order: ['e:H'] },
        }),
      },
    )
    const wren = result.ids.get('S2')!
    expect(world.orderOf('Characters').order).toEqual(['e:S2', 'e:S1', `e:${wren}`])
    expect(world.orderOf('Places').order).toEqual(['e:H'])
  })

  it('puts the series back as it was', async () => {
    const series = {
      'World/Characters/Mara.md': md({ id: 'S1', type: 'character', age: 27 }),
      'World/.order.json': '{}\n',
    }
    const { into, result } = await join(series, {
      'World/Characters/Mara.md': md({ id: 'B1', type: 'character', age: 29 }),
      'World/Places/Harbour.md': md({ id: 'H', type: 'place' }),
      '.shiro/kinds/spells.md': md({ name: 'Spells' }),
    })
    expect(result.written.length).toBeGreaterThan(0)
    await undoMerge(into, result)
    const files = (fs: MemoryFs) => Object.fromEntries([...fs.files].map(([p, f]) => [p, f.text]))
    expect(files(into)).toEqual(files(new MemoryFs(series)))
  })
})

describe('answering what differs', () => {
  const series = {
    'World/Characters/Mara.md': md(
      { id: 'S1', type: 'character', age: 27, eyes: 'grey', role: 'Keeper', title: { 1: 'Cadet' } },
      'Born on the lighthouse.',
    ),
  }
  const book = {
    'World/Characters/Mara.md': md(
      {
        id: 'B1',
        type: 'character',
        age: 29,
        eyes: 'gray',
        role: 'Warden',
        title: { 2: 'Keeper' },
      },
      'Left the island.',
    ),
  }

  it('lists the fields and notes that differ, and whether a value per book can be made', async () => {
    const plan = await planJoin(new MemoryFs(series), new MemoryFs(book), 3)
    const pair = plan.roots[0]!.pairs[0]!
    expect(pair.fields.map((f) => [f.key, f.into, f.incoming, f.perBook])).toEqual([
      ['age', 27, 29, true],
      ['eyes', 'grey', 'gray', true],
      ['role', 'Keeper', 'Warden', true],
      ['title', { 1: 'Cadet' }, { 2: 'Keeper' }, false],
    ])
    expect(pair.notes).toEqual({ into: 'Born on the lighthouse.', incoming: 'Left the island.' })
    expect(mergeCounts(plan).perBook).toBe(3)
    expect(mergeCounts(plan, { fields: { B1: { eyes: 'series', role: 'book' } } }).perBook).toBe(1)
    expect(mergeValueText({ 1: 27, 3: 29 })).toBe('1: 27; 3: 29')
    expect(mergeValueText(['[[Ines]]', '[[Pell|P]]'])).toBe('Ines, Pell')
  })

  it('keeps the series’ value, takes the book’s, or notes it, as answered', async () => {
    const { world } = await join(
      series,
      book,
      { fields: { B1: { eyes: 'series', role: 'book', title: 'book' } } },
      { number: 3 },
    )
    const mara = world.get('S1')!
    expect(mara.data.age).toEqual({ 1: 27, 3: 29 })
    expect(mara.data.eyes).toBe('grey')
    expect(mara.data.role).toBe('Warden')
    expect(mara.data.title).toEqual({ 2: 'Keeper' })
    expect(mara.body).not.toContain('eyes')
  })

  it('notes a value per book that cannot be made, even when asked for one', async () => {
    const { world } = await join(series, book, { fields: { B1: { title: 'perBook' } } })
    const mara = world.get('S1')!
    expect(mara.data.title).toEqual({ 1: 'Cadet' })
    expect(mara.body).toContain('title: {"2":"Keeper"}')
  })

  it('keeps both notes, the series’ only, or the book’s only', async () => {
    const both = await join(series, book)
    expect(both.world.get('S1')!.body).toContain('Born on the lighthouse.')
    expect(both.world.get('S1')!.body).toContain('## From Low Water\n\nLeft the island.')
    const mine = await join(series, book, {
      notes: { B1: 'series' },
      fields: { B1: { title: 'series' } },
    })
    expect(mine.world.get('S1')!.body.trim()).toBe('Born on the lighthouse.')
    const theirs = await join(series, book, {
      notes: { B1: 'book' },
      fields: { B1: { title: 'series' } },
    })
    expect(theirs.world.get('S1')!.body.trim()).toBe('Left the island.')
    // A value noted still goes to the notes, whichever notes are kept.
    const noted = await join(series, book, { notes: { B1: 'series' } })
    expect(noted.world.get('S1')!.body).toContain(
      'Born on the lighthouse.\n\n## From Low Water\n\ntitle:',
    )
  })

  it('says where an entry with several candidates disagrees with each', async () => {
    const plan = await planJoin(
      new MemoryFs({
        'World/Characters/Mara Vey.md': md({
          id: 'S1',
          type: 'character',
          aliases: ['Mara'],
          age: 27,
        }),
        'World/Characters/Mara Lind.md': md({
          id: 'S2',
          type: 'character',
          aliases: ['Mara'],
          age: 29,
        }),
      }),
      new MemoryFs({ 'World/Characters/Mara.md': md({ id: 'B1', type: 'character', age: 29 }) }),
    )
    const c = plan.roots[0]!.choices[0]!
    expect(c.conflicts.S1!.fields.map((f) => f.key)).toEqual(['age'])
    expect(c.conflicts.S2!.fields).toEqual([])
    expect(mergeCounts(plan, { pick: { B1: 'S1' } }).perBook).toBe(1)
  })
})

describe('the book’s own ids', () => {
  const ledger = (scope: string, readings: unknown[]) => JSON.stringify({ v: 1, scope, readings })

  it('points readings, entry ledgers and bookmarks at the series’ ids, and can put them back', async () => {
    const about = {
      by: 'shiro/cast',
      subject: 'entry:B1',
      key: 'mood',
      value: 'tired',
      quote: 'She sat.',
    }
    const place = {
      by: 'shiro/place',
      subject: 'scene',
      key: 'place',
      value: 'entry:H',
      quote: 'At the harbour.',
    }
    const fs: VaultFs & MemoryFs = new MemoryFs({
      '.shiro/ledger/SC1.json': ledger('SC1', [
        { ...about, id: readingId(about), state: 'rejected' },
        { ...place, id: readingId(place), state: 'kept' },
        { id: 'rstub', by: 'x', subject: 'entry:B1', key: 'age', state: 'kept', kept: 'entry' },
      ]),
      '.shiro/ledger/entry-B1.json': ledger('entry-B1', [
        { id: 'r1', by: 'x', subject: 'entry:B1', key: 'k', state: 'found' },
      ]),
      '.shiro/bookmarks.json': JSON.stringify([
        { kind: 'entry', id: 'B1' },
        { kind: 'board', id: 'MB' },
        { kind: 'doc', id: 'SC1' },
      ]),
      '.shiro/world-scan.json': '{}',
      '.shiro/findings.json': JSON.stringify({
        v: 1,
        results: { 'knowledge-review': { findings: [{ id: 'f', subjects: ['B1', 'X'] }] } },
      }),
      '.shiro/conversations/c1.json': JSON.stringify({
        pinned: [{ kind: 'entry', id: 'B1', label: 'Mara' }],
        excluded: ['H'],
      }),
      'Notes/Idea.md': md({ id: 'N1', links: ['SC1', 'B1'] }, 'An idea.'),
      '.shiro/index/world/e.B1.bin': 'x',
    })
    const before = Object.fromEntries([...fs.files].map(([p, f]) => [p, f.text]))
    const ids = new Map([
      ['B1', 'S1'],
      ['H', 'H2'],
    ])
    const r = await rewriteEntryIds(fs, ids, new Map([['MB', 'MB2']]))
    const scene = parseLedger(await fs.read('.shiro/ledger/SC1.json'))
    const moved = { ...about, subject: 'entry:S1' }
    expect(scene.readings).toContainEqual({ ...moved, id: readingId(moved), state: 'rejected' })
    const there = { ...place, value: 'entry:H2' }
    expect(scene.readings).toContainEqual({ ...there, id: readingId(there), state: 'kept' })
    expect(scene.readings).toContainEqual(
      expect.objectContaining({ id: 'rstub', subject: 'entry:S1' }),
    )
    expect(await fs.exists('.shiro/ledger/entry-B1.json')).toBe(false)
    const own = parseLedger(await fs.read('.shiro/ledger/entry-S1.json'))
    expect(own.scope).toBe('entry-S1')
    expect(own.readings[0]).toMatchObject({ subject: 'entry:S1' })
    expect(JSON.parse(await fs.read('.shiro/bookmarks.json'))).toEqual([
      { kind: 'entry', id: 'S1' },
      { kind: 'board', id: 'MB2' },
      { kind: 'doc', id: 'SC1' },
    ])
    expect(await fs.exists('.shiro/world-scan.json')).toBe(false)
    const findings = JSON.parse(await fs.read('.shiro/findings.json'))
    expect(findings.results['knowledge-review'].findings[0].subjects).toEqual(['S1', 'X'])
    const talk = JSON.parse(await fs.read('.shiro/conversations/c1.json'))
    expect(talk.pinned[0].id).toBe('S1')
    expect(talk.excluded).toEqual(['H2'])
    expect(await fs.read('Notes/Idea.md')).toContain('- S1')
    expect(await fs.exists('.shiro/index/world/e.B1.bin')).toBe(false)

    await undoRewrite(fs, r)
    // The search index is a cache: it is made again, not put back.
    delete before['.shiro/index/world/e.B1.bin']
    expect(Object.fromEntries([...fs.files].map(([p, f]) => [p, f.text]))).toEqual(before)
  })
})

describe('the heading over a book’s notes', () => {
  it('is in the book’s language', () => {
    expect(notesHeading('Low Water')).toBe('From Low Water')
    expect(notesHeading('Marée basse', 'fr')).toBe('Dans Marée basse')
  })
})
