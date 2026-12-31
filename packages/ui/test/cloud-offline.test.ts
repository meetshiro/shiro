import { textsOf, Vault, Y } from '@shiro/core'
import { beforeEach, describe, expect, it } from 'vitest'
import { Cloud, type CloudOptions, type SyncProvider } from '../src/cloud/cloud'
import {
  changedCounts,
  MemoryFileCache,
  MirrorBuffer,
  noteChanged,
  pingCloud,
  type NetworkState,
  type UnsentMirror,
} from '../src/cloud/offline'
import { memorySecrets, server } from './cloud-server'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const about = { title: 'Low Water', type: 'novel', language: 'en' } as const

/**
 * The test server's connection, telling the app what a real one does: it holds nothing unsent,
 * and says so after each change the writer makes.
 */
function telling(s: ReturnType<typeof server>): CloudOptions['provider'] {
  return (o) => {
    const shared = s.docs.get(o.name) ?? new Y.Doc()
    s.docs.set(o.name, shared)
    Y.applyUpdate(shared, Y.encodeStateAsUpdate(o.document), 'device')
    Y.applyUpdate(o.document, Y.encodeStateAsUpdate(shared), 'server')
    const heard: Record<string, ((e: unknown) => void)[]> = {}
    const up = (u: Uint8Array, origin: unknown, _d: unknown, tr: Y.Transaction) => {
      if (origin === 'server') return
      Y.applyUpdate(shared, u, 'device')
      if (tr.local) queueMicrotask(() => heard.unsyncedChanges?.forEach((cb) => cb({ number: 0 })))
    }
    const down = (u: Uint8Array, origin: unknown) =>
      origin !== 'device' && Y.applyUpdate(o.document, u, 'server')
    o.document.on('update', up)
    shared.on('update', down)
    return {
      on: (event, cb) => void (heard[event] ??= []).push(cb),
      unsyncedChanges: 0,
      isSynced: true,
      flushPendingUpdates: () => undefined,
      destroy: () => {
        o.document.off('update', up)
        shared.off('update', down)
      },
    } satisfies SyncProvider
  }
}

function memoryMirror(): UnsentMirror & { docs: Map<string, Uint8Array[]> } {
  const docs = new Map<string, Uint8Array[]>()
  return {
    docs,
    append: async (doc, u) => void docs.set(doc, [...(docs.get(doc) ?? []), u]),
    read: async (doc) => docs.get(doc) ?? [],
    clear: async (doc) => void docs.delete(doc),
  }
}

