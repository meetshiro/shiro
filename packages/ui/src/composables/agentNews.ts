import type { Alternative, HistoryEntry } from '@shiro/core'

/**
 * What outside agents (MCP) made or changed in a scene since the writer last looked at it: the
 * takes they made (alternatives with an agent's origin) and the changes to its text or details
 * (the project history's agent entries). The outline dots it, Write says it under the title.
 */
export interface SceneNews {
  scene: string
  /** The agent behind the newest of it. */
  by: string
  /** When the newest of it came. */
  at: string
  /** Takes an agent made that are not in the book, oldest first. */
  alts: { id: string; name: string; at: string; by: string }[]
  /** An agent changed the scene's text (or put another take in the book). */
  text: boolean
  /** Words added less words removed by those changes. */
  words: number
  /** The details (front matter keys) an agent changed. */
  details: string[]
  /**
   * Each of those details: who changed it last and when, and what it held before the first of
   * those changes (absent when it was empty), for its mark in the drawer.
   */
  fields: Record<string, FieldNews>
}

/** One detail of a scene an agent changed that the writer has not looked at yet. */
export interface FieldNews {
  by: string
  at: string
  /** Its value before the agent's first unseen change: undefined when it had none. */
  from?: unknown
  /** When that first change came, to tell which change is the first. */
  first: string
}

/** The agent behind a history entry: its label reads "Claude: edit". */
export function agentOf(e: Pick<HistoryEntry, 'label' | 'by'>): string {
  const name = e.label?.split(':')[0]?.trim()
  return name || e.by || ''
}

export interface NewsInput {
  /** The project history, any order. */
  entries: HistoryEntry[]
  /** Every scene's alternatives, by scene id. */
  alternatives: Record<string, Alternative[]>
  /** When the writer last looked at each scene (ISO), on this device. */
  seen: Record<string, string>
  /**
   * When the writer last saw each detail of a scene in the drawer (scene id, then front matter
   * key, ISO): a detail seen there is no longer news, whatever else of the scene still is.
   */
  seenFields?: Record<string, Record<string, string>>
  /** Nothing before this counts (ISO): when this device first kept track, so old work is not news. */
  base: string
  /**
   * `entry:scene`: an agent's change of the text the writer watched land in the open scene, not
   * news. Its details still are: they land in the drawer, which may be closed.
   */
  watched?: ReadonlySet<string>
  /** Whether an id is a scene (or note) still in the book. */
  isScene: (id: string) => boolean
  /** Whether a front matter key is a detail the writer knows (Description, POV…), not bookkeeping. */
  isField?: (key: string) => boolean
}

/** Scene id to what is new in it from agents; scenes with nothing new are left out. */
export function agentNews(i: NewsInput): Record<string, SceneNews> {
  const out: Record<string, SceneNews> = {}
  const since = (scene: string) => {
    const s = i.seen[scene]
    return s && s > i.base ? s : i.base
  }
  const get = (scene: string, by: string, at: string) => {
    const n = (out[scene] ??= {
      scene,
      by,
      at,
      alts: [],
      text: false,
      words: 0,
      details: [],
      fields: {},
    })
    if (at >= n.at) {
      n.at = at
      n.by = by || n.by
    }
    return n
  }
  for (const [scene, list] of Object.entries(i.alternatives)) {
    if (!i.isScene(scene)) continue
    for (const a of list) {
      if (a.origin !== 'agent' || a.inBook || a.at <= since(scene)) continue
      get(scene, a.by ?? '', a.at).alts.push({ id: a.id, name: a.name, at: a.at, by: a.by ?? '' })
    }
  }
  for (const e of i.entries) {
    if (e.source !== 'agent' || e.undoneBy || e.undoes) continue
    const by = agentOf(e)
    for (const op of e.ops) {
      if (!i.isScene(op.node) || e.end <= since(op.node)) continue
      const watched = i.watched?.has(`${e.id}:${op.node}`)
      if (watched && op.kind !== 'meta') continue
      if (op.kind === 'text' && !op.alt) {
        const n = get(op.node, by, e.end)
        n.text = true
        n.words += op.words
      } else if (op.kind === 'alternative' && op.action === 'use') {
        get(op.node, by, e.end).text = true
      } else if (op.kind === 'meta') {
        const shown = i.seenFields?.[op.node]
        const keys = op.changes
          .map((c) => c.key)
          .filter((k) => (!i.isField || i.isField(k)) && !(shown?.[k] && e.end <= shown[k]))
        if (!keys.length) continue
        const n = get(op.node, by, e.end)
        for (const k of keys) if (!n.details.includes(k)) n.details.push(k)
        for (const c of op.changes) {
          if (!keys.includes(c.key)) continue
          const f = n.fields[c.key]
          if (!f) n.fields[c.key] = { by, at: e.end, first: e.end, from: c.from }
          else {
            if (e.end > f.at) {
              f.at = e.end
              f.by = by || f.by
            }
            if (e.end < f.first) {
              f.first = e.end
              f.from = c.from
            }
          }
        }
      }
    }
  }
  for (const n of Object.values(out)) n.alts.sort((a, b) => a.at.localeCompare(b.at))
  return out
}

