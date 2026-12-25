import { allNotes, noteLinks } from './notes'
import { fold } from './search'
import { splitName } from './vault/names'
import type { BinderNode, Vault } from './vault/vault'
import { findMentions, mentionMatcher } from './world/mentions'

/**
 * Links between scenes, notes and World or Research entries, written in the text as Obsidian's
 * wikilinks: `[[The Harbour]]`, `[[Mara Vey|she]]`, `[[Tides#Spring]]`. A link names its target by
 * title (or an entry's name or alias), so the file reads well in any Markdown app and resolves in
 * Obsidian; a path (`[[Notes/Tides]]`) tells apart two targets with the same name. Shiro reads a
 * file name with its order prefix (`[[03 The Harbour]]`) too. Links compile as their text.
 *
 * "Linked from" gathers, for a target, the documents whose text links to it and the notes linked
 * to it in their front matter (`notes.ts`). Unlinked mentions are its name written as plain text
 * elsewhere, which one click turns into a link.
 */

export type LinkKind = 'scene' | 'note' | 'entry'

export interface LinkTarget {
  id: string
  kind: LinkKind
  /** A scene's or note's title, an entry's name. */
  title: string
  /** The file's path in the vault without `.md`, e.g. `Notes/02 Tides`. */
  path: string
  /** An entry's aliases. */
  aliases: string[]
  /** An entry's kind (`character`, `source`, ...). */
  entryKind?: string
}

export interface WikiLink {
  /** Offsets of the whole `[[...]]` in the text. */
  from: number
  to: number
  target: string
  heading: string | null
  /** The words shown, after `|`. */
  alias: string | null
}

/** A document whose text can link: a scene, a note or an entry. */
export interface LinkSource {
  id: string
  kind: LinkKind
  title: string
  body: string
  /** A note's front matter links (ids). */
  links?: string[]
}

export interface Backlink {
  id: string
  kind: LinkKind
  title: string
  /** Links in the text to the target; 0 when only the note's front matter links it. */
  count: number
  /** The text around the first link, links shown as their words. */
  snippet: string
}

export interface UnlinkedMention {
  id: string
  kind: LinkKind
  title: string
  from: number
  to: number
  text: string
  snippet: string
}

const LINK = /(!?)\[\[([^[\]\n]+?)\]\]/g

/** Wikilinks in a text, in order. Embeds (`![[...]]`) and `[[TK: ...]]` markers are not links. */
export function parseWikiLinks(text: string): WikiLink[] {
  const out: WikiLink[] = []
  for (const m of text.matchAll(LINK)) {
    if (m[1]) continue
    const inner = m[2]!
    const bar = inner.indexOf('|')
    // In a table the bar is escaped: `[[Target\|words]]`.
    const head = (bar >= 0 ? inner.slice(0, bar) : inner).replace(/\\$/, '')
    const alias = bar >= 0 ? inner.slice(bar + 1).trim() || null : null
    const hash = head.indexOf('#')
    const target = (hash >= 0 ? head.slice(0, hash) : head).trim()
    if (!target || /^TK\b/.test(target)) continue
    out.push({
      from: m.index,
      to: m.index + m[0].length,
      target,
      heading: hash >= 0 ? head.slice(hash + 1).trim() || null : null,
      alias,
    })
  }
  return out
}

/** The words a link shows: its alias, else its target (`Tides › Spring` with a heading). */
export function linkText(l: Pick<WikiLink, 'target' | 'heading' | 'alias'>): string {
  return l.alias ?? (l.heading ? `${l.target} › ${l.heading}` : l.target)
}

const key = (s: string) => fold(s.trim().replace(/\.md$/i, '').replace(/\s+/g, ' '))
/** A path with each part's order prefix removed: `Notes/02 Tides` → `notes/tides`. */
const bare = (path: string) =>
  key(
    path
      .split('/')
      .map((p) => splitName(p).title)
      .join('/'),
  )

/** Finds what a link points to. Titles and names come first, then aliases, then file names. */
export class LinkIndex {
  private readonly keys = new Map<string, LinkTarget>()
  private readonly ids = new Map<string, LinkTarget>()

