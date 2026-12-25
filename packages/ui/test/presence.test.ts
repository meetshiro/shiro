import { Y, type Account, type CloudProject } from '@shiro/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Cloud, type SyncProvider } from '../src/cloud/cloud'
import {
  AGENTS_USER,
  agentsFrom,
  parseShared,
  peerColour,
  peersFrom,
  PresenceSender,
  type AwarenessLike,
} from '../src/cloud/presence'

/** Devices sharing awareness states, as the sync server relays them. */
function hub() {
  const states = new Map<number, Record<string, unknown>>()
  const listeners = new Set<() => void>()
  const sent: Record<string, unknown>[] = []
  let next = 1
  const device = (): AwarenessLike => {
    const id = next++
    return {
      clientID: id,
      getStates: () => states,
      getLocalState: () => states.get(id) ?? null,
      setLocalState(s) {
        if (s) {
          states.set(id, s)
          sent.push(s)
        } else states.delete(id)
        listeners.forEach((f) => f())
      },
      on: (_e, cb) => listeners.add(cb),
      off: (_e, cb) => listeners.delete(cb),
    }
  }
  return { device, states, sent }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('presence', () => {
  it('reads only what Shiro shares, and nothing it does not', () => {
    expect(parseShared({ v: 1, u: 'u2', scene: 's1', block: 3, typing: true })).toEqual({
      user: 'u2',
      scene: 's1',
      block: 3,
      typing: true,
      cursor: null,
    })
    expect(parseShared({ v: 1, u: 'u2' })).toEqual({
      user: 'u2',
      scene: null,
      block: null,
      typing: false,
      cursor: null,
    })
    for (const bad of [null, {}, { u: 'u2' }, { v: 2, u: 'u2' }, { v: 1, u: '' }, { v: 1, u: 7 }])
      expect(parseShared(bad)).toBeNull()
    // A scene not saved yet is named by its path.
    expect(parseShared({ v: 1, u: 'u2', scene: 'Manuscript/Un/Arrivée.md' })?.scene).toBe(
      'Manuscript/Un/Arrivée.md',
    )
    // A place Shiro would not send is dropped, the writer kept.
    expect(parseShared({ v: 1, u: 'u2', scene: 'a\u0000b', block: -1, typing: true })).toEqual({
      user: 'u2',
      scene: null,
      block: null,
      typing: false,
      cursor: null,
    })
    // A cursor: relative positions as base64, nothing else, and only in a scene.
    const c = { a: 'AeOy7wYDAA==', h: 'AeOy7wYIAA==' }
    expect(parseShared({ v: 1, u: 'u2', scene: 's1', block: 0, c })?.cursor).toEqual(c)
    expect(parseShared({ v: 1, u: 'u2', scene: 's1', c: { a: c.a } })?.cursor).toEqual({ a: c.a })
    expect(parseShared({ v: 1, u: 'u2', c })?.cursor).toBeNull()
    for (const bad of [{ a: '<script>' }, { a: 'x'.repeat(500) }, 'AeOy', { h: c.h }])
      expect(parseShared({ v: 1, u: 'u2', scene: 's1', c: bad })?.cursor).toBeNull()
    expect(parseShared({ v: 1, u: 'u2', scene: 's1', block: 1.5 })?.block).toBeNull()
  })

  it('lists each other writer once, the device they are typing on first, never the writer', () => {
    const states = new Map<number, unknown>([
      [1, { v: 1, u: 'me', scene: 's1' }],
      [2, { v: 1, u: 'marc' }],
      [3, { v: 1, u: 'ines', scene: 's1', block: 0 }],
      [4, { v: 1, u: 'ines', scene: 's2', block: 4, typing: true }],
      [5, { v: 1, u: 'marc', scene: 's3' }],
      [6, {}],
    ])
    expect(peersFrom(states, 'me')).toEqual([
      { user: 'ines', scene: 's2', block: 4, typing: true, cursor: null },
      { user: 'marc', scene: 's3', block: null, typing: false, cursor: null },
    ])
  })

  it('lists the writer’s own other devices on their own, first, never this one', () => {
    const states = new Map<number, unknown>([
      [1, { v: 1, u: 'me', scene: 's1', d: 'a:mac' }],
      [7, { v: 1, u: 'me', scene: 's1', block: 2, typing: true, d: 'w:ipad' }],
      [3, { v: 1, u: 'ines', scene: 's2' }],
      [5, { v: 1, u: 'me', d: 'x:toaster' }],
    ])
    expect(peersFrom(states, 'me', 1)).toEqual([
      { user: 'me', scene: null, block: null, typing: false, cursor: null, self: { client: 5 } },
      {
        user: 'me',
        scene: 's1',
        block: 2,
        typing: true,
        cursor: null,
        device: { app: 'web', on: 'ipad' },
        self: { client: 7 },
      },
      { user: 'ines', scene: 's2', block: null, typing: false, cursor: null },
    ])
    // Without this device's client id, the writer's devices are left out, as before.
    expect(peersFrom(states, 'me').map((p) => p.user)).toEqual(['ines'])
  })

  it('shares being away and a reply being typed, and reads them back', () => {
    vi.useFakeTimers()
    const h = hub()
    const s = new PresenceSender(h.device(), 'me')
    s.move({ scene: 's1', block: 0, cursor: { a: 'AeOy7wYDAA==' } })
    s.away(1_700_000_000_000)
    // Away: the time, and no cursor.
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 0, aw: 1_700_000_000_000 })
    s.away(null)
    expect(h.sent.at(-1)).toEqual({
      v: 1,
      u: 'me',
      scene: 's1',
      block: 0,
      c: { a: 'AeOy7wYDAA==' },
    })
    s.replying('c-42')
    expect(h.sent.at(-1)?.cr).toBe('c-42')
    // It stops showing a few seconds after the last key.
    vi.advanceTimersByTime(5000)
    expect(h.sent.at(-1)?.cr).toBeUndefined()
    s.destroy()
    expect(parseShared({ v: 1, u: 'u2', aw: 1_700_000_000_000, cr: 'c-42' })).toMatchObject({
      away: 1_700_000_000_000,
      replying: 'c-42',
    })
    expect(parseShared({ v: 1, u: 'u2', aw: -3, cr: 7 })).not.toHaveProperty('away')
  })

  it('shares the World page outside Write, and reads it back', () => {
    const h = hub()
    const s = new PresenceSender(h.device(), 'me')
    s.world('entry:e-1')
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', wp: 'entry:e-1' })
    // Back in a scene: the scene is where they are.
    s.move({ scene: 's1', block: 0 })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 0 })
    s.move({ scene: null, block: null })
    s.world(null)
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me' })
    s.world('nowhere:x')
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me' })
    s.destroy()
    expect(parseShared({ v: 1, u: 'u2', wp: 'view:map' })?.world).toBe('view:map')
    expect(parseShared({ v: 1, u: 'u2', wp: 'home' })?.world).toBe('home')
    expect(parseShared({ v: 1, u: 'u2', wp: 'rm -rf' })).not.toHaveProperty('world')
    expect(parseShared({ v: 1, u: 'u2', scene: 's1', wp: 'home' })).not.toHaveProperty('world')
  })

  it('shares the lens of the book on screen, so Shiro Cloud can tell the writer’s agents', () => {
    const h = hub()
    const s = new PresenceSender(h.device(), 'me')
    s.lens('board')
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', l: 'board' })
    s.move({ scene: 's1', block: 2 })
    s.lens('write')
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 2, l: 'write' })
    // Another book on screen: this one is only kept open behind it.
    s.move({ scene: null, block: null })
    s.lens(null)
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me' })
    const n = h.sent.length
    s.lens('../etc')
    expect(h.sent).toHaveLength(n)
    s.destroy()
  })

  it('marks the devices that follow this one, by the writer or by this device', () => {
    const h = hub()
    const s = new PresenceSender(h.device(), 'ines')
    s.follow('me')
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'ines', fo: 'me' })
    s.destroy()
    const states = new Map<number, unknown>([
      [1, { v: 1, u: 'me', scene: 's1' }],
      [2, { v: 1, u: 'ines', scene: 's1', fo: 'me' }],
      [3, { v: 1, u: 'me', scene: 's1', fo: 'me#1' }],
      [4, { v: 1, u: 'me', scene: 's1', fo: 'me#9' }],
      [5, { v: 1, u: 'zoe', scene: 's1', fo: 'ines' }],
    ])
    const marked = peersFrom(states, 'me', 1).map((p) => [p.self?.client ?? p.user, !!p.followsMe])
    expect(marked).toEqual([
      [3, true],
      [4, false],
      ['ines', true],
      ['zoe', false],
    ])
  })

  it('says what the device is when it is given one', () => {
    const h = hub()
    const s = new PresenceSender(h.device(), 'me', {}, { app: 'desktop', on: 'mac' })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', d: 'a:mac' })
    s.destroy()
  })

  it('sends a new scene at once, moves and typing at most once a second', () => {
    vi.useFakeTimers()
    const h = hub()
    const s = new PresenceSender(h.device(), 'me')
    expect(h.sent).toEqual([{ v: 1, u: 'me' }])

    s.move({ scene: 's1', block: 0 })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 0 })
    // The caret runs down the scene: one update after a second, with where it stopped.
    for (let b = 1; b <= 20; b++) s.move({ scene: 's1', block: b })
    s.typed()
    expect(h.sent).toHaveLength(2)
    vi.advanceTimersByTime(1000)
    expect(h.sent).toHaveLength(3)
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 20, typing: true })
    // Typing on sends nothing new; it stops showing three seconds after the last key.
    for (let i = 0; i < 10; i++) {
      s.typed()
      vi.advanceTimersByTime(200)
    }
    expect(h.sent).toHaveLength(3)
    vi.advanceTimersByTime(3000)
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's1', block: 20 })
    // Another scene goes at once and is not typing yet; leaving keeps only the writer.
    s.typed()
    s.move({ scene: 's2', block: 1 })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', scene: 's2', block: 1 })
    s.move({ scene: null, block: null })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me' })
    const n = h.sent.length
    s.move({ scene: null, block: null })
    vi.advanceTimersByTime(5000)
    expect(h.sent).toHaveLength(n)
    s.destroy()
  })

  it('shares a sprint: at once when it starts or ends, its words at most once a second', () => {
    vi.useFakeTimers()
    const h = hub()
    const s = new PresenceSender(h.device(), 'me')
    s.sprint({ endsAt: 1_800_000, minutes: 25, words: 0 })
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me', sp: { e: 1_800_000, m: 25, w: 0 } })
    for (let w = 1; w <= 30; w++) s.sprint({ endsAt: 1_800_000, minutes: 25, words: w })
    const n = h.sent.length
    vi.advanceTimersByTime(1000)
    expect(h.sent).toHaveLength(n + 1)
    expect(h.sent.at(-1)).toMatchObject({ sp: { w: 30 } })
    s.sprint(null)
    expect(h.sent.at(-1)).toEqual({ v: 1, u: 'me' })
    // Read back by the others; anything Shiro would not send is no sprint.
    expect(parseShared({ v: 1, u: 'u2', sp: { e: 1_800_000, m: 25, w: 40 } })?.sprint).toEqual({
      endsAt: 1_800_000,
      minutes: 25,
      words: 40,
    })
    for (const bad of [{ e: -1, m: 25, w: 0 }, { e: 1, m: 0, w: 0 }, { e: 1, m: 25, w: 1.5 }, 'x'])
      expect(parseShared({ v: 1, u: 'u2', sp: bad })?.sprint).toBeUndefined()
    s.destroy()
  })

  it('gives each member the same colour on every device', () => {
    expect([0, 1, 4, 5, 6].map(peerColour)).toEqual([
      'var(--peer-1)',
      'var(--peer-2)',
      'var(--peer-5)',
      'var(--peer-1)',
      'var(--peer-2)',
    ])
  })
})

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

