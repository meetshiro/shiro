/**
 * Webhooks (spec section 13, Cloud): Shiro Cloud posts an event to the writer's URL when something
 * happens in a cloud project. Each request is signed with the webhook's secret, so the receiver
 * can check it came from Shiro: `Shiro-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>` over
 * `<t>.<body>`, the same scheme as Stripe's.
 */

export const WEBHOOK_EVENTS = [
  'document.updated',
  'scene.status_changed',
  'comment.added',
  'goal.reached',
  'compile.finished',
  'alternative.changed',
] as const
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number]

export const SIGNATURE_HEADER = 'shiro-signature'
/** Webhooks per account. */
export const MAX_WEBHOOKS = 10

export interface Webhook {
  id: string
  url: string
  events: WebhookEventType[]
  /** One cloud project, or null for all of them. */
  project: string | null
  active: boolean
  /** The secret's last four characters; the whole secret is shown once, when it is made. */
  secretHint: string
  createdAt: string
  /** The last request: when, the HTTP status (null when it could not connect), and whether it took. */
  lastDelivery: { at: string; status: number | null; ok: boolean } | null
  /** Set when Shiro turned it off after it kept failing. */
  disabledReason?: 'failing' | null
}

export interface WebhookNew {
  url: string
  events: WebhookEventType[]
  project?: string | null
}

export interface DocumentUpdated {
  doc: string
  path: string
  title: string
  words: number
}
export interface SceneStatusChanged {
  scene: string
  title: string
  from: string | null
  to: string | null
}
export interface CommentAdded {
  comment: string
  doc: string
  quote: string
  text: string
  author: string
  source: 'writer' | 'review' | 'shiro'
}
export interface GoalReached {
  /** The day's word goal, the book's target, or the week holding (a weekly rhythm, docs/goals). */
  goal: 'daily' | 'target' | 'week'
  /** The day's words; the book's, for the target; the week's in this book, for the week. */
  words: number
  /** The words to reach; for the week, the sessions that hold it. */
  target: number
  /** The writer's day, for a daily goal or the day the week held. */
  day?: string
  /** For the week: the sessions in it, in this book. */
  sessions?: number
}
export interface CompileFinished {
  preset: string
  format: string
  name: string
  pages?: number
}

/** A scene's alternatives changed (docs/alternatives/README.md). */
export interface AlternativeChanged {
  scene: string
  title: string
  action: 'created' | 'updated' | 'used' | 'deleted' | 'settled'
  /** The alternative's id, and its name now (or when it went). */
  alternative: string
  name: string
}

export interface WebhookPayloads {
  'document.updated': DocumentUpdated
  'scene.status_changed': SceneStatusChanged
  'comment.added': CommentAdded
  'goal.reached': GoalReached
  'compile.finished': CompileFinished
  'alternative.changed': AlternativeChanged
  ping: Record<string, never>
}

/** What Shiro posts. `id` is the same on every retry of one event. */
export interface WebhookEvent<T extends keyof WebhookPayloads = keyof WebhookPayloads> {
  id: string
  type: T
  createdAt: string
  project: { id: string; title: string } | null
  data: WebhookPayloads[T]
}

const enc = new TextEncoder()

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The `Shiro-Signature` header for a body sent at `time` (Unix seconds). */
export async function signWebhook(secret: string, body: string, time: number): Promise<string> {
  return `t=${time},v1=${await hmac(secret, `${time}.${body}`)}`
}

/**
 * Checks a request from Shiro: the signature matches the raw body, and it was signed within
 * `tolerance` seconds, so an old request cannot be replayed.
 */
export async function verifyWebhook(
  secret: string,
  body: string,
  header: string | null | undefined,
  o: { now?: number; tolerance?: number } = {},
): Promise<boolean> {
  const parts = Object.fromEntries(
    (header ?? '').split(',').map((p) => {
      const i = p.indexOf('=')
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()]
    }),
  )
  const time = Number(parts.t)
  if (!Number.isFinite(time) || !parts.v1) return false
  const now = o.now ?? Math.floor(Date.now() / 1000)
  if (Math.abs(now - time) > (o.tolerance ?? 300)) return false
  const want = await hmac(secret, `${time}.${body}`)
  if (want.length !== parts.v1.length) return false
  let diff = 0
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ parts.v1.charCodeAt(i)
  return diff === 0
}

