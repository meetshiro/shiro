import { describe, expect, it } from 'vitest'
import { addPage, mainNew, MemoryFs, placeNew, startPart, Vault } from '../src'

// Where Write's New puts what it makes (vault/place.ts): the rules WriteLens follows, worked out
// once for the main button, its tooltip, the menu's hints and uploads.

async function book() {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Salt Road',
    language: 'en',
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
  })
  const one = v.outline().chapters[0]!
  const first = v.scenes(one)[0]!
  const second = await v.createScene(one.id, 'The harbour')
  const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
  const third = await v.createScene(two.id, 'Count')
  return { v, one, two, first, second, third }
}

describe('placeNew', () => {
  it('puts a scene right after the current one', async () => {
    const { v, one, first, second } = await book()
    const p = placeNew(v, 'scene', { scene: first.id })
    expect(p.parent?.id).toBe(one.id)
    expect(p.index).toBe(1)
    expect(p.after?.id).toBe(first.id)
    expect(placeNew(v, 'scene', { scene: second.id }).after?.id).toBe(second.id)
  })

  it('puts a scene at the end of the chapter whose page shows', async () => {
    const { v, one, second } = await book()
    const p = placeNew(v, 'scene', { scene: null, folder: one.id })
    expect(p.parent?.id).toBe(one.id)
    expect(p.after?.id).toBe(second.id)
  })

  it('puts a scene in the first chapter from the title page, or in a new Chapter 1', async () => {
    const { v, one } = await book()
    expect(placeNew(v, 'scene', {}).parent?.id).toBe(one.id)
    const empty = await Vault.create(new MemoryFs(), { title: 'Empty', language: 'en' })
    expect(placeNew(empty, 'scene', {}).parent).toBeNull()
  })

  it('puts a chapter after the current one, or at the end of the book', async () => {
    const { v, one, two, first, third } = await book()
    const after = placeNew(v, 'chapter', { scene: first.id })
    expect(after.parent?.id).toBe(v.manuscript.id)
    expect(after.after?.id).toBe(one.id)
    expect(after.index).toBe(v.manuscript.children.indexOf(one) + 1)
    expect(placeNew(v, 'chapter', { scene: third.id }).after?.id).toBe(two.id)
    expect(placeNew(v, 'chapter', { folder: two.id }).after?.id).toBe(two.id)
    const end = placeNew(v, 'chapter', {})
    expect(end.parent?.id).toBe(v.manuscript.id)
    expect(end.index).toBeUndefined()
  })

  it('puts a chapter in the part whose page shows, at its end', async () => {
    const { v } = await book()
    const { part } = await startPart(v)
    const p = placeNew(v, 'chapter', { folder: part.id })
    expect(p.parent?.id).toBe(part.id)
    expect(p.index).toBeUndefined()
  })

  it('puts a part where Vault.newPartPlace does', async () => {
    const { v, first } = await book()
    const p = placeNew(v, 'part', { scene: first.id })
    expect(p.parent?.id).toBe(v.manuscript.id)
    expect(p.index).toBe(v.newPartPlace(first.id).index)
  })
})

describe('mainNew', () => {
  it('makes a scene in a scene and on a chapter’s page, a chapter on a part’s', async () => {
    const { v, one, first } = await book()
    expect(mainNew(v, { scene: first.id })).toBe('scene')
    expect(mainNew(v, { folder: one.id })).toBe('scene')
    expect(mainNew(v, {})).toBe('scene')
    const { part } = await startPart(v)
    expect(mainNew(v, { folder: part.id })).toBe('chapter')
  })

  it('makes a page beside a page before or after the story, never beside the cover', async () => {
    const { v } = await book()
    const page = await addPage(v, 'dedication')
    expect(mainNew(v, { page: page.id })).toBe('page')
    expect(mainNew(v, { page: 'cover' })).toBe('scene')
  })
})