describe('presence in a cloud project', () => {
  it('shares the place of the project open on this device, and lists who else is in it', async () => {
    const h = hub()
    const docs = new Map<string, Y.Doc>()
    const projects: CloudProject[] = []
    const json = (v: unknown) =>
      new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
    let polls = 0
    const fetch = (async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname.replace('/v1', '')
      if (path === '/auth/sign-in') return json({ request: 'r1', code: '1', expiresAt: '' })
      if (path === '/auth/sign-in/poll')
        return json(
          ++polls < 2 ? { state: 'waiting' } : { state: 'done', token: 't', account: ACCOUNT },
        )
      if (path === '/projects' && init?.method === 'POST') {
        const p = {
          id: `c${projects.length + 1}`,
          words: 0,
          size: 0,
          updatedAt: '',
          ...JSON.parse(String(init.body)),
        }
        projects.push(p)
        return json(p)
      }
      return json(projects)
    }) as typeof globalThis.fetch
    const devices: AwarenessLike[] = []
    const provider = (o: { name: string; document: Y.Doc }): SyncProvider => {
      const shared = docs.get(o.name) ?? new Y.Doc()
      docs.set(o.name, shared)
      Y.applyUpdate(o.document, Y.encodeStateAsUpdate(shared))
      o.document.on('update', (u: Uint8Array) => Y.applyUpdate(shared, u))
      // The private document has its own awareness, never the project's.
      const awareness = o.name.includes('/private/') ? hub().device() : h.device()
      devices.push(awareness)
      return {
        on: () => undefined,
        unsyncedChanges: 0,
        isSynced: true,
        awareness,
        destroy: () => {},
      }
    }
    const cloud = new Cloud({ device: 'Test', fetch, provider, persist: false })
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    const id = await cloud.create({ title: 'The lighthouse', type: 'novel', language: 'en' })
    // Opening a new, empty project waits for its files; a first file stands in for them.
    docs.set(id, new Y.Doc())
    docs.get(id)!.getMap('files').set('shiro.json', new Y.Text('{}'))
    await cloud.fs(id)

    // Marc's device, in the same project.
    const marc = h.device()
    marc.setLocalState({ v: 1, u: 'marc', scene: 's2', block: 3 })
    expect(cloud.state.peers).toEqual([
      { user: 'marc', scene: 's2', block: 3, typing: false, cursor: null },
    ])

    // This device says what it is: the web, here.
    const d = h.states.get(devices[0]!.clientID)?.d
    expect(d).toMatch(/^w:[a-z]+$/)
    cloud.here(id, { scene: 's1', block: 0 })
    expect(h.states.get(devices[0]!.clientID)).toEqual({ v: 1, u: 'u1', scene: 's1', block: 0, d })
    // With live editing, the cursor too, with the paragraph for older builds; never once hidden.
    const c = { a: 'AeOy7wYDAA==' }
    cloud.here(id, { scene: 's1', block: 0, cursor: c })
    await new Promise((r) => setTimeout(r, 300))
    expect(h.states.get(devices[0]!.clientID)).toEqual({
      v: 1,
      u: 'u1',
      scene: 's1',
      block: 0,
      c,
      d,
    })
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(h.states.get(devices[0]!.clientID)).toEqual({ v: 1, u: 'u1', scene: 's1', block: 0, d })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(h.states.get(devices[0]!.clientID)?.c).toEqual(c)
    cloud.here(id, null)
    expect(h.states.get(devices[0]!.clientID)).toEqual({ v: 1, u: 'u1', d })

    // The writer's own iPad, in the same project: listed first, as their own device.
    const ipad = h.device()
    ipad.setLocalState({ v: 1, u: 'u1', scene: 's2', d: 'w:ipad' })
    expect(cloud.state.peers[0]).toMatchObject({
      user: 'u1',
      scene: 's2',
      device: { app: 'web', on: 'ipad' },
      self: { client: ipad.clientID },
    })
    expect(cloud.state.peers).toHaveLength(2)
    ipad.setLocalState(null)

    // Offline mode drops the connection and the list with it.
    cloud.setOfflineMode(true)
    expect(cloud.state.peers).toEqual([])
    marc.setLocalState({ v: 1, u: 'marc', scene: 's1' })
    expect(cloud.state.peers).toEqual([])
  })
})

