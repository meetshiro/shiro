import { describe, expect, it } from 'vitest'
import {
  answerTask,
  chatAppTools,
  CHAT_APP_TOOLS,
  DEFAULT_GUARDS,
  HOSTED_MODELS,
  history,
  limitTask,
  NOT_IN_CHAT,
  newConversation,
  readsOnly,
  runTask,
  runTurn,
  ScriptedAdapter,
  steerTask,
  toolbox,
  TOOLS,
  type Book,
  type ChatRequest,
  type Conversation,
  type McpHost,
  type ModelHandle,
  type Services,
  type TurnInput,
} from '../src'
import { APP_TOOLS } from '../src/mcp/app-tools'
import { HOST_TOOLS } from '../src/mcp/host-tools'
import { readPublish } from '@shiro/core'
import { makeBook, sceneId } from './helpers'

const profile = (id: string) => HOSTED_MODELS.find((m) => m.id === id)!.profile
const opus = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'claude-opus-5-5',
  name: 'Claude Opus 5.5',
  profile: profile('claude-opus-5-5'),
  route: 'key',
})

function turn(
  b: Book,
  conv: Conversation,
  adapter: ScriptedAdapter,
  text: string,
  more: Partial<TurnInput> = {},
) {
  return runTurn({
    model: opus(adapter),
    book: b,
    conversation: conv,
    text,
    focus: { view: 'none' },
    locale: 'en',
    skills: [],
    active: [],
    guards: DEFAULT_GUARDS,
    ...more,
  })
}

function resume(
  b: Book,
  conv: Conversation,
  adapter: ScriptedAdapter,
  more: Partial<TurnInput> = {},
) {
  const reply = conv.turns.findLast((t) => t.type === 'assistant' && t.task)
  if (reply?.type !== 'assistant') throw new Error('No task')
  return runTask({
    model: opus(adapter),
    book: b,
    conversation: conv,
    turn: reply,
    focus: { view: 'none' },
    locale: 'en',
    skills: [],
    active: [],
    guards: DEFAULT_GUARDS,
    ...more,
  })
}

const toolNames = (r: ChatRequest) => (r.tools ?? []).map((t) => t.name)
const said = (r: ChatRequest) => JSON.stringify(r.messages)
const write = (input: Record<string, unknown>) => ({
  calls: [{ name: 'plan', input: { action: 'write', goal: 'G', approach: 'A', ...input } }],
})
const tick = (recap = 'Done.', more: Record<string, unknown> = {}) => ({
  calls: [{ name: 'plan', input: { action: 'tick', recap, ...more } }],
})

