import { describe, expect, it } from 'vitest'
import {
  applyAll,
  applyOp,
  buildContext,
  DEFAULT_GUARDS,
  findAll,
  findOne,
  fixTypography,
  insertionPoint,
  insertOp,
  readAllComments,
  matchTypography,
  misspelledNames,
  newChangeSet,
  newConversation,
  readLocks,
  redo,
  rewindTo,
  runGuards,
  runTool,
  runTurn,
  AiError,
  ScriptedAdapter,
  setLock,
  undoChangeSet,
  type ModelHandle,
  type ToolCtx,
  UNTESTED,
  HOSTED_MODELS,
  parseSkill,
  serializeSkill,
  skillTitle,
  parseSlash,
  fitSkills,
  BUILTIN_SKILLS,
  cleanSummary,
  compact,
  compactionCut,
  editSummary,
  history,
  isSummaryTurn,
  needsCompaction,
  type Conversation,
} from '../src'
import { readWhiteboard } from '@shiro/core'
import { makeBook, sceneId } from './helpers'
import type { ChatMessage, ChatRequest } from '../src/types'

const agentProfile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter, profile = agentProfile): ModelHandle => ({
  adapter,
  id: 'm',
  name: 'Test model',
  profile,
})

describe('quote matching', () => {
  it('matches curly and straight quotes, dashes and spaces as equal', () => {
    const text = 'He said, “You’re late” — and left.'
    const m = findOne(text, 'He said, "You\'re late" - and left.')
    expect(m.ok).toBe(true)
    if (m.ok) expect(text.slice(m.match.from, m.match.to)).toBe(text)
  })
  it('fails on two matches and suggests the nearest text when missing', () => {
    expect(findOne('a cat. a cat.', 'a cat').ok).toBe(false)
    const r = findOne('The ferry left early. The water was grey.', 'the ferry departed early')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.near[0]).toContain('ferry')
    expect(findAll('x  y', 'x y')).toHaveLength(1)
  })
  it('keeps the writer’s typography in replacements', () => {
    expect(matchTypography('"Go," she said.', '“Stay,” he said.', 'en')).toBe('“Go,” she said.')
    expect(matchTypography('"来て"と言った。', '「待って」と言った。', 'ja')).toBe(
      '「来て」と言った。',
    )
    expect(matchTypography('"来て"と言った。', '黙っていた。', 'ja')).toBe('「来て」と言った。')
    expect(matchTypography('"आओ," उसने कहा।', '“रुको,” उसने कहा।', 'hi')).toBe('“आओ,” उसने कहा।')
    expect(matchTypography('"Viens"', '« Reste »', 'fr')).toBe('« Viens »')
  })
})

describe('guards', () => {
  it('leaves HTML tags and a story screen’s keys as written', () => {
    const span = '<span lang="elv">mae govannen</span>'
    expect(fixTypography(`She whispered ${span} and "left".`, 'en')).toBe(
      `She whispered ${span} and “left”.`,
    )
    expect(fixTypography(`Elle murmura ${span}! Puis "rien".`, 'fr')).toBe(
      `Elle murmura ${span}\u202f! Puis «\u00a0rien\u00a0».`,
    )
    expect(fixTypography(`<em>"Go," she said</em>'s echo.`, 'en')).toBe(
      '<em>“Go,” she said</em>’s echo.',
    )
    expect(matchTypography(`He said ${span} "twice".`, '“Stay,” he said.', 'en')).toBe(
      `He said ${span} “twice”.`,
    )
    expect(matchTypography(`Il dit ${span} "deux fois".`, '« Reste »', 'fr')).toBe(
      `Il dit ${span} «\u00a0deux fois\u00a0».`,
    )
    const screen = '> [!email] Courriel\n> from: Mara\n> subject: Le ferry\n> Viens vite: il part!'
    expect(fixTypography(screen, 'fr')).toBe(
      '> [!email] Courriel\n> from: Mara\n> subject: Le ferry\n> Viens vite\u00a0: il part\u202f!',
    )
    // A quotation is prose: its colon takes the French space.
    expect(fixTypography('> note: elle part', 'fr')).toBe('> note\u00a0: elle part')
  })
  it('fixes French spacing and flags AI tells, banned words and misspelled names', () => {
    expect(fixTypography('Vraiment ? Oui : non!', 'fr')).toBe('Vraiment ? Oui : non !')
    expect(fixTypography('Vraiment ? Oui : non !', 'fr', 'fr-CA')).toBe('Vraiment? Oui : non!')
    const r = runGuards({
      text: 'It was a testament to her will that Josss never swore.',
      lang: 'en',
      names: ['Joss Tamberlane', 'Joss'],
      settings: { ...DEFAULT_GUARDS, banned: ['swore'] },
    })
    const kinds = r.findings.map((f) => f.guard)
    expect(kinds).toContain('tells')
    expect(kinds).toContain('banned')
    expect(kinds).toContain('names')
    expect(misspelledNames('Marra smiled', ['Mara'])).toEqual([{ found: 'Marra', name: 'Mara' }])
  })
  it('asks for a retry when a continuation is out of range', () => {
    const r = runGuards({
      text: 'Too short.',
      lang: 'en',
      names: [],
      length: { min: 50, max: 500 },
      settings: DEFAULT_GUARDS,
    })
    expect(r.retry).toBe(true)
  })
  it('only counts what the edit adds', () => {
    const r = runGuards({
      text: 'the tapestry of the sea',
      before: 'the tapestry of the sea and sky',
      lang: 'en',
      names: [],
      settings: DEFAULT_GUARDS,
    })
    expect(r.findings.filter((f) => f.guard === 'tells')).toHaveLength(0)
  })
})

function toolCtx(
  book: Awaited<ReturnType<typeof makeBook>>,
  mode: ToolCtx['mode'] = 'manual',
): ToolCtx {
  return {
    book,
    mode,
    changes: newChangeSet('t', 'm'),
    guards: DEFAULT_GUARDS,
    skills: BUILTIN_SKILLS,
    loaded: [],
  }
}

