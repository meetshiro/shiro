// Story screens: a social post, a dating profile, an email, search results, a news article, a
// review, a lock screen of notifications, a comment thread. Each is a special block whose first
// line names the kind and the (invented) app, and whose lines are fields, one per line:
//
//   > [!post] Pinwheel
//   > name: Maya Sorel
//   > handle: @maya.sorel
//   > time: 2h
//   > photo: the pier at dusk, her shoes in the frame
//   > picture: Pictures/pier.jpg
//   >
//   > first swim of the year. nobody tell my mother
//   >
//   > likes: 212 likes
//   >
//   > from: samwrites
//   > comment: you said you hated the sea
//
// A line with no key is the body. Keys are English in the file whatever the book's language; the
// values are the writer's words, printed as written ("212 likes", "Il y a 2 h"). A repeated part
// (a comment, a prompt, a result) starts again when one of its keys comes back. Every output draws
// the fields as real text, so a screen reflows, reads aloud and survives Kindle (docs/write/screens.md).
import type { Run } from './ast'
import { lines } from './runs'

export const SCREEN_KINDS = [
  'post',
  'profile',
  'email',
  'search',
  'news',
  'review',
  'notifications',
  'thread',
] as const
export type ScreenKind = (typeof SCREEN_KINDS)[number]

/** Other names a file may use for a kind (`[!social]`, `[!dating]`). */
const ALIASES: Record<string, ScreenKind> = {
  social: 'post',
  dating: 'profile',
  match: 'profile',
  mail: 'email',
  google: 'search',
  results: 'search',
  article: 'news',
  newspaper: 'news',
  rating: 'review',
  lockscreen: 'notifications',
  notification: 'notifications',
  alerts: 'notifications',
  forum: 'thread',
  comments: 'thread',
}

/** The screen a block kind stands for, or null when it is not one. */
export function screenKind(kind: string): ScreenKind | null {
  const k = kind.toLowerCase()
  return (SCREEN_KINDS as readonly string[]).includes(k) ? (k as ScreenKind) : (ALIASES[k] ?? null)
}

export interface ScreenGroup {
  /** The keys a part starts with: one, or several for a thread's depths (`user`, `reply`, `reply2`). */
  start: string[]
  /** Its other keys, in order. */
  rest: string[]
}

export interface ScreenSpec {
  /** Keys that come once, in order. `text` is the body: any number of paragraphs, no key. */
  fields: string[]
  /** A part that repeats after them: a comment, a prompt, a search result. */
  group?: ScreenGroup
  /** The field that holds a photo's description; its `picture:` line is the file. */
  photo?: string
}

export const SCREEN_SPECS: Record<ScreenKind, ScreenSpec> = {
  post: {
    fields: ['name', 'handle', 'place', 'time', 'photo', 'text', 'likes', 'comments'],
    group: { start: ['from'], rest: ['comment'] },
    photo: 'photo',
  },
  profile: {
    fields: ['name', 'age', 'job', 'distance', 'photo', 'text', 'interests'],
    group: { start: ['prompt'], rest: ['answer'] },
    photo: 'photo',
  },
  email: { fields: ['from', 'to', 'cc', 'date', 'subject', 'text'] },
  search: { fields: ['query'], group: { start: ['site'], rest: ['title', 'snippet'] } },
  news: {
    fields: ['section', 'headline', 'standfirst', 'byline', 'date', 'photo', 'text'],
    photo: 'photo',
  },
  review: { fields: ['place', 'stars', 'reviewer', 'date', 'text'] },
  notifications: {
    fields: ['clock', 'date'],
    group: { start: ['app'], rest: ['time', 'sender', 'message'] },
  },
  thread: {
    fields: ['topic'],
    group: { start: ['user', 'reply', 'reply2'], rest: ['time', 'post'] },
  },
}

/** Every key a kind's lines may start with, `picture` included when it has a photo. */
export function screenKeys(kind: ScreenKind): string[] {
  const s = SCREEN_SPECS[kind]
  return [
    ...s.fields.filter((k) => k !== 'text'),
    ...(s.group ? [...s.group.start, ...s.group.rest] : []),
    ...(s.photo ? ['picture'] : []),
  ]
}

/** A thread post's depth from its starting key: 0 for `user`, 1 for `reply`, 2 for `reply2`. */
export const threadDepth = (key: string) => (key === 'reply2' ? 2 : key === 'reply' ? 1 : 0)

const KEY_LINE = /^([a-z][a-z0-9]*)[ \t]*:[ \t]?/