describe('Max sizes the work', () => {
  it('makes a small change at once: no plan, no review, and the project list follows', async () => {
    const b = await makeBook()
    const renamed: string[] = []
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'book',
            input: { action: 'set', title: 'Phet Nit Noi', subtitle: 'A little bit spicy' },
          },
        ],
      },
      { text: 'The book is now “Phet Nit Noi”.' },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, adapter, 'Ok for phet nit noi', {
      services: { renamed: (t) => void renamed.push(t) },
    })
    expect(reply.task).toBeUndefined()
    expect(reply.error).toBeUndefined()
    expect(adapter.requests).toHaveLength(2)
    expect(b.vault.project.title).toBe('Phet Nit Noi')
    expect(readPublish(b.vault.project).subtitle).toBe('A little bit spicy')
    expect(renamed).toEqual(['Phet Nit Noi'])
    expect(reply.text).toContain('Phet Nit Noi')
    // The opening is told how to size the work, and reads the settings back with the title.
    expect(said(adapter.requests[0]!)).toContain('Size the work before you start')
  })

  it('asks for a plan once a change without one stops being small', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const rename = (n: number) => ({
      name: 'structure',
      input: { action: 'set', scene: id, fields: { synopsis: `Take ${n}` } },
    })
    const adapter = new ScriptedAdapter([
      { calls: Array.from({ length: 9 }, (_, n) => rename(n)) },
      { text: 'I need a plan for the rest.' },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, adapter, 'Give every scene a synopsis')
    expect(reply.receipts.filter((r) => r === 'Asked for a plan first')).toHaveLength(1)
    expect(reply.changes?.ops).toHaveLength(8)
    expect(said(adapter.requests[1]!)).toContain('more than a small change')
  })

  it('shows the next message what a task found and reported', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const first = new ScriptedAdapter([
      write({ goal: 'Brainstorm titles', items: ['Shortlist five'] }),
      {
        text: 'SHORTLIST: 1. Good Morning, Valentine 2. Phet Nit Noi',
        ...tick('Shortlisted five.'),
      },
    ])
    const r1 = await turn(b, conv, first, 'Brainstorm a cool name for the book')
    // One item that changed nothing: its own words are the report, with no review call.
    expect(first.requests).toHaveLength(2)
    expect(r1.task).toMatchObject({ state: 'done', review: expect.stringContaining('SHORTLIST') })
    expect(r1.task!.items[0]!.checkpoint).toMatchObject({ recap: 'Shortlisted five.' })

    const second = new ScriptedAdapter([{ text: 'Done.' }])
    await turn(b, conv, second, 'Ok for phet nit noi')
    const seen = said(second.requests[0]!)
    expect(seen).toContain('Good Morning, Valentine')
    expect(seen).toContain('Shortlisted five.')
    expect(seen).toContain('Max task, done: Brainstorm titles')
    expect(history(conv, 'agent').some((m) => JSON.stringify(m).includes('SHORTLIST'))).toBe(true)
  })

  it('reports findings from what the items returned when nothing changed', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const adapter = new ScriptedAdapter([
      write({ goal: 'Find slow scenes', items: ['Chapter 1', 'The rest'] }),
      { text: 'FINDING-A: the harbour drags.', ...tick('One slow scene.') },
      { text: 'FINDING-B: nothing else.', ...tick('None.') },
      { text: 'Report: the harbour drags.' },
    ])
    const reply = await turn(b, conv, adapter, 'Which scenes are slow?')
    expect(reply.task).toMatchObject({ state: 'done', review: 'Report: the harbour drags.' })
    const ask = said(adapter.requests[3]!)
    expect(ask).toContain('FINDING-A')
    expect(ask).toContain('FINDING-B')
    expect(ask).toContain('nothing in the book changed')
    expect(adapter.requests[3]!.effort).toBe('high')
    expect(toolNames(adapter.requests[3]!)).not.toContain('edit')
  })
})

