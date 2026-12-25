import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import { LANGUAGES, type Language } from '../language'
import { parseFile, serializeFile } from '../vault/frontmatter'

// A book template in two languages saved again from a book, which has one
// (docs/templates/README.md, “Two languages”). The book's files say what the template is now in the
// book's language; the other language's files are the template's as they stand, with what changed
// in the book that has no language. The rules, file by file, are in docs/templates/README.md, "Two
// languages".

/**
 * The files of a book template that come in two languages: each is read in French from `<name>.fr`
 * when there is one (`template.fr.md`, `binder.fr.yaml`, `kinds/<id>.fr.md`,
 * `styles/<id>.fr.json`…). The chapter, scene, entry and note templates it carries come from the
 * book's `Templates/` in both languages already, and are not merged.
 */
const PAIRED =
  /^(?:template\.md|binder\.yaml|outline\.yaml|labels\.yaml|compile\.yaml|kinds\/[^/]+\.md|styles\/[^/]+\.json)$/

/** `binder.yaml` → `binder.fr.yaml`. */
export const frenchFileOf = (path: string) => fileIn(path, 'fr')

/** A paired file's name in a language: `binder.yaml` in English, `binder.de.yaml` in German. */
export const fileIn = (path: string, language: Language) =>
  language === 'en' ? path : path.replace(/\.(md|ya?ml|json)$/, `.${language}.$1`)

/**
 * The keys whose text is in a language: kept from the other language's file even where the book
 * changed it, since the book cannot say what the change is in that language.
 */
const WORDED = new Set([
  'name',
  'title',
  'description',
  'category',
  'synopsis',
  'tip',
  'question',
  'why',
  'placeholder',
  'text',
  'expect',
  'trap',
  'pivot',
  'prompt',
  'label',
  'spark',
  'options',
  'statuses',
  'labels',
])

/**
 * In `binder.yaml`, the keys of a scene that name something by its name in the language: a label,
 * a status, keywords and plotlines by their names in `labels.yaml` and `outline.yaml`, a beat by its
 * name in the structure. One the book did not change keeps the other language's; one it changed is
 * read through the names of the other files (`Names`), else stays as the book wrote it.
 */
const NAMING = new Set(['label', 'status', 'keywords', 'plotlines', 'beat'])

/**
 * What a book cannot hold of a binder scene, so Save project as template never writes it: kept from
 * the template as it stands for a scene the book still has (its scene template, the answers its
 * questions take, its field values and the fields they need).
 */
const HELD = ['template', 'answers', 'values', 'field_defs'] as const

/** A name in the book's language → the same thing's name in the other language. */
type Names = Map<string, string>

type Tree = unknown
type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)
/** The same data, whatever the order of its keys. */
const canonical = (x: unknown): unknown =>
  Array.isArray(x)
    ? x.map(canonical)
    : isObj(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, canonical(x[k])]),
        )
      : x
const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

/** What identifies an item of a list across versions: its id, slot or key, and its words. */
function identity(x: unknown): { id?: string; words: string } {
  if (!isObj(x)) return { words: typeof x === 'string' ? x : JSON.stringify(x) }
  const k = (['id', 'slot', 'key'] as const).find((k) => typeof x[k] === 'string' && x[k])
  const w = (['title', 'name'] as const).find((k) => typeof x[k] === 'string')
  return {
    ...(k ? { id: `${k}:${x[k] as string}` } : {}),
    words: w ? (x[w] as string) : JSON.stringify(x),
  }
}

/**
 * Which item of `before` each item of `now` is, both in one language: by id, slot or key, else by
 * its words in order (the longest common run), and an item renamed in place, between the same
 * neighbours, is the one it replaced. An item with none is new.
 */