/** The key a source line starts with, when it is one of the kind's, and the text after it. */
export function screenLineKey(
  kind: ScreenKind,
  line: string,
): { key: string; rest: string } | null {
  const m = KEY_LINE.exec(line)
  if (!m || !screenKeys(kind).includes(m[1]!)) return null
  return { key: m[1]!, rest: line.slice(m[0].length) }
}

/** The keys a fresh screen of this kind holds, in order: each field once, and one empty part. */
export function screenTemplate(kind: ScreenKind): string[] {
  const s = SCREEN_SPECS[kind]
  return [...s.fields, ...(s.group ? [s.group.start[0]!, ...s.group.rest] : [])]
}

const inGroup = (kind: ScreenKind, key: string) => {
  const g = SCREEN_SPECS[kind].group
  return !!g && (g.start.includes(key) || g.rest.includes(key))
}
/** A field's place in the kind's order: singles first, then the repeated part's keys. */
function rank(kind: ScreenKind, key: string): number {
  const s = SCREEN_SPECS[kind]
  const i = s.fields.indexOf(key)
  if (i >= 0) return i
  const g = s.group
  if (g?.start.includes(key)) return s.fields.length
  const j = g?.rest.indexOf(key) ?? -1
  return j >= 0 ? s.fields.length + 1 + j : s.fields.length + 99
}

/**
 * Where a screen's missing fields go: every single field once (the body at least once), and at
 * least one repeated part. `keys` are its fields' keys in order; the answer lists each missing key
 * with the index it is to be inserted at, in the order to insert them (indices of the list as it
 * grows).
 */
export function missingFields(kind: ScreenKind, keys: string[]): { at: number; key: string }[] {
  const have = [...keys]
  const out: { at: number; key: string }[] = []
  for (const key of SCREEN_SPECS[kind].fields) {
    if (have.includes(key)) continue
    // After the last field that comes before it in the kind's order.
    let at = 0
    have.forEach((k, i) => {
      if (rank(kind, k) < rank(kind, key) && !inGroup(kind, k)) at = i + 1
    })
    have.splice(at, 0, key)
    out.push({ at, key })
  }
  const g = SCREEN_SPECS[kind].group
  if (g && !have.some((k) => g.start.includes(k)))
    for (const key of [g.start[0]!, ...g.rest]) {
      out.push({ at: have.length, key })
      have.push(key)
    }
  return out
}

/** One field of a compiled screen: its key (`text` for the body), its words, a photo's file. */
export interface ScreenField {
  key: string
  runs: Run[]
  /** A photo's picture: its path in the project. */
  src?: string
}

/** A screen's paragraphs (runs, each line split at its breaks) as fields, in their order. */
export function screenFields(kind: ScreenKind, paragraphs: Run[][]): ScreenField[] {
  const out: ScreenField[] = []
  const photo = SCREEN_SPECS[kind].photo
  for (const para of paragraphs) {
    let body: ScreenField | null = null
    for (const line of lines(para)) {
      const first = line[0]
      const key =
        first && !first.strong && !first.code && !first.href
          ? screenLineKey(kind, first.text)
          : null
      if (!key) {
        if (!line.some((r) => r.text || r.note)) continue
        // Unkeyed lines in one paragraph are one body paragraph, their breaks kept.
        if (body) body.runs.push({ text: '', br: true }, ...line)
        else out.push((body = { key: 'text', runs: [...line] }))
        continue
      }
      body = null
      const rest = key.rest ? [{ ...first!, text: key.rest }, ...line.slice(1)] : line.slice(1)
      if (key.key === 'picture') {
        const src = rest
          .map((r) => r.text)
          .join('')
          .trim()
        const at = photo ? out.findLast((f) => f.key === photo) : undefined
        if (at) at.src = src
        else if (photo) out.push({ key: photo, runs: [], src })
        continue
      }
      out.push({ key: key.key, runs: rest.filter((r) => r.text || r.note || r.br) })
    }
  }
  return out
}

/** A kind's fields, grouped: the ones that come once by key, the body, and the repeated parts. */
export interface ScreenData {
  one: Map<string, ScreenField>
  body: ScreenField[]
  items: Map<string, ScreenField>[]
}

export function screenData(kind: ScreenKind, fields: ScreenField[]): ScreenData {
  const g = SCREEN_SPECS[kind].group
  const one = new Map<string, ScreenField>()
  const body: ScreenField[] = []
  const items: Map<string, ScreenField>[] = []
  for (const f of fields) {
    if (f.key === 'text') {
      body.push(f)
      continue
    }
    if (g && (g.start.includes(f.key) || g.rest.includes(f.key))) {
      const cur = items[items.length - 1]
      const starts = g.start.includes(f.key)
      // A part starts again with its first key, or with any key it already has.
      if (!cur || (starts && [...cur.keys()].some((k) => g.start.includes(k))) || cur.has(f.key))
        items.push(new Map([[f.key, f]]))
      else cur.set(f.key, f)
      continue
    }
    if (!one.has(f.key)) one.set(f.key, f)
  }
  return { one, body, items }
}

