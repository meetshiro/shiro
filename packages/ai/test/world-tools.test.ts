import { readLexicon, readRelationVocab } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  applyAll,
  imageAspect,
  projectCard,
  newChangeSet,
  runTool,
  undoChangeSet,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

type B = Awaited<ReturnType<typeof makeBook>>

function toolCtx(book: B, mode: ToolCtx['mode'] = 'auto'): ToolCtx {
  return {
    book,
    mode,
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
  }
}

/** Runs a tool the writer already said yes to. */
const yes = (b: B, name: string, input: Record<string, unknown>) =>
  runTool(name, input, { ...toolCtx(b), approved: [{ tool: name, input }] })

// A 4×3 PNG header, enough for its size.
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 4,
  0, 0, 0, 3, 8, 6, 0, 0, 0,
])

describe('World tools: entries', () => {
  it('creates an entry on a shelf with aliases, lists it, and undoes it', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    await runTool(
      'entries',
      {
        action: 'create',
        name: 'Teodor Vey',
        kind: 'character',
        shelf: 'House Vey',
        aliases: ['Teo'],
        fields: { age: 54, wants: 'The sluices kept' },
      },
      ctx,
    )
    const e = b.world!.find('Teo')!
    expect(e).toMatchObject({ kind: 'character', folder: 'Characters', shelf: 'House Vey' })
    expect(e.data.age).toBe(54)
    const list = await runTool('entries', { action: 'list', shelf: 'House Vey' }, ctx)
    expect(list.content).toContain('Teodor Vey')
    expect(list.content).not.toContain('Mara Vey')
    await undoChangeSet(b, ctx.changes)
    expect(b.world!.find('Teodor Vey')).toBeUndefined()
  })

  it('clears fields, replaces notes and sets what Shiro sees, and undo brings back the old', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    await b.world!.update(b.world!.find('Mara Vey')!.id, {}, 'Old notes.')
    await runTool(
      'entries',
      {
        action: 'update',
        name: 'Mara',
        fields: { role: null, voice: 'Clipped' },
        notes: 'New notes.',
        notes_mode: 'replace',
        include: 'always',
        aliases: ['Mara', 'the Keeper'],
      },
      ctx,
    )
    let e = b.world!.find('Mara Vey')!
    expect(e.data.role).toBeUndefined()
    expect(e.data.voice).toBe('Clipped')
    expect(e.body.trim()).toBe('New notes.')
    expect(e.include).toBe('always')
    expect(e.aliases).toEqual(['Mara', 'the Keeper'])
    await undoChangeSet(b, ctx.changes)
    e = b.world!.find('Mara Vey')!
    expect(e.data.role).toBe('Keeper')
    expect(e.data.voice).toBeUndefined()
    expect(e.include).toBe('mentioned')
    expect(e.body.trim()).toBe('Old notes.')
  })

  it('proposes in Manual and lands on Apply', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b, 'manual')
    const r = await runTool(
      'entries',
      { action: 'update', name: 'Joss Tamberlane', fields: { role: 'Ferryman' } },
      ctx,
    )
    expect(r.content).toMatch(/^Proposed/)
    expect(b.world!.find('Joss')!.data.role).toBeUndefined()
    await applyAll(b, ctx.changes)
    expect(b.world!.find('Joss')!.data.role).toBe('Ferryman')
  })

  it('links with a position and keeps the other relations whole; unlinks', async () => {
    const b = await makeBook()
    const w = b.world!
    await w.update(w.find('Mara Vey')!.id, {
      relations: [{ to: '[[Port Laurent]]', kind: 'lives in', from: 'book:1', until: 'book:2' }],
    })
    const ctx = toolCtx(b)
    await runTool(
      'entries',
      {
        action: 'link',
        name: 'Mara Vey',
        to: 'Joss',
        relation: 'sworn to',
        from: 'book:1',
        relation_type: 'ally',
        inverse: 'sworn to',
      },
      ctx,
    )
    let rel = w.find('Mara Vey')!.relations
    expect(rel).toEqual([
      { to: 'Port Laurent', kind: 'lives in', from: 'book:1', until: 'book:2' },
      { to: 'Joss Tamberlane', kind: 'sworn to', from: 'book:1' },
    ])
    expect((await readRelationVocab(w)).labels).toContainEqual({
      label: 'sworn to',
      type: 'ally',
      inverse: 'sworn to',
    })
    const missing = await runTool(
      'entries',
      { action: 'link', name: 'Mara Vey', to: 'Nobody', relation: 'knows' },
      ctx,
    )
    expect(missing.isError).toBe(true)
    await runTool('entries', { action: 'unlink', name: 'Mara Vey', to: 'Port Laurent' }, ctx)
    rel = w.find('Mara Vey')!.relations
    expect(rel.map((r) => r.to)).toEqual(['Joss Tamberlane'])
  })

  it('renames in Auto, and asks before moving or trashing', async () => {
    const b = await makeBook()
    const w = b.world!
    const r = await runTool(
      'entries',
      { action: 'rename', name: 'Port Laurent', new_name: 'Port Laurence' },
      toolCtx(b),
    )
    expect(r.content).toContain('links to it follow')
    expect(w.find('Port Laurence')).toBeTruthy()
    const ask = toolCtx(b)
    await runTool('entries', { action: 'trash', name: 'Port Laurence' }, ask)
    expect(ask.pause?.question).toContain('trash')
    expect(w.find('Port Laurence')).toBeTruthy()
    await yes(b, 'entries', { action: 'move', name: 'Joss', folder: 'Places', shelf: 'Docks' })
    expect(w.find('Joss')).toMatchObject({ kind: 'place', folder: 'Places', shelf: 'Docks' })
    await yes(b, 'entries', { action: 'trash', name: 'Port Laurence' })
    expect(w.find('Port Laurence')).toBeUndefined()
  })

  it('a renamed entry keeps its role in the cast', async () => {
    const b = await makeBook()
    await runTool('entries', { action: 'cast', name: 'Joss', role: 'supporting' }, toolCtx(b))
    expect(b.cast).toContainEqual({ entry: 'Joss Tamberlane', role: 'supporting' })
    await runTool(
      'entries',
      { action: 'rename', name: 'Joss Tamberlane', new_name: 'Joss Tamber' },
      toolCtx(b),
    )
    expect(b.cast).toContainEqual({ entry: 'Joss Tamber', role: 'supporting' })
    expect(b.cast.some((c) => c.entry === 'Joss Tamberlane')).toBe(false)
    expect(b.vault.project.cast).toContainEqual({ entry: 'Joss Tamber', role: 'supporting' })
  })

  it('never touches a locked entry or one hidden from Shiro', async () => {
    const b = await makeBook()
    const w = b.world!
    await w.update(w.find('Joss')!.id, { locked: true })
    await w.update(w.find('Port Laurent')!.id, { include: 'never' })
    const ctx = toolCtx(b)
    const locked = await runTool('entries', { action: 'trash', name: 'Joss' }, ctx)
    expect(locked.content).toContain('locked')
    const hidden = await runTool('entries', { action: 'update', name: 'Port Laurent' }, ctx)
    expect(hidden.isError).toBe(true)
  })

  it('tells the agent, with the id, when its create or update hides an entry from Shiro', async () => {
    const b = await makeBook()
    const w = b.world!
    const ctx = toolCtx(b)
    const made = await runTool(
      'entries',
      { action: 'create', name: 'The Drowned Bell', kind: 'item', include: 'never' },
      ctx,
    )
    const bell = w.find('The Drowned Bell')!
    expect(bell.include).toBe('never')
    expect(made.content).toMatch(/hidden from Shiro/)
    expect(made.content).toContain(bell.id)
    expect(made.content).toMatch(/only the writer/i)

    const port = w.find('Port Laurent')!
    const updated = await runTool(
      'entries',
      { action: 'update', name: 'Port Laurent', include: 'never' },
      ctx,
    )
    expect(w.find('Port Laurent')!.include).toBe('never')
    expect(updated.content).toMatch(/hidden from Shiro/)
    expect(updated.content).toContain(port.id)

    // In Manual it waits for the writer, and says so.
    const proposed = await runTool(
      'entries',
      { action: 'create', name: 'The Tide Ledger', kind: 'item', include: 'never' },
      toolCtx(b, 'manual'),
    )
    expect(proposed.content).toMatch(/Once the writer applies it, The Tide Ledger is hidden/)

    // An entry left as it was says nothing about hiding.
    const plain = await runTool('entries', { action: 'update', name: 'Joss', notes: 'Tall.' }, ctx)
    expect(plain.content).not.toMatch(/hidden from Shiro/)
  })

  it('refuses a name held by a hidden entry without telling anything of it', async () => {
    const b = await makeBook()
    const w = b.world!
    // Hidden two ways: never included, and first appearing in a later book of the series.
    await w.create(
      'group',
      'The Saltwater Guild',
      { include: 'never', aliases: ['the Guild'], motto: 'Brine remembers' },
      { shelf: 'Secret societies' },
    )
    await w.update(w.find('The Saltwater Guild')!.id, {}, 'They drowned the old harbour master.')
    await w.create('place', 'Cinder Reach', { first_book: 2, aliases: ['the Reach'] })
    await w.update(w.find('Cinder Reach')!.id, {}, 'A volcanic island to the south.')
    const ctx = toolCtx(b)
    const tries = [
      { name: 'The Saltwater Guild', kind: 'character' },
      { name: 'the guild', kind: 'place' },
      { name: 'Cinder Reach', kind: 'item' },
      { name: 'THE REACH' },
    ]
    for (const t of tries) {
      const r = await runTool('entries', { action: 'create', ...t }, ctx)
      expect(r.content).toContain(t.name)
      expect(r.content).toMatch(/hidden from Shiro/)
      expect(r.content).not.toMatch(/Use update/)
      // Nothing of the hidden entry: its kind, folder, shelf, file, other names, fields or notes.
      for (const leak of [
        'group',
        'Groups',
        'Secret societies',
        'Saltwater',
        'Guild',
        'Brine',
        'drowned',
        'harbour master',
        'Cinder',
        'Reach',
        'volcanic',
        'Places',
        'first_book',
        'book 2',
        '.md',
      ])
        if (!t.name.toLowerCase().includes(leak.toLowerCase()))
          expect(r.content.toLowerCase()).not.toContain(leak.toLowerCase())
      expect(r.content).not.toMatch(/alias/i)
    }
    // No duplicate name was made.
    expect(w.list().filter((e) => e.name === 'The Saltwater Guild')).toHaveLength(1)
    expect(w.list().filter((e) => e.name === 'Cinder Reach')).toHaveLength(1)
    expect(
      w
        .list()
        .some((e) => /guild|reach/i.test(e.name) && e.include !== 'never' && !e.data.first_book),
    ).toBe(false)
    // From a scene kept in the book: the same answer.
    const kept = await runTool(
      'entries',
      { action: 'create', from_scene: 'The Harbour', name: 'the Guild', keep: true },
      ctx,
    )
    expect(kept.content).toMatch(/hidden from Shiro/)
    expect(kept.content).not.toMatch(/Saltwater|group|drowned/i)
    // A visible entry with the name keeps its answer.
    const seen = await runTool('entries', { action: 'create', name: 'Mara', kind: 'place' }, ctx)
    expect(seen.content).toBe('Mara already exists. Use update.')
  })

  it('keeps the scene in the book when its entry could not be made', async () => {
    const b = await makeBook()
    await b.world!.create('group', 'The Saltwater Guild', { include: 'never' })
    const r = await yes(b, 'entries', {
      action: 'create',
      from_scene: 'The Wheelhouse',
      name: 'The Saltwater Guild',
    })
    expect(r.content).toMatch(/hidden from Shiro/)
    expect(r.content).not.toMatch(/left the book/)
    expect(b.vault.documents().some((n) => n.title === 'The Wheelhouse')).toBe(true)
  })

  it('refuses a rename, a copy or an alias that a hidden entry holds, telling nothing of it', async () => {
    const b = await makeBook()
    const w = b.world!
    // Hidden two ways: never included, and first appearing in a later book of the series.
    await w.create(
      'group',
      'The Saltwater Guild',
      { include: 'never', aliases: ['the Guild'], motto: 'Brine remembers' },
      { shelf: 'Secret societies' },
    )
    await w.update(w.find('The Saltwater Guild')!.id, {}, 'They drowned the old harbour master.')
    await w.create('place', 'Cinder Reach', { first_book: 2, aliases: ['the Reach'] })
    await w.update(w.find('Cinder Reach')!.id, {}, 'A volcanic island to the south.')
    const ctx = toolCtx(b)
    const tries = ['The Saltwater Guild', 'the guild', 'Cinder Reach', 'THE REACH']
    for (const name of tries) {
      const answers = [
        await runTool('entries', { action: 'rename', name: 'Port Laurent', new_name: name }, ctx),
        await runTool(
          'entries',
          { action: 'duplicate', name: 'Port Laurent', new_name: name },
          ctx,
        ),
        await runTool(
          'entries',
          { action: 'update', name: 'Port Laurent', aliases: ['the Port', name] },
          ctx,
        ),
      ]
      for (const r of answers) {
        expect(r.isError).toBe(true)
        expect(r.content).toBe(
          `The name ${name} belongs to an entry hidden from Shiro. Choose another name, or ask the writer.`,
        )
      }
    }
    // Nothing changed: Port Laurent keeps its name and no alias, and no copy was made.
    const port = w.find('Port Laurent')!
    expect(port.name).toBe('Port Laurent')
    expect(port.aliases).toEqual([])
    expect(w.list().filter((e) => /guild|reach/i.test(e.name))).toHaveLength(2)
    // An entry Shiro sees keeps the answer it had, and a free name goes through.
    const seen = await runTool(
      'entries',
      { action: 'rename', name: 'Port Laurent', new_name: 'Mara' },
      ctx,
    )
    expect(seen.content).toBe('Mara is already an entry.')
    const seenAlias = await runTool(
      'entries',
      { action: 'update', name: 'Port Laurent', aliases: ['Joss'] },
      ctx,
    )
    expect(seenAlias.content).toBe('Joss is already an entry.')
    const own = await runTool(
      'entries',
      { action: 'update', name: 'Mara Vey', aliases: ['Mara', 'the Keeper'] },
      ctx,
    )
    expect(own.isError).toBeFalsy()
    expect(w.find('the Keeper')?.name).toBe('Mara Vey')
  })

  it('adds a source from BibTeX', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    const r = await runTool(
      'entries',
      {
        action: 'create',
        citation:
          '@book{carson1962, title={Silent Spring}, author={Carson, Rachel}, year={1962}, publisher={Houghton Mifflin}}',
      },
      ctx,
    )
    expect(r.isError).toBeFalsy()
    const e = b.world!.find('Silent Spring')!
    expect(e.kind).toBe('source')
    expect(e.data.key).toBe('carson1962')
    expect((e.data.csl as { title: string }).title).toBe('Silent Spring')
  })
})

