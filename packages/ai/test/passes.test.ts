import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import {
  passFromTemplate,
  passesOf,
  readRevisions,
  savePasses,
  scenePass,
  startPass,
  writeRevisions,
} from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  applyOp,
  BUILTIN_SKILLS,
  createShiroMcp,
  DEFAULT_GUARDS,
  newChangeSet,
  projectCard,
  readAllComments,
  runTool,
  TOOLS,
  type Book,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

const ctx = (b: Book, mode: ToolCtx['mode']): ToolCtx => ({
  book: b,
  mode,
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
})

async function withPasses(active?: string) {
  const b = await makeBook()
  await savePasses(b.vault, [passFromTemplate('structure', 'en'), passFromTemplate('line', 'en')])
  if (active) await startPass(b.vault, active)
  return b
}

describe('the passes tool', () => {
  it('is one of the tools chat and MCP share', () => {
    expect(TOOLS.map((t) => t.name)).toContain('passes')
  })

  it('lists passes with their checklists and progress', async () => {
    const b = await withPasses('line')
    const r = await runTool('passes', { action: 'list' }, ctx(b, 'auto'))
    expect(r.content).toContain('Active pass: Line pass.')
    expect(r.content).toContain('[line] Line pass (active, sentence level): 0 done')
    expect(r.content).toContain('1. Cut filter words')
    const none = await runTool('passes', { action: 'list' }, ctx(await makeBook(), 'auto'))
    expect(none.content).toContain('No revision passes yet')
  })

  it('proposes steps and ticks in Manual, and lands them in Auto', async () => {
    const b = await withPasses('line')
    const harbour = sceneId(b, 'The Harbour')
    const m = ctx(b, 'manual')
    const r = await runTool('passes', { action: 'tick', scene: 'The Harbour', check: 2 }, m)
    expect(r.content).toBe('Proposed. The Harbour: ticked "Vary sentence openings".')
    expect(scenePass(b.vault.node(harbour)!, 'line').checks).toEqual([])
    expect(await applyOp(b, m.changes, 0)).toBe('applied')
    expect(scenePass(b.vault.node(harbour)!, 'line')).toEqual({ step: 'doing', checks: [1] })

    const a = ctx(b, 'auto')
    await runTool('passes', { action: 'set', scene: harbour, step: 'done' }, a)
    expect(scenePass(b.vault.node(harbour)!, 'line').step).toBe('done')
    const bad = await runTool('passes', { action: 'tick', scene: harbour, check: 9 }, a)
    expect(bad.isError).toBe(true)
  })

  it('reads one scene in every pass, and one pass across scenes', async () => {
    const b = await withPasses('line')
    const a = ctx(b, 'auto')
    await runTool('passes', { action: 'tick', scene: 'The Harbour', check: 1 }, a)
    const one = await runTool('passes', { action: 'status', scene: 'The Harbour' }, a)
    expect(one.content).toContain('Line pass: in progress')
    expect(one.content).toContain('[x] 1. Cut filter words')
    expect(one.content).toContain('Structure pass: not started')
    const todo = await runTool('passes', { action: 'status', step: 'todo' }, a)
    expect(todo.content).toContain('The Wheelhouse')
    expect(todo.content).not.toContain('The Harbour (')
  })

  it('asks the writer before starting, finishing or clearing a pass', async () => {
    const b = await withPasses()
    let told = 0
    b.hooks = { passesChanged: () => told++ }
    const input = { action: 'start' as const, pass: 'Structure pass' }
    const c = ctx(b, 'auto')
    const r = await runTool('passes', input, c)
    expect(c.pause?.question).toContain('Start the Structure pass?')
    expect(r.content).toBe('Waiting for the writer to confirm.')
    expect(passesOf(b.vault.project)[0]!.state).toBe('todo')
    await runTool('passes', input, { ...ctx(b, 'auto'), approved: [{ tool: 'passes', input }] })
    expect(passesOf(b.vault.project)[0]!.state).toBe('active')
    expect(told).toBe(1)
    // Every scene got a snapshot first.
    expect((await b.vault.listSnapshots(sceneId(b, 'The Harbour'))).map((s) => s.name)).toEqual([
      'Before Structure pass',
    ])

    await writeRevisions(b.vault.fs, sceneId(b, 'The Harbour'), {
      text: 'x',
      runs: [{ from: 0, to: 1, pass: 'structure' }],
      deleted: [],
    })
    const clear = { action: 'clear' as const }
    await runTool('passes', clear, {
      ...ctx(b, 'auto'),
      approved: [{ tool: 'passes', input: clear }],
    })
    expect(await readRevisions(b.vault.fs, sceneId(b, 'The Harbour'))).toBeNull()
  })

  it('keeps hidden scenes out', async () => {
    const b = await withPasses('line')
    await b.vault.updateMeta(sceneId(b, 'The Wheelhouse'), { ai: 'never' })
    const a = ctx(b, 'auto')
    const r = await runTool('passes', { action: 'status' }, a)
    expect(r.content).not.toContain('Wheelhouse')
    const s = await runTool('passes', { action: 'set', scene: 'The Wheelhouse', step: 'done' }, a)
    expect(s.isError).toBe(true)
  })
})

