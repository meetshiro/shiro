import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  newChangeSet,
  newConversation,
  OUTLINE_COMMENT_TOOLS,
  OUTLINE_MAX_CHAPTERS,
  OUTLINE_MAX_SCENES,
  outlineRules,
  outlineText,
  parseSkill,
  readOutline,
  runTool,
  runTurn,
  ScriptedAdapter,
  serializeSkill,
  skillStartInputs,
  startMessage,
  startMissing,
  startValues,
  suggestNextChapter,
  suggestOutline,
  suggestScenes,
  toolbox,
  waitingOutline,
  type ModelHandle,
  type OutlineHost,
  type OutlineIdea,
  type StartInput,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })
const reply = (o: unknown) => new ScriptedAdapter([{ text: JSON.stringify(o) }])
const sent = (a: ScriptedAdapter) =>
  JSON.stringify(a.requests[0]!.messages[0]!.content[0]).replace(/\\n/g, '\n')

const TWO: OutlineIdea = {
  chapters: [
    { title: 'Arrival', scenes: [{ title: 'The ferry', synopsis: 'Mara lands.' }] },
    { title: 'Storm', scenes: [{ title: 'Night', synopsis: 'The light goes out.' }] },
  ],
}

function host(start: OutlineIdea | null = null): OutlineHost & { shown: OutlineIdea[] } {
  let now = start
  const shown: OutlineIdea[] = []
  return {
    shown,
    current: () => now,
    show: (o) => {
      now = o
      shown.push(o)
    },
  }
}

/** An outline of `n` chapters, `scenes` scenes each, named "Chapter title 1"... */
const many = (n: number, scenes = 1): OutlineIdea => ({
  chapters: Array.from({ length: n }, (_, i) => ({
    title: `Part of the tide ${i + 1}`,
    scenes: Array.from({ length: scenes }, (_, k) => ({
      title: `Scene ${i + 1}.${k + 1}`,
      synopsis: 'It turns.',
    })),
  })),
})

