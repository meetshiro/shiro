import { type Account } from '@shiro/core'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import {
  BackendKey,
  SecretLockedError,
  type Backend,
  type SecretAccess,
  type Secrets,
  type SecretsStatus,
} from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import {
  answerSecretAccess,
  requestSecretAccess,
  resetSecretGate,
  secretGate,
  withSecretGate,
} from '../src/secrets/gate'
import { useAiStore } from '../src/stores/ai'
import { useShiroStore } from '../src/stores/shiro'
import { useBackupsStore } from '../src/stores/backups'
import { useConnectorsStore } from '../src/stores/connectors'
import { useNoticesStore } from '../src/stores/notices'

const ACCOUNT: Account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan: 'cloud',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

/**
 * A desktop backend's secrets on a Mac whose keychain item this build may not read yet: every
 * read or write refuses with needs-approval until `unlock`, which answers `answer` (the system's
 * dialog: Allow, Deny). It records each call.
 */
function macSecrets(values: Record<string, string>, answer: SecretAccess = 'ok') {
  let open = false
  const calls: string[] = []
  const pending: Record<string, string> = {}
  const locked = () =>
    new SecretLockedError(
      answer === 'denied' && calls.includes('unlock') ? 'denied' : 'needs-approval',
    )
  const inner: Secrets = {
    async get(name, o) {
      calls.push(`get ${name}${o?.ask ? ' ask' : ''}`)
      if (name in pending) return pending[name]!
      if (!open) throw locked()
      return values[name] ?? null
    },
    async set(name, value, o) {
      calls.push(`set ${name}${o?.ask === false ? ' background' : ''}`)
      if (!open && o?.ask === false) {
        pending[name] = value
        return
      }
      if (!open) throw locked()
      values[name] = value
    },
    async remove(name) {
      calls.push(`remove ${name}`)
      if (!open) throw locked()
      delete values[name]
    },
    async status(names, tails = []): Promise<SecretsStatus> {
      calls.push('status')
      const items: SecretsStatus['items'] = {}
      for (const n of names) items[n] = { saved: false, tail: null }
      for (const [k, v] of Object.entries(values))
        items[k] = { saved: true, tail: tails.includes(k) && v.length > 8 ? v.slice(-4) : null }
      return { store: 'keychain', access: open ? 'ok' : 'needs-approval', items }
    },
    async unlock() {
      calls.push('unlock')
      if (answer === 'ok') open = true
      return answer
    },
  }
  return { inner, calls, values, isOpen: () => open }
}

/** Answers the next dialog the gate opens: Continue or Not now. */
async function answerNext(yes: boolean) {
  await vi.waitFor(() => expect(secretGate.open).toBe(true))
  answerSecretAccess(yes)
}

function app(backend: Backend) {
  const a = createApp({})
  a.provide(BackendKey, backend)
  const pinia = createPinia()
  a.use(pinia)
  setActivePinia(pinia)
  return <T>(fn: () => T) => a.runWithContext(fn)
}

beforeEach(() => {
  localStorage.clear()
  resetSecretGate()
})
afterEach(() => resetSecretGate())

