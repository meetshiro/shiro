import { describe, expect, it } from 'vitest'
import {
  COMMENTS_FILE,
  MemoryFs,
  PRIVATE_COMMENTS_FILE,
  Vault,
  mergeMeta,
  mergeScenes,
  readComments,
  splitScene,
  writeComments,
  type Comment,
} from '../src'

const scene = (id: string, body: string, extra = '') =>
  `---\nid: ${id}\ntype: scene\n${extra}---\n\n${body}\n`

const comment = (id: string, doc: string, quote: string): Comment => ({
  id,
  doc,
  quote,
  text: 'Note',
  author: 'Ana',
  source: 'writer',
  at: '2026-10-01T00:00:00.000Z',
})

async function book(prefixes = true) {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'Salt',
        type: 'novel',
        language: 'en',
        schema: 1,
        prefixes,
      }),
      'Manuscript/01 Chapter 1/01 Salt Flats.md': scene(
        'A',
        'The flats ran white.\n\nMara walked to the ferry.',
        'pov: "[[Mara]]"\nstatus: First draft\nlabel: Main plot\nsynopsis: Mara leaves.\nbeats: [Leaves]\ntarget: 800\n',
      ),
      'Manuscript/01 Chapter 1/02 The Ferry.md': scene(
        'B',
        'Rousse said nothing.',
        'pov: "[[Rousse]]"\nstatus: To do\nsynopsis: Rousse waits.\nbeats: [Waits]\nlocation: "[[Quay]]"\ntarget: 500\n',
      ),
      'Manuscript/01 Chapter 1/03 Harbour.md': scene('C', 'The lamp swung.'),
      'Notes/Ideas.md': '---\nid: N\ntype: note\nlinks: [A, B]\n---\n\nA ferry that sinks?\n',
      [COMMENTS_FILE]: writeComments([
        comment('c1', 'A', 'flats ran white'),
        comment('c2', 'A', 'walked to the ferry'),
        comment('c3', 'B', 'said nothing'),
        comment('c4', 'A', ''),
      ]),
      [PRIVATE_COMMENTS_FILE]: writeComments([
        { ...comment('p1', 'A', 'walked to the ferry'), source: 'shiro' },
      ]),
      '.shiro/collections.json': JSON.stringify([
        { id: 'k', name: 'Mara', kind: 'manual', ids: ['A', 'C'] },
        { id: 'q', name: 'Ferry', kind: 'manual', ids: ['B', 'C'] },
      ]),
    }),
  )
}

const text = async (v: Vault, id: string) => (await v.readScene(id)).body.trimEnd()

const comments = async (v: Vault, file = COMMENTS_FILE) =>
  Object.fromEntries(readComments(await v.fs.read(file)).map((c) => [c.id, c.doc]))

describe('split a scene', () => {
  it('leaves the head, moves the tail to a new scene after it with the same front matter', async () => {
    const v = await book()
    const made = await splitScene(v, 'A', 'The flats ran white.\n\n', 'Mara walked to the ferry.')
    expect(await text(v, 'A')).toBe('The flats ran white.')
    expect(await text(v, made.id)).toBe('Mara walked to the ferry.')
    expect(made.title).toBe('Salt Flats (continued)')
    expect(v.parentOf('A')!.children.map((c) => c.id)).toEqual(['A', made.id, 'B', 'C'])
    expect(made.path).toBe('Manuscript/01 Chapter 1/02 Salt Flats (continued).md')
    expect(made.meta).toMatchObject({
      id: made.id,
      type: 'scene',
      pov: '[[Mara]]',
      status: 'First draft',
      label: 'Main plot',
      synopsis: 'Mara leaves.',
      beats: ['Leaves'],
    })
    expect(v.node('A')!.words + made.words).toBe(9)
  })

  it('takes a snapshot of the whole scene first', async () => {
    const v = await book()
    await splitScene(v, 'A', 'The flats ran white.', 'Mara walked to the ferry.', {
      snapshot: 'Avant la coupe',
    })
    const [snap] = await v.listSnapshots('A')
    expect(snap!.name).toBe('Avant la coupe')
    expect(await v.readSnapshot(snap!)).toContain('Mara walked to the ferry.')
  })

  it('moves the comments on the moved text, in both files, and keeps the others', async () => {
    const v = await book()
    const made = await splitScene(v, 'A', 'The flats ran white.', 'Mara walked to the ferry.')
    expect(await comments(v)).toEqual({ c1: 'A', c2: made.id, c3: 'B', c4: 'A' })
    expect(await comments(v, PRIVATE_COMMENTS_FILE)).toEqual({ p1: made.id })
  })

  it('adds the new scene to manual collections and linked notes', async () => {
    const v = await book()
    const made = await splitScene(v, 'A', 'The flats ran white.', 'Mara walked.', {
      title: 'The walk',
    })
    expect(made.title).toBe('The walk')
    const [k] = await v.readCollections()
    expect(k).toMatchObject({ ids: ['A', made.id, 'C'] })
    expect(v.node('N')!.meta.links).toEqual(['A', 'B', made.id])
  })

  it('never reuses a title in the chapter, so files do not collide without prefixes', async () => {
    const v = await book(false)
    const one = await splitScene(v, 'C', 'The lamp', 'swung.')
    const two = await splitScene(v, 'C', 'The', 'lamp')
    expect(one.title).toBe('Harbour (continued)')
    expect(two.title).toBe('Harbour (continued) 2')
    expect(v.parentOf('C')!.children.map((c) => c.id)).toEqual(['A', 'B', 'C', two.id, one.id])
    await v.scan()
    expect(v.parentOf('C')!.children.map((c) => c.id)).toEqual(['A', 'B', 'C', two.id, one.id])
  })
})