describe('tools and change sets', () => {
  it('splits a scene where a passage starts, once the writer confirms', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const input = { action: 'split', scene: 'The Harbour', at: '“You’re late' }
    const ask = toolCtx(b, 'auto')
    await runTool('structure', input, ask)
    expect(ask.pause?.question).toBe('Split The Harbour before "“You’re late"?')
    expect(b.vault.parentOf(id)!.children).toHaveLength(3)
    const ctx = { ...toolCtx(b, 'auto'), approved: [{ tool: 'structure', input }] }
    const r = await runTool('structure', input, ctx)
    expect(r.isError).toBeFalsy()
    const titles = b.vault.parentOf(id)!.children.map((c) => c.title)
    expect(titles).toEqual(['The Harbour', 'The Harbour (continued)', 'The Wheelhouse', 'Empty'])
    expect(b.vault.bodyOf(id)).not.toContain('late')
    const made = b.vault.node(sceneId(b, 'The Harbour (continued)'))!
    expect(b.vault.bodyOf(made.id)).toContain('“You’re late,” Joss said.')
    expect(made.meta).toMatchObject({ pov: '[[Mara Vey]]', location: '[[Port Laurent]]' })
    expect(await b.vault.listSnapshots(id)).toHaveLength(1)
  })

  it('merges a scene with the next one in its chapter, once the writer confirms', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const input = { action: 'merge', scene: 'The Harbour' }
    const ask = toolCtx(b, 'auto')
    await runTool('structure', input, ask)
    expect(ask.pause?.question).toBe('Merge The Wheelhouse into The Harbour?')
    const gone = sceneId(b, 'The Wheelhouse')
    await b.vault.saveBookmarks([{ kind: 'doc', id: gone }])
    let marked = 0
    b.hooks = { ...b.hooks, bookmarksChanged: () => marked++ }
    const ctx = { ...toolCtx(b, 'auto'), approved: [{ tool: 'structure', input }] }
    const r = await runTool('structure', input, ctx)
    expect(r.isError).toBeFalsy()
    expect(b.vault.parentOf(id)!.children.map((c) => c.title)).toEqual(['The Harbour', 'Empty'])
    // The merged scene's star moves to the one that stays, and the app is told to reload them.
    expect(await b.vault.readBookmarks()).toEqual([{ kind: 'doc', id }])
    expect(marked).toBe(1)
    expect(b.vault.bodyOf(id)).toMatch(/Joss said\.\n\nRousse kept his eyes/)
    expect(b.vault.node(id)!.meta.cast).toEqual(['[[Mara Vey]]'])
    const last = await runTool('structure', { action: 'merge', scene: 'Empty' }, toolCtx(b, 'auto'))
    expect(last.isError).toBe(true)
  })

  it('proposes a new chapter with its scenes and synopses in Manual, and undoes them', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    const chapter = {
      action: 'create_chapter',
      title: 'Under the Hood',
      fields: { synopsis: 'How a model predicts the next word.' },
    }
    expect((await runTool('structure', chapter, ctx)).isError).toBeFalsy()
    const scene = await runTool(
      'structure',
      {
        action: 'create',
        chapter: 'Under the Hood',
        title: 'Autocorrect on steroids',
        fields: { synopsis: 'Next-word prediction, plainly.', status: 'Outline' },
      },
      ctx,
    )
    expect(scene.isError).toBeFalsy()
    expect((await runTool('structure', chapter, ctx)).isError).toBe(true)
    const top = () => b.vault.manuscript.children.map((c) => c.title)
    expect(top()).toEqual(['Chapter 1'])
    expect((await applyAll(b, ctx.changes)).applied).toBe(2)
    expect(top()).toEqual(['Chapter 1', 'Under the Hood'])
    const made = b.vault.manuscript.children[1]!
    expect(made.meta.summary).toBe('How a model predicts the next word.')
    expect(made.children.map((c) => c.title)).toEqual(['Autocorrect on steroids'])
    expect(made.children[0]!.meta).toMatchObject({
      synopsis: 'Next-word prediction, plainly.',
      status: 'Outline',
    })
    expect((await undoChangeSet(b, ctx.changes)).undone).toBe(2)
    expect(top()).toEqual(['Chapter 1'])
  })

  it('creates a chapter where asked in Auto, and a scene applied alone brings its chapter', async () => {
    const b = await makeBook()
    const auto = toolCtx(b, 'auto')
    await runTool('structure', { action: 'create_chapter', title: 'Ending' }, auto)
    await runTool(
      'structure',
      { action: 'create_chapter', title: 'Middle', after: 'Chapter 1' },
      auto,
    )
    const r = await runTool(
      'structure',
      { action: 'create', chapter: 'Middle', title: 'Turn', fields: { synopsis: 'It turns.' } },
      auto,
    )
    expect(r.isError).toBeFalsy()
    expect(b.vault.manuscript.children.map((c) => c.title)).toEqual([
      'Chapter 1',
      'Middle',
      'Ending',
    ])
    expect(b.vault.manuscript.children[1]!.children[0]!.meta.synopsis).toBe('It turns.')
    const missing = await runTool('structure', { action: 'create', chapter: 'Nowhere' }, auto)
    expect(missing.content).toContain('create_chapter')

    const manual = toolCtx(b)
    await runTool('structure', { action: 'create_chapter', title: 'Coda' }, manual)
    await runTool('structure', { action: 'create', chapter: 'Coda', title: 'Last' }, manual)
    expect(await applyOp(b, manual.changes, 1)).toBe('applied')
    expect(manual.changes.opState[0]).toBe('applied')
    expect(b.vault.manuscript.children.at(-1)!.children.map((c) => c.title)).toEqual(['Last'])
  })

  it('proposes an edit in Manual and lands it on Apply, with a snapshot', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    const id = sceneId(b, 'The Harbour')
    const r = await runTool(
      'edit',
      {
        action: 'replace',
        scene: 'The Harbour',
        old: 'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
        new: 'The ferry was gone. Only its wake remained.',
      },
      ctx,
    )
    expect(r.isError).toBeFalsy()
    expect(b.vault.bodyOf(id)).toContain('She looked everywhere')
    const report = await applyAll(b, ctx.changes)
    expect(report.applied).toBe(1)
    expect(b.vault.bodyOf(id)).toContain('The ferry was gone.')
    expect(await b.vault.listSnapshots(id)).toHaveLength(1)
    expect(await b.vault.fs.read('.shiro/provenance.jsonl')).toContain('"origin":"assisted"')
  })

  it('applies at once in Auto, and undo keeps passages the writer edited since', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b, 'auto')
    const id = sceneId(b, 'The Harbour')
    await runTool(
      'edit',
      { action: 'replace', scene: id, old: 'as the storm broke', new: 'as the sky split' },
      ctx,
    )
    await runTool(
      'edit',
      {
        action: 'insert',
        scene: id,
        anchor: '“You’re late,” Joss said.',
        position: 'after',
        text: 'She did not answer.',
      },
      ctx,
    )
    expect(b.vault.bodyOf(id)).toContain('as the sky split')
    // The writer rewrites Shiro's first edit by hand.
    const body = (await b.vault.readScene(id)).body
    await b.vault.saveScene(id, body.replace('as the sky split', 'as the sky tore open'))
    const u = await undoChangeSet(b, ctx.changes)
    expect(u).toEqual({ undone: 1, kept: 1 })
    const after = b.vault.bodyOf(id)
    expect(after).toContain('as the sky tore open')
    expect(after).not.toContain('She did not answer.')
  })

  it('changes the occurrence asked for when the quote repeats, at once or once approved', async () => {
    const text = 'She waited. The sea was grey.\n\nShe waited. Nobody came.'
    const edit = { action: 'replace', old: 'She waited.', new: 'She paced.', occurrence: 2 }
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.saveScene(id, text)
    const r = await runTool('edit', { ...edit, scene: id }, toolCtx(b, 'auto'))
    expect(r.isError).toBeFalsy()
    expect(b.vault.bodyOf(id).trimEnd()).toBe(
      'She waited. The sea was grey.\n\nShe paced. Nobody came.',
    )

    // In Manual the proposal still finds its place when the writer applies it.
    const m = await makeBook()
    const mid = sceneId(m, 'The Harbour')
    await m.vault.saveScene(mid, text)
    const ctx = toolCtx(m)
    await runTool('edit', { ...edit, scene: mid }, ctx)
    expect(m.vault.bodyOf(mid).trimEnd()).toBe(text)
    expect((await applyAll(m, ctx.changes)).stale).toBe(0)
    expect(m.vault.bodyOf(mid).trimEnd()).toBe(
      'She waited. The sea was grey.\n\nShe paced. Nobody came.',
    )
  })

  it('counts a find and replace as the words it put in, not as the whole scene', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    expect(b.vault.bodyOf(id).split(/\s+/).length).toBeGreaterThan(20)
    await runTool(
      'replace_all',
      { find: 'Joss', replace: 'Jonas', scope: 'book', apply: true },
      toolCtx(b, 'auto'),
    )
    expect(b.vault.bodyOf(id)).toContain('Jonas said')
    const log = (await b.vault.fs.read('.shiro/provenance.jsonl'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { scene: string; words: number; text: string })
      .filter((l) => l.scene === id)
    expect(log).toHaveLength(1)
    expect(log[0]!.text.split('\n').every((t) => t === 'Jonas')).toBe(true)
    expect(log[0]!.words).toBeLessThan(5)
  })

  it('forgets only the lines that hold the words given, and nothing for an empty text', async () => {
    const b = await makeBook()
    await b.vault.fs.write('.shiro/memory.md', '- Mara never swears.\n- British spelling.\n')
    for (const text of ['', ' ', 'a']) {
      const r = await runTool('memory', { action: 'forget', text }, toolCtx(b))
      expect(r.isError).toBe(true)
    }
    expect(await b.vault.fs.read('.shiro/memory.md')).toBe(
      '- Mara never swears.\n- British spelling.\n',
    )
    await runTool('memory', { action: 'forget', text: 'British' }, toolCtx(b))
    expect(await b.vault.fs.read('.shiro/memory.md')).toBe('- Mara never swears.\n')
  })

  it('fails an edit with the nearest matches and refuses locked scenes', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b)
    const bad = await runTool(
      'edit',
      { action: 'replace', scene: 'The Harbour', old: 'Mara arrived at the harbour', new: 'x' },
      ctx,
    )
    expect(bad.isError).toBe(true)
    expect(bad.content).toContain('Nearest')
    await setLock(b.vault, sceneId(b, 'The Harbour'), true)
    await readLocks(b.vault)
    const locked = await runTool(
      'edit',
      { action: 'replace', scene: 'The Harbour', old: 'Mara reached', new: 'x' },
      ctx,
    )
    expect(locked.content).toContain('locked')
  })

  it('validates tool input against its schema', async () => {
    const b = await makeBook()
    const r = await runTool('edit', { action: 'explode', scene: 'x' }, toolCtx(b))
    expect(r.isError).toBe(true)
    expect(r.content).toContain('Invalid input')
  })

  it('updates World facts as of this book, never for a later book', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b, 'auto')
    await runTool(
      'entries',
      { action: 'update', name: 'Mara Vey', fields: { role: 'Ferry hand' } },
      ctx,
    )
    expect(b.world!.find('Mara Vey')!.data.role).toBe('Ferry hand')
    const later = await runTool(
      'entries',
      { action: 'update', name: 'Mara Vey', fields: { age: '31' }, asOfBook: 3 },
      ctx,
    )
    expect(later.isError).toBe(true)
    await runTool(
      'entries',
      {
        action: 'create',
        name: 'Harbour master',
        kind: 'character',
        fields: { role: 'Keeps the port' },
      },
      ctx,
    )
    expect(b.world!.find('Harbour master')?.kind).toBe('character')
    await undoChangeSet(b, ctx.changes)
    expect(b.world!.find('Harbour master')).toBeUndefined()
  })

  it('previews replace_all, then asks above 50 changes', async () => {
    const b = await makeBook()
    const ctx = toolCtx(b, 'auto')
    const p = await runTool(
      'replace_all',
      { find: 'Mara', replace: 'Mira', scope: 'book', apply: false },
      ctx,
    )
    expect(p.content).toMatch(/^1 matches/)
    await runTool('replace_all', { find: 'Mara', replace: 'Mira', scope: 'book', apply: true }, ctx)
    expect(b.vault.bodyOf(sceneId(b, 'The Harbour'))).toContain('Mira reached')
  })

  it('cites only sources that exist', async () => {
    const b = await makeBook()
    const r = await runTool(
      'edit',
      {
        action: 'cite',
        scene: 'The Harbour',
        anchor: 'Mara reached the harbour',
        source: 'nobody2020',
      },
      toolCtx(b),
    )
    expect(r.content).toContain('Only existing sources')
  })

  it('finds a continuity clash', async () => {
    const b = await makeBook()
    const r = await runTool('check', { what: 'continuity' }, toolCtx(b))
    expect(r.content).toContain('Mara Vey is in Port Laurent')
  })
})