export function alignItems(now: readonly unknown[], before: readonly unknown[]): (number | null)[] {
  const out: (number | null)[] = now.map(() => null)
  const ids = new Map<string, number>()
  before.forEach((x, j) => {
    const id = identity(x).id
    if (id && !ids.has(id)) ids.set(id, j)
  })
  const taken = new Set<number>()
  now.forEach((x, i) => {
    const id = identity(x).id
    const j = id ? ids.get(id) : undefined
    if (j !== undefined && !taken.has(j)) {
      out[i] = j
      taken.add(j)
    }
  })
  // The rest by their words: the longest common subsequence, then the gaps paired in order.
  const a = now.flatMap((_, i) => (out[i] === null ? [i] : []))
  const b = before.flatMap((_, j) => (taken.has(j) ? [] : [j]))
  const word = (x: unknown) => identity(x).words
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i]![j] =
        word(now[a[i]!]) === word(before[b[j]!])
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const pairs: [number, number][] = []
  for (let i = 0, j = 0; i < a.length && j < b.length;)
    if (word(now[a[i]!]) === word(before[b[j]!])) pairs.push([i++, j++])
    else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) i++
    else j++
  // Between two matches (or the ends), the unmatched of each side are paired one for one.
  let pi = 0
  let pj = 0
  for (const [mi, mj] of [...pairs, [a.length, b.length] as [number, number]]) {
    for (let k = 0; pi + k < mi && pj + k < mj; k++) out[a[pi + k]!] = b[pj + k]!
    if (mi < a.length) out[a[mi]!] = b[mj]!
    pi = mi + 1
    pj = mj + 1
  }
  return out
}

/**
 * The item of `other` that is each item of `before`: the same list in two languages, by id, slot or
 * key, else by place, as a translation keeps the order.
 */
function alignLanguages(before: readonly unknown[], other: readonly unknown[]): (number | null)[] {
  const ids = new Map<string, number>()
  other.forEach((x, j) => {
    const id = identity(x).id
    if (id) ids.set(id, j)
  })
  return before.map((x, j) => {
    const id = identity(x).id
    if (id && ids.has(id)) return ids.get(id)!
    return j < other.length && !identity(other[j]).id ? j : null
  })
}

interface MergeRules {
  /** Keys that name something in the language, read through `names`. */
  naming?: ReadonlySet<string>
  names?: Names
}

/** `x` with every name it holds under a naming key read through `names` (an item that is new). */
function renamed(x: Tree, rules: MergeRules, key?: string): Tree {
  if (key && rules.naming?.has(key)) {
    if (typeof x === 'string') return rules.names?.get(x) ?? x
    if (Array.isArray(x))
      return x.map((y) => (typeof y === 'string' ? (rules.names?.get(y) ?? y) : y))
  }
  if (Array.isArray(x)) return x.map((y) => renamed(y, rules, key))
  if (isObj(x))
    return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, renamed(y, rules, k)]))
  return x
}

/** The lists of a binder whose items can be a title alone: `- Storm` is `{ title: Storm }`. */
const TITLED = new Set(['parts', 'chapters', 'scenes', 'notes'])
const asItem = (x: unknown, key?: string) =>
  typeof x === 'string' && key && TITLED.has(key) ? { title: x } : x
const asWritten = (x: unknown, key?: string) =>
  key && TITLED.has(key) && isObj(x) && Object.keys(x).length === 1 && typeof x.title === 'string'
    ? x.title
    : x

/**
 * `now` (the book's, in its language) with the other language's words: what the book did not change
 * is `other` as it was; in what it changed, a worded key keeps `other`'s text, a naming key is read
 * through the names, and anything else is the book's. `before` is the template as it was in the
 * book's language, which says what changed.
 */
function mergeTree(now: Tree, before: Tree, other: Tree, rules: MergeRules, key?: string): Tree {
  if (other === undefined) return renamed(now, rules, key)
  if (before !== undefined && same(now, before)) return other
  if (key && rules.naming?.has(key)) return renamed(now, rules, key)
  if (Array.isArray(now)) {
    if (!Array.isArray(before) || !Array.isArray(other)) return renamed(now, rules, key)
    const n = now.map((x) => asItem(x, key))
    const b = before.map((x) => asItem(x, key))
    const o = other.map((x) => asItem(x, key))
    const toBefore = alignItems(n, b)
    const toOther = alignLanguages(b, o)
    return n.map((x, i) => {
      const j = toBefore[i]
      const k = j === null || j === undefined ? null : toOther[j]
      return asWritten(
        k === null || k === undefined
          ? renamed(x, rules, key)
          : mergeTree(x, b[j!], o[k], rules, key),
        key,
      )
    })
  }
  if (isObj(now)) {
    if (!isObj(before) || !isObj(other)) return renamed(now, rules, key)
    return Object.fromEntries(
      Object.entries(now).map(([k, x]) => [k, mergeTree(x, before[k], other[k], rules, k)]),
    )
  }
  if (key && WORDED.has(key) && typeof now === 'string' && typeof other === 'string') return other
  return now
}