describe('the keychain gate', () => {
  it('never opens the dialog for a read that does not ask', async () => {
    const m = macSecrets({ openai: 'sk-1' })
    const s = withSecretGate(m.inner)
    await expect(s.get('openai')).rejects.toBeInstanceOf(SecretLockedError)
    await expect(s.get('openai', { ask: false })).rejects.toBeInstanceOf(SecretLockedError)
    expect(secretGate.open).toBe(false)
    expect(m.calls).not.toContain('unlock')
  })

  it('explains first on a writer’s action, then unlocks and retries', async () => {
    const m = macSecrets({ openai: 'sk-1' })
    const s = withSecretGate(m.inner)
    const got = s.get('openai', { ask: true })
    await answerNext(true)
    expect(await got).toBe('sk-1')
    expect(m.calls).toEqual(['get openai ask', 'unlock', 'get openai ask'])
    expect(secretGate.unlocked).toBe(1)
  })

  it('shares one dialog and one unlock between callers asking at once', async () => {
    const m = macSecrets({ openai: 'sk-1', anthropic: 'sk-2' })
    const s = withSecretGate(m.inner)
    const a = s.get('openai', { ask: true })
    const b = s.get('anthropic', { ask: true })
    const c = s.set('brave', 'b-1')
    await answerNext(true)
    expect(await Promise.all([a, b, c])).toEqual(['sk-1', 'sk-2', undefined])
    expect(m.calls.filter((x) => x === 'unlock')).toHaveLength(1)
  })

  it('throws when the writer says Not now, and does not ask again on its own', async () => {
    const m = macSecrets({ openai: 'sk-1' })
    const s = withSecretGate(m.inner)
    const got = s.get('openai', { ask: true })
    await answerNext(false)
    await expect(got).rejects.toBeInstanceOf(SecretLockedError)
    expect(m.calls).not.toContain('unlock')
    await nextTick()
    expect(secretGate.open).toBe(false)
  })

  it('throws when macOS was denied, and Try again can ask once more', async () => {
    const m = macSecrets({ openai: 'sk-1' }, 'denied')
    const s = withSecretGate(m.inner)
    const got = s.get('openai', { ask: true })
    await answerNext(true)
    await expect(got).rejects.toMatchObject({ access: 'denied' })
    const again = s.unlock!()
    await answerNext(true)
    expect(await again).toBe('denied')
  })

  it('writes and removes ask by default; a background write does not', async () => {
    const m = macSecrets({})
    const s = withSecretGate(m.inner)
    await s.set('connector:a', 'tokens', { ask: false })
    expect(secretGate.open).toBe(false)
    expect(m.calls).toEqual(['set connector:a background'])
    const removing = s.remove('openai')
    await answerNext(true)
    await removing
    expect(m.calls).toContain('unlock')
  })

  it('passes a backend without unlock straight through', async () => {
    const plain = new MemoryBackend({}).secrets
    expect(withSecretGate(plain)).toBe(plain)
  })
})

describe('nothing opens the keychain at launch', () => {
  it('the AI store reads the saved marks and tails from status, never a key', async () => {
    const m = macSecrets({ openai: 'sk-abcdefgh1234' })
    const backend = Object.assign(new MemoryBackend({}), { secrets: withSecretGate(m.inner) })
    const ai = app(backend)(() => useAiStore())
    await vi.waitFor(() => expect(ai.keyed.openai).toBe(true))
    expect(m.calls.filter((c) => c.startsWith('get'))).toEqual([])
    expect(ai.keyStatus?.items.openai?.tail).toBe('1234')
    expect(ai.keyStatus?.access).toBe('needs-approval')
    expect(secretGate.open).toBe(false)
  })

  it('backups learn cloud backups are on from status, without the passphrase', async () => {
    const m = macSecrets({ 'shiro.backupPassphrase': 'a long passphrase' })
    const backend = Object.assign(new MemoryBackend({}), { secrets: withSecretGate(m.inner) })
    const backups = app(backend)(() => useBackupsStore())
    await backups.start()
    expect(m.calls.filter((c) => c.endsWith(' ask'))).toEqual([])
    expect(backups.cloudOn).toBe(true)
    expect(secretGate.open).toBe(false)
  })

  it('backups with no cloud backup make no read at all', async () => {
    const m = macSecrets({})
    const backend = Object.assign(new MemoryBackend({}), { secrets: withSecretGate(m.inner) })
    const backups = app(backend)(() => useBackupsStore())
    await backups.start()
    expect(m.calls).toEqual(['status'])
    expect(backups.cloudOn).toBe(false)
    expect(backups.cloudLocked).toBe(false)
  })

  it('a locked passphrase keeps cloud backups on and says so, sending nothing', async () => {
    const m = macSecrets({ 'shiro.backupPassphrase': 'a long passphrase' })
    const fetch = vi.fn()
    const cloud = new Cloud({
      device: 'Test',
      fetch,
      persist: false,
      secrets: withSecretGate(m.inner),
    })
    const base = Object.assign(new MemoryBackend({}), { secrets: withSecretGate(m.inner) })
    const backups = app(withCloud(base, cloud))(() => useBackupsStore())
    await backups.start()
    await backups.cloudSync(true)
    expect(backups.cloudOn).toBe(true)
    expect(backups.cloudLocked).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(m.values['shiro.backupPassphrase']).toBe('a long passphrase')
  })
})