/** One change a collaborator made, for the list under their face in the header. */
export interface ChangeRow {
  /** The history entry, to undo it by. */
  entry: string
  /**
   * What changed: the text of a scene (undone from the list), its details (which ones in
   * `fields`), or a Notebook page (`scene` is then the entry's id).
   */
  kind: 'text' | 'details' | 'entry'
  scene: string
  /** The scene's title as the change saw it. */
  title: string
  /** Words added less words removed. */
  words: number
  /** When it landed (ISO). */
  at: string
  undone: boolean
  /** The details it changed (front matter keys), for a row of details. */
  fields?: string[]
  /** A Notebook page added or sent to the trash, rather than changed. */
  page?: 'added' | 'trashed'
}

/**
 * What one collaborator changed in the book's scenes, newest first: an outside agent by its name
 * (as its entries' label says it), a co-author by their name in the history. A take kept aside is
 * not a change of the book's text, and nothing older than `since` (ISO) counts.
 */
export function changesOf(
  entries: readonly HistoryEntry[],
  who: { agent: string } | { person: string },
  since: string,
  isField: (key: string) => boolean = () => true,
): ChangeRow[] {
  const rows: ChangeRow[] = []
  for (const e of entries) {
    if (e.end < since || e.undoes) continue
    const mine =
      'agent' in who
        ? e.source === 'agent' && agentOf(e) === who.agent
        : e.source !== 'agent' && e.by === who.person
    if (!mine) continue
    // One row per scene (or page) of the entry: an agent's call that touched three scenes is three
    // rows. A scene whose text changed is one row of text, its details said with it.
    const byNode = new Map<string, ChangeRow>()
    const row = (node: string, title: string, kind: ChangeRow['kind']) => {
      let r = byNode.get(node)
      if (!r) {
        r = { entry: e.id, kind, scene: node, title, words: 0, at: e.end, undone: !!e.undoneBy }
        byNode.set(node, r)
      }
      if (kind === 'text') r.kind = 'text'
      return r
    }
    for (const o of e.ops) {
      if (o.kind === 'text' && !o.alt) row(o.node, o.title, 'text').words += o.words
      else if (o.kind === 'meta') {
        const keys = o.changes.map((c) => c.key).filter(isField)
        if (!keys.length) continue
        const r = row(o.node, o.title, 'details')
        r.fields = [...new Set([...(r.fields ?? []), ...keys])]
      } else if (o.kind === 'entry') {
        const r = row(o.node, o.title, 'entry')
        if (o.before === null) r.page = 'added'
        else if (o.after === null) r.page = 'trashed'
      }
    }
    rows.push(...byNode.values())
  }
  return rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

/** A detail's old value as a list of lines: a front matter list, or the lines of a text. */
function linesOf(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []
  return list
    .map((x) => (typeof x === 'string' ? x.replace(/^[-*]\s*/, '').trim() : ''))
    .filter(Boolean)
}

/** A detail's old value on one short line, for the "was" under its row: null when it has no such
 * line (a long text, a list of many, a switch). Empty when the detail held nothing. */
export function oldValueLine(v: unknown, max = 48): string | null {
  if (v === undefined || v === null) return ''
  let s: string
  if (typeof v === 'string') s = v
  else if (typeof v === 'number') s = String(v)
  else if (Array.isArray(v) && v.every((x) => typeof x === 'string')) s = v.join(', ')
  else return null
  s = s.replace(/\[\[|\]\]/g, '').trim()
  return s.includes('\n') || s.length > max ? null : s
}

/** What became of a scene's beats since an agent's first unseen change. */
export interface BeatChanges {
  /** Row index now → what it is: new, another beat's words changed (`was`), or moved here. */
  rows: Map<number, { kind: 'added' | 'changed' | 'moved'; was?: string; order: number }>
  /** Beats taken out, by the row index they sat before (the rows' length for the end). */
  gone: Map<number, string[]>
  added: number
  changed: number
  removed: number
}

const wordsOf = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
/** Whether two beats read as one reworded: a good share of their words in common. */
function alike(a: string, b: string): boolean {
  const x = wordsOf(a)
  const y = wordsOf(b)
  if (!x.size || !y.size) return false
  let both = 0
  for (const w of x) if (y.has(w)) both++
  return both / Math.min(x.size, y.size) >= 0.5
}

/**
 * Tells the beats an agent added from those it reworded and those it took out, from what the list
 * held before (`from`, the history's old value) and what it holds now. Beats left as they were
 * anchor the two lists; between two anchors an old beat and a new one that share words are one
 * beat changed, the others are added or gone.
 */
export function beatChanges(from: unknown, now: string[]): BeatChanges {
  const was = linesOf(from)
  const cur = now.map((x) => x.trim())
  const out: BeatChanges = { rows: new Map(), gone: new Map(), added: 0, changed: 0, removed: 0 }
  // The longest run of beats kept as they were, in order.
  const n = was.length
  const m = cur.length
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] =
        was[i] === cur[j] && cur[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const mark = (j: number, kind: 'added' | 'changed' | 'moved', old?: string) =>
    out.rows.set(j, { kind, order: out.rows.size, ...(old ? { was: old } : {}) })
  /** One stretch between two anchors: old beats `a..b`, rows now `c..d` (ends not included). */
  const stretch = (a: number, b: number, c: number, d: number) => {
    const olds = was.slice(a, b)
    const used = new Set<number>()
    for (let j = c; j < d; j++) {
      if (!cur[j]) continue
      const k = olds.findIndex((o, x) => !used.has(x) && alike(o, cur[j]!))
      if (k < 0) mark(j, 'added')
      else {
        used.add(k)
        mark(j, 'changed', olds[k])
      }
    }
    const left = olds.filter((_o, x) => !used.has(x))
    if (left.length) out.gone.set(d, [...(out.gone.get(d) ?? []), ...left])
  }
  let i = 0
  let j = 0
  let a = 0
  let c = 0
  while (i < n && j < m) {
    if (was[i] === cur[j] && cur[j]) {
      stretch(a, i, c, j)
      a = ++i
      c = ++j
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) i++
    else j++
  }
  stretch(a, n, c, m)
  // A beat taken out here and put back whole elsewhere only moved.
  for (const [at, list] of out.gone) {
    const kept = list.filter((old) => {
      const row = [...out.rows].find(([r, v]) => v.kind === 'added' && cur[r] === old)
      if (!row) return true
      row[1].kind = 'moved'
      return false
    })
    if (kept.length) out.gone.set(at, kept)
    else out.gone.delete(at)
  }
  for (const v of out.rows.values()) {
    if (v.kind === 'added') out.added++
    else if (v.kind === 'changed') out.changed++
  }
  for (const list of out.gone.values()) out.removed += list.length
  return out
}
