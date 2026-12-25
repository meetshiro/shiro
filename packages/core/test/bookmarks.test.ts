import { describe, expect, it } from 'vitest'
import {
  MemoryFs,
  Vault,
  World,
  isBookmarked,
  mergeScenes,
  moveBookmark,
  parseBookmarks,
  resolveBookmarks,
  toggleBookmark,
  type Bookmark,
} from '../src'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

async function book(marks?: Bookmark[]) {
  const fs = new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'Salt',
      type: 'novel',
      language: 'en',
      schema: 1,
      prefixes: true,
    }),
    'Manuscript/01 Chapter 1/01 Salt Flats.md': scene('A', 'The flats ran white.'),
    'Manuscript/01 Chapter 1/02 The Ferry.md': scene('B', 'Rousse said nothing.'),
    'Manuscript/01 Chapter 1/03 Harbour.md': scene('C', 'The lamp swung.'),
    'Notes/Ideas.md': '---\nid: N\ntype: note\n---\n\nA ferry that sinks?\n',
    ...(marks ? { '.shiro/bookmarks.json': JSON.stringify(marks) } : {}),
  })
  return { fs, vault: await Vault.open(fs) }
}

describe('bookmarks', () => {
  it('stars and unstars an item, in the order it was starred', () => {
    let list: Bookmark[] = []
    list = toggleBookmark(list, { kind: 'doc', id: 'B' })
    list = toggleBookmark(list, { kind: 'entry', id: 'E' })
    list = toggleBookmark(list, { kind: 'doc', id: 'A' })
    expect(list.map((b) => b.id)).toEqual(['B', 'E', 'A'])
    expect(isBookmarked(list, { kind: 'entry', id: 'E' })).toBe(true)
    expect(isBookmarked(list, { kind: 'doc', id: 'E' })).toBe(false)
    list = toggleBookmark(list, { kind: 'entry', id: 'E' })
    expect(list).toEqual([
      { kind: 'doc', id: 'B' },
      { kind: 'doc', id: 'A' },
    ])
  })

  it('moves one before or after another, hidden ones staying where they were', () => {
    const doc = (id: string): Bookmark => ({ kind: 'doc', id })
    const list = [doc('A'), doc('gone'), doc('B'), { kind: 'board', id: 'M' } as Bookmark]
    const ids = (l: Bookmark[]) => l.map((b) => b.id)
    expect(ids(moveBookmark(list, doc('B'), doc('A'), 'before'))).toEqual(['B', 'A', 'gone', 'M'])
    expect(ids(moveBookmark(list, doc('A'), { kind: 'board', id: 'M' }, 'after'))).toEqual([
      'gone',
      'B',
      'M',
      'A',
    ])
    expect(ids(moveBookmark(list, doc('A'), doc('B'), 'after'))).toEqual(['gone', 'B', 'A', 'M'])
    // Onto itself, from outside the list, or next to something not in it: nothing moves.
    expect(moveBookmark(list, doc('A'), doc('A'), 'after')).toBe(list)
    expect(moveBookmark(list, doc('X'), doc('A'), 'before')).toBe(list)
    expect(moveBookmark(list, doc('A'), doc('X'), 'before')).toBe(list)
  })

  it('keeps them per project in .shiro/bookmarks.json', async () => {
    const { fs, vault } = await book()
    expect(await vault.readBookmarks()).toEqual([])
    await vault.saveBookmarks([{ kind: 'doc', id: 'N' }])
    expect(JSON.parse(await fs.read('.shiro/bookmarks.json'))).toEqual([{ kind: 'doc', id: 'N' }])
    expect(await (await Vault.open(fs)).readBookmarks()).toEqual([{ kind: 'doc', id: 'N' }])
  })

  it('reads a damaged file as far as it can', () => {
    expect(parseBookmarks('not json')).toEqual([])
    expect(parseBookmarks('{}')).toEqual([])
    expect(
      parseBookmarks(
        JSON.stringify([
          { kind: 'doc', id: 'A' },
          { kind: 'doc', id: 'A' },
          { kind: 'shelf', id: 'X' },
          { kind: 'entry' },
          null,
          { kind: 'entry', id: 'E', extra: 1 },
          { kind: 'board', id: 'M' },
          { kind: 'folder', id: 'Notes/X' },
        ]),
      ),
    ).toEqual([
      { kind: 'doc', id: 'A' },
      { kind: 'entry', id: 'E' },
      { kind: 'board', id: 'M' },
      { kind: 'folder', id: 'Notes/X' },
    ])
  })

  it('names scenes, notes, entries, sources and boards, and hides what no longer exists', async () => {
    const { fs, vault } = await book()
    const world = await World.open(fs, 'World')
    const mara = await world.create('character', 'Mara Vey')
    const src = await world.create('source', 'At Day’s Close')
    const mood = await world.createBoard('Harbour mood')
    const list: Bookmark[] = [
      { kind: 'doc', id: 'B' },
      { kind: 'entry', id: mara.id },
      { kind: 'doc', id: 'N' },
      { kind: 'entry', id: src.id },
      { kind: 'board', id: mood.id },
      { kind: 'doc', id: 'gone' },
      { kind: 'entry', id: 'gone' },
      { kind: 'board', id: 'gone' },
      { kind: 'doc', id: vault.manuscript.children[0]!.id },
    ]
    expect(resolveBookmarks(list, vault, world).map((b) => [b.type, b.title])).toEqual([
      ['scene', 'The Ferry'],
      ['character', 'Mara Vey'],
      ['note', 'Ideas'],
      ['source', 'At Day’s Close'],
      ['board', 'Harbour mood'],
    ])
    expect(resolveBookmarks(list, vault, null).map((b) => b.id)).toEqual(['B', 'N'])
  })

  it('stars chapters and folders of notes, but not Manuscript or Notes themselves', async () => {
    const { vault } = await book()
    const sub = await vault.createFolder(vault.notes.id, 'Research')
    const list: Bookmark[] = [
      { kind: 'folder', id: 'Manuscript/01 Chapter 1' },
      { kind: 'folder', id: sub.id },
      { kind: 'folder', id: 'Manuscript' },
      { kind: 'folder', id: 'Notes' },
      { kind: 'folder', id: 'A' },
    ]
    expect(resolveBookmarks(list, vault, null).map((b) => [b.type, b.title])).toEqual([
      ['chapter', 'Chapter 1'],
      ['folder', 'Research'],
    ])
  })

  it('follows a folder when it is renamed, moved or renumbered, and what is inside it', async () => {
    const { fs, vault } = await book()
    const two = await vault.createFolder(vault.manuscript.id, 'Chapter 2')
    const ideas = await vault.createFolder(vault.notes.id, 'Ideas')
    const deep = await vault.createFolder(ideas.id, 'Boats')
    await vault.saveBookmarks([
      { kind: 'folder', id: 'Manuscript/01 Chapter 1' },
      { kind: 'folder', id: two.id },
      { kind: 'folder', id: deep.id },
    ])
    const shown = async () =>
      resolveBookmarks(await vault.readBookmarks(), vault, null).map((b) => [b.type, b.title])

    // Chapter 2 moves before Chapter 1: both prefixes change, and Shiro's names follow the order.
    await vault.move(two.id, vault.manuscript.id, 0)
    expect((await vault.readBookmarks()).map((b) => b.id).slice(0, 2)).toEqual([
      'Manuscript/02 Chapter 2',
      'Manuscript/01 Chapter 1',
    ])
    // A rename, then the folder holding a starred one is renamed and moved into another.
    await vault.rename('Manuscript/02 Chapter 2', 'The Flats')
    await vault.rename(ideas.id, 'Sea')
    const harbour = await vault.createFolder(vault.notes.id, 'Harbour')
    await vault.move(vault.notes.children.find((c) => c.title === 'Sea')!.id, harbour.id, 0)
    expect(await shown()).toEqual([
      ['chapter', 'The Flats'],
      ['chapter', 'Chapter 1'],
      ['folder', 'Boats'],
    ])
    expect(vault.node((await vault.readBookmarks())[2]!.id)!.path).toMatch(
      /^Notes\/\d+ Harbour\/\d+ Sea\/\d+ Boats$/,
    )
    // The file says the same, and so does the project opened again.
    expect(JSON.parse(await fs.read('.shiro/bookmarks.json'))).toEqual(await vault.readBookmarks())
    const again = await Vault.open(fs)
    expect(resolveBookmarks(await again.readBookmarks(), again, null).map((b) => b.title)).toEqual([
      'The Flats',
      'Chapter 1',
      'Boats',
    ])
  })

  it('follows a file without an id when it moves into a folder', async () => {
    const { fs, vault } = await book()
    await fs.write('Notes/Loose.md', 'No front matter.\n')
    await vault.scan()
    expect(vault.node('path:Notes/Loose.md')).toBeTruthy()
    const box = await vault.createFolder(vault.notes.id, 'Box')
    await vault.saveBookmarks([{ kind: 'doc', id: 'path:Notes/Loose.md' }])
    await vault.move('path:Notes/Loose.md', box.id, 0)
    const [mark] = await vault.readBookmarks()
    expect(mark!.id).toBe(`path:${vault.node(mark!.id)?.path}`)
    expect(vault.node(mark!.id)!.path).toMatch(/^Notes\/\d+ Box\/\d+ Loose\.md$/)
  })

  it('reads the file again after a scan, when it may have changed outside Shiro', async () => {
    const { fs, vault } = await book([{ kind: 'doc', id: 'A' }])
    expect(await vault.readBookmarks()).toEqual([{ kind: 'doc', id: 'A' }])
    await fs.write('.shiro/bookmarks.json', JSON.stringify([{ kind: 'doc', id: 'B' }]))
    expect(await vault.readBookmarks()).toEqual([{ kind: 'doc', id: 'A' }])
    await vault.scan()
    expect(await vault.readBookmarks()).toEqual([{ kind: 'doc', id: 'B' }])
  })

  it('follows scenes merged into another, keeping one star', async () => {
    const { vault } = await book([
      { kind: 'doc', id: 'B' },
      { kind: 'entry', id: 'E' },
      { kind: 'doc', id: 'C' },
      { kind: 'doc', id: 'N' },
    ])
    await mergeScenes(vault, ['A', 'B', 'C'])
    expect(await vault.readBookmarks()).toEqual([
      { kind: 'doc', id: 'A' },
      { kind: 'entry', id: 'E' },
      { kind: 'doc', id: 'N' },
    ])
  })
})