  constructor(readonly targets: LinkTarget[]) {
    const add = (k: string, t: LinkTarget) => {
      if (k && !this.keys.has(k)) this.keys.set(k, t)
    }
    for (const t of targets) this.ids.set(t.id, t)
    for (const t of targets) add(key(t.title), t)
    for (const t of targets) for (const a of t.aliases) add(key(a), t)
    for (const t of targets) add(key(t.path.split('/').pop() ?? ''), t)
    // A title a link cannot spell ("Draft #2", "A|B": the signs mean a heading or other words)
    // is reached by the title without them, which is what a link to it is written with.
    for (const t of targets) if (UNSAFE.test(t.title)) add(key(linkable(t.title)), t)
  }

  get(id: string): LinkTarget | undefined {
    return this.ids.get(id)
  }

  resolve(target: string): LinkTarget | null {
    const k = key(target)
    if (!k) return null
    const hit = this.keys.get(k)
    if (hit) return hit
    if (k.includes('/')) {
      const b = bare(k)
      const ends = (p: string) => p === k || p.endsWith(`/${k}`) || p === b || p.endsWith(`/${b}`)
      return this.targets.find((t) => ends(key(t.path)) || ends(bare(t.path))) ?? null
    }
    // `03 The Harbour` after the scene moved: its title still finds it.
    const title = key(splitName(target.trim()).title)
    return title !== k ? (this.keys.get(title) ?? null) : null
  }
}

