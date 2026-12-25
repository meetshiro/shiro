import { isJapaneseText } from './japanese'
import { notebookRoot, typeOf, type BookFormat, type BookSettings } from '../book'
import { addKeywords, fieldsOf, saveFields, sceneKeywords, type SceneFieldDef } from '../fields'
import { addLabels, statusesFor } from '../meta'
import type { ProjectType } from '../project'
import type { TemplateDefaults } from '../templates/parse'
import type { VaultFs } from '../vault/fs'
import { duplicateVault } from '../vault/copy'
import { Vault } from '../vault/vault'
import type { EntryKind } from '../world/kinds'
import { World } from '../world/world'
import { momentLine } from '../moments'
import type { ShiroImport } from './shiro'

/** What an import reads: a folder's files (a .scriv package, a Markdown folder) or one file. */
export interface ImportSource {
  /** The file or folder name the writer picked, such as "My Novel.scriv" or "draft.docx". */
  name: string
  /** Every file, as POSIX paths relative to the source. A single file lists its own name. */
  files: string[]
  read(path: string): Promise<Uint8Array>
}

export type ImportKind =
  | 'shiro'
  | 'scrivener'
  | 'novelcrafter'
  | 'docx'
  | 'markdown'
  | 'text'
  | 'fountain'
  | 'fdx'
  | 'rtf'
  | 'odt'

export interface ImportNode {
  title: string
  kind: 'folder' | 'scene' | 'note'
  /** Markdown text, for scenes and notes. */
  body?: string
  /**
   * Front matter: synopsis, label, status, keywords, compile, custom fields. A folder's: the scene
   * template its new scenes use (`template`), one of the plan's `files`.
   */
  meta: Record<string, unknown>
  children: ImportNode[]
  /** Older versions of the text, oldest first. */
  snapshots?: { at: string; name?: string; body: string }[]
  /**
   * A note that is also one of the plan's `entries` (a document of a Characters or Places
   * folder): when the writer asks for World entries it becomes the entry, and is not a note too.
   */
  entry?: boolean
}

export interface ImportEntry {
  kind: EntryKind
  name: string
  body: string
  data: Record<string, unknown>
  /** Files the entry owns, kept in its assets (a saved web page on a Source). */
  media?: { name: string; data: Uint8Array }[]
}

export interface ImportFile {
  /** Where the file goes in the vault, such as "Research/map.pdf". */
  path: string
  data: Uint8Array
  /** A text file (a template), written as text. */
  text?: string
}

/** One line of the import report: something not carried over, or carried over differently. */
export interface ReportItem {
  key:
    | 'compileFormats'
    | 'aliases'
    | 'trash'
    | 'templates'
    | 'comments'
    | 'pictures'
    | 'webArchives'
    | 'unknownFiles'
    | 'complexLayout'
    | 'textBoxes'
    | 'legacyHindi'
    | 'unreadable'
    | 'series'
    | 'otherProjects'
    /** Scrivener placeholders in template sheets that no variable says the same as, dropped. */
    | 'templateTags'
    /** Custom metadata of a type Shiro's fields do not have, kept as text. */
    | 'textFields'
    /**
     * Keywords inside another keyword: Shiro's keywords are one list (docs/templates/README.md,
     * “Templates from other apps”).
     */
    | 'nestedKeywords'
  count?: number
  /** Titles or paths, for the detail line. */
  items?: string[]
}

export interface ImportPlan {
  kind: ImportKind
  title: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  type: ProjectType
  /** A script (docs/script): a screenplay; absent for prose. */
  format?: BookFormat
  /** The writer, from a script's title page. */
  author?: string
  manuscript: ImportNode[]
  notes: ImportNode[]
  /** Candidate World entries, created only when the writer asks to scan for them. */
  entries: ImportEntry[]
  /** Sources made whatever the writer picks: saved web pages, each with its copy of the page. */
  sources?: ImportEntry[]
  files: ImportFile[]
  /** Label and status names found in the source, for the mapping step. */
  labels: string[]
  /** A label's colour in the source, red, green and blue from 0 to 1 (Scrivener's `Color`). */
  labelColors?: Record<string, [number, number, number]>
  statuses: string[]
  /** Every keyword the source defines, used or not, for a template made from it. */
  keywords?: string[]
  /** Custom scene fields the source defines (Scrivener's custom metadata), docs/fields. */
  fields?: SceneFieldDef[]
  /**
   * The template the book's new scenes use (Scrivener's Draft folder's Default Template for
   * Subdocuments): one of `files`. A folder's own is `template` in its `meta`.
   */
  defaults?: Pick<TemplateDefaults, 'scene'>
  report: ReportItem[]
  /** A Shiro project: its files, copied whole by `applyImport` (shiro.ts). */
  shiro?: ShiroImport
}

