import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type WebSocketRoute,
} from '@playwright/test'
import {
  guardAuthors,
  MemoryBlobStore,
  recordAuthors,
  textsOf,
  Vault,
  Y,
  YDocFs,
  type ProjectRole,
} from '@shiro/core'
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'

// Shiro Cloud for the specs that need two writers in one book: the API answers here (as the
// other specs mock api.meetshiro.com), and the sync server is a small stand-in over Playwright's
// WebSocket routing. Each writer is a browser context of their own; their devices share one Y.Doc
// held here, speaking Hocuspocus' protocol: authentication, Yjs sync, awareness, sync status.
// A viewer's or commenter's changes to scenes are dropped, and each session is named for its
// member in the authors map, as the real server does.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

/** Hocuspocus message types (`@hocuspocus/common`). */
const MSG = { sync: 0, awareness: 1, auth: 2, queryAwareness: 3, syncStatus: 8 }
const AUTH = { token: 0, denied: 1, authenticated: 2 }

export interface Writer {
  id: string
  name: string
  email: string
  role: ProjectRole
  /** Their picture (Settings › Profile), served to the book's members. */
  photo?: { data: Buffer; hash: string; type: 'image/png' | 'image/jpeg' }
}

export const PROJECT = { id: 'p1', title: 'The lighthouse' }

export class TestSync {
  readonly doc = new Y.Doc()
  readonly awareness = new awarenessProtocol.Awareness(this.doc)
  private readonly sockets = new Set<{ ws: WebSocketRoute; key: string; writer: Writer }>()
  readonly writers: Writer[] = []
  /** Updates applied, for a spec to count. */
  updates = 0