describe('a cloud book offline', () => {
  beforeEach(() => localStorage.clear())

  it('records the books on this device, what waits to be sent and when it last was', async () => {
    const s = server()
    const make = () =>
      new Cloud({
        device: 'Test',
        fetch: s.fetch,
        persist: false,
        secrets: memorySecrets(),
        provider: telling(s),
      })
    const cloud = make()
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create(about)
    expect(cloud.onDevice(id)).toBe(false)
    const v = await Vault.create(await cloud.fs(id), about)
    expect(cloud.onDevice(id)).toBe(true)

    // Offline: the scene waits, named, from when it was written.
    cloud.setOfflineMode(true)
    const sc = await v.createScene(v.manuscript.id, 'Arrival')
    await v.saveScene(sc.id, 'Written on the ferry.')
    const book = cloud.deviceBook(id)!
    expect(book.waiting).toBeTypeOf('number')
    expect(book.changed).toContain(sc.path)
    expect(changedCounts(book.changed).scenes).toBeGreaterThan(0)
    expect(cloud.anyWaiting()).toBe(true)

    // A restart keeps that record.
    await wait(450)
    const again = make()
    again.setOfflineMode(false)
    await again.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    expect(again.deviceBook(id)?.waiting).toBe(book.waiting)

    // Back online: sent, and the record says when.
    cloud.setOfflineMode(false)
    expect(textsOf(s.docs.get(id)!).get(sc.path)?.toString()).toContain('ferry')
    await cloud.sendWaiting(1000)
    await wait(2700)
    const after = cloud.deviceBook(id)!
    expect(after.waiting).toBeUndefined()
    expect(after.changed).toBeUndefined()
    expect(after.sent).toBeGreaterThan(book.waiting!)
  }, 15_000)

  it('keeps unsent changes in the shell’s mirror and brings them back if the copy lost them', async () => {
    const s = server()
    const mirror = memoryMirror()
    const make = () =>
      new Cloud({
        device: 'Test',
        fetch: s.fetch,
        persist: false,
        secrets: memorySecrets(),
        provider: telling(s),
        mirror,
      })
    const one = make()
    await one.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await one.create(about)
    const v = await Vault.create(await one.fs(id), about)
    const sc = await v.createScene(v.manuscript.id, 'Arrival')
    await v.saveScene(sc.id, 'Sent.')
    // Written with no connection, then the webview's storage is gone (no device copy here).
    one.setOfflineMode(true)
    await v.saveScene(sc.id, 'Sent. Only on this phone.')
    await one.sendWaiting()
    const me = one.state.account!.id
    expect(mirror.docs.get(`${me}.${id}`)?.length).toBeGreaterThan(0)
    expect(textsOf(s.docs.get(id)!).get(sc.path)?.toString()).not.toContain('Only on this phone')

    const two = make()
    two.setOfflineMode(false)
    await two.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const back = await Vault.open(await two.fs(id))
    expect((await back.readScene(sc.id)).body).toContain('Only on this phone')
    // It reached Shiro Cloud from there.
    expect(textsOf(s.docs.get(id)!).get(sc.path)?.toString()).toContain('Only on this phone')
  })

  it('downloads a book never opened here, with its files, and takes it off again', async () => {
    const s = server()
    const caches = new Map<string, MemoryFileCache>()
    const files = (scope: string) => {
      if (!caches.has(scope)) caches.set(scope, new MemoryFileCache())
      return caches.get(scope)!
    }
    const make = () =>
      new Cloud({
        device: 'Test',
        fetch: s.fetch,
        persist: false,
        secrets: memorySecrets(),
        provider: telling(s),
        files,
      })
    const one = make()
    await one.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await one.create(about)
    const fs = await one.fs(id)
    await Vault.create(fs, about)
    await fs.writeBytes('Notes/map.png', new Uint8Array([137, 80, 78, 71, 1]))
    await one.flush(id)

    const two = make()
    await two.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await two.projects()
    expect(two.onDevice(id)).toBe(false)
    await two.keepOffline(id, true)
    expect(two.onDevice(id)).toBe(true)
    expect(two.deviceBook(id)).toMatchObject({ kept: true })
    expect(two.deviceBook(id)!.bytes).toBeGreaterThan(0)
    const me = two.state.account!.id
    expect((await files(`${me}-${id}`).size()).files).toBe(1)

    // On a metered network, Wi-Fi only: files wait.
    await two.keepOffline(id, false)
    expect(await two.removeCopy(id)).toBe('done')
    expect(two.onDevice(id)).toBe(false)
    expect((await files(`${me}-${id}`).size()).files).toBe(0)
  })

  it('never takes off a copy that holds changes Shiro Cloud does not have', async () => {
    const s = server()
    const cloud = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: telling(s),
    })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create(about)
    const v = await Vault.create(await cloud.fs(id), about)
    cloud.setOfflineMode(true)
    await v.saveScene((await v.createScene(v.manuscript.id, 'One')).id, 'Unsent.')
    expect(await cloud.removeCopy(id)).toBe('waiting')
    expect(cloud.onDevice(id)).toBe(true)
  })

  it('follows the shell’s network watch, and counts a network that leads nowhere as offline', async () => {
    const s = server()
    let answers = false
    const fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).endsWith('/v1/health')) {
        // What WebKit says when the request goes nowhere, or the browser won't let it be read.
        if (!answers) throw new TypeError('Load failed')
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'content-type': 'application/json' },
        })
      }
      return s.fetch(url, init)
    }) as typeof globalThis.fetch
    let say: (n: NetworkState) => void = () => {}
    const cloud = new Cloud({
      device: 'Test',
      fetch,
      persist: false,
      secrets: memorySecrets(),
      provider: telling(s),
      checkReach: true,
      network: { watch: (heard) => ((say = heard), () => {}) },
    })
    say({ online: true, metered: true })
    expect(cloud.state.metered).toBe(true)
    expect(cloud.filesNow).toBe(false)
    cloud.setFilesOver('always')
    expect(cloud.filesNow).toBe(true)
    cloud.setFilesOver('wifi')

    expect(await cloud.verifyReach()).toBe(false)
    expect(cloud.state.reach).toBe('away')
    expect(cloud.state.online).toBe(false)
    answers = true
    expect(await cloud.verifyReach()).toBe(true)
    expect(cloud.state.reach).toBe('online')
    expect(cloud.state.online).toBe(true)

    say({ online: false, metered: false })
    expect(cloud.state.reach).toBe('offline')
    expect(cloud.state.online).toBe(false)
  })
})

describe('offline helpers', () => {
  it('names each changed text once, newest last', () => {
    expect(noteChanged(['a', 'b'], ['a', 'c'])).toEqual(['b', 'a', 'c'])
    expect(changedCounts(['Manuscript/1.md', 'Notes/x.md', '.shiro/stats/days.json'])).toEqual({
      scenes: 1,
      other: 1,
    })
  })

  it('takes any answer Shiro Cloud lets through for a sign of it', async () => {
    const asked: string[] = []
    const answer = (body: string, status = 200) =>
      (async (u: string) => {
        asked.push(u)
        return new Response(body, { status })
      }) as unknown as typeof fetch
    expect(await pingCloud('https://api/', answer('{"ok":true}'))).toBe(true)
    // Under /v1, where the API's CORS lets a webview read the answer.
    expect(asked[0]).toBe('https://api/v1/health')
    // A server without /v1/health yet still answered.
    expect(await pingCloud('https://api', answer('{"error":"sign in"}', 401))).toBe(true)
    expect(await pingCloud('https://api', answer('', 404))).toBe(true)
    expect(await pingCloud('https://api', answer('', 429))).toBe(true)
    expect(await pingCloud('https://api', answer('', 502))).toBe(false)
    const fail = (async () => {
      throw new TypeError('Load failed')
    }) as unknown as typeof fetch
    expect(await pingCloud('https://api', fail)).toBe(false)
  })

  it('merges a document’s updates for the mirror and forgets them once sent', async () => {
    const docs = new Map<string, Uint8Array[]>()
    const mirror: UnsentMirror = {
      append: async (d, u) => void docs.set(d, [...(docs.get(d) ?? []), u]),
      read: async (d) => docs.get(d) ?? [],
      clear: async (d) => void docs.delete(d),
    }
    const buf = new MirrorBuffer(mirror, (u) => Y.mergeUpdates(u), 10_000)
    const doc = new Y.Doc()
    doc.on('update', (u: Uint8Array) => buf.add('a', u))
    doc.getText('t').insert(0, 'one ')
    doc.getText('t').insert(4, 'two')
    await buf.flush()
    expect(docs.get('a')).toHaveLength(1)
    const copy = new Y.Doc()
    for (const u of await buf.read('a')) Y.applyUpdate(copy, u)
    expect(copy.getText('t').toString()).toBe('one two')
    await buf.clear('a')
    expect(await buf.read('a')).toEqual([])
  })
})
