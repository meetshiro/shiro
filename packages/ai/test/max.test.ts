import { describe, expect, it } from 'vitest'
import {
  AiError,
  answerTask,
  DEFAULT_GUARDS,
  effortFor,
  HOSTED_MODELS,
  newConversation,
  revertTaskChange,
  rollbackTask,
  runTask,
  runTurn,
  ScriptedAdapter,
  settleTasks,
  type Book,
  type ChatRequest,
  type Conversation,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = (id: string) => HOSTED_MODELS.find((m) => m.id === id)!.profile
const opus = (adapter: ScriptedAdapter, route: ModelHandle['route'] = 'key'): ModelHandle => ({
  adapter,
  id: 'claude-opus-5-5',
  name: 'Claude Opus 5.5',
  profile: profile('claude-opus-5-5'),
  route,
})

const PIER =
  'She looked everywhere for the ferry but it was not there anymore, and the water was grey and empty.'

async function twoChapters(): Promise<Book> {
  const b = await makeBook()
  const v = b.vault
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 2')
  const s = await v.createScene(ch.id, 'Low Tide')
  await v.saveScene(s.id, 'The mud flats shone. Mara walked out to the wreck.')
  return b
}

function turn(b: Book, conv: Conversation, model: ModelHandle, text: string) {
  return runTurn({
    model,
    book: b,
    conversation: conv,
    text,
    focus: { view: 'none' },
    locale: 'en',
    skills: [],
    active: [],
    guards: DEFAULT_GUARDS,
  })
}

const toolNames = (r: ChatRequest) => (r.tools ?? []).map((t) => t.name)

describe('Max conversations', () => {
  it('plans, starts at once within one chapter, checkpoints each item and reviews', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      { calls: [{ name: 'read', input: { what: 'outline' } }] },
      {
        text: 'Here is the plan.',
        calls: [
          {
            name: 'plan',
            input: {
              action: 'write',
              goal: 'Tighten chapter 1',
              approach: 'Cut filler, keep Mara’s voice',
              items: ['The Harbour'],
              chapters: ['Chapter 1'],
            },
          },
        ],
      },
      {
        calls: [
          {
            name: 'edit',
            input: { action: 'replace', scene: id, old: PIER, new: 'The ferry was gone.' },
          },
        ],
      },
      {
        calls: [{ name: 'plan', input: { action: 'tick', recap: 'One paragraph cut to a line.' } }],
      },
      { text: 'Chapter 1 is tighter. Look at the pier paragraph.' },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, opus(adapter), 'Tighten chapter 1')
    const task = reply.task!
    expect(reply.error).toBeUndefined()
    expect(task).toMatchObject({ goal: 'Tighten chapter 1', needsOk: false, state: 'done' })
    expect(task.items[0]).toMatchObject({
      state: 'done',
      checkpoint: { recap: 'One paragraph cut to a line.', words: 4 },
    })
    expect(task.items[0]!.changes[0]).toMatchObject({
      state: 'applied',
      title: '1 change: The Harbour',
    })
    expect(task.review).toContain('tighter')
    expect(b.vault.bodyOf(id)).toContain('The ferry was gone.')
    expect(await b.vault.listSnapshots(id)).toHaveLength(1)
    // Usage is counted and priced at the model's list price on the writer's key.
    expect(task.usage.inputTokens).toBe(500)
    expect(task.cost).toBeCloseTo((500 * 4 + 100 * 20) / 1e6)
    // The opening and the work at high, the review of what changed at xhigh. The opening can
    // make a small change itself, so it has the tools, but helpers belong to a task's items.
    expect(adapter.requests.map((r) => r.effort)).toEqual(['high', 'high', 'high', 'high', 'xhigh'])
    expect(toolNames(adapter.requests[0]!)).toEqual(expect.arrayContaining(['plan', 'edit']))
    expect(toolNames(adapter.requests[0]!)).not.toContain('subagent')
    expect(toolNames(adapter.requests[2]!)).toEqual(expect.arrayContaining(['edit', 'subagent']))
    expect(toolNames(adapter.requests[4]!)).not.toContain('edit')
  })

  it('waits for the OK across chapters, and rolls back to a checkpoint', async () => {
    const b = await twoChapters()
    const harbour = sceneId(b, 'The Harbour')
    const tide = sceneId(b, 'Low Tide')
    const plan = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'plan',
            input: {
              action: 'write',
              goal: 'British English pass',
              approach: 'Fix spelling chapter by chapter',
              items: ['Chapter 1', 'Chapter 2'],
              chapters: ['Chapter 1', 'Chapter 2'],
            },
          },
        ],
      },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, opus(plan), 'Switch the book to British spelling')
    const task = reply.task!
    expect(task).toMatchObject({ state: 'waiting', needsOk: true })
    expect(task.estimate.inputTokens).toBeGreaterThan(0)
    expect(task.estimate.cost).toBeGreaterThan(0)

    const work = new ScriptedAdapter([
      {
        calls: [
          { name: 'edit', input: { action: 'replace', scene: harbour, old: 'grey', new: 'gray' } },
        ],
      },
      { calls: [{ name: 'plan', input: { action: 'tick', recap: '1 fix' } }] },
      {
        calls: [
          {
            name: 'edit',
            input: { action: 'replace', scene: tide, old: 'shone', new: 'glistened' },
          },
        ],
      },
      { calls: [{ name: 'plan', input: { action: 'tick', recap: '1 fix' } }] },
      { text: 'Both chapters done.' },
    ])
    await runTask({
      model: opus(work),
      book: b,
      conversation: conv,
      turn: reply,
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(task.state).toBe('done')
    expect(b.vault.bodyOf(tide)).toContain('glistened')

    const r = await rollbackTask(b, task, task.items[0]!.id)
    expect(r.undone).toBe(1)
    expect(b.vault.bodyOf(tide)).toContain('shone')
    expect(b.vault.bodyOf(harbour)).toContain('gray')
    expect(task.items.map((i) => i.state)).toEqual(['done', 'undone'])

    await revertTaskChange(b, task, task.items[0]!.changes[0]!.id)
    expect(b.vault.bodyOf(harbour)).toContain('grey')
  })

  it('pauses on a question and resumes the item with the answer', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'plan',
            input: {
              action: 'write',
              goal: 'Name the inn',
              approach: 'Ask',
              items: ['Name it'],
              chapters: [],
            },
          },
        ],
      },
      {
        calls: [
          { name: 'ask', input: { question: 'Which name?', options: ['Lantern', 'Anchor'] } },
        ],
      },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, opus(adapter), 'Name the inn')
    const task = reply.task!
    expect(task).toMatchObject({
      state: 'paused',
      waitingFor: 'question',
      question: { text: 'Which name?' },
    })
    answerTask(task, 'Lantern')
    expect(task.question).toBeUndefined()

    const more = new ScriptedAdapter([
      { calls: [{ name: 'plan', input: { action: 'tick', recap: 'Called it the Lantern.' } }] },
      { text: 'Done.' },
    ])
    await runTask({
      model: opus(more),
      book: b,
      conversation: conv,
      turn: reply,
      focus: { view: 'none' },
      locale: 'en',
      skills: [],
      active: [],
      guards: DEFAULT_GUARDS,
    })
    expect(task.state).toBe('done')
    const prompt = JSON.stringify(more.requests[0]!.messages)
    expect(prompt).toContain('Which name? Lantern')
    expect(prompt).toContain('Part of this item was done before it stopped')
  })

  it('gives sub-agents a fresh context, their own change set and no sub-agents', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'plan',
            input: {
              action: 'write',
              goal: 'Fix the pier',
              approach: 'Delegate',
              items: ['Pier'],
              chapters: ['Chapter 1'],
            },
          },
        ],
      },
      {
        calls: [
          {
            name: 'subagent',
            input: { brief: 'Shorten the pier paragraph', tools: ['read', 'edit', 'subagent'] },
          },
        ],
      },
      {
        calls: [
          {
            name: 'edit',
            input: { action: 'replace', scene: id, old: PIER, new: 'The ferry was gone.' },
          },
        ],
      },
      { text: 'Shortened it.' },
      {
        calls: [{ name: 'plan', input: { action: 'tick', recap: 'Pier shortened by a helper.' } }],
      },
      { text: 'Done.' },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, opus(adapter), 'Fix the pier paragraph')
    const item = reply.task!.items[0]!
    expect(item.receipts).toContain('Sub-agent: Shorten the pier paragraph')
    expect(item.changes).toHaveLength(1)
    expect(item.changes[0]!.title).toMatch(/^Sub-agent: /)
    const sub = adapter.requests[2]!
    expect(toolNames(sub)).toEqual(['read', 'edit'])
    expect(JSON.stringify(sub.messages)).not.toContain('Checklist')
    expect(b.vault.bodyOf(id)).toContain('The ferry was gone.')
  })

  it('pauses at the next step when Shiro Cloud asks for credits', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([
      {
        calls: [
          {
            name: 'plan',
            input: { action: 'write', goal: 'G', approach: 'A', items: ['One'], chapters: [] },
          },
        ],
      },
      () => {
        throw new AiError('Allowance used', 'credits')
      },
    ])
    const conv = newConversation('max')
    const reply = await turn(b, conv, opus(adapter, 'cloud'), 'Do it')
    expect(reply.task).toMatchObject({
      state: 'paused',
      waitingFor: 'credits',
      costUnit: 'credits',
    })
    expect(reply.stopped).toBe('credits')
    // A task left running when the app closed waits for Resume.
    reply.task!.state = 'running'
    settleTasks(conv.turns)
    expect(reply.task!.state).toBe('paused')
  })

  it('runs as Auto on models that cannot run Max, and keeps Max tools out of other modes', async () => {
    const b = await makeBook()
    const adapter = new ScriptedAdapter([{ text: 'Sure.' }])
    const conv = newConversation('max')
    const haiku: ModelHandle = {
      adapter,
      id: 'claude-haiku-5-5',
      name: 'Claude Haiku 5.5',
      profile: profile('claude-haiku-5-5'),
    }
    const reply = await turn(b, conv, haiku, 'Tighten chapter 1')
    expect(reply.task).toBeUndefined()
    expect(toolNames(adapter.requests[0]!)).not.toContain('plan')
    expect(toolNames(adapter.requests[0]!)).not.toContain('subagent')
    expect(effortFor(profile('claude-sonnet-5-5'), 'xhigh')).toBe('high')
    expect(effortFor(profile('claude-opus-5-5'), 'xhigh', 'medium')).toBe('medium')
  })
})
