import { describe, expect, it } from 'vitest'
import { MemoryFs, Vault } from '../src'

const scene = (id: string) => `---\nid: ${id}\ntype: scene\n---\n\nText.\n`
const titles = (v: Vault) => v.manuscript.children.map((c) => c.title)

function project(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  prefixes = true,
  files: Record<string, string> = {},
) {
  return new MemoryFs({
    '.shiro/project.json': JSON.stringify({
      id: 'P',
      title: 'T',
      type: 'novel',
      language,
      schema: 1,
      ...(prefixes ? {} : { prefixes: false }),
    }),
    ...files,
  })
}

describe('chapters named by Shiro', () => {
  it('renumber by place when moved, and the writer’s own names stay', async () => {
    const fs = project('fr')
    const v = await Vault.open(fs)
    const a = await v.createFolder(v.manuscript.id, 'Chapitre 1', undefined, { auto: true })
    await v.createScene(a.id, 'Une')
    await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    const c = await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    expect(titles(v)).toEqual(['Chapitre 1', 'Chapitre 2', 'Chapitre 3'])

    await v.move(c.id, v.manuscript.id, 1)
    expect(titles(v)).toEqual(['Chapitre 1', 'Chapitre 2', 'Chapitre 3'])
    expect(v.manuscript.children[1]).toBe(c)
    expect(c.path).toBe('Manuscript/02 Chapitre 2')

    // Named by the writer, even with the same shape: it keeps its name as it moves.
    await v.rename(c.id, 'Le port')
    await v.move(c.id, v.manuscript.id, 0)
    expect(titles(v)).toEqual(['Le port', 'Chapitre 2', 'Chapitre 3'])

    // A new chapter between two takes its place's number; the ones after it follow.
    await v.createFolder(v.manuscript.id, 'x', 1, { auto: true })
    expect(titles(v)).toEqual(['Le port', 'Chapitre 2', 'Chapitre 3', 'Chapitre 4'])

    // Trashed, the ones after close the gap; its scenes went with it.
    await v.trash(v.manuscript.children[1]!.id)
    expect(titles(v)).toEqual(['Le port', 'Chapitre 2', 'Chapitre 3'])

    const again = await Vault.open(fs)
    expect(titles(again)).toEqual(['Le port', 'Chapitre 2', 'Chapitre 3'])
    expect(again.scenes().map((s) => s.title)).toEqual(['Une'])
  })

  it('puts a trashed chapter back in its place with its scenes, renumbered (Board Undo)', async () => {
    const fs = project('en')
    const v = await Vault.open(fs)
    for (const s of ['A', 'B', 'C']) {
      const c = await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
      await v.createScene(c.id, s)
    }
    const mid = v.manuscript.children[1]!
    const parent = v.manuscript.id
    const path = mid.path
    const trashed = await v.trash(mid.id)
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2'])
    expect(v.scenes().map((s) => s.title)).toEqual(['A', 'C'])
    const back = await v.untrash(trashed, path, parent, 1)
    expect(back?.kind).toBe('folder')
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])
    expect(v.scenes().map((s) => s.title)).toEqual(['A', 'B', 'C'])
    const again = await Vault.open(fs)
    expect(titles(again)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3'])
    expect(again.scenes().map((s) => s.title)).toEqual(['A', 'B', 'C'])
  })

  it('treats a chapter never named by the writer, "Chapter 3", as Shiro’s', async () => {
    const fs = project('en', true, {
      'Manuscript/01 Chapter 1/01 A.md': scene('A'),
      'Manuscript/02 Chapter 3/01 B.md': scene('B'),
      'Manuscript/03 Chapter 2/01 C.md': scene('C'),
      'Manuscript/04 Prologue again/01 D.md': scene('D'),
    })
    const v = await Vault.open(fs)
    await v.arrange(
      v.manuscript.id,
      v.manuscript.children.map((c) => c.id),
    )
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3', 'Prologue again'])
    expect(v.scenes().map((s) => s.id)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('swaps two chapters’ names with prefixes off', async () => {
    const fs = project('en', false, {
      'Manuscript/Chapter 1/A.md': scene('A'),
      'Manuscript/Chapter 2/B.md': scene('B'),
    })
    const v = await Vault.open(fs)
    const second = v.manuscript.children[1]!
    await v.move(second.id, v.manuscript.id, 0)
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2'])
    const again = await Vault.open(fs)
    expect(titles(again)).toEqual(['Chapter 1', 'Chapter 2'])
    expect(again.scenes().map((s) => s.id)).toEqual(['B', 'A'])
  })
})

describe('withoutChapterNumber', () => {
  it('takes the number off a chapter name', async () => {
    const { withoutChapterNumber } = await import('../src')
    expect(withoutChapterNumber('Chapter 1: Starting Out')).toBe('Starting Out')
    expect(withoutChapterNumber('chapter 12 - The Tap')).toBe('The Tap')
    expect(withoutChapterNumber('Chapitre III — Le robinet')).toBe('Le robinet')
    expect(withoutChapterNumber('Ch. 4: Rain')).toBe('Rain')
    expect(withoutChapterNumber('3. The Tap')).toBe('The Tap')
    expect(withoutChapterNumber('Capítulo 2: La casa')).toBe('La casa')
  })
  it('leaves names that only look numbered', async () => {
    const { withoutChapterNumber } = await import('../src')
    expect(withoutChapterNumber('Chapter 3')).toBe('Chapter 3')
    expect(withoutChapterNumber('1984: The Year')).toBe('1984: The Year')
    expect(withoutChapterNumber('3.5 Ways to Sit')).toBe('3.5 Ways to Sit')
    expect(withoutChapterNumber('Settling the Mind')).toBe('Settling the Mind')
    expect(withoutChapterNumber('Chapter of Rain')).toBe('Chapter of Rain')
  })
})

describe('withoutChapterNumbers', () => {
  it('takes a bare number off only where chapters in a row carry numbers in a row', async () => {
    const { withoutChapterNumbers } = await import('../src')
    expect(withoutChapterNumbers(['1. The call', '2. The road', '3) The sea'])).toEqual([
      'The call',
      'The road',
      'The sea',
    ])
    // A name of the writer's that opens with a number keeps it.
    expect(withoutChapterNumbers(['Spring', '5. Mai', '10. Downing Street', 'Rain'])).toEqual([
      'Spring',
      '5. Mai',
      '10. Downing Street',
      'Rain',
    ])
    expect(withoutChapterNumbers(['10 Downing Street', '11 Downing Street'])).toEqual([
      '10 Downing Street',
      '11 Downing Street',
    ])
    expect(withoutChapterNumbers(['5. Mai'])).toEqual(['5. Mai'])
    // A chapter word says it is a number wherever it is, and counts beside a bare one.
    expect(withoutChapterNumbers(['Chapter 4: Rain', 'Fog'])).toEqual(['Rain', 'Fog'])
    expect(withoutChapterNumbers(['Chapter IV: Rain', '5. Fog'])).toEqual(['Rain', 'Fog'])
    expect(withoutChapterNumbers(['', '1. Ashore', '2. Inland'])).toEqual(['', 'Ashore', 'Inland'])
  })
})

describe('Chapter names in every book language', () => {
  it('names and knows chapters, parts and scenes in each', async () => {
    const {
      chapterTitle,
      isChapterTitle,
      partTitle,
      isPartTitle,
      sceneTitle,
      withoutChapterNumber,
    } = await import('../src')
    expect(chapterTitle('it', 3)).toBe('Capitolo 3')
    expect(chapterTitle('pl', 3, 'story')).toBe('Opowiadanie 3')
    expect(chapterTitle('ja', 3)).toBe('第3章')
    expect(chapterTitle('ko', 3)).toBe('제3장')
    expect(isChapterTitle('ja', '第12章')).toBe(true)
    expect(isChapterTitle('ja', '旅立ち')).toBe(false)
    expect(isChapterTitle('nl', 'Hoofdstuk 4')).toBe(true)
    expect(partTitle('zh', 2)).toBe('第2部')
    expect(isPartTitle('zh', '第2部')).toBe(true)
    expect(isPartTitle('sv', 'Del 2')).toBe(true)
    expect(sceneTitle('pt', 2)).toBe('Cena 2')
    expect(chapterTitle('xx', 1)).toBe('Chapter 1')
    expect(withoutChapterNumber('第3章 旅立ち')).toBe('旅立ち')
    expect(withoutChapterNumber('Capitolo 2: La casa')).toBe('La casa')
    expect(withoutChapterNumber('第3章')).toBe('第3章')
  })
})

describe('A word of the writer’s own for chapters', () => {
  it('names and renames Shiro’s chapters with it, and back', async () => {
    const { saveNames, bookNames } = await import('../src')
    const v = await Vault.open(project('en'))
    await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    await v.createFolder(v.manuscript.id, 'x', undefined, { auto: true })
    await v.createFolder(v.manuscript.id, 'The harbour')
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2', 'The harbour'])

    await saveNames(v, { chapter: '  Lesson ' })
    expect(bookNames(v.project).ownWord).toBe('Lesson')
    expect(bookNames(v.project).own.chapter).toBe(true)
    expect(titles(v)).toEqual(['Lesson 1', 'Lesson 2', 'The harbour'])
    expect(v.chapterTitle(3)).toBe('Lesson 3')

    await saveNames(v, { chapter: 'Day {n}' })
    expect(titles(v)).toEqual(['Day 1', 'Day 2', 'The harbour'])

    await saveNames(v, { chapter: null })
    expect(bookNames(v.project).ownWord).toBeNull()
    expect(titles(v)).toEqual(['Chapter 1', 'Chapter 2', 'The harbour'])
  })
  it('numbers the export’s chapter labels with it', async () => {
    const { chapterLabel } = await import('../src')
    expect(chapterLabel(3, 'word', 'en', 'chapter', 'Lesson')).toBe('Lesson 3')
    expect(chapterLabel(3, 'number', 'fr', 'chapter', 'Jour {n}')).toBe('Jour 3')
    expect(chapterLabel(3, 'none', 'en', 'chapter', 'Lesson')).toBe('')
  })
})