export interface ImportOptions {
  /** Source label or status name to the Shiro name; a missing key keeps the source's name. */
  labelMap?: Record<string, string>
  statusMap?: Record<string, string>
  /** Turn folders such as "Characters" and "Places" into World entries. */
  scanWorld?: boolean
  title?: string
  language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  /** The short way of saying what the book is; `book` says it in full and wins. */
  type?: ProjectType
  /** What the book is (Settings › Book): its genre and shape, as New project sets them. */
  book?: Pick<BookSettings, 'fiction' | 'genre' | 'shape'>
}

/**
 * Gives a manuscript the shape Shiro reads: the book's folders are parts, chapters and nothing
 * deeper, so a folder inside a chapter would make Export print that chapter as a part. A source
 * where a document holds documents (Scrivener) is shaped by where that document sits:
 * - at the top, or in a part, it is a chapter: a folder whose first scene is its own text, if any.
 *   A top folder is a part when it holds a folder, or a document named as a chapter ("Chapter 2",
 *   "Chapitre II", "12") that holds documents;
 * - inside a chapter it is one scene, and the text of the documents under it follows as moments
 *   (moments.ts), named after them, so nothing is lost and the book reads the same.
 */
export function shapeManuscript(nodes: ImportNode[]): ImportNode[] {
  const holds = (n: ImportNode) => n.kind !== 'folder' && n.children.length > 0
  const chapterName = (t: string) =>
    /^\s*(?:chapter|chapitre|kapitel|capítulo|capitulo|ch\.|kap\.|cap\.)(?![\p{L}])/iu.test(t) ||
    /^\s*(?:[0-9]+|[ivxlc]+)\.?\s*$/i.test(t)
  const isPart = (n: ImportNode) =>
    n.children.some((c) => c.kind === 'folder' || (holds(c) && chapterName(c.title)))
  const shape = (list: ImportNode[], depth: number, inChapter: boolean): ImportNode[] =>
    list.map((n) => {
      if (n.kind === 'folder') {
        const part = !inChapter && depth === 0 && isPart(n)
        return { ...n, children: shape(n.children, depth + 1, !part) }
      }
      if (!holds(n)) return n
      if (!inChapter && depth < 2) {
        const own: ImportNode[] = n.body?.trim() ? [{ ...n, children: [] }] : []
        return {
          title: n.title,
          kind: 'folder',
          meta: {},
          children: shape([...own, ...n.children], depth + 1, true),
        }
      }
      return { ...n, body: withMoments(n), children: [] }
    })
  return shape(nodes, 0, false)
}

/** A document's text, then the text of every document under it, each after a moment of its name. */
function withMoments(n: ImportNode): string {
  const parts = [n.body?.trim() ?? '']
  const walk = (list: ImportNode[]) => {
    for (const c of list) {
      parts.push(momentLine(c.title), c.body?.trim() ?? '')
      walk(c.children)
    }
  }
  walk(n.children)
  return parts.filter(Boolean).join('\n\n')
}

export function countNodes(nodes: ImportNode[]): {
  folders: number
  scenes: number
  words: number
} {
  let folders = 0
  let scenes = 0
  let words = 0
  const walk = (ns: ImportNode[]) => {
    for (const n of ns) {
      if (n.kind === 'folder') folders++
      else {
        scenes++
        words += (n.body ?? '').split(/\s+/).filter(Boolean).length
      }
      walk(n.children)
    }
  }
  walk(nodes)
  return { folders, scenes, words }
}