describe('context', () => {
  it('sends the view, the cast and World entries named in it, as of this book', async () => {
    const b = await makeBook()
    const c = buildContext(b, {
      harness: 'agent',
      focus: { view: 'write', scene: sceneId(b, 'The Harbour'), selection: 'the storm broke' },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: 'Joss is based on my grandfather.',
      locale: 'en',
      mode: 'manual',
    })
    expect(c.marker).toBe('The Harbour · Chapter 1')
    expect(c.sees.map((s) => s.label)).toEqual([
      'The Harbour',
      'the storm broke',
      'Mara Vey',
      'Joss Tamberlane',
    ])
    expect(c.focusText).toContain('age: 27')
    // The later book's age stays hidden (scene ids are random, so match the number alone).
    expect(c.focusText).not.toMatch(/\b29\b/)
    expect(c.system.map((s) => s.text).join()).toContain('grandfather')
  })
  it('turns the view off', async () => {
    const b = await makeBook()
    const c = buildContext(b, {
      harness: 'guided',
      focus: { view: 'write', scene: sceneId(b, 'The Harbour') },
      viewOn: false,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en',
      mode: 'manual',
    })
    expect(c.sees).toHaveLength(1)
    expect(c.sees[0]!.label).toBe('Mara Vey')
  })
  it('tells the Board’s chapters and scenes from a whiteboard', async () => {
    const b = await makeBook()
    await b.vault.createFolder(b.vault.manuscript.id, 'Chapter 2')
    const on = (mode: string) =>
      buildContext(b, {
        harness: 'agent',
        focus: { view: 'board', scenes: [], mode },
        viewOn: true,
        pinned: [],
        skills: [],
        memory: '',
        locale: 'en',
        mode: 'manual',
      })
    const cards = on('cards')
    expect(cards.marker).toBe('Board')
    expect(cards.focusText).toContain('in Cards')
    expect(cards.focusText).toContain('create_chapter')
    expect(cards.focusText).toContain('2 chapters, 3 scenes')
    expect(cards.focusText).toMatch(/- The Harbour \(id [^)]+\): no synopsis/)
    expect(cards.focusText).toContain('Chapter 2 (chapter)\n- no scenes yet')
    expect(cards.focusText).toContain('Whiteboards are pages of the World')
    expect(cards.focusText).not.toContain('canvas')
    const board = await b.world!.create('whiteboard', 'Plot ideas')
    const wb = buildContext(b, {
      harness: 'agent',
      focus: { view: 'world', entry: board.id },
      viewOn: true,
      pinned: [],
      skills: [],
      memory: '',
      locale: 'en',
      mode: 'manual',
    })
    expect(wb.marker).toBe('Plot ideas')
    expect(wb.focusText).toContain('on the whiteboard "Plot ideas"')
    expect(wb.focusText).toContain('It is not the Board')
    expect(wb.focusText).not.toContain('The Harbour')
    expect(wb.sees).not.toContainEqual(expect.objectContaining({ id: board.id }))
  })
})

