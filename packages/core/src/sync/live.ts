import * as Y from 'yjs'
import { diffText } from '../diff'
import { parseFile } from '../vault/frontmatter'

// Live co-editing (docs/coediting/README.md): the open editor writes each change straight into the
// scene's `Y.Text`, as the few characters it changed, and reads other writers' changes from it.
// The `Y.Text` keeps the whole Markdown file, front matter included, so the server's history,
// webhooks and agents read it as before. This file holds what the binding needs that is not
// about the editor: where the body starts, the smallest edits between two texts, and the check
// the server runs on each update without copying the whole book.

/** What a writer's role lets a live binding do with a file: write it, suggest in it, or only read. */
export type LiveCan = 'edit' | 'suggest' | 'read'

/** A file of a cloud project as the live binding sees it (`VaultFs.liveText`). */
export interface LiveText {
  text: Y.Text
  doc: Y.Doc
  /** Asked at each write, so a role changed while the scene is open applies at once. */
  can: () => LiveCan
}

/**
 * Where a file's Markdown body starts: after its front matter and the blank line under it, as
 * `parseFile` reads them (0 when there is none, or when it is not front matter Shiro reads).
 */
export function bodyStart(text: string): number {
  // After a byte order mark too: `parseFile` reads the front matter that follows one.
  if (!text.startsWith('---', text.charCodeAt(0) === 0xfeff ? 1 : 0)) return 0
  return text.length - parseFile(text).body.length
}

/** One edit: `del` characters at `at` replaced by `ins`. Positions are in the text before. */
export interface TextEdit {
  at: number
  del: number
  ins: string
}

const HIGH = /[\uD800-\uDBFF]/
const LOW = /[\uDC00-\uDFFF]/

/** The common start and end of two texts, never splitting a surrogate pair. */
function ends(a: string, b: string): { start: number; end: number } {
  let start = 0
  const max = Math.min(a.length, b.length)
  while (start < max && a.charCodeAt(start) === b.charCodeAt(start)) start++
  if (start > 0 && HIGH.test(a[start - 1]!)) start--
  let end = 0
  while (end < max - start && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end))
    end++
  if (end > 0 && LOW.test(a[a.length - end]!)) end--
  return { start, end }
}

/** Above this many characters changed, the middle goes in as one edit, without a word diff. */
const WORD_DIFF_MAX = 20000

/**
 * The smallest edits that turn `prev` into `next`: common ends first, then, when the middle holds
 * several separate changes (a replace all), one edit per change, each cut to the characters that
 * differ. Typing a letter is one edit of one character, so it merges with a co-author's typing a
 * word away.
 */
export function textEdits(prev: string, next: string): TextEdit[] {
  if (prev === next) return []
  const { start, end } = ends(prev, next)
  const a = prev.slice(start, prev.length - end)
  const b = next.slice(start, next.length - end)
  if (!a || !b || a.length + b.length > WORD_DIFF_MAX) return [{ at: start, del: a.length, ins: b }]
  const out: TextEdit[] = []
  let at = start
  for (const block of diffText(a, b).blocks) {
    if (block.kind === 'same') {
      at += block.text.length
      continue
    }
    for (const part of block.parts) {
      if (part.kind === 'same') {
        at += part.text.length
        continue
      }
      const { del, add } = part.hunk
      const cut = ends(del, add)
      const d = del.length - cut.start - cut.end
      const ins = add.slice(cut.start, add.length - cut.end)
      if (d || ins) out.push({ at: at + cut.start, del: d, ins })
      at += del.length
    }
  }
  return out
}

/** Applies edits (positions in the text before, from `offset`) to a `Y.Text`, last first. */
export function applyEdits(t: Y.Text, offset: number, edits: readonly TextEdit[]) {
  for (const e of [...edits].sort((x, y) => y.at - x.at)) {
    if (e.del) t.delete(offset + e.at, e.del)
    if (e.ins) t.insert(offset + e.at, e.ins)
  }
}

/** Applies edits to a string (positions in the text before). */
export function applyTextEdits(s: string, edits: readonly TextEdit[]): string {
  let out = s
  for (const e of [...edits].sort((x, y) => y.at - x.at))
    out = out.slice(0, e.at) + e.ins + out.slice(e.at + e.del)
  return out
}

// ---------------------------------------------------------------- what an update touches

/**
 * A key under one of the project's maps (`files`, `mtimes`...): what a change belongs to. Under
 * `files` and `places` the key is a text's own (`textsOf` says where the text is), under the
 * other maps a path.
 */
export interface Touched {
  root: string | undefined
  path: string | null
  /**
   * The change is inside what the key holds (typing in a text), and the key itself is neither
   * set nor removed: the files of the document, and where each one is, are as they were.
   */
  inside: boolean
}

