import { MemoryFs, Vault } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  runTool,
  type Book,
  type ToolCtx,
} from '../src'

// structure move with `after` (the card's repro): a chapter of five scenes A, B, C, D, E. Cloud
// projects run the same tool over the same Vault (on a YDocFs), so one book covers both.

async function fiveScenes() {
  const v = await Vault.create(new MemoryFs(), { title: 'Order', type: 'novel', language: 'en' })
  const one = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const two = await v.createFolder(v.manuscript.id, 'Chapter 2')
  const ids: Record<string, string> = {}
  for (const t of ['A', 'B', 'C', 'D', 'E']) ids[t] = (await v.createScene(one.id, t)).id
  for (const t of ['F', 'G']) ids[t] = (await v.createScene(two.id, t)).id
  const book: Book = { vault: v, world: null, book: null, cast: [] }
  const ctx: ToolCtx = {
    book,
    mode: 'auto',
    trusted: true,
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
  }
  const order = (chapter: string) =>
    v.node(chapter === 'one' ? one.id : two.id)!.children.map((c) => c.title)
  const move = async (scene: string, after: string) => {
    const r = await runTool(
      'structure',
      { action: 'move', scene: ids[scene], after: ids[after] },
      ctx,
    )
    expect(r.isError).toBeFalsy()
    return r
  }
  /** A move with any input; its answer, error or not. */
  const run = (input: Record<string, string>) =>
    runTool(
      'structure',
      {
        action: 'move',
        ...Object.fromEntries(Object.entries(input).map(([k, x]) => [k, ids[x] ?? x])),
      },
      ctx,
    )
  // Chapters are named by their place, so each is told by its first scene.
  const chapters = () =>
    v.node(v.manuscript.id)!.children.map((c) => c.children.map((s) => s.title).join(''))
  return { move, order, run, chapters }
}

describe('structure move after a scene', () => {
  it('moves a scene down its own chapter to just after the scene named', async () => {
    const b = await fiveScenes()
    await b.move('B', 'D')
    expect(b.order('one')).toEqual(['A', 'C', 'D', 'B', 'E'])
  })

  it('moves a scene after the second to last without sending it last', async () => {
    const b = await fiveScenes()
    await b.move('C', 'D')
    expect(b.order('one')).toEqual(['A', 'B', 'D', 'C', 'E'])
  })

  it('moves a scene up its own chapter', async () => {
    const b = await fiveScenes()
    await b.move('E', 'B')
    expect(b.order('one')).toEqual(['A', 'B', 'E', 'C', 'D'])
  })

  it('moves the last scene up after the third (the first case reported)', async () => {
    const b = await fiveScenes()
    await b.move('E', 'C')
    expect(b.order('one')).toEqual(['A', 'B', 'C', 'E', 'D'])
  })

  it('moves a scene into another chapter after the scene named', async () => {
    const b = await fiveScenes()
    await b.move('B', 'F')
    expect(b.order('one')).toEqual(['A', 'C', 'D', 'E'])
    expect(b.order('two')).toEqual(['F', 'B', 'G'])
  })
})

describe('structure move before a scene, and where it went', () => {
  it('moves a scene to the start of its chapter, before the first', async () => {
    const b = await fiveScenes()
    const r = await b.run({ scene: 'C', before: 'A' })
    expect(r.isError).toBeFalsy()
    expect(b.order('one')).toEqual(['C', 'A', 'B', 'D', 'E'])
    expect(r.content).toBe('Moved C to the start of Chapter 1.')
  })

  it('moves a scene up before one in the middle', async () => {
    const b = await fiveScenes()
    const r = await b.run({ scene: 'E', before: 'C' })
    expect(b.order('one')).toEqual(['A', 'B', 'E', 'C', 'D'])
    expect(r.content).toBe('Moved E before C in Chapter 1.')
  })

  it('moves a scene down before another, and before one in another chapter', async () => {
    const b = await fiveScenes()
    await b.run({ scene: 'A', before: 'D' })
    expect(b.order('one')).toEqual(['B', 'C', 'A', 'D', 'E'])
    const r = await b.run({ scene: 'B', before: 'G' })
    expect(b.order('one')).toEqual(['C', 'A', 'D', 'E'])
    expect(b.order('two')).toEqual(['F', 'B', 'G'])
    expect(r.content).toBe('Moved B before G in Chapter 2.')
  })

  it('says where the scene went after a scene and to the end of a chapter', async () => {
    const b = await fiveScenes()
    const after = await b.move('C', 'A')
    expect(after.content).toBe('Moved C after A in Chapter 1.')
    const end = await b.run({ scene: 'A', chapter: 'Chapter 2' })
    expect(end.content).toBe('Moved A to the end of Chapter 2.')
    expect(b.order('two')).toEqual(['F', 'G', 'A'])
  })

  it('refuses before and after together, and moves nothing', async () => {
    const b = await fiveScenes()
    const r = await b.run({ scene: 'C', before: 'A', after: 'D' })
    expect(r.isError).toBe(true)
    expect(r.content).toMatch(/before or after, not both/)
    expect(b.order('one')).toEqual(['A', 'B', 'C', 'D', 'E'])
  })

  it('moves a chapter before another', async () => {
    const b = await fiveScenes()
    const r = await b.run({ folder: 'Chapter 2', before: 'Chapter 1' })
    expect(r.isError).toBeFalsy()
    expect(b.chapters()).toEqual(['FG', 'ABCDE'])
    const both = await b.run({ folder: 'Chapter 2', before: 'Chapter 1', after: 'Chapter 1' })
    expect(both.isError).toBe(true)
  })
})
