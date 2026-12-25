import * as Y from 'yjs'
import { clientTag } from '../client'
import { concat, E2EOpenError, fromHex, fromUtf8, hex, random, utf8 } from './bytes'
import type { BookKeys } from './keys'
import {
  awareFrame,
  E2E_CHECKPOINT_BYTES,
  E2E_CHECKPOINT_EVERY_MS,
  E2E_CHECKPOINT_UPDATES,
  E2E_HEAD_EVERY_MS,
  E2E_SYNC_PATH,
  pushFrame,
  readFrame,
  updateMark,
  type E2ECheckpoint,
  type E2ECheckpointNew,
  type E2EClientMessage,
  type E2EServerMessage,
} from './protocol'
import { DocCipher, e2eUpdateSession, type E2ECheckpointMeta } from './update'

/**
 * What a device remembers of one encrypted document between two sessions, beside the document
 * itself: how far into the log it holds everything (`after`, and the fingerprint of that
 * update), and what of its own copy Shiro Cloud is known to hold (`has`, a Yjs snapshot). What
 * the copy holds beyond `has` was never acknowledged, and is sent again.
 */
export interface E2ESyncState {
  after: number
  mark: string | null
  has: Uint8Array
  /** How far this copy holds each session's updates with none missing (EE-19, `Sessions`). */
  sessions?: [string, number][]
  /** Whether `sessions` covers every session that wrote to the log since the copy began. */
  complete?: boolean
}

/** Where that is kept: IndexedDB in the app, memory in tests. */
export interface E2ESyncStore {
  load(): Promise<E2ESyncState | null>
  save(s: E2ESyncState): Promise<void>
}

/** A WebSocket as the provider uses it: the browser's, or Node's. */
interface Socket {
  binaryType: string
  readyState: number
  send(data: string | Uint8Array): void
  close(code?: number, reason?: string): void
  onopen: ((e: unknown) => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: ((e: { code: number; reason: string }) => void) | null
  onerror: ((e: unknown) => void) | null
}

export interface E2EProviderOptions {
  /** The sync address (`wss://sync.meetshiro.com`, with its `client` parameter if any). */
  url: string
  /** The document: `<project>` or `<project>/private/<user>`. */
  name: string
  document: Y.Doc
  token: () => string
  /** The book's keys, from an unlocked device. */
  keys: BookKeys
  /** How this document's checkpoints are fetched and uploaded (CloudApi in the app). */
  checkpoints: {
    get(id: string): Promise<Uint8Array>
    put(c: E2ECheckpointNew, body: Uint8Array): Promise<E2ECheckpoint>
  }
  /** The stored files the document points to now, for a checkpoint to carry (storage ids). */
  fileIds?: () => Promise<string[]>
  store?: E2ESyncStore
  /**
   * Called with the document as Shiro Cloud holds it and as it is about to become, before
   * changes are sent: the place to keep a restore point ahead of a large removal. A failure
   * here never holds the changes back.
   */
  beforePush?: (p: E2EProvider) => Promise<void>
  /** Changes are sent at most this often, merged into one update (2 s). */
  flushDelay?: number
  /** The wait before reconnecting after the socket closed (1 s). */
  retryDelay?: number
  /** How long after the last change a settled copy is remembered and checked (3 s). */
  settleDelay?: number
  /** How long a hole in the log stays before the writer is told (90 s; EE-19). */
  holeDelay?: number
  /** How often the device asks where the log ends (E2E_HEAD_EVERY_MS). */
  headEvery?: number
  /** Whether checkpoints are made as the book changes (true). */
  autoCheckpoint?: boolean
  /**
   * Keeps what Shiro Cloud holds beside the copy, so the document as it was before changes not
   * sent yet can be uploaded (`checkpoint('pre-drop', true)`): the book's own document only.
   */
  keepBase?: boolean
  WebSocket?: new (url: string) => unknown
}

type Event =
  | 'synced'
  | 'unsyncedChanges'
  | 'status'
  | 'stateless'
  | 'authenticationFailed'
  /** Shiro Cloud refused to store a change (`full`: the storage). */
  | 'refused'
  /** A stored update this device could not open or apply: its copy lacks part of the log. */
  | 'unreadable'
  /**
   * An update a device made is missing from what Shiro Cloud sent, though a later one says it
   * was stored before: the log was sent with a hole in it (EE-19).
   */
  | 'withheld'
  /** A checkpoint was uploaded. */
  | 'checkpoint'
  /** This copy and the log agree, a few seconds after the last change. */
  | 'settled'

/** The awareness of an encrypted document: presence between the writer's own devices. */
class Presence {
  readonly clientID: number
  private states = new Map<number, Record<string, unknown>>()
  private seen = new Map<number, number>()
  private listeners = new Set<() => void>()
  private clock = 0
  constructor(
    clientID: number,
    private send: (m: { id: number; clock: number; state: Record<string, unknown> | null }) => void,
  ) {
    this.clientID = clientID
  }
  getStates() {
    return this.states
  }
  getLocalState() {
    return this.states.get(this.clientID) ?? null
  }
  setLocalState(state: Record<string, unknown> | null) {
    if (state) this.states.set(this.clientID, state)
    else this.states.delete(this.clientID)
    this.send({ id: this.clientID, clock: ++this.clock, state })
    this.changed()
  }
  /** Sends this device's state again (another device just arrived). */
  again() {
    const state = this.getLocalState()
    if (state) this.send({ id: this.clientID, clock: ++this.clock, state })
  }
  heard(m: { id?: unknown; clock?: unknown; state?: unknown }, now = Date.now()) {
    if (typeof m.id !== 'number' || m.id === this.clientID) return
    if (m.state && typeof m.state === 'object') {
      this.states.set(m.id, m.state as Record<string, unknown>)
      this.seen.set(m.id, now)
    } else {
      this.states.delete(m.id)
      this.seen.delete(m.id)
    }
    this.changed()
  }
  /** Drops the devices not heard from in `ms`, or all the others. */
  forget(ms = 0, now = Date.now()) {
    let any = false
    for (const [id, at] of this.seen)
      if (now - at >= ms) {
        this.states.delete(id)
        this.seen.delete(id)
        any = true
      }
    if (any) this.changed()
  }
  on(_: 'change', cb: () => void) {
    this.listeners.add(cb)
  }
  off(_: 'change', cb: () => void) {
    this.listeners.delete(cb)
  }
  private changed() {
    for (const cb of this.listeners) cb()
  }
}

/** What is inside a sealed update: a whole Yjs update, or one part of a large one. */
const WHOLE = 0
const PART = 1
const AWARE = 2
/**
 * A logged update with what makes a hole in the log visible (EE-19), then a `WHOLE` or `PART`:
 * `[LOG][k: u32][claims: u16]([session: 8][k: u32])*[skipped: u16]([k: u32])*`.
 *
 * `k` numbers the session's logged updates from 1; a part sent again keeps its number. `claims`
 * say, for sessions this device heard from, the last update it holds with none missing before;
 * each was stored before this one, so a device that reads this one and lacks it was sent the log
 * with a hole. `skipped` are this session's numbers the relay refused for good.
 */
const LOG = 5
/** The most claims one update carries: the sessions heard from most recently. */
const CLAIMS = 16
/** The most sessions a copy keeps track of; the oldest are forgotten. */
const SESSIONS_MAX = 5000
/** How long a hole stays before the writer is told: a part sent again may still be coming. */
const WITHHELD_MS = 90_000

/** One session's updates, as this copy holds them. */
interface Track {
  /** Every update from the first this copy can vouch for up to here is held. */
  upto: number
  /** Held, past a missing one. */
  above: Set<number>
  /** The highest number known to exist: seen, skipped, or claimed by another device. */
  want: number
}

/**
 * What this copy holds of each session that wrote to the document (EE-19). A session is one
 * opening of the document on one device (`DocCipher.session`).
 */
class Sessions {
  private map = new Map<string, Track>()
  /** Sessions advanced by updates received in this run, most recent last: what claims name. */
  private recent: string[] = []
  /**
   * Every session that wrote to the log since this copy began is known here, from its first
   * update: one this copy never heard of, claimed by another device, was left out.
   */
  complete = false