type AnyStruct = Y.Item | Y.GC | { constructor: unknown; id: Y.ID; length: number }

/**
 * The files an update changes, read from the update itself and the document's own items, without
 * applying it: the server's check of a commenter's or editor's update no longer copies the whole
 * book for each keystroke. Null when it cannot tell (an item it cannot place, garbage-collected
 * content): the caller then tries the update on a copy, as before.
 */
export function touchedBy(doc: Y.Doc, update: Uint8Array): Touched[] | null {
  let decoded: {
    structs: AnyStruct[]
    ds: { clients: Map<number, { clock: number; len: number }[]> }
  }
  try {
    decoded = Y.decodeUpdate(update) as unknown as typeof decoded
  } catch {
    return null
  }
  const mine = new Map<number, Y.Item[]>()
  for (const s of decoded.structs) {
    const have = Y.getState(doc.store, s.id.client)
    // A struct this document already holds is skipped when the update is applied, whatever the
    // copy in the update says of itself. It changes nothing, and nothing is placed by it: a
    // forged copy of another writer's items, said to be in a file the sender may write, would
    // otherwise place the sender's deletions and insertions there instead of where they land.
    if (s.id.clock + s.length <= have) continue
    // Half held: applying cuts it. The copy decides.
    if (s.id.clock < have) return null
    // Structs this document cannot place yet (an earlier change of the same device is missing).
    if (!mine.has(s.id.client) && s.id.clock > have) return null
    if (s instanceof Y.Item) {
      const list = mine.get(s.id.client) ?? []
      list.push(s)
      mine.set(s.id.client, list)
    } else if (s instanceof Y.GC) return null
  }
  const rootName = (t: Y.AbstractType<unknown>) => [...doc.share].find(([, v]) => v === t)?.[0]
  /** A stored item's file: up through the types that hold it to one of the document's maps. */
  const stored = (item: Y.Item): Touched => {
    let t = item.parent as Y.AbstractType<unknown>
    let key = item.parentSub
    let inside = false
    while (t._item) {
      key = t._item.parentSub
      t = t._item.parent as Y.AbstractType<unknown>
      inside = true
    }
    return { root: rootName(t), path: key, inside }
  }
  /** What an item placed in a type belongs to: the type's own key, from the inside. */
  const within = (holder: Touched | null): Touched | null =>
    holder ? { ...holder, inside: true } : null
  const inUpdate = (id: Y.ID) =>
    mine.get(id.client)?.find((i) => i.id.clock <= id.clock && id.clock < i.id.clock + i.length)
  const inStore = (id: Y.ID): Y.Item | null => {
    if (id.clock >= Y.getState(doc.store, id.client)) return null
    try {
      const s = Y.getItem(doc.store, id) as unknown
      return s instanceof Y.Item ? s : null
    } catch {
      return null
    }
  }
  const seen = new Map<Y.Item, Touched | null>()
  const place = (item: Y.Item, depth = 0): Touched | null => {
    if (seen.has(item)) return seen.get(item)!
    if (depth > 64) return null
    let out: Touched | null = null
    const parent = item.parent as unknown
    if (typeof parent === 'string') out = { root: parent, path: item.parentSub, inside: false }
    else if (parent instanceof Y.ID) {
      // Inside a type created by an item: the file is that item's.
      const own = inUpdate(parent)
      if (own) out = within(place(own, depth + 1))
      else {
        const s = inStore(parent)
        out = s ? within(stored(s)) : null
      }
    } else if (parent === null) {
      // Next to another item: same parent as it.
      const ref = item.origin ?? item.rightOrigin
      if (ref) {
        const own = inUpdate(ref)
        if (own) out = place(own, depth + 1)
        else {
          const s = inStore(ref)
          out = s ? stored(s) : null
        }
      }
    }
    seen.set(item, out)
    return out
  }
  const out: Touched[] = []
  for (const list of mine.values())
    for (const item of list) {
      const p = place(item)
      if (!p) return null
      out.push(p)
    }
  for (const [client, ranges] of decoded.ds.clients)
    for (const r of ranges) {
      let clock = r.clock
      while (clock < r.clock + r.len) {
        const id = Y.createID(client, clock)
        const own = inUpdate(id)
        const item = own ?? inStore(id)
        if (!item) {
          // Deleting what this document never had (or already collected): nothing changes.
          if (clock >= Y.getState(doc.store, client) && !own) break
          return null
        }
        // Deleting again what is deleted already changes nothing: a device that reconnects sends
        // every deletion the document ever had, most of them in files its writer may not change.
        if (own || !item.deleted) {
          const p = own ? place(own) : stored(item)
          if (!p) return null
          out.push(p)
        }
        clock = item.id.clock + item.length
      }
    }
  return out
}
