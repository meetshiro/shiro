import { MEDIA_PICKS, type SentRequest } from '@shiro/ai'
import {
  FREE_ALLOWANCE,
  Vault,
  type Account,
  type AiCallReport,
  type ProjectSummary,
} from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, getActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, reactive } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import SaveTemplateDialog from '../src/components/templates/SaveTemplateDialog.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useAiHistoryStore } from '../src/stores/aiHistory'
import { useEncryptionStore } from '../src/stores/encryption'
import { forgetOpenings } from '../src/stores/opening'
import { usePluginsStore } from '../src/stores/plugins'
import { followSealedLocks } from '../src/stores/sealedTraces'
import { useWorkspaceStore } from '../src/stores/workspace'
import { forgetSealedRecordings, keepRecording, recordingOf } from '../src/voice/notes'
import { memorySecrets } from './cloud-server'
import { e2eServer } from './e2e-server'

// What the app keeps of an encrypted book outside its copy (audit EE-21): erased when the device
// locks, and decided from the book a call started in, not the one open when it ends.

const PASSPHRASE = 'tide pools at low water, 1987'
const CANARY = 'The heron stood where the ferry used to land.'

const book = (id: string, e2e: boolean): ProjectSummary =>
  ({
    id,
    title: e2e ? 'Low Water' : 'Open Water',
    storage: 'cloud',
    ...(e2e ? { e2e: true } : {}),
  }) as unknown as ProjectSummary

/** A writer with the AI history and the workspace, signed in or not. */
function setup(o: { improve?: boolean; unlocked?: boolean } = {}) {
  const reported: AiCallReport[] = []
  const cloud = {
    token: 't',
    reachable: true,
    state: { account: { id: 'u1', improve: !!o.improve } },
    e2e: { state: { unlocked: o.unlocked ?? true } },
    api: {
      reportAiCalls: async (calls: AiCallReport[]) => {
        reported.push(...calls)
        return { added: calls.length }
      },
      aiCalls: async () => ({ calls: [], next: null }),
    },
  }
  const backend = Object.assign(new MemoryBackend({}), { cloud })
  const app = createApp({})
  app.provide(BackendKey, backend as never)
  app.use(createPinia())
  return app.runWithContext(() => ({
    history: useAiHistoryStore(),
    workspace: useWorkspaceStore(),
    reported,
    cloud,
  }))
}

