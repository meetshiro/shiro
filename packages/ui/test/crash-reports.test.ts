import { CloudError, type CrashReport } from '@shiro/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import {
  answerCrash,
  CRASH_CHOICE_KEY,
  crashReport,
  crashReports,
  MAX_SENT,
  panicReport,
  resetCrashReports,
  scrub,
  setCrashChoice,
  startCrashReports,
  takeCrash,
} from '../src/crash/reports'

const flush = () => new Promise((r) => setTimeout(r, 0))

function start(
  kind: 'web' | 'desktop',
  o: { canAsk?: boolean; native?: () => Promise<never[]> } = {},
) {
  const sent: CrashReport[] = []
  const app = createApp({ render: () => null })
  startCrashReports({
    app,
    kind,
    send: async (r) => {
      sent.push(r)
      return true
    },
    ...o,
  })
  return { sent, app }
}

const boom = (message = 'boom') => crashReport('web', 'error', new Error(message))

beforeEach(() => {
  resetCrashReports()
  localStorage.clear()
})
afterEach(() => resetCrashReports())

describe('what a crash report holds', () => {
  it('takes the home folder, addresses, queries and fragments out', () => {
    expect(scrub('ENOENT /Users/marguerite/Books/Secret/scene.md')).toBe(
      'ENOENT ~/Books/Secret/scene.md',
    )
    expect(scrub('at C:\\Users\\Marguerite\\AppData\\x.js')).toBe('at ~\\AppData\\x.js')
    expect(scrub('home /home/ines/x')).toBe('home ~/x')
    expect(scrub('sent to ines@example.com')).toBe('sent to [email]')
    expect(scrub('at https://app.meetshiro.com/#/p/01J0ABC/write:1:2')).toBe(
      'at https://app.meetshiro.com/:1:2',
    )
    expect(scrub('GET https://api.meetshiro.com/v1/x?token=abc failed')).toBe(
      'GET https://api.meetshiro.com/v1/x failed',
    )
  })

  it('names the error and keeps its stack, cut to size', () => {
    const r = crashReport(
      'desktop',
      'view',
      new TypeError('x'.repeat(900)),
      '/p/:projectId/:lens write',
    )!
    expect(r.app).toBe('desktop')
    expect(r.kind).toBe('view')
    expect(r.message.startsWith('TypeError: xxx')).toBe(true)
    expect(r.message.length).toBe(500)
    expect(r.stack).toBeTruthy()
    expect(r.where).toBe('/p/:projectId/:lens write')
  })

  it('never holds what an object thrown carried', () => {
    const r = crashReport('web', 'rejection', { scene: 'Marguerite never told anyone.' })!
    expect(r.message).toBe('Non-error object thrown')
    expect(JSON.stringify(r)).not.toContain('Marguerite')
  })

  it('leaves out what is not Shiro’s to fix', () => {
    expect(crashReport('web', 'rejection', new CloudError(403, 'role', 'No'))).toBeNull()
    expect(crashReport('web', 'rejection', new TypeError('Failed to fetch'))).toBeNull()
    expect(crashReport('web', 'rejection', new TypeError('Load failed'))).toBeNull()
    expect(crashReport('web', 'error', 'Script error.')).toBeNull()
    expect(crashReport('web', 'error', new Error('ResizeObserver loop completed'))).toBeNull()
    expect(
      crashReport(
        'web',
        'rejection',
        new TypeError('Failed to fetch dynamically imported module: x'),
      ),
    ).toBeNull()
    const abort = new Error('stopped')
    abort.name = 'AbortError'
    expect(crashReport('web', 'rejection', abort)).toBeNull()
    const ext = new Error('theirs')
    ext.stack = 'Error: theirs\n    at chrome-extension://abc/content.js:1:1'
    expect(crashReport('web', 'error', ext)).toBeNull()
  })

  it('turns a panic of the shell into a report', () => {
    expect(
      panicReport({
        message: 'index out of bounds',
        location: 'src/vault.rs:12:5',
        thread: 'main',
        version: '1.2.0',
      }),
    ).toEqual({
      app: 'desktop',
      kind: 'panic',
      message: 'panic: index out of bounds',
      stack: 'at src/vault.rs:12:5, thread main',
      where: 'shell 1.2.0',
    })
  })
})

