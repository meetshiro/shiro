import { ACCENTS } from './marks'
import { cslDay } from './clip'
import { makeKey, type CslItem } from './world/citations'
import { highlightData, highlights, sourceKey, type Highlight } from './world/research'
import { stashAdd } from './stash'
import { linkNote } from './notes'
import { basename, dirname, join, trashPath, type VaultFs } from './vault/fs'
import { parseFile, serializeFile } from './vault/frontmatter'
import { newId } from './vault/ids'
import { safeTitle } from './vault/names'
import { isCarnetFolder, noteTrashed, trashFile } from './vault/trash'
import type { Vault } from './vault/vault'
import type { EntryKind } from './world/kinds'
import type { Entry, World } from './world/world'

/**
 * The Inbox: things the writer caught on the way (a line, a link, a picture, a PDF) before they
 * have a place. Each item is a Markdown file in `Inbox/` with front matter, named by when it was
 * caught (`2026-11-04 0712 Lighthouse keeper.md`), its files in `Inbox/assets/`. The same layout
 * serves a project's Inbox and the writer's personal inbox on Shiro Cloud, so an item moves
 * between them as a file. Items are outside the binder: they never count as words.
 *
 * "Move to" files an item into place with calls that exist for each destination, then removes it.
 */

export const INBOX_DIR = 'Inbox'
export const INBOX_ASSETS = 'Inbox/assets'

/** Where a capture came from. */
export const CAPTURE_SOURCES = [
  'desktop',
  'web',
  'phone',
  'shortcut',
  'share',
  'extension',
  'cli',
  'agent',
  'email',
  'widget',
] as const
export type CaptureSource = (typeof CAPTURE_SOURCES)[number]

/**
 * What a capture is: a line of text, a link, a picture, a recording, a PDF, another file, or a
 * clipped web page (the article in Markdown and a copy of the page, as attachments).
 */
export type CaptureKind = 'text' | 'link' | 'photo' | 'voice' | 'pdf' | 'file' | 'clip'
const KINDS: readonly CaptureKind[] = ['text', 'link', 'photo', 'voice', 'pdf', 'file', 'clip']

export interface InboxItem {
  id: string
  /** Path of its file, `Inbox/….md`. */
  path: string
  /** Its own title (an email's subject), or the first words; the file name without its date. */
  title: string
  /** When it was caught, ISO. */
  at: string
  source: CaptureSource
  kind: CaptureKind
  /** Who sent it, for an item that came by email: `Ines Roy <ines@example.com>`. */
  from?: string
  url?: string
  /** A clipped page's citation details (title, author, site, date), CSL-JSON. */
  csl?: Record<string, unknown>
  /** The day the page was clipped, `2026-11-05`. */
  clipped?: string
  /** Files that came with it, as paths under `Inbox/assets/`. */
  attachments: string[]
  /** The text, in Markdown. */
  body: string
  /** Where Shiro thinks it belongs, when asked. */
  suggested?: { to: string; kind?: string }
  /** Passages marked on a clipped page (the browser extension); they go with it to its Source. */
  highlights?: Highlight[]
  /** Its tags: those added to it, then the `#words` in its text, each once. */
  tags: string[]
  /** Kept at the top of the Inbox until unpinned. */
  pinned?: boolean
  /**
   * A link's card: the page's title, its site and a picture from it (a path under `Inbox/assets/`,
   * not one of its attachments: it never goes with the item when filed).
   */
  preview?: LinkPreview
}

export interface LinkPreview {
  title?: string
  site?: string
  image?: string
}

/**
 * The text with Markdown's escapes read: a rich field writes a line's first `#` as `\#`, so it is
 * not a heading, and `_` as `\_`.
 */