describe('World tools: folders, media, maps, style sheet', () => {
  it('makes folders and shelves, and removing a shelf moves its entries up', async () => {
    const b = await makeBook()
    const w = b.world!
    await yes(b, 'folders', { action: 'create_folder', folder: 'Ships' })
    expect(w.folders()).toContain('Ships')
    await yes(b, 'folders', { action: 'create_shelf', folder: 'character', name: 'House Vey' })
    await yes(b, 'entries', { action: 'move', name: 'Mara', shelf: 'House Vey' })
    expect(w.find('Mara')!.shelf).toBe('House Vey')
    const ask = toolCtx(b)
    await runTool(
      'folders',
      { action: 'remove_shelf', folder: 'Characters', shelf: 'House Vey' },
      ask,
    )
    expect(ask.pause).toBeTruthy()
    await yes(b, 'folders', { action: 'remove_shelf', folder: 'Characters', shelf: 'House Vey' })
    expect(w.find('Mara')!.shelf).toBe('')
    const list = await runTool('folders', { action: 'list' }, toolCtx(b))
    expect(list.content).toContain('Ships (custom, 0 entries)')
  })

  it('handles folders at any depth, root pages, sorts and order like the outline', async () => {
    const b = await makeBook()
    const w = b.world!
    await yes(b, 'folders', { action: 'create', path: 'character', name: 'House Vey' })
    await yes(b, 'folders', { action: 'create', path: 'Characters/House Vey', name: 'Cadets' })
    expect(w.allFolders()).toContain('Characters/House Vey/Cadets')
    await yes(b, 'entries', { action: 'move', name: 'Mara', at: 'Characters/House Vey/Cadets' })
    expect(w.find('Mara')).toMatchObject({ folder: 'Characters', shelf: 'House Vey/Cadets' })

    // A page with no kind at the root, then turned into a place.
    await runTool('entries', { action: 'create', name: 'Loose ends', at: '/' }, toolCtx(b))
    expect(w.find('Loose ends')).toMatchObject({ folder: '', kind: 'custom' })
    await yes(b, 'entries', { action: 'turn_into', name: 'Loose ends', kind: 'place' })
    expect(w.find('Loose ends')).toMatchObject({ folder: 'Places', kind: 'place' })
    await yes(b, 'entries', { action: 'duplicate', name: 'Loose ends' })
    expect(w.find('Loose ends copy')?.kind).toBe('place')

    // A kind's folder stays; one of the writer's moves, renames and goes.
    const kindMove = await yes(b, 'folders', { action: 'move', path: 'Characters', to: 'Places' })
    expect(kindMove.isError).toBe(true)
    await yes(b, 'folders', { action: 'create', name: 'Ships' })
    await yes(b, 'folders', { action: 'move', path: 'Ships', to: 'Places' })
    expect(w.allFolders()).toContain('Places/Ships')
    await yes(b, 'folders', { action: 'rename', path: 'Places/Ships', name: 'Boats' })
    expect(w.allFolders()).toContain('Places/Boats')
    const ask = toolCtx(b)
    await runTool('folders', { action: 'remove', path: 'Places/Boats' }, ask)
    expect(ask.pause).toBeTruthy()
    await yes(b, 'folders', { action: 'remove', path: 'Places/Boats' })
    expect(w.allFolders()).not.toContain('Places/Boats')

    // Sorting and an order of one's own.
    await yes(b, 'folders', { action: 'sort', path: 'Places', sort: 'name', reverse: true })
    expect(w.orderOf('Places')).toMatchObject({ sort: 'name', reverse: true })
    await yes(b, 'folders', { action: 'order', path: '/', names: ['Places', 'Characters'] })
    expect(w.orderOf('')).toMatchObject({ sort: 'own', order: ['f:Places', 'f:Characters'] })
    await yes(b, 'folders', { action: 'sort', all: true, sort: 'edited' })
    expect(w.orderOf('Characters/House Vey').sort).toBe('edited')
    const list = await runTool('folders', { action: 'list' }, toolCtx(b))
    expect(list.content).toContain('Characters/House Vey/Cadets (character, 1 entries, by edited)')
  })

  it('puts a chat upload on an entry as its main image, and boards hold tiles', async () => {
    const b = await makeBook()
    const w = b.world!
    const up = await w.createBoard('Uploads')
    await w.addToBoard(up.id, 'mara.png', PNG)
    const ctx = toolCtx(b)
    await runTool('entries', { action: 'list' }, ctx)
    const r = await runTool('media', { action: 'main', entry: 'Mara', file: 'mara' }, ctx)
    expect(r.isError).toBeFalsy()
    expect(w.find('Mara')!.media[0]).toMatch(/mara\.png$/)
    await yes(b, 'media', { action: 'create_board', name: 'Harbour', links: ['Port Laurent'] })
    await yes(b, 'media', {
      action: 'add_to_board',
      board: 'Harbour',
      file: 'mara',
      caption: 'Quay',
    })
    const harbour = w.boards.find((x) => x.name === 'Harbour')!
    expect(harbour.links).toEqual(['Port Laurent'])
    expect(harbour.items.map((x) => x.caption)).toEqual(['Quay'])
    const manual = toolCtx(b, 'manual')
    await runTool('media', { action: 'remove_tile', board: 'Harbour', item: 'Quay' }, manual)
    expect(manual.pause).toBeTruthy()
  })

  it('makes a map, pins and routes entries, and measures them', async () => {
    const b = await makeBook()
    const w = b.world!
    await w.create('place', 'Open water')
    const board = await w.createBoard('The coast')
    await w.addToBoard(board.id, 'coast.png', PNG)
    await yes(b, 'maps', { action: 'make', board: 'The coast' })
    expect(w.boards[0]!.map).toMatchObject({ aspect: 0.75 })
    await yes(b, 'maps', { action: 'scale', board: 'The coast', width: 100, unit: 'km' })
    await yes(b, 'maps', { action: 'pin', board: 'The coast', entry: 'Port Laurent', x: 0, y: 0 })
    await yes(b, 'maps', { action: 'pin', board: 'The coast', entry: 'Open water', x: 0.6, y: 0 })
    await yes(b, 'maps', {
      action: 'route',
      board: 'The coast',
      entry: 'Port Laurent',
      to: 'Open water',
      mode: 'sea',
    })
    const read = await runTool('maps', { action: 'read', board: 'The coast' }, toolCtx(b))
    expect(read.content).toContain('Port Laurent at (0%, 0%)')
    expect(read.content).toContain('Port Laurent to Open water by sea, 60 km')
    const d = await runTool(
      'maps',
      { action: 'distance', entry: 'Port Laurent', to: 'Open water' },
      toolCtx(b),
    )
    expect(d.content).toContain('60 km')
    await yes(b, 'maps', { action: 'unpin', board: 'The coast', entry: 'Open water' })
    expect(w.boards[0]!.map!.pins).toHaveLength(1)
  })

  it('reads and edits the style sheet', async () => {
    const b = await makeBook()
    await yes(b, 'style_sheet', { action: 'add', word: 'Laurentine', kind: 'invented' })
    expect(b.world!.style).toEqual([{ word: 'Laurentine', kind: 'invented' }])
    const r = await runTool('style_sheet', { action: 'read' }, toolCtx(b))
    expect(r.content).toBe('Laurentine (invented)')
    await yes(b, 'style_sheet', { action: 'remove', word: 'Laurentine' })
    expect(b.world!.style).toEqual([])
  })

  it('reads and grows an invented language; invented words ask the writer in Auto', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    await runTool(
      'entries',
      { action: 'create', name: 'Old Saltish', kind: 'language', notes: 'Verbs come last.' },
      ctx,
    )
    const add = await runTool(
      'language',
      {
        action: 'add_words',
        words: [
          { word: 'kael', pos: 'noun', meaning: 'light; the lamp', say: '/kaɪl/', loan: true },
          { word: 'sennat', pos: 'verb', meaning: 'to keep watch' },
        ],
      },
      ctx,
    )
    expect(add.isError).toBeFalsy()
    await runTool(
      'language',
      { action: 'add_sample', sample: { text: 'Kael sennat.', translation: 'Keep the light.' } },
      ctx,
    )
    const read = await runTool('language', { action: 'read', language: 'x-salt' }, ctx)
    expect(read.content).toContain('code x-salt')
    expect(read.content).toContain('kael (noun): light; the lamp [/kaɪl/]; also used in the prose')
    expect(read.content).toContain('1. Kael sennat. / light keep.watch / Keep the light.')
    expect(read.content).toContain('Verbs come last.')
    // The spellchecker knows the loanword, not the other.
    expect(b.world!.knownWords()).toContain('kael')
    expect(b.world!.knownWords()).not.toContain('sennat')

    // A word Shiro made up: in Auto it asks first, and goes in once the writer says yes.
    const coined = {
      action: 'add_words',
      coined: true,
      words: [{ word: 'varrin', meaning: 'until' }],
    }
    const ask = toolCtx(b)
    await runTool('language', coined, ask)
    expect(ask.pause?.question).toBe('Add a new word to Old Saltish: varrin (until)?')
    expect(readLexicon(b.world!.find('Old Saltish')!.data).map((w) => w.word)).not.toContain(
      'varrin',
    )
    await yes(b, 'language', coined)
    expect(readLexicon(b.world!.find('Old Saltish')!.data).map((w) => w.word)).toContain('varrin')

    // In Manual every change is a proposal.
    const manual = toolCtx(b, 'manual')
    const r = await runTool('language', { action: 'remove_words', remove: ['varrin'] }, manual)
    expect(r.content).toContain('Proposed')
    expect(readLexicon(b.world!.find('Old Saltish')!.data)).toHaveLength(3)

    await runTool('language', { action: 'remove_sample', sample_number: 1 }, ctx)
    expect(b.world!.find('Old Saltish')!.data.samples).toBeUndefined()
    const list = await runTool('language', { action: 'list' }, ctx)
    expect(list.content).toBe('Old Saltish (code x-salt): 3 words, 0 samples')
    expect(projectCard(b)).toContain('Invented languages: Old Saltish (code x-salt, 3 words)')
  })

  it('makes an image only with the app’s image model, after asking with the model named', async () => {
    const b = await makeBook()
    const none = await runTool('image', { entry: 'Mara' }, toolCtx(b))
    expect(none.isError).toBe(true)
    const images: ToolCtx['images'] = {
      model: () => 'Seedream 5 Pro',
      generate: async (prompt) => ({
        data: PNG,
        ext: 'png',
        made: { provider: 'replicate', model: 'bytedance/seedream-5-pro', prompt, seed: 1 },
      }),
    }
    const ask = { ...toolCtx(b), images }
    await runTool('image', { entry: 'Mara' }, ask)
    expect(ask.pause?.question).toContain('with Seedream 5 Pro')
    expect(ask.pause?.question).not.toMatch(/\$|credit/)
    const input = { entry: 'Mara' }
    await runTool('image', input, { ...toolCtx(b), images, approved: [{ tool: 'image', input }] })
    const e = b.world!.find('Mara')!
    expect(e.media[0]).toMatch(/Mara Vey portrait\.png$/)
    expect(await b.world!.fs.exists(`${e.media[0]}.json`)).toBe(true)
  })

  it('reads an image’s shape from its header', () => {
    expect(imageAspect(PNG)).toBe(0.75)
    expect(imageAspect(new Uint8Array([1, 2, 3]))).toBeNull()
  })
})

