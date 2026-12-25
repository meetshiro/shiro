import { describe, expect, it } from 'vitest'
import { chapterStartAt, MemoryFs, startChapter, undoHistory, Vault } from '../src'

const scene = (id: string) => `---\nid: ${id}\ntype: scene\n---\n\nText of ${id}.\n`

async function book() {
  return Vault.open(
    new MemoryFs({
      '.shiro/project.json': JSON.stringify({
        id: 'P',
        title: 'T',
        type: 'novel',
        language: 'en',
        schema: 1,
      }),
      'Manuscript/01 Chapter 1/01 A.md': scene('A'),
      'Manuscript/01 Chapter 1/02 B.md': scene('B'),
      'Manuscript/01 Chapter 1/03 C.md': scene('C'),
      'Manuscript/02 Chapter 2/01 D.md': scene('D'),
      'Manuscript/03 Loose.md': scene('L'),
    }),
  )
}
const shape = (v: Vault) => v.outline().chapters.map((c) => [c.title, c.children.map((s) => s.id)])

describe('Start a chapter here', () => {
  it('moves the scene and the rest of its chapter into a new chapter after it', async () => {
    const v = await book()
    const made = await startChapter(v, 'B')
    expect(made?.kind).toBe('folder')
    expect(shape(v)).toEqual([
      ['Chapter 1', ['A']],
      ['Chapter 2', ['B', 'C']],
      ['Chapter 3', ['D']],
    ])
  })

  it('is not offered on a chapter’s first scene or a loose one', async () => {
    const v = await book()
    expect(chapterStartAt(v, 'A')).toBeNull()
    expect(chapterStartAt(v, 'L')).toBeNull()
    expect(chapterStartAt(v, 'C')?.take.map((n) => n.id)).toEqual(['C'])
    expect(await startChapter(v, 'A')).toBeNull()
  })

  it('is one step in History', async () => {
    const v = await book()
    v.history.enabled = true
    await startChapter(v, 'B')
    const [entry] = await v.history.list()
    expect(entry!.what).toBe('chapter')
    await undoHistory(v, entry!.id)
    expect(shape(v)).toEqual([
      ['Chapter 1', ['A', 'B', 'C']],
      ['Chapter 2', ['D']],
    ])
  })
})