describe('Max items', () => {
  it('have every tool Auto has, the app’s own and the writer’s, with the plan and helpers', async () => {
    const b = await makeBook()
    const ran: unknown[] = []
    const services: Services = {
      appTools: {
        specs: [{ name: 'goals', description: 'Goals', parameters: { type: 'object' } }],
        run: async (name, input) => {
          ran.push([name, input])
          return { text: 'Daily goal: 500 words.', receipt: 'Changed the goals', reads: false }
        },
      },
      extraTools: [
        {
          spec: { name: 'run_action', description: 'Actions', parameters: { type: 'object' } },
          source: 'Shiro',
          readOnly: true,
          run: async () => 'ran',
        },
      ],
    }
    const adapter = new ScriptedAdapter([
      write({ items: ['Set the goal'] }),
      { calls: [{ name: 'goals', input: { action: 'set', daily: 500 } }] },
      tick('Goal set.'),
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, adapter, 'Plan my month', { services })
    expect(reply.task!.state).toBe('done')
    expect(ran).toEqual([['goals', { action: 'set', daily: 500 }]])
    expect(reply.task!.items[0]!.receipts).toContain('Changed the goals')
    const names = toolNames(adapter.requests[1]!)
    expect(names).toEqual(
      expect.arrayContaining([
        'labels',
        'book',
        'translations',
        'adapt',
        'comments',
        'story',
        'goals',
        'run_action',
        'plan',
        'subagent',
      ]),
    )
    // Every one of Shiro's own tools is there: a task is never the smaller mode.
    const offered = new Set(
      toolbox({ ...services, webSearch: async () => [] }, { max: true }).specs.map((t) => t.name),
    )
    // Those that need what only the app lends: an image model, Shiro Cloud, the Board's outline.
    expect(TOOLS.map((t) => t.name).filter((n) => !offered.has(n))).toEqual([
      'image',
      'beta_reads',
      'outline',
      'outline_change',
    ])
  })

  it('refuse a tick while a scene they must fill is empty, then note what stayed short', async () => {
    const b = await makeBook()
    const empty = sceneId(b, 'Empty')
    const conv = newConversation('max')
    const adapter = new ScriptedAdapter([
      write({ items: [{ text: 'Draft Empty', scenes: ['Empty'], words: 10 }] }),
      tick('Drafted.'),
      {
        calls: [
          {
            name: 'edit',
            input: {
              action: 'full',
              scene: empty,
              text: 'The tide went out and left the hulls leaning on the mud like sleepers.',
            },
          },
        ],
      },
      tick('Drafted Empty.'),
      { text: 'Reviewed.' },
    ])
    const reply = await turn(b, conv, adapter, 'Draft the empty scene')
    const item = reply.task!.items[0]!
    expect(item).toMatchObject({ state: 'done', refused: 1 })
    expect(item.checkpoint?.short).toBeUndefined()
    expect(said(adapter.requests[2]!)).toContain('is still empty')
    expect(b.vault.bodyOf(empty)).toContain('The tide went out')

    // A tick that insists is taken, with what is missing on the checkpoint.
    const again = new ScriptedAdapter([
      write({ items: [{ text: 'Draft a long one', words: 5000 }] }),
      tick('Short.'),
      tick('Short.'),
      tick('It cannot be longer: the writer gave one line.'),
    ])
    const r2 = await turn(b, newConversation('max'), again, 'Draft it')
    expect(r2.task!.items[0]!.checkpoint?.short?.[0]).toContain('5000 words were planned')
  })

  it('start again when they run out of steps, and ask the writer rather than pass for done', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const reads = Array.from({ length: 120 }, () => ({
      calls: [{ name: 'read', input: { what: 'outline' } }],
    }))
    const adapter = new ScriptedAdapter([write({ items: ['Endless', 'Next'] }), ...reads])
    const reply = await turn(b, conv, adapter, 'Do it')
    const task = reply.task!
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'stuck' })
    expect(task.items[0]).toMatchObject({ state: 'doing', passes: 3 })
    expect(task.items[0]!.checkpoint).toBeUndefined()
    expect(task.question).toMatchObject({ stuck: task.items[0]!.id })
    // A fresh pass is told what the item already did.
    expect(said(adapter.requests[41]!)).toContain('Part of this item was done before it stopped')

    answerTask(task, task.question!.options[1]!)
    expect(task.items[0]!.state).toBe('skipped')
    const rest = new ScriptedAdapter([{ text: 'NEXT-RESULT', ...tick('Next done.') }])
    await resume(b, conv, rest)
    expect(task).toMatchObject({ state: 'done', review: 'NEXT-RESULT' })
  })
})

