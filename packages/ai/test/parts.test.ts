import { describe, expect, it } from 'vitest'
import {
  applyAll,
  BUILTIN_SKILLS,
  buildContext,
  DEFAULT_GUARDS,
  newChangeSet,
  outlineRules,
  outlineText,
  readOutline,
  runTool,
  type ToolCtx,
} from '../src'
import { makeBook } from './helpers'

type Book = Awaited<ReturnType<typeof makeBook>>

const ctxOf = (book: Book, mode: ToolCtx['mode'] = 'manual'): ToolCtx => ({
  book,
  mode,
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

const onBoard = (b: Book, harness: 'agent' | 'guided') =>
  buildContext(b, {
    harness,
    focus: { view: 'board', scenes: [], mode: 'cards' },
    viewOn: true,
    pinned: [],
    skills: [],
    memory: '',
    locale: 'en',
    mode: 'auto',
  })

describe('the Board, as each harness is told it', () => {
  it('never offers a model without tools the structure tool', async () => {
    const b = await makeBook()
    const c = onBoard(b, 'guided')
    expect(c.focusText).not.toContain('structure')
    expect(c.focusText).not.toContain('create_chapter')
    expect(c.focusText).toContain('has no tools')
    expect(c.system.map((s) => s.text).join('\n')).toContain('You have no tools')
  })

  it('shows a part as a part, its chapters under it, and how to add both', async () => {
    const b = await makeBook()
    const v = b.vault
    const part = await v.createFolder(v.manuscript.id, 'Part I: Departure', 0, { part: true })
    await v.move(v.manuscript.children.find((c) => c.title === 'Chapter 1')!.id, part.id, 0)
    const c = onBoard(b, 'agent')
    expect(c.focusText).toContain('Part: Part I: Departure')
    expect(c.focusText).toContain('  Chapter 1 (chapter')
    expect(c.focusText).toContain('1 part, 1 chapter, 3 scenes')
    expect(c.focusText).toContain('create_part')
    expect(c.focusText).toContain('into')
  })
})

describe('parts with the structure tool', () => {
  it('creates a chapter in a part, and refuses a part written as a chapter', async () => {
    const b = await makeBook()
    const v = b.vault
    await v.createFolder(v.manuscript.id, 'Part I: Demystifying the Machine', undefined, {
      part: true,
    })
    const ctx = ctxOf(b)
    const wrong = await runTool(
      'structure',
      { action: 'create_chapter', title: 'Part I: Demystifying the Machine' },
      ctx,
    )
    expect(wrong.isError).toBe(true)
    expect(wrong.content).toContain('create_part')
    const r = await runTool(
      'structure',
      {
        action: 'create_chapter',
        title: 'A Tractor for the Mind',
        into: 'Part I: Demystifying the Machine',
      },
      ctx,
    )
    expect(r.isError).toBeFalsy()
    expect((await applyAll(b, ctx.changes)).applied).toBe(1)
    const part = v.manuscript.children.find((c) => v.isPart(c))!
    expect(part.children.map((c) => c.title)).toEqual(['A Tractor for the Mind'])
    // A chapter named like "Part of the problem" or "Parte civil" is a chapter.
    for (const title of ['Part of the problem', 'Parte civil', 'Part I played'])
      expect(
        (await runTool('structure', { action: 'create_chapter', title }, ctxOf(b))).isError,
        title,
      ).toBeFalsy()
    // Asked again in the same reply, a part's name is the writer's chapter title.
    const again = ctxOf(b)
    const named = { action: 'create_chapter', title: 'Part One' }
    expect((await runTool('structure', named, again)).isError).toBe(true)
    expect((await runTool('structure', named, again)).isError).toBeFalsy()
  })

  it('keeps a proposed chapter’s part when the part is renamed before it is applied', async () => {
    const b = await makeBook()
    const v = b.vault
    const part = await v.createFolder(v.manuscript.id, 'Departure', undefined, { part: true })
    const ctx = ctxOf(b)
    await runTool(
      'structure',
      { action: 'create_chapter', title: 'At sea', into: 'Departure' },
      ctx,
    )
    await v.rename(part.id, 'Part I: Departure')
    await v.createFolder(v.manuscript.id, 'Prologue', 0)
    expect((await applyAll(b, ctx.changes)).applied).toBe(1)
    expect(part.children.map((c) => c.title)).toEqual(['At sea'])
  })

  it('gives a new part its first chapter’s title', async () => {
    const b = await makeBook()
    const r = await runTool(
      'structure',
      {
        action: 'create_part',
        title: 'Part I: Demystifying the Machine',
        chapter: 'A Tractor for the Mind',
      },
      ctxOf(b, 'auto'),
    )
    expect(r.isError).toBeFalsy()
    const part = b.vault.manuscript.children.find((c) => b.vault.isPart(c))!
    expect(part.title).toBe('Part I: Demystifying the Machine')
    expect(part.children.map((c) => c.title)).toEqual(['A Tractor for the Mind'])
    expect(r.content).toContain('A Tractor for the Mind')
  })
})

describe('parts in an outline', () => {
  it('keeps each chapter’s part apart from its title, through the round trip', () => {
    const o = readOutline(
      {
        chapters: [
          { title: 'Turning on the tap', part: '', scenes: [{ title: 'Hook', synopsis: 'x' }] },
          {
            title: 'A tractor for the mind',
            part: 'Part I: Demystifying the machine',
            scenes: [{ title: 'Leaps', synopsis: 'y' }],
          },
          {
            title: 'How intelligence really works',
            part: 'Part I: Demystifying the machine',
            scenes: [{ title: 'Cats', synopsis: 'z' }],
          },
        ],
      },
      1,
    )!
    expect(o.chapters[0]).not.toHaveProperty('part')
    expect(o.chapters[1]!.part).toBe('Part I: Demystifying the machine')
    const text = outlineText(o)
    expect(text.match(/^Part: /gm)).toHaveLength(1)
    expect(text).toContain('2. A tractor for the mind (part Part I: Demystifying the machine)')
  })

  it('asks for parts, chapters only, or parts when the writer wants them', () => {
    expect(outlineRules('English', { parts: true })).toContain('Group the chapters into')
    expect(outlineRules('English', { parts: false })).toContain('Chapters only')
    expect(outlineRules('English')).toContain('Use parts only when')
    const nonFiction = outlineRules('English', {}, 'section')
    expect(nonFiction).toContain('one to four sections')
    expect(nonFiction).toContain('what the reader comes away with')
    expect(nonFiction).not.toContain('what they want')
  })
})

describe('the outline changed', () => {
  it('tells the app when a chapter lands, in Auto or once applied in Manual', async () => {
    const b = await makeBook()
    let told = 0
    b.hooks = { ...b.hooks, outlineChanged: () => told++ }
    const auto = ctxOf(b, 'auto')
    await runTool('structure', { action: 'create_chapter', title: 'Keeping the practice' }, auto)
    expect(told).toBeGreaterThan(0)
    const manual = ctxOf(b)
    await runTool('structure', { action: 'create_chapter', title: 'A daily habit' }, manual)
    expect(b.vault.outline().chapters.map((c) => c.title)).not.toContain('A daily habit')
    const before = told
    expect((await applyAll(b, manual.changes)).applied).toBe(1)
    expect(told).toBeGreaterThan(before)
    expect(b.vault.outline().chapters.map((c) => c.title)).toContain('A daily habit')
  })
})