const UNSAFE = /[[\]|#]/
/** A title as a link can spell it: without the signs that mean something else in a link. */
const linkable = (title: string) =>
  title
    .replace(/[[\]|#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** A path's last two parts without their order prefixes: `Manuscript/03 Harbour/02 2` → `Harbour/2`. */
function shortPath(path: string): string {
  const parts = path.split('/')
  return parts.length < 2
    ? ''
    : parts
        .slice(-2)
        .map((p) => splitName(p).title)
        .join('/')
}

/**
 * The name a link writes for a target: its title; its folder and title (`Harbour/2`) when another
 * target has the same title, or when it is a scene named only by a number, which every chapter
 * has (docs/specs/2026-11-22-scene-names.md); else its whole path.
 */
export function linkNameFor(t: LinkTarget, index: LinkIndex): string {
  const numbered = t.kind === 'scene' && /^\d+$/.test(t.title)
  if (!numbered && !UNSAFE.test(t.title) && index.resolve(t.title)?.id === t.id) return t.title
  const short = shortPath(t.path)
  if (short && !UNSAFE.test(short) && index.resolve(short)?.id === t.id) return short
  return !UNSAFE.test(t.path) ? t.path : linkable(t.title)
}

/**
 * The wikilink to write for a target: its name (`linkNameFor`), and `|words` when the words shown
 * differ.
 */
export function wikilinkFor(t: LinkTarget, index: LinkIndex, shown?: string): string {
  const name = linkNameFor(t, index)
  const words = shown ?? t.title
  return words === name ? `[[${name}]]` : `[[${name}|${words.replace(/[[\]|]+/g, ' ')}]]`
}

/**
 * After Shiro renamed scenes or chapters itself (a renumbering, docs/specs/2026-11-22-scene-names.md):
 * each link in the book's scenes and notes that `before` sent to one of `moved`, and that now
 * reaches another or none, is written to that target's name again, keeping its heading and words.
 * Links that still reach theirs stay as they were. Returns the ids of the documents changed.
 */
export async function relinkMoved(
  vault: Vault,
  before: LinkIndex,
  moved: ReadonlySet<string>,
): Promise<string[]> {
  if (!moved.size) return []
  const after = new LinkIndex(linkTargets(vault, []))
  const changed: string[] = []
  for (const n of vault.documents()) {
    const body = vault.bodyOf(n.id)
    if (!body.includes('[[')) continue
    let out = body
    for (const l of parseWikiLinks(body).reverse()) {
      const was = before.resolve(l.target)
      if (!was || !moved.has(was.id) || after.resolve(l.target)?.id === was.id) continue
      const now = after.get(was.id)
      if (!now) continue
      const name = linkNameFor(now, after)
      const heading = l.heading ? `#${l.heading}` : ''
      // Words that only said its old name (the picker's "2") say the new one; the writer's stay.
      // In a table the bar is escaped (`\|`), and stays so.
      const words = l.alias === was.title ? now.title : l.alias
      const bar = body.slice(l.from, l.to).includes('\\|') ? '\\|' : '|'
      const shown = words === null || words === name ? '' : `${bar}${words}`
      out = `${out.slice(0, l.from)}[[${name}${heading}${shown}]]${out.slice(l.to)}`
    }
    if (out === body) continue
    await vault.saveScene(n.id, out, {}, { record: false })
    changed.push(n.id)
  }
  return changed
}

/**
 * After pages were renamed or moved, or the folders that hold them (a Carnet, where a page is
 * reached by its name or by its path, docs/specs/2026-12-06-carnet.md): each link that `before`
 * sent to one of `moved` and that now reaches another page, or none, is written to that page's
 * name again, keeping its heading and words. A link that still reaches its page stays as it was,
 * and so does a link to another page of the same name. `moved` holds the pages' ids as `before`
 * knew them; `world.get` finds each by it still. Returns the ids of the pages changed.
 */
export async function relinkPages(
  world: {
    list(kind?: undefined, opts?: { pages?: boolean }): EntryLike[]
    get(id: string): { id: string } | undefined
    update(
      id: string,
      patch: Record<string, unknown>,
      body?: string,
      opts?: { asIs?: boolean },
    ): Promise<unknown>
  },
  before: LinkIndex,
  moved: Iterable<string>,
): Promise<string[]> {
  const now = new Map<string, string>()
  for (const id of moved) {
    const e = world.get(id)
    if (e) now.set(id, e.id)
  }
  if (!now.size) return []
  const pages = world.list(undefined, { pages: true })
  const after = new LinkIndex(linkTargets(null, pages))
  const changed: string[] = []
  for (const e of pages) {
    if (!e.body.includes('[[')) continue
    let out = e.body
    for (const l of parseWikiLinks(e.body).reverse()) {
      const was = before.resolve(l.target)
      const id = was && now.get(was.id)
      if (!was || !id || after.resolve(l.target)?.id === id) continue
      const to = after.get(id)
      if (!to) continue
      const name = linkNameFor(to, after)
      const heading = l.heading ? `#${l.heading}` : ''
      // Words that only said its old name say the new one; the writer's own stay.
      const words = l.alias === was.title ? to.title : l.alias
      const bar = e.body.slice(l.from, l.to).includes('\\|') ? '\\|' : '|'
      const shown = words === null || words === name ? '' : `${bar}${words}`
      out = `${out.slice(0, l.from)}[[${name}${heading}${shown}]]${out.slice(l.to)}`
    }
    if (out === e.body) continue
    // The page was not opened by the writer: its front matter stays as it is.
    await world.update(e.id, {}, out, { asIs: true })
    changed.push(e.id)
  }
  return changed
}

/** Entries as link targets; `path` is the entry file's path. */
export interface EntryLike {
  id: string
  kind: string
  name: string
  aliases: string[]
  path: string
  body: string
  /** The entry's front matter, when the caller has it: `relink` follows the links in it. */
  data?: Record<string, unknown>
}

const noMd = (p: string) => p.replace(/\.md$/i, '')

/** Everything a link can reach: entries first, then notes, then scenes. */
export function linkTargets(vault: Vault | null, entries: EntryLike[]): LinkTarget[] {
  const doc = (n: BinderNode, kind: LinkKind): LinkTarget => ({
    id: n.id,
    kind,
    title: n.title,
    path: noMd(n.path),
    aliases: [],
  })
  return [
    ...entries.map((e) => ({
      id: e.id,
      kind: 'entry' as const,
      title: e.name,
      path: noMd(e.path),
      aliases: e.aliases,
      entryKind: e.kind,
    })),
    ...(vault ? allNotes(vault.notes).map((n) => doc(n, 'note')) : []),
    ...(vault ? vault.scenes().map((n) => doc(n, 'scene')) : []),
  ]
}

/** Every text that can hold links: scenes, notes, then entries. */
export function linkSources(vault: Vault | null, entries: EntryLike[]): LinkSource[] {
  return [
    ...(vault ? vault.scenes() : []).map((n) => ({
      id: n.id,
      kind: 'scene' as const,
      title: n.title,
      body: vault!.bodyOf(n.id),
    })),
    ...(vault ? allNotes(vault.notes) : []).map((n) => ({
      id: n.id,
      kind: 'note' as const,
      title: n.title,
      body: vault!.bodyOf(n.id),
      links: noteLinks(n),
    })),
    ...entries.map((e) => ({ id: e.id, kind: 'entry' as const, title: e.name, body: e.body })),
  ]
}

const SNIPPET = 60

/** The line around `from..to`, shortened, with links shown as their words. */
function snippetAt(body: string, from: number, to: number): string {
  const start = body.lastIndexOf('\n', from - 1) + 1
  const endAt = body.indexOf('\n', to)
  const end = endAt < 0 ? body.length : endAt
  let a = Math.max(start, from - SNIPPET)
  let b = Math.min(end, to + SNIPPET)
  // Whole words at the cuts.
  if (a > start) a = body.indexOf(' ', a) + 1 || a
  if (b < end) b = body.lastIndexOf(' ', b) > to ? body.lastIndexOf(' ', b) : b
  const text = body
    .slice(a, b)
    .replace(LINK, (m, bang: string) => {
      if (bang) return m
      const [l] = parseWikiLinks(m)
      return l ? linkText(l) : m
    })
    .replace(/^#+\s+|^>\s*|^[-*+]\s+/, '')
    .trim()
  return `${a > start ? '…' : ''}${text}${b < end ? '…' : ''}`
}

/** For each target id, what links to it, in the order of `sources`. */
export function backlinks(sources: LinkSource[], index: LinkIndex): Map<string, Backlink[]> {
  const out = new Map<string, Backlink[]>()
  const push = (id: string, b: Backlink) => {
    const list = out.get(id)
    if (list) list.push(b)
    else out.set(id, [b])
  }
  for (const s of sources) {
    const seen = new Map<string, Backlink>()
    for (const l of parseWikiLinks(s.body)) {
      const t = index.resolve(l.target)
      if (!t || t.id === s.id) continue
      const had = seen.get(t.id)
      if (had) had.count++
      else
        seen.set(t.id, {
          id: s.id,
          kind: s.kind,
          title: s.title,
          count: 1,
          snippet: snippetAt(s.body, l.from, l.to),
        })
    }
    for (const id of s.links ?? [])
      if (!seen.has(id) && id !== s.id)
        seen.set(id, { id: s.id, kind: s.kind, title: s.title, count: 0, snippet: '' })
    for (const [id, b] of seen) push(id, b)
  }
  return out
}

/** Spans where a name is not a mention: links, private notes, Markdown links and citations. */
const SKIP =
  /\[\[[^\]\n]*\]\]|%%[\s\S]*?%%|\[[^\]\n]*\]\([^)\n]*\)|\[@[^\]\n]*\]|^---\n[\s\S]*?\n---/gm