describe('tasks through the comments tool', () => {
  it('adds a task with a pass and a due day, and lists tasks', async () => {
    const b = await withPasses('line')
    const a = ctx(b, 'auto')
    const r = await runTool(
      'comments',
      {
        action: 'add',
        scene: 'The Harbour',
        quote: 'storm broke',
        text: 'Filter verb nearby',
        task: { pass: 'Line pass', due: '2026-11-08' },
      },
      a,
    )
    expect(r.content).toBe('Added a task on The Harbour.')
    const [c] = await readAllComments(b)
    expect(c).toMatchObject({ quote: 'storm broke', task: { pass: 'line', due: '2026-11-08' } })
    await runTool('comments', { action: 'add', scene: 'The Harbour', text: 'Plain note' }, a)
    const list = await runTool('comments', { action: 'list', tasks: true }, a)
    expect(list.content).toContain('[task · line · due 2026-11-08]')
    expect(list.content).not.toContain('Plain note')
    const bad = await runTool(
      'comments',
      { action: 'add', scene: 'The Harbour', text: 'x', task: { due: '8 Nov' } },
      a,
    )
    expect(bad.isError).toBe(true)
  })
})

describe('the pass guard', () => {
  const long = 'A new paragraph that runs on. '.repeat(30)

  it('asks before large changes during a sentence-level pass, even in Auto', async () => {
    const b = await withPasses('line')
    const input = {
      action: 'insert' as const,
      scene: 'The Harbour',
      anchor: '“You’re late,” Joss said.',
      text: long,
    }
    const c = ctx(b, 'auto')
    await runTool('edit', input, c)
    expect(c.pause?.question).toContain('The Line pass works sentence by sentence.')
    expect(c.changes.ops).toHaveLength(0)
    // A sentence goes through.
    const small = ctx(b, 'auto')
    await runTool(
      'edit',
      { action: 'replace', scene: 'The Harbour', old: 'grey and empty', new: 'grey, empty' },
      small,
    )
    expect(small.pause).toBeUndefined()
    expect(small.changes.opState).toEqual(['applied'])
  })

  it('lets large changes through outside a sentence-level pass, and in Manual', async () => {
    const input = {
      action: 'insert' as const,
      scene: 'The Harbour',
      anchor: '“You’re late,” Joss said.',
      text: long,
    }
    const structure = ctx(await withPasses('structure'), 'auto')
    await runTool('edit', input, structure)
    expect(structure.pause).toBeUndefined()
    const manual = ctx(await withPasses('line'), 'manual')
    await runTool('edit', input, manual)
    expect(manual.pause).toBeUndefined()
    expect(manual.changes.opState).toEqual(['waiting'])
  })
})

