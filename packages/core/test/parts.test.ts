import { describe, expect, it } from 'vitest'
import {
  buildBook,
  MemoryFs,
  presetSettings,
  saveChapterNumbers,
  startPart,
  undoHistory,
  Vault,
} from '../src'
import { penOf, sampleVault } from './fixtures/book'

const scene = (id: string) => `---\nid: ${id}\ntype: scene\n---\n\nText of ${id}.\n`
const titles = (v: Vault) =>
  v
    .outline()
    .items.map((i) =>
      i.kind === 'part' ? [i.part.node.title, i.part.chapters.map((c) => c.title)] : i.node.title,
    )

function project(files: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
  return new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language: 'en',
      schema: 1,
      ...extra,
    }),
    ...files,
  })
}

describe('parts of the book', () => {
  it('reads a folder holding folders as a part, its folders as chapters', async () => {
    const v = await Vault.open(
      project({
        'Manuscript/01 Opening.md': scene('O'),
        'Manuscript/02 Arrival/01 Prelude.md': scene('P'),
        'Manuscript/02 Arrival/02 The harbour/01 A.md': scene('A'),
        'Manuscript/02 Arrival/03 Chapter 2/01 B.md': scene('B'),
        'Manuscript/03 Interlude/01 C.md': scene('C'),
      }),
    )
    const o = v.outline()
    expect(o.loose.map((s) => s.id)).toEqual(['O'])
    expect(o.parts.map((p) => p.node.title)).toEqual(['Arrival'])
    expect(o.parts[0]!.loose.map((s) => s.id)).toEqual(['P'])
    expect(o.chapters.map((c) => c.title)).toEqual(['The harbour', 'Chapter 2', 'Interlude'])
    expect(o.items.map((i) => i.kind)).toEqual(['scene', 'part', 'chapter'])

    expect(v.chapterOf('A')?.title).toBe('The harbour')
    expect(v.partOf('A')?.title).toBe('Arrival')
    expect(v.chapterOf('P')).toBeUndefined()
    expect(v.partOf('C')).toBeUndefined()
    expect(v.chapterOf('C')?.title).toBe('Interlude')
  })

  it('makes a part with a first chapter and scene, and keeps it a part when emptied', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    const one = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    await v.createScene(one.id, 'A')
    const made = await v.createPart()
    expect(titles(v)).toEqual(['Chapter 1', ['Part 1', ['Chapter 2']]])
    expect(made.scene.kind).toBe('scene')
    expect(v.chapterOf(made.scene.id)).toBe(made.chapter)

    // Its only chapter moves out: the part stays a part, now empty.
    await v.move(made.chapter.id, v.manuscript.id, 0)
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2', ['Part 1', []]])
    const again = await Vault.open(fs)
    expect(again.outline().parts).toHaveLength(1)
  })

  it('numbers chapters on through the book, or from 1 in each part', async () => {
    const fs = project()
    const v = await Vault.open(fs)
    await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    const first = await v.createPart()
    await v.createFolder(first.part.id, 'x', undefined, { auto: true })
    await v.createPart()
    expect(titles(v)).toEqual([
      'Chapter 1',
      ['Part 1', ['Chapter 2', 'Chapter 3']],
      ['Part 2', ['Chapter 4']],
    ])

    await saveChapterNumbers(v, 'part')
    expect(v.project.chapterNumbers).toBe('part')
    expect(titles(v)).toEqual([
      'Chapter 1',
      ['Part 1', ['Chapter 1', 'Chapter 2']],
      ['Part 2', ['Chapter 1']],
    ])

    await saveChapterNumbers(v, 'book')
    expect(v.project.chapterNumbers).toBeUndefined()
    const again = await Vault.open(fs)
    expect(titles(again)).toEqual([
      'Chapter 1',
      ['Part 1', ['Chapter 2', 'Chapter 3']],
      ['Part 2', ['Chapter 4']],
    ])
  })

  it('renumbers parts and their chapters as they move; the writer’s names stay', async () => {
    const v = await Vault.open(project())
    const a = await v.createPart()
    const b = await v.createPart()
    await v.rename(a.part.id, 'Arrival')
    await v.move(b.part.id, v.manuscript.id, 0)
    expect(titles(v)).toEqual([
      ['Part 1', ['Chapter 1']],
      ['Arrival', ['Chapter 2']],
    ])
    // A chapter moved between parts takes its new place's number.
    const second = v.outline().parts[1]!.chapters[0]!
    await v.move(second.id, v.outline().parts[0]!.node.id, 0)
    expect(titles(v)).toEqual([
      ['Part 1', ['Chapter 1', 'Chapter 2']],
      ['Arrival', []],
    ])
    await v.trash(v.outline().parts[0]!.node.id)
    expect(titles(v)).toEqual([['Arrival', []]])
  })

  it('keeps the name of a chapter Shiro named once it holds folders', async () => {
    const v = await Vault.open(project())
    const ch = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
    await v.createFolder(ch.id, 'Inside')
    expect(v.isPart(v.manuscript.children[0])).toBe(true)
    expect(titles(v)).toEqual([['Chapter 1', ['Inside']]])
  })

  it('exports an empty part as nothing, and numbers chapters in each part when asked', async () => {
    const v = await sampleVault()
    await v.createFolder(v.manuscript.id, 'Coda', undefined, { part: true })
    await v.saveProject({ chapterNumbers: 'part' })
    const book = buildBook({
      vault: v,
      settings: presetSettings('kdp-paperback', 'en'),
      publish: { penName: penOf('Ada Lark') },
      now: new Date('2027-03-01T10:00:00Z'),
    })
    const body = book.sections.filter((x) => x.role === 'body')
    expect(body.map((x) => [x.kind, x.label])).toEqual([
      ['part', 'Part One'],
      ['chapter', 'Chapter One'],
      ['chapter', 'Chapter Two'],
      ['part', 'Part Two'],
      ['chapter', 'Chapter One'],
    ])
  })

  it('lists what a part holds in reading order, scenes between its chapters too', async () => {
    const v = await Vault.open(
      project({
        'Manuscript/01 Arrival/01 Prelude.md': scene('P'),
        'Manuscript/01 Arrival/02 The harbour/01 A.md': scene('A'),
        'Manuscript/01 Arrival/03 Interlude.md': scene('I'),
        'Manuscript/01 Arrival/04 The wreck/01 B.md': scene('B'),
      }),
    )
    const part = v.outline().parts[0]!
    expect(part.items.map((i) => [i.kind, i.node.title])).toEqual([
      ['scene', 'Prelude'],
      ['chapter', 'The harbour'],
      ['scene', 'Interlude'],
      ['chapter', 'The wreck'],
    ])
    expect(part.loose.map((s) => s.id)).toEqual(['P', 'I'])
  })

  it('starts the first part at the first chapter, holding the book from there', async () => {
    const fs = project({
      'Manuscript/01 Intro.md': scene('I'),
      'Manuscript/02 Passport/01 A.md': scene('A'),
      'Manuscript/03 Mai phet/01 B.md': scene('B'),
      'Manuscript/04 Epilogue/01 C.md': scene('C'),
    })
    const v = await Vault.open(fs)
    // Wherever the writer is: a book with no part yet is taken whole.
    const made = await startPart(v, 'B')
    expect(made.made).toBeNull()
    expect(made.taken.map((n) => n.title)).toEqual(['Passport', 'Mai phet', 'Epilogue'])
    expect(v.outline().items.map((i) => i.kind)).toEqual(['scene', 'part'])
    expect(titles(v)).toEqual(['Intro', ['Part 1', ['Passport', 'Mai phet', 'Epilogue']]])
    expect(v.partOf('C')?.title).toBe('Part 1')
    expect(v.bodyOf('A')).toContain('Text of A.')

    // The writer drags the epilogue out, after the part: it is a chapter of the book again.
    const epilogue = v.outline().parts[0]!.chapters[2]!
    await v.move(epilogue.id, v.manuscript.id, v.manuscript.children.length)
    expect(titles(v)).toEqual(['Intro', ['Part 1', ['Passport', 'Mai phet']], 'Epilogue'])

    // Read again from disk, the book has the same shape.
    const again = await Vault.open(fs)
    expect(titles(again)).toEqual(['Intro', ['Part 1', ['Passport', 'Mai phet']], 'Epilogue'])
    expect(again.partOf('C')).toBeUndefined()
  })

  it('starts a later part after where the writer is, taking the rest of the part', async () => {
    const v = await Vault.open(
      project({
        'Manuscript/01 Arrival/01 One/01 A.md': scene('A'),
        'Manuscript/01 Arrival/02 Two/01 B.md': scene('B'),
        'Manuscript/01 Arrival/03 Between.md': scene('S'),
        'Manuscript/01 Arrival/04 Three/01 C.md': scene('C'),
        'Manuscript/02 Epilogue/01 E.md': scene('E'),
      }),
    )
    // From a scene of the part's second chapter: what follows that chapter goes with the new part,
    // and the chapter after the part, which was left outside it, stays outside.
    const split = await startPart(v, 'B')
    expect(split.taken.map((n) => n.title)).toEqual(['Between', 'Three'])
    expect(titles(v)).toEqual([['Arrival', ['One', 'Two']], ['Part 2', ['Three']], 'Epilogue'])
    expect(v.outline().parts[1]!.items.map((i) => i.node.title)).toEqual(['Between', 'Three'])

    // From the last chapter of a part there is nothing to take: a first chapter and scene.
    const next = await startPart(v, 'C')
    expect(next.taken).toEqual([])
    expect(next.made?.scenes).toHaveLength(1)
    expect(titles(v)).toEqual([
      ['Arrival', ['One', 'Two']],
      ['Part 2', ['Three']],
      ['Part 3', ['Chapter 4']],
      'Epilogue',
    ])

    // From a part's own page: after it, taking nothing of what was left outside.
    const arrival = v.outline().parts[0]!.node
    const after = await startPart(v, arrival.id)
    expect(after.taken).toEqual([])
    expect(titles(v).map((x) => (Array.isArray(x) ? x[0] : x))).toEqual([
      'Arrival',
      'Part 2',
      'Part 3',
      'Part 4',
      'Epilogue',
    ])
  })

  it('takes the chapters outside parts up to the next part', async () => {
    const v = await Vault.open(
      project({
        'Manuscript/01 Prologue/01 P.md': scene('P'),
        'Manuscript/02 One/01 A.md': scene('A'),
        'Manuscript/03 Two/01 B.md': scene('B'),
        'Manuscript/04 Arrival/01 Three/01 C.md': scene('C'),
      }),
    )
    const made = await startPart(v, 'P')
    expect(made.taken.map((n) => n.title)).toEqual(['One', 'Two'])
    expect(titles(v)).toEqual(['Prologue', ['Part 1', ['One', 'Two']], ['Arrival', ['Three']]])
  })

  it('undoes a part that took chapters in: they go back where they were', async () => {
    const v = await Vault.open(
      project({
        'Manuscript/01 One/01 A.md': scene('A'),
        'Manuscript/02 Two/01 B.md': scene('B'),
        'Manuscript/03 Three/01 C.md': scene('C'),
      }),
    )
    v.history.enabled = true
    await startPart(v)
    expect(titles(v)).toEqual([['Part 1', ['One', 'Two', 'Three']]])
    // One entry in History, a move for each chapter after the part itself: undone, the chapters
    // go back where they were and the part goes to the trash.
    const [entry] = await v.history.list()
    expect(entry!.what).toBe('part')
    expect(entry!.label).toBe('Part 1')
    expect(entry!.ops.map((op) => op.kind)).toEqual(['create', 'move', 'move', 'move'])
    await undoHistory(v, entry!.id)
    expect(titles(v)).toEqual(['One', 'Two', 'Three'])
    expect(v.partOf('A')).toBeUndefined()
  })

  it('moves several items at once, numbering their folders once', async () => {
    const v = await Vault.open(project())
    for (let i = 0; i < 4; i++)
      await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    const part = await v.createFolder(v.manuscript.id, 'Part 1', 1, { auto: true, part: true })
    const [, , b, c] = v.manuscript.children
    await v.moveAll([b!.id, c!.id], part.id, 0)
    expect(titles(v)).toEqual(['Chapter 1', ['Part 1', ['Chapter 2', 'Chapter 3']], 'Chapter 4'])
    expect(v.manuscript.children.map((n) => n.path)).toEqual([
      'Manuscript/01 Chapter 1',
      'Manuscript/02 Part 1',
      'Manuscript/03 Chapter 4',
    ])
    expect(v.outline().parts[0]!.chapters.map((n) => n.path)).toEqual([
      'Manuscript/02 Part 1/01 Chapter 2',
      'Manuscript/02 Part 1/02 Chapter 3',
    ])
  })

  it('keeps a part’s epigraph and prints it under the part’s title, attributed', async () => {
    const fs = project({
      'Manuscript/01 Arrival/01 The harbour/01 A.md': scene('A'),
    })
    const v = await Vault.open(fs)
    const part = v.outline().parts[0]!.node
    await v.updateFolder(part.id, { epigraph: 'All that we see is a dream.\n— Poe' })

    // Read again from disk, it is still there.
    const again = await Vault.open(fs)
    const read = again.outline().parts[0]!.node
    expect(read.meta.epigraph).toBe('All that we see is a dream.\n— Poe')

    const book = buildBook({
      vault: again,
      settings: presetSettings('kdp-paperback', 'en'),
      publish: { penName: penOf('Ada Lark') },
      now: new Date('2027-03-01T10:00:00Z'),
    })
    const sec = book.sections.find((x) => x.kind === 'part')!
    expect(sec.title).toBe('Arrival')
    const quote = sec.blocks[0]
    expect(quote?.t).toBe('quote')
    if (quote?.t !== 'quote') return
    expect(quote.by?.map((r) => r.text).join('')).toBe('Poe')

    // Emptied, it goes.
    await again.updateFolder(read.id, { epigraph: '  ' })
    expect(read.meta.epigraph).toBeUndefined()
  })
})
