import { describe, expect, it } from 'vitest'
import {
  backlinks,
  LinkIndex,
  linkMentions,
  linkSources,
  linkTargets,
  MemoryFs,
  parseWikiLinks,
  relink,
  renameLinks,
  sceneInfo,
  unlinkedMentions,
  Vault,
  wikilinkFor,
  World,
} from '../src'

function sample() {
  return new MemoryFs({
    '.shiro/project.json': JSON.stringify({ title: 'Salt', type: 'novel', language: 'en' }),
    'Manuscript/01 Arrival/01 The Harbour.md':
      '---\nid: S1\ntype: scene\n---\n\nMara Vey waits at the quay. See [[Tide tables|the tides]].\n',
    'Manuscript/01 Arrival/02 The Letter.md':
      '---\nid: S2\ntype: scene\n---\n\nShe reads it twice. [[The Harbour#Quay]] and [[Mara Vey|she]].\n',
    'Notes/01 Tide tables.md':
      '---\nid: N1\ntype: note\nlinks: [S2]\n---\n\nHigh water at noon, as in [[03 The Harbour]].\n',
    'World/Characters/Mara Vey.md':
      '---\nid: E1\ntype: character\naliases: [Mara]\n---\n\nBorn at The Harbour.\n',
    'World/Places/The Quay.md': '---\nid: E2\ntype: place\n---\n\nWhere [[Mara]] waits.\n',
  })
}

async function open() {
  const fs = sample()
  const vault = await Vault.open(fs)
  const world = await World.open(fs, 'World')
  const entries = world.list()
  const index = new LinkIndex(linkTargets(vault, entries))
  return { fs, vault, world, index, sources: linkSources(vault, entries) }
}

describe('wikilinks', () => {
  it('parses targets, headings and words, leaving embeds and TK markers out', () => {
    expect(
      parseWikiLinks('[[A]] ![[pic.png]] [[TK: date]] [[B#Part two|the part]] [[C\\|c]]'),
    ).toEqual([
      { from: 0, to: 5, target: 'A', heading: null, alias: null },
      { from: 32, to: 55, target: 'B', heading: 'Part two', alias: 'the part' },
      { from: 56, to: 64, target: 'C', heading: null, alias: 'c' },
    ])
  })

  it('resolves titles, names, aliases, file names and paths, ignoring case and accents', async () => {
    const { index } = await open()
    const id = (s: string) => index.resolve(s)?.id ?? null
    expect(id('the harbour')).toBe('S1')
    expect(id('01 The Harbour')).toBe('S1')
    expect(id('07 The Harbour')).toBe('S1')
    expect(id('Mara')).toBe('E1')
    expect(id('World/Characters/Mara Vey')).toBe('E1')
    expect(id('Notes/Tide tables')).toBe('N1')
    expect(id('Nobody')).toBeNull()
  })

  it('writes a link by title, by path when two targets share it, with the words shown', async () => {
    const { index } = await open()
    expect(wikilinkFor(index.get('E1')!, index)).toBe('[[Mara Vey]]')
    expect(wikilinkFor(index.get('E1')!, index, 'Mara')).toBe('[[Mara Vey|Mara]]')
    const twin = new LinkIndex([
      { id: 'a', kind: 'note', title: 'Tides', path: 'Notes/Tides', aliases: [] },
      { id: 'b', kind: 'scene', title: 'Tides', path: 'Manuscript/02 Tides', aliases: [] },
    ])
    // Its folder and title, which a reorder of the folder's files does not change.
    expect(wikilinkFor(twin.get('b')!, twin)).toBe('[[Manuscript/Tides|Tides]]')
    expect(twin.resolve('Manuscript/Tides')?.id).toBe('b')
    expect(twin.resolve('Manuscript/02 Tides')?.id).toBe('b')
  })

  it('lists what links to a target, with the front matter links of notes', async () => {
    const { index, sources } = await open()
    const map = backlinks(sources, index)
    expect(map.get('S1')!.map((b) => [b.id, b.count])).toEqual([
      ['S2', 1],
      ['N1', 1],
    ])
    expect(map.get('S2')!.map((b) => [b.id, b.count])).toEqual([['N1', 0]])
    expect(map.get('E1')!.map((b) => b.id)).toEqual(['S2', 'E2'])
    expect(map.get('N1')![0]!.snippet).toBe('Mara Vey waits at the quay. See the tides.')
  })

  it('finds unlinked mentions and links them', async () => {
    const { index, sources } = await open()
    const mara = index.get('E1')!
    const found = unlinkedMentions(mara, sources)
    // "[[Mara Vey|she]]" and "[[Mara]]" are links already.
    expect(found.map((m) => [m.id, m.text])).toEqual([['S1', 'Mara Vey']])
    const harbour = unlinkedMentions(index.get('S1')!, sources)
    expect(harbour.map((m) => [m.id, m.text])).toEqual([['E1', 'The Harbour']])

    const body = sources.find((s) => s.id === 'S1')!.body
    const r = linkMentions(body, found, mara, index)
    expect(r.count).toBe(1)
    expect(r.body).toContain('[[Mara Vey]] waits')
    // A span that no longer holds its words is left alone.
    expect(linkMentions('Joss waits.', found, mara, index).count).toBe(0)
  })

  it('renames links, keeping headings and words', () => {
    expect(
      renameLinks(
        '[[The Harbour]], [[03 The Harbour#Quay|there]], [[Harbor]]',
        ['The Harbour'],
        'The Port',
      ),
    ).toEqual({ body: '[[The Port]], [[The Port#Quay|there]], [[Harbor]]', count: 2 })
  })

  it('rewrites links in scenes, notes and entries after a rename', async () => {
    const { vault, world, fs } = await open()
    await vault.rename('S1', 'The Port')
    const changed = await relink(vault, world, ['The Harbour', '01 The Harbour'], 'The Port')
    expect(changed.sort()).toEqual(['N1', 'S2'])
    expect(vault.bodyOf('S2')).toContain('[[The Port#Quay]]')
    expect(await fs.read('Notes/01 Tide tables.md')).toContain('[[The Port]]')

    await world.rename('E1', 'Mara Tamberlane')
    expect(await relink(vault, world, ['Mara Vey'], 'Mara Tamberlane')).toEqual(['S2'])
    expect(vault.bodyOf('S2')).toContain('[[Mara Tamberlane|she]]')
    // Nothing to do when the name did not change.
    expect(await relink(vault, world, ['Mara'], 'mara')).toEqual([])
  })
})