/** A star rating out of five from what the writer typed: "4", "3.5", "4/5", "★★★☆☆". */
export function starCount(text: string): number | null {
  const filled = [...text].filter((c) => c === '★').length
  if (filled) return Math.min(5, filled)
  const m = /(\d+(?:[.,]\d+)?)/.exec(text)
  if (!m) return null
  const n = Number(m[1]!.replace(',', '.'))
  return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : null
}

/** A run list's plain text, line breaks as spaces. */
const plain = (runs: Run[] | undefined) =>
  (runs ?? [])
    .map((r) => (r.br ? ' ' : r.text))
    .join('')
    .trim()

// ------------------------------------------------------------------ what each output draws

/**
 * One piece of a screen as every output draws it. The outputs map these to their own marks:
 * HTML classes, Typst boxes, Word paragraphs, plain lines. `cls` names the role for the look.
 */
export type ScreenPart =
  /** A row with an avatar (its initial), a name, the line under it, and the app at the right. */
  | { p: 'head'; initial?: string; title: Run[]; sub?: Run[]; app?: string }
  /** A photo: its file, or its description in a frame. `over`: words laid on it (a profile). */
  | { p: 'photo'; alt: string; src?: string; over?: { title: Run[]; sub?: Run[] } }
  | { p: 'text'; runs: Run[]; cls?: TextRole }
  /** Small facts in a row: likes, comments, a date. */
  | { p: 'meta'; items: Run[][] }
  /** Labelled lines: an email's From and To. */
  | { p: 'rows'; rows: { label: string; runs: Run[] }[] }
  | { p: 'chips'; items: string[] }
  | { p: 'stars'; n: number }
  | { p: 'rule' }
  /** A repeated part: a comment, a prompt, a result, a notification, a post in a thread. */
  | { p: 'item'; cls: ItemRole; depth?: number; parts: ScreenPart[] }

export type TextRole =
  | 'app'
  | 'kicker'
  | 'title'
  | 'headline'
  | 'lead'
  | 'small'
  | 'query'
  | 'clock'
  | 'name'
  | 'link'
  | 'big'
  | 'body'
export type ItemRole = 'comment' | 'prompt' | 'result' | 'note' | 'post'

/** The words the outputs print around a screen, in the book's language. */
export interface ScreenWords {
  from: string
  to: string
  cc: string
  date: string
}

const nonEmpty = (r: Run[] | undefined): r is Run[] => !!r && plain(r) !== ''

