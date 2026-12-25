import { ACCENTS, devanagariPattern } from './marks'
import { sceneInfo } from './meta'
import { plainLines } from './signals'
import type { BinderNode, Snapshot, Vault } from './vault/vault'
import type { World } from './world/world'

/**
 * Lower case, accents removed, curly apostrophes made straight: "Élise’s" → "elise's". Hindi loses
 * its nukta, and its two nasal marks are one (foldIndic).
 */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(ACCENTS, '')
    .replace(/\u0901/g, '\u0902')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
}

/**
 * `fold` one character at a time, curly double quotes made straight too, keeping where each folded
 * character came from: `map[i]` is its place in `s`. Positions found in the folded text map back
 * even where folding changes the length.
 */
export function foldMapped(s: string): { text: string; map: number[] } {
  let text = ''
  const map: number[] = []
  for (let i = 0; i < s.length; i++) {
    const f = fold(s[i]!.replace(/[“”]/g, '"'))
    for (let k = 0; k < f.length; k++) map.push(i)
    text += f
  }
  return { text, map }
}

/**
 * Which occurrence of `q` in a scene's text as it reads, ignoring case and accents, is the one at
 * or after `at` in its Markdown (a hit's `offset`): the editor counts on that text. Read only when
 * a hit is opened, as it walks the whole scene.
 */
export function occurrenceIn(md: string, q: string, at: number): number {
  const v = visibleText(md)
  const f = foldMapped(v.text)
  const needle = foldMapped(q.trim()).text
  let n = 0
  for (let i = f.text.indexOf(needle); i >= 0; i = f.text.indexOf(needle, i + 1), n++)
    if (v.map[f.map[i]!]! >= at) return n
  return 0
}

export interface SearchHit {
  id: string
  kind: BinderNode['kind']
  title: string
  /** Where the document sits, e.g. "Chapter 3". */
  where: string
  /** `title` when the title matched, else the matching text around the first hit. */
  match: 'title' | 'synopsis' | 'text'
  snippet: string
  /** Index of the hit inside `snippet`, and its length, for highlighting. */
  at: number
  length: number
  count: number
  /** For a match in the text: where the snippet's hit sits in the Markdown (see `occurrenceIn`). */
  offset?: number
}

const SNIPPET = 48

/**
 * Searches titles, synopses and text of every scene and note, ignoring case and accents. Title
 * matches come first. Runs on the in-memory text, so it stays well under 300 ms on a long book.
 */
export function searchVault(vault: Vault, query: string, limit = 50): SearchHit[] {
  const q = fold(query.trim())
  if (!q) return []
  // A hit in the text keeps its text: its snippet is worked out for the hits returned only.
  const out: { hit: SearchHit; rank: number; body?: string }[] = []
  for (const n of vault.documents()) {
    const parent = vault.parentOf(n.id)
    const where =
      parent && parent.id !== vault.manuscript.id && parent.id !== vault.notes.id
        ? parent.title
        : ''
    const title = fold(n.title)
    const body = vault.bodyOf(n.id)
    // As the reader sees it: the snippet shows it, and where the match is counts in it.
    const synopsis = plainLines(sceneInfo(n).synopsis)
    const textFold = fold(body)
    let count = 0
    for (let i = textFold.indexOf(q); i >= 0; i = textFold.indexOf(q, i + q.length)) count++
    const base = { id: n.id, kind: n.kind, title: n.title, where, count }
    const ti = title.indexOf(q)
    if (ti >= 0) {
      out.push({
        hit: { ...base, match: 'title', snippet: n.title, at: ti, length: q.length },
        rank: ti === 0 ? 0 : 1,
      })
      continue
    }
    const si = fold(synopsis).indexOf(q)
    if (si >= 0) {
      out.push({
        hit: { ...base, match: 'synopsis', snippet: synopsis, at: si, length: q.length },
        rank: 2,
      })
      continue
    }
    const bi = textFold.indexOf(q)
    if (bi >= 0) {
      // fold() keeps string length for Latin text, so positions map back to the original.
      out.push({
        hit: { ...base, match: 'text', snippet: '', at: 0, length: 0, offset: bi },
        rank: 3,
        body,
      })
    }
  }
  return out
    .sort((a, b) => a.rank - b.rank || b.hit.count - a.hit.count)
    .slice(0, limit)
    .map((o) =>
      o.body === undefined
        ? o.hit
        : { ...o.hit, ...snippetAround(o.body, o.hit.offset!, q.length) },
    )
}