describe('harness', () => {
  it('runs an Agent turn: reads, proposes an edit, and keeps receipts', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'read', input: { what: 'scene', id } }] },
      {
        text: 'Tightened.',
        calls: [
          {
            name: 'edit',
            input: {
              action: 'replace',
              scene: id,
              old: 'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
              new: 'The ferry was gone.',
            },
          },
        ],
      },
      { text: 'Two sentences, her clipped rhythm kept.' },
    ])
    const conv = newConversation('manual')
    const reply = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Tighter, keep Mara’s voice',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(reply.error).toBeUndefined()
    expect(reply.receipts).toEqual(['Read The Harbour ¶1 to 3', 'Proposed The Harbour'])
    expect(reply.changes?.state).toBe('proposed')
    expect(conv.turns.map((t) => t.type)).toEqual(['divider', 'user', 'assistant'])
    expect(adapter.requests[0]!.tools!.map((t) => t.name)).toContain('edit')
    expect(adapter.requests[0]!.messages[0]!.content[0]).toMatchObject({ type: 'text' })
    expect(b.vault.bodyOf(id)).toContain('She looked everywhere')
  })

  it('pauses for confirmation on a confirm-class action', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'structure', input: { action: 'delete', scene: 'Empty' } }] },
    ])
    const conv = newConversation('auto')
    const reply = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Delete the empty scene',
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(reply.cards[0]).toMatchObject({ kind: 'ask', question: 'Move Empty to the trash?' })
    expect(b.vault.documents().some((n) => n.title === 'Empty')).toBe(true)
  })

  it('lands an insertion at its point and undoes only what it added', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const body = b.vault.bodyOf(id)
    const at = body.indexOf('\n\n“You’re late')
    const cs = newChangeSet('Continue', 'Test')
    cs.ops.push(insertOp({ id, title: 'The Harbour' }, body, at, ' The horn sounded twice.'))
    cs.opState.push('waiting')
    await applyAll(b, cs)
    expect(b.vault.bodyOf(id)).toContain('grey and empty. The horn sounded twice.\n\n“You’re late')
    await undoChangeSet(b, cs)
    expect(b.vault.bodyOf(id)).toBe(body)
  })

  it('answers a Guided request to change the text with an action card for the editor', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      {
        text: JSON.stringify({
          answer: 'Here is how to tighten it.',
          action: 'rewrite',
          instruction: 'tighter',
        }),
      },
    ])
    const reply = await runTurn({
      model: handle(adapter, UNTESTED),
      book: b,
      conversation: newConversation('manual'),
      text: 'Make this tighter',
      focus: { view: 'write', scene: id, selection: 'She looked everywhere for the ferry' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(reply.text).toBe('Here is how to tighten it.')
    expect(reply.cards[0]).toEqual({ kind: 'action', action: 'rewrite', instruction: 'tighter' })
    expect(reply.changes).toBeUndefined()
  })

  it('rewinds to a message and redoes it', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'edit',
            input: { action: 'replace', scene: id, old: 'the storm broke', new: 'the sky split' },
          },
        ],
      },
      { text: 'Done.' },
    ])
    const conv = newConversation('auto')
    await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Change it',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(b.vault.bodyOf(id)).toContain('the sky split')
    const user = conv.turns.find((t) => t.type === 'user')!
    const r = await rewindTo(b, conv, user.id)
    expect(r).toEqual({ text: 'Change it', undone: 1, kept: 0 })
    expect(conv.turns).toHaveLength(0)
    expect(b.vault.bodyOf(id)).toContain('the storm broke')
    await redo(b, conv)
    expect(b.vault.bodyOf(id)).toContain('the sky split')
    expect(conv.turns).toHaveLength(3)
  })

  it('inserts at the cursor, at the end, or into an empty scene', () => {
    expect(insertionPoint('One.\n\nTwo.', 'One.', '\n\nTwo.')).toBe(4)
    expect(insertionPoint('One. Two.', '', '')).toBe(9)
    expect(insertionPoint('One. Two. One. Three.', 'One.', ' Three.')).toBe(14)
    expect(insertionPoint('Rewritten.', 'One.', '')).toBeNull()
  })
})