/** The first letter of a name or a handle, for an avatar. */
function initialOf(runs: Run[] | undefined): string | undefined {
  const s = plain(runs).replace(/^[@#]/, '')
  const c = [...s][0]
  return c ? c.toLocaleUpperCase() : undefined
}

/** Joins runs with " · " between them. */
function dotted(list: (Run[] | undefined)[]): Run[] {
  const out: Run[] = []
  for (const r of list.filter(nonEmpty)) {
    if (out.length) out.push({ text: ' · ' })
    out.push(...r.filter((x) => !x.br))
  }
  return out
}

/** A screen as the parts every output draws, in order. Empty fields print nothing. */
export function screenParts(
  kind: ScreenKind,
  app: string,
  fields: ScreenField[],
  words: ScreenWords,
): ScreenPart[] {
  const d = screenData(kind, fields)
  const one = (k: string) => {
    const f = d.one.get(k)
    return f && nonEmpty(f.runs) ? f.runs : undefined
  }
  const photoOf = (k: string) => {
    const f = d.one.get(k)
    if (!f || (!f.src && !nonEmpty(f.runs))) return null
    return { alt: plain(f.runs), ...(f.src ? { src: f.src } : {}) }
  }
  const body = (cls?: TextRole): ScreenPart[] =>
    d.body
      .filter((f) => nonEmpty(f.runs))
      .map((f) => ({ p: 'text', runs: f.runs, ...(cls ? { cls } : {}) }))
  const item = (m: Map<string, ScreenField>, k: string) => {
    const f = m.get(k)
    return f && nonEmpty(f.runs) ? f.runs : undefined
  }
  const out: ScreenPart[] = []
  const push = (...p: (ScreenPart | null | undefined | false)[]) =>
    out.push(...(p.filter(Boolean) as ScreenPart[]))
  switch (kind) {
    case 'post': {
      const who = one('handle') ?? one('name')
      if (who || app)
        push({
          p: 'head',
          ...(initialOf(one('name') ?? one('handle'))
            ? { initial: initialOf(one('name') ?? one('handle')) }
            : {}),
          title: who ?? [],
          ...(one('place') ? { sub: one('place') } : {}),
          ...(app ? { app } : {}),
        })
      const ph = photoOf('photo')
      if (ph) push({ p: 'photo', ...ph })
      push(...body())
      const likes = one('likes')
      const meta = [likes && [{ text: '♥ ' }, ...likes], one('comments'), one('time')].filter(
        nonEmpty,
      )
      if (meta.length) push({ p: 'meta', items: meta })
      for (const m of d.items) {
        const from = item(m, 'from')
        const said = item(m, 'comment')
        if (!from && !said) continue
        push({
          p: 'item',
          cls: 'comment',
          parts: [
            {
              p: 'text',
              runs: [
                ...(from ? from.map((r) => ({ ...r, strong: true })) : []),
                ...(from && said ? [{ text: ' ' }] : []),
                ...(said ?? []),
              ],
            },
          ],
        })
      }
      break
    }
    case 'profile': {
      if (app) push({ p: 'text', runs: [{ text: app }], cls: 'app' })
      const nameAge = dotted([one('name'), one('age')]).map((r) =>
        r.text === ' · ' ? { text: ', ' } : r,
      )
      const sub = dotted([one('job'), one('distance')])
      const ph = photoOf('photo')
      if (ph)
        push({
          p: 'photo',
          ...ph,
          ...(nameAge.length || sub.length
            ? { over: { title: nameAge, ...(sub.length ? { sub } : {}) } }
            : {}),
        })
      else {
        if (nameAge.length) push({ p: 'text', runs: nameAge, cls: 'big' })
        if (sub.length) push({ p: 'text', runs: sub, cls: 'small' })
      }
      push(...body())
      const chips = plain(one('interests'))
        .split(/\s*[,·•|]\s*/)
        .filter(Boolean)
      if (chips.length) push({ p: 'chips', items: chips })
      for (const m of d.items) {
        const q = item(m, 'prompt')
        const a = item(m, 'answer')
        if (!q && !a) continue
        push({
          p: 'item',
          cls: 'prompt',
          parts: [
            ...(q ? [{ p: 'text' as const, runs: q, cls: 'kicker' as const }] : []),
            ...(a ? [{ p: 'text' as const, runs: a, cls: 'big' as const }] : []),
          ],
        })
      }
      break
    }
    case 'email': {
      if (app) push({ p: 'text', runs: [{ text: app }], cls: 'app' })
      const subject = one('subject')
      if (subject) push({ p: 'text', runs: subject, cls: 'title' })
      const rows = (
        [
          ['from', words.from],
          ['to', words.to],
          ['cc', words.cc],
          ['date', words.date],
        ] as const
      )
        .filter(([k]) => one(k))
        .map(([k, label]) => ({ label, runs: one(k)! }))
      if (rows.length) push({ p: 'rows', rows })
      if (rows.length || subject) push({ p: 'rule' })
      push(...body())
      break
    }
    case 'search': {
      if (app) push({ p: 'text', runs: [{ text: app }], cls: 'app' })
      if (one('query')) push({ p: 'text', runs: one('query')!, cls: 'query' })
      for (const m of d.items) {
        const parts: ScreenPart[] = []
        const site = item(m, 'site')
        const title = item(m, 'title')
        const snippet = item(m, 'snippet')
        if (site) parts.push({ p: 'text', runs: site, cls: 'small' })
        if (title) parts.push({ p: 'text', runs: title, cls: 'link' })
        if (snippet) parts.push({ p: 'text', runs: snippet })
        if (parts.length) push({ p: 'item', cls: 'result', parts })
      }
      push(...body())
      break
    }
    case 'news': {
      const kicker = dotted([app ? [{ text: app }] : undefined, one('section')])
      if (kicker.length) push({ p: 'text', runs: kicker, cls: 'kicker' })
      if (one('headline')) push({ p: 'text', runs: one('headline')!, cls: 'headline' })
      if (one('standfirst')) push({ p: 'text', runs: one('standfirst')!, cls: 'lead' })
      const by = dotted([one('byline'), one('date')])
      if (by.length) push({ p: 'text', runs: by, cls: 'small' })
      const ph = photoOf('photo')
      if (ph) push({ p: 'photo', ...ph })
      push(...body())
      break
    }
    case 'review': {
      const place = one('place')
      if (place || app)
        push({
          p: 'head',
          ...(initialOf(place) ? { initial: initialOf(place) } : {}),
          title: place ?? [],
          ...(one('reviewer') ? { sub: one('reviewer') } : {}),
          ...(app ? { app } : {}),
        })
      const n = starCount(plain(one('stars')))
      if (n !== null) push({ p: 'stars', n })
      if (one('date')) push({ p: 'text', runs: one('date')!, cls: 'small' })
      push(...body())
      break
    }
    case 'notifications': {
      if (one('clock')) push({ p: 'text', runs: one('clock')!, cls: 'clock' })
      if (one('date')) push({ p: 'text', runs: one('date')!, cls: 'small' })
      for (const m of d.items) {
        const top = dotted([item(m, 'app'), item(m, 'time')])
        const sender = item(m, 'sender')
        const message = item(m, 'message')
        if (!top.length && !sender && !message) continue
        push({
          p: 'item',
          cls: 'note',
          parts: [
            ...(top.length ? [{ p: 'text' as const, runs: top, cls: 'kicker' as const }] : []),
            ...(sender ? [{ p: 'text' as const, runs: sender, cls: 'name' as const }] : []),
            ...(message ? [{ p: 'text' as const, runs: message }] : []),
          ],
        })
      }
      push(...body())
      break
    }
    case 'thread': {
      if (app) push({ p: 'text', runs: [{ text: app }], cls: 'app' })
      if (one('topic')) push({ p: 'text', runs: one('topic')!, cls: 'title' })
      for (const m of d.items) {
        const startKey = [...m.keys()].find((k) => SCREEN_SPECS.thread.group!.start.includes(k))
        const user = startKey ? item(m, startKey) : undefined
        const time = item(m, 'time')
        const post = item(m, 'post')
        if (!user && !post) continue
        const head = [
          ...(user ? user.map((r) => ({ ...r, strong: true })) : []),
          ...(time ? [{ text: user ? ' · ' : '' }, ...time] : []),
        ]
        push({
          p: 'item',
          cls: 'post',
          depth: startKey ? threadDepth(startKey) : 0,
          parts: [
            ...(head.length ? [{ p: 'text' as const, runs: head, cls: 'small' as const }] : []),
            ...(post ? [{ p: 'text' as const, runs: post }] : []),
          ],
        })
      }
      push(...body())
      break
    }
  }
  return out
}

/** Every picture a screen shows, for the book's images. */
export const screenPictures = (fields: ScreenField[]) =>
  fields.flatMap((f) => (f.src ? [f.src] : []))

/** A screen as plain lines: for text files, Word's manuscript style, read aloud and word counts. */
export function screenPlainLines(parts: ScreenPart[]): string[] {
  const out: string[] = []
  const walk = (ps: ScreenPart[], pad: string) => {
    for (const p of ps)
      switch (p.p) {
        case 'head':
          out.push(pad + [plain(p.title), plain(p.sub), p.app].filter(Boolean).join(' · '))
          break
        case 'photo':
          out.push(
            pad + `[${[p.alt, p.over ? plain(p.over.title) : ''].filter(Boolean).join(' — ')}]`,
          )
          if (p.over?.sub) out.push(pad + plain(p.over.sub))
          break
        case 'text':
          out.push(pad + plain(p.runs))
          break
        case 'meta':
          out.push(pad + p.items.map(plain).join(' · '))
          break
        case 'rows':
          for (const r of p.rows) out.push(`${pad}${r.label} ${plain(r.runs)}`)
          break
        case 'chips':
          out.push(pad + p.items.join(' · '))
          break
        case 'stars':
          out.push(pad + '★'.repeat(p.n) + '☆'.repeat(5 - p.n))
          break
        case 'rule':
          break
        case 'item':
          walk(p.parts, pad + '  '.repeat(p.depth ?? 0))
          break
      }
  }
  walk(parts, '')
  return out.filter((l) => l.trim())
}

/** The kinds of story screen a book's scenes hold, for the export's note on how each format draws them. */
export async function screenKindsIn(vault: {
  scenes(): { id: string }[]
  readScene(id: string): Promise<{ body: string }>
}): Promise<ScreenKind[]> {
  const kinds = new Set<ScreenKind>()
  for (const n of vault.scenes()) {
    const body = (await vault.readScene(n.id).catch(() => null))?.body ?? ''
    for (const m of body.matchAll(/^>\s*\[!([\w-]+)\]/gm)) {
      const k = screenKind(m[1]!)
      if (k) kinds.add(k)
    }
  }
  return SCREEN_KINDS.filter((k) => kinds.has(k))
}