/**
 * The words around a hit in a text's Markdown, as they read (`visibleText`): a result's row shows
 * no tag, sign of emphasis or link address. Only the text near the hit is read, never all of it:
 * this runs for each result at each key.
 */
function snippetAround(
  body: string,
  at: number,
  length: number,
): Pick<SearchHit, 'snippet' | 'at' | 'length'> {
  const near = 4 * SNIPPET
  let from = Math.max(0, at - near)
  // From the start of a line when one is close, so a heading's signs or a list's dash are known
  // for what they are.
  const line = body.lastIndexOf('\n', from) + 1
  if (from - line <= near) from = line
  const part = body.slice(from, at + length + near)
  const { map } = visibleText(part)
  // The hit as it reads: from the first character shown at or after its start to its end.
  const shown = (i: number) => {
    const k = map.findIndex((m) => m >= i - from)
    return k < 0 ? map.length : k
  }
  const first = shown(at)
  const last = Math.max(first, shown(at + length))
  const start = Math.max(0, first - SNIPPET)
  const end = Math.min(map.length, last + SNIPPET)
  const read = (a: number, b: number) => {
    let out = ''
    for (let k = a; k < b; k++) out += part[map[k]!]
    return out
  }
  const lead = from > 0 || start > 0 ? '…' : ''
  const pre = read(start, first).replace(/\s+/g, ' ')
  const hit = read(first, last)
  const tail = from + part.length < body.length || end < map.length ? '…' : ''
  return {
    snippet: `${lead}${pre}${hit}${read(last, end).replace(/\s+/g, ' ')}${tail}`,
    at: lead.length + pre.length,
    length: hit.length,
  }
}

/** A text's Markdown as it reads (`visibleText`), in the writer's own characters. */
export function textAsRead(md: string): string {
  const { map } = visibleText(md)
  let out = ''
  for (const i of map) out += md[i]
  return out
}

// ---------------------------------------------------------------- find and replace

export type FindScope =
  | { kind: 'manuscript' }
  | { kind: 'notes' }
  | { kind: 'all' }
  | { kind: 'folder'; id: string }
  | { kind: 'scene'; id: string }

export interface FindOptions {
  query: string
  caseSensitive?: boolean
  wholeWord?: boolean
  regex?: boolean
  scope?: FindScope
}

export interface FindMatch {
  from: number
  to: number
  text: string
  /** The line around the match, with the match at `at`. */
  context: string
  at: number
}