/**
 * The notes an import makes. With World entries asked for, the documents that become entries are
 * left out, and so is a folder that held nothing else: one sheet is not kept twice, as an entry
 * and as a note. A document under such a sheet is no entry, and stays in a folder of its name.
 */
export function importNotes(
  plan: ImportPlan,
  opts: Pick<ImportOptions, 'scanWorld'>,
): ImportNode[] {
  if (!opts.scanWorld) return plan.notes
  const kept = (nodes: ImportNode[]): ImportNode[] =>
    nodes.flatMap((n): ImportNode[] => {
      const children = kept(n.children)
      if (n.kind === 'folder')
        return children.length || !n.children.length ? [{ ...n, children }] : []
      if (!n.entry) return [{ ...n, children }]
      return children.length ? [{ title: n.title, kind: 'folder', meta: {}, children }] : []
    })
  return kept(plan.notes)
}

/** Writes a plan into a new vault on `fs`. Returns the opened vault. */
export async function applyImport(
  plan: ImportPlan,
  fs: VaultFs,
  opts: ImportOptions = {},
): Promise<Vault> {
  if (plan.shiro?.series) throw new Error('A whole series is made with applySeriesImport')
  if (plan.shiro) {
    // A Shiro project is copied as it is, under a new project id: the settings it brings are its
    // own, so only the title the writer typed applies.
    const title = opts.title?.trim() || plan.title
    await duplicateVault(plan.shiro.fs, fs, title)
    const vault = await Vault.open(fs, title)
    await vault.scan()
    return vault
  }
  const vault = await Vault.create(fs, {
    title: opts.title ?? plan.title,
    type: opts.book
      ? typeOf({ format: plan.format ?? 'prose', ...opts.book })
      : (opts.type ?? plan.type),
    ...(opts.book
      ? { book: { format: plan.format ?? ('prose' as const), ...opts.book } }
      : plan.format
        ? { book: { format: plan.format } }
        : {}),
    language: opts.language ?? plan.language,
  })
  const map = (v: unknown, m: Record<string, string> | undefined) =>
    typeof v === 'string' ? (m?.[v] ?? v) : v
  const used = {
    labels: new Set<string>(),
    statuses: new Set<string>(),
    keywords: new Set<string>(),
  }
  const metaOf = (n: ImportNode) => {
    const meta: Record<string, unknown> = { ...n.meta }
    if (meta.label !== undefined) {
      meta.label = map(meta.label, opts.labelMap)
      if (!meta.label) delete meta.label
      else used.labels.add(meta.label as string)
    }
    if (meta.status !== undefined) {
      meta.status = map(meta.status, opts.statusMap)
      if (!meta.status) delete meta.status
      else used.statuses.add(meta.status as string)
    }
    for (const k of sceneKeywords({ meta })) used.keywords.add(k)
    return meta
  }
  const write = async (parentId: string, nodes: ImportNode[]) => {
    for (const n of nodes) {
      if (n.kind === 'folder') {
        const f = await vault.createFolder(parentId, n.title || 'Untitled')
        if (typeof n.meta.template === 'string')
          await vault.updateFolder(f.id, { template: n.meta.template })
        await write(f.id, n.children)
        continue
      }
      const s = await vault.createScene(parentId, n.title || 'Untitled')
      for (const snap of n.snapshots ?? [])
        await vault.addSnapshot(s.id, snap.body, new Date(snap.at), snap.name)
      await vault.saveScene(s.id, n.body ?? '', metaOf(n), { record: false })
      if (n.children.length) {
        // A document with children: its children follow it in a folder of the same name.
        const f = await vault.createFolder(parentId, n.title || 'Untitled')
        await write(f.id, n.children)
      }
    }
  }
  await write(vault.manuscript.id, plan.manuscript)
  await write(vault.notes.id, importNotes(plan, opts))

  // Labels and statuses the source used, appended to the project's lists so they show in menus.
  // A new project has no labels, so these are the only ones it starts with.
  if (used.labels.size) await addLabels(vault, [...used.labels])
  const statuses = statusesFor(vault.project)
  const newStatuses = [...used.statuses].filter((s) => !statuses.includes(s))
  if (newStatuses.length) await vault.saveProject({ statuses: [...statuses, ...newStatuses] })
  if (plan.defaults?.scene) await vault.saveProject({ template_defaults: plan.defaults })

  // Keywords the scenes carry, and the source's custom fields, so they show in menus and columns.
  if (used.keywords.size) await addKeywords(vault, [...used.keywords])
  if (plan.fields?.length) {
    const have = fieldsOf(vault)
    await saveFields(vault, [
      ...have,
      ...plan.fields.filter((f) => !have.some((h) => h.key === f.key)),
    ])
  }

  for (const f of plan.files) {
    const dir = f.path.slice(0, f.path.lastIndexOf('/'))
    if (dir && !(await fs.exists(dir))) await fs.mkdir(dir)
    if (f.text !== undefined) await fs.write(f.path, f.text)
    else await fs.writeBytes(f.path, f.data)
  }

  const wanted = [...(opts.scanWorld ? plan.entries : []), ...(plan.sources ?? [])]
  if (wanted.length) {
    const root = notebookRoot(vault.project)
    await fs.mkdir(root)
    const world = await World.open(fs, root)
    for (const e of wanted) {
      let entry = await world.create(e.kind, e.name, e.data)
      if (e.body) entry = await world.update(entry.id, {}, e.body)
      for (const m of e.media ?? []) entry = await world.addMedia(entry.id, m.name, m.data)
    }
  }
  await vault.scan()
  return vault
}