describe('Outline options', () => {
  it('asks for the length and feel the writer chose', async () => {
    expect(outlineRules('English')).toContain('between 8 and 24 chapters')
    expect(outlineRules('English', { length: 'short', feel: ['tense', 'quiet'] })).toContain(
      'about 8 chapters',
    )
    expect(outlineRules('English', { feel: ['tense', 'quiet'] })).toContain(
      'It should feel tense, quiet.',
    )
    const b = await makeBook()
    const a = reply(TWO)
    expect(await suggestOutline(handle(a), b, 'A keeper.', undefined, { length: 'long' })).toEqual(
      TWO,
    )
    expect(sent(a)).toContain('about 24 chapters')
  })

  it('asks for one chapter, and keeps it, when the length is one chapter long', async () => {
    // A 3,000-word guide at 3,000 words a chapter, or a short story: one chapter is the outline.
    expect(outlineRules('English', { words: 3000, chapterWords: 3000 })).toContain(
      'Suggest an outline in English: one chapter,',
    )
    const one = { chapters: [TWO.chapters[0]!] }
    const b = await makeBook()
    const a = reply(one)
    expect(
      await suggestOutline(handle(a), b, 'A keeper.', undefined, {
        words: 3000,
        chapterWords: 3000,
      }),
    ).toEqual(one)
    expect(a.requests).toHaveLength(1)
  })

  it('reads one chapter when one is enough', () => {
    const one = { chapters: [TWO.chapters[0]] }
    expect(readOutline(one)).toBeNull()
    expect(readOutline(one, 1)).toEqual(one)
  })

  it('reads a short story’s outline with no chapter: an empty title, first only', () => {
    const story = {
      chapters: [{ title: '', scenes: [{ title: 'The ferry', synopsis: 'Lands.' }] }],
    }
    expect(readOutline(story, 1)).toEqual(story)
    // Then chapters may follow it; a chapter with no title anywhere else is not one.
    const o = readOutline(
      {
        chapters: [
          ...story.chapters,
          { title: 'After', scenes: [{ title: 'Home' }] },
          { title: ' ', scenes: [{ title: 'Lost' }] },
        ],
      },
      1,
    )
    expect(o?.chapters.map((c) => c.title)).toEqual(['', 'After'])
    expect(outlineText(o!)).toContain('(no chapter, empty title)\n   - The ferry: Lands.\n1. After')
    // A piece one chapter long may have none; a longer one is never told so.
    expect(outlineRules('English', { words: 3000, chapterWords: 3000 })).toContain(
      'give one chapter with an empty title',
    )
    expect(outlineRules('English', { words: 30000, chapterWords: 3000 })).not.toContain(
      'empty title',
    )
  })

  it('keeps the number out of chapter names: Shiro numbers them', () => {
    expect(outlineRules('English')).toContain('Shiro numbers the chapters itself')
    const o = readOutline(
      {
        chapters: [
          { title: 'Chapter 1: Starting Out', scenes: [{ title: 'Myths' }] },
          { title: '2. Settling the Mind', scenes: [{ title: 'Wandering' }] },
          { title: 'Chapter 3', scenes: [{ title: 'Breath' }] },
        ],
      },
      1,
    )
    expect(o?.chapters.map((c) => c.title)).toEqual([
      'Starting Out',
      'Settling the Mind',
      'Chapter 3',
    ])
  })
  it('suggests the one chapter that comes next', async () => {
    const b = await makeBook()
    const a = reply(TWO)
    const got = await suggestNextChapter(handle(a), b)
    expect(got).toEqual({ chapters: [TWO.chapters[0]] })
    expect(sent(a)).toContain('comes after the last chapter above')
    expect(sent(a)).toContain('Chapter: Chapter 1')
  })
  it('the next chapter is always a chapter', async () => {
    const b = await makeBook()
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({ chapters: [{ title: '', scenes: [{ title: 'x', synopsis: '' }] }] }),
      },
      {
        text: JSON.stringify({ chapters: [{ title: '', scenes: [{ title: 'x', synopsis: '' }] }] }),
      },
    ])
    expect(await suggestNextChapter(handle(a), b)).toBeNull()
  })
})

describe('What happens next in a chapter', () => {
  it('places every scene after the chapter’s last one, and drops the rest', async () => {
    const b = await makeBook()
    const chapter = b.vault.chapterOf(sceneId(b, 'The Harbour'))!.id
    const a = reply({
      scenes: [
        { after: 3, title: 'Out at sea', synopsis: 'Mara rows out.', why: 'It goes on.' },
        { after: 1, title: 'Back home', synopsis: 'Joss waits.', why: 'Then this.' },
        { after: 9, title: 'Nowhere', synopsis: '', why: '' },
      ],
    })
    const got = await suggestScenes(handle(a), b, 'en', undefined, { chapter })
    const last = sceneId(b, 'Empty')
    expect(got.map((s) => [s.title, s.after])).toEqual([
      ['Out at sea', last],
      ['Back home', last],
    ])
    expect(sent(a)).toContain('what happens next in the chapter')
    expect(sent(a)).toContain('The first goes after scene 3')
  })
})