// ---------------------------------------------------------------- alternatives

/** Each scene's alternatives as stored: their names, the one in the book and their texts' hashes. */
export interface AlternativesSnapshot {
  scenes: Map<
    string,
    {
      title: string
      body: number
      alts: Map<string, { name: string; book: boolean; body: number }>
    }
  >
}

const ALT = /^\.shiro\/alternatives\/([^/]+)\/([^/]+)\.md$/

/** A quick hash, to tell texts apart. */
function fnv(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/**
 * The alternatives of a project's files, for `alternativeEvents`: `paths` are the project's files,
 * `read` parses one (null when it cannot). Scenes are read for their id, title and text;
 * alternatives' files for their name and whether they are in the book.
 */
export function alternativesSnapshot(
  paths: Iterable<string>,
  read: (path: string) => { data: Record<string, unknown>; body: string } | null,
  titleOf: (path: string) => string,
): AlternativesSnapshot {
  const scenes: AlternativesSnapshot['scenes'] = new Map()
  const alts = new Map<string, Map<string, { name: string; book: boolean; body: number }>>()
  for (const path of paths) {
    const m = ALT.exec(path)
    if (m) {
      const f = read(path)
      if (!f) continue
      const scene = decodeURIComponent(m[1]!)
      const list = alts.get(scene) ?? new Map()
      list.set(m[2]!, {
        name: typeof f.data.name === 'string' ? f.data.name : m[2]!,
        book: f.data.book === true,
        body: fnv(f.body),
      })
      alts.set(scene, list)
    } else if (path.startsWith('Manuscript/') && path.endsWith('.md')) {
      const f = read(path)
      if (f && typeof f.data.id === 'string' && f.data.id)
        scenes.set(f.data.id, { title: titleOf(path), body: fnv(f.body), alts: new Map() })
    }
  }
  for (const [scene, list] of alts) {
    const s = scenes.get(scene)
    if (s) s.alts = list
  }
  return { scenes }
}

/** What changed in the scenes' alternatives between two snapshots, as `alternative.changed` events. */
export function alternativeEvents(
  prev: AlternativesSnapshot,
  next: AlternativesSnapshot,
): AlternativeChanged[] {
  const out: AlternativeChanged[] = []
  for (const [scene, n] of next.scenes) {
    const p = prev.scenes.get(scene)
    if (!p) continue
    const ev = (action: AlternativeChanged['action'], alternative: string, name: string) =>
      out.push({ scene, title: n.title, action, alternative, name })
    const had = p.alts.size > 1
    const has = n.alts.size > 1
    if (had && !has) {
      // The last other one deleted: the scene's text did not change.
      const parked = [...p.alts].filter(([, a]) => !a.book)
      if (parked.length === 1 && n.body === p.body) {
        ev('deleted', parked[0]![0], parked[0]![1].name)
        continue
      }
      // Settled: the one whose text the scene now holds, else the one that was in the book.
      const kept =
        [...p.alts].find(([, a]) => a.body === n.body && !a.book) ??
        [...p.alts].find(([, a]) => a.book)
      if (kept) ev('settled', kept[0], kept[1].name)
      continue
    }
    for (const [id, a] of n.alts) {
      const was = p.alts.get(id)
      if (!was) {
        // The first alternative of a scene also makes one for its text: only the new one counts.
        if (!(a.book && !had)) ev('created', id, a.name)
      } else {
        if (a.book && !was.book) ev('used', id, a.name)
        if (a.name !== was.name) ev('updated', id, a.name)
      }
    }
    for (const [id, a] of p.alts) if (!n.alts.has(id) && has) ev('deleted', id, a.name)
  }
  return out
}