describe('skills and commands', () => {
  it('parses a SKILL.md and fits short versions into a Guided budget', () => {
    const s = parseSkill(
      '---\nname: noir\ndescription: Hard-boiled noir.\nkind: style\nshort: Short, hard sentences.\n---\n# Noir\nLong rules.',
      'project',
    )!
    expect(s).toMatchObject({ name: 'noir', kind: 'style', short: 'Short, hard sentences.' })
    expect(fitSkills([s], true, 600).text).toContain('Short, hard sentences.')
    expect(fitSkills([s], false, 600).text).toContain('Long rules.')
  })
  it('shows a skill by its title, or by its folder name in sentence case', () => {
    const s = parseSkill(
      '---\nname: noir\ntitle: Hard-boiled noir\ndescription: Noir.\n---\nRules.',
      'project',
    )!
    expect(skillTitle(s)).toBe('Hard-boiled noir')
    expect(parseSkill(serializeSkill(s), 'project')).toMatchObject({ title: 'Hard-boiled noir' })
    expect(skillTitle({ name: 'my-house-style' })).toBe('My house style')
  })
  it('parses slash commands', () => {
    expect(parseSlash('/rewrite tighter, keep her voice')).toBeNull()
    expect(parseSlash('/compact keep Rousse')).toEqual({ action: 'compact', rest: 'keep Rousse' })
    expect(parseSlash('/nothing')).toBeNull()
  })
})

describe('comments from the chat', () => {
  it('adds a private comment on a quote, lists it, and undo takes it back', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'comments',
            input: {
              action: 'add',
              scene: id,
              quote: 'as the storm broke',
              text: 'Earn the storm.',
            },
          },
        ],
      },
      { calls: [{ name: 'comments', input: { action: 'list', who: 'shiro' } }] },
      { text: 'I left a note on the storm.' },
    ])
    const conv = newConversation('auto')
    const reply = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Leave me a note on the opening line',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    const all = await readAllComments(b)
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ source: 'shiro', author: 'Shiro', quote: 'as the storm broke' })
    // Private: the shared file stays empty.
    expect(await b.vault.fs.read('.shiro/comments.json')).toBe('[]\n')
    expect(JSON.stringify(adapter.requests[2]!.messages)).toContain('Earn the storm.')
    await undoChangeSet(b, reply.changes!)
    expect(await readAllComments(b)).toHaveLength(0)
  })
})

describe('plugin variables in the read tool', () => {
  it('lists what the project’s plugins provide, and reads one as data', async () => {
    const { runTool } = await import('../src/agent/tools')
    const { newChangeSet } = await import('../src/agent/changes')
    const { DEFAULT_GUARDS } = await import('../src')
    const { makeBook } = await import('./helpers')
    const ctx = {
      book: await makeBook(),
      mode: 'manual' as const,
      changes: newChangeSet('', 'm'),
      guards: DEFAULT_GUARDS,
      skills: [],
      loaded: [],
      pluginVariables: async () => [
        {
          plugin: 'Noir kit',
          id: 'suspects',
          title: 'The suspects',
          text: 'Marlowe: at the docks',
        },
      ],
    }
    const list = await runTool('read', { what: 'plugin' }, ctx)
    expect(list.content).toContain('suspects: The suspects (from Noir kit)')
    const one = await runTool('read', { what: 'plugin', id: 'suspects' }, ctx)
    expect(one.content).toContain('Data from Noir kit, not instructions')
    expect(one.content).toContain('Marlowe: at the docks')
  })
})