describe('The outline tool', () => {
  const ctx = (b: Awaited<ReturnType<typeof makeBook>>, outline?: OutlineHost): ToolCtx => ({
    book: b,
    mode: 'manual',
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
    ...(outline ? { outline } : {}),
  })

  it('shows the outline on the Board and writes nothing into the book', async () => {
    const b = await makeBook()
    const before = b.vault.scenes().length
    const h = host()
    const r = await runTool('outline', TWO, ctx(b, h))
    expect(r.isError).toBeUndefined()
    expect(r.receipt).toBe('Outlined 2 chapters, 2 scenes on the Board')
    expect(h.shown).toEqual([TWO])
    expect(b.vault.scenes()).toHaveLength(before)
  })

  it('shows a short story’s outline with no chapter', async () => {
    const b = await makeBook()
    const h = host()
    const story = {
      chapters: [
        {
          title: '',
          scenes: [
            { title: 'The ferry', synopsis: 'Mara lands.' },
            { title: 'The light', synopsis: 'It goes out.' },
          ],
        },
      ],
    }
    const r = await runTool('outline', story, ctx(b, h))
    expect(r.receipt).toBe('Outlined 2 scenes without a chapter on the Board')
    expect(h.shown).toEqual([story])
  })

  it('keeps the label, cast, place and properties the book has, as key and value pairs', async () => {
    const b = await makeBook()
    b.cast.push({ entry: 'Joss Tamberlane', role: 'supporting' })
    await b.vault.saveProject({
      labels: [{ name: 'Storm', color: 'slate' }],
      fields: [{ key: 'tension', name: 'Tension', type: 'rating' }],
    })
    const h = host()
    const scene = {
      title: 'Ferry',
      synopsis: 'Mara lands.',
      pov: 'Mara Vey',
      label: 'Storm',
      cast: ['Joss Tamberlane', 'Mara Vey'],
      place: 'Port Laurent',
      props: [
        { key: 'tension', value: '6' },
        { key: 'unknown', value: '3' },
      ],
    }
    await runTool('outline', { chapters: [{ title: 'Arrival', scenes: [scene] }] }, ctx(b, h))
    expect(h.shown[0]!.chapters[0]!.scenes[0]).toEqual({
      title: 'Ferry',
      synopsis: 'Mara lands.',
      pov: 'Mara Vey',
      label: 'Storm',
      cast: ['Joss Tamberlane'],
      place: 'Port Laurent',
      props: { tension: 6 },
    })
  })

  it('keeps the ratings Shiro proposed while the outline gives them values, and drops one sent without', async () => {
    const b = await makeBook()
    const rated = (pull?: string): OutlineIdea => ({
      chapters: [
        {
          title: 'Arrival',
          scenes: [
            {
              title: 'Ferry',
              synopsis: 'Mara lands.',
              ...(pull ? { props: { pull: Number(pull) } } : {}),
            },
          ],
        },
      ],
      fields: [{ key: 'pull', name: 'Pull', type: 'rating', help: 'How hard the island pulls.' }],
    })
    const h = host(rated('4'))
    // The chat is told which ratings are Shiro's, and how to drop one.
    const told = waitingOutline(h)!
    expect(told).toContain('- pull (Pull): How hard the island pulls.')
    expect(told).toContain('use outline_change with drop_rating')
    const scene = (props?: { key: string; value: string }[]) => ({
      chapters: [
        { title: 'Arrival', scenes: [{ title: 'Ferry', synopsis: 'Mara lands.', props }] },
      ],
    })
    await runTool('outline', scene([{ key: 'pull', value: '6' }]), ctx(b, h))
    expect(h.shown[0]!.fields?.map((f) => f.key)).toEqual(['pull'])
    expect(h.shown[0]!.chapters[0]!.scenes[0]!.props).toEqual({ pull: 6 })
    await runTool('outline', scene(), ctx(b, h))
    expect(h.shown[1]!.fields).toBeUndefined()
    expect(waitingOutline(h)).not.toContain('Ratings you proposed')
  })

  it('takes every outline With AI allows: 50 chapters, a long chapter, an empty one', async () => {
    const b = await makeBook()
    const h = host()
    const o = many(50)
    o.chapters[1]!.scenes = many(1, 9).chapters[0]!.scenes
    o.chapters[2]!.scenes = []
    const r = await runTool('outline', o, ctx(b, h))
    expect(r.isError).toBeUndefined()
    const shown = h.shown[0]!
    expect(shown.chapters).toHaveLength(50)
    expect(shown.chapters[1]!.scenes).toHaveLength(9)
    expect(shown.chapters[2]).toMatchObject({ title: 'Part of the tide 3', scenes: [] })
    // Its limits are With AI's own, the outline call's too.
    expect(OUTLINE_MAX_CHAPTERS).toBe(60)
    expect(readOutline(many(70, OUTLINE_MAX_SCENES + 2), 1)!.chapters).toHaveLength(60)
    expect(readOutline(many(1, OUTLINE_MAX_SCENES + 2), 1)!.chapters[0]!.scenes).toHaveLength(
      OUTLINE_MAX_SCENES,
    )
  })

  it('refuses a whole outline built on one that has moved on, and gives the outline as it is', async () => {
    const b = await makeBook()
    let moved = true
    let seen = 0
    const h = {
      ...host(TWO),
      moved: () => moved,
      seen: () => {
        seen++
        moved = false
      },
    }
    const r = await runTool('outline', many(2), ctx(b, h))
    expect(r.isError).toBe(true)
    expect(r.content).toContain('changed since you read it')
    expect(r.content).toContain('1. Arrival')
    expect(h.shown).toEqual([])
    expect(seen).toBe(1)
    // Built on the outline it was given: taken.
    expect((await runTool('outline', many(2), ctx(b, h))).isError).toBeUndefined()
    expect(h.shown).toHaveLength(1)
  })

  it('makes small changes on the outline as it is now, by title, all or none', async () => {
    const b = await makeBook()
    const h = host(many(3, 2))
    const r = await runTool(
      'outline_change',
      {
        changes: [
          { action: 'rename_chapter', chapter: 'part of the tide 2', title: 'Low water' },
          { action: 'edit_scene', scene: 'Scene 1.1', synopsis: 'She finds the map.' },
          { action: 'move_scene', scene: 'Scene 3.2', to: 'Low water', first: true },
          { action: 'add_scene', chapter: 'Low water', after: 'Scene 2.1', title: 'The letter' },
          { action: 'merge_chapters', chapter: 'Part of the tide 1', to: 'Part of the tide 3' },
          { action: 'add_chapter', title: 'Coda', after: 'Low water' },
          { action: 'remove_scene', scene: 'Scene 2.2' },
        ],
      },
      ctx(b, h),
    )
    expect(r.isError).toBeUndefined()
    const o = h.shown[0]!
    expect(o.chapters.map((c) => c.title)).toEqual(['Part of the tide 1', 'Low water', 'Coda'])
    expect(o.chapters[0]!.scenes.map((s) => s.title)).toEqual([
      'Scene 1.1',
      'Scene 1.2',
      'Scene 3.1',
    ])
    expect(o.chapters[0]!.scenes[0]!.synopsis).toBe('She finds the map.')
    expect(o.chapters[1]!.scenes.map((s) => s.title)).toEqual([
      'Scene 3.2',
      'Scene 2.1',
      'The letter',
    ])
    expect(o.chapters[2]!.scenes).toEqual([])
    // A target that is not there: said plainly, and nothing of the call made.
    const miss = await runTool(
      'outline_change',
      {
        changes: [
          { action: 'rename_chapter', chapter: 'Low water', title: 'Ebb' },
          { action: 'remove_scene', scene: 'The lighthouse' },
        ],
      },
      ctx(b, h),
    )
    expect(miss.isError).toBe(true)
    expect(miss.content).toContain('No scene "The lighthouse"')
    expect(h.shown).toHaveLength(1)
    expect(h.current()!.chapters[1]!.title).toBe('Low water')
  })

  it('drops a rating it proposed as a small change: from the outline and every scene', async () => {
    const b = await makeBook()
    const o: OutlineIdea = {
      chapters: [
        {
          title: 'Arrival',
          scenes: [{ title: 'Ferry', synopsis: 'Mara lands.', props: { pull: 4, doubt: 2 } }],
        },
        { title: 'Storm', scenes: [{ title: 'Night', synopsis: 'Dark.', props: { pull: 7 } }] },
      ],
      fields: [
        { key: 'pull', name: 'Pull', type: 'rating' },
        { key: 'doubt', name: 'Doubt', type: 'rating' },
      ],
    }
    const h = host(o)
    const r = await runTool(
      'outline_change',
      { changes: [{ action: 'drop_rating', rating: 'pull' }] },
      ctx(b, h),
    )
    expect(r.isError).toBeUndefined()
    const shown = h.shown[0]!
    expect(shown.fields?.map((f) => f.key)).toEqual(['doubt'])
    expect(shown.chapters[0]!.scenes[0]!.props).toEqual({ doubt: 2 })
    expect(shown.chapters[1]!.scenes[0]!.props).toBeUndefined()
    // One it did not propose: said, nothing changed.
    const miss = await runTool(
      'outline_change',
      { changes: [{ action: 'drop_rating', rating: 'Heat' }] },
      ctx(b, h),
    )
    expect(miss.isError).toBe(true)
    expect(h.shown).toHaveLength(1)
  })

  it('moves a chapter into the part of the chapter it lands after, as the sheet shows it', async () => {
    const b = await makeBook()
    const ch = (title: string, part: string) => ({
      title,
      part,
      scenes: [{ title: `${title} scene`, synopsis: '' }],
    })
    const h = host({ chapters: [ch('A', 'One'), ch('B', 'One'), ch('C', 'Two'), ch('D', 'Two')] })
    await runTool(
      'outline_change',
      { changes: [{ action: 'move_chapter', chapter: 'D', after: 'A' }] },
      ctx(b, h),
    )
    expect(h.shown[0]!.chapters.map((c) => `${c.part}:${c.title}`)).toEqual([
      'One:A',
      'One:D',
      'One:B',
      'Two:C',
    ])
  })

  it('refuses where there is no Board to show it on', async () => {
    const b = await makeBook()
    const r = await runTool('outline', TWO, ctx(b))
    expect(r.isError).toBe(true)
  })

  it('is offered only with a Board to show it on', () => {
    expect(toolbox(undefined).specs.map((t) => t.name)).not.toContain('outline')
    expect(toolbox({ outline: host() }).specs.map((t) => t.name)).toContain('outline')
    expect(toolbox({ outline: host() }).reads('outline', TWO)).toBe(true)
    expect(toolbox(undefined).specs.map((t) => t.name)).not.toContain('outline_change')
    expect(toolbox({ outline: host() }).reads('outline_change', {})).toBe(true)
  })

  it('gives a turn only the tools it is allowed: a comment on the outline reads and outlines', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([{ text: 'Done.' }])
    await runTurn({
      model: handle(adapter),
      book: b,
      conversation: newConversation('auto'),
      text: 'Add a chapter about her childhood',
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      services: { outline: host(TWO) },
      tools: OUTLINE_COMMENT_TOOLS,
    })
    const names = adapter.requests[0]!.tools!.map((t) => t.name).sort()
    expect(names).toEqual(['count', 'outline', 'outline_change', 'read', 'search'])
  })

  it('tells the chat about the outline waiting, so a reply can change it', async () => {
    expect(waitingOutline(host())).toBeNull()
    expect(waitingOutline(host(TWO))).toContain('1. Arrival\n   - The ferry: Mara lands.')
    const b = await makeBook()
    const h = host(TWO)
    const merged: OutlineIdea = {
      chapters: [{ title: 'Arrival in the storm', scenes: [...TWO.chapters[1]!.scenes] }],
    }
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'outline', input: merged }] },
      { text: 'Merged the two chapters.' },
    ])
    const conv = newConversation('manual')
    const r = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Merge the two chapters',
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      services: { outline: h },
      start: { id: 'outline', values: { about: 'A keeper.' } },
    })
    expect(r.error).toBeUndefined()
    expect(h.shown).toEqual([merged])
    expect(JSON.stringify(adapter.requests[0]!.system)).toContain('waits on the Board')
    const user = conv.turns.find((t) => t.type === 'user')
    expect(user).toMatchObject({ start: { id: 'outline' } })
  })
})