function skipped(body: string): [number, number][] {
  return [...body.matchAll(SKIP)].map((m) => [m.index, m.index + m[0].length])
}

/** The target's name or aliases written as plain text in other documents. */
export function unlinkedMentions(t: LinkTarget, sources: LinkSource[]): UnlinkedMention[] {
  // A scene's or note's title must be a name, not a common word: three letters and a capital.
  const names = t.kind === 'entry' ? [t.title, ...t.aliases] : [t.title]
  const usable = names.filter((n) => t.kind === 'entry' || (n.length >= 3 && /\p{Lu}/u.test(n)))
  const m = mentionMatcher([{ id: t.id, name: usable[0] ?? '', aliases: usable.slice(1) }])
  if (!m.regex) return []
  const out: UnlinkedMention[] = []
  for (const s of sources) {
    if (s.id === t.id) continue
    const skip = skipped(s.body)
    for (const hit of findMentions(s.body, m)) {
      if (skip.some(([a, b]) => hit.from < b && hit.to > a)) continue
      out.push({
        id: s.id,
        kind: s.kind,
        title: s.title,
        from: hit.from,
        to: hit.to,
        text: hit.text,
        snippet: snippetAt(s.body, hit.from, hit.to),
      })
    }
  }
  return out
}

/**
 * Turns plain mentions in a text into links to `t`: `Mara` becomes `[[Mara Vey|Mara]]`. Only the
 * spans given are changed, and only while they still hold the words they held. Returns the new
 * text and how many links were made.
 */
export function linkMentions(
  body: string,
  spans: Pick<UnlinkedMention, 'from' | 'to' | 'text'>[],
  t: LinkTarget,
  index: LinkIndex,
): { body: string; count: number } {
  let out = body
  let count = 0
  for (const s of [...spans].sort((a, b) => b.from - a.from)) {
    if (out.slice(s.from, s.to) !== s.text) continue
    out = `${out.slice(0, s.from)}${wikilinkFor(t, index, s.text)}${out.slice(s.to)}`
    count++
  }
  return { body: out, count }
}

/**
 * After a rename: links to any of `from` (titles or file names) point to `to`, keeping their
 * heading and words. Returns the new text and how many links changed.
 */
