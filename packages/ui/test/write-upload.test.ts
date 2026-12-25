import { addPage, MemoryFs, startPart, Vault } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { targetOf, uploadPlace } from '../src/composables/useWriteUpload'

// Where files brought into the book from Write go (useWriteUpload): from where they were dropped
// and what they hold, and only where the writer may write.

const t = (key: string, v?: Record<string, unknown>) =>
  v ? `${key}(${Object.values(v).join(',')})` : key

async function book() {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Salt Road',
    language: 'en',
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
  })
  const one = v.outline().chapters[0]!
  const first = v.scenes(one)[0]!
  const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
  await v.createScene(two.id, 'Count')
  return { v, one, two, first }
}
const all = { book: true, mayWrite: () => true }

describe('uploadPlace', () => {
  it('puts scenes after the scene open, chapters after its chapter', async () => {
    const { v, one, first } = await book()
    const scenes = uploadPlace(
      v,
      { kind: 'here' },
      { scene: first.id },
      { ...all, folders: false },
      t,
    )!
    expect(scenes).toMatchObject({ as: 'scenes', at: { parentId: one.id, index: 1 } })
    expect(scenes.where).toBe(`write.new.where.after(${first.title})`)
    const chapters = uploadPlace(
      v,
      { kind: 'here' },
      { scene: first.id },
      { ...all, folders: true },
      t,
    )!
    expect(chapters).toMatchObject({ as: 'tree', at: { parentId: v.manuscript.id, index: 1 } })
    expect(chapters.wrap).toBe(false)
  })

  it('puts a file of scenes dropped on a part in a chapter of its own, at the part’s end', async () => {
    const { v } = await book()
    const { part } = await startPart(v)
    const p = uploadPlace(v, { kind: 'part', id: part.id }, {}, { ...all, folders: false }, t)!
    expect(p).toMatchObject({ as: 'tree', wrap: true, at: { parentId: part.id } })
  })

  it('makes pages on the side dropped on, after the page under the pointer', async () => {
    const { v } = await book()
    const page = await addPage(v, 'acknowledgements')
    const p = uploadPlace(
      v,
      { kind: 'pages', side: 'back', after: page.id },
      {},
      { ...all, folders: true },
      t,
    )!
    expect(p).toMatchObject({ as: 'pages', side: 'back', at: { index: 1 } })
  })

  it('brings scenes only into a chapter a writer with chapter rights may write in', async () => {
    const { v, two, first } = await book()
    const mayWrite = (path: string) => path === two.path
    const p = uploadPlace(
      v,
      { kind: 'here' },
      { scene: first.id },
      { book: false, folders: true, mayWrite },
      t,
    )!
    expect(p).toMatchObject({ as: 'scenes', at: { parentId: two.id } })
    expect(
      uploadPlace(
        v,
        { kind: 'pages', side: 'front' },
        {},
        { book: false, folders: false, mayWrite },
        t,
      ),
    ).toBeNull()
    const none = uploadPlace(
      v,
      { kind: 'here' },
      {},
      { book: false, folders: false, mayWrite: () => false },
      t,
    )
    expect(none).toBeNull()
  })
})

describe('targetOf', () => {
  it('reads the row a file was dropped on', () => {
    document.body.innerHTML = `
      <section data-pages-side="back"><a data-id="p1"><span id="page">Thanks</span></a></section>
      <section data-part="part1"><section data-chapter="ch1"><a data-scene="s1"><span id="scene">Dawn</span></a><div id="chapter"></div></section></section>
      <div id="else"></div>`
    const at = (id: string) => targetOf(document.getElementById(id)).target
    expect(at('page')).toEqual({ kind: 'pages', side: 'back', after: 'p1' })
    expect(at('scene')).toEqual({ kind: 'scene', id: 's1' })
    expect(at('chapter')).toEqual({ kind: 'chapter', id: 'ch1' })
    expect(at('else')).toEqual({ kind: 'here' })
  })
})

describe('matchPages', () => {
  it('finds the top items whose heading names a page the writer writes', async () => {
    const { matchPages } = await import('../src/composables/useWriteUpload')
    const node = (title: string) => ({ title, kind: 'folder' as const, meta: {}, children: [] })
    const plan = (titles: string[]) => ({
      kind: 'docx' as const,
      title: 'Draft',
      language: 'fr' as const,
      type: 'novel' as const,
      manuscript: titles.map(node),
      notes: [],
      entries: [],
      files: [],
      labels: [],
      statuses: [],
      report: [],
    })
    const found = matchPages([plan(['Dédicace', 'Chapitre 1']), plan(['Remerciements'])], 'fr')
    expect(found.map((m) => [m.key, m.kind])).toEqual([
      ['0/0', 'dedication'],
      ['1/0', 'acknowledgements'],
    ])
  })
})