describe('World tools: diagrams and mind maps', () => {
  it('makes a mind map and a diagram as pages, lists and reads them, and keeps them out of mentions', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    await runTool(
      'entries',
      {
        action: 'create',
        name: 'The Accord',
        kind: 'mindmap',
        notes: '# The Accord\n\n- Who\n  - [[Mara Vey]]\n- Why\n',
      },
      ctx,
    )
    await runTool('entries', { action: 'create', name: 'Houses', kind: 'mindmap' }, ctx)
    await runTool(
      'entries',
      {
        action: 'create',
        name: 'Flood plan',
        kind: 'diagram',
        notes: '```mermaid\nflowchart LR\n  A --> B\n```\n',
      },
      ctx,
    )
    const map = b.world!.find('The Accord')!
    expect(map).toMatchObject({ kind: 'mindmap', folder: 'Mind maps' })
    expect(b.world!.find('Houses')!.body).toBe('# Houses\n')
    expect(b.world!.find('Flood plan')).toMatchObject({ kind: 'diagram', folder: 'Diagrams' })
    // Pages are not entries of the story: mentions and context leave them out.
    expect(b.world!.list().some((e) => e.kind === 'mindmap' || e.kind === 'diagram')).toBe(false)
    const list = await runTool('entries', { action: 'list', kind: 'mindmap' }, ctx)
    expect(list.content).toContain('The Accord')
    const read = await runTool('read', { what: 'entry', id: 'The Accord' }, ctx)
    expect(read.content).toContain('[[Mara Vey]]')
    await runTool(
      'entries',
      { action: 'update', name: 'The Accord', notes: '# The Accord\n\n- Who\n- Where\n' },
      ctx,
    )
    expect(b.world!.find('The Accord')!.body).toContain('- Where')
  })
})