describe('a locked session token', () => {
  function signedInBefore() {
    localStorage.setItem('shiro.account', JSON.stringify(ACCOUNT))
    localStorage.setItem(
      'shiro.cloudProjects',
      JSON.stringify([
        {
          id: 'c1',
          title: 'The cloud book',
          type: 'novel',
          language: 'en',
          words: 10,
          size: 0,
          updatedAt: '2026-10-28T02:00:00Z',
        },
      ]),
    )
  }

  it('keeps the account and its projects, calls nobody and forgets nothing', async () => {
    signedInBefore()
    const m = macSecrets({ 'shiro.session': 'tok' })
    const fetch = vi.fn()
    const cloud = new Cloud({
      device: 'Test',
      fetch,
      persist: false,
      secrets: withSecretGate(m.inner),
    })
    await cloud.restore()
    expect(cloud.state.ready).toBe(true)
    expect(cloud.state.locked).toBe(true)
    expect(cloud.signedIn).toBe(true)
    expect(cloud.state.account?.name).toBe('Ines')
    expect(m.calls).toEqual(['get shiro.session'])
    expect(secretGate.open).toBe(false)
    expect((await cloud.projects()).map((p) => p.title)).toEqual(['The cloud book'])
    // Even a direct call never leaves: it would go out signed in as nobody.
    await expect(cloud.api.me()).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
    expect(m.values['shiro.session']).toBe('tok')
    expect(localStorage.getItem('shiro.account')).not.toBeNull()
  })

  it('reconnects after the keychain opens for any reason', async () => {
    signedInBefore()
    const m = macSecrets({ 'shiro.session': 'tok' })
    const json = (v: unknown) =>
      new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
    const fetch = vi.fn(async () => json(ACCOUNT))
    const secrets = withSecretGate(m.inner)
    const cloud = new Cloud({ device: 'Test', fetch, persist: false, secrets })
    await cloud.restore()
    const opening = secrets.unlock!()
    await answerNext(true)
    expect(await opening).toBe('ok')
    await vi.waitFor(() => expect(cloud.state.locked).toBe(false))
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cloud.token).toBe('tok')
  })

  it('Send on a Shiro Cloud model asks first, and sends nothing when declined', async () => {
    signedInBefore()
    const m = macSecrets({ 'shiro.session': 'tok' })
    const fetch = vi.fn()
    const secrets = withSecretGate(m.inner)
    const cloud = new Cloud({ device: 'Test', fetch, persist: false, secrets })
    await cloud.restore()
    const base = Object.assign(new MemoryBackend({}), { secrets, fetch })
    const ai = app(withCloud(base, cloud))(() => useAiStore())
    // The writer's Cloud model stays listed while locked.
    expect(ai.choices.some((c) => c.ref.provider === 'shiro')).toBe(true)
    const ref = ai.choices.find((c) => c.ref.provider === 'shiro')!.ref
    // Background jobs skip without a dialog.
    expect(await ai.handle('suggestions', ref)).toBeNull()
    expect(await ai.handle('titles')).toBeNull()
    expect(secretGate.open).toBe(false)
    // Send asks; Not now sends nothing.
    const h = ai.handle('chat', ref)
    await answerNext(false)
    expect(await h).toBeNull()
    expect(ai.locked).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(cloud.state.locked).toBe(true)
    expect(cloud.signedIn).toBe(true)
  })

  it('Continue on Send reconnects, then the model is ready', async () => {
    signedInBefore()
    const m = macSecrets({ 'shiro.session': 'tok' })
    const json = (v: unknown) =>
      new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
    const fetch = vi.fn(async () => json(ACCOUNT))
    const secrets = withSecretGate(m.inner)
    const cloud = new Cloud({ device: 'Test', fetch, persist: false, secrets })
    await cloud.restore()
    const base = Object.assign(new MemoryBackend({}), { secrets, fetch })
    const ai = app(withCloud(base, cloud))(() => useAiStore())
    const ref = ai.choices.find((c) => c.ref.provider === 'shiro')!.ref
    const h = ai.handle('chat', ref)
    await answerNext(true)
    expect(await h).not.toBeNull()
    expect(cloud.state.locked).toBe(false)
  })
})

