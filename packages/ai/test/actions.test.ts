import { describe, expect, it } from 'vitest'
import {
  actionSource,
  beatLength,
  LENGTHS,
  sizedLength,
  previewAction,
  BUILTIN_ACTION_FILES,
  builtinAction,
  builtinActions,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  parseAction,
  render,
  runAction,
  ScriptedAdapter,
  templateVariables,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'test-model',
  name: 'Test model',
  profile,
})

const prose = (words: number) =>
  Array.from({ length: words }, (_, i) => (i % 9 === 8 ? 'waves.' : 'grey')).join(' ')

describe('action format', () => {
  it('reads every built-in action without a problem', () => {
    const ids = builtinActions().map((a) => a.id)
    expect(ids).toContain('continue')
    expect(ids).toContain('proofread')
    expect(ids).toContain('voice')
    expect(ids).toContain('alternatives')
    expect(ids).toHaveLength(31)
    for (const a of builtinActions()) {
      expect(a.builtin).toBe(true)
      expect(a.titleFr).toBeTruthy()
      for (const s of a.steps) expect(s.prompt || s.handler).toBeTruthy()
    }
  })

  it('keeps the generated file in step with the folder', async () => {
    const { readdir, readFile } = await import('node:fs/promises')
    const dir = new URL('../actions/', import.meta.url)
    const names = [
      ...(await readdir(dir)).filter((f) => f.endsWith('.md')),
      ...(await readdir(new URL('trackers/', dir)))
        .filter((f) => f.endsWith('.md'))
        .map((f) => `trackers/${f}`),
    ].sort()
    expect(Object.keys(BUILTIN_ACTION_FILES).sort()).toEqual(names)
    for (const n of names)
      expect(BUILTIN_ACTION_FILES[n]).toBe(await readFile(new URL(n, dir), 'utf8'))
  })

  it('lists every problem of a broken action', () => {
    const r = parseAction(
      `---
id: Bad Id
kind: poem
form:
  - id: heat
    type: dial
model:
  id: gpt-9
---
Use {{nothing}} and {{selection | shout}}.
`,
      { plugin: 'com.example.x' },
    )
    expect(r.ok).toBe(false)
    const msgs = r.problems.map((p) => p.message).join('\n')
    expect(msgs).toMatch(/"id" must be/)
    expect(msgs).toMatch(/"kind" must be/)
    expect(msgs).toMatch(/"title" is required/)
    expect(msgs).toMatch(/type/)
    expect(msgs).toMatch(/never a model id/)
    expect(msgs).toMatch(/Unknown variable \{\{nothing\}\}/)
    expect(msgs).toMatch(/Unknown filter: shout/)
  })

  it('refuses handlers outside built-in plugins', () => {
    const r = parseAction(
      '---\nid: x\nkind: rewrite\ntitle: X\nsteps:\n  - id: a\n    handler: proofread\n---\n',
      { plugin: 'com.example.x' },
    )
    expect(r.ok).toBe(false)
    expect(r.problems[0]!.message).toMatch(/only Shiro/)
  })

  it('fills defaults from the kind', () => {
    const r = parseAction('---\nid: noir\nkind: rewrite\ntitle: Noir\n---\nRewrite {{selection}}', {
      plugin: 'com.example.x',
    })
    expect(r.ok && r.action).toMatchObject({
      key: 'com.example.x/noir',
      surfaces: ['selection', 'command'],
      input: { selection: 'required', scope: 'selection' },
      output: { mode: 'replace' },
      variants: 1,
    })
  })
})

describe('templates', () => {
  it('fills variables and filters', () => {
    const get = (n: string) =>
      ({ before: 'one two three four five', selection: 'hi', empty: '' })[n]
    expect(render('{{before | words: 2}}', get)).toBe('…four five')
    expect(render('{{selection | upper}}', get)).toBe('HI')
    expect(render('{{empty | default: "none"}}', get)).toBe('none')
    expect(templateVariables('{{a}} {{ b.c | words: 3 }} {{a}}')).toEqual(['a', 'b.c'])
  })
})