  private track(sid: string, base: number) {
    let t = this.map.get(sid)
    if (t) {
      this.map.delete(sid)
      this.map.set(sid, t)
      return t
    }
    t = { upto: base, above: new Set(), want: base }
    this.map.set(sid, t)
    if (this.map.size > SESSIONS_MAX) this.map.delete(this.map.keys().next().value!)
    return t
  }

  /** Update `k` of session `sid` is held. */
  saw(sid: string, k: number, received = true) {
    // A session first heard of past its start: what came before is in what this copy began from,
    // unless every session is known from its start.
    const t = this.map.get(sid) ?? this.track(sid, this.complete ? 0 : k - 1)
    if (k > t.upto) {
      t.above.add(k)
      while (t.above.delete(t.upto + 1)) t.upto++
    }
    if (k > t.want) t.want = k
    if (received) {
      this.recent = this.recent.filter((x) => x !== sid)
      this.recent.push(sid)
      if (this.recent.length > CLAIMS) this.recent.shift()
    }
  }

  /** Another device holds session `sid` up to `k`, stored before what it said it in. */
  claim(sid: string, k: number) {
    let t = this.map.get(sid)
    if (!t) {
      if (!this.complete) return
      t = this.track(sid, 0)
    }
    if (k > t.want) t.want = k
  }

  /** The sessions, `own` left out, with an update known to exist and not held. */
  holes(own: string) {
    let n = 0
    for (const [sid, t] of this.map) if (sid !== own && t.want > t.upto) n++
    return n
  }

  /** What this copy says of the sessions it heard from in this run, in an update it sends. */
  claims(except: string): [string, number][] {
    return this.recent
      .filter((sid) => sid !== except)
      .map((sid) => [sid, this.map.get(sid)?.upto ?? 0] as [string, number])
      .filter(([, k]) => k > 0)
  }

  /** What a checkpoint or the remembered state says: every session, as far as it is unbroken. */
  dump(): [string, number][] {
    return [...this.map].filter(([, t]) => t.upto > 0).map(([sid, t]) => [sid, t.upto])
  }