export interface FindResult {
  id: string
  title: string
  matches: FindMatch[]
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A scene's text as the writer reads it, each character's place in the Markdown kept. */
export interface VisibleText {
  text: string
  /** `map[i]` is where character `i` of `text` sits in the Markdown. */
  map: number[]
}

/**
 * The text of a scene's Markdown as it reads in the editor: no emphasis markers, link addresses,
 * image paths, footnote calls, HTML tags, CriticMarkup delimiters or line-start syntax; a
 * wikilink reads as its label. Footnote text stays (it is the writer's), without its `[^1]:`.
 * Curly quotes read as straight ones, so either finds both.
 */
export function visibleText(md: string): VisibleText {
  let text = ''
  const map: number[] = []
  const put = (i: number) => {
    const c = md[i]!
    text += /[‘’]/.test(c) ? "'" : /[“”]/.test(c) ? '"' : c
    map.push(i)
  }
  let i = 0
  let fenced = false
  while (i < md.length) {
    const lineStart = i === 0 || md[i - 1] === '\n'
    if (lineStart) {
      const line = md.slice(i, md.indexOf('\n', i) < 0 ? md.length : md.indexOf('\n', i))
      if (/^(```|~~~)/.test(line)) {
        fenced = !fenced
        i += line.length
        continue
      }
      if (!fenced) {
        const prefix =
          /^(?:\s*>\s?)*(?:\[![\w-]+\]\s*|#{1,6}\s+|\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|\[\^[^\]\s]+\]:\s*)?/.exec(
            line,
          )![0]
        i += prefix.length
        if (i >= md.length) break
      }
    }
    if (fenced) {
      put(i++)
      continue
    }
    const rest = md.slice(i, i + 3)
    const c = md[i]!
    if (c === '\\' && i + 1 < md.length && /[!-/:-@[-`{-~]/.test(md[i + 1]!)) {
      put(i + 1)
      i += 2
      continue
    }
    // Images: the alt text only.
    const img = /^!\[([^\]]*)\]\([^)]*\)(\{[^}]*\})?/.exec(md.slice(i, i + 400))
    if (img) {
      for (let k = 0; k < img[1]!.length; k++) put(i + 2 + k)
      i += img[0].length
      continue
    }
    // Footnote calls go; a link's address goes, its text stays.
    const fn = /^\[\^[^\]\s]+\]/.exec(md.slice(i, i + 80))
    if (fn) {
      i += fn[0].length
      continue
    }
    const wiki = /^\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/.exec(md.slice(i, i + 200))
    if (wiki) {
      const label = wiki[2] ?? wiki[1]!
      const at = i + 2 + (wiki[2] !== undefined ? wiki[1]!.length + 1 : 0)
      for (let k = 0; k < label.length; k++) put(at + k)
      i += wiki[0].length
      continue
    }
    if (c === ']' && md[i + 1] === '(') {
      const end = md.indexOf(')', i)
      i = end < 0 ? i + 1 : end + 1
      continue
    }
    if (c === '[' && /^\[[^\]]*\]\(/.test(md.slice(i, i + 300))) {
      i++
      continue
    }
    if (/^(\{\+\+|\+\+\}|\{--|--\}|\{~~|~~\}|\{==|==\}|\{>>|<<\})/.test(rest)) {
      i += 3
      continue
    }
    if (
      rest.startsWith('~>') ||
      rest.startsWith('~~') ||
      rest.startsWith('==') ||
      rest.startsWith('%%')
    ) {
      i += 2
      continue
    }
    if (c === '<' && /^<\/?[a-zA-Z!][^>]*>/.test(md.slice(i, i + 200))) {
      i = md.indexOf('>', i) + 1
      continue
    }
    if (c === '*' || c === '`') {
      i++
      continue
    }
    // An underscore between letters is a letter of the word; elsewhere it is emphasis.
    if (
      c === '_' &&
      !(/[\p{L}\p{M}\p{N}]/u.test(md[i - 1] ?? '') && /[\p{L}\p{M}\p{N}]/u.test(md[i + 1] ?? ''))
    ) {
      i++
      continue
    }
    put(i++)
  }
  return { text, map }
}

/** Matches of a pattern in the visible text, with where they sit in the Markdown. */
function visibleMatches(md: string, re: RegExp) {
  const v = visibleText(md)
  const out: {
    from: number
    to: number
    text: string
    vFrom: number
    vTo: number
    m: RegExpExecArray
    /** The match and each of its groups as the text writes them (curly quotes and all). */
    groups: (string | undefined)[]
  }[] = []
  // With the place of each group (`d`), where the engine gives it.
  let places = re
  try {
    places = new RegExp(re.source, `${re.flags}d`)
  } catch {
    // An engine without it: the groups are then read from the straightened text.
  }
  const written = (from: number, to: number) => {
    let t = ''
    for (let k = from; k < to; k++) t += md[v.map[k]!]!
    return t
  }
  places.lastIndex = 0
  for (let m = places.exec(v.text); m; m = places.exec(v.text)) {
    if (!m[0]) {
      places.lastIndex++
      continue
    }
    const ix = (m as RegExpExecArray & { indices?: ([number, number] | undefined)[] }).indices
    out.push({
      groups: [...m].map((g, i) =>
        g === undefined ? undefined : ix?.[i] ? written(ix[i]![0], ix[i]![1]) : g,
      ),
      from: v.map[m.index]!,
      to: v.map[m.index + m[0].length - 1]! + 1,
      text: m[0],
      vFrom: m.index,
      vTo: m.index + m[0].length,
      m,
    })
  }
  return { v, out }
}

/** Builds the pattern for a search, or null when the query is empty or an invalid expression. */
export function findPattern(o: FindOptions): RegExp | null {
  if (!o.query) return null
  // The text is searched with its quotes made straight, so a pattern is too, regular
  // expression or not: "l’Aube", typed with the apostrophe the editor writes, finds "l’Aube".
  const q = o.query.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  const hindi = o.regex || o.caseSensitive ? null : devanagariPattern(q)
  let src = o.regex ? q : (hindi ?? escape(q))
  if (o.wholeWord) src = `(?<![\\p{L}\\p{M}\\p{N}_])(?:${src})(?![\\p{L}\\p{M}\\p{N}_])`
  try {
    return new RegExp(src, `gu${o.caseSensitive ? '' : 'i'}`)
  } catch {
    return null
  }
}

