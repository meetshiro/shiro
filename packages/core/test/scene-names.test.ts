import { describe, expect, it } from 'vitest'
import {
  autoSceneNaming,
  bookNames,
  createDefaultScene,
  LinkIndex,
  linkTargets,
  MemoryFs,
  parseItemTemplate,
  saveNames,
  sceneFromTemplate,
  Vault,
  wikilinkFor,
  type TextTemplate,
} from '../src'

// docs/specs/2026-11-22-scene-names.md

function project(extra: Record<string, unknown> = {}, files: Record<string, string> = {}) {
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

async function book(extra: Record<string, unknown> = {}, files: Record<string, string> = {}) {
  const fs = project(extra, files)
  const v = await Vault.open(fs)
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1', undefined, { auto: true })
  return { fs, v, ch }
}

const titles = (v: Vault, id: string) => v.node(id)!.children.map((c) => c.title)
const make = async (v: Vault, folder: string, index?: number) =>
  (await createDefaultScene(v, folder, index === undefined ? {} : { index })).node

describe('how a book names its new scenes', () => {
  it('numbers them in prose fiction and memoir, and asks for titles elsewhere', () => {
    expect(autoSceneNaming({ format: 'prose', fiction: true, genre: null })).toBe('number')
    expect(autoSceneNaming({ format: 'prose', fiction: false, genre: 'memoir' })).toBe('number')
    expect(autoSceneNaming({ format: 'prose', fiction: false, genre: null })).toBe('title')
    expect(autoSceneNaming({ format: 'screenplay', fiction: true, genre: null })).toBe('title')
    expect(autoSceneNaming({ format: 'poetry', fiction: true, genre: null })).toBe('title')
  })

  it('takes the writer’s choice over the book’s type', async () => {
    const { v } = await book()
    expect(bookNames(v.project).newScenes).toBe('number')
    expect(bookNames(v.project).own.newScenes).toBe(false)
    await saveNames(v, { newScenes: 'word' })
    expect(v.project.names).toEqual({ newScenes: 'word' })
    expect(bookNames(v.project)).toMatchObject({ newScenes: 'word', own: { newScenes: true } })
    await saveNames(v, { newScenes: null })
    expect(v.project.names).toBeUndefined()
  })
})

describe('scenes Shiro numbers', () => {
  it('in a novel, are named by their place and keep it as scenes move and go', async () => {
    const { fs, v, ch } = await book()
    const a = await make(v, ch.id)
    const b = await make(v, ch.id)
    expect(titles(v, ch.id)).toEqual(['1', '2'])
    expect(a.meta.auto_title).toBe('number')
    expect(a.path).toBe('Manuscript/01 Chapter 1/01 1.md')
    expect(await fs.read(a.path)).toContain('auto_title: number')

    // A scene between two takes its place's number; the one after it follows.
    const mid = await make(v, ch.id, 1)
    expect(titles(v, ch.id)).toEqual(['1', '2', '3'])
    expect(v.node(ch.id)!.children[1]).toBe(mid)
    expect(b.title).toBe('3')

    // Moved, then trashed: the numbers follow.
    await v.move(b.id, ch.id, 0)
    expect(v.node(ch.id)!.children.map((c) => c.id)).toEqual([b.id, a.id, mid.id])
    expect(titles(v, ch.id)).toEqual(['1', '2', '3'])
    await v.trash(a.id)
    expect(titles(v, ch.id)).toEqual(['1', '2'])
    expect(mid.title).toBe('2')

    const again = await Vault.open(fs)
    expect(again.scenes().map((s) => s.title)).toEqual(['1', '2'])
  })

  it('number among the scenes of their folder only, across chapters', async () => {
    const { v, ch } = await book()
    await make(v, ch.id)
    const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
    const x = await make(v, two.id)
    expect(x.title).toBe('1')
    await v.move(x.id, ch.id, 1)
    expect(titles(v, ch.id)).toEqual(['1', '2'])
  })

  it('stop following their place once the writer names them, even with a number', async () => {
    const { fs, v, ch } = await book()
    const a = await make(v, ch.id)
    const b = await make(v, ch.id)
    await v.rename(b.id, '7')
    expect(v.sceneNaming(v.node(b.id)!)).toBeNull()
    expect(await fs.read(v.node(b.id)!.path)).not.toContain('auto_title')
    await v.move(b.id, ch.id, 0)
    expect(titles(v, ch.id)).toEqual(['7', '2'])
    expect(a.title).toBe('2')
  })

  it('leave the writer’s names and scenes made before alone', async () => {
    const { v, ch } = await book()
    const old = await v.createScene(ch.id, 'New scene')
    const mine = await v.createScene(ch.id, 'The harbour')
    const fresh = await make(v, ch.id)
    expect(titles(v, ch.id)).toEqual(['New scene', 'The harbour', '3'])
    await v.trash(old.id)
    expect(titles(v, ch.id)).toEqual(['The harbour', '2'])
    expect(mine.title).toBe('The harbour')
    expect(fresh.title).toBe('2')
  })

  it('never take a number the writer gave a scene, with order prefixes off', async () => {
    const { v, ch } = await book({ prefixes: false })
    const a = await make(v, ch.id)
    const mine = await v.createScene(ch.id, '2')
    await make(v, ch.id)
    expect(titles(v, ch.id)).toEqual(['1', '2', '3'])
    await v.move(a.id, ch.id, 2)
    // "3" would be 2nd now, but "2" is the writer's: it stays where it is, named as it was.
    expect(mine.title).toBe('2')
    expect(new Set(titles(v, ch.id)).size).toBe(3)
  })

  it('in a split, the second half is numbered too', async () => {
    const { v, ch } = await book()
    const a = await make(v, ch.id)
    await make(v, ch.id)
    const tail = await v.createScene(ch.id, '1 (2)', 1, 'Tail.', { ...a.meta, id: undefined })
    expect(tail.meta.auto_title).toBe('number')
    expect(titles(v, ch.id)).toEqual(['1', '2', '3'])
  })

  it('in Notes, are not numbered', async () => {
    const { v } = await book()
    const n = (await createDefaultScene(v, v.notes.id)).node
    expect(n.title).toBe('New scene')
    expect(n.meta.auto_title).toBeUndefined()
  })
})

describe('word and title', () => {
  it('outside fiction, a new section is "Section 3", to be named first', async () => {
    const { v, ch } = await book({ fiction: false })
    const a = await make(v, ch.id)
    expect(a.title).toBe('Section 1')
    expect(a.meta.auto_title).toBe('title')
  })

  it('follow the book’s word and language', async () => {
    const { v, ch } = await book({ language: 'fr', names: { newScenes: 'word' } })
    const a = await make(v, ch.id)
    const b = await make(v, ch.id)
    expect([a.title, b.title]).toEqual(['Scène 1', 'Scène 2'])
    const kept = await v.createScene(ch.id, 'Scène 9')
    await saveNames(v, { scene: 'section' })
    expect(titles(v, ch.id)).toEqual(['Section 1', 'Section 2', 'Scène 9'])
    expect(kept.title).toBe('Scène 9')
  })

  it('memoir numbers its scenes like a novel', async () => {
    const { v, ch } = await book({ fiction: false, genre: 'memoir' })
    expect((await make(v, ch.id)).title).toBe('1')
  })
})

describe('templates', () => {
  const scene = (front: string) => {
    const { template, problems } = parseItemTemplate(
      `---\ntemplate: scene\nname: Journal day\n${front}---\n\n> What happened?\n`,
      'journal-day',
    )
    expect(problems).toEqual([])
    return template as TextTemplate
  }

  it('picked by name, a template without `names` names the scene after itself', async () => {
    const { v, ch } = await book()
    const made = await sceneFromTemplate(v, scene(''), { parentId: ch.id })
    expect(made.title).toBe('Journal day')
    expect(made.meta.auto_title).toBeUndefined()
  })

  it('as the chapter’s default, it leaves the name to the book', async () => {
    const { v, ch } = await book()
    const made = await sceneFromTemplate(v, scene(''), { parentId: ch.id }, { asDefault: true })
    expect(made.title).toBe('1')
    expect(made.meta.auto_title).toBe('number')
  })

  it('with a pattern, numbers its scenes with it, picked or by default', async () => {
    const { v, ch } = await book()
    const t = scene("names: 'Day {n}'\n")
    expect(t.names).toBe('Day {n}')
    const made = await sceneFromTemplate(v, t, { parentId: ch.id })
    const a = await v.createScene(ch.id, made.title, undefined, made.body, made.meta)
    const again = await sceneFromTemplate(v, t, { parentId: ch.id }, { asDefault: true })
    await v.createScene(ch.id, again.title, 0, again.body, again.meta)
    expect(titles(v, ch.id)).toEqual(['Day 1', 'Day 2'])
    expect(a.title).toBe('Day 2')
  })

  it('a title given or answered wins over every way of naming', async () => {
    const { v, ch } = await book()
    const made = await sceneFromTemplate(v, scene("names: 'Day {n}'\n"), {
      parentId: ch.id,
      title: 'Arrival',
    })
    expect(made.title).toBe('Arrival')
    expect(made.meta.auto_title).toBeUndefined()
  })

  it('says what is wrong with `names`', () => {
    const { problems } = parseItemTemplate(
      '---\ntemplate: scene\nname: X\nnames: numbers\n---\n\nText.\n',
      'x',
    )
    expect(problems.join(' ')).toMatch(/names: numbers/)
  })
})

describe('labels', () => {
  it('a scene named only by a number says its chapter', async () => {
    const { v, ch } = await book()
    const a = await make(v, ch.id)
    expect(v.numberedLabel(a, (c, t) => `${c} · ${t}`)).toBe('Chapter 1 · 1')
    const b = await v.createScene(ch.id, 'Harbour')
    expect(v.numberedLabel(b, (c, t) => `${c} · ${t}`)).toBe('Harbour')
  })
})

describe('links to scenes Shiro numbers', () => {
  it('the link picker writes a numbered scene with its chapter', async () => {
    const { v, ch } = await book()
    const a = await make(v, ch.id)
    const index = new LinkIndex(linkTargets(v, []))
    expect(wikilinkFor(index.get(a.id)!, index)).toBe('[[Chapter 1/1|1]]')
  })

  it('follow a scene when its number changes, keeping their heading and words', async () => {
    const { v, ch } = await book()
    const one = await make(v, ch.id)
    const two = await make(v, ch.id)
    const note = await v.createScene(
      v.notes.id,
      'Plan',
      undefined,
      'See [[Chapter 1/2#End|the ending]] and [[Chapter 1/1]].\n',
    )
    await v.move(two.id, ch.id, 0)
    expect(titles(v, ch.id)).toEqual(['1', '2'])
    expect(v.bodyOf(note.id)).toBe('See [[Chapter 1/1#End|the ending]] and [[Chapter 1/2]].\n')
    expect(one.title).toBe('2')
  })

  it('say the new number where the picker wrote the old one, in a table too', async () => {
    const { v, ch } = await book()
    await make(v, ch.id)
    const two = await make(v, ch.id)
    const note = await v.createScene(
      v.notes.id,
      'Plan',
      undefined,
      'Go to [[Chapter 1/2|2]].\n\n| a |\n| - |\n| [[Chapter 1/2\\|2]] |\n',
    )
    await v.move(two.id, ch.id, 0)
    expect(v.bodyOf(note.id)).toBe(
      'Go to [[Chapter 1/1|1]].\n\n| a |\n| - |\n| [[Chapter 1/1\\|1]] |\n',
    )
  })

  it('follow a scene when Shiro renumbers its chapter', async () => {
    const { v, ch } = await book()
    await make(v, ch.id)
    const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
    const x = await make(v, two.id)
    await v.saveScene(x.id, 'Back to [[Chapter 1/1]].\n')
    const note = await v.createScene(v.notes.id, 'Plan', undefined, 'Read [[Chapter 2/1]].\n')
    await v.move(two.id, v.manuscript.id, 0)
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2'])
    // The chapter that held x is Chapter 1 now; the one x linked to, Chapter 2.
    expect(v.bodyOf(note.id)).toBe('Read [[Chapter 1/1]].\n')
    expect(v.bodyOf(x.id)).toBe('Back to [[Chapter 2/1]].\n')
  })

  it('leave links to the writer’s names alone', async () => {
    const { v, ch } = await book()
    await make(v, ch.id)
    const mine = await v.createScene(ch.id, 'Harbour')
    const note = await v.createScene(v.notes.id, 'Plan', undefined, 'See [[Harbour]].\n')
    await v.move(mine.id, ch.id, 0)
    expect(v.bodyOf(note.id)).toBe('See [[Harbour]].\n')
  })
})

describe('a pattern that counts through the book', () => {
  it('numbers its scenes on through the chapters, and moves them on as one is added', async () => {
    const { v, ch } = await book()
    const two = await v.createFolder(v.manuscript.id, 'Chapter 2', undefined, { auto: true })
    const day = async (folder: string, index?: number) => {
      const named = v.newSceneName(folder, 'Day {n:book}', index)
      return v.createScene(folder, named.title, index, '', named.meta)
    }
    await day(ch.id)
    await day(two.id)
    await day(two.id)
    expect([...titles(v, ch.id), ...titles(v, two.id)]).toEqual(['Day 1', 'Day 2', 'Day 3'])
    // Another scene in the first chapter, not a day, takes no number of theirs.
    await make(v, ch.id)
    await day(ch.id)
    expect(titles(v, ch.id)).toEqual(['Day 1', '2', 'Day 2'])
    expect(titles(v, two.id)).toEqual(['Day 3', 'Day 4'])
    await v.trash(v.node(ch.id)!.children[0]!.id)
    expect(titles(v, ch.id)).toEqual(['1', 'Day 1'])
    expect(titles(v, two.id)).toEqual(['Day 2', 'Day 3'])
  })

  it('is a way of naming a template can give', () => {
    const { template, problems } = parseItemTemplate(
      "---\ntemplate: scene\nname: Day\nnames: 'Day {n:book}'\n---\n\nText.\n",
      'day',
    )
    expect(problems).toEqual([])
    expect((template as TextTemplate).names).toBe('Day {n:book}')
  })
})