  /** Takes what a checkpoint or the remembered state says: those updates are in the copy. */
  load(list: unknown) {
    if (!Array.isArray(list)) return
    for (const e of list) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !/^[0-9a-f]{16}$/.test(e[0])) continue
      const k = Number(e[1])
      if (!Number.isSafeInteger(k) || k < 1) continue
      const t = this.track(e[0], k)
      if (k > t.upto) {
        t.upto = k
        while (t.above.delete(t.upto + 1)) t.upto++
      }
      if (k > t.want) t.want = k
    }
  }

  clear() {
    this.map.clear()
    this.recent = []
  }
}
/** A change larger than this is sent in parts, each its own update of the log. */
export const E2E_PART_BYTES = 1024 * 1024
/** How long presence from a device that went silent is still shown. */
const PRESENCE_MS = 45_000

interface Outgoing {
  plain: Uint8Array
  /** The numbers of its parts not acknowledged yet; empty before it is sent. */
  waiting: Set<number>
  sent: boolean
  /** Its parts' numbers in this session (`LOG`), given once and kept when sent again. */
  ks: number[] | null
}

const EMPTY_SV_BYTES = 1

/**
 * Live sync of one document of an end-to-end encrypted book (docs/sync/e2e.md, Encrypted sync),
 * through Shiro Cloud's relay. It does what HocuspocusProvider does for a readable book, with the
 * merging on this side: every change is encrypted here, numbered by the relay, and applied by the
 * writer's other devices in any order.
 *
 * What makes it safe:
 * - a change counts as saved only once the relay acknowledged it (`unsyncedChanges`);
 * - whatever this device's copy holds beyond what Shiro Cloud is known to hold is sent again on
 *   every start, so a crash, a change made offline or a log that was lost never drops it;
 * - the device knows how far into the log it holds everything, and the relay sends the rest.
 */
export class E2EProvider {
  unsyncedChanges = 0
  isSynced = false
  readonly configuration: { flushDelay: number | false }
  readonly awareness: Presence
  readonly document: Y.Doc
  /** How many stored updates this device could not open or apply, and so does not hold. */
  unreadable = 0
  /** How many sessions have an update this copy knows exists and was not sent (EE-19). */
  withheld = 0

  private readonly o: E2EProviderOptions
  private readonly cipher: DocCipher
  private readonly listeners = new Map<Event, Set<(e: unknown) => void>>()
  private ws: Socket | null = null
  private destroyed = false
  private stopped = false
  private started = false
  /** Messages are handled one after the other: opening an update is not instant. */
  private chain: Promise<unknown> = Promise.resolve()
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private headTimer: ReturnType<typeof setInterval> | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private retries = 0
  private heardAt = 0

  /** Everything up to here is in this device's copy. */
  private after = 0
  private mark: string | null = null
  /** Updates received past a gap, and their fingerprints. */
  private seen = new Map<number, string>()
  /**
   * Stored updates that did not open or apply here. `after` never moves past one, so this copy
   * is never remembered, or uploaded as a checkpoint, as holding what it does not.
   */
  private missed = new Set<number>()
  /** Local changes not sent yet. */
  private pending: Uint8Array[] = []
  private outbox: Outgoing[] = []
  private nextN = 1
  /** Parts of large updates not complete yet: group → parts, and where each group began. */
  private partial = new Map<string, { parts: (Uint8Array | null)[]; from: number }>()
  /** Send everything this copy holds once synced: the log lost what it had. */
  private pushAll = false
  /** What is known of the log's checkpoint, to decide when to make the next. */
  private head = 0
  private checkpointUpto = 0
  private checkpointAt = 0
  private bytesSince = 0
  private checkpointing: Promise<E2ECheckpoint | null> | null = null
  private full = false
  /**
   * The document as Shiro Cloud holds it (`keepBase`): its state at a settled moment, and every
   * update the log took since (other devices', and this device's once acknowledged).
   */
  private base: Uint8Array | null = null
  private since: Uint8Array[] = []
  private sinceBytes = 0
  /** What this copy holds of each session's updates (EE-19). */
  private sessions = new Sessions()
  /** This session's next number, and the numbers the relay refused for good, to say so. */
  private nextK = 1
  private skipped: number[] = []
  /** Push number → this session's number and the skipped ones it said, until acknowledged. */
  private sentKs = new Map<number, { k: number; skips: number[] }>()
  /** Since when a hole has been open, and whether the writer was told. */
  private holeSince = 0
  private holeTold = false

  constructor(o: E2EProviderOptions) {
    this.o = o
    this.document = o.document
    this.cipher = new DocCipher(o.keys, o.name)
    this.configuration = { flushDelay: o.flushDelay ?? 2000 }
    this.awareness = new Presence(o.document.clientID, (m) => void this.sendPresence(m))
    o.document.on('update', this.onUpdate)
    void this.start()
  }