describe('running actions', () => {
  it('continues from the caret as variants and never changes the text', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const before = b.vault.bodyOf(id)
    const ad = new ScriptedAdapter([{ text: prose(80) }, { text: prose(90) }])
    const seen: string[] = []
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '“You’re late,” Joss said.', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      guide: 'the ferry horn sounds',
      variants: 2,
      onText: (i, t) => (seen[i] = t),
    })
    expect(r.kind).toBe('write')
    if (r.kind !== 'write') return
    expect(r.variants).toHaveLength(2)
    expect(seen[1]).toBe(r.variants[1])
    const prompt = JSON.stringify(ad.requests[0]!.messages)
    expect(prompt).toContain('the ferry horn sounds')
    expect(prompt).toContain('one paragraph of 60 to 180 words')
    expect(b.vault.bodyOf(id)).toBe(before)
  })

  it('writes the rest of a scene beat by beat, from the first beat not yet written', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const node = b.vault.node(id)!
    node.meta.beats = ['Mara reaches the quay', 'The ferry is gone', 'Joss arrives late']
    const ad = new ScriptedAdapter([
      { text: '{"next": 2}' },
      { text: prose(160) },
      { text: prose(170) },
    ])
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: 'Mara stood on the quay.', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
    })
    expect(r.kind).toBe('write')
    if (r.kind !== 'write') return
    expect(r.beats?.titles).toEqual(['The ferry is gone', 'Joss arrives late'])
    expect(r.beats?.breaks[0]).toHaveLength(2)
    expect(r.beats?.breaks[0]![0]).toBe(0)
    const second = r.beats!.breaks[0]![1]!
    expect(r.variants[0]!.slice(second - 2, second)).toBe('\n\n')
    // The second beat is written from the first one's text.
    expect(JSON.stringify(ad.requests[2]!.messages)).toContain(
      'Write only this beat now: Joss arrives late',
    )
    expect(JSON.stringify(ad.requests[2]!.messages)).toContain(r.variants[0]!.slice(0, 40))
  })

  it('shows a beat as it will land while it streams: its words never change under the reader', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Mara reaches the quay', 'The ferry is gone']
    const said = `"You're late," Joss said... She didn't answer. ${prose(150)}`
    const ad = new ScriptedAdapter([{ text: said }, { text: prose(160) }])
    const seen: string[] = []
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      fromBeat: 0,
      onText: (i, t) => i === 0 && seen.push(t),
    })
    expect(r.kind).toBe('write')
    if (r.kind !== 'write') return
    // Streamed with the typography already made, the first beat's last sight is what lands.
    expect(seen.some((t) => t.includes('“You’re late,” Joss said… She didn’t answer.'))).toBe(true)
    // No straight quote is ever shown, to turn curly under the reader when the beat ends.
    expect(seen.every((t) => !/["']/.test(t))).toBe(true)
    expect(seen.at(-1)).toBe(r.variants[0])
  })

  it('gives each beat its share of the scene’s aim in words', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Mara reaches the quay', 'The ferry is gone', 'Joss arrives']
    const ad = new ScriptedAdapter([
      { text: prose(1000) },
      { text: prose(1000) },
      { text: prose(1000) },
    ])
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 3000,
    })
    expect(r.kind).toBe('write')
    expect(ad.requests).toHaveLength(3)
    const first = JSON.stringify(ad.requests[0]!.messages)
    expect(first).toContain('about 1000 words (800 to 1200)')
    expect(first).not.toContain('150 to 400 words')
    expect(ad.requests[0]!.maxTokens).toBeGreaterThan(2000)
    if (r.kind === 'write') expect(r.findings[0]!.some((f) => f.guard === 'length')).toBe(false)
  })

  it('asks a beat that came out well under its share to go on', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Mara reaches the quay', 'Joss arrives']
    // Asked for about 1000 words, the first beat gives 600: over the guard's 500, still short.
    const ad = new ScriptedAdapter([
      { text: prose(600) },
      { text: prose(400) },
      { text: prose(1000) },
    ])
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 2000,
    })
    expect(ad.requests).toHaveLength(3)
    const more = JSON.stringify(ad.requests[1]!.messages)
    expect(more).toContain('came out short')
    expect(more).toContain('about 400 more words')
    if (r.kind === 'write') expect(r.variants[0]!.split(/\s+/).length).toBeGreaterThanOrEqual(2000)
  })

  it('writes the beats of a short scene together, so the scene comes to its aim', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Quay', 'Ferry gone', 'Joss', 'Rain']
    const one = new ScriptedAdapter([{ text: prose(250) }])
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => handle(one),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 250,
    })
    // Four beats of 150 words were 600 for a scene of 250: one call now, at the scene's aim.
    expect(one.requests).toHaveLength(1)
    const ask = JSON.stringify(one.requests[0]!.messages)
    expect(ask).toContain('about 250 words')
    expect(ask).toContain('Quay; then Ferry gone; then Joss; then Rain')
    if (r.kind === 'write') expect(r.beats?.titles).toHaveLength(1)

    b.vault.node(id)!.meta.beats = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
    const four = new ScriptedAdapter(Array.from({ length: 4 }, () => ({ text: prose(150) })))
    const at: number[] = []
    await runAction({
      action: builtinAction('continue'),
      model: () => handle(four),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 600,
      fromBeat: 0,
      onBeat: (k) => at.push(k),
    })
    expect(four.requests).toHaveLength(4)
    expect(JSON.stringify(four.requests[0]!.messages)).toContain('about 150 words')
    expect(JSON.stringify(four.requests[0]!.messages)).toContain('Stop before the next one: C.')
    // Each call starts at its first beat: a pause there goes on from it.
    expect(at).toEqual([0, 2, 4, 6])
  })

  it('stops a beat that runs past its upper bound at the end of a sentence', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Mara reaches the quay', 'Joss arrives']
    // The first beat would run to 3,000 words where 1,000 were asked: a hosted model writes to
    // its own limit.
    let sent = 0
    let stopped: AbortSignal | undefined
    const long = prose(3000)
    const adapter = {
      requests: 0,
      async *stream(_req: unknown, signal?: AbortSignal) {
        if (++adapter.requests > 1) {
          yield { type: 'text' as const, text: prose(1000) }
          return
        }
        stopped = signal
        for (const piece of long.match(/[\s\S]{1,24}/g)!) {
          sent += piece.length
          yield { type: 'text' as const, text: piece }
        }
        yield { type: 'usage' as const, usage: { inputTokens: 100, outputTokens: 4000 } }
        yield { type: 'stop' as const, reason: 'end' as const }
      },
    }
    const r = await runAction({
      action: builtinAction('continue'),
      model: () => ({ adapter, id: 'test-model', name: 'Test model', profile }),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
      words: 2000,
    })
    // Stopped just past 1,600 words, its call cancelled: the rest was never asked for.
    expect(sent).toBeLessThan(long.length * 0.6)
    expect(stopped?.aborted).toBe(true)
    expect(adapter.requests).toBe(2)
    if (r.kind !== 'write') throw new Error('not written')
    const first = r.variants[0]!.slice(0, r.beats!.breaks[0]![1])
    expect(first.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(1600)
    expect(first.trim()).toMatch(/waves\.$/)
    // What it read and wrote is still counted.
    expect(r.usage.outputTokens).toBeGreaterThan(1600)
  })

  it('leaves a beat without an aim at 150 words as it is', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    b.vault.node(id)!.meta.beats = ['Mara reaches the quay']
    const ad = new ScriptedAdapter([{ text: prose(150) }])
    await runAction({
      action: builtinAction('continue'),
      model: () => handle(ad),
      book: b,
      place: { scene: id, before: '', after: '' },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      length: 'scene',
    })
    expect(ad.requests).toHaveLength(1)
  })

  it('asks a beat for its share, never less than a short beat nor more than a long one', () => {
    expect(beatLength(undefined, 4)).toBe(LENGTHS.beat)
    expect(beatLength(400, 6).en).toContain('about 150 words')
    expect(beatLength(60_000, 6).en).toContain('about 2500 words')
    expect(sizedLength('scene', 2000).en).toContain('about 2000 words in all')
    expect(sizedLength('paragraph', 2000)).toBe(LENGTHS.paragraph)
  })

  it('rewrites a selection and keeps its typography', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      { text: 'She searched for the ferry. Gone. The water lay grey.' },
    ])
    const r = await runAction({
      action: builtinAction('tighter'),
      model: () => handle(ad),
      book: b,
      place: {
        scene: id,
        selection:
          'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.',
      },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    expect(r).toMatchObject({
      kind: 'rewrite',
      mode: 'replace',
      variants: [expect.stringContaining('Gone.')],
    })
  })

  it('keeps story facts but omits editing controls for local selection rewrites', async () => {
    const book = await makeBook()
    const adapter = new ScriptedAdapter([{ text: 'A storm broke.' }])
    await runAction({
      action: builtinAction('tighter'),
      model: () => ({ ...handle(adapter), route: 'local' }),
      book,
      place: {
        scene: sceneId(book, 'The Harbour'),
        selection: 'Mara reached the harbour as the storm broke.',
      },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    const card = adapter.requests[0]!.system.find((block) => block.label === 'project')!.text
    expect(card).toContain('Mara Vey')
    expect(card).not.toMatch(/Statuses, in order|labels tool/)
  })

  it('refuses a rewrite with nothing selected', async () => {
    const b = await makeBook()
    await expect(
      runAction({
        action: builtinAction('tighter'),
        model: () => handle(new ScriptedAdapter([])),
        book: b,
        place: { scene: sceneId(b, 'The Harbour') },
        locale: 'en',
        skills: [],
        guards: DEFAULT_GUARDS,
      }),
    ).rejects.toMatchObject({ code: 'no-selection' })
  })

  it('reviews a scene into comments tied to real quotes', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          comments: [
            { quote: 'as the storm broke', note: 'A strong hook.', kind: 'hook' },
            { quote: 'not in the text', note: 'Dropped.', kind: 'clarity' },
          ],
        }),
      },
    ])
    const r = await runAction({
      action: builtinAction('review'),
      model: () => handle(ad),
      book: b,
      place: { scene: id },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    expect(r.kind === 'analyze' && r.to === 'comments' && r.comments).toEqual([
      { scene: id, quote: 'as the storm broke', note: 'A strong hook.', kind: 'hook' },
    ])
  })

  it('summarizes into the synopsis field', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      { text: JSON.stringify({ synopsis: 'Mara misses the ferry.' }) },
    ])
    const r = await runAction({
      action: builtinAction('summarize'),
      model: () => handle(ad),
      book: b,
      place: { scene: id },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    expect(r).toMatchObject({
      kind: 'analyze',
      to: 'fields',
      scene: id,
      values: { synopsis: 'Mara misses the ferry.' },
    })
  })

  it('proofreads into separate fixes', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const ad = new ScriptedAdapter([
      {
        text: JSON.stringify({
          fixes: [{ old: 'anymore', new: 'any more', why: 'British usage' }],
        }),
      },
    ])
    const r = await runAction({
      action: builtinAction('proofread'),
      model: () => handle(ad),
      book: b,
      place: { scene: id },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    expect(r).toMatchObject({
      kind: 'rewrite',
      mode: 'fixes',
      fixes: [{ old: 'anymore', new: 'any more' }],
    })
  })

  it('runs a chat action as the writer’s message', async () => {
    const b = await makeBook()
    const r = await runAction({
      action: builtinAction('brainstorm'),
      model: () => handle(new ScriptedAdapter([])),
      book: b,
      place: { scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
      guide: 'names for the ferry',
    })
    expect(r.kind === 'chat' && r.message).toMatch(/names for the ferry/)
  })

  it('chains steps through step variables', async () => {
    const b = await makeBook()
    const r = parseAction(
      `---
id: two
kind: analyze
title: Two steps
output:
  to: report
steps:
  - id: ideas
    prompt: ideas.md
  - id: pick
    prompt: pick.md
---
`,
      {
        plugin: 'com.example.x',
        files: {
          'ideas.md': 'List ideas for {{scene.title}}',
          'pick.md': 'Pick one of {{step.ideas}}',
        },
      },
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const ad = new ScriptedAdapter([{ text: 'A, B, C' }, { text: '# B' }])
    const out = await runAction({
      action: r.action,
      model: () => handle(ad),
      book: b,
      place: { scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [],
      guards: DEFAULT_GUARDS,
    })
    expect(JSON.stringify(ad.requests[1]!.messages)).toContain('Pick one of A, B, C')
    expect(out).toMatchObject({ kind: 'analyze', to: 'report', markdown: '# B' })
  })
})

describe('duplicate and preview', () => {
  it('copies every built-in action into a file that reads back without a handler', () => {
    for (const a of builtinActions()) {
      const src = actionSource(a)
      const r = parseAction(src.en, {
        plugin: 'project',
        ...(src.fr ? { fr: src.fr } : {}),
      })
      expect(r.ok, `${a.id}: ${r.problems.map((p) => p.message).join(', ')}`).toBe(true)
      if (!r.ok) continue
      expect(r.action.id).toBe(`${a.id}-copy`)
      expect(r.action.kind).toBe(a.kind)
      expect(r.action.steps.every((s) => !s.handler)).toBe(true)
    }
  })

  it('shows the exact prompt for the open scene', async () => {
    const b = await makeBook()
    const p = previewAction({
      action: builtinAction('summarize'),
      book: b,
      place: { scene: sceneId(b, 'The Harbour') },
      locale: 'en',
      skills: [],
    })
    expect(p.system).toContain('Salt and Silence')
    expect(p.steps[0]!.prompt).toContain('Mara reached the harbour')
  })
})
