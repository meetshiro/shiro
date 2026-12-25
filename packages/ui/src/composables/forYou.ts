import type { Comment } from '@shiro/core'

/**
 * What the Inbox's For you tab lists (notifications, picks 1A 2B 3B 4A 5A 7B 7C): what asks
 * something of this writer, then, quieter and never counted, what happened in the book. Worked
 * out from what the project already holds (its comments, proposals, alternatives, notes and
 * cards), so it is the same on every device and for every member; only what was read is kept per
 * device. What the writer already acted on (answered, resolved, applied) is not listed at all.
 */
export interface ForYouItem {
  id: string
  kind: 'mention' | 'reply' | 'proposal' | 'note' | 'readers' | 'take'
  /** `you`: asks something of the writer, counted on the rail. `book`: only so they know. */
  part: 'you' | 'book'
  /** Who: a person, an agent, a reader; empty for a note's tag, whose writer is not known. */
  by: string
  /** An outside agent rather than a person. */
  agent: boolean
  /** The scene or note it is about, if any. */
  doc: string | null
  at: string
  /** The words that asked, or a line of what was made. */
  text: string
  comment?: string
  proposal?: string
  alternative?: string
  /** How many notes, for readers'. */
  n?: number
}

export interface ForYouInput {
  /** The names this writer goes by in the book (account, profile): mentions and authorship. */
  me: string[]
  comments: Comment[]
  /** Proposals still waiting, when this writer may apply them. */
  proposals: {
    id: string
    client: string
    at: string
    title: string
    doc: string | null
    agent: boolean
  }[]
  /** Takes agents made that are not in the book. */
  takes: { id: string; scene: string; name: string; by: string; at: string }[]
  /** Notes and cards (a scene's description on the Board) a tag can be written in. */
  notes: { id: string; text: string; at: string }[]
  /** Whether a comment's author is an outside agent. */
  isAgent: (name: string) => boolean
  /** Nothing older than this (ISO) is listed. */
  since: string
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The ways a tag can name this writer: each full name, then each first name. */
function handles(me: string[]): string[] {
  const out = new Set<string>()
  for (const n of me) {
    const name = n.trim()
    if (!name) continue
    out.add(name)
    const first = name.split(/\s+/)[0]!
    if (first.length > 1) out.add(first)
  }
  return [...out].sort((a, b) => b.length - a.length)
}

/** Whether a text tags one of these names: "@Quentin" or "@Quentin Cot", any case. */
export function tags(text: string, me: string[]): boolean {
  const names = handles(me)
  if (!names.length || !text.includes('@')) return false
  const re = new RegExp(
    `(^|[^\\p{L}\\p{M}\\p{N}_])@(${names.map(esc).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
    'iu',
  )
  return re.test(text)
}

/** A short line's own id, so a tag in a note stays the same item while the note changes elsewhere. */
function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function forYou(i: ForYouInput): ForYouItem[] {
  const mine = new Set(i.me.map((n) => n.trim().toLowerCase()).filter(Boolean))
  const isMe = (name: string) => mine.has(name.trim().toLowerCase())
  const out: ForYouItem[] = []
  const recent = (at: string) => at >= i.since

  const readers = new Map<string, ForYouItem>()
  for (const c of i.comments) {
    if (c.resolved) continue
    const replies = c.replies ?? []
    if (c.source === 'review') {
      // Readers' notes: one line per reader and scene, never counted.
      if (!recent(c.at)) continue
      const key = `${c.author}\u0000${c.doc}`
      const had = readers.get(key)
      if (had) {
        had.n = (had.n ?? 1) + 1
        if (c.at > had.at) had.at = c.at
      } else
        readers.set(key, {
          id: `v:${c.author}:${c.doc}`,
          kind: 'readers',
          part: 'book',
          by: c.author,
          agent: false,
          doc: c.doc,
          at: c.at,
          text: c.text,
          comment: c.id,
          n: 1,
        })
      continue
    }
    /** When this writer last wrote in the thread, or '' if never. */
    let lastMine = isMe(c.author) ? c.at : ''
    for (const r of replies) if (isMe(r.author) && r.at > lastMine) lastMine = r.at
    const agentComment = c.shiro?.action === 'agent' || i.isAgent(c.author)
    // A tag in the comment itself, until the writer answers it.
    if (!isMe(c.author) && tags(c.text, i.me) && lastMine < c.at && recent(c.at))
      out.push({
        id: `m:${c.id}`,
        kind: 'mention',
        part: 'you',
        by: c.author,
        agent: agentComment,
        doc: c.doc,
        at: c.at,
        text: c.text,
        comment: c.id,
      })
    // Tags in replies, and the latest reply in a thread the writer is in.
    let answered: ForYouItem | null = null
    replies.forEach((r, k) => {
      if (isMe(r.author) || r.shiro || r.at <= lastMine || !recent(r.at)) return
      const agent = i.isAgent(r.author)
      if (tags(r.text, i.me))
        out.push({
          id: `m:${c.id}:${k}`,
          kind: 'mention',
          part: 'you',
          by: r.author,
          agent,
          doc: c.doc,
          at: r.at,
          text: r.text,
          comment: c.id,
        })
      else if (lastMine)
        answered = {
          id: `r:${c.id}:${k}`,
          kind: 'reply',
          part: 'you',
          by: r.author,
          agent,
          doc: c.doc,
          at: r.at,
          text: r.text,
          comment: c.id,
        }
    })
    if (answered) out.push(answered)
  }
  out.push(...readers.values())

  for (const p of i.proposals) {
    if (isMe(p.client) || !recent(p.at)) continue
    out.push({
      id: `p:${p.id}`,
      kind: 'proposal',
      part: 'you',
      by: p.client,
      agent: p.agent,
      doc: p.doc,
      at: p.at,
      text: p.title,
      proposal: p.id,
    })
  }

  for (const n of i.notes) {
    if (!n.text.includes('@')) continue
    for (const line of n.text.split('\n'))
      if (tags(line, i.me))
        out.push({
          id: `n:${n.id}:${hash(line.trim())}`,
          kind: 'note',
          part: 'you',
          by: '',
          agent: false,
          doc: n.id,
          at: n.at,
          text: line.trim(),
        })
  }

  for (const a of i.takes) {
    if (!recent(a.at)) continue
    out.push({
      id: `t:${a.id}`,
      kind: 'take',
      part: 'book',
      by: a.by,
      agent: true,
      doc: a.scene,
      at: a.at,
      text: a.name,
      alternative: a.id,
    })
  }

  return out.sort((a, b) => b.at.localeCompare(a.at))
}