  on(event: Event, cb: (e: unknown) => void) {
    let set = this.listeners.get(event)
    if (!set) this.listeners.set(event, (set = new Set()))
    set.add(cb)
    return this
  }
  off(event: Event, cb: (e: unknown) => void) {
    this.listeners.get(event)?.delete(cb)
    return this
  }
  private emit(event: Event, e: unknown = {}) {
    for (const cb of this.listeners.get(event) ?? []) {
      try {
        cb(e)
      } catch (err) {
        console.error('[e2e]', err)
      }
    }
  }

  /** The storage is full: changes wait on this device until there is room. */
  get isFull() {
    return this.full
  }

  private onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === this || this.destroyed) return
    this.pending.push(update)
    this.count()
    this.schedule()
  }

  private count() {
    const n = this.pending.length + this.outbox.length
    if (n === this.unsyncedChanges) return
    this.unsyncedChanges = n
    this.emit('unsyncedChanges', { number: n })
  }

  private schedule() {
    if (this.flushTimer || this.destroyed) return
    const delay = this.configuration.flushDelay
    this.flushTimer = setTimeout(
      () => {
        this.flushTimer = null
        this.flushPendingUpdates()
      },
      delay === false ? 0 : delay,
    )
  }

  /** Sends what waits now. */
  flushPendingUpdates() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer)
      this.flushTimer = null
    }
    this.chain = this.chain.then(() => this.flush()).catch((e) => console.error('[e2e]', e))
  }

  private get open() {
    return !!this.ws && this.ws.readyState === 1 && this.isSynced
  }

  private async flush() {
    if (!this.open) return
    if (this.pending.length) {
      const plain = this.pending.length === 1 ? this.pending[0]! : Y.mergeUpdates(this.pending)
      this.pending = []
      this.outbox.push({ plain, waiting: new Set(), sent: false, ks: null })
      this.count()
    }
    if (!this.outbox.some((u) => !u.sent)) return
    await this.o.beforePush?.(this).catch((e) => console.error('[e2e] before push', e))
    for (const u of this.outbox) {
      if (u.sent || !this.open) continue
      await this.send(u)
    }
  }

  private async send(u: Outgoing) {
    u.waiting.clear()
    const parts: Uint8Array[] = []
    if (u.plain.length <= E2E_PART_BYTES) parts.push(concat(new Uint8Array([WHOLE]), u.plain))
    else {
      const group = random(8)
      const count = Math.ceil(u.plain.length / E2E_PART_BYTES)
      for (let i = 0; i < count; i++) {
        const head = new Uint8Array(17)
        head[0] = PART
        head.set(group, 1)
        const v = new DataView(head.buffer)
        v.setUint32(9, i)
        v.setUint32(13, count)
        parts.push(concat(head, u.plain.subarray(i * E2E_PART_BYTES, (i + 1) * E2E_PART_BYTES)))
      }
    }
    u.ks ??= parts.map(() => this.nextK++)
    const sealed: [number, Uint8Array][] = []
    for (const [i, p] of parts.entries()) {
      const n = this.nextN++
      u.waiting.add(n)
      const skips = this.skipped.slice(0, 1024)
      this.sentKs.set(n, { k: u.ks[i]!, skips })
      sealed.push([n, await this.cipher.seal(concat(this.logHead(u.ks[i]!, skips), p))])
    }
    const ws = this.ws
    if (!ws || ws.readyState !== 1) return
    u.sent = true
    for (const [n, bytes] of sealed) {
      this.sentMarks.set(n, await updateMark(bytes))
      this.bytesSince += bytes.length
      ws.send(pushFrame(n, bytes))
    }
  }
  /** The fingerprint of each update sent, until it is acknowledged. */
  private sentMarks = new Map<number, string>()

  /** What goes in front of a logged update: its number, the claims, the numbers skipped. */
  private logHead(k: number, skipped: number[]): Uint8Array {
    const claims = this.sessions.claims(this.cipher.session)
    const out = new Uint8Array(5 + 2 + claims.length * 12 + 2 + skipped.length * 4)
    const v = new DataView(out.buffer)
    out[0] = LOG
    v.setUint32(1, k)
    v.setUint16(5, claims.length)
    let at = 7
    for (const [sid, n] of claims) {
      out.set(fromHex(sid), at)
      v.setUint32(at + 8, n)
      at += 12
    }
    v.setUint16(at, skipped.length)
    at += 2
    for (const n of skipped) {
      v.setUint32(at, n)
      at += 4
    }
    return out
  }

  /**
   * Reads a `LOG` header of session `sid`'s update: notes what it says, and answers what follows
   * it. Null when it is not a header this app can read.
   */
  private readLog(sid: string, plain: Uint8Array): Uint8Array | null {
    if (plain.length < 9) return null
    const v = new DataView(plain.buffer, plain.byteOffset, plain.byteLength)
    const k = v.getUint32(1)
    const n = v.getUint16(5)
    let at = 7
    if (!k || plain.length < at + n * 12 + 2) return null
    const claims: [string, number][] = []
    for (let i = 0; i < n; i++, at += 12)
      claims.push([hex(plain.subarray(at, at + 8)), v.getUint32(at + 8)])
    const m = v.getUint16(at)
    at += 2
    if (plain.length < at + m * 4) return null
    const skipped: number[] = []
    for (let i = 0; i < m; i++, at += 4) skipped.push(v.getUint32(at))
    if (sid !== this.cipher.session) {
      this.sessions.saw(sid, k)
      for (const x of skipped) if (x) this.sessions.saw(sid, x, false)
    }
    for (const [s, x] of claims) if (s !== this.cipher.session && x) this.sessions.claim(s, x)
    return plain.subarray(at)
  }

  /**
   * Whether a hole was found in what Shiro Cloud sent. The copy does not settle while there is
   * one; the writer is told once it has stayed WITHHELD_MS with this device at the log's end.
   */
  private checkHoles() {
    this.withheld = this.sessions.holes(this.cipher.session)
    if (!this.withheld) {
      this.holeSince = 0
      this.holeTold = false
      return
    }
    if (!this.isSynced || this.after < this.head) return
    const now = Date.now()
    if (!this.holeSince) this.holeSince = now
    if (!this.holeTold && now - this.holeSince >= (this.o.holeDelay ?? WITHHELD_MS)) {
      this.holeTold = true
      this.emit('withheld', { count: this.withheld })
    }
  }

  private async sendPresence(m: { id: number; clock: number; state: unknown }) {
    if (!this.open) return
    const sealed = await this.cipher.seal(concat(new Uint8Array([AWARE]), utf8(JSON.stringify(m))))
    if (this.open) this.ws!.send(awareFrame(sealed))
  }

  private async start() {
    const s = (await this.o.store?.load().catch(() => null)) ?? null
    if (this.destroyed) return
    const doc = this.document
    const empty = Y.encodeStateVector(doc).length <= EMPTY_SV_BYTES
    if (s && !empty) {
      this.after = s.after
      this.mark = s.mark
      this.sessions.complete = !!s.complete
      this.sessions.load(s.sessions)
      // What this copy holds that Shiro Cloud was never known to: made offline, or just before
      // the app closed. Sent once synced.
      try {
        const has = Y.decodeSnapshot(s.has)
        if (!Y.equalSnapshots(has, Y.snapshot(doc)))
          this.pending.unshift(Y.encodeStateAsUpdate(doc, Y.encodeStateVector(has.sv)))
      } catch {
        this.pending.unshift(Y.encodeStateAsUpdate(doc))
      }
    } else if (!empty) {
      // A copy with no record of what was sent: all of it goes, and merges with what is there.
      this.pending.unshift(Y.encodeStateAsUpdate(doc))
    } else {
      // Nothing yet: the log is read from its start, or from a checkpoint that says the rest.
      this.sessions.complete = true
    }
    this.started = true
    this.count()
    this.connect()
  }

  private connect() {
    if (this.destroyed || this.stopped || this.ws) return
    const WS = (this.o.WebSocket ?? (globalThis as { WebSocket?: unknown }).WebSocket) as
      (new (url: string) => unknown) | undefined
    if (!WS) return
    const [base, query] = this.o.url.split('?')
    const url = `${base!.replace(/\/+$/, '')}${E2E_SYNC_PATH}${query ? `?${query}` : ''}`
    let ws: Socket
    try {
      ws = new WS(url) as Socket
    } catch {
      return this.retry()
    }
    this.ws = ws
    ws.binaryType = 'arraybuffer'
    this.emit('status', { status: 'connecting' })
    ws.onopen = () => {
      if (this.ws !== ws) return
      this.heardAt = Date.now()
      const hello: E2EClientMessage = {
        t: 'hello',
        token: this.o.token(),
        doc: this.o.name,
        after: this.after,
        ...(this.mark ? { mark: this.mark } : {}),
        ...(clientTag() ? { client: clientTag()! } : {}),
      }
      ws.send(JSON.stringify(hello))
    }
    ws.onmessage = (e) => {
      if (this.ws !== ws) return
      this.heardAt = Date.now()
      const data = e.data
      this.chain = this.chain
        .then(() => (this.ws === ws ? this.heard(ws, data) : undefined))
        .catch((err) => {
          console.error('[e2e]', err)
          // Something this device could not finish (a checkpoint that did not come): start over.
          if (this.ws === ws) ws.close()
        })
    }
    ws.onerror = () => undefined
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      const was = this.isSynced
      this.isSynced = false
      // Sent and not acknowledged: sent again, whole, on the next connection.
      for (const u of this.outbox) u.sent = false
      this.sentMarks.clear()
      this.sentKs.clear()
      // What did not open is asked for again: the next connection starts before it.
      this.missed.clear()
      this.unreadable = 0
      this.awareness.forget()
      this.emit('status', { status: 'disconnected' })
      if (was) this.emit('synced', { state: false })
      this.retry()
    }
    this.headTimer ??= setInterval(() => this.beat(), this.o.headEvery ?? E2E_HEAD_EVERY_MS)
  }

  /** Asks where the log ends; closes a socket that has said nothing for two rounds. */
  private beat() {
    const ws = this.ws
    this.awareness.forget(PRESENCE_MS)
    if (!ws || ws.readyState !== 1) return
    const every = this.o.headEvery ?? E2E_HEAD_EVERY_MS
    if (Date.now() - this.heardAt > every * 2.5) return ws.close()
    if (this.isSynced) ws.send(JSON.stringify({ t: 'head' } satisfies E2EClientMessage))
    // What the full storage refused is tried again: the writer may have made room.
    if (this.full) {
      this.full = false
      for (const u of this.outbox) u.sent = false
      this.flushPendingUpdates()
    }
    void this.maybeCheckpoint()
  }

  private retry() {
    if (this.destroyed || this.stopped || this.retryTimer) return
    const base = this.o.retryDelay ?? 1000
    const delay = Math.min(30_000, base * 2 ** Math.min(this.retries++, 5))
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.connect()
    }, delay)
  }

  private async heard(ws: Socket, data: unknown) {
    if (typeof data === 'string') return this.told(ws, JSON.parse(data) as E2EServerMessage)
    const bytes =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
          : null
    const f = bytes && readFrame(bytes)
    if (!f) return
    if (f.kind === 'update') {
      this.bytesSince += f.data.length
      if (await this.take(f.seq, f.data)) this.had(f.seq, await updateMark(f.data))
      this.checkHoles()
    } else if (f.kind === 'aware') {
      try {
        const plain = await this.cipher.open(f.data)
        if (plain[0] === AWARE) this.awareness.heard(JSON.parse(fromUtf8(plain.subarray(1))))
      } catch {
        // Presence this device cannot read is dropped.
      }
    }
  }

  /**
   * Opens one stored update and applies it. False when it did not open, is of no kind this app
   * knows, or is no update: this copy then lacks update `seq`, and says so (`miss`).
   */
  private async take(seq: number, sealed: Uint8Array): Promise<boolean> {
    let plain: Uint8Array
    try {
      plain = await this.cipher.open(sealed)
    } catch (e) {
      if (!(e instanceof E2EOpenError)) throw e
      return this.miss(seq)
    }
    if (plain[0] === LOG) {
      const rest = this.readLog(e2eUpdateSession(sealed), plain)
      if (!rest) return this.miss(seq)
      plain = rest
    }
    if (plain[0] === WHOLE) return this.apply(plain.subarray(1)) || this.miss(seq)
    // Presence that was stored: nothing of the document.
    if (plain[0] === AWARE) return true
    if (plain[0] !== PART || plain.length < 17) return this.miss(seq)
    const v = new DataView(plain.buffer, plain.byteOffset, plain.byteLength)
    const group = Array.from(plain.subarray(1, 9), (x) => x.toString(16)).join('.')
    const i = v.getUint32(9)
    const count = v.getUint32(13)
    if (!count || count > 4096 || i >= count) return this.miss(seq)
    let g = this.partial.get(group)
    if (!g) this.partial.set(group, (g = { parts: new Array(count).fill(null), from: seq }))
    if (g.parts.length !== count) return this.miss(seq)
    g.parts[i] = plain.subarray(17)
    g.from = Math.min(g.from, seq)
    if (g.parts.some((p) => !p)) return true
    this.partial.delete(group)
    return this.apply(concat(...(g.parts as Uint8Array[]))) || this.miss(seq)
  }

  /**
   * Update `seq` is stored and not in this copy. It is not skipped: `after` stays before it, so
   * the copy never settles, is never remembered as whole, and no checkpoint of it claims to
   * reach past it. A checkpoint from a device that does hold it, or the next connection, brings
   * it. The writer is told at the first one.
   */
  private miss(seq: number): false {
    if (seq <= this.after || this.missed.has(seq)) return false
    this.missed.add(seq)
    this.unreadable = this.missed.size
    if (this.missed.size === 1) this.emit('unreadable', { count: 1 })
    return false
  }

  private logged(update: Uint8Array) {
    if (!this.base) return
    this.since.push(update)
    this.sinceBytes += update.length
  }

  /** The document as Shiro Cloud holds it now, without what this device has not sent. */
  stateBefore(): Uint8Array | null {
    if (!this.base) return null
    return this.since.length ? Y.mergeUpdates([this.base, ...this.since]) : this.base
  }

  /** False for bytes that opened and are no update: a broken device sent them. */
  private apply(update: Uint8Array): boolean {
    try {
      Y.applyUpdate(this.document, update, this)
      this.logged(update)
      return true
    } catch (e) {
      console.error('[e2e] update', e)
      return false
    }
  }

  /** Notes that update `seq` is in this copy, and moves `after` over what is now unbroken. */
  private had(seq: number, mark: string) {
    if (seq <= this.after) return
    this.seen.set(seq, mark)
    while (this.seen.has(this.after + 1)) {
      this.after++
      this.mark = this.seen.get(this.after)!
      this.seen.delete(this.after)
    }
    if (this.after > this.head) this.head = this.after
    this.settle()
  }

  private async told(ws: Socket, m: E2EServerMessage) {
    switch (m.t) {
      case 'welcome': {
        this.head = m.head
        this.checkpointUpto = m.checkpoint?.upto ?? 0
        this.checkpointAt = m.checkpoint ? Date.parse(m.checkpoint.at) : 0
        if (m.lost) {
          this.after = 0
          this.mark = null
          // The log is read again from its start, and this device writes as a new session: its
          // numbers in the old one went with what the log lost.
          this.sessions.clear()
          this.sessions.complete = true
          this.cipher.renew()
          this.nextK = 1
          this.skipped = []
          for (const u of this.outbox) u.ks = null
          this.seen.clear()
          this.missed.clear()
          this.partial.clear()
          this.pushAll = true
          this.base = null
          this.since = []
          this.sinceBytes = 0
        }
        if (m.load && m.checkpoint) {
          const body = await this.o.checkpoints.get(m.checkpoint.id)
          const c = await this.cipher.openCheckpoint(body)
          // One that does not reach where the relay says, or is no document, moves nothing:
          // the updates between would be left out here, and in every checkpoint made after.
          // The writer is told, and the connection starts over.
          if (c.upto !== m.checkpoint.upto || !this.apply(c.state)) {
            this.emit('unreadable', { count: 1 })
            throw new E2EOpenError('The checkpoint is not the one Shiro Cloud described')
          }
          // What it holds of each session. One from before checkpoints said so leaves the
          // sessions it holds unknown: their first update heard of is where they start here.
          const whole = !!c.meta?.complete
          this.sessions.complete = this.after === 0 ? whole : this.sessions.complete && whole
          if (c.meta) this.sessions.load(c.meta.sessions)
          if (m.checkpoint.upto > this.after) {
            this.after = m.checkpoint.upto
            this.mark = null
            for (const s of [...this.seen.keys()]) if (s <= this.after) this.seen.delete(s)
            // The checkpoint came from a device that holds them.
            for (const s of [...this.missed]) if (s <= this.after) this.missed.delete(s)
            this.unreadable = this.missed.size
            for (const [k, g] of this.partial) if (g.from <= this.after) this.partial.delete(k)
          }
        }
        return
      }
      case 'synced': {
        // Only now: a checkpoint that does not come or open is asked for again more and more
        // slowly, not once a second.
        this.retries = 0
        this.head = Math.max(this.head, m.head)
        if (this.pushAll) {
          this.pushAll = false
          this.pending = [Y.encodeStateAsUpdate(this.document)]
          this.outbox = []
        }
        this.isSynced = true
        this.count()
        this.emit('status', { status: 'connected' })
        this.emit('synced', { state: true })
        this.awareness.again()
        await this.flush()
        this.checkHoles()
        this.settle()
        return
      }
      case 'ack': {
        const mark = this.sentMarks.get(m.n)
        this.sentMarks.delete(m.n)
        const sent = this.sentKs.get(m.n)
        this.sentKs.delete(m.n)
        if (sent) {
          // This session's own updates, as far as the log holds them: what its checkpoints say.
          this.sessions.saw(this.cipher.session, sent.k, false)
          // The numbers it said were skipped are in the log with it.
          if (sent.skips.length) this.skipped = this.skipped.filter((x) => !sent.skips.includes(x))
        }
        for (const u of this.outbox) {
          if (!u.waiting.delete(m.n)) continue
          if (!u.waiting.size) {
            this.outbox.splice(this.outbox.indexOf(u), 1)
            this.logged(u.plain)
          }
          break
        }
        if (this.full) this.full = false
        if (mark) this.had(m.seq, mark)
        this.count()
        this.settle()
        return
      }
      case 'head': {
        this.head = Math.max(this.head, m.head)
        // The log ends before what this device holds: it was rolled back. Say hello again.
        if (m.head < this.after) ws.close()
        this.checkHoles()
        return
      }
      case 'refused': {
        if (m.reason === 'full') {
          this.full = true
          return void this.emit('refused', { reason: 'full' })
        }
        if (m.reason === 'too-large' || m.reason === 'bad') {
          // One update the relay will not take, though this device made it within the limits:
          // dropped from the queue so the rest goes on, and what it held is still in the copy,
          // which is sent again in full on the next start.
          const u = this.outbox.find((x) => m.n !== undefined && x.waiting.has(m.n))
          if (u) {
            this.outbox.splice(this.outbox.indexOf(u), 1)
            // Its numbers will never be in the log: the next update says so, so the writer's
            // other devices do not take them for withheld.
            for (const n of u.waiting) {
              const sent = this.sentKs.get(n)
              this.sentKs.delete(n)
              if (!sent) continue
              this.skipped.push(sent.k)
              this.sessions.saw(this.cipher.session, sent.k, false)
            }
          }
          this.blocked = true
          this.count()
          return void this.emit('refused', { reason: m.reason })
        }
        // Not this writer's, not signed in, or erased: no point retrying.
        this.stopped = true
        this.emit('authenticationFailed', { reason: m.reason })
        return
      }
    }
  }
  /** An update was refused for good: what Shiro Cloud holds is no longer known for sure. */
  private blocked = false

  /**
   * Nothing waits and nothing is missing: this copy and the log agree. Remembered (at most every
   * few seconds), so the next start knows what it need not send again.
   */
  private settle() {
    if (!this.idle || this.saveTimer || this.destroyed) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      if (!this.idle) return
      // The copy is what Shiro Cloud holds: a fresh base when there is none, or when the updates
      // kept since the last one weigh more than starting over.
      if (
        this.o.keepBase &&
        (!this.base || this.sinceBytes > Math.max(1024 * 1024, this.base.length / 2))
      ) {
        this.base = Y.encodeStateAsUpdate(this.document)
        this.since = []
        this.sinceBytes = 0
      }
      this.emit('settled')
      void this.remember()
      void this.maybeCheckpoint()
    }, this.o.settleDelay ?? 3000)
  }

  private get idle() {
    return (
      this.isSynced &&
      !this.pending.length &&
      !this.outbox.length &&
      !this.seen.size &&
      !this.missed.size &&
      !this.partial.size &&
      !this.blocked &&
      !this.withheld
    )
  }

  private async remember() {
    if (!this.idle || !this.o.store) return
    const s: E2ESyncState = {
      after: this.after,
      mark: this.mark,
      has: Y.encodeSnapshot(Y.snapshot(this.document)),
      sessions: this.sessions.dump(),
      complete: this.sessions.complete,
    }
    // A change made while this ran is not in `has` and not lost: it is in `pending` now.
    await this.o.store.save(s).catch((e) => console.error('[e2e] remember', e))
  }

  /** Whether the log has grown enough, or enough time passed, for a new checkpoint. */
  private get due() {
    const grown = this.after - this.checkpointUpto
    if (grown <= 0) return false
    return (
      grown >= E2E_CHECKPOINT_UPDATES ||
      this.bytesSince >= E2E_CHECKPOINT_BYTES ||
      Date.now() - this.checkpointAt >= E2E_CHECKPOINT_EVERY_MS
    )
  }

  private async maybeCheckpoint() {
    if (this.o.autoCheckpoint === false || !this.idle || !this.due) return
    await this.checkpoint('point').catch((e) => console.error('[e2e] checkpoint', e))
  }

  /**
   * Uploads this copy as a checkpoint: where a new device starts, and a restore point. `point` as
   * the book changes; `pre-drop` and `manual` before a large removal or a restore. Null when this
   * device does not hold the whole log yet (a checkpoint must cover everything before it).
   */
  checkpoint(kind: E2ECheckpointNew['kind'], before = false): Promise<E2ECheckpoint | null> {
    if (this.checkpointing) return this.checkpointing.then(() => this.checkpoint(kind, before))
    const run = (async () => {
      if (
        !this.isSynced ||
        this.seen.size ||
        this.missed.size ||
        this.partial.size ||
        this.withheld
      )
        return null
      const upto = this.after
      // `before`: the document without what waits to be sent, which is what a restore point
      // ahead of a large removal has to hold. Null when this device has no base for it yet.
      const state = before ? this.stateBefore() : Y.encodeStateAsUpdate(this.document)
      if (!state) return null
      // `before` holds this session's updates only once all parts of each were acknowledged:
      // what it would say of this session is left out, which only makes a new device less sure.
      const own = this.cipher.session
      const meta: E2ECheckpointMeta = {
        sessions: this.sessions.dump().filter(([sid]) => !before || sid !== own),
        complete: this.sessions.complete,
      }
      const body = await this.cipher.sealCheckpoint(state, upto, meta)
      const fileIds = (await this.o.fileIds?.().catch(() => [])) ?? []
      const made = await this.o.checkpoints.put({ doc: this.o.name, upto, kind, fileIds }, body)
      if (kind === 'point') {
        this.checkpointUpto = Math.max(this.checkpointUpto, upto)
        this.checkpointAt = Date.now()
        this.bytesSince = 0
      }
      this.emit('checkpoint', made)
      return made
    })()
    this.checkpointing = run.finally(() => (this.checkpointing = null))
    return this.checkpointing
  }

  /** How far into the log this device holds everything: what a list of used files is as of. */
  get seq() {
    return this.after
  }

  /** Whether this copy and the log agree right now: nothing waits, nothing is missing. */
  get settled() {
    return this.idle
  }

  /** Resolves once this copy and the log agree, or rejects after `ms`. */
  whenSettled(ms = 30_000): Promise<void> {
    return new Promise((resolve, reject) => {
      const end = Date.now() + ms
      const check = () => {
        if (this.idle) return resolve()
        if (this.destroyed || Date.now() > end) return reject(new Error('Not synced'))
        if (!this.pending.length || this.flushTimer) setTimeout(check, 50)
        else {
          this.flushPendingUpdates()
          setTimeout(check, 50)
        }
      }
      check()
    })
  }

  destroy() {
    if (this.destroyed) return
    // The last word on what Shiro Cloud holds, if this is a quiet moment.
    if (this.started && this.idle) void this.remember()
    this.destroyed = true
    this.document.off('update', this.onUpdate)
    for (const t of [this.flushTimer, this.retryTimer, this.saveTimer]) if (t) clearTimeout(t)
    if (this.headTimer) clearInterval(this.headTimer)
    const ws = this.ws
    this.ws = null
    this.isSynced = false
    try {
      ws?.close(1000, 'bye')
    } catch {
      // Already closed.
    }
  }
}