function inScope(vault: Vault, n: BinderNode, scope: FindScope): boolean {
  switch (scope.kind) {
    case 'all':
      return true
    case 'manuscript':
      return n.path.startsWith(`${vault.manuscript.path}/`)
    case 'notes':
      return n.path.startsWith(`${vault.notes.path}/`)
    case 'scene':
      return n.id === scope.id
    case 'folder': {
      const f = vault.node(scope.id)
      return !!f && n.path.startsWith(`${f.path}/`)
    }
  }
}

/** Every match in the documents in scope, in binder order. Front matter is never searched. */
export function findInVault(vault: Vault, o: FindOptions, max = 2000): FindResult[] {
  const re = findPattern(o)
  if (!re) return []
  const out: FindResult[] = []
  let total = 0
  for (const n of vault.documents()) {
    if (!inScope(vault, n, o.scope ?? { kind: 'manuscript' })) continue
    const matches = matchesIn(vault.bodyOf(n.id), re, max - total)
    total += matches.length
    if (matches.length) out.push({ id: n.id, title: n.title, matches })
    if (total >= max) break
  }
  return out
}

/** The matches in one text, on the text as it reads: not in link addresses or markup. */
function matchesIn(body: string, re: RegExp, max: number): FindMatch[] {
  const matches: FindMatch[] = []
  const { v, out: found } = visibleMatches(body, re)
  for (const f of found) {
    if (matches.length >= max) break
    const lineStart = Math.max(v.text.lastIndexOf('\n', f.vFrom - 1) + 1, f.vFrom - SNIPPET)
    const nl = v.text.indexOf('\n', f.vTo)
    const lineEnd = Math.min(nl < 0 ? v.text.length : nl, f.vTo + SNIPPET)
    matches.push({
      from: f.from,
      to: f.to,
      text: f.text,
      context: v.text.slice(lineStart, lineEnd),
      at: f.vFrom - lineStart,
    })
  }
  return matches
}

/**
 * Every match in a Carnet's pages, mind maps and whiteboards' notes included, by path
 * (docs/specs/2026-12-06-carnet.md, "Links and search"). Front matter is never searched.
 */
export function findInPages(world: World, o: FindOptions, max = 2000): FindResult[] {
  const re = findPattern(o)
  if (!re) return []
  const out: FindResult[] = []
  let total = 0
  const pages = world.list(undefined, { pages: true }).sort((a, b) => a.path.localeCompare(b.path))
  for (const e of pages) {
    const matches = matchesIn(e.body, re, max - total)
    total += matches.length
    if (matches.length) out.push({ id: e.id, title: e.name, matches })
    if (total >= max) break
  }
  return out
}

/**
 * Replaces in every page of a Carnet, each saved as the writer's own change (the history keeps
 * what it was). `changed` hears each page changed with its text before, to put it back.
 */
export async function replaceAllInPages(
  world: World,
  o: FindOptions,
  replacement: string,
  opts: { skip?: (id: string) => boolean; changed?: (id: string, before: string) => void } = {},
): Promise<number> {
  let n = 0
  for (const r of findInPages(world, o, Infinity)) {
    if (opts.skip?.(r.id)) continue
    const before = world.get(r.id)?.body
    if (before === undefined) continue
    const next = replaceIn(before, o, replacement)
    if (next === before) continue
    const saved = await world.savePage(r.id, next)
    opts.changed?.(saved.entry.id, before)
    n += r.matches.length
  }
  return n
}

/**
 * Applies a replacement to a scene's Markdown, on the text as it reads; `$1` groups work when the
 * search is a regular expression. The marks around a match stay: the new words take the place of
 * its first run of text, and emphasis left empty by the change goes. `only`: the match starting
 * there, as `findInVault` gave it.
 */