describe('Long work in Max', () => {
  const outlinePlan = write({
    goal: 'Write the book',
    items: [
      { text: 'Write the outline', phase: 'Outline', gate: true },
      { text: 'Final pass', phase: 'Revision' },
    ],
  })

  it('runs in phases: the outline adds the chapters, the task waits at the gate, the ledger carries on', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const plan = new ScriptedAdapter([outlinePlan])
    const reply = await turn(b, conv, plan, 'Write me a whole book about the tide')
    const task = reply.task!
    // Work in phases waits for the writer's OK, whatever it edits.
    expect(task).toMatchObject({ state: 'waiting', needsOk: true })
    expect(task.items.map((it) => it.phase)).toEqual(['Outline', 'Revision'])
    // A word before it starts is read by every item, with the ledger.
    steerTask(task, 'Keep chapters short.')

    const outline = new ScriptedAdapter([
      (req) => ({
        calls: [
          {
            name: 'plan',
            input: {
              action: 'add',
              // After the outline itself, ahead of the revision.
              after: /Write the outline \(id (\w+)\)/.exec(said(req))![1],
              items: [
                { text: 'Draft chapter 1', phase: 'Draft', words: 20 },
                { text: 'Draft chapter 2', phase: 'Draft' },
              ],
            },
          },
        ],
      }),
      tick('Outline written: two chapters.', {
        ledger: 'LEDGER: Mara never learns who sank the ferry.',
      }),
    ])
    await resume(b, conv, outline)
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'gate', gate: task.items[0]!.id })
    expect(task.items.map((it) => it.text)).toEqual([
      'Write the outline',
      'Draft chapter 1',
      'Draft chapter 2',
      'Final pass',
    ])
    expect(task.items[1]).toMatchObject({ phase: 'Draft', check: { words: 20 } })
    expect(task.estimate.revised).toBe(true)
    expect(task.ledger).toContain('never learns')

    const draft = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'edit',
            input: {
              action: 'full',
              scene: sceneId(b, 'Empty'),
              text: 'The harbour woke slowly. Nets hung like wet hair from the rails, and nobody spoke of the ferry, not yet, not while the tide was still going out.',
            },
          },
        ],
      },
      tick('Chapter 1 drafted.'),
      tick('Chapter 2 drafted.'),
      tick('Passed.'),
      { text: 'The book is drafted.' },
    ])
    await resume(b, conv, draft)
    expect(task).toMatchObject({ state: 'done', review: 'The book is drafted.' })
    const first = said(draft.requests[0]!)
    expect(first).toContain('LEDGER: Mara never learns')
    expect(first).toContain('Keep chapters short.')
    expect(first).toContain('The tick is checked: about 20 words')
  })

  it('runs independent items side by side, and helpers called together too', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const order: string[] = []
    const lane = (req: ChatRequest) => {
      const which = /Work on item (\d) now/.exec(said(req))![1]!
      order.push(which)
      return req.messages.length === 1
        ? { calls: [{ name: 'read', input: { what: 'outline' } }] }
        : tick(`Checked ${which}.`)
    }
    const adapter = new ScriptedAdapter([
      write({
        items: [
          { text: 'Check 1', parallel: true },
          { text: 'Check 2', parallel: true },
          { text: 'Check 3', parallel: true },
          'Sum up',
        ],
        chapters: ['Chapter 1'],
      }),
      lane,
      lane,
      lane,
      lane,
      lane,
      lane,
      {
        calls: [
          { name: 'subagent', input: { brief: 'Count A', light: true } },
          { name: 'subagent', input: { brief: 'Count B' } },
        ],
      },
      (req) => {
        order.push(`helper:${req.model}`)
        return { text: 'A' }
      },
      (req) => {
        order.push(`helper:${req.model}`)
        return { text: 'B' }
      },
      tick('Summed.'),
      { text: 'All checked.' },
    ])
    const small = new ScriptedAdapter([])
    const helper: ModelHandle = {
      adapter,
      id: 'claude-haiku-5-5',
      name: 'Claude Haiku 5.5',
      profile: { ...profile('claude-haiku-5-5'), harness: 'agent' },
      route: 'key',
    }
    void small
    const reply = await turn(b, conv, adapter, 'Check every chapter', { helper })
    expect(reply.task).toMatchObject({ state: 'done', review: 'All checked.' })
    // Three lanes start before any of them takes its second step.
    expect(order.slice(0, 3).sort()).toEqual(['1', '2', '3'])
    expect(order.slice(3, 6).sort()).toEqual(['1', '2', '3'])
    // The mechanical helper went to the small model, the other stayed on the task's.
    expect(order.slice(6).sort()).toEqual(['helper:claude-haiku-5-5', 'helper:claude-opus-5-5'])
  })

  it('pauses at its limit, and resuming raises it', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const plan = new ScriptedAdapter([write({ items: ['One', 'Two'], chapters: ['A', 'B'] })])
    const reply = await turn(b, conv, plan, 'Do both')
    const task = reply.task!
    expect(task.state).toBe('waiting')
    // Three times the estimate by default, in the task's own unit.
    expect(task.limit).toBeCloseTo(Math.max(0.5, Math.ceil(task.estimate.cost! * 300) / 100))
    limitTask(task, 0.0025)
    const reads = Array.from({ length: 6 }, () => ({
      calls: [{ name: 'read', input: { what: 'outline' } }],
    }))
    await resume(b, conv, new ScriptedAdapter(reads))
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'limit', limitOwn: true })
    expect(task.cost!).toBeGreaterThanOrEqual(0.0025)
    const spent = task.cost!
    await resume(b, conv, new ScriptedAdapter([tick('One.'), tick('Two.'), { text: 'Both done.' }]))
    expect(task.limit!).toBeGreaterThan(spent)
    expect(task.state).toBe('done')
  })
})

