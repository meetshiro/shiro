// Markdown folders and plain text files.
import { parseFile } from '../vault/frontmatter'
import { splitName } from '../vault/names'
import { splitHeadings } from './novelcrafter'
import {
  guessLanguage,
  isChapterLine,
  plainTitle,
  type ImportFile,
  type ImportNode,
  type ImportPlan,
  type ImportSource,
} from './plan'
import { guessLegacy, legacyToUnicode } from '../hindi/legacy'
import { decodeText } from './decode'
import {
  aozoraText,
  isJapaneseBreak,
  isJapaneseChapter,
  isJapaneseText,
  japaneseParagraphs,
} from './japanese'
import { proseLine } from './rtf'

const MD = /\.(md|markdown)$/i

/**
 * A folder of Markdown files: folders become binder folders, front matter is kept as metadata. A
 * single Markdown file holding headings is a whole book: its headings make the chapters (and its
 * deepest level the scenes), as a Novelcrafter manuscript's do.
 */
export async function planMarkdown(source: ImportSource): Promise<ImportPlan> {
  const dec = new TextDecoder()
  const one = source.files.length === 1 && !source.files[0]!.includes('/') ? source.files[0]! : null
  if (one && MD.test(one)) {
    const parsed = parseFile(decodeText(await source.read(one)))
    if (/^#{1,6}\s+\S/m.test(parsed.body)) {
      const title = parsed.data.title
      return {
        kind: 'markdown',
        title: typeof title === 'string' && title ? title : plainTitle(source.name),
        language: guessLanguage(parsed.body),
        type: 'novel',
        manuscript: splitHeadings(parsed.body),
        notes: [],
        entries: [],
        files: [],
        labels: [],
        statuses: [],
        report: [],
      }
    }
  }
  const files = source.files.filter((f) => !f.split('/').some((p) => p.startsWith('.')))
  // A folder holding a single folder: use the inner one as the root.
  const tops = new Set(files.map((f) => f.split('/')[0]!))
  const prefix = tops.size === 1 && files.every((f) => f.includes('/')) ? `${[...tops][0]}/` : ''
  const root: ImportNode = { title: '', kind: 'folder', meta: {}, children: [] }
  const folders = new Map<string, ImportNode>([['', root]])
  const folder = (path: string): ImportNode => {
    const hit = folders.get(path)
    if (hit) return hit
    const parent = folder(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
    const node: ImportNode = {
      title: splitName(path.split('/').pop()!).title,
      kind: 'folder',
      meta: { order: path.split('/').pop() },
      children: [],
    }
    parent.children.push(node)
    folders.set(path, node)
    return node
  }
  let text = ''
  const extra: ImportFile[] = []
  for (const f of files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const rel = f.slice(prefix.length)
    if (!rel) continue
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    if (!MD.test(rel)) {
      if (/\.(png|jpe?g|gif|webp|svg|pdf)$/i.test(rel))
        extra.push({ path: `Research/${rel}`, data: await source.read(f) })
      continue
    }
    const parsed = parseFile(dec.decode(await source.read(f)))
    text += `${parsed.body}\n`
    const meta = { ...parsed.data }
    delete meta.id
    folder(dir).children.push({
      title:
        typeof meta.title === 'string' && meta.title
          ? meta.title
          : splitName(rel.split('/').pop()!).title,
      kind: 'scene',
      body: parsed.body,
      meta,
      children: [],
    })
  }
  const clean = (n: ImportNode) => {
    delete n.meta.order
    n.children.forEach(clean)
  }
  clean(root)
  // A vault-shaped folder: Manuscript and Notes are used as they are.
  const byName = (t: string) =>
    root.children.find((c) => c.kind === 'folder' && c.title.toLowerCase() === t)
  const ms = byName('manuscript')
  const notes = byName('notes')
  return {
    kind: 'markdown',
    title: plainTitle(prefix ? prefix.slice(0, -1) : source.name),
    language: guessLanguage(text),
    type: 'novel',
    manuscript: ms ? ms.children : root.children.filter((c) => c !== notes),
    notes: ms ? (notes?.children ?? []) : [],
    entries: [],
    files: extra,
    labels: [],
    statuses: [],
    report: [],
  }
}

/** A plain text file, split into scenes on a marker line and into chapters on "Chapter" lines. */
export async function planText(name: string, data: Uint8Array, marker = ''): Promise<ImportPlan> {
  // UTF-16 with its byte order mark, UTF-8, else Windows-1252 (decodeText).
  const read = decodeText(data)
  // Hindi typed in a font from before Unicode names no font in a text file: its commonest words
  // tell ("gS" is है).
  const legacy = guessLegacy(read)
  const raw = legacy ? legacyToUnicode(read, legacy) : read
  const japanese = isJapaneseText(raw)
  const text = japanese ? aozoraText(raw) : raw
  const isMarker = (l: string) =>
    marker.trim()
      ? l.trim() === marker.trim()
      : /^\s*(\*\s*\*\s*\*|#|⁂|\*)\s*$/.test(l) || (japanese && isJapaneseBreak(l))
  const manuscript: ImportNode[] = []
  let chapter: ImportNode | null = null
  let lines: string[] = []
  const flush = () => {
    const body = japanese
      ? japaneseParagraphs(lines)
      : lines
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
    lines = []
    if (!body) return
    const target = chapter ? chapter.children : manuscript
    target.push({ title: `${target.length + 1}`, kind: 'scene', body, meta: {}, children: [] })
  }
  const all = text.split('\n')
  for (const [i, line] of all.entries()) {
    // A heading stands on its own line between blank ones: in text wrapped by hand, a line of a
    // paragraph that happens to start with "Chapter" stays in the paragraph.
    const alone = !all[i - 1]?.trim() && !all[i + 1]?.trim()
    if ((alone && isChapterLine(line)) || (japanese && isJapaneseChapter(line))) {
      flush()
      chapter = { title: line.trim(), kind: 'folder', meta: {}, children: [] }
      manuscript.push(chapter)
    } else if (isMarker(line)) flush()
    // A line of plain text is prose, whatever it starts with: a dash, a number, a "#". Its
    // indent, which Markdown would read as code from a tab or four spaces, is not kept.
    else lines.push(proseLine(line.replace(/^(?: {4,}|\t+)[ \t]*/, '')))
  }
  flush()
  return {
    kind: 'text',
    title: plainTitle(name),
    language: guessLanguage(text),
    type: 'novel',
    manuscript,
    notes: [],
    entries: [],
    files: [],
    labels: [],
    statuses: [],
    report: legacy ? [{ key: 'legacyHindi', count: raw.split(/\n+/).filter(Boolean).length }] : [],
  }
}