  constructor() {
    // The server has no presence of its own; the authors map is its alone.
    this.awareness.setLocalState(null)
    guardAuthors(this.doc)
    this.doc.on('update', (u: Uint8Array, origin: unknown) => {
      for (const s of this.sockets) {
        if (s === origin) continue
        const e = encoding.createEncoder()
        encoding.writeVarString(e, s.key)
        encoding.writeVarUint(e, MSG.sync)
        syncProtocol.writeUpdate(e, u)
        s.ws.send(Buffer.from(encoding.toUint8Array(e)))
      }
    })
    this.awareness.on(
      'update',
      ({ added, updated, removed }: Record<string, number[]>, origin: unknown) => {
        const changed = [...added!, ...updated!, ...removed!]
        const update = awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed)
        for (const s of this.sockets) {
          if (s === origin) continue
          s.ws.send(Buffer.from(this.awarenessMessage(s.key, update)))
        }
      },
    )
  }

  /** A book with one chapter and one scene, as Shiro makes it. */
  async seed(scene: string) {
    const fs = new YDocFs(this.doc, new MemoryBlobStore())
    await Vault.create(fs, {
      title: PROJECT.title,
      type: 'novel',
      language: 'en',
      starter: { chapter: 'One', scene: 'Arrival' },
    })
    const v = await Vault.open(fs)
    const s = v.scenes()[0]!
    await v.saveScene(s.id, scene)
    return { id: s.id, path: s.path }
  }

  /** A file put in the book as the server holds it, a World entry say. */
  async put(path: string, text: string) {
    await new YDocFs(this.doc, new MemoryBlobStore()).write(path, text)
  }

  /** The scene's Markdown as the server holds it. */
  read(path: string) {
    return textsOf(this.doc).get(path)?.toString() ?? ''
  }

  /** The scenes and notes the server holds, by path. */
  texts(under = 'Manuscript/') {
    return [...textsOf(this.doc).paths()].filter((p) => p.startsWith(under) && p.endsWith('.md'))
  }

  private awarenessMessage(key: string, update: Uint8Array) {
    const e = encoding.createEncoder()
    encoding.writeVarString(e, key)
    encoding.writeVarUint(e, MSG.awareness)
    encoding.writeVarUint8Array(e, update)
    return encoding.toUint8Array(e)
  }

  /**
   * A writer's device: their own browser context, signed in, with the book in its list. `ai` is
   * the device's AI settings, as `shiro.ai` holds them.
   */
  async open(
    browser: Browser,
    writer: Writer,
    opts: { ai?: object } = {},
  ): Promise<{ context: BrowserContext; page: Page }> {
    this.writers.push(writer)
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.addInitScript((ai) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({
            locale: 'en',
            theme: 'paper',
            editor: { view: 'scene', viewChosen: true },
          }),
        )
        if (ai) localStorage.setItem('shiro.ai', JSON.stringify(ai))
        sessionStorage.setItem('seeded', '1')
      }
    }, opts.ai ?? null)
    await this.api(page, writer)
    await page.routeWebSocket(/sync\.meetshiro\.com/, (ws) => this.connect(ws, writer))
    await page.goto('/#/settings/profile')
    await page.getByTestId('sign-in-email').fill(writer.email)
    await page.getByTestId('sign-in-link').click()
    await expect(page.getByTestId('account-email')).toHaveText(writer.email, { timeout: 10000 })
    return { context, page }
  }

  private async api(page: Page, writer: Writer) {
    let polls = 0
    const account = {
      id: writer.id,
      email: writer.email,
      name: writer.name,
      newsletter: 'off',
      locale: 'en',
      plan: 'cloud',
      storage: { used: 1e6, limit: 50e9 },
      createdAt: '2026-10-28T00:00:00Z',
    }
    await page.route('https://api.meetshiro.com/**', async (route) => {
      const r = route.request()
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
      const path = new URL(r.url()).pathname
      const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
      if (path === '/v1/auth/sign-in')
        return json({ request: 'r1', code: '123 456', expiresAt: '2026-10-28T01:00:00Z' })
      if (path === '/v1/auth/sign-in/poll')
        return json(
          ++polls < 2
            ? { state: 'waiting' }
            : { state: 'done', token: `tok-${writer.id}`, account },
        )
      if (path === '/v1/me') return json(account)
      if (path === '/v1/devices' || path === '/v1/invites') return json([])
      if (path === '/v1/projects')
        return json([
          {
            ...PROJECT,
            type: 'novel',
            language: 'en',
            words: 10,
            size: 1000,
            updatedAt: '2026-10-31T09:00:00Z',
            role: writer.role,
            ...(writer.role === 'owner'
              ? {}
              : { owner: { name: 'Ines', email: 'ines@example.com' } }),
          },
        ])
      const people = [...new Map(this.writers.map((w) => [w.id, w])).values()]
      if (path === `/v1/projects/${PROJECT.id}/members`)
        return json({
          members: people.map((w) => ({
            id: w.id,
            name: w.name,
            email: w.email,
            role: w.role,
            joinedAt: '2026-10-28T00:00:00Z',
            ...(w.photo
              ? { photo: { hash: w.photo.hash, type: w.photo.type, width: 96, height: 96 } }
              : {}),
          })),
          invites: [],
        })
      const photo = /^\/v1\/projects\/[^/]+\/members\/([^/]+)\/photo\/([0-9a-f]+)$/.exec(path)
      if (photo) {
        const w = people.find((x) => x.id === photo[1] && x.photo?.hash === photo[2])
        if (w?.photo)
          return route.fulfill({
            status: 200,
            headers: { ...CORS, 'content-type': w.photo.type },
            body: w.photo.data,
          })
      }
      return json({ code: 'missing', message: path }, 404)
    })
  }

  private readonly owns = new Map<string, Y.Doc>()

  /** A writer's private document: authenticated, synced and acknowledged, shared with no one. */
  private own(ws: WebSocketRoute, key: string, d: decoding.Decoder) {
    const name = key.split('\u0000')[0] ?? key
    const doc = this.owns.get(name) ?? new Y.Doc()
    this.owns.set(name, doc)
    const head = (type: number) => {
      const e = encoding.createEncoder()
      encoding.writeVarString(e, key)
      encoding.writeVarUint(e, type)
      return e
    }
    const type = decoding.readVarUint(d)
    if (type === MSG.auth) {
      const e = head(MSG.auth)
      encoding.writeVarUint(e, AUTH.authenticated)
      encoding.writeVarString(e, 'read-write')
      return ws.send(Buffer.from(encoding.toUint8Array(e)))
    }
    if (type !== MSG.sync) return
    const kind = decoding.readVarUint(d)
    if (kind === syncProtocol.messageYjsSyncStep1) {
      const reply = head(MSG.sync)
      syncProtocol.readSyncStep1(d, reply, doc)
      ws.send(Buffer.from(encoding.toUint8Array(reply)))
      const step1 = head(MSG.sync)
      syncProtocol.writeSyncStep1(step1, doc)
      return ws.send(Buffer.from(encoding.toUint8Array(step1)))
    }
    Y.applyUpdate(doc, decoding.readVarUint8Array(d))
    const status = head(MSG.syncStatus)
    encoding.writeVarInt(status, 1)
    ws.send(Buffer.from(encoding.toUint8Array(status)))
  }

  private connect(ws: WebSocketRoute, writer: Writer) {
    const readOnly = writer.role === 'viewer' || writer.role === 'commenter'
    const conns = new Map<string, { ws: WebSocketRoute; key: string; writer: Writer }>()
    const clients = new Set<number>()
    ws.onMessage((raw) => {
      const data = new Uint8Array(typeof raw === 'string' ? Buffer.from(raw) : raw)
      const d = decoding.createDecoder(data)
      const key = decoding.readVarString(d)
      // Each document on the connection (the book, the writer's private one) is its own.
      const name = key.split('\u0000')[0] ?? key
      // The writer's private document of the book: kept here too, for them alone.
      if (name === `${PROJECT.id}/private/${writer.id}`) return this.own(ws, key, d)
      if (name !== PROJECT.id) {
        if (decoding.readVarUint(d) === MSG.auth) {
          const e = encoding.createEncoder()
          encoding.writeVarString(e, key)
          encoding.writeVarUint(e, MSG.auth)
          encoding.writeVarUint(e, AUTH.denied)
          encoding.writeVarString(e, 'Not in this stand-in')
          ws.send(Buffer.from(encoding.toUint8Array(e)))
        }
        return
      }
      let conn = conns.get(key)
      if (!conn) {
        conn = { ws, key, writer }
        conns.set(key, conn)
      }
      const type = decoding.readVarUint(d)
      if (type === MSG.auth) {
        const e = encoding.createEncoder()
        encoding.writeVarString(e, key)
        encoding.writeVarUint(e, MSG.auth)
        encoding.writeVarUint(e, AUTH.authenticated)
        encoding.writeVarString(e, readOnly ? 'readonly' : 'read-write')
        ws.send(Buffer.from(encoding.toUint8Array(e)))
        this.sockets.add(conn)
        // Who is here already.
        const states = [...this.awareness.getStates().keys()]
        if (states.length)
          ws.send(
            Buffer.from(
              this.awarenessMessage(
                key,
                awarenessProtocol.encodeAwarenessUpdate(this.awareness, states),
              ),
            ),
          )
        return
      }
      if (type === MSG.sync) {
        const reply = encoding.createEncoder()
        encoding.writeVarString(reply, key)
        encoding.writeVarUint(reply, MSG.sync)
        const kind = decoding.readVarUint(d)
        if (kind === syncProtocol.messageYjsSyncStep1) {
          syncProtocol.readSyncStep1(d, reply, this.doc)
          ws.send(Buffer.from(encoding.toUint8Array(reply)))
          // And ours, for what the device has that the server does not.
          const step1 = encoding.createEncoder()
          encoding.writeVarString(step1, key)
          encoding.writeVarUint(step1, MSG.sync)
          syncProtocol.writeSyncStep1(step1, this.doc)
          ws.send(Buffer.from(encoding.toUint8Array(step1)))
          return
        }
        const update = decoding.readVarUint8Array(d)
        if (!readOnly) {
          Y.applyUpdate(this.doc, update, conn)
          // As the server does: each new session's first change names its member.
          recordAuthors(this.doc, update, writer.id)
          this.updates++
        }
        const status = encoding.createEncoder()
        encoding.writeVarString(status, key)
        encoding.writeVarUint(status, MSG.syncStatus)
        encoding.writeVarInt(status, readOnly ? 0 : 1)
        ws.send(Buffer.from(encoding.toUint8Array(status)))
        return
      }
      if (type === MSG.awareness) {
        const update = decoding.readVarUint8Array(d)
        // Which devices this connection speaks for, to drop them when it closes.
        const dec = decoding.createDecoder(update)
        const n = decoding.readVarUint(dec)
        for (let i = 0; i < n; i++) {
          clients.add(decoding.readVarUint(dec))
          decoding.readVarUint(dec)
          decoding.readVarString(dec)
        }
        awarenessProtocol.applyAwarenessUpdate(this.awareness, update, conn)
        return
      }
      if (type === MSG.queryAwareness) {
        const states = [...this.awareness.getStates().keys()]
        ws.send(
          Buffer.from(
            this.awarenessMessage(
              key,
              awarenessProtocol.encodeAwarenessUpdate(this.awareness, states),
            ),
          ),
        )
      }
    })
    const close = () => {
      for (const c of conns.values()) this.sockets.delete(c)
      awarenessProtocol.removeAwarenessStates(this.awareness, [...clients], 'closed')
    }
    ws.onClose(close)
    const mine = this.closers.get(writer.id) ?? new Set()
    mine.add(close)
    this.closers.set(writer.id, mine)
  }

  private readonly closers = new Map<string, Set<() => void>>()

  /**
   * The writer's device goes away, as the server sees a connection drop. A closed browser context
   * does not always close its routed sockets, so a spec says so.
   */
  leave(writer: Writer) {
    for (const close of this.closers.get(writer.id) ?? []) close()
    this.closers.delete(writer.id)
  }
}

/** Opens the book's only scene in Write. */
export async function openScene(page: Page, scene: string) {
  await page.goto(`/#/p/${PROJECT.id}/write?scene=${encodeURIComponent(scene)}`)
  const text = page.locator('.ProseMirror').first()
  await expect(text).toBeVisible({ timeout: 20000 })
  return text
}