const unescaped = (text: string) => text.replace(/\\([#_-])/g, '$1')

/** `#words` in a text (not a Markdown heading's `# `), as written, each once. */
export function captureTags(text: string): string[] {
  const out: string[] = []
  for (const m of unescaped(text).matchAll(
    /(?:^|[\s(])#([\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_-]{0,39})/gu,
  )) {
    const tag = m[1]!.replace(/[-_]+$/, '')
    if (/^\d+$/.test(tag)) continue
    if (!out.some((x) => x.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out
}

/** The item's own files and its link card's picture: what goes with it when moved or discarded. */
const filesOf = (item: InboxItem) =>
  item.preview?.image ? [...item.attachments, item.preview.image] : item.attachments

const PICTURE = /\.(png|jpe?g|gif|webp|avif|heic|svg)$/i
const SOUND = /\.(mp3|m4a|wav|ogg|webm|aac)$/i

/** What a file is, from its name. */
export function captureKindOf(name: string): CaptureKind {
  if (PICTURE.test(name)) return 'photo'
  if (SOUND.test(name)) return 'voice'
  if (/\.pdf$/i.test(name)) return 'pdf'
  return 'file'
}

/** A web address alone on its line, `https://…`, or null. */
export function parseLink(text: string): string | null {
  const t = text.trim()
  if (!/^https?:\/\/\S+$/i.test(t)) return null
  try {
    return new URL(t).toString()
  } catch {
    return null
  }
}

/** What a `shiro://capture` link asks for: a line to hold, a mode to open in, who asked. */
export interface CaptureAsk {
  text?: string
  mode?: 'voice' | 'photo'
  /** `from=widget`: a home-screen widget. Other apps' links are shortcuts. */
  via: 'widget' | 'shortcut'
}

/** The longest line a link may put in the field: another program wrote it. */
export const CAPTURE_LINK_TEXT = 4000

/**
 * `shiro://capture`, `?voice=1`, `?photo=1`, `?text=A%20line`, `&from=widget`: the desktop
 * desk's grammar (apps/desktop desk.rs `ask_of_link`) plus the phone's photo mode. Null for any
 * other link. The writer still presses Enter to keep a line a link wrote.
 */
export function captureLink(link: string): CaptureAsk | null {
  const rest = /^shiro:\/\/(.*)$/s.exec(link.trim())?.[1]
  if (rest === undefined) return null
  const q = rest.indexOf('?')
  const place = q < 0 ? rest : rest.slice(0, q)
  if (place.replace(/\/+$/, '') !== 'capture') return null
  const ask: CaptureAsk = { via: 'shortcut' }
  const on = (v: string) => v !== '0' && v !== 'false'
  for (const pair of q < 0 ? [] : rest.slice(q + 1).split('&')) {
    const eq = pair.indexOf('=')
    const name = eq < 0 ? pair : pair.slice(0, eq)
    const value = eq < 0 ? '' : pair.slice(eq + 1)
    if (name === 'voice' && on(value)) ask.mode = 'voice'
    else if (name === 'photo' && on(value)) ask.mode = 'photo'
    else if (name === 'from' && value === 'widget') ask.via = 'widget'
    else if (name === 'text') {
      let v: string
      try {
        v = decodeURIComponent(value.replace(/\+/g, ' '))
      } catch {
        return null
      }
      v = [...v].slice(0, CAPTURE_LINK_TEXT).join('')
      if (v.trim()) ask.text = v
    }
  }
  return ask
}

/** The first line, cut to a few words: a quick note needs no name. */
export function captureTitle(text: string, words = 6): string {
  const line =
    text
      .split('\n')
      .map((l) =>
        l
          .replace(/^#+\s*|^[-*>]\s+/, '')
          .replace(/[*_`[\]]/g, '')
          .trim(),
      )
      .find(Boolean) ?? ''
  const link = parseLink(line)
  if (link) {
    const u = new URL(link)
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/$/, '')).slice(0, 60)
  }
  const list = line.split(/\s+/).filter(Boolean)
  const cut = list.slice(0, words).join(' ')
  return list.length > words ? `${cut.replace(/[,;:.]+$/, '')}…` : cut
}

/** `2026-11-04 0712`, in local time. */
export function captureStamp(at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}${p(at.getMinutes())}`
}

const STAMP = /^\d{4}-\d{2}-\d{2} \d{4} ?/

async function freePath(fs: VaultFs, dir: string, stem: string, ext: string): Promise<string> {
  let path = join(dir, `${stem}${ext}`)
  for (let n = 2; await fs.exists(path); n++) path = join(dir, `${stem} (${n})${ext}`)
  return path
}

/** One line of at most `max` characters, without control characters. */
const oneLine = (s: string, max = 200) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

/** The title an item carries itself (an email's subject), when it has one. */
const ownTitle = (data: Record<string, unknown>) =>
  typeof data.title === 'string' ? oneLine(data.title) : ''

function readItem(path: string, text: string, strict = false): InboxItem | null {
  const { data, body } = parseFile(text)
  // In a Carnet (`strict`) only what Shiro captured is an item: any other page in a folder named
  // Inbox is the writer's own, listed with their pages (docs/specs/2026-12-06-carnet.md).
  if (strict ? data.type !== 'capture' : data.type !== undefined && data.type !== 'capture')
    return null
  const name = basename(path).replace(/\.md$/i, '')
  const at = typeof data.at === 'string' ? data.at : new Date(0).toISOString()
  const attachments = Array.isArray(data.attachments)
    ? data.attachments.filter((x): x is string => typeof x === 'string' && !!x)
    : []
  const kind = (
    (KINDS as readonly unknown[]).includes(data.kind) ? data.kind : 'text'
  ) as CaptureKind
  const s = data.suggested as Record<string, unknown> | undefined
  const csl =
    data.csl && typeof data.csl === 'object' && !Array.isArray(data.csl)
      ? (data.csl as Record<string, unknown>)
      : undefined
  return {
    id: typeof data.id === 'string' ? data.id : `path:${path}`,
    path,
    title:
      ownTitle(data) ||
      (typeof csl?.title === 'string' && csl.title.trim()) ||
      captureTitle(body) ||
      (typeof data.url === 'string' ? captureTitle(data.url) : '') ||
      name.replace(STAMP, '').trim() ||
      name,
    at,
    source: (CAPTURE_SOURCES as readonly string[]).includes(data.source as string)
      ? (data.source as CaptureSource)
      : 'desktop',
    kind,
    ...(typeof data.from === 'string' && data.from.trim() ? { from: data.from.trim() } : {}),
    ...(typeof data.url === 'string' && data.url ? { url: data.url } : {}),
    ...(csl ? { csl } : {}),
    ...(typeof data.clipped === 'string' ? { clipped: data.clipped } : {}),
    attachments,
    body: body.trimEnd(),
    ...(s && typeof s.to === 'string'
      ? { suggested: { to: s.to, ...(typeof s.kind === 'string' ? { kind: s.kind } : {}) } }
      : {}),
    ...(Array.isArray(data.highlights) && data.highlights.length
      ? { highlights: highlights({ data } as unknown as Entry) }
      : {}),
    tags: mergeTags(
      Array.isArray(data.tags) ? data.tags.filter((x): x is string => typeof x === 'string') : [],
      captureTags(body),
    ),
    ...(data.pinned === true ? { pinned: true } : {}),
    ...(readPreview(data.preview) ?? {}),
  }
}

function mergeTags(...lists: string[][]): string[] {
  const out: string[] = []
  for (const t of lists.flat()) {
    const tag = oneLine(t, 40).replace(/^#/, '')
    if (tag && !out.some((x) => x.toLowerCase() === tag.toLowerCase())) out.push(tag)
  }
  return out
}

function readPreview(v: unknown): { preview: LinkPreview } | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const p: LinkPreview = {
    ...(typeof o.title === 'string' && o.title.trim() ? { title: oneLine(o.title) } : {}),
    ...(typeof o.site === 'string' && o.site.trim() ? { site: oneLine(o.site, 80) } : {}),
    ...(typeof o.image === 'string' && o.image.startsWith(`${INBOX_ASSETS}/`)
      ? { image: o.image }
      : {}),
  }
  return Object.keys(p).length ? { preview: p } : null
}

/** Pins an item at the top of the Inbox, or lets it go back among the others. */
export async function pinCapture(
  fs: VaultFs,
  item: InboxItem,
  pinned: boolean,
): Promise<InboxItem> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  const next = { ...data, pinned: pinned || undefined }
  await fs.write(item.path, serializeFile(next, body, yaml))
  return readItem(item.path, await fs.read(item.path))!
}

/**
 * Sets the tags added to an item. A `#word` in its text stays its tag while the text holds it: to
 * take one off, the tag is taken out of the text too.
 */
export async function tagCapture(fs: VaultFs, item: InboxItem, tags: string[]): Promise<InboxItem> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  const keep = mergeTags(tags)
  const inText = captureTags(body)
  let text = body
  for (const t of inText)
    if (!keep.some((k) => k.toLowerCase() === t.toLowerCase()))
      text = text.replace(
        new RegExp(`(^|[\\s(])\\\\?#${escaped(t)}(?![\\p{L}\\p{M}\\p{N}_-]|\\\\[_-])`, 'gu'),
        '$1',
      )
  const own = keep.filter((k) => !inText.some((t) => t.toLowerCase() === k.toLowerCase()))
  const next = { ...data, tags: own.length ? own : undefined }
  await fs.write(item.path, serializeFile(next, text.replace(/[ \t]+$/gm, ''), yaml))
  return readItem(item.path, await fs.read(item.path))!
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** A tag as a pattern that also finds it written with Markdown's escapes (`\#`, `\_`). */
const escaped = (tag: string) => escape(tag).replace(/[_-]/g, '\\\\?$&')

/** Keeps a link's card: the page's title and site, and a picture from it in `Inbox/assets/`. */
export async function previewCapture(
  fs: VaultFs,
  item: InboxItem,
  p: { title?: string; site?: string; image?: { name: string; data: Uint8Array } },
): Promise<InboxItem> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  let image: string | undefined
  if (p.image) {
    await fs.mkdir(INBOX_ASSETS)
    const dot = p.image.name.lastIndexOf('.')
    image = await freePath(
      fs,
      INBOX_ASSETS,
      safeTitle(dot > 0 ? p.image.name.slice(0, dot) : p.image.name),
      dot > 0 ? p.image.name.slice(dot).toLowerCase() : '',
    )
    await fs.writeBytes(image, p.image.data)
  }
  if (item.preview?.image && item.preview.image !== image && (await fs.exists(item.preview.image)))
    await fs.remove(item.preview.image)
  const preview = {
    ...(p.title ? { title: oneLine(p.title) } : {}),
    ...(p.site ? { site: oneLine(p.site, 80) } : {}),
    ...(image ? { image } : {}),
  }
  await fs.write(item.path, serializeFile({ ...data, preview }, body, yaml))
  return readItem(item.path, await fs.read(item.path))!
}

/** What an Inbox list can be narrowed to. */
export type CaptureFilter = 'text' | 'link' | 'picture' | 'voice' | 'pdf' | 'email'
export const CAPTURE_FILTERS: readonly CaptureFilter[] = [
  'text',
  'link',
  'picture',
  'voice',
  'pdf',
  'email',
]

/** Whether an item is of a kind the list is narrowed to. */
export function captureIs(item: InboxItem, f: CaptureFilter): boolean {
  switch (f) {
    case 'text':
      return item.kind === 'text' && item.source !== 'email' && !item.attachments.length
    case 'link':
      return item.kind === 'link' || item.kind === 'clip'
    case 'picture':
      return item.kind === 'photo' || item.attachments.some((p) => PICTURE.test(p))
    case 'voice':
      return item.kind === 'voice'
    case 'pdf':
      return item.kind === 'pdf' || item.attachments.some((p) => /\.pdf$/i.test(p))
    case 'email':
      return item.source === 'email'
  }
}

const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()

/**
 * Whether an item holds every word searched for: in its title, text (a memo's written-out words),
 * link and its card, sender, tags and file names.
 */
export function captureMatches(item: InboxItem, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = fold(
    [
      item.title,
      item.body,
      item.url ?? '',
      item.from ?? '',
      item.preview?.title ?? '',
      item.preview?.site ?? '',
      typeof item.csl?.title === 'string' ? item.csl.title : '',
      ...item.tags.map((t) => `#${t}`),
      ...item.attachments.map((p) => basename(p)),
    ].join('\n'),
  )
  return words.every((w) => hay.includes(w))
}

/** The items as an Inbox shows them: pinned ones first, each part newest first. */
export const pinnedFirst = (items: InboxItem[]): InboxItem[] => [
  ...items.filter((i) => i.pinned),
  ...items.filter((i) => !i.pinned),
]

/** Marks a passage on a clipped page; the same text marked again takes the new colour and note. */
export async function highlightCapture(
  fs: VaultFs,
  item: InboxItem,
  h: Highlight,
): Promise<InboxItem> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  const list = (item.highlights ?? []).filter((x) => x.text !== h.text)
  const next = { ...data, highlights: [...list, h].map(highlightData) }
  await fs.write(item.path, serializeFile(next, body, yaml))
  return readItem(item.path, await fs.read(item.path))!
}

/** The items waiting, newest first. */
export async function listInbox(fs: VaultFs): Promise<InboxItem[]> {
  const out: InboxItem[] = []
  const carnet = await isCarnetFolder(fs)
  for (const e of await fs.list(INBOX_DIR)) {
    if (e.kind !== 'file' || !e.name.toLowerCase().endsWith('.md') || e.name.startsWith('.'))
      continue
    const path = join(INBOX_DIR, e.name)
    try {
      const item = readItem(path, await fs.read(path), carnet)
      if (item) out.push(item)
    } catch {
      // A file that went away between the listing and the read.
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.path.localeCompare(a.path)))
}

export interface CaptureInput {
  text?: string
  /** A title of its own (an email's subject); the text's first words name the item otherwise. */
  title?: string
  /** Who sent it (an email's sender). */
  from?: string
  source: CaptureSource
  kind?: CaptureKind
  url?: string
  files?: { name: string; data: Uint8Array }[]
  at?: Date
}

/** Keeps a capture. Empty text with no file and no link keeps nothing. */
export async function addCapture(fs: VaultFs, input: CaptureInput): Promise<InboxItem | null> {
  const text = (input.text ?? '').replace(/\r\n?/g, '\n').trim()
  const files = input.files ?? []
  const link = input.url ?? parseLink(text) ?? undefined
  const own = oneLine(input.title ?? '')
  const from = oneLine(input.from ?? '')
  if (!text && !files.length && !link && !own) return null
  const at = input.at ?? new Date()
  await fs.mkdir(INBOX_DIR)
  const attachments: string[] = []
  if (files.length) await fs.mkdir(INBOX_ASSETS)
  for (const f of files) {
    const dot = f.name.lastIndexOf('.')
    const stem = safeTitle(dot > 0 ? f.name.slice(0, dot) : f.name)
    const path = await freePath(
      fs,
      INBOX_ASSETS,
      stem,
      dot > 0 ? f.name.slice(dot).toLowerCase() : '',
    )
    await fs.writeBytes(path, f.data)
    attachments.push(path)
  }
  const kind: CaptureKind =
    input.kind ??
    (files[0] ? captureKindOf(files[0].name) : link && text === link ? 'link' : 'text')
  const title = own || captureTitle(text) || (files[0] ? files[0].name.replace(/\.[^.]+$/, '') : '')
  const path = await freePath(fs, INBOX_DIR, safeTitle(`${captureStamp(at)} ${title}`), '.md')
  const data: Record<string, unknown> = {
    id: newId(),
    type: 'capture',
    at: at.toISOString(),
    source: input.source,
    kind,
    ...(own ? { title: own } : {}),
    ...(from ? { from } : {}),
    ...(link ? { url: link } : {}),
    ...(attachments.length ? { attachments } : {}),
  }
  await fs.write(path, serializeFile(data, text))
  return readItem(path, await fs.read(path))
}

/** Changes an item's text; its name follows the new first words. */
export async function editCapture(fs: VaultFs, item: InboxItem, text: string): Promise<InboxItem> {
  const raw = await fs.read(item.path)
  const { data, yaml } = parseFile(raw)
  const body = text.replace(/\r\n?/g, '\n').trim()
  const link = parseLink(body)
  const next = { ...data, ...(link && !data.url ? { url: link } : {}) }
  let path = item.path
  // An item with a title of its own (an email's subject) keeps its name whatever its text says.
  const title = ownTitle(data) ? '' : captureTitle(body)
  const stamp = captureStamp(new Date(item.at))
  const want = safeTitle(`${stamp} ${title}`)
  if (title && basename(path) !== `${want}.md`) {
    const to = await freePath(fs, INBOX_DIR, want, '.md')
    await fs.rename(path, to)
    path = to
  }
  await fs.write(path, serializeFile(next, body, yaml))
  return readItem(path, await fs.read(path))!
}

/**
 * A link item becomes a clip: the page's article and copy join it as files, its citation details
 * in its front matter. Its text stays as it was.
 */
export async function clipCapture(
  fs: VaultFs,
  item: InboxItem,
  clip: { csl: Record<string, unknown>; files: { name: string; data: Uint8Array }[]; day: string },
): Promise<InboxItem> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  const attachments = [...item.attachments]
  if (clip.files.length) await fs.mkdir(INBOX_ASSETS)
  for (const f of clip.files) {
    const dot = f.name.lastIndexOf('.')
    const path = await freePath(
      fs,
      INBOX_ASSETS,
      safeTitle(dot > 0 ? f.name.slice(0, dot) : f.name),
      dot > 0 ? f.name.slice(dot).toLowerCase() : '',
    )
    await fs.writeBytes(path, f.data)
    attachments.push(path)
  }
  const next = { ...data, kind: 'clip', csl: clip.csl, clipped: clip.day, attachments }
  await fs.write(item.path, serializeFile(next, body, yaml))
  return readItem(item.path, await fs.read(item.path))!
}

/** Notes Shiro's guess about where an item belongs. */
export async function suggestCapture(
  fs: VaultFs,
  item: InboxItem,
  suggested: InboxItem['suggested'] | undefined,
): Promise<void> {
  const { data, body, yaml } = parseFile(await fs.read(item.path))
  await fs.write(item.path, serializeFile({ ...data, suggested }, body, yaml))
}

/** Sends an item and its files to the project's `.trash/`, where it can be restored from. */
export async function discardCapture(fs: VaultFs, item: InboxItem): Promise<string> {
  const files: { from: string; to: string }[] = []
  for (const p of filesOf(item))
    if (await fs.exists(p)) files.push({ from: p, to: await trashFile(fs, p) })
  const to = await trashPath(fs, item.path)
  await fs.mkdir(dirname(to))
  await fs.rename(item.path, to)
  await noteTrashed(fs, to, item.path, files)
  return to
}

/** Removes an item once it is filed: its files went with it. */
async function forget(fs: VaultFs, item: InboxItem, keepFiles = false) {
  if (!keepFiles) for (const p of item.attachments) if (await fs.exists(p)) await fs.remove(p)
  if (item.preview?.image && (await fs.exists(item.preview.image)))
    await fs.remove(item.preview.image)
  await fs.remove(item.path)
}

/**
 * Moves an item from one inbox to another (the personal inbox into a project's), files and all.
 * The copy is written first, so a failure leaves the item where it was.
 */
export async function moveCapture(from: VaultFs, item: InboxItem, to: VaultFs): Promise<InboxItem> {
  const raw = parseFile(await from.read(item.path))
  const attachments: string[] = []
  if (filesOf(item).length) await to.mkdir(INBOX_ASSETS)
  const copy = async (p: string) => {
    const name = basename(p)
    const dot = name.lastIndexOf('.')
    const dest = await freePath(
      to,
      INBOX_ASSETS,
      dot > 0 ? name.slice(0, dot) : name,
      dot > 0 ? name.slice(dot) : '',
    )
    await to.writeBytes(dest, await from.readBytes(p))
    return dest
  }
  for (const p of item.attachments) {
    if (!(await from.exists(p))) continue
    attachments.push(await copy(p))
  }
  const image =
    item.preview?.image && (await from.exists(item.preview.image))
      ? await copy(item.preview.image)
      : undefined
  const preview = item.preview ? { ...item.preview, image } : undefined
  await to.mkdir(INBOX_DIR)
  const stem = basename(item.path).replace(/\.md$/i, '')
  const path = await freePath(to, INBOX_DIR, stem, '.md')
  const data = {
    ...raw.data,
    ...(attachments.length ? { attachments } : { attachments: undefined }),
    ...(preview ? { preview: JSON.parse(JSON.stringify(preview)) as LinkPreview } : {}),
  }
  await to.write(path, serializeFile(data, raw.body, raw.yaml))
  await forget(from, item)
  return readItem(path, await to.read(path))!
}

/** Where an item can go. */
export type CaptureDestination =
  | { to: 'scene'; parent: string; index?: number }
  | { to: 'note'; parent: string }
  /** A note in `parent` (Notes by default) linked to a scene or an entry. */
  | { to: 'linked-note'; target: string; parent?: string }
  | { to: 'stash'; scene: string }
  /**
   * A new entry of `kind`, in its kind's folder; or in `folder` (a path under the World's root,
   * '' for the root) when given: in a Carnet a plain page is `custom` in the folder of the
   * writer's choice.
   */
  | { to: 'entry'; kind: EntryKind; folder?: string }
  /** Text and files added to an entry that exists: the text to its notes, files to its media. */
  | { to: 'onto-entry'; entry: string }
  | { to: 'board'; board: string }

/** What a destination needs: a text destination cannot take pictures, a board takes only files. */
export function canFile(item: InboxItem, dest: CaptureDestination['to']): boolean {
  const files = item.attachments.length > 0
  const words = item.body.trim().length > 0 || !!item.url
  switch (dest) {
    case 'board':
      return files
    case 'scene':
    case 'note':
    case 'linked-note':
    case 'stash':
      return words && !files
    default:
      return true
  }
}

/** The item as Markdown text, its link kept when the text does not hold it. */
export function captureText(item: InboxItem): string {
  const body = item.body.trim()
  if (item.url && !body.includes(item.url))
    return body ? `${body}\n\n<${item.url}>` : `<${item.url}>`
  return body
}

export interface Filed {
  /** The scene, note or entry it became (the scene, for the stash). */
  id: string
  title: string
  kind: 'scene' | 'note' | 'stash' | 'entry' | 'board'
}

/**
 * Files an item into the project: it becomes a scene, a note, a stash passage, a World or Research
 * entry, or goes onto an entry or a board, and leaves the Inbox. `fs` is the inbox's file system
 * (the project's own, or the personal inbox for an item filed straight from it).
 */
export async function fileCapture(
  item: InboxItem,
  dest: CaptureDestination,
  ctx: { vault: Vault; world?: World | null; fs?: VaultFs },
): Promise<Filed> {
  const fs = ctx.fs ?? ctx.vault.fs
  if (!canFile(item, dest.to)) throw new Error(`This item cannot go to ${dest.to}.`)
  const text = captureText(item)
  const captured = { captured: item.at }
  const name = item.title.replace(/…$/, '') || 'Untitled'
  const files = async () =>
    Promise.all(
      item.attachments.map(async (p) => ({ name: basename(p), data: await fs.readBytes(p) })),
    )
  let out: Filed
  if (ctx.vault.isCarnet && !CARNET_DESTINATIONS.includes(dest.to))
    throw new Error('A Carnet has no scenes or notes: file it as a page.')
  switch (dest.to) {
    case 'scene':
    case 'note': {
      const n = await ctx.vault.createScene(
        dest.parent,
        name,
        dest.to === 'scene' ? dest.index : undefined,
        text,
        captured,
      )
      out = { id: n.id, title: n.title, kind: n.kind === 'note' ? 'note' : 'scene' }
      break
    }
    case 'linked-note': {
      const n = await ctx.vault.createScene(
        dest.parent ?? ctx.vault.notes.id,
        name,
        undefined,
        text,
        captured,
      )
      await linkNote(ctx.vault, n.id, dest.target)
      out = { id: n.id, title: n.title, kind: 'note' }
      break
    }
    case 'stash': {
      const scene = ctx.vault.node(dest.scene)
      await ctx.vault.saveStash(
        stashAdd(await ctx.vault.readStash(), {
          text,
          from: dest.scene,
          ...(scene ? { title: scene.title } : {}),
        }),
      )
      out = { id: dest.scene, title: scene?.title ?? '', kind: 'stash' }
      break
    }
    case 'entry': {
      const w = need(ctx.world)
      const data: Record<string, unknown> =
        dest.kind === 'source' && item.url
          ? {
              csl: {
                ...item.csl,
                URL: item.url,
                ...(item.clipped ? { accessed: cslDay(item.clipped) } : {}),
              },
            }
          : {}
      // A Source gets its citation key now, so it can be cited at once, and the passages marked.
      if (dest.kind === 'source' && item.highlights?.length)
        data.highlights = item.highlights.map(highlightData)
      if (dest.kind === 'source') {
        const taken = new Set(
          w
            .list('source')
            .map((x) => sourceKey(x) ?? '')
            .filter(Boolean),
        )
        data.key = makeKey({ title: name, ...(data.csl as CslItem | undefined) }, taken)
      }
      const body = dest.kind === 'source' && item.url ? item.body.trim() : text
      let e: Entry = await w.create(dest.kind, name, data, whereIn(dest.folder))
      if (body) e = await w.update(e.id, {}, body)
      for (const f of await files()) e = await w.addMedia(e.id, f.name, f.data)
      out = { id: e.id, title: e.name, kind: 'entry' }
      break
    }
    case 'onto-entry': {
      const w = need(ctx.world)
      let e = w.get(dest.entry)
      if (!e) throw new Error('That entry is gone.')
      if (text)
        e = await w.update(e.id, {}, e.body.trim() ? `${e.body.trimEnd()}\n\n${text}` : text)
      for (const f of await files()) e = await w.addMedia(e.id, f.name, f.data)
      out = { id: e.id, title: e.name, kind: 'entry' }
      break
    }
    case 'board': {
      const w = need(ctx.world)
      let b = w.boards.find((x) => x.id === dest.board)
      if (!b) throw new Error('That board is gone.')
      for (const f of await files()) b = await w.addToBoard(b.id, f.name, f.data)
      out = { id: b.id, title: b.name, kind: 'board' }
      break
    }
  }
  await forget(fs, item)
  return out
}

/** Where a Carnet's Inbox can file an item: a page, onto a page, onto a board. */
export const CARNET_DESTINATIONS: readonly CaptureDestination['to'][] = [
  'entry',
  'onto-entry',
  'board',
]

/** A folder path under the World's root as `World.create` takes it. */
function whereIn(folder: string | undefined): { folder?: string; shelf?: string; root?: boolean } {
  if (folder === undefined) return {}
  if (!folder) return { root: true }
  const [top, ...rest] = folder.split('/')
  return { folder: top, shelf: rest.join('/') }
}

function need(world: World | null | undefined): World {
  if (!world) throw new Error('This project has no World or Research open.')
  return world
}