const sent = (o: Partial<SentRequest> = {}): SentRequest => ({
  id: 'req-1',
  run: 'run-1',
  at: '2026-11-02T10:00:00.000Z',
  model: { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  to: { provider: 'anthropic', name: 'Anthropic', route: 'key', host: 'api.anthropic.com' },
  request: {
    model: 'claude-opus-5-5',
    system: [{ text: 'You are Shiro.' }],
    messages: [{ role: 'user', content: [{ type: 'text', text: CANARY }] }],
  } as SentRequest['request'],
  state: 'done',
  usage: { inputTokens: 500, outputTokens: 200 },
  reply: 'Tighter.',
  cost: { unit: 'usd', value: 0.0075 },
  ms: 1200,
  ...o,
})

describe('A call is the book’s it started in', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  it('stores a reply that ends after the writer left an encrypted book as that book’s, never as a sample', async () => {
    const { history, workspace, reported } = setup({ improve: true })
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'sealed'
    history.chat(sent({ state: 'sending' }), 'rewrite')
    // The writer leaves for a readable book while the reply streams.
    workspace.currentId = 'open'
    history.chat(sent(), 'rewrite')
    await history.load()
    await vi.advanceTimersByTimeAsync(6000)
    expect(history.calls[0]).toMatchObject({ sealed: true, project: 'sealed', about: 'Low Water' })
    expect(reported).toHaveLength(1)
    expect(reported[0]!.sample).toBeUndefined()
    expect(JSON.stringify(reported)).not.toContain(CANARY)
  })

  it('takes the book the call was opened in over the one open when the request starts', async () => {
    const { history, workspace, reported } = setup({ improve: true })
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'sealed'
    const from = history.origin()
    workspace.currentId = 'open'
    history.chat(sent({ state: 'sending' }), 'chat', undefined, undefined, from)
    history.chat(sent(), 'chat', undefined, undefined, from)
    await history.load()
    await vi.advanceTimersByTimeAsync(6000)
    expect(history.calls[0]).toMatchObject({ sealed: true, project: 'sealed' })
    expect(reported[0]!.sample).toBeUndefined()
  })

  it('still samples a readable book’s call that ends in an encrypted one', async () => {
    const { history, workspace, reported } = setup({ improve: true })
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'open'
    history.chat(sent({ state: 'sending' }), 'rewrite')
    workspace.currentId = 'sealed'
    history.chat(sent(), 'rewrite')
    await history.load()
    await vi.advanceTimersByTimeAsync(6000)
    expect(history.calls[0]!.sealed).toBeUndefined()
    expect(history.calls[0]!.project).toBe('open')
    expect(reported[0]!.sample?.prompt).toContain(CANARY)
  })

  it('carries the book of an image to its end', async () => {
    const { history, workspace } = setup()
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'sealed'
    // The run starts in the encrypted book and ends once the writer has left it.
    const runs = history.mediaRuns(
      {
        start: async () => ({ job: 'j1' }),
        check: async () => ({ state: 'done', urls: ['https://x.test/1.png'] }),
      },
      false,
    )
    const pick = MEDIA_PICKS.find((m) => m.kind === 'image')!
    const job = await runs.start(pick, { model: pick.id, prompt: CANARY })
    workspace.currentId = 'open'
    await runs.check(job)
    await history.load()
    await vi.advanceTimersByTimeAsync(0)
    expect(history.calls[0]).toMatchObject({ sealed: true, project: 'sealed' })
  })
})

describe('Locking forgets an encrypted book’s AI history text', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })

  it('keeps the lines and the writer’s other calls, and writes it at once', async () => {
    const { history, workspace } = setup()
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'sealed'
    history.chat(sent({ id: 'a', state: 'sending' }), 'chat')
    history.chat(sent({ id: 'a' }), 'chat', 'Is Mara’s motive clear?')
    workspace.currentId = 'open'
    history.chat(sent({ id: 'b', state: 'sending' }), 'chat')
    history.chat(sent({ id: 'b', reply: 'Kept.' }), 'chat')
    // A call older than the mark, that named a book this device knows as encrypted.
    await history.load()
    history.calls = [
      ...history.calls,
      {
        call: { ...history.calls[0]!.call, id: 'c' },
        prompt: CANARY,
        result: 'Old.',
        project: 'gone',
      },
    ]
    await history.forgetSealed(['sealed', 'gone'])
    const by = (id: string) => history.calls.find((c) => c.call.id === id)!
    // Who made the call stays (it is still theirs to list), nothing of the book does.
    expect(by('a')).toEqual({
      call: by('a').call,
      account: 'u1',
      sealed: true,
      project: 'sealed',
    })
    expect(by('c')).toEqual({ call: by('c').call, sealed: true, project: 'gone' })
    expect(by('b')).toMatchObject({ result: 'Kept.', project: 'open' })
    // Written now, not a second later.
    const saved = localStorage.getItem('shiro.aiHistory')!
    expect(saved).toContain('Kept.')
    expect(saved).not.toContain('Is Mara')
    expect(saved).not.toContain('Tighter.')
    expect(saved).not.toContain('Old.')
  })

  it('keeps no text of an encrypted book’s call that ends once the device is locked', async () => {
    const { history, workspace, cloud } = setup()
    workspace.projects = [book('sealed', true)]
    workspace.currentId = 'sealed'
    history.chat(sent({ state: 'sending' }), 'chat')
    cloud.e2e.state.unlocked = false
    workspace.currentId = null
    history.chat(sent(), 'chat')
    await history.load()
    await vi.advanceTimersByTimeAsync(0)
    expect(history.calls[0]).toEqual({
      call: history.calls[0]!.call,
      account: 'u1',
      sealed: true,
      project: 'sealed',
    })
  })
})