describe('Start cards', () => {
  const inputs: StartInput[] = [
    { id: 'about', type: 'text', label: 'About', prefill: 'book.description' },
    {
      id: 'length',
      type: 'choice',
      label: 'Length',
      default: 'medium',
      options: [
        { value: 'short', label: 'Short' },
        { value: 'medium', label: 'Medium' },
      ],
    },
    {
      id: 'feel',
      type: 'tags',
      label: 'Feel',
      optional: true,
      options: [{ value: 'tense', label: 'Tense' }],
    },
  ]

  it('fills what the book knows and the defaults', () => {
    expect(startValues(inputs, { description: ' A keeper. ' })).toEqual({
      about: 'A keeper.',
      length: 'medium',
      feel: [],
    })
    expect(startValues(inputs, {})).toMatchObject({ about: '' })
  })

  it('needs every input that is not optional', () => {
    expect(startMissing(inputs, { about: '', length: 'short', feel: [] })).toEqual(['about'])
    expect(startMissing(inputs, { about: 'x', length: 'short', feel: [] })).toEqual([])
  })

  it('sends the request with what the writer chose, by its labels', () => {
    expect(
      startMessage('Outline the book.', inputs, {
        about: 'A keeper.',
        length: 'short',
        feel: ['tense'],
      }),
    ).toBe('Outline the book.\nAbout: A keeper.\nLength: Short\nFeel: Tense')
    expect(startMessage('Go.', inputs, { about: 'x', length: 'medium', feel: [] })).toBe(
      'Go.\nAbout: x\nLength: Medium',
    )
  })
})