describe('renaming an entry that scenes and other entries name in their fields', () => {
  const scene = (id: string, fields: string) =>
    `---\nid: ${id}\ntype: scene\n${fields}---\n\nShe waits.\n`
  async function book() {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({ title: 'Salt', type: 'novel', language: 'en' }),
      'Manuscript/01 Arrival/01 The Harbour.md': scene(
        'S1',
        'pov: "[[Mara Vey]]"\ncast: ["[[Mara Vey]]", "[[Joss]]"]\nlocation: "[[The Quay]]"\nsynopsis: Mara Vey waits.\n',
      ),
      'Manuscript/01 Arrival/02 The Letter.md': scene('S2', 'pov: "[[Joss]]"\n'),
      'World/Characters/Mara Vey.md': '---\nid: E1\ntype: character\n---\n\nNotes.\n',
      'World/Characters/Joss.md':
        '---\nid: E2\ntype: character\nrelations:\n  - to: "[[Mara Vey]]"\n    kind: brother of\n---\n\nNotes.\n',
    })
    return { fs, vault: await Vault.open(fs), world: await World.open(fs, 'World') }
  }

  it('keeps her the POV and in the cast of her scenes, and in her brother’s relations', async () => {
    const { fs, vault, world } = await book()
    await world.rename('E1', 'Maren Vey')
    const changed = await relink(vault, world, ['Mara Vey'], 'Maren Vey')
    expect(changed.sort()).toEqual(['E2', 'S1'])
    const again = await Vault.open(fs)
    const info = sceneInfo(again.node('S1')!)
    expect(info).toMatchObject({
      pov: 'Maren Vey',
      cast: ['Maren Vey', 'Joss'],
      location: 'The Quay',
    })
    const world2 = await World.open(fs, 'World')
    expect(world2.find(info.pov!)?.id).toBe('E1')
    expect(world2.get('E2')!.relations).toEqual([{ to: 'Maren Vey', kind: 'brother of' }])
    // Only links change: a name written as plain text in a field stays as the writer wrote it.
    expect(again.node('S1')!.meta.synopsis).toBe('Mara Vey waits.')
    // The scene's text and the other scene are as they were.
    expect((await again.readScene('S1')).body).toBe('She waits.\n')
    expect(await fs.read('Manuscript/01 Arrival/02 The Letter.md')).toBe(
      scene('S2', 'pov: "[[Joss]]"\n'),
    )
  })
})