describe('Openings and voice notes of encrypted books', () => {
  beforeEach(() => localStorage.clear())

  it('forgets the openings of the books named, and only those', () => {
    const saved = (t: string) => ({ hash: 'h', opening: { greeting: t } })
    localStorage.setItem(
      'shiro.opening',
      JSON.stringify({ sealed: saved(CANARY), open: saved('Kept') }),
    )
    forgetOpenings(['sealed'])
    const left = localStorage.getItem('shiro.opening')!
    expect(left).not.toContain(CANARY)
    expect(JSON.parse(left)).toEqual({ open: saved('Kept') })
  })

  it('erases the recordings made in encrypted books, and old ones that do not say where', async () => {
    const rec = { data: new Uint8Array([1, 2, 3]), mime: 'audio/webm' }
    await keepRecording('in-sealed', rec, { project: 'sealed', sealed: true })
    await keepRecording('named', rec, { project: 'gone', sealed: false })
    await keepRecording('in-open', rec, { project: 'open', sealed: false })
    await keepRecording('personal', rec, { sealed: false })
    // A device that knows no encrypted book keeps all of them.
    await forgetSealedRecordings([])
    expect(await recordingOf('named')).not.toBeNull()
    await forgetSealedRecordings(['sealed', 'gone'])
    expect(await recordingOf('in-sealed')).toBeNull()
    expect(await recordingOf('named')).toBeNull()
    expect(await recordingOf('in-open')).toEqual(rec)
    expect(await recordingOf('personal')).toEqual(rec)
    await forgetSealedRecordings(['sealed'])
  })
})

// ------------------------------------------------------------------- the device locking

type Server = ReturnType<typeof e2eServer>

async function until(what: () => boolean | Promise<boolean>, ms = 5000) {
  const end = Date.now() + ms
  while (!(await what())) {
    if (Date.now() > end) throw new Error('Waited too long')
    await new Promise((r) => setTimeout(r, 10))
  }
}

async function device(s: Server) {
  const cloud = new Cloud({
    device: 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
    e2e: { WebSocket: s.Socket, flushDelay: 10, retryDelay: 20, settleDelay: 20 },
  })
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  await cloud.refreshAccount()
  const backend = withCloud(new MemoryBackend({ projects: {} }), cloud)
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(createPinia())
  return app.runWithContext(() => {
    followSealedLocks(cloud)
    return {
      cloud,
      backend,
      workspace: useWorkspaceStore(),
      encryption: useEncryptionStore(),
      history: useAiHistoryStore(),
    }
  })
}

async function sealedBook(d: Awaited<ReturnType<typeof device>>) {
  const asked = d.encryption.ready()
  await until(() => d.encryption.dialog === 'setup')
  const setup = await d.encryption.begin(PASSPHRASE)
  await setup.finish()
  d.encryption.close(true)
  await asked
  const id = (await d.workspace.create({
    title: 'Low Water',
    type: 'novel',
    language: 'en',
    storage: 'cloud',
    e2e: true,
  }))!
  const v = await Vault.open(await d.backend.fs(id))
  const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
  const sc = await v.createScene(ch.id, 'Arrival')
  await v.saveScene(sc.id, CANARY)
  await d.cloud.flush(id)
  return id
}

