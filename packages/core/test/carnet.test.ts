import { describe, expect, it } from 'vitest'
import {
  carnetFiles,
  duplicateVault,
  fileCapture,
  findInPages,
  replaceAllInPages,
  importCarnet,
  listInbox,
  homeLens,
  isCarnet,
  isCarnetDoc,
  isCarnetPage,
  manuscriptWords,
  MemoryBlobStore,
  Y,
  YDocFs,
  isLensFor,
  kindForFolder,
  kindsOn,
  lensesFor,
  listTrash,
  MemoryFs,
  notebookRoot,
  parseFile,
  relink,
  typeOf,
  Vault,
  World,
  type ProjectFile,
} from '../src'

/** An Obsidian vault as a writer has it: folders of their own, one named like a kind. */
const obsidian = () =>
  new MemoryFs({
    '.obsidian/app.json': '{}',
    'Welcome.md': '# Hi\n\nSee [[Ideas/Plan]].',
    'Ideas/Plan.md': 'The plan.',
    'Ideas/Wall.md': '---\ntype: whiteboard\ncanvas: Wall.canvas\n---\n',
    'Ideas/Wall.canvas': '{\n\t"nodes": [],\n\t"edges": []\n}\n',
    'Characters/Not a character.md': 'Just a note in a folder named Characters.',
    'Journal/2026/2026-12-06.md': '---\ntype: character\nname: Mara\n---\nMara, in my journal.',
    'Journal/Map.md': '---\ntype: mindmap\n---\n# Centre\n\n- One\n',
    'Manuscript/Draft.md': 'A folder named Manuscript, in a Carnet: the writer’s.',
    'Inbox/2026-12-06 0900 Thought.md':
      '---\ntype: capture\nat: 2026-12-06T09:00:00.000Z\n---\nA thought.',
  })

describe('the Carnet type', () => {
  it('has one lens of its own, and books keep theirs', () => {
    expect(lensesFor('carnet')).toEqual(['world'])
    expect(homeLens('carnet')).toBe('world')
    expect(isLensFor('carnet', 'write')).toBe(false)
    // Its settings, reached from its settings button: not in the rail.
    expect(isLensFor('carnet', 'publish')).toBe(true)
    expect(lensesFor('novel')).toEqual(['board', 'write', 'world', 'publish'])
    expect(homeLens('memoir')).toBe('write')
  })

  it('comes from `kind` in project.json, before any book setting', () => {
    expect(typeOf({ kind: 'carnet', fiction: false, genre: 'memoir' })).toBe('carnet')
    expect(typeOf({ fiction: false, genre: 'memoir' })).toBe('memoir')
    expect(isCarnet({ kind: 'carnet' })).toBe(true)
    expect(isCarnet('novel')).toBe(false)
    expect(notebookRoot({ kind: 'carnet' })).toBe('')
    expect(notebookRoot({ fiction: true })).toBe('World')
  })

  it('always has mind maps and diagrams, whatever its extensions', () => {
    expect(kindsOn({ kind: 'carnet', extensions: [] })).toEqual([
      'diagram',
      'mindmap',
      'picture',
      'custom',
    ])
    expect(kindsOn({ extensions: [] })).toEqual(['picture', 'custom'])
  })
})

describe('making a Carnet', () => {
  it('writes a Carnet project.json at schema 3, the Inbox and its first page, nothing else', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'Garden',
      type: 'carnet',
      language: 'fr',
      welcome: { title: 'Bienvenue', body: 'Un carnet.' },
    })
    expect(v.isCarnet).toBe(true)
    const p = JSON.parse(await fs.read('.shiro/project.json')) as ProjectFile
    expect(p).toMatchObject({ kind: 'carnet', title: 'Garden', language: 'fr', schema: 3 })
    expect(p).not.toHaveProperty('fiction')
    expect(p).not.toHaveProperty('genre')
    expect(p.extensions).toEqual([])
    for (const d of ['Manuscript', 'Notes', 'World', 'Research', 'Templates'])
      expect(await fs.exists(d)).toBe(false)
    expect(await fs.exists('Inbox')).toBe(true)
    expect(parseFile(await fs.read('Bienvenue.md')).body.trim()).toBe('Un carnet.')
    expect(typeOf(v.project)).toBe('carnet')
    expect(v.words).toBe(0)
    expect(v.newerSchema).toBe(false)
  })
})