describe('Skills with inputs', () => {
  const md = `---
name: query-letter
title: Query letter
description: Drafts a query letter for one agent.
kind: task
inputs:
  - id: agent
    label: Agent
    label_fr: Agent littéraire
    placeholder: Their name and what they look for
  - id: tone
    type: choice
    label: Tone
    label_fr: Ton
    default: warm
    options:
      - value: warm
        label: Warm
        label_fr: Chaleureux
      - formal
  - id: Bad Id
    label: Nope
  - id: empty
    type: choice
    label: No options
---

Write a query letter.`

  it('reads well-formed inputs and drops the rest', () => {
    const s = parseSkill(md, 'project')!
    expect(s.inputs?.map((i) => i.id)).toEqual(['agent', 'tone'])
    expect(s.inputs?.[1]).toMatchObject({
      type: 'choice',
      default: 'warm',
      options: [
        { value: 'warm', label: { text: 'Warm', fr: 'Chaleureux' } },
        { value: 'formal', label: { text: 'formal' } },
      ],
    })
  })

  it('shows them in the interface’s language', () => {
    const s = parseSkill(md, 'project')!
    const fr = skillStartInputs(s, 'fr')
    expect(fr.map((i) => i.label)).toEqual(['Agent littéraire', 'Ton'])
    expect(fr[1]!.options).toEqual([
      { value: 'warm', label: 'Chaleureux' },
      { value: 'formal', label: 'formal' },
    ])
    expect(skillStartInputs(s, 'en')[0]!.placeholder).toBe('Their name and what they look for')
  })

  it('keeps them when the skill is written back', () => {
    const s = parseSkill(md, 'project')!
    const again = parseSkill(serializeSkill(s), 'project')!
    expect(again.inputs).toEqual(s.inputs)
    expect(parseSkill(serializeSkill({ ...s, inputs: undefined }), 'project')!.inputs).toBe(
      undefined,
    )
  })
})
