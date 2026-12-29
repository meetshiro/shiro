import * as Y from 'yjs'

// Who wrote what in a cloud book (docs/coediting/README.md): Yjs already knows the device session
// (client id) that inserted every character of a scene's Y.Text. The server writes, once per
// session, which member that client is, in the document's `authors` map; every device reads the
// writers of a text from its items, with no record of its own. A deleted passage is gone from the
// text, so deleting someone's words never changes who wrote the rest.

/** The shared map: client id (as a string) to the member whose device it is. */
export const AUTHORS_MAP = 'authors'
/** Clients the server marked, so its own writes are told from anyone else's. */
export const AUTHORS_ORIGIN = 'shiro-authors'
/** A device moving a vault to the cloud says so here first: that text is from before the cloud. */
export const IMPORTS_MAP = 'authorsImported'

export interface AuthorEntry {
  /** The member's id (the user id the project knows them by). */
  m: string
  /** When the server first saw this session write (ms): how recent its text is. */
  t: number
  /** Text this session brought in when the book moved to the cloud, not written in it. */
  imp?: true
}

const isEntry = (x: unknown): x is AuthorEntry =>
  !!x &&
  typeof x === 'object' &&
  typeof (x as AuthorEntry).m === 'string' &&
  typeof (x as AuthorEntry).t === 'number'

/** Every session's member, by client id. */
export function authorsOf(doc: Y.Doc): Map<number, AuthorEntry> {
  const out = new Map<number, AuthorEntry>()
  for (const [k, v] of doc.getMap<unknown>(AUTHORS_MAP).entries())
    if (isEntry(v) && /^\d+$/.test(k)) out.set(Number(k), v)
  return out
}

/**
 * On the server, after an update from a member's connection: each client with new content in it
 * that has no member yet is theirs. A few dozen bytes once per session, never per keystroke.
 */
export function recordAuthors(
  doc: Y.Doc,
  update: Uint8Array,
  member: string,
  now = Date.now(),
): number {
  let meta: ReturnType<typeof Y.parseUpdateMeta>
  try {
    meta = Y.parseUpdateMeta(update)
  } catch {
    return 0
  }
  const map = doc.getMap<unknown>(AUTHORS_MAP)
  const imported = doc.getMap<unknown>(IMPORTS_MAP)
  const fresh = [...meta.to].filter(
    ([client, to]) => to > (meta.from.get(client) ?? 0) && !map.has(String(client)),
  )
  if (!fresh.length) return 0
  doc.transact(() => {
    for (const [client] of fresh) {
      const e: AuthorEntry = { m: member, t: now }
      if (imported.get(String(client)) === true) e.imp = true
      map.set(String(client), e)
    }
  }, AUTHORS_ORIGIN)
  return fresh.length
}

/**
 * On the server, before an update from a member's connection is applied: whether it brings new
 * content under a session (client id) the authors map gives to another member. Such content
 * would be taken for that member's own. Worse, the document would then hold those clocks of the
 * session, so what its real device wrote meanwhile (offline, or a moment ago) would be skipped as
 * already known when it arrives, and never reach the book. A session nobody has yet is the
 * sender's to take (`recordAuthors`), and content the document already holds is no claim.
 */
export function writesAsAnother(doc: Y.Doc, update: Uint8Array, member: string): boolean {
  let meta: ReturnType<typeof Y.parseUpdateMeta>
  try {
    meta = Y.parseUpdateMeta(update)
  } catch {
    return false
  }
  const authors = authorsOf(doc)
  for (const [client, to] of meta.to) {
    const owner = authors.get(client)
    if (owner && owner.m !== member && to > Y.getState(doc.store, client)) return true
  }
  return false
}

/**
 * On the server: the authors map is the server's alone. Anything a device writes to it is put
 * back as it was, so nobody can sign their words with someone else's name. `fromDevice` tells a
 * device's change from what the server reads back from its own database (entries another copy of
 * the service wrote, which are the server's word too); without it every change but the server's
 * own writing of an entry counts as a device's.
 */