describe('opening a folder', () => {
  it('guesses a Carnet for an Obsidian vault or a folder with no Manuscript', async () => {
    expect(await kindForFolder(obsidian())).toBe('carnet')
    expect(await kindForFolder(new MemoryFs({ 'a.md': 'x' }))).toBe('carnet')
    expect(await kindForFolder(new MemoryFs({ 'Manuscript/1.md': 'x' }))).toBe('book')
    expect(await kindForFolder(new MemoryFs({ '.shiro/project.json': '{"kind":"carnet"}' }))).toBe(
      'carnet',
    )
  })

  it('opens an Obsidian vault as a Carnet without touching a file of it', async () => {
    const fs = obsidian()
    const before = new Map([...fs.files].map(([k, f]) => [k, f.text]))
    const v = await Vault.open(fs, 'Vault', { kind: 'carnet' })
    expect(v.isCarnet).toBe(true)
    // Not scenes: Manuscript/ in a Carnet is a folder of pages.
    expect(v.scenes()).toEqual([])
    expect(v.documents()).toEqual([])
    for (const [k, text] of before) expect(fs.files.get(k)?.text).toBe(text)
    expect([...fs.files.keys()].filter((k) => !before.has(k))).toEqual(['.shiro/project.json'])
  })

  it('still opens a plain folder as a novel when asked for a book', async () => {
    const v = await Vault.open(new MemoryFs({ 'Manuscript/One.md': 'x' }), 'Book')
    expect(v.isCarnet).toBe(false)
    expect(typeOf(v.project)).toBe('novel')
    expect(v.scenes()).toHaveLength(1)
  })
})