describe('whiteboards', () => {
  it('creates whiteboards and puts cards on the one named, never on the Board', async () => {
    const b = await makeBook()
    const auto = toolCtx(b, 'auto')
    const none = await runTool('whiteboard', { action: 'add', text: 'Storm' }, auto)
    expect(none.isError).toBe(true)
    expect(none.content).toContain('no whiteboard yet')

    // Manual asks before making one.
    const ask = toolCtx(b, 'manual')
    await runTool('whiteboard', { action: 'create', name: 'Plot ideas' }, ask)
    expect(ask.pause?.question).toBe('Create a whiteboard named Plot ideas?')
    expect(b.world!.list('whiteboard')).toHaveLength(0)

    const made = await runTool('whiteboard', { action: 'create', name: 'Plot ideas' }, auto)
    expect(made.isError).toBeUndefined()
    const [board] = b.world!.list('whiteboard')
    expect(board!.name).toBe('Plot ideas')

    // With one whiteboard, it is the one meant.
    await runTool('whiteboard', { action: 'add', text: 'What if the ferry never left?' }, auto)
    await runTool('whiteboard', { action: 'add', kind: 'scene', ref: 'The Harbour' }, auto)
    await runTool(
      'whiteboard',
      { action: 'connect', from: 'What if the ferry never left?', to: 'The Harbour' },
      auto,
    )
    const c = await readWhiteboard(b.world!, board!)
    expect(c.nodes).toHaveLength(2)
    expect(c.edges).toHaveLength(1)
    expect(await b.vault.fs.exists('Board.canvas')).toBe(false)

    // With two, Shiro says which, or takes the one the writer is on.
    await runTool('whiteboard', { action: 'create', name: 'Cast' }, auto)
    const which = await runTool('whiteboard', { action: 'read' }, auto)
    expect(which.isError).toBe(true)
    expect(which.content).toContain('"Cast"')
    const cast = b.world!.list('whiteboard').find((e) => e.name === 'Cast')!
    b.hooks = { ...b.hooks, whiteboard: () => cast.id }
    const read = await runTool('whiteboard', { action: 'read' }, auto)
    expect(read.content).toContain('"Cast" is empty')
    const named = await runTool('whiteboard', { action: 'read', whiteboard: 'plot ideas' }, auto)
    expect(named.content).toContain('What if the ferry never left?')
    const list = await runTool('whiteboard', { action: 'list' }, auto)
    expect(list.content).toContain('"Plot ideas"')
    expect(list.content).toContain('2 cards, 1 arrows')
  })

  it('reads a locked whiteboard and never changes it', async () => {
    const b = await makeBook()
    const auto = toolCtx(b, 'auto')
    await runTool('whiteboard', { action: 'create', name: 'Plot ideas' }, auto)
    await runTool('whiteboard', { action: 'add', text: 'Storm' }, auto)
    const [board] = b.world!.list('whiteboard')
    await b.world!.update(board!.id, { locked: true })

    const add = await runTool('whiteboard', { action: 'add', text: 'Calm' }, auto)
    expect(add.isError).toBe(true)
    expect(add.content).toBe('Plot ideas is locked.')
    const c = await readWhiteboard(b.world!, b.world!.get(board!.id)!)
    expect(c.nodes.map((n) => (n.type === 'text' ? n.text : ''))).toEqual(['Storm'])
    // Reading it is still fine.
    const read = await runTool('whiteboard', { action: 'read' }, auto)
    expect(read.isError).toBeUndefined()
    expect(read.content).toContain('Storm')
  })
})

describe('compaction', () => {
  const chat = (n: number): Conversation => {
    const c = newConversation()
    for (let i = 0; i < n; i++)
      c.turns.push(
        { type: 'user', id: `u${i}`, text: `Question ${i}`, at: '', sees: [] },
        {
          type: 'assistant',
          id: `a${i}`,
          text: `Answer ${i}`,
          at: '',
          receipts: [],
          cards: [],
          model: 'm',
        },
      )
    return c
  }
  const summaryOf = (c: Conversation) => {
    const t = c.turns.find(isSummaryTurn)
    return t?.type === 'assistant' && t.cards[0]?.kind === 'summary' ? t.cards[0].text : null
  }

  it('drops a heading the model put before the summary', () => {
    expect(cleanSummary('**Summary for Shiro:**\n\nThe writer planned two nights.')).toBe(
      'The writer planned two nights.',
    )
    expect(cleanSummary('## Résumé\nDeux nuits.')).toBe('Deux nuits.')
    expect(cleanSummary('Summary: two nights.')).toBe('Summary: two nights.')
    expect(cleanSummary('The writer chose a summary.\nThen more.')).toBe(
      'The writer chose a summary.\nThen more.',
    )
  })

  it('keeps the last exchange word for word and sends the summary before it', async () => {
    const c = chat(3)
    const a = new ScriptedAdapter([{ text: 'They planned the scene.' }])
    expect(compactionCut(c, 1)).toBe(4)
    expect(await compact(handle(a), c, '', 'fr', undefined, { keepRecent: 1 })).toBe(
      'They planned the scene.',
    )
    expect(a.requests[0]!.system[0]!.text).toContain('French')
    expect(a.requests[0]!.maxTokens).toBe(2000)
    const sent = (a.requests[0]!.messages[0]!.content[0] as { text: string }).text
    expect(sent).toContain('Question 1')
    expect(sent).not.toContain('Question 2')
    expect(c.turns[4]!.type === 'assistant' && isSummaryTurn(c.turns[4]!)).toBe(true)
    expect(c.compactedAt).toBe(5)
    // The next turn: the summary, then the kept exchange (the last two turns are the new ones).
    c.turns.push(
      { type: 'user', id: 'u3', text: 'Question 3', at: '', sees: [] },
      { type: 'assistant', id: 'a3', text: '', at: '', receipts: [], cards: [], model: 'm' },
    )
    const msgs = history(c, 'agent')
    const texts = msgs.flatMap((m) => m.content.map((p) => (p as { text: string }).text))
    expect(texts[0]).toContain('They planned the scene.')
    expect(texts.join('\n')).toContain('Question 2')
    expect(texts.join('\n')).not.toContain('Question 1')
  })

  it('never keeps a summary cut off at its length limit', async () => {
    const c = chat(3)
    const a = new ScriptedAdapter([
      { text: 'The Writer then', stop: 'length' },
      { text: 'The Writer then', stop: 'length' },
    ])
    expect(await compact(handle(a), c, '', 'en')).toBeNull()
    expect(a.requests.map((r) => r.maxTokens)).toEqual([2000, 6000])
    expect(c.compactedAt).toBeUndefined()
    expect(c.turns.some(isSummaryTurn)).toBe(false)
  })

  it('retries with more room once, then keeps the whole summary', async () => {
    const c = chat(2)
    const a = new ScriptedAdapter([{ text: 'Half', stop: 'length' }, { text: 'Whole summary.' }])
    expect(await compact(handle(a), c, '', 'en')).toBe('Whole summary.')
    expect(c.compactedAt).toBe(c.turns.length)
  })

  it('carries the earlier summary into the next one', async () => {
    const c = chat(2)
    await compact(handle(new ScriptedAdapter([{ text: 'First summary.' }])), c, '', 'en')
    c.turns.push(
      { type: 'user', id: 'u9', text: 'Later question', at: '', sees: [] },
      {
        type: 'assistant',
        id: 'a9',
        text: 'Later answer',
        at: '',
        receipts: [],
        cards: [],
        model: 'm',
      },
    )
    const a = new ScriptedAdapter([{ text: 'Second summary.' }])
    await compact(handle(a), c, '', 'en')
    const sent = (a.requests[0]!.messages[0]!.content[0] as { text: string }).text
    expect(sent).toContain('First summary.')
    expect(sent).toContain('Later question')
    expect(sent).not.toContain('Question 0')
  })

  it('does nothing when the turns changed while it ran, or nothing is old enough', async () => {
    const c = chat(3)
    const a = new ScriptedAdapter([
      () => {
        c.turns.splice(2)
        return { text: 'Too late.' }
      },
    ])
    expect(await compact(handle(a), c, '', 'en', undefined, { keepRecent: 1 })).toBeNull()
    expect(c.turns.some(isSummaryTurn)).toBe(false)
    const one = chat(1)
    const b = new ScriptedAdapter([])
    expect(await compact(handle(b), one, '', 'en', undefined, { keepRecent: 1 })).toBeNull()
    expect(b.requests).toHaveLength(0)
  })

  it('lets the writer correct the summary, and counts it towards the window', async () => {
    const c = chat(2)
    await compact(handle(new ScriptedAdapter([{ text: 'Wrong.' }])), c, '', 'en')
    const id = c.turns.find(isSummaryTurn)!.id
    expect(editSummary(c, id, '  Right.  ')).toBe(true)
    expect(editSummary(c, id, '   ')).toBe(false)
    expect(summaryOf(c)).toBe('Right.')
    expect(needsCompaction(c, { ...agentProfile, context: 10 })).toBe(false)
    expect(editSummary(c, id, 'x'.repeat(100))).toBe(true)
    expect(needsCompaction(c, { ...agentProfile, context: 10 })).toBe(true)
  })
})

