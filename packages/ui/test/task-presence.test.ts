import type { Task } from '@shiro/ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../src/i18n'
import { taskNews, taskPresence } from '../src/taskPresence'

const task = (over: Partial<Task>): Task => ({
  id: 't',
  goal: 'Write the book',
  approach: '',
  items: [
    { id: 'a', text: 'Write the outline', state: 'done', changes: [], receipts: [] },
    { id: 'b', text: 'Draft chapter 1', state: 'todo', changes: [], receipts: [] },
  ],
  skills: [],
  untouched: [],
  chapters: [],
  deletes: false,
  needsOk: true,
  model: 'm',
  estimate: { inputTokens: 0, outputTokens: 0, minutes: 1, cost: null },
  state: 'paused',
  usage: { inputTokens: 0, outputTokens: 0 },
  cost: null,
  costUnit: null,
  answers: [],
  approved: [],
  ...over,
})

describe('what a task tells a writer who is elsewhere', () => {
  it('says why it stopped, and nothing when the writer stopped it', () => {
    expect(taskNews(task({ waitingFor: 'gate', gate: 'a' }))).toEqual({
      key: 'gate',
      body: 'Write the outline',
    })
    const question = { text: 'Which inn?', options: ['A', 'B'] }
    expect(taskNews(task({ waitingFor: 'question', question }))).toEqual({
      key: 'question',
      body: 'Which inn?',
    })
    expect(taskNews(task({ waitingFor: 'stuck', question }))?.key).toBe('question')
    expect(taskNews(task({ waitingFor: 'limit' }))).toEqual({
      key: 'limit',
      body: 'Write the book',
    })
    expect(taskNews(task({ waitingFor: 'credits' }))?.key).toBe('credits')
    expect(taskNews(task({ state: 'done' }))?.key).toBe('done')
    expect(taskNews(task({ state: 'failed' }))?.key).toBe('failed')
    // Pause and Stop are the writer's own: they know.
    expect(taskNews(task({ state: 'paused' }))).toBeNull()
    expect(taskNews(task({ state: 'stopped' }))).toBeNull()
  })

  it('has a line for each reason in both languages', () => {
    const keys = ['done', 'failed', 'gate', 'question', 'limit', 'credits']
    expect(Object.keys(messages.en.shiro.task.notify).sort()).toEqual([...keys].sort())
    expect(Object.keys(messages.fr.shiro.task.notify).sort()).toEqual([...keys].sort())
  })
})

describe('task presence', () => {
  afterEach(() => vi.restoreAllMocks())

  it('holds the computer awake through the app, once per task', async () => {
    const keepAwake = vi.fn(async (on: boolean) => on)
    const p = taskPresence({ keepAwake })
    await p.awake(true)
    await p.awake(false)
    expect(keepAwake.mock.calls).toEqual([[true], [false]])
  })

  it('notifies only a writer who is elsewhere', async () => {
    const notify = vi.fn(async () => {})
    const p = taskPresence({ notify })
    vi.spyOn(document, 'hasFocus').mockReturnValue(true)
    await p.tell('Ready for you to look', 'Write the outline')
    expect(notify).not.toHaveBeenCalled()
    vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    await p.tell('Ready for you to look', 'Write the outline')
    expect(notify).toHaveBeenCalledWith('Ready for you to look', 'Write the outline')
  })

  it('in a browser, holds the screen while the tab shows and takes the lock again when it comes back', async () => {
    const release = vi.fn(async () => {})
    const request = vi.fn(async () => ({ release }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    // A Web Lock held for the task keeps a background tab from being frozen.
    let held: Promise<void> | null = null
    const locks = {
      request: vi.fn(async (_n: string, _o: object, f: () => Promise<void>) => void (held = f())),
    }
    Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
    const p = taskPresence({})
    await p.awake(true)
    expect(request).toHaveBeenCalledTimes(1)
    expect(locks.request).toHaveBeenCalledWith(
      'shiro-task',
      { mode: 'shared' },
      expect.any(Function),
    )
    let free = false
    void held!.then(() => (free = true))
    // The browser dropped the lock while the tab was hidden.
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r))
    expect(request).toHaveBeenCalledTimes(2)
    await p.awake(false)
    expect(release).toHaveBeenCalledTimes(1)
    await new Promise((r) => setTimeout(r))
    expect(free).toBe(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(request).toHaveBeenCalledTimes(2)
  })
})