describe('locked is never missing', () => {
  it('a provider key: Send asks, Not now leaves the key saved and says locked', async () => {
    const m = macSecrets({ openai: 'sk-abcdefgh1234' })
    const fetch = vi.fn()
    const backend = Object.assign(new MemoryBackend({}), {
      secrets: withSecretGate(m.inner),
      fetch,
    })
    const ai = app(backend)(() => useAiStore())
    await vi.waitFor(() => expect(ai.keyed.openai).toBe(true))
    const ref = { route: 'key' as const, provider: 'openai' as const, modelId: 'gpt-5' }
    const h = ai.handle('chat', ref)
    await answerNext(false)
    expect(await h).toBeNull()
    expect(ai.locked).toBe(true)
    expect(ai.keyed.openai).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    // A suggestion in the background neither asks nor fails loudly.
    expect(await ai.handle('suggestions', ref)).toBeNull()
    expect(secretGate.open).toBe(false)
    expect(m.values.openai).toBe('sk-abcdefgh1234')
  })

  it('a connector’s token: the row says locked, never Sign in, and keeps the token', async () => {
    localStorage.setItem(
      'shiro.connectors',
      JSON.stringify([
        {
          id: 'c1',
          name: 'Notes',
          url: 'https://mcp.example',
          auth: 'token',
          onIn: [],
          addedAt: '',
        },
      ]),
    )
    const m = macSecrets({ 'connector:c1': 'secret-token' })
    const fetch = vi.fn()
    const backend = Object.assign(new MemoryBackend({}), {
      secrets: withSecretGate(m.inner),
      fetch,
    })
    const connectors = app(backend)(() => useConnectorsStore())
    await connectors.connect('c1')
    expect(connectors.stateOf('c1').status).toBe('locked')
    expect(fetch).not.toHaveBeenCalled()
    expect(secretGate.open).toBe(false)
    expect(m.values['connector:c1']).toBe('secret-token')
    expect(m.calls).not.toContain('remove connector:c1')
  })

  it('the Brave key: a locked one gives that turn no web search, without asking', async () => {
    const m = macSecrets({ brave: 'b-key' })
    const s = withSecretGate(m.inner)
    expect(await s.get('brave', { ask: false }).catch(() => null)).toBeNull()
    expect(secretGate.open).toBe(false)
    expect(m.values.brave).toBe('b-key')
  })
})

