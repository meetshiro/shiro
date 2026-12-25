import { describe, expect, it } from 'vitest'
import {
  addImport,
  bookPages,
  MemoryFs,
  nodeKey,
  planFountain,
  planText,
  undoHistory,
  Vault,
  type ImportPlan,
} from '../src'

// Files brought into a book that already exists (import/into.ts): chapters where the writer
// asked, or scenes, or pages; one entry in the book's history; never the day's writing.

const enc = (s: string) => new TextEncoder().encode(s)

async function book() {
  const v = await Vault.create(new MemoryFs(), {
    title: 'Salt Road',
    language: 'en',
    start: true,
    starter: { chapter: 'Chapter 1', scene: 'Scene 1' },
  })
  v.history.enabled = true
  const one = v.outline().chapters[0]!
  const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
  await v.createScene(two.id, 'Count')
  return { v, one, two }
}

/** A plan of two chapters of two scenes each, as a Word file with headings reads. */
function twoChapters(): ImportPlan {
  const scene = (title: string, body: string) => ({
    title,
    kind: 'scene' as const,
    body,
    meta: {},
    children: [],
  })
  return {
    kind: 'docx',
    title: 'Draft',
    language: 'en',
    type: 'novel',
    manuscript: [
      {
        title: 'The Ferry',
        kind: 'folder',
        meta: {},
        children: [
          scene('Dawn', 'The ferry left at dawn.'),
          scene('Noon', 'By noon the coast was gone.'),
        ],
      },
      {
        title: '',
        kind: 'folder',
        meta: {},
        children: [scene('1', 'Rain on the deck.'), scene('2', 'A gull, then nothing.')],
      },
    ],
    notes: [],
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report: [],
  }
}

const titles = (v: Vault) => v.manuscript.children.map((c) => c.title)

describe('addImport', () => {
  it('adds chapters after the current one, in one history entry, and not as today’s words', async () => {
    const { v, one } = await book()
    const before = await v.dayStats()
    let entry = ''
    const added = await addImport(v, [twoChapters()], {
      at: { parentId: v.manuscript.id, index: v.manuscript.children.indexOf(one) + 1 },
      as: 'tree',
      name: 'Draft.docx',
      onEntry: (id) => (entry = id),
    })
    expect(added).toMatchObject({ chapters: 2, scenes: 4, pages: 0 })
    expect(titles(v)[1]).toBe('The Ferry')
    expect(titles(v)).toHaveLength(4)
    // The chapter with no name of its own is named by its place, as the writer's are.
    expect(titles(v)[2]).toMatch(/^Chapter \d$/)
    expect(v.words).toBeGreaterThan(10)
    expect(await v.dayStats()).toEqual(before)

    expect(entry).not.toBe('')
    const e = await v.history.get(entry)
    expect(e?.what).toBe('import')
    expect(e?.label).toBe('Draft.docx')
    await undoHistory(v, entry)
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2'])
  })

  it('brings everything in as scenes, in order, after a scene', async () => {
    const { v, one } = await book()
    const first = one.children[0]!
    await addImport(v, [twoChapters()], {
      at: { parentId: one.id, index: 1 },
      as: 'scenes',
      name: 'Draft.docx',
    })
    expect(one.children.map((c) => c.title)).toEqual([first.title, 'Dawn', 'Noon', '1', '2'])
    expect(titles(v)).toHaveLength(2)
  })

  it('makes one chapter per file when several files have none of their own', async () => {
    const { v } = await book()
    const a = await planText('ch2.txt', enc('First.\n\n***\n\nSecond.'))
    const b = await planText('ch10.txt', enc('Third.'))
    a.title = 'ch2'
    b.title = 'ch10'
    const added = await addImport(v, [a, b], {
      at: { parentId: v.manuscript.id },
      as: 'tree',
      name: '2 files',
    })
    expect(added.chapters).toBe(2)
    expect(titles(v).slice(-2)).toEqual(['ch2', 'ch10'])
    expect(v.manuscript.children.at(-2)!.children).toHaveLength(2)
  })

  it('makes pages before or after the story, a chapter’s scenes joined under their titles', async () => {
    const { v } = await book()
    const added = await addImport(v, [twoChapters()], {
      at: { parentId: v.manuscript.id },
      as: 'pages',
      side: 'back',
      name: 'Annexes.docx',
    })
    expect(added.pages).toBe(2)
    const back = bookPages(v).back
    expect(back.map((p) => p.node.title)).toEqual(['The Ferry', 'Untitled'])
    const text = (await v.readScene(back[0]!.node.id)).body
    expect(text).toContain('## Dawn')
    expect(text).toContain('By noon the coast was gone.')
  })

  it('turns an item the preview matched into that book page', async () => {
    const { v } = await book()
    const plan = twoChapters()
    plan.manuscript[0]!.title = 'Dedication'
    await addImport(v, [plan], {
      at: { parentId: v.manuscript.id },
      as: 'tree',
      name: 'Draft.docx',
      pages: { [nodeKey(0, [0])]: 'dedication' },
    })
    const dedication = bookPages(v).front.find((p) => p.kind === 'dedication')
    expect(dedication).toBeDefined()
    expect((await v.readScene(dedication!.node.id)).body).toContain('The ferry left at dawn.')
    expect(titles(v)).toHaveLength(3)
  })

  it('keeps a screenplay a screenplay in a prose book', async () => {
    const { v, one } = await book()
    const plan = planFountain(
      'pilot.fountain',
      enc('INT. FERRY - DAWN\n\nMara stands at the rail.\n'),
    )
    await addImport(v, [plan], { at: { parentId: one.id }, as: 'scenes', name: 'pilot.fountain' })
    const made = one.children.at(-1)!
    expect(made.meta.format).toBe('screenplay')
  })
})