describe('what the writer changed since Shiro’s change', () => {
  it('stays when a waiting entry proposal is applied', async () => {
    const b = await makeBook()
    const w = b.world!
    const mara = w.find('Mara Vey')!
    const ctx = toolCtx(b, 'manual')
    await runTool('entries', { action: 'update', name: 'Mara Vey', fields: { eyes: 'grey' } }, ctx)
    await w.update(mara.id, { role: 'Harbour master' }, 'She limps since the wreck of the Anne.')
    expect(await applyAll(b, ctx.changes)).toMatchObject({ applied: 1, stale: 0 })
    const now = w.get(mara.id)!
    expect(now.data).toMatchObject({ eyes: 'grey', role: 'Harbour master' })
    expect(now.body).toContain('She limps since the wreck')
  })

  it('a proposal goes stale when the writer changed the very field it sets', async () => {
    const b = await makeBook()
    const w = b.world!
    const mara = w.find('Mara Vey')!
    const ctx = toolCtx(b, 'manual')
    await runTool('entries', { action: 'update', name: 'Mara Vey', fields: { eyes: 'grey' } }, ctx)
    await w.update(mara.id, { eyes: 'green' })
    expect(await applyAll(b, ctx.changes)).toMatchObject({ applied: 0, stale: 1 })
    expect(w.get(mara.id)!.data.eyes).toBe('green')
  })

  it('two proposals on one entry in one turn both land', async () => {
    const b = await makeBook()
    const w = b.world!
    const mara = w.find('Mara Vey')!
    const ctx = toolCtx(b, 'manual')
    await runTool('entries', { action: 'update', name: 'Mara Vey', fields: { eyes: 'grey' } }, ctx)
    await runTool('entries', { action: 'update', name: 'Mara Vey', notes: 'She limps.' }, ctx)
    expect(await applyAll(b, ctx.changes)).toMatchObject({ applied: 2 })
    const now = w.get(mara.id)!
    expect(now.body).toContain('She limps.')
    expect(now.data.eyes).toBe('grey')
  })

  it('stays when Shiro’s change to an entry is undone', async () => {
    const b = await makeBook()
    const w = b.world!
    const mara = w.find('Mara Vey')!
    const ctx = toolCtx(b, 'auto')
    await runTool('entries', { action: 'update', name: 'Mara Vey', fields: { eyes: 'grey' } }, ctx)
    await w.update(mara.id, {}, 'She limps since the wreck of the Anne.')
    ctx.changes.state = 'applied'
    expect(await undoChangeSet(b, ctx.changes)).toEqual({ undone: 1, kept: 0 })
    const now = w.get(mara.id)!
    expect(now.body).toContain('She limps since the wreck')
    expect(now.data.eyes).toBeUndefined()
    // Notes Shiro wrote and the writer then rewrote are the writer's: undo keeps them and says so.
    const again = toolCtx(b, 'auto')
    await runTool('entries', { action: 'update', name: 'Mara Vey', notes: 'Shiro’s notes.' }, again)
    await w.update(mara.id, {}, 'The writer’s own notes.')
    again.changes.state = 'applied'
    expect(await undoChangeSet(b, again.changes)).toEqual({ undone: 0, kept: 1 })
    expect(w.get(mara.id)!.body).toContain('The writer’s own notes.')
  })

  it('stays when Shiro’s change to a scene’s details is undone', async () => {
    const b = await makeBook()
    const id = b.vault.scenes().find((s) => s.title === 'The Wheelhouse')!.id
    const ctx = toolCtx(b, 'auto')
    await runTool(
      'structure',
      { action: 'set', scene: id, fields: { synopsis: 'Rousse steers.', pov: 'Rousse' } },
      ctx,
    )
    await b.vault.updateMeta(id, { synopsis: 'The writer’s own, longer synopsis.' })
    ctx.changes.state = 'applied'
    const r = await undoChangeSet(b, ctx.changes)
    expect(r.kept).toBe(1)
    const meta = b.vault.node(id)!.meta
    expect(meta.synopsis).toBe('The writer’s own, longer synopsis.')
    // The detail the writer left as Shiro set it went back.
    expect(meta.pov).not.toBe('Rousse')
  })
})