describe('notices', () => {
  it('a sticky notice stays until dismissed', async () => {
    vi.useFakeTimers()
    try {
      app(new MemoryBackend({}))(() => undefined)
      const notices = useNoticesStore()
      notices.say({ text: 'Shiro needs your keychain to reconnect.', key: 'secrets', sticky: true })
      notices.say('Saved')
      vi.advanceTimersByTime(60_000)
      expect(notices.list.map((n) => n.text)).toEqual(['Shiro needs your keychain to reconnect.'])
      notices.hold(true)
      notices.hold(false)
      vi.advanceTimersByTime(60_000)
      expect(notices.list).toHaveLength(1)
      notices.dismissKey('secrets')
      expect(notices.list).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a model and the locked keychain', () => {
  const byKey = { route: 'key', provider: 'anthropic', modelId: 'claude' } as const
  const local = { route: 'local', provider: 'llamacpp', modelId: 'gemma' } as const

  it('holds up only a model that needs the keychain', () => {
    const ai = app(new MemoryBackend({}))(() => useAiStore())
    expect(ai.lockedFor(byKey)).toBe(false)
    ai.locked = true
    expect(ai.lockedFor(byKey)).toBe(true)
    expect(ai.lockedFor(local)).toBe(false)
    expect(ai.lockedFor(null)).toBe(false)
  })

  it('drops the notice about one model when another is picked', async () => {
    const shiro = app(new MemoryBackend({}))(() => useShiroStore())
    for (const said of ['locked', 'noModel']) {
      shiro.setModel(byKey)
      await nextTick()
      shiro.notice = said
      shiro.setModel(local)
      await nextTick()
      expect(shiro.notice).toBeNull()
    }
  })

  it('keeps other notices when another model is picked', async () => {
    const shiro = app(new MemoryBackend({}))(() => useShiroStore())
    shiro.notice = 'kept:2'
    shiro.setModel(local)
    await nextTick()
    expect(shiro.notice).toBe('kept:2')
  })
})

describe('models while the keychain is locked', () => {
  const saved = () => {
    const fetch = vi.fn(async () => new Response('{"data":[]}', { status: 200 }))
    const m = macSecrets({ anthropic: 'sk-ant-1234567890' })
    const base = Object.assign(new MemoryBackend({}), {
      secrets: withSecretGate(m.inner),
      fetch,
    })
    return { ai: app(base)(() => useAiStore()), fetch, m }
  }

  it('a saved key still offers its models, without asking or calling the provider', async () => {
    const { ai, fetch } = saved()
    await vi.waitFor(() => expect(ai.keyed.anthropic).toBe(true))
    await ai.discover(['anthropic'])
    const claude = ai.choices.filter((c) => c.ref.provider === 'anthropic')
    expect(claude.length).toBeGreaterThan(0)
    expect(secretGate.open).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('the models the writer switched on are offered too', async () => {
    const { ai } = saved()
    await vi.waitFor(() => expect(ai.keyed.anthropic).toBe(true))
    ai.setModelOn('anthropic', 'claude-their-own', true)
    await ai.discover(['anthropic'])
    expect(ai.choices.map((c) => c.ref.modelId)).toContain('claude-their-own')
  })

  it('asks the provider once the keychain opens', async () => {
    const { ai, fetch } = saved()
    await vi.waitFor(() => expect(ai.keyed.anthropic).toBe(true))
    await ai.discover(['anthropic'])
    expect(fetch).not.toHaveBeenCalled()
    const opened = requestSecretAccess()
    await answerNext(true)
    expect(await opened).toBe('ok')
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
  })
})

describe('a model on this computer and the locked keychain', () => {
  const local = { route: 'local', provider: 'ollama', modelId: 'gemma' } as const
  const locked = () => {
    const fetch = vi.fn(async () => new Response('{"models":[{"name":"gemma"}]}', { status: 200 }))
    const m = macSecrets({ anthropic: 'sk-ant-1234567890' })
    const base = Object.assign(new MemoryBackend({}), {
      secrets: withSecretGate(m.inner),
      fetch,
    })
    return { ai: app(base)(() => useAiStore()), m }
  }

  it('runs without asking for the keychain', async () => {
    const { ai, m } = locked()
    await vi.waitFor(() => expect(ai.keyed.anthropic).toBe(true))
    expect(await ai.handle('chat', local)).not.toBeNull()
    expect(secretGate.open).toBe(false)
    expect(ai.locked).toBe(false)
    expect(m.calls).not.toContain('get ollama ask')
  })

  it('does not read a key for a server on this computer', async () => {
    const { ai, m } = locked()
    await ai.discover(['ollama'])
    expect(m.calls.filter((c) => c.startsWith('get ollama'))).toEqual([])
  })

  it('a task set to a model with a key waits quietly when asked not to bother the writer', async () => {
    const { ai } = locked()
    await vi.waitFor(() => expect(ai.keyed.anthropic).toBe(true))
    const byKey = { route: 'key', provider: 'anthropic', modelId: 'claude-sonnet-5-5' } as const
    expect(await ai.handle('chat-edits', byKey, undefined, undefined, { quiet: true })).toBeNull()
    expect(secretGate.open).toBe(false)
    expect(ai.locked).toBe(false)
  })
})