describe('outside agents in the book', () => {
  const server = {
    v: 1,
    u: AGENTS_USER,
    ag: [{ k: 'claude-ai', n: 'Claude', s: 'scene-2', at: 5 }],
    pl: {
      i: 'p1',
      k: 'claude-ai',
      ms: 2400,
      e: { scene: 'scene-2', kind: 'replace', old: 'She did not turn.', text: 'She didn’t turn.' },
    },
  }
  it('reads the agents Shiro Cloud says are at work, and the edit about to land', () => {
    const got = agentsFrom(new Map<number, unknown>([[7, server]]))
    expect(got?.client).toBe(7)
    expect(got?.agents).toEqual([
      { key: 'claude-ai', name: 'Claude', scene: 'scene-2', doing: null, at: 5, place: null },
    ])
    expect(got?.play).toMatchObject({
      id: 'p1',
      name: 'Claude',
      ms: 2400,
      scene: 'scene-2',
      kind: 'replace',
      old: 'She did not turn.',
    })
  })
  it('reads what each agent is doing, and nothing it does not know', () => {
    const doing = (d: unknown) =>
      agentsFrom(new Map<number, unknown>([[7, { ...server, ag: [{ ...server.ag[0], d }] }]]))
        ?.agents[0]?.doing
    expect(doing('read')).toBe('read')
    expect(doing('change')).toBe('change')
    expect(doing('alternative')).toBe('alternative')
    expect(doing('export')).toBe('export')
    expect(doing('delete')).toBeNull()
  })
  it('reads where each agent works, and nothing malformed', () => {
    const place = (w: unknown) =>
      agentsFrom(new Map<number, unknown>([[7, { ...server, ag: [{ ...server.ag[0], w }] }]]))
        ?.agents[0]?.place
    expect(place({ k: 'entry', r: ' Salt flats ' })).toEqual({ kind: 'entry', ref: 'Salt flats' })
    expect(place({ k: 'scene', r: 's1', p: 'details' })).toEqual({
      kind: 'scene',
      ref: 's1',
      part: 'details',
    })
    expect(place({ k: 'scene', r: 's1', p: 'nope' })).toEqual({ kind: 'scene', ref: 's1' })
    // A page of a chapter: the scene it starts at, by its number.
    expect(place({ k: 'chapter', r: 'Chapter 2', p: 'text', f: 6 })).toEqual({
      kind: 'chapter',
      ref: 'Chapter 2',
      part: 'text',
      from: 6,
    })
    for (const f of [1, 0, 2.5, '6', 20_000])
      expect(place({ k: 'chapter', r: 'c2', f })).toEqual({ kind: 'chapter', ref: 'c2' })
    expect(place({ k: 'folder', r: 's1' })).toBeNull()
    expect(place({ k: 'scene', r: '' })).toBeNull()
    expect(place({ k: 'scene', r: 'x'.repeat(300) })).toBeNull()
    expect(place('scene')).toBeNull()
    expect(place(undefined)).toBeNull()
  })
  it('reads a long scene’s play and a take being made, never a take as text to write', () => {
    const long = 'She counted the berths again. '.repeat(1500)
    const big = {
      ...server,
      pl: {
        ...server.pl,
        ms: 18_000,
        e: { scene: 'scene-2', kind: 'insert', full: true, text: long },
      },
    }
    expect(agentsFrom(new Map<number, unknown>([[7, big]]))?.play).toMatchObject({
      ms: 18_000,
      full: true,
    })
    const take = {
      ...server,
      pl: { ...server.pl, e: { scene: 'scene-2', kind: 'take', take: 'Colder', text: 'Ice.' } },
    }
    expect(agentsFrom(new Map<number, unknown>([[7, take]]))?.play).toMatchObject({
      kind: 'insert',
      full: true,
      take: 'Colder',
      text: 'Ice.',
    })
    const nameless = { ...take, pl: { ...take.pl, e: { ...take.pl.e, take: undefined } } }
    expect(agentsFrom(new Map<number, unknown>([[7, nameless]]))?.play).toBeNull()
  })
  it('never shows the server as a writer, and drops a play from no known agent', () => {
    expect(peersFrom(new Map<number, unknown>([[7, server]]), 'me')).toEqual([])
    const stray = { ...server, pl: { ...server.pl, k: 'someone' } }
    expect(agentsFrom(new Map<number, unknown>([[7, stray]]))?.play).toBeNull()
    expect(agentsFrom(new Map<number, unknown>([[7, { ...server, ag: [] }]]))).toBeNull()
  })
})

describe('an outside agent’s export', () => {
  it('is kept when Shiro Cloud says it, with its file under Exports, and nothing else', () => {
    const cloud = new Cloud({
      device: 'Test',
      fetch: (async () => new Response('[]')) as typeof fetch,
      persist: false,
    })
    const heard = (payload: unknown) =>
      (cloud as unknown as { heard(id: string, p: unknown): void }).heard('c1', payload)
    heard(
      JSON.stringify({
        kind: 'exported',
        by: 'Claude',
        name: 'Heron.epub',
        path: 'Exports/Heron.epub',
      }),
    )
    expect(cloud.state.exported).toMatchObject({
      id: 'c1',
      by: 'Claude',
      name: 'Heron.epub',
      path: 'Exports/Heron.epub',
    })
    cloud.state.exported = null
    heard(JSON.stringify({ kind: 'exported', by: 'Claude', name: 'x', path: 'Manuscript/x.md' }))
    heard(JSON.stringify({ kind: 'exported', by: '', name: 'x', path: 'Exports/x' }))
    heard('not json')
    expect(cloud.state.exported).toBeNull()
  })
})