describe('a Carnet’s World at the root', () => {
  const open = async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    return { fs, w: await World.open(fs, '') }
  }

  it('lists every page in place; folders never set a kind, `type:` does', async () => {
    const { w } = await open()
    const by = (name: string) => w.list(undefined, { pages: true }).find((e) => e.name === name)
    expect(by('Welcome')).toMatchObject({ path: 'Welcome.md', kind: 'custom', folder: '' })
    expect(by('Plan')).toMatchObject({ kind: 'custom', folder: 'Ideas', shelf: '' })
    expect(by('Not a character')).toMatchObject({ kind: 'custom', folder: 'Characters' })
    expect(by('Mara')).toMatchObject({ kind: 'character', folder: 'Journal', shelf: '2026' })
    expect(by('Map')).toMatchObject({ kind: 'mindmap', folder: 'Journal' })
    expect(by('Wall')).toMatchObject({ kind: 'whiteboard', folder: 'Ideas' })
    expect(by('Draft')).toMatchObject({ kind: 'custom', folder: 'Manuscript' })
  })

  it('leaves the Inbox, .shiro and .obsidian out', async () => {
    const { w } = await open()
    expect(w.folders()).toEqual(['Characters', 'Ideas', 'Journal', 'Manuscript'])
    expect(w.list(undefined, { pages: true }).some((e) => e.path.startsWith('Inbox/'))).toBe(false)
  })

  it('makes pages where the writer is, the root by default', async () => {
    const { w } = await open()
    expect((await w.create('custom', 'Loose')).path).toBe('Loose.md')
    expect((await w.create('mindmap', 'Ideas map')).path).toBe('Ideas map.md')
    expect(
      (await w.create('character', 'Ilse', {}, { folder: 'Journal', shelf: '2026' })).path,
    ).toBe('Journal/2026/Ilse.md')
    const board = await w.createBoard('Pins')
    expect(board.path).toBe('Pins.board.json')
    await w.scan()
    expect(w.boards.map((b) => b.path)).toEqual(['Pins.board.json'])
  })

  it('moves a page anywhere without changing its kind', async () => {
    const { w } = await open()
    const mara = w.find('Mara')!
    const moved = await w.move(mara.id, '', 'Characters')
    expect(moved).toMatchObject({ path: 'Characters/2026-12-06.md', kind: 'character' })
    const plan = w.find('Plan')!
    expect((await w.move(plan.id, '', 'Characters')).kind).toBe('custom')
  })

  it('renames, moves and deletes folders named like kinds, at the root', async () => {
    const { fs, w } = await open()
    expect(w.isKindFolder('Characters')).toBe(false)
    expect(await w.renameFolder('Characters', 'People I made up')).toBe('People I made up')
    expect(await fs.exists('People I made up/Not a character.md')).toBe(true)
    expect(await w.moveFolder('People I made up', 'Ideas')).toBe('Ideas/People I made up')
    expect(await fs.exists('Ideas/People I made up/Not a character.md')).toBe(true)
    expect(w.find('Not a character')).toMatchObject({ folder: 'Ideas', shelf: 'People I made up' })
    await w.removeFolder('Ideas/People I made up', 'up')
    expect(w.find('Not a character')).toMatchObject({ folder: 'Ideas', shelf: '' })
  })

  it('writes its hidden files at the root, inside the project', async () => {
    const { fs, w } = await open()
    await w.createFolder('New')
    await w.setOrder('', { sort: 'name' })
    expect(await fs.exists('.order.json')).toBe(true)
  })

  it('sends pages to the trash as entries', async () => {
    const { fs, w } = await open()
    await w.trash(w.find('Plan')!.id)
    const items = await listTrash(fs)
    expect(items).toMatchObject([{ kind: 'entry', from: 'Ideas/Plan.md' }])
  })

  it('relinks inside every page, page kinds included', async () => {
    const { w } = await open()
    // A page with no id gets one at its first save: find it again by name.
    await w.update(w.find('Map')!.id, {}, '# Centre\n\n- [[Plan]]\n')
    await w.rename(w.find('Plan')!.id, 'Grand plan')
    await relink(null, w, ['Plan'], 'Grand plan')
    expect(w.find('Map')!.body).toContain('[[Grand plan]]')
  })
})

describe('a book’s World is unchanged', () => {
  it('still reads kinds from their folders and files new entries there', async () => {
    const fs = new MemoryFs({
      'World/Characters/Mara.md': 'Mara.',
      'World/Ships/Kestrel.md': 'A ship.',
    })
    const w = await World.open(fs, 'World')
    expect(w.carnet).toBe(false)
    expect(w.find('Mara')!.kind).toBe('character')
    expect(w.find('Kestrel')!.kind).toBe('custom')
    expect((await w.create('place', 'Port')).path).toBe('World/Places/Port.md')
    expect(w.isKindFolder('Characters')).toBe(true)
  })
})

describe('a Carnet’s Inbox', () => {
  it('files an item as a page in a folder, and refuses scenes and notes', async () => {
    const fs = obsidian()
    const vault = await Vault.open(fs, 'Vault', { kind: 'carnet' })
    const world = await World.open(fs, '')
    const [item] = await listInbox(fs)
    expect(item).toBeTruthy()
    await expect(
      fileCapture(item!, { to: 'note', parent: 'Notes' }, { vault, world }),
    ).rejects.toThrow(/Carnet/)
    const out = await fileCapture(
      item!,
      { to: 'entry', kind: 'custom', folder: 'Ideas' },
      { vault, world },
    )
    expect(world.get(out.id)).toMatchObject({ folder: 'Ideas', kind: 'custom' })
  })
})