describe('A task that waits for the writer', () => {
  it('shows a lane’s question only once the lanes beside it have settled', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const states: string[] = []
    const lane = (req: ChatRequest) => {
      const which = /Work on item (\d) now/.exec(said(req))![1]!
      if (which === '1')
        return { calls: [{ name: 'ask', input: { question: 'Which inn?', options: ['A', 'B'] } }] }
      // The other lane is still at work after the first one asked.
      return req.messages.length === 1
        ? { calls: [{ name: 'read', input: { what: 'outline' } }] }
        : tick('Checked 2.')
    }
    const adapter = new ScriptedAdapter([
      write({
        items: [
          { text: 'Check 1', parallel: true },
          { text: 'Check 2', parallel: true },
        ],
      }),
      lane,
      lane,
      lane,
    ])
    const reply = await turn(b, conv, adapter, 'Check both', {
      onUpdate: (t) => {
        if (t.task) states.push(`${t.task.state}:${t.task.question ? 'asks' : 'quiet'}`)
      },
    })
    const task = reply.task!
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'question' })
    expect(task.question?.text).toBe('Which inn?')
    expect(task.items.map((it) => it.state)).toEqual(['doing', 'done'])
    // Never a question on the card while the task still ran.
    expect(states).not.toContain('running:asks')
  })

  it('takes a word at a gate as a change to the work shown, and waits there again', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const plan = new ScriptedAdapter([
      write({
        items: [
          { text: 'Write the outline', phase: 'Outline', gate: true },
          { text: 'Draft', phase: 'Draft' },
        ],
      }),
    ])
    const task = (await turn(b, conv, plan, 'Write the book')).task!
    await resume(b, conv, new ScriptedAdapter([tick('Outlined.')]))
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'gate' })

    steerTask(task, 'Move chapter 4 before chapter 3')
    expect(task.items.map((it) => it.text)).toEqual([
      'Write the outline',
      'Move chapter 4 before chapter 3',
      'Draft',
    ])
    expect(task.items[1]).toMatchObject({ phase: 'Outline', gate: true, state: 'todo' })
    const fix = new ScriptedAdapter([tick('Moved.')])
    await resume(b, conv, fix)
    // The outline was revised, and the draft has not started.
    expect(said(fix.requests[0]!)).toContain('Work on item 2 now: Move chapter 4 before chapter 3')
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'gate', gate: task.items[1]!.id })
    expect(task.items[2]!.state).toBe('todo')
  })

  it('keeps its limit when the work costs more than planned, until the writer resumes', async () => {
    const b = await makeBook()
    const conv = newConversation('max')
    const plan = new ScriptedAdapter([
      write({ items: ['One', 'Two', 'Three'], chapters: ['A', 'B'] }),
    ])
    const task = (await turn(b, conv, plan, 'Do it')).task!
    const first = task.limit!
    task.limit = 0.0065
    const reads = Array.from({ length: 3 }, () => ({
      calls: [{ name: 'read', input: { what: 'outline' } }],
    }))
    await resume(b, conv, new ScriptedAdapter([...reads, tick('One.'), ...reads, ...reads]))
    // A new estimate after item one did not move the limit the plan card showed.
    expect(task.estimate.revised).toBe(true)
    expect(task).toMatchObject({ state: 'paused', waitingFor: 'limit', limit: 0.0065 })
    expect(first).toBeGreaterThan(0.0065)
  })

  it('matches the writer’s yes when the model adds confirmed on its second try', async () => {
    const b = await makeBook()
    const asked: unknown[] = []
    const services: Services = {
      appTools: {
        specs: [{ name: 'snapshots', description: 'Snapshots', parameters: { type: 'object' } }],
        run: async (_name, input, opts) => {
          asked.push([input, opts.confirmed])
          return opts.confirmed
            ? { text: 'Deleted.', receipt: 'Deleted a snapshot', reads: false }
            : {
                text: 'Not done yet.',
                receipt: 'snapshots delete',
                ask: 'Delete it?',
                reads: false,
              }
        },
      },
    }
    const call = { action: 'delete', scene: 'The Harbour', snapshot: 's1' }
    const conv = newConversation('auto')
    const first = new ScriptedAdapter([{ calls: [{ name: 'snapshots', input: call }] }])
    const waiting = await turn(b, conv, first, 'Delete that snapshot', { services })
    expect(waiting.cards[0]).toMatchObject({
      kind: 'ask',
      confirm: { tool: 'snapshots', input: call },
    })
    const again = new ScriptedAdapter([
      { calls: [{ name: 'snapshots', input: { ...call, confirmed: true } }] },
      { text: 'Gone.' },
    ])
    const done = await turn(b, conv, again, 'Yes', {
      services,
      approved: [{ tool: 'snapshots', input: call }],
    })
    expect(done.cards).toHaveLength(0)
    expect(asked).toEqual([
      [call, false],
      [call, true],
    ])
  })
})