export function guardAuthors(
  doc: Y.Doc,
  fromDevice: (tr: Y.Transaction) => boolean = () => true,
): () => void {
  const map = doc.getMap<unknown>(AUTHORS_MAP)
  const observer = (e: Y.YMapEvent<unknown>, tr: Y.Transaction) => {
    if (tr.origin === AUTHORS_ORIGIN || !fromDevice(tr)) return
    const back = [...e.changes.keys].map(([key, change]) => ({ key, old: change.oldValue }))
    doc.transact(() => {
      for (const { key, old } of back) {
        if (old === undefined) map.delete(key)
        else map.set(key, old)
      }
    }, AUTHORS_ORIGIN)
  }
  map.observe(observer)
  return () => map.unobserve(observer)
}

/** A device about to move a vault into the cloud: what it writes now is the book as it was. */
export function markImported(doc: Y.Doc) {
  doc.getMap<unknown>(IMPORTS_MAP).set(String(doc.clientID), true)
}

/** A stretch of a text inserted by one client, in the text's offsets. */
export interface ClientRun {
  from: number
  to: number
  client: number
}

/** Who inserted each part of a text: its live items, by client, neighbours of one client joined. */
export function textClients(t: Y.Text): ClientRun[] {
  const out: ClientRun[] = []
  let at = 0
  for (let item = t._start; item; item = item.right) {
    if (item.deleted || !item.countable) continue
    const len = item.length
    const client = item.id.client
    const last = out[out.length - 1]
    if (last && last.client === client && last.to === at) last.to += len
    else out.push({ from: at, to: at + len, client })
    at += len
  }
  return out
}

/** A stretch of a text and the member who wrote it. */
export interface MemberRun {
  from: number
  to: number
  /** Member id. */
  by: string
  /** When their session started writing (ms). */
  t: number
  /** From the vault the book was moved from. */
  imp?: boolean
}

/** Who wrote each part of a text, members only: a client no member is known for is left out. */
export function textMembers(t: Y.Text, authors = authorsOf(t.doc!)): MemberRun[] {
  const out: MemberRun[] = []
  for (const r of textClients(t)) {
    const e = authors.get(r.client)
    if (!e) continue
    const last = out[out.length - 1]
    if (last && last.to === r.from && last.by === e.m && last.t === e.t && !!last.imp === !!e.imp)
      last.to = r.to
    else out.push({ from: r.from, to: r.to, by: e.m, t: e.t, ...(e.imp ? { imp: true } : {}) })
  }
  return out
}

/**
 * Which member wrote each comment and reply of a book's comments file (review.ts), by the text
 * itself: a comment holds only the name it was signed with, which its writer may change. Keys are
 * the comment's id, and `id@at` for a reply; one whose writer is not known (from before the cloud,
 * or a session the server never named) is left out.
 */
export function commentMembers(t: Y.Text, authors = authorsOf(t.doc!)): Map<string, string> {
  const out = new Map<string, string>()
  const runs = textMembers(t, authors)
  let run = 0
  const by = (at: number) => {
    while (run < runs.length && runs[run]!.to <= at) run++
    const r = runs[run]
    return r && r.from <= at && !r.imp ? r.by : null
  }
  // The file as `writeComments` lays it out: a comment's own fields four spaces in, a reply's
  // eight. The words themselves are on one line, so none of them can pass for a field.
  let comment = ''
  for (const m of t.toString().matchAll(/^(?: {4}"id"| {8}"at"): "([^"]*)"/gm)) {
    const reply = m[0].startsWith('        ')
    if (!reply) comment = m[1]!
    const who = by(m.index + m[0].length - 2)
    if (who && comment) out.set(reply ? `${comment}@${m[1]}` : comment, who)
  }
  return out
}
