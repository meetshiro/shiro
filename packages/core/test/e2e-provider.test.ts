import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  bookKeysFromRaw,
  E2EProvider,
  readFrame,
  updateFrame,
  type BookKeys,
  type E2ECheckpoint,
  type E2ECheckpointNew,
  type E2EClientMessage,
  type E2EServerMessage,
} from '../src'

// The provider of an encrypted document against a relay the test controls: what a device does
// when a stored update reaches it damaged (docs/sync/e2e.md, Encrypted sync).

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The relay, in memory: one log, and a say in what each device is sent. */
function relay() {
  const log: Uint8Array[] = []
  const sockets = new Set<Sock>()
  const checkpoints: { id: string; upto: number; body: Uint8Array; at: string }[] = []
  const hooks = {
    /** The bytes device `tag` gets for update `seq`. */
    deliver: (_tag: string, _seq: number, data: Uint8Array): Uint8Array => data,
    /** The checkpoint a device that holds nothing is told to start from. */
    start: (): { id: string; upto: number; at: string } | null => {
      const c = checkpoints.at(-1)
      return c ? { id: c.id, upto: c.upto, at: c.at } : null
    },
    /** The log as device `tag` is told it is: a relay can leave rows out and number the rest. */
    view: (_tag: string, l: Uint8Array[]): Uint8Array[] => l,
  }
  class Sock {
    binaryType = 'arraybuffer'
    readyState = 0
    onopen: ((e: unknown) => void) | null = null
    onmessage: ((e: { data: unknown }) => void) | null = null
    onclose: ((e: { code: number; reason: string }) => void) | null = null
    onerror: ((e: unknown) => void) | null = null
    tag: string
    live = false
    constructor(url: string) {
      this.tag = new URL(url).searchParams.get('tag') ?? ''
      sockets.add(this)
      queueMicrotask(() => {
        this.readyState = 1
        this.onopen?.({})
      })
    }
    private say(m: E2EServerMessage) {
      queueMicrotask(() => this.readyState === 1 && this.onmessage?.({ data: JSON.stringify(m) }))
    }
    private frame(seq: number, data: Uint8Array) {
      const f = updateFrame(seq, hooks.deliver(this.tag, seq, data)).slice()
      queueMicrotask(() => this.readyState === 1 && this.onmessage?.({ data: f.buffer }))
    }
    send(data: string | Uint8Array) {
      if (typeof data === 'string') {
        const m = JSON.parse(data) as E2EClientMessage
        if (m.t === 'hello') {
          const c = hooks.start()
          const load = !!c && m.after === 0
          const seen = hooks.view(this.tag, log)
          this.say({ t: 'welcome', head: seen.length, checkpoint: c, ...(load ? { load } : {}) })
          for (let i = load ? c.upto : m.after; i < seen.length; i++) this.frame(i + 1, seen[i]!)
          this.say({ t: 'synced', head: seen.length })
          this.live = true
        } else if (m.t === 'head') this.say({ t: 'head', head: hooks.view(this.tag, log).length })
        return
      }
      const f = readFrame(data)
      if (f?.kind !== 'push') return
      log.push(f.data.slice())
      this.say({ t: 'ack', n: f.n, seq: log.length })
      for (const s of sockets) if (s !== this && s.live) s.frame(log.length, f.data)
    }
    close() {
      if (this.readyState === 3) return
      this.readyState = 3
      sockets.delete(this)
      queueMicrotask(() => this.onclose?.({ code: 1000, reason: '' }))
    }
  }
  const api = {
    get: async (id: string) => checkpoints.find((c) => c.id === id)!.body,
    put: async (c: E2ECheckpointNew, body: Uint8Array): Promise<E2ECheckpoint> => {
      const at = new Date().toISOString()
      const made = { id: `k${checkpoints.length + 1}`, upto: c.upto, body: body.slice(), at }
      checkpoints.push(made)
      return { id: made.id, doc: c.doc, upto: c.upto, kind: 'hourly', size: body.length, at }
    },
  }
  return {
    log,
    hooks,
    api,
    checkpoints,
    Socket: Sock as unknown as new (url: string) => unknown,
    /** Closes every socket: the devices connect again by themselves. */
    drop: () => [...sockets].forEach((s) => s.close()),
  }
}