describe('The app’s tools in the chat', () => {
  const host = (b: Book, more: Partial<McpHost> = {}): McpHost => ({
    client: 'Shiro',
    book: async () => b,
    ...more,
  })

  it('every MCP tool is Shiro’s own, in the chat, or kept out with a reason', () => {
    const own = new Set<string>(TOOLS.map((t) => t.name))
    const chat = new Set<string>(CHAT_APP_TOOLS)
    const all = [...APP_TOOLS, ...HOST_TOOLS].map((t) => t.name)
    for (const name of all) {
      const places = [own.has(name), chat.has(name), name in NOT_IN_CHAT].filter(Boolean)
      expect(places, `${name} needs exactly one place`).toHaveLength(1)
    }
    for (const name of [...chat, ...Object.keys(NOT_IN_CHAT)])
      expect(all, `${name} is not an MCP tool`).toContain(name)
    for (const why of Object.values(NOT_IN_CHAT)) expect(why.length).toBeGreaterThan(20)
  })

  it('acts on the open book only, and never takes the yes from the model', async () => {
    const b = await makeBook()
    const box = chatAppTools(host(b))
    const names = box.specs.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['project', 'snapshots', 'goals', 'publish']))
    expect(names).not.toContain('export')
    const project = box.specs.find((t) => t.name === 'project')!.parameters as {
      properties: Record<string, { enum?: string[] }>
    }
    expect(project.properties.action!.enum).toEqual(['card', 'rename', 'settings'])
    expect(project.properties.confirmed).toBeUndefined()
    const no = await box.run(
      'project',
      { action: 'delete', id: 'x' },
      { confirmed: true, manual: false },
    )
    expect(no.isError).toBe(true)
    expect(readsOnly('project', { action: 'card' })).toBe(true)
  })

  it('lands at once in Auto, and waits for the writer in Manual', async () => {
    const b = await makeBook()
    const services: Services = { appTools: chatAppTools(host(b)) }
    const rename = { name: 'project', input: { action: 'rename', title: 'Low Water' } }

    const manual = newConversation('manual')
    const asks = new ScriptedAdapter([{ calls: [rename] }])
    const waiting = await turn(b, manual, asks, 'Call it Low Water', { services })
    expect(b.vault.project.title).toBe('Salt and Silence')
    expect(waiting.cards[0]).toMatchObject({
      kind: 'ask',
      question: 'Rename the book “Low Water”?',
      confirm: { tool: 'project', input: rename.input },
    })
    const yes = new ScriptedAdapter([{ calls: [rename] }, { text: 'Renamed.' }])
    await turn(b, manual, yes, 'Yes', {
      services,
      approved: [{ tool: 'project', input: rename.input }],
    })
    expect(b.vault.project.title).toBe('Low Water')

    const auto = newConversation('auto')
    const goes = new ScriptedAdapter([
      { calls: [{ name: 'goals', input: { action: 'set', daily: 750 } }] },
      { text: 'Set.' },
    ])
    const done = await turn(b, auto, goes, '750 words a day', { services })
    expect(done.cards).toHaveLength(0)
    expect(done.receipts.join(' ')).not.toContain('invalid')
    expect(said(goes.requests[1]!)).not.toContain('needs_confirmation')
  })
})