describe('merge scenes', () => {
  it('joins the texts into the first in reading order and trashes the others', async () => {
    const v = await book()
    const node = await mergeScenes(v, ['C', 'B'])
    expect(node.id).toBe('B')
    expect(await text(v, 'B')).toBe('Rousse said nothing.\n\nThe lamp swung.')
    expect(v.node('C')).toBeUndefined()
    expect(await v.fs.exists('.trash/Manuscript/01 Chapter 1/03 Harbour.md')).toBe(true)
    expect(v.parentOf('B')!.children.map((c) => c.id)).toEqual(['A', 'B'])
    expect(v.manuscript.words).toBe(15)
  })

  it('keeps a section break between the texts when asked', async () => {
    const v = await book()
    await mergeScenes(v, ['A', 'B'], { separator: '***' })
    expect(await text(v, 'A')).toBe(
      'The flats ran white.\n\nMara walked to the ferry.\n\n***\n\nRousse said nothing.',
    )
  })

  it('takes a snapshot of every scene first', async () => {
    const v = await book()
    await mergeScenes(v, ['A', 'B'])
    expect(await v.readSnapshot((await v.listSnapshots('A'))[0]!)).not.toContain('Rousse')
    expect(await v.readSnapshot((await v.listSnapshots('B'))[0]!)).toContain('Rousse')
  })

  it('combines the front matter and moves comments, collections and note links', async () => {
    const v = await book()
    const node = await mergeScenes(v, ['A', 'B', 'C'])
    expect(node.meta).toMatchObject({
      id: 'A',
      pov: '[[Mara]]',
      status: 'First draft',
      synopsis: 'Mara leaves. Rousse waits.',
      beats: ['Leaves', 'Waits'],
      location: '[[Quay]]',
      target: 1300,
    })
    expect(await comments(v)).toEqual({ c1: 'A', c2: 'A', c3: 'A', c4: 'A' })
    expect((await v.readCollections()).map((c) => c.kind === 'manual' && c.ids)).toEqual([
      ['A'],
      ['A'],
    ])
    expect(v.node('N')!.meta.links).toEqual(['A'])
  })

  it('asks for two scenes', async () => {
    const v = await book()
    await expect(mergeScenes(v, ['A'])).rejects.toThrow()
    await expect(mergeScenes(v, ['A', 'N'])).rejects.toThrow()
  })
})

describe('merged front matter', () => {
  it('lets the first scene win and fills what it lacks', () => {
    expect(
      mergeMeta([
        { id: 'A', status: 'Final', synopsis: '' },
        { id: 'B', status: 'To do', synopsis: 'Later.', cast: ['[[Mara]]'] },
        { id: 'C', cast: ['[[Mara]]', '[[Rousse]]'] },
      ]),
    ).toEqual({ id: 'A', status: 'Final', synopsis: 'Later.', cast: ['[[Mara]]', '[[Rousse]]'] })
  })
})