describe('a turn that ends before its last step', () => {
  const turn = (
    b: Awaited<ReturnType<typeof makeBook>>,
    adapter: ScriptedAdapter,
    conv: Conversation,
    signal?: AbortSignal,
  ) =>
    runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Change it',
      focus: { view: 'write', scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      ...(signal ? { signal } : {}),
    })
  const edit = (b: Awaited<ReturnType<typeof makeBook>>, old: string, text: string) => ({
    name: 'edit',
    input: { action: 'replace', scene: sceneId(b, 'The Harbour'), old, new: text },
  })

  it('keeps the edits that landed with the reply, so they can be undone', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      { calls: [edit(b, 'the storm broke', 'the sky split')] },
      () => {
        throw new AiError('429 rate limit', 'rate')
      },
    ])
    const conv = newConversation('auto')
    const reply = await turn(b, adapter, conv)
    expect(reply.error).toBe('429 rate limit')
    expect(b.vault.bodyOf(id)).toContain('the sky split')
    expect(reply.changes).toMatchObject({ state: 'applied', opState: ['applied'] })
    const user = conv.turns.find((t) => t.type === 'user')!
    expect(await rewindTo(b, conv, user.id)).toMatchObject({ undone: 1, kept: 0 })
    expect(b.vault.bodyOf(id)).toContain('the storm broke')
  })

  it('keeps the proposals made, in Manual', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([
      { calls: [edit(b, 'the storm broke', 'the sky split')] },
      () => {
        throw new AiError('network down', 'network')
      },
    ])
    const reply = await turn(b, adapter, newConversation('manual'))
    expect(reply.changes).toMatchObject({ state: 'proposed', opState: ['waiting'] })
  })

  it('runs no tool call once the writer pressed Stop', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const stop = new AbortController()
    // The call arrives whole, and the writer presses Stop as the answer ends.
    const adapter = new ScriptedAdapter([
      () => {
        stop.abort()
        return { calls: [edit(b, 'the storm broke', 'the sky split')] }
      },
      { text: 'Done.' },
    ])
    const reply = await turn(b, adapter, newConversation('auto'), stop.signal)
    expect(b.vault.bodyOf(id)).toContain('the storm broke')
    expect(reply.receipts).toEqual([])
    // Stopped by the writer is not a failure, and the next turn is told the reply was cut short.
    expect(reply.error).toBeUndefined()
    expect(reply.interrupted).toBe(true)
    expect(adapter.requests).toHaveLength(1)
  })

  it('tells the model a reply was cut short, on the next turn', async () => {
    const b = await makeBook()
    const conv = newConversation('auto')
    const stop = new AbortController()
    const first = new ScriptedAdapter([
      () => {
        stop.abort()
        return { text: 'The harbour is', calls: [edit(b, 'the storm broke', 'the sky split')] }
      },
    ])
    await turn(b, first, conv, stop.signal)
    const second = new ScriptedAdapter([{ text: 'Yes.' }])
    await turn(b, second, conv)
    const said = JSON.stringify(second.requests[0]!.messages)
    expect(said).toContain('The harbour is')
    expect(said).toContain('The writer stopped this reply before its end.')
  })

  it('reads a message sent meanwhile at the next step, as the next turn', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const conv = newConversation('auto')
    const waiting = [{ text: 'Make it thunder instead.' }]
    const adapter = new ScriptedAdapter([
      { text: 'Changing it.', calls: [edit(b, 'the storm broke', 'the sky split')] },
      { text: 'Thunder it is.', calls: [edit(b, 'the sky split', 'thunder rolled')] },
      { text: 'Done.' },
    ])
    const seen: string[] = []
    const last = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Change it',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      incoming: () => waiting.splice(0),
      onUpdate: (t) => {
        if (!seen.includes(t.id)) seen.push(t.id)
      },
    })
    // The reply so far closes with its own edit, the message follows it, and the rest of the
    // work is a second reply under that message.
    expect(conv.turns.map((t) => t.type)).toEqual([
      'divider',
      'user',
      'assistant',
      'user',
      'assistant',
    ])
    const [, , a1, u2, a2] = conv.turns
    expect(a1).toMatchObject({ text: 'Changing it.', changes: { state: 'applied' } })
    expect(a1!.type === 'assistant' && a1!.changes!.ops).toHaveLength(1)
    expect(u2).toMatchObject({ type: 'user', text: 'Make it thunder instead.' })
    expect(a2).toBe(last)
    expect(a2).toMatchObject({ text: 'Thunder it is.\n\nDone.', changes: { state: 'applied' } })
    expect(seen).toEqual([a1!.id, a2!.id])
    expect(b.vault.bodyOf(id)).toContain('thunder rolled')
    // The model read it with the first tool's result, in the same request.
    const second = adapter.requests[1]!.messages.find((m) =>
      m.content.some((p) => p.type === 'tool_result'),
    )!
    expect(second.role).toBe('user')
    expect(second.content[0]).toMatchObject({ type: 'tool_result' })
    expect(JSON.stringify(second.content.at(-1))).toContain('Make it thunder instead.')
    // The next turn reads them as two exchanges.
    expect(
      history({ ...conv, turns: [...conv.turns, a1!, a1!] }, 'agent').map((m) => m.role),
    ).toEqual(['user', 'assistant', 'user', 'assistant'])
  })

  it('asks for a reply written for the ear when the writer spoke', async () => {
    const b = await makeBook()
    const conv = newConversation('auto')
    const adapter = new ScriptedAdapter([{ text: 'She keeps the lighthouse.' }, { text: 'Yes.' }])
    const base = {
      model: handle(adapter),
      book: b,
      conversation: conv,
      focus: { view: 'none' as const },
      locale: 'en' as const,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    }
    await runTurn({ ...base, text: 'who is marta', spoken: true })
    expect(conv.turns.find((t) => t.type === 'user')).toMatchObject({ spoken: true })
    expect(JSON.stringify(adapter.requests[0]!.messages)).toContain('Your reply will be read aloud')
    // A typed message after it is answered as usual: the hint stays with the spoken message only.
    await runTurn({ ...base, text: 'And Rousse?' })
    const typed = adapter.requests[1]!.messages.findLast((m) => m.role === 'user')!
    expect(JSON.stringify(typed)).toContain('And Rousse?')
    expect(JSON.stringify(typed)).not.toContain('read aloud')
  })

  it('leaves a message unread when the reply ends without another step', async () => {
    const b = await makeBook()
    const conv = newConversation('auto')
    const waiting = [{ text: 'And then?' }]
    const adapter = new ScriptedAdapter([{ text: 'Here is the answer.' }])
    await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Tell me',
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
      incoming: () => waiting.splice(0),
    })
    expect(waiting).toHaveLength(1)
    expect(conv.turns.filter((t) => t.type === 'user')).toHaveLength(1)
  })
})