/** A YAML file's data; null when it is not one. */
function readYaml(text: string | undefined): unknown {
  if (text === undefined) return undefined
  try {
    return parseYaml(text) ?? {}
  } catch {
    return null
  }
}

/** The names `now` gives the things of a list, mapped to the other language's for those it kept. */
function namesOf(now: unknown, before: unknown, other: unknown, into: Names) {
  if (!Array.isArray(now) || !Array.isArray(before) || !Array.isArray(other)) return
  const toBefore = alignItems(now, before)
  const toOther = alignLanguages(before, other)
  const nameOf = (x: unknown) =>
    typeof x === 'string' ? x : isObj(x) && typeof x.name === 'string' ? x.name : null
  now.forEach((x, i) => {
    const j = toBefore[i]
    const k = j === null || j === undefined ? null : toOther[j]
    const a = nameOf(x)
    const b = k === null || k === undefined ? null : nameOf(other[k])
    if (a && b && !into.has(a)) into.set(a, b)
  })
}

/**
 * `binder.yaml` as the book wrote it, with what a book cannot hold of each scene it still has
 * (`HELD`) from the template as it stands (`before`, the same language).
 */
function withHeld(now: unknown, before: unknown): unknown {
  if (!isObj(now) || !isObj(before)) return now
  const folders = (n: unknown, b: unknown): unknown => {
    if (!Array.isArray(n) || !Array.isArray(b)) return n
    const to = alignItems(n, b)
    return n.map((f, i) => {
      const was = to[i] === null ? undefined : b[to[i]!]
      if (!isObj(f) || !isObj(was)) return f
      const out: Obj = { ...f }
      if (Array.isArray(f.chapters)) out.chapters = folders(f.chapters, was.chapters)
      const scenes = was.scenes
      if (Array.isArray(f.scenes) && Array.isArray(scenes)) {
        const at = alignItems(f.scenes, scenes)
        out.scenes = f.scenes.map((s, k) => {
          const w: unknown = at[k] === null ? undefined : scenes[at[k]!]
          if (!isObj(w)) return s
          const kept = Object.fromEntries(
            HELD.flatMap((h) => (w[h] !== undefined ? [[h, w[h]]] : [])),
          )
          if (!Object.keys(kept).length) return s
          return { ...(isObj(s) ? s : { title: s }), ...kept }
        })
      }
      return out
    })
  }
  return {
    ...now,
    ...(Array.isArray(now.parts) ? { parts: folders(now.parts, before.parts) } : {}),
    ...(Array.isArray(now.chapters) ? { chapters: folders(now.chapters, before.chapters) } : {}),
  }
}

/** Front matter and body with `data`'s keys, and no other key `was` had. */
function withData(data: Obj, was: ReturnType<typeof parseFile>): string {
  const gone = Object.fromEntries(
    Object.keys(was.data).flatMap((k) => (k in data ? [] : [[k, undefined]])),
  )
  return serializeFile({ ...gone, ...data }, was.body, was.yaml)
}

/**
 * One file in the other language: `now` (the book's), `before` (the template's in the book's
 * language) and `other` (the template's in the other language), each as its text. A Markdown
 * file keeps the other language's body.
 */