/** Guesses English, French, German or Spanish from common words. */
export function guessLanguage(text: string): 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' {
  // A script of its own says it: kana for Japanese, Devanagari for Hindi.
  if (isJapaneseText(text)) return 'ja'
  const sample = text.slice(0, 20000).toLowerCase()
  const letters = sample.match(/\p{L}/gu)?.length ?? 0
  if ((sample.match(/[\u0904-\u0939]/g)?.length ?? 0) * 2 > letters) return 'hi'
  const count = (words: string[]) =>
    words.reduce(
      (n, w) => n + (sample.match(new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, 'gu'))?.length ?? 0),
      0,
    )
  const fr = count([
    'le',
    'la',
    'les',
    'et',
    'est',
    'une',
    'des',
    'qui',
    'dans',
    'pas',
    'elle',
    'il',
  ])
  const en = count(['the', 'and', 'is', 'was', 'of', 'to', 'she', 'he', 'it', 'in', 'that', 'with'])
  const de = count([
    'der',
    'die',
    'und',
    'ist',
    'nicht',
    'sie',
    'er',
    'ich',
    'das',
    'mit',
    'sich',
    'auf',
  ])
  const es = count([
    'el',
    'los',
    'las',
    'y',
    'que',
    'en',
    'una',
    'por',
    'con',
    'para',
    'pero',
    'se',
  ])
  const counts = { en, fr, de, es }
  return (Object.keys(counts) as (keyof typeof counts)[]).reduce((a, b) =>
    counts[b] > counts[a] ? b : a,
  )
}

/**
 * A line that opens a chapter in text without headings: "Chapter 3", "CHAPTER I. I GO TO STYLES",
 * "Chapitre deux : le port". The word, a number (figures, Roman numerals or a word), and at most a
 * short name after it.
 */
export function isChapterLine(line: string): boolean {
  return (
    /^\s*(chapter|chapitre|kapitel|capítulo|capitulo)\s+([0-9]+|[ivxlc]+|\p{L}+)\b.{0,60}$/iu.test(
      line,
    ) ||
    // Hindi names its chapters अध्याय, भाग, परिच्छेद or खंड, with a figure or a number in words.
    /^\s*(?:अध्याय|भाग|परिच्छेद|खंड|खण्ड|प्रकरण)[\s\-–:]+(?:[0-9०-९]+|एक|दो|तीन|चार|पाँच|पांच|छह|छः|सात|आठ|नौ|दस|पहला|दूसरा|तीसरा|चौथा)(?![\p{L}\p{M}\p{N}]).{0,60}$/u.test(
      line,
    )
  )
}

export function plainTitle(name: string): string {
  return (
    name
      .replace(/\.(scriv|docx|md|markdown|txt|text|zip|fountain|spmd|fdx)$/i, '')
      .replace(/[_]+/g, ' ')
      .trim() || 'Untitled'
  )
}