describe('the project card and MCP', () => {
  it('names the active pass, its checklist and the guard', async () => {
    const b = await withPasses('line')
    const card = projectCard(b)
    expect(card).toContain('The writer is revising: Line pass (0 of 3 scenes done)')
    expect(card).toContain('1. Cut filter words')
    expect(card).toContain('sentence-level pass')
    expect(projectCard(await withPasses())).not.toContain('revising')
  })

  it('serves the passes and the worklist as resources', async () => {
    const b = await withPasses('line')
    await runTool(
      'comments',
      { action: 'add', scene: 'The Harbour', text: 'Seed Joss', task: { due: '2026-11-08' } },
      ctx(b, 'auto'),
    )
    const server = createShiroMcp({ client: 'Claude', book: async () => b })
    const [x, y] = InMemoryTransport.createLinkedPair()
    await server.connect(x)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(y)
    const read = async (uri: string) =>
      JSON.parse(((await client.readResource({ uri })).contents[0] as { text: string }).text)
    const passes = await read('shiro://project/passes')
    expect(passes.active).toBe('line')
    expect(passes.passes.map((p: { id: string }) => p.id)).toEqual(['structure', 'line'])
    const tasks = await read('shiro://project/worklist')
    expect(tasks).toMatchObject([{ title: 'The Harbour', text: 'Seed Joss', due: '2026-11-08' }])
    const names = (await client.listTools()).tools.map((t) => t.name)
    expect(names).toContain('passes')
  })
})

describe('an editorial letter as tasks', () => {
  it('splits the letter, matches scenes and passes, and keeps hidden scenes out', async () => {
    const { HOSTED_MODELS, ScriptedAdapter, letterTasks } = await import('../src')
    const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
    const b = await withPasses('line')
    await b.vault.updateMeta(sceneId(b, 'The Wheelhouse'), { ai: 'never', synopsis: 'Secret' })
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          tasks: [
            {
              text: 'Seed Joss before the quay.',
              quote: 'Joss arrives fully formed',
              scenes: [1, 2],
              pass: 'structure',
              due: '2026-11-30',
            },
            {
              text: 'Cut filter verbs.',
              quote: 'watch the she felt',
              scenes: [],
              pass: 'nope',
              due: 'end of November',
            },
            { text: '  ', quote: '', scenes: [] },
          ],
        }),
      },
    ])
    const out = await letterTasks(
      { adapter: a, id: 'm', name: 'M', profile },
      b,
      'Dear Q, Joss arrives fully formed.',
      { today: '2026-11-01' },
    )
    expect(out).toEqual([
      {
        text: 'Seed Joss before the quay.',
        quote: 'Joss arrives fully formed',
        scenes: [sceneId(b, 'The Harbour')],
        pass: 'structure',
        due: '2026-11-30',
      },
      { text: 'Cut filter verbs.', quote: 'watch the she felt', scenes: [] },
    ])
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('line: Line pass')
    expect(prompt).toContain('Today is 2026-11-01')
    expect(prompt).not.toContain('Secret')
    expect(await letterTasks({ adapter: a, id: 'm', name: 'M', profile }, b, '  ')).toEqual([])
  })
})

describe('a pass that reads first, for Shiro', () => {
  it('tells Shiro the writer is reading, and lists the checks about the book', async () => {
    const { passFromTemplate, savePasses, startPass, answerBookCheck } = await import('@shiro/core')
    const { projectCard } = await import('../src')
    const b = await makeBook()
    const v = b.vault
    await savePasses(v, [passFromTemplate('structure', 'en')])
    await startPass(v, 'structure')
    await answerBookCheck(v, 'structure', 1, 'not-yet')
    const card = projectCard(b)
    expect(card).toContain('The writer is reading for the Structure pass')
    expect(card).toContain('do not change the text')
    expect(card).toContain('2. The midpoint turns the story (not-yet)')
  })
})