describe('Lock now and sign-out', () => {
  beforeEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('tell what else forgets encrypted books, with each one this device knows', async () => {
    const s = e2eServer()
    const d = await device(s)
    const id = await sealedBook(d)
    const heard: string[][] = []
    const stop = d.cloud.onLockE2E((books) => void heard.push(books))
    await until(async () => (await d.cloud.lockE2E()) === 'done')
    expect(heard).toEqual([[id]])
    stop()
    await d.cloud.lockE2E(true)
    expect(heard).toHaveLength(1)
  })

  it('erase the AI history text, openings and voice notes of encrypted books, and keep the rest', async () => {
    const s = e2eServer()
    const d = await device(s)
    const id = await sealedBook(d)
    expect(await d.workspace.open(id)).toBe(true)
    d.history.chat(sent({ id: 'in-book', state: 'sending' }), 'chat')
    d.history.chat(sent({ id: 'in-book' }), 'chat')
    d.workspace.close()
    const other = sent({ id: 'elsewhere', reply: 'Kept.' })
    other.request = {
      ...other.request,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'A readable question.' }] }],
    }
    d.history.chat({ ...other, state: 'sending' }, 'chat')
    d.history.chat(other, 'chat')
    await d.history.load()
    await until(() => d.history.calls.length === 2)
    localStorage.setItem(
      'shiro.opening',
      JSON.stringify({ [id]: { hash: 'h', opening: { greeting: CANARY } } }),
    )
    const rec = { data: new Uint8Array([4, 5]), mime: 'audio/webm' }
    await keepRecording('voice-in-book', rec, { project: id, sealed: true })
    await keepRecording('voice-elsewhere', rec, { sealed: false })

    await until(async () => (await d.encryption.lock()) === 'done')
    const by = (x: string) => d.history.calls.find((c) => c.call.id === x)!
    expect(by('in-book').prompt).toBeUndefined()
    expect(by('in-book').result).toBeUndefined()
    expect(by('in-book').sealed).toBe(true)
    expect(by('elsewhere').result).toBe('Kept.')
    const saved = localStorage.getItem('shiro.aiHistory')!
    expect(saved).not.toContain(CANARY)
    expect(saved).not.toContain('Tighter.')
    expect(saved).toContain('A readable question.')
    expect(localStorage.getItem('shiro.opening') ?? '').not.toContain(CANARY)
    expect(await recordingOf('voice-in-book')).toBeNull()
    expect(await recordingOf('voice-elsewhere')).toEqual(rec)
  })

  it('erase them on sign-out too', async () => {
    const s = e2eServer()
    const d = await device(s)
    const id = await sealedBook(d)
    await d.workspace.open(id)
    d.history.chat(sent({ id: 'in-book', state: 'sending' }), 'chat')
    d.history.chat(sent({ id: 'in-book' }), 'chat')
    d.workspace.close()
    await d.history.load()
    await until(() => d.history.calls.length === 1)
    await until(async () => (await d.cloud.signOut()) === 'done')
    expect(d.history.calls[0]!.prompt).toBeUndefined()
    expect(localStorage.getItem('shiro.aiHistory') ?? '').not.toContain('Tighter.')
  })
})

// ------------------------------------------------------------------- the hosted call's header