export function replaceIn(
  body: string,
  o: FindOptions,
  replacement: string,
  only?: { from: number; to: number },
): string {
  const re = findPattern(o)
  if (!re) return body
  const { v, out } = visibleMatches(body, re)
  let next = body
  for (const f of [...out].reverse()) {
    if (only && f.from !== only.from) continue
    // From what the search found: the match alone, read again, has no text for a lookbehind to
    // look at, and its quotes are not the ones the pattern was matched against.
    const rep = o.regex ? expandReplacement(replacement, f.groups, f.m.groups) : replacement
    // The match's characters in the Markdown, in runs with no markup between.
    const runs: [number, number][] = []
    for (let k = f.vFrom; k < f.vTo; k++) {
      const at = v.map[k]!
      const last = runs[runs.length - 1]
      if (last && last[1] === at) last[1] = at + 1
      else runs.push([at, at + 1])
    }
    for (const [i, [a, b]] of [...runs.entries()].reverse()) {
      if (i === 0) {
        next = next.slice(0, a) + rep + next.slice(b)
        continue
      }
      // A run emptied out takes the emphasis that wrapped it along.
      let lo = a
      let hi = b
      for (const mark of ['**', '__', '~~', '==', '*', '_'])
        if (
          next.slice(lo - mark.length, lo) === mark &&
          next.slice(hi, hi + mark.length) === mark
        ) {
          lo -= mark.length
          hi += mark.length
          break
        }
      next = next.slice(0, lo) + next.slice(hi)
      // The run was cut from the start or the end of an emphasis that keeps other words: its
      // mark must still touch a word, or "*cat sat*" less "cat" is "* sat*", asterisks and all.
      // A mark opens after a space or the start of the line, and closes before one.
      const opening = /(?:^|[\s(])(\*\*|__|~~|==|\*|_)$/.exec(next.slice(0, lo))?.[1]
      const gapAfter = /^[ \t]+/.exec(next.slice(lo))?.[0]
      const closing = /^(\*\*|__|~~|==|\*|_)(?=$|[\s.,;:!?)])/.exec(next.slice(lo))?.[1]
      const gapBefore = /[ \t]+$/.exec(next.slice(0, lo))?.[0]
      if (opening && gapAfter)
        next =
          next.slice(0, lo - opening.length) + gapAfter + opening + next.slice(lo + gapAfter.length)
      else if (closing && gapBefore)
        next =
          next.slice(0, lo - gapBefore.length) +
          closing +
          gapBefore +
          next.slice(lo + closing.length)
    }
  }
  return next
}

/**
 * A replacement with `$1`, `$&`, `$<name>` and `$$` filled in from a match's groups.
 */
export function expandReplacement(
  text: string,
  groups: (string | undefined)[],
  named?: Record<string, string | undefined>,
): string {
  return text.replace(/\$(\$|&|<([^>]*)>|\d{1,2})/g, (all: string, what: string, name?: string) => {
    if (what === '$') return '$'
    if (what === '&') return groups[0] ?? ''
    if (name !== undefined) return named ? (named[name] ?? '') : all
    // `$12` is group 12 when there is one, else group 1 and a "2".
    const n = Number(what)
    if (n >= 1 && n < groups.length) return groups[n] ?? ''
    const one = Number(what[0])
    return what.length === 2 && one >= 1 && one < groups.length
      ? (groups[one] ?? '') + what[1]!
      : all
  })
}

/**
 * Replaces every match in scope. Each changed document gets a snapshot first, named after the
 * replacement, so one Restore undoes it. Returns how many matches were replaced.
 */
export async function replaceAllInVault(
  vault: Vault,
  o: FindOptions,
  replacement: string,
  snapshotName: string,
  opts: {
    /** Documents to leave alone (locked scenes). */
    skip?: (id: string) => boolean
    /** Each document changed, with the snapshot taken of it first. */
    changed?: (id: string, snapshot: Snapshot) => void
  } = {},
): Promise<number> {
  let n = 0
  await vault.history.batch({ what: 'replace', label: o.query, detail: replacement }, async () => {
    for (const r of findInVault(vault, o, Infinity)) {
      if (opts.skip?.(r.id)) continue
      const body = vault.bodyOf(r.id)
      const next = replaceIn(body, o, replacement)
      if (next === body) continue
      const snap = await vault.takeSnapshot(r.id, snapshotName)
      await vault.saveScene(r.id, next)
      opts.changed?.(r.id, snap)
      n += r.matches.length
    }
  })
  return n
}