describe('importing a folder as a Carnet', () => {
  it('copies every file in place, leaving .obsidian out, and makes it a Carnet', async () => {
    const files: Record<string, string> = {
      'Welcome.md': '# Hi',
      'Ideas/Plan.md': 'The plan.',
      'Ideas/Deep/Wall.canvas': '{}',
      '.obsidian/app.json': '{}',
      '.shiro/project.json': '{"title":"Old"}',
    }
    const source = {
      name: 'Vault',
      files: Object.keys(files),
      read: async (p: string) => new TextEncoder().encode(files[p]!),
    }
    expect(carnetFiles(source)).toEqual(['Welcome.md', 'Ideas/Plan.md', 'Ideas/Deep/Wall.canvas'])
    const fs = new MemoryFs()
    const v = await importCarnet(source, fs, { title: 'Garden', language: 'fr' })
    expect(v.isCarnet).toBe(true)
    expect(await fs.read('Ideas/Deep/Wall.canvas')).toBe('{}')
    expect(await fs.exists('.obsidian')).toBe(false)
    expect(JSON.parse(await fs.read('.shiro/project.json'))).toMatchObject({
      kind: 'carnet',
      title: 'Garden',
      language: 'fr',
    })
  })
})

describe('saving a page as Write saves a scene', () => {
  const open = async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    return { fs, w: await World.open(fs, '') }
  }

  it('keeps front matter changed elsewhere, adds an id and no type to a plain page', async () => {
    const { fs, w } = await open()
    const plan = w.find('Plan')!
    await fs.write('Ideas/Plan.md', '---\ntags: [later]\n---\nThe plan.')
    const r = await w.savePage(plan.id, 'The plan, longer.', { base: 'The plan.' })
    const file = parseFile(await fs.read('Ideas/Plan.md'))
    expect(file.data.tags).toEqual(['later'])
    expect(file.data).not.toHaveProperty('type')
    expect(typeof file.data.id).toBe('string')
    expect(r.entry.id).toBe(file.data.id)
    expect(file.body.trim()).toBe('The plan, longer.')
    expect(r.conflicts).toBe(0)
  })

  it('merges a text changed elsewhere since the editor read it', async () => {
    const { fs, w } = await open()
    const base = 'One.\n\nTwo.\n\nThree.\n'
    const id = (await w.savePage(w.find('Plan')!.id, base)).entry.id
    await fs.write(
      'Ideas/Plan.md',
      (await fs.read('Ideas/Plan.md')).replace('Three.', 'Three, theirs.'),
    )
    const r = await w.savePage(id, 'One, mine.\n\nTwo.\n\nThree.\n', { base })
    expect(r.theirs).toContain('Three, theirs.')
    expect(r.body).toContain('One, mine.')
    expect(r.body).toContain('Three, theirs.')
    expect(w.get(id)!.body).toContain('One, mine.')
  })

  it('keeps the kind of a page that has one', async () => {
    const { fs, w } = await open()
    await w.savePage(w.find('Mara')!.id, 'Mara, rewritten.')
    expect(parseFile(await fs.read('Journal/2026/2026-12-06.md')).data.type).toBe('character')
  })
})

describe('a page that had no id', () => {
  it('is still found by its file once its first save gives it one', async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    const w = await World.open(fs, '')
    const was = w.find('Plan')!.id
    expect(was.startsWith('path:')).toBe(true)
    const r = await w.savePage(was, 'The plan, saved.')
    expect(r.entry.id.startsWith('path:')).toBe(false)
    expect(w.get(was)?.id).toBe(r.entry.id)
    expect(await w.readPage(was)).toContain('The plan, saved.')
  })
})

describe('find and replace in a Carnet', () => {
  it('finds in every page, mind maps included, and replaces there', async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    const w = await World.open(fs, '')
    const found = findInPages(w, { query: 'centre' })
    expect(found.map((r) => r.title)).toEqual(['Map'])
    const changes: string[] = []
    const n = await replaceAllInPages(w, { query: 'plan' }, 'scheme', {
      changed: (id) => changes.push(id),
    })
    expect(n).toBeGreaterThan(0)
    expect(w.find('Plan')!.body).toContain('The scheme.')
    expect(changes.length).toBe(2)
  })
})