export function renameLinks(
  body: string,
  from: string[],
  to: string,
): { body: string; count: number } {
  const olds = new Set(from.filter(Boolean).map(key))
  const oldBare = new Set(from.filter(Boolean).map(bare))
  let out = body
  let count = 0
  for (const l of parseWikiLinks(body).reverse()) {
    const k = key(l.target)
    if (!olds.has(k) && !oldBare.has(bare(l.target))) continue
    const raw = body.slice(l.from + 2, l.to - 2)
    const rest = raw.slice(raw.search(/[#|]|$/))
    // A new title with "#", "|" or brackets cannot be a link's target as it is: "[[Draft #2]]"
    // reads as the heading "2" of "Draft". The link is written to the title without those signs
    // (`LinkIndex` finds it), and shows the title unless it already shows other words.
    const shown = UNSAFE.test(to) && !rest.includes('|') ? `|${to.replace(/[[\]|]+/g, ' ')}` : ''
    const target = UNSAFE.test(to) ? linkable(to) : to
    out = `${out.slice(0, l.from)}[[${target}${rest}${shown}]]${out.slice(l.to)}`
    count++
  }
  return { body: out, count }
}

/** The names a document or entry was reachable by, for `renameLinks`. */
export function namesOf(t: { title: string; path: string }): string[] {
  const file = t.path.split('/').pop() ?? ''
  return [...new Set([t.title, noMd(file)])]
}

/**
 * Rewrites the links to a renamed scene, note or entry in every scene and note of the vault and
 * every entry of the World. Returns the ids of the documents changed.
 */
export async function relink(
  vault: Vault | null,
  world: {
    list(kind?: undefined, opts?: { pages?: boolean }): EntryLike[]
    update(
      id: string,
      patch: Record<string, unknown>,
      body?: string,
      opts?: { asIs?: boolean },
    ): Promise<unknown>
    /** A Carnet's World follows the links to a renamed page itself, by page (`relinkPages`). */
    carnet?: boolean
  } | null,
  from: string[],
  to: string,
): Promise<string[]> {
  if (!from.some((f) => key(f) !== key(to))) return []
  const changed: string[] = []
  for (const n of vault?.documents() ?? []) {
    const r = renameLinks(vault!.bodyOf(n.id), from, to)
    // A scene's POV, cast and place are links too, in its front matter.
    const fields = renamedFields(n.meta, from, to)
    if (!r.count && !Object.keys(fields).length) continue
    await vault!.saveScene(n.id, r.body, fields, { record: false })
    changed.push(n.id)
  }
  // Pages too (a mind map's ideas, a diagram's notes, every page of a Carnet): links in them follow.
  for (const e of world?.list(undefined, { pages: true }) ?? []) {
    // In a Carnet two pages may share a name: the links in the text followed the page itself
    // when it was renamed, and a rename by name would take the other page's links too.
    const r = world!.carnet ? { body: e.body, count: 0 } : renameLinks(e.body, from, to)
    // So are an entry's relations (`to: "[[Name]]"`) and its fields that name other entries.
    const fields = renamedFields(e.data ?? {}, from, to)
    const some = Object.keys(fields).length > 0
    if (!r.count && !some) continue
    // Only its links changed: its front matter stays as it was.
    await world!.update(e.id, fields, r.count ? r.body : undefined, some ? {} : { asIs: true })
    changed.push(e.id)
  }
  return changed
}

/** The front matter fields whose links change with a rename, with their new values. */
function renamedFields(
  data: Record<string, unknown>,
  from: string[],
  to: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(data)) {
    if (k === 'id' || k === 'type') continue
    const next = renamedValue(v, from, to)
    if (next !== undefined) out[k] = next
  }
  return out
}

/** A value with its links renamed, at any depth; `undefined` when it holds none of them. */
function renamedValue(v: unknown, from: string[], to: string): unknown {
  if (typeof v === 'string') {
    const r = renameLinks(v, from, to)
    return r.count ? r.body : undefined
  }
  if (Array.isArray(v)) {
    const next = v.map((x: unknown) => renamedValue(x, from, to))
    return next.some((x) => x !== undefined)
      ? next.map((x, i) => (x === undefined ? (v[i] as unknown) : x))
      : undefined
  }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const next = renamedFields(v as Record<string, unknown>, from, to)
    return Object.keys(next).length ? { ...v, ...next } : undefined
  }
  return undefined
}
