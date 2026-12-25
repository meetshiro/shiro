import { clientTag, setClientTag, type Y } from '@shiro/core'
import { cloudHeaders } from '@shiro/ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  Cloud,
  RECONNECT_GRACE_MS,
  RETRY_MAX_MS,
  RETRY_MIN_MS,
  retryDelay,
  type SyncProvider,
} from '../src/cloud/cloud'
import { memorySecrets, server } from './cloud-server'

/** A sync connection the test drives: in or out of sync, and what Shiro Cloud says on it. */
function connection(base: SyncProvider) {
  const heard = new Map<string, ((e: unknown) => void)[]>()
  const c = {
    ...base,
    isSynced: true,
    destroyed: false,
    on(event: string, cb: (e: unknown) => void) {
      heard.set(event, [...(heard.get(event) ?? []), cb])
    },
    say(event: string, e?: unknown) {
      for (const cb of heard.get(event) ?? []) cb(e)
    },
    destroy() {
      c.destroyed = true
    },
  }
  return c
}

async function signedIn(o: { reconnectGraceMs?: number } = {}) {
  const s = server()
  const headers: (string | null)[] = []
  const urls: string[] = []
  const made: ReturnType<typeof connection>[] = []
  const docs: Y.Doc[] = []
  const cloud = new Cloud({
    device: 'Test',
    fetch: ((url: string, init?: RequestInit) => {
      headers.push(new Headers(init?.headers).get('x-shiro-client'))
      return s.fetch(url, init)
    }) as typeof fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: (p) => {
      urls.push(p.url)
      docs.push(p.document)
      const c = connection(s.provider(p))
      made.push(c)
      return c as unknown as SyncProvider
    },
    ...o,
  })
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  return { s, cloud, headers, urls, made, docs }
}

describe('which app Shiro Cloud is talking to', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    setClientTag('', '')
    vi.useRealTimers()
  })

  it('names itself on every call, on the sync address and on hosted AI calls', async () => {
    expect(setClientTag('web', '20261110.0912', '3f9c2a1')).toBe('web/20261110.0912+3f9c2a1')
    const { cloud, headers, urls } = await signedIn()
    await cloud.projects()
    expect(headers.length).toBeGreaterThan(2)
    expect(new Set(headers)).toEqual(new Set(['web/20261110.0912+3f9c2a1']))
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    expect(urls[0]).toMatch(/\?client=web%2F20261110\.0912%2B3f9c2a1&knows=carnet$/)
    expect(cloudHeaders('chat', false)).toMatchObject({
      'x-shiro-task': 'chat',
      'x-shiro-client': 'web/20261110.0912+3f9c2a1',
    })
  })

  it('says nothing rather than something Shiro Cloud would not read', async () => {
    expect(setClientTag('Mac OS', '1.2.0')).toBeNull()
    expect(setClientTag('mac', 'dev')).toBeNull()
    expect(clientTag()).toBeNull()
    const { headers, urls, cloud } = await signedIn()
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    expect(new Set(headers)).toEqual(new Set([null]))
    // No name; what it knows still goes, so Shiro Cloud serves it Carnets.
    expect(urls[0]).toMatch(/\?knows=carnet$/)
    expect(urls[0]).not.toContain('client=')
    expect(cloudHeaders('chat', false)).not.toHaveProperty('x-shiro-client')
    // A build name that does not fit is left off; the version still goes.
    expect(setClientTag('mac', '1.2.0', 'dirty tree')).toBe('mac/1.2.0')
  })

  it('signs out when sync refuses a session that has ended, and lets its connections go', async () => {
    const { s, cloud, made } = await signedIn()
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    const calls = () => s.calls.filter((c) => c.endsWith('/me')).length

    // Refused while the session is good (a book shared no more): the app stays signed in.
    const before = calls()
    made[0]!.say('authenticationFailed', { reason: 'permission-denied' })
    await vi.waitFor(() => expect(calls()).toBe(before + 1))
    await new Promise((r) => setTimeout(r))
    expect(cloud.signedIn).toBe(true)
    expect(made[0]!.destroyed).toBe(false)

    // The session ended elsewhere: one check, then signed out, with nothing left reconnecting.
    s.signIn.revoked = true
    for (let i = 0; i < 4; i++)
      made[0]!.say('authenticationFailed', { reason: 'permission-denied' })
    await vi.waitFor(() => expect(cloud.signedIn).toBe(false))
    expect(made.every((c) => c.destroyed)).toBe(true)
    expect(cloud.token).toBeNull()
    expect(calls()).toBe(before + 2)
  })

  it('does not show a connection that drops and is back within three seconds', async () => {
    const { cloud, made } = await signedIn()
    const id = await cloud.create({ title: 'Low Water', type: 'novel', language: 'en' })
    await cloud.fs(id)
    const conn = made[0]!
    expect(cloud.state.sync?.status).toBe('synced')
    vi.useFakeTimers()

    // A deploy of Shiro Cloud: the socket closes, and the book is back a second later.
    conn.isSynced = false
    conn.say('status')
    expect(cloud.state.sync?.status).toBe('synced')
    vi.advanceTimersByTime(1000)
    expect(cloud.state.sync?.status).toBe('synced')
    conn.isSynced = true
    conn.say('synced')
    vi.advanceTimersByTime(RECONNECT_GRACE_MS + 100)
    expect(cloud.state.sync?.status).toBe('synced')

    // A real outage is shown once the three seconds are up, and cleared when it ends.
    conn.isSynced = false
    conn.say('status')
    vi.advanceTimersByTime(RECONNECT_GRACE_MS - 100)
    expect(cloud.state.sync?.status).toBe('synced')
    vi.advanceTimersByTime(200)
    expect(cloud.state.sync?.status).toBe('connecting')
    conn.isSynced = true
    conn.say('synced')
    expect(cloud.state.sync?.status).toBe('synced')
  })

  it('waits its own random time before reconnecting, never under the socket’s minimum', () => {
    expect(retryDelay(() => 0)).toBe(RETRY_MIN_MS)
    expect(retryDelay(() => 1)).toBe(RETRY_MAX_MS)
    const some = Array.from({ length: 200 }, () => retryDelay())
    expect(Math.min(...some)).toBeGreaterThanOrEqual(RETRY_MIN_MS)
    expect(Math.max(...some)).toBeLessThanOrEqual(RETRY_MAX_MS)
    expect(new Set(some).size).toBeGreaterThan(50)
  })
})