describe('a Carnet in Shiro Cloud', () => {
  it('knows its pages: Markdown outside the Inbox and hidden folders', () => {
    expect(isCarnetPage('Welcome.md')).toBe(true)
    expect(isCarnetPage('Journal/2026/2026-12-06.md')).toBe(true)
    expect(isCarnetPage('Manuscript/Draft.md')).toBe(true)
    expect(isCarnetPage('Inbox/2026-12-06 0900 Thought.md')).toBe(false)
    expect(isCarnetPage('.shiro/notes.md')).toBe(false)
    expect(isCarnetPage('.obsidian/x.md')).toBe(false)
    expect(isCarnetPage('Ideas/Wall.canvas')).toBe(false)
  })

  it('counts its pages’ words for the mass-drop check', async () => {
    const doc = new Y.Doc()
    const fs = new YDocFs(doc, new MemoryBlobStore())
    await Vault.create(fs, { title: 'Garden', type: 'carnet', language: 'en' })
    await fs.mkdir('Ideas')
    await fs.write('Ideas/Plan.md', '---\nid: p1\n---\nSow broad beans.\n')
    await fs.write('Inbox/Thought.md', 'Not counted here.')
    expect(isCarnetDoc(doc)).toBe(true)
    expect(manuscriptWords(doc)).toBe(3)
  })
})

describe('a vault another app wrote stays as it was written', () => {
  const vault = () =>
    new MemoryFs({
      '.obsidian/app.json': '{}',
      'Welcome.md': '# Hi\n\nSee [[Plan]] and [[Ideas/Plan]], then [[Ideas/Plan#Next|the plan]].',
      'Ideas/Plan.md': 'The plan.',
      'Dup/Plan.md': 'Another plan.',
      'Zettel/One.md': '---\nid: 202301011200\n---\nOne.',
      'Zettel/Two.md': '---\nid: 202301011300\n---\nTwo, after [[One]].',
    })
  const open = async () => {
    const fs = vault()
    const v = await Vault.open(fs, 'Vault', { kind: 'carnet' })
    return { fs, v, w: await World.open(fs, '') }
  }
  const at = (w: World, path: string) =>
    w.list(undefined, { pages: true }).find((e) => e.path === path)!

  it('keeps a number another app gave a page as its id', async () => {
    const { fs, w } = await open()
    const one = w.find('One')!
    expect(one.id).toBe('202301011200')
    await w.savePage(one.id, 'One, edited.')
    expect(parseFile(await fs.read('Zettel/One.md')).data.id).toBe(202301011200)
    await w.update(w.find('Two')!.id, { tags: ['b'] })
    const two = parseFile(await fs.read('Zettel/Two.md')).data
    expect(two.id).toBe(202301011300)
    expect(two).not.toHaveProperty('type')
  })

  it('makes a plain page with no `type:`, and adds none when it changes one', async () => {
    const { fs, w } = await open()
    const made = await w.create('custom', 'Fresh', {}, { folder: 'Ideas' })
    expect(parseFile(await fs.read(made.path)).data).not.toHaveProperty('type')
    await w.update(at(w, 'Ideas/Plan.md').id, {}, 'The plan, by Shiro.')
    expect(parseFile(await fs.read('Ideas/Plan.md')).data).not.toHaveProperty('type')
    expect((await w.create('mindmap', 'Map')).kind).toBe('mindmap')
  })

  it('follows a renamed page by itself: links by path, not the other page of its name', async () => {
    const { fs, v, w } = await open()
    const dup = at(w, 'Dup/Plan.md').id
    const plan = at(w, 'Ideas/Plan.md')
    const from = [plan.name]
    const renamed = await w.rename(plan.id, 'Scheme')
    await relink(v, w, from, 'Scheme')
    // `[[Plan]]` reached the other Plan, and still does; the links by path follow the page.
    expect((await fs.read('Welcome.md')).trim()).toBe(
      '# Hi\n\nSee [[Plan]] and [[Scheme]], then [[Scheme#Next|the plan]].',
    )
    expect(w.get(dup)?.path).toBe('Dup/Plan.md')
    // The page that only had its links rewritten keeps its front matter: none.
    expect(parseFile(await fs.read('Welcome.md')).data).toEqual({})
    // What was open under the old id still is.
    expect(w.get(plan.id)?.path).toBe(renamed.path)
    expect(w.relinked.length).toBe(1)
  })

  it('follows pages moved, and pages in a folder renamed or moved', async () => {
    const { fs, w } = await open()
    const plan = at(w, 'Ideas/Plan.md').id
    await w.renameFolder('Ideas', 'Thoughts')
    expect(await fs.read('Welcome.md')).toContain('[[Plan]] and [[Thoughts/Plan]]')
    expect(w.get(plan)?.path).toBe('Thoughts/Plan.md')
    await w.moveFolder('Thoughts', 'Zettel')
    expect(await fs.read('Welcome.md')).toContain('[[Plan]] and [[Thoughts/Plan]]')
    expect(w.get(plan)?.path).toBe('Zettel/Thoughts/Plan.md')
    await w.moveInto(plan, 'Zettel')
    expect(await fs.read('Welcome.md')).toContain('[[Plan]] and [[Zettel/Plan]]')
    expect(w.get(plan)?.path).toBe('Zettel/Plan.md')
    // A page with a name of its own is linked by it, wherever it goes.
    await w.moveInto(w.find('One')!.id, 'Dup')
    expect(await fs.read('Zettel/Two.md')).toContain('[[One]]')
  })
})