function otherFile(path: string, now: string, before: string, other: string, names: Names): string {
  if (now === before) return other
  if (/\.md$/.test(path)) {
    const o = parseFile(other)
    const data = mergeTree(parseFile(now).data, parseFile(before).data, o.data, {}) as Obj
    return same(data, o.data) ? other : withData(data, o)
  }
  if (/\.json$/.test(path)) {
    try {
      const data = mergeTree(JSON.parse(now), JSON.parse(before), JSON.parse(other), {})
      return `${JSON.stringify(data, null, 2)}\n`
    } catch {
      return other
    }
  }
  const n = readYaml(now)
  const b = readYaml(before)
  const o = readYaml(other)
  if (n === null || b === null || o === null) return other
  const rules: MergeRules = path === 'binder.yaml' ? { naming: NAMING, names } : {}
  const data = mergeTree(n, b, o, rules)
  // Unchanged in that language: the file as its writer wrote it.
  return same(data, o) ? other : stringifyYaml(data, { lineWidth: 0 })
}

/**
 * A book template's files saved from a book (`bookTemplateFiles`, in the book's `language`, every
 * file under its own name) over the same template as it stands (`before`, both languages), so the
 * other language is not lost (docs/templates/README.md, "Two languages"):
 *
 * - the book's language is the book's files, under the `.fr` names in a French book;
 * - the other language is the template's own files, with every change that has no language: the
 *   ids, lists and order of what the book kept, added or removed, its defaults, subtemplates and
 *   targets. Its worded keys keep their text, where the book changed them too: the book cannot say
 *   what a new name is in the other language. What the book added is in its language there too,
 *   until someone writes the other;
 * - a file the book no longer has goes in both languages; one the template had in one language is
 *   left so;
 * - with `madeFrom` (the book was made from this template), what a book cannot hold of a scene it
 *   still has (its scene template, its answers and values) is kept, in both languages.
 *
 * A template in one language is the book's files, as before.
 */
export function mergeTemplateLanguages(
  before: Readonly<Record<string, string>>,
  now: Readonly<Record<string, string>>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  o: { madeFrom?: boolean } = {},
): Record<string, string> {
  const out: Record<string, string> = { ...now }
  if (o.madeFrom && now['binder.yaml'] !== undefined) {
    const was = before[fileIn('binder.yaml', language)] ?? before['binder.yaml']
    const n = readYaml(now['binder.yaml'])
    const b = readYaml(was)
    const held = withHeld(n, b)
    if (n && b && !same(held, n)) out['binder.yaml'] = stringifyYaml(held, { lineWidth: 0 })
  }
  const others = LANGUAGES.filter(
    (l) => l !== 'en' && before[fileIn('template.md', l)] !== undefined,
  )
  const two = before['template.md'] !== undefined && others.length > 0
  if (!two) return out
  const mine = (path: string) => fileIn(path, language)
  // Every language of the template other than the book's: English included when the book's is not.
  const theirs = [...(language === 'en' ? [] : (['en'] as Language[])), ...others].filter(
    (l) => l !== language,
  )
  // The names the other files give, for a binder's scenes: labels, statuses, keywords, lanes; one
  // map for each other language.
  const names = new Map<Language, Names>(theirs.map((l) => [l, new Map()]))
  for (const file of ['labels.yaml', 'outline.yaml']) {
    const n = readYaml(out[file])
    const b = readYaml(before[mine(file)] ?? before[file])
    if (!isObj(n) || !isObj(b)) continue
    for (const l of theirs) {
      const x = readYaml(before[fileIn(file, l)])
      if (!isObj(x)) continue
      for (const list of ['labels', 'statuses', 'keywords', 'lanes'])
        namesOf(n[list], b[list], x[list], names.get(l)!)
    }
  }
  for (const path of Object.keys(now)) {
    if (
      !PAIRED.test(path) ||
      LANGUAGES.some((l) => l !== 'en' && now[fileIn(path, l)] !== undefined)
    )
      continue
    const text = out[path]!
    // In the book's language, read as the template had it: its own file, else the one file.
    const was = before[mine(path)] ?? before[path]
    if (language !== 'en') {
      // A file the template did not have is the book's alone, read in every language.
      if (before[path] === undefined) continue
      out[mine(path)] = text
    }
    for (const l of theirs) {
      const other = before[fileIn(path, l)]
      if (other === undefined) continue
      out[fileIn(path, l)] =
        was === undefined ? other : otherFile(path, text, was, other, names.get(l)!)
    }
  }
  return out
}