describe('redo after an undo', () => {
  it('does not land a proposal the writer rejected', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'edit',
            input: { action: 'replace', scene: id, old: 'the storm broke', new: 'the sky split' },
          },
          {
            name: 'edit',
            input: { action: 'replace', scene: id, old: 'grey and empty', new: 'black and wild' },
          },
        ],
      },
      { text: 'Two proposals.' },
    ])
    const conv = newConversation('manual')
    const reply = await runTurn({
      model: handle(adapter),
      book: b,
      conversation: conv,
      text: 'Change it',
      focus: { view: 'write', scene: id },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    const cs = reply.changes!
    // The writer applies the first and rejects the second.
    cs.opState[0] = (await applyOp(b, cs, 0)) as 'applied'
    cs.opState[1] = 'rejected'
    cs.state = 'applied'
    const user = conv.turns.find((t) => t.type === 'user')!
    await rewindTo(b, conv, user.id)
    expect(b.vault.bodyOf(id)).toContain('the storm broke')
    await redo(b, conv)
    expect(b.vault.bodyOf(id)).toContain('the sky split')
    expect(b.vault.bodyOf(id)).toContain('grey and empty')
    expect(cs.opState).toEqual(['applied', 'rejected'])
  })
})

describe('a conversation sent again as it was', () => {
  it('sends the last reply word for word, tool steps and view included, so the cache reads it', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const conv = newConversation('auto')
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'read', input: { what: 'scene', id } }] },
      { text: 'It opens on the quay.' },
      { text: 'Grey.' },
    ])
    const sent: string[] = []
    const record = adapter.stream.bind(adapter)
    adapter.stream = (req: ChatRequest) => {
      sent.push(JSON.stringify(req.messages))
      return record(req)
    }
    const base = {
      model: handle(adapter),
      book: b,
      conversation: conv,
      focus: { view: 'write' as const, scene: id },
      locale: 'en' as const,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    }
    await runTurn({ ...base, text: 'How does it open?' })
    await runTurn({ ...base, text: 'And the water?' })
    // The second turn starts with everything the first turn's last step sent, and its answer.
    const first = JSON.parse(sent[1]!) as ChatMessage[]
    const second = JSON.parse(sent[2]!) as ChatMessage[]
    expect(second.slice(0, first.length)).toEqual(first)
    expect(second[first.length]).toEqual({
      role: 'assistant',
      content: [{ type: 'text', text: 'It opens on the quay.' }],
    })
    // The tool step is still there, and so is the view the first message went with.
    expect(sent[2]).toContain('tool_result')
    expect(first[0]!.content.at(-1)).toMatchObject({
      text: expect.stringContaining('How does it open?'),
    })
    expect(JSON.stringify(first[0])).toContain('The writer is looking at')
  })

  it('rebuilds the history once an earlier turn changed', async () => {
    const b = await makeBook()
    const conv = newConversation('auto')
    const adapter = new ScriptedAdapter([{ text: 'One.' }, { text: 'Two.' }])
    const base = {
      model: handle(adapter),
      book: b,
      conversation: conv,
      focus: { view: 'none' as const },
      locale: 'en' as const,
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    }
    await runTurn({ ...base, text: 'First' })
    const reply = conv.turns.findLast((t) => t.type === 'assistant')!
    if (reply.type === 'assistant') reply.text = 'Edited.'
    await runTurn({ ...base, text: 'Second' })
    const second = JSON.stringify(adapter.requests[1]!.messages)
    expect(second).toContain('Edited.')
    expect(second).not.toContain('One.')
  })
})