async function device(r: ReturnType<typeof relay>, keys: BookKeys, tag: string, settle = true) {
  const doc = new Y.Doc()
  const unreadable: unknown[] = []
  const withheld: unknown[] = []
  const p = new E2EProvider({
    url: `ws://relay?tag=${tag}`,
    name: 'book1',
    document: doc,
    token: () => 't',
    keys,
    checkpoints: r.api,
    WebSocket: r.Socket,
    flushDelay: 5,
    settleDelay: 5,
    retryDelay: 5,
    autoCheckpoint: false,
    holeDelay: 0,
  })
  p.on('unreadable', (e) => unreadable.push(e))
  p.on('withheld', (e) => withheld.push(e))
  if (settle) await p.whenSettled(2000)
  const text = doc.getText('t')
  const write = async (s: string) => {
    text.insert(text.length, s)
    await p.whenSettled(2000)
    // The other devices' turn to hear of it.
    await wait(30)
  }
  const cut = async (from: number, n: number) => {
    text.delete(from, n)
    await p.whenSettled(2000)
    await wait(30)
  }
  return { doc, p, unreadable, withheld, write, cut, text: () => text.toString() }
}

describe('End-to-end encryption: the provider', () => {
  it('holds at a stored update it cannot open: no checkpoint of its copy claims to reach past it', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    const b = await device(r, keys, 'b')
    // One stored update reaches b damaged: a bad row, or a format this app does not know.
    r.hooks.deliver = (tag, seq, data) => {
      if (tag !== 'b' || seq !== 1) return data
      const bad = data.slice()
      bad[bad.length - 1]! ^= 1
      return bad
    }
    await a.write('Chapter one. ')
    await a.write('Chapter two. ')
    await a.write('Chapter three.')
    expect(a.text()).toBe('Chapter one. Chapter two. Chapter three.')
    // Everything a wrote after it builds on it, so b shows none of it. b knows, and says so.
    expect(b.text()).toBe('')
    expect(b.unreadable).toEqual([{ count: 1 }])
    expect(b.p.unreadable).toBe(1)
    expect(b.p.settled).toBe(false)
    expect(b.p.seq).toBe(0)
    // Its copy is not uploaded as the book: a new device would start from it, without a's text.
    expect(await b.p.checkpoint('point')).toBeNull()
    expect(r.checkpoints).toEqual([])
    const c = await device(r, keys, 'c')
    expect(c.text()).toBe(a.text())

    // The next connection asks for the update again, and b has the book.
    r.hooks.deliver = (_tag, _seq, data) => data
    r.drop()
    await b.p.whenSettled(2000)
    expect(b.text()).toBe(a.text())
    expect(b.p.unreadable).toBe(0)
    expect(b.p.seq).toBe(r.log.length)
    expect((await b.p.checkpoint('point'))?.upto).toBe(r.log.length)
    for (const d of [a, b, c]) d.p.destroy()
  })

  it('takes the update it lacks from the checkpoint of a device that holds it', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    const b = await device(r, keys, 'b')
    r.hooks.deliver = (tag, seq, data) => (tag === 'b' && seq === 1 ? data.slice(0, -1) : data)
    await a.write('Chapter one. ')
    await a.write('Chapter two.')
    expect(b.p.settled).toBe(false)
    // a holds the whole log; its checkpoint is where b starts again, the bad row left behind.
    expect((await a.p.checkpoint('point'))?.upto).toBe(2)
    b.p.destroy()
    const again = await device(r, keys, 'b')
    expect(again.text()).toBe('Chapter one. Chapter two.')
    expect(again.p.settled).toBe(true)
    expect(again.unreadable).toEqual([])
    for (const d of [a, again]) d.p.destroy()
  })

  it('does not start from a checkpoint said to reach further than it does', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    await a.write('Draft one.')
    expect((await a.p.checkpoint('point'))?.upto).toBe(1)
    await a.write(' Then the ending the book kept.')
    // The relay hands a new device the old checkpoint as if it held the whole log. The device
    // would show the draft, settle, and upload that as the book's newest checkpoint.
    const honest = r.hooks.start
    r.hooks.start = () => ({ ...honest()!, upto: r.log.length })
    const c = await device(r, keys, 'c', false)
    await wait(200)
    expect(c.text()).toBe('')
    expect(c.p.settled).toBe(false)
    expect(c.unreadable.length).toBeGreaterThan(0)
    expect(r.checkpoints.length).toBe(1)
    // Described as it is, the same checkpoint and the log after it give the book.
    r.hooks.start = honest
    await c.p.whenSettled(2000)
    expect(c.text()).toBe(a.text())
    for (const d of [a, c]) d.p.destroy()
  })

  it('notices a change the relay left out of the log and numbered over (EE-19)', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    await a.write('Keep this. ')
    await a.write('Not this.')
    await a.cut(11, 9)
    await a.write(' The end.')
    expect(a.text()).toBe('Keep this.  The end.')
    // A new device is sent the log without the removal, the rows after it numbered down.
    r.hooks.view = (tag, l) => (tag === 'c' ? l.filter((_, i) => i !== 2) : l)
    const c = await device(r, keys, 'c', false)
    await wait(200)
    expect(c.text()).toContain('Not this.')
    expect(c.p.withheld).toBe(1)
    expect(c.p.settled).toBe(false)
    expect(c.withheld.length).toBe(1)
    // No checkpoint of the copy with the hole goes up.
    expect(await c.p.checkpoint('point')).toBeNull()
    for (const d of [a, c]) d.p.destroy()
  })

  it('notices the last change of a session left out, from what another device says it held', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    const b = await device(r, keys, 'b')
    await a.write('Keep this. Not this.')
    await a.cut(11, 9)
    a.p.destroy()
    // b heard of a's removal, then writes: its update says how far it holds a's session.
    await b.write(' More.')
    expect(b.text()).toBe('Keep this.  More.')
    r.hooks.view = (tag, l) => (tag === 'c' ? l.filter((_, i) => i !== 1) : l)
    const c = await device(r, keys, 'c', false)
    await wait(200)
    expect(c.text()).toContain('Not this.')
    expect(c.p.withheld).toBe(1)
    expect(c.p.settled).toBe(false)
    b.p.destroy()
    c.p.destroy()
  })

  it('finds no hole where there is none: devices taking turns, a checkpoint, a device starting from it', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const r = relay()
    const a = await device(r, keys, 'a')
    const b = await device(r, keys, 'b')
    await a.write('One. ')
    await b.write('Two. ')
    await a.write('Three. ')
    expect((await b.p.checkpoint('point'))?.upto).toBe(3)
    await b.write('Four. ')
    await a.cut(0, 5)
    const c = await device(r, keys, 'c')
    expect(c.text()).toBe('Two. Three. Four. ')
    await c.write('Five.')
    for (const d of [a, b, c]) {
      expect(d.p.withheld).toBe(0)
      expect(d.withheld).toEqual([])
      expect(d.p.settled).toBe(true)
    }
    // A checkpoint says which sessions it holds, as far as each is unbroken.
    const body = r.checkpoints[0]!.body
    const { DocCipher } = await import('../src')
    const opened = await new DocCipher(keys, 'book1').openCheckpoint(body)
    expect(opened.meta?.complete).toBe(true)
    expect(opened.meta?.sessions?.length).toBe(2)
    for (const d of [a, b, c]) d.p.destroy()
  })
})