describe('The hosted call’s x-shiro-e2e', () => {
  beforeEach(() => localStorage.clear())

  it('is taken when the call starts, and the call stays the book’s', async () => {
    const state = reactive({
      account: {
        id: 'u1',
        email: 'ines@example.com',
        name: 'Ines',
        newsletter: 'off',
        locale: 'en',
        plan: 'cloud',
        storage: { used: 0, limit: 1e9 },
        createdAt: '2026-11-01T00:00:00Z',
      } as Account,
      offlineMode: false,
      locked: false,
    })
    const headers: (string | null)[] = []
    const cloud = {
      state,
      token: 'tok',
      e2e: { state: { unlocked: true } },
      reconnect: async () => false,
      api: {
        base: 'https://api.test',
        billing: async () => ({
          plan: 'cloud',
          interval: null,
          status: 'none',
          allowance: FREE_ALLOWANCE,
          used: 0,
          credits: 0,
          fairUse: { limit: 0, used: 0 },
          renewsAt: '2026-12-01T00:00:00Z',
          currency: null,
          gift: null,
        }),
      },
    } as unknown as Cloud
    const fetch = (async (_url: string, init?: RequestInit) => {
      headers.push(new Headers(init?.headers).get('x-shiro-e2e'))
      return new Response(JSON.stringify({ error: { message: 'No', code: 'unavailable' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof globalThis.fetch
    const backend = Object.assign(new MemoryBackend({}), { cloud, fetch })
    const app = createApp({})
    app.provide(BackendKey, backend)
    app.use(createPinia())
    const { ai, workspace, encryption, history } = app.runWithContext(() => ({
      ai: useAiStore(),
      workspace: useWorkspaceStore(),
      encryption: useEncryptionStore(),
      history: useAiHistoryStore(),
    }))
    workspace.projects = [book('sealed', true), book('open', false)]
    workspace.currentId = 'sealed'
    await Promise.resolve()
    // The writer allowed Shiro's models in this book.
    encryption.hostedAi = true
    const h = await ai.handle('chat', {
      route: 'cloud',
      provider: 'shiro',
      modelId: 'claude-sonnet-5-5',
    })
    expect(h).not.toBeNull()
    // The writer leaves the book before the request goes out.
    workspace.currentId = 'open'
    try {
      for await (const _ of h!.adapter.stream({
        model: 'claude-sonnet-5-5',
        system: [],
        messages: [{ role: 'user', content: [{ type: 'text', text: CANARY }] }],
      }))
        void _
    } catch {
      // Refused: the call still ends, and is listed.
    }
    expect(headers.length).toBeGreaterThan(0)
    expect(headers.every((x) => x === 'yes')).toBe(true)
    await history.load()
    await until(() => history.calls.length > 0)
    expect(history.calls[0]).toMatchObject({ sealed: true, project: 'sealed' })
  })
})

// ------------------------------------------------------------------- Save as template

describe('Save as template to My library from an encrypted book', () => {
  beforeEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  async function dialog(e2e: boolean) {
    const s = e2eServer()
    const d = await device(s)
    const id = e2e
      ? await sealedBook(d)
      : (await d.workspace.create({
          title: 'Open Water',
          type: 'novel',
          language: 'en',
          storage: 'cloud',
        }))!
    expect(await d.workspace.open(id)).toBe(true)
    const pinia = getActivePinia()!
    const plugins = usePluginsStore(pinia)
    const saved = vi.fn(async () => null as never)
    plugins.saveLibraryTemplate = saved
    const w = mount(SaveTemplateDialog, {
      attachTo: document.body,
      props: {
        open: false,
        kind: 'scene',
        name: 'Arrival',
        source: (name: string) => `---\nname: ${name}\n---\n\n# Arrival\n\n${CANARY}\n`,
      },
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: d.backend },
      },
    })
    // Opened from the scene's menu, as the app opens it.
    await w.setProps({ open: true })
    await flushPromises()
    const form = document.querySelector<HTMLFormElement>('[data-testid="save-template"] form')!
    const library = document.querySelector<HTMLInputElement>(
      '[data-testid="save-template"] input[value="library"]',
    )!
    library.click()
    await flushPromises()
    const submit = async () => {
      form.dispatchEvent(new Event('submit', { cancelable: true }))
      await flushPromises()
    }
    return { d, w, saved, submit }
  }

  it('asks once, as before readers, and saves nothing when the writer backs out', async () => {
    const { d, w, saved, submit } = await dialog(true)
    await submit()
    await until(() => d.encryption.dialog === 'share')
    expect(d.encryption.shareFor).toBe('library')
    d.encryption.close(false)
    await flushPromises()
    expect(saved).not.toHaveBeenCalled()

    await submit()
    await until(() => d.encryption.dialog === 'share')
    d.encryption.close(true)
    await until(() => saved.mock.calls.length === 1)
    expect(d.workspace.vault!.project.sharedReadable).toBe(true)
    w.unmount()
  })

  it('asks nothing in a readable book', async () => {
    const { d, w, saved, submit } = await dialog(false)
    await submit()
    await until(() => saved.mock.calls.length === 1)
    expect(d.encryption.dialog).toBeNull()
    w.unmount()
  })
})