describe('a folder named Inbox of the writer’s own', () => {
  const open = async (files: Record<string, string>) => {
    const fs = new MemoryFs({
      '.obsidian/app.json': '{}',
      'A.md': 'See [[Call the plumber]].',
      ...files,
    })
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    return { fs, w: await World.open(fs, '') }
  }
  const capture = '---\ntype: capture\nat: 2026-12-06T09:00:00.000Z\n---\nA thought.'

  it('lists its pages in the outline, and only Shiro’s captures in the Inbox', async () => {
    const { fs, w } = await open({
      'Inbox/Call the plumber.md': 'A note of mine.',
      'Inbox/Later/Deeper.md': 'Deeper.',
      'Inbox/2026-12-06 0900 A thought.md': capture,
    })
    const paths = w.list(undefined, { pages: true }).map((e) => e.path)
    expect(paths).toEqual(
      expect.arrayContaining(['Inbox/Call the plumber.md', 'Inbox/Later/Deeper.md']),
    )
    expect(paths).not.toContain('Inbox/2026-12-06 0900 A thought.md')
    expect(w.folders()).toContain('Inbox')
    expect((await listInbox(fs)).map((i) => i.path)).toEqual(['Inbox/2026-12-06 0900 A thought.md'])
  })

  it('shows no Inbox folder when it holds only captures, or nothing', async () => {
    expect((await open({ 'Inbox/2026-12-06 0900 A thought.md': capture })).w.folders()).toEqual([])
    const fs = new MemoryFs()
    await Vault.create(fs, { title: 'New', type: 'carnet', language: 'en' })
    expect((await World.open(fs, '')).folders()).toEqual([])
  })
})

describe('reading again only what changed', () => {
  it('takes a page written, added or removed outside, without the rest', async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    const w = await World.open(fs, '')
    const plan = w.find('Plan')!
    await fs.write('Ideas/Plan.md', 'The plan, from Obsidian.')
    await fs.mkdir('New folder')
    await fs.write('New folder/Fresh.md', 'Fresh.')
    await fs.remove('Characters/Not a character.md')
    await fs.write('Inbox/2026-12-06 1000 Else.md', '---\ntype: capture\n---\nElse.')
    let reads = 0
    const read = fs.read.bind(fs)
    fs.read = (p: string) => (reads++, read(p))
    await w.scanPaths([
      'Ideas/Plan.md',
      'New folder/Fresh.md',
      'Characters/Not a character.md',
      'Inbox/2026-12-06 1000 Else.md',
      '.shiro/cache/summary.json',
      'Ideas/assets/photo.png',
    ])
    expect(reads).toBe(3)
    expect(w.get(plan.id)?.body).toContain('from Obsidian')
    expect(w.find('Fresh')?.folder).toBe('New folder')
    expect(w.folders()).toContain('New folder')
    expect(w.find('Not a character')).toBeUndefined()
    expect(w.find('Else')).toBeUndefined()
  })

  it('reads everything again for what it cannot place', async () => {
    const fs = obsidian()
    await Vault.open(fs, 'Vault', { kind: 'carnet' })
    const w = await World.open(fs, '')
    await fs.mkdir('Moved')
    await fs.rename('Ideas', 'Moved/Ideas')
    await w.scanPaths(['Ideas', 'Moved/Ideas'])
    expect(w.find('Plan')?.path).toBe('Moved/Ideas/Plan.md')
  })
})