describe('the choice', () => {
  it('sends at once on the web, by default', async () => {
    const { sent } = start('web')
    expect(crashReports.choice).toBe('always')
    takeCrash(boom())
    await flush()
    expect(sent).toHaveLength(1)
    expect(crashReports.waiting).toEqual([])
  })

  it('asks first on the desktop, by default, and sends only on yes', async () => {
    const { sent } = start('desktop')
    expect(crashReports.choice).toBe('ask')
    takeCrash(boom('one'))
    takeCrash(boom('two'))
    expect(crashReports.waiting).toHaveLength(2)
    expect(sent).toEqual([])
    answerCrash(true)
    await flush()
    expect(sent.map((r) => r.message)).toEqual(['Error: one', 'Error: two'])
    expect(crashReports.choice).toBe('ask')
  })

  it('drops what waits on no, and asks nothing more until the app starts again', async () => {
    const { sent } = start('desktop')
    takeCrash(boom('one'))
    answerCrash(false)
    takeCrash(boom('two'))
    await flush()
    expect(sent).toEqual([])
    expect(crashReports.waiting).toEqual([])
  })

  it('keeps the answer when the writer says not to ask again', async () => {
    const { sent } = start('desktop')
    takeCrash(boom('one'))
    answerCrash(true, true)
    expect(localStorage.getItem(CRASH_CHOICE_KEY)).toBe('always')
    takeCrash(boom('two'))
    await flush()
    expect(sent).toHaveLength(2)
    answerCrash(false, true)
    expect(crashReports.choice).toBe('never')
  })

  it('sends nothing when turned off, on the web too', async () => {
    localStorage.setItem(CRASH_CHOICE_KEY, 'never')
    const { sent } = start('web')
    takeCrash(boom())
    await flush()
    expect(sent).toEqual([])
  })

  it('sends what waits when the writer turns on always', async () => {
    const { sent } = start('desktop')
    takeCrash(boom())
    setCrashChoice('always')
    await flush()
    expect(sent).toHaveLength(1)
    expect(crashReports.waiting).toEqual([])
  })

  it('never asks in a window that cannot', () => {
    start('desktop', { canAsk: false })
    takeCrash(boom(), false)
    expect(crashReports.waiting).toEqual([])
  })

  it('sends the same fault once, and no more than a few a run', async () => {
    const { sent } = start('web')
    takeCrash(boom('same'))
    takeCrash(boom('same'))
    for (let i = 0; i < 10; i++) takeCrash(boom(`fault ${i}`))
    await flush()
    expect(sent).toHaveLength(MAX_SENT)
    expect(sent.filter((r) => r.message === 'Error: same')).toHaveLength(1)
  })
})

describe('what it listens to', () => {
  it('reports an error in a view, and still prints it', async () => {
    const { sent, app } = start('web')
    const printed: unknown[] = []
    const error = console.error
    console.error = (e: unknown) => void printed.push(e)
    try {
      app.config.errorHandler!(new Error('in a view'), null, 'render')
    } finally {
      console.error = error
    }
    await flush()
    expect(sent.map((r) => [r.kind, r.message])).toEqual([['view', 'Error: in a view']])
    expect(printed).toHaveLength(1)
  })

  it('reports an unanswered promise', async () => {
    const { sent } = start('web')
    const ev = new Event('unhandledrejection') as Event & { reason: unknown }
    ev.reason = new Error('nobody waited')
    window.dispatchEvent(ev)
    await flush()
    expect(sent.map((r) => r.kind)).toEqual(['rejection'])
  })

  it('offers the shell’s panics from the last run', async () => {
    start('desktop', {
      native: async () => [{ message: 'boom', location: 'src/lib.rs:1:1' }] as never[],
    })
    await flush()
    await nextTick()
    expect(crashReports.waiting.map((r) => r.kind)).toEqual(['panic'])
  })
})
