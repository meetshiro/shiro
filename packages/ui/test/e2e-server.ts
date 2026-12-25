// Shiro Cloud's part in end-to-end encrypted books, in memory for the tests: the key wraps, the
// sealed files, the list of used files, the checkpoints, and the relay's log behind a socket.
import {
  readFrame,
  updateFrame,
  unpackCheckpoint,
  type CloudProject,
  type E2ECheckpoint,
  type E2EClientMessage,
  type E2EKeyWraps,
  type E2EServerMessage,
} from '@shiro/core'
import { server } from './cloud-server'

export function e2eServer() {
  const base = server()
  let wraps: E2EKeyWraps | null = null
  let made = 0
  /** Sealed files by project and storage id. */
  const files = new Map<string, Uint8Array>()
  /** Each document's log, in order: update `i` has seq `i + 1`. */
  const logs = new Map<string, Uint8Array[]>()
  const checkpoints: (E2ECheckpoint & { project: string; body: Uint8Array })[] = []
  const refs = new Map<string, { seq: number; ids: string[] }>()
  const sockets = new Set<FakeSocket>()
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const bytes = (b: Uint8Array) => new Response(b as Uint8Array<ArrayBuffer>)
  const listed = (c: E2ECheckpoint): E2ECheckpoint => ({
    id: c.id,
    doc: c.doc,
    upto: c.upto,
    kind: c.kind,
    size: c.size,
    at: c.at,
  })
  const log = (doc: string) => {
    let l = logs.get(doc)
    if (!l) logs.set(doc, (l = []))
    return l
  }

  const fetch = (async (url: string, init?: RequestInit) => {
    const u = new URL(url)
    const path = u.pathname.replace('/v1', '')
    const method = init?.method ?? 'GET'
    if (path === '/e2e/keys') {
      base.calls.push(`${method} ${path}`)
      if (method === 'GET')
        return wraps ? json(wraps) : json({ code: 'e2e_keys', message: 'Not set up' }, 404)
      // The verifier and the proof are Shiro Cloud's to check: only the wraps come back.
      const b = JSON.parse(String(init!.body)) as E2EKeyWraps & {
        books?: Record<string, string>
      }
      // A replaced key comes with every encrypted book's key wrapped by it, or not at all.
      if (b.books) {
        const mine = base.projects.filter((x) => x.e2e).map((x) => x.id)
        if (mine.length !== Object.keys(b.books).length || mine.some((id) => !b.books![id]))
          return json({ code: 'e2e_books', message: 'every book' }, 409)
        for (const x of base.projects) if (b.books[x.id]) x.key = b.books[x.id]
      }
      wraps = {
        version: b.version,
        passphrase: b.passphrase,
        recovery: b.recovery,
        updatedAt: new Date().toISOString(),
        ...(b.proofSalt ? { proofSalt: b.proofSalt } : {}),
        ...(b.keyId ? { keyId: b.keyId } : {}),
      }
      return json(wraps)
    }
    if (path === '/e2e/books') {
      base.calls.push(`${method} ${path}`)
      return json({
        books: base.projects.filter((x) => x.e2e && x.key).map((x) => ({ id: x.id, key: x.key })),
      })
    }
    if (path === '/projects' && method === 'POST') {
      // Ids never come back, also after a book was deleted.
      base.calls.push(`${method} ${path}`)
      const p: CloudProject = {
        id: `b${++made}`,
        words: 0,
        size: 0,
        updatedAt: '2026-10-28T02:00:00Z',
        ...(JSON.parse(String(init!.body)) as object),
      } as CloudProject
      base.projects.push(p)
      return json(p)
    }
    const patch = /^\/projects\/([^/]+)$/.exec(path)
    if (patch && method === 'PATCH') {
      base.calls.push(`${method} ${path}`)
      const p = base.projects.find((x) => x.id === patch[1])
      if (!p) return json({ code: 'project', message: 'gone' }, 404)
      Object.assign(p, JSON.parse(String(init!.body)) as Partial<CloudProject>)
      return json(p)
    }
    if (patch && method === 'DELETE') {
      base.calls.push(`${method} ${path}`)
      const i = base.projects.findIndex((x) => x.id === patch[1])
      if (i >= 0) base.projects.splice(i, 1)
      return new Response(null, { status: 204 })
    }
    const plain = /^\/projects\/([^/]+)\/blobs\/(\w+)$/.exec(path)
    if (plain && method === 'GET') {
      const b = base.blobs.get(plain[2]!)
      return b ? bytes(b) : json({ code: 'missing', message: path }, 404)
    }
    const m = /^\/projects\/([^/]+)\/e2e\/(files|refs|checkpoints)(?:\/([^/]+))?$/.exec(path)
    if (!m) return base.fetch(url, init)
    base.calls.push(`${method} ${path}`)
    const [, project, what, rest] = m as unknown as [string, string, string, string | undefined]
    if (what === 'files' && rest) {
      const key = `${project}/${rest}`
      if (method === 'PUT') {
        files.set(key, new Uint8Array(init!.body as ArrayBuffer))
        return new Response(null, { status: 204 })
      }
      const f = files.get(key)
      return f ? bytes(f) : json({ code: 'missing', message: path }, 404)
    }
    if (what === 'refs') {
      const b = JSON.parse(String(init!.body)) as { seq: number; ids: string[] }
      if (b.seq !== log(project).length) return json({ code: 'e2e_stale', message: 'behind' }, 409)
      refs.set(project, b)
      return json({ need: b.ids.filter((id) => !files.has(`${project}/${id}`)) })
    }
    if (method === 'PUT') {
      const { meta, body } = unpackCheckpoint(new Uint8Array(init!.body as ArrayBuffer))!
      const kind = meta.kind as 'point' | 'pre-drop' | 'manual'
      const c = {
        id: `k${checkpoints.length + 1}`,
        doc: meta.doc as string,
        upto: meta.upto as number,
        kind: kind === 'point' ? ('hourly' as const) : kind,
        size: body.length,
        at: new Date(Date.now() + checkpoints.length).toISOString(),
        project,
        body: body.slice(),
      }
      checkpoints.push(c)
      return json(listed(c))
    }
    if (rest) {
      const c = checkpoints.find((x) => x.id === rest)
      return c ? bytes(c.body) : json({ code: 'missing', message: path }, 404)
    }
    const doc = u.searchParams.get('doc') ?? project
    return json(checkpoints.filter((c) => c.project === project && c.doc === doc).map(listed))
  }) as typeof globalThis.fetch

  /** The relay: one socket per open document, its log, and the other sockets on it. */
  class FakeSocket {
    binaryType = 'arraybuffer'
    readyState = 0
    onopen: ((e: unknown) => void) | null = null
    onmessage: ((e: { data: unknown }) => void) | null = null
    onclose: ((e: { code: number; reason: string }) => void) | null = null
    onerror: ((e: unknown) => void) | null = null
    doc: string | null = null
    constructor(readonly url: string) {
      sockets.add(this)
      queueMicrotask(() => {
        if (this.readyState !== 0) return
        this.readyState = 1
        this.onopen?.({})
      })
    }
    private say(m: E2EServerMessage) {
      queueMicrotask(() => this.readyState === 1 && this.onmessage?.({ data: JSON.stringify(m) }))
    }
    private frame(f: Uint8Array) {
      const copy = f.slice()
      queueMicrotask(() => this.readyState === 1 && this.onmessage?.({ data: copy.buffer }))
    }
    send(data: string | Uint8Array) {
      if (this.readyState !== 1) return
      if (typeof data === 'string') {
        const m = JSON.parse(data) as E2EClientMessage
        if (m.t === 'hello') {
          this.doc = m.doc
          const l = log(m.doc)
          const lost = m.after > l.length
          const after = lost ? 0 : m.after
          this.say({ t: 'welcome', head: l.length, checkpoint: null, ...(lost ? { lost } : {}) })
          for (let i = after; i < l.length; i++) this.frame(updateFrame(i + 1, l[i]!))
          this.say({ t: 'synced', head: l.length })
        } else if (m.t === 'head' && this.doc) this.say({ t: 'head', head: log(this.doc).length })
        return
      }
      const f = readFrame(data)
      if (f?.kind !== 'push' || !this.doc) return
      const l = log(this.doc)
      l.push(f.data.slice())
      this.say({ t: 'ack', n: f.n, seq: l.length })
      for (const s of sockets)
        if (s !== this && s.doc === this.doc) s.frame(updateFrame(l.length, f.data))
    }
    close(code = 1000, reason = '') {
      if (this.readyState === 3) return
      this.readyState = 3
      sockets.delete(this)
      queueMicrotask(() => this.onclose?.({ code, reason }))
    }
  }

  return {
    ...base,
    fetch,
    Socket: FakeSocket as unknown as new (url: string) => unknown,
    files,
    logs,
    checkpoints,
    refs,
    /** Everything Shiro Cloud holds of encrypted books, as one string to search for plain text. */
    held() {
      const dec = new TextDecoder('utf-8', { fatal: false })
      const parts: string[] = [JSON.stringify(base.projects), JSON.stringify(wraps)]
      for (const l of logs.values()) for (const u of l) parts.push(dec.decode(u))
      for (const f of files.values()) parts.push(dec.decode(f))
      for (const c of checkpoints) parts.push(dec.decode(c.body))
      return parts.join('\n')
    },
  }
}