describe('a Carnet’s card on Home', () => {
  it('keeps its pages through a duplicate and a book’s summary', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, {
      title: 'C',
      type: 'carnet',
      language: 'en',
      welcome: { title: 'Welcome', body: 'Hi.' },
    })
    await fs.mkdir('Templates')
    await fs.write('Templates/Daily.md', 'A template of the writer’s.')
    expect(await v.writeCarnetSummary(2, { id: 'x', name: 'Welcome' }, { edited: true })).toBe(true)
    const to = new MemoryFs()
    await duplicateVault(fs, to, 'Copy')
    const copy = await Vault.readSummary(to)
    expect(copy?.pages).toBe(2)
    expect(copy?.lastPage?.name).toBe('Welcome')
    expect(await to.exists('Templates/Daily.md')).toBe(true)
  })

  it('is written when something differs, and not for each look at a page', async () => {
    const fs = new MemoryFs()
    const v = await Vault.create(fs, { title: 'C', type: 'carnet', language: 'en' })
    const t0 = new Date('2026-12-06T09:00:00Z')
    expect(await v.writeCarnetSummary(1, { id: 'a', name: 'A' }, { edited: true, now: t0 })).toBe(
      true,
    )
    // The same page, nothing changed: nothing written. Another page: written, the date kept.
    const t1 = new Date('2026-12-06T09:00:10Z')
    expect(await v.writeCarnetSummary(1, { id: 'a', name: 'A' }, { now: t1 })).toBe(false)
    expect(await v.writeCarnetSummary(1, { id: 'b', name: 'B' }, { now: t1 })).toBe(true)
    expect((await Vault.readSummary(fs))?.updatedAt).toBe(t0.toISOString())
    // Typing: once a minute at most.
    expect(await v.writeCarnetSummary(1, { id: 'b', name: 'B' }, { edited: true, now: t1 })).toBe(
      false,
    )
    const t2 = new Date('2026-12-06T09:02:00Z')
    expect(await v.writeCarnetSummary(1, { id: 'b', name: 'B' }, { edited: true, now: t2 })).toBe(
      true,
    )
    expect((await Vault.readSummary(fs))?.updatedAt).toBe(t2.toISOString())
  })
})

describe('a guess that is not kept', () => {
  it('reads a folder as a Carnet without writing what it is', async () => {
    const fs = obsidian()
    const v = await Vault.open(fs, 'Vault', { kind: 'carnet', keep: false })
    expect(v.isCarnet).toBe(true)
    expect(await fs.exists('.shiro/project.json')).toBe(false)
  })
})

describe('an import that stops halfway', () => {
  it('is a Carnet from its first file', async () => {
    const files: Record<string, string> = { 'A.md': 'a', 'B/C.md': 'c' }
    const fs = new MemoryFs()
    const source = {
      name: 'Vault',
      files: Object.keys(files),
      read: async (p: string) => {
        if (p === 'B/C.md') throw new Error('The connection dropped.')
        return new TextEncoder().encode(files[p]!)
      },
    }
    await expect(importCarnet(source, fs, { title: 'T' })).rejects.toThrow()
    expect(await kindForFolder(fs)).toBe('carnet')
    expect(await fs.exists('A.md')).toBe(true)
  })
})
