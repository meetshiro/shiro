import {
  parseFile,
  plainTitle,
  planImport,
  planText,
  planWord,
  rtfToMarkdown,
  sourceFromZip,
  splitHeadings,
  type BinderNode,
  type ImportNode,
  type ReportItem,
  type Vault,
} from '@shiro/core'
import { z } from 'zod'
import { fromBase64, namedDocument, type ImportedFile } from '../files'
import { findChapter, isLocked } from './book'
import { countWords } from './text'
import { addOp, fail, ok, tool } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * Bringing a document into the open book (docs/import): Word, Markdown, text, RTF, a zip of
 * Markdown, a Scrivener project or a Novelcrafter export, read as Import reads them for a new
 * project, then added as chapters and scenes. `preview` says what it would make; `add` makes it
 * through the change set, so Manual turns it into one proposal the writer applies or rejects.
 */

/** An upload link is read once: what it held is kept for the rest of the session's calls. */
const uploads = new WeakMap<Vault, Map<string, ImportedFile>>()

const importSchema = z.object({
  action: z.enum(['preview', 'add']),
  url: z
    .string()
    .optional()
    .describe('A public https:// link to the document, such as a download link from another app.'),
  data: z
    .string()
    .optional()
    .describe('Or the document itself, in base64 (a data: URL works too).'),
  upload: z
    .string()
    .optional()
    .describe('Or the id of an upload link the writer dropped the document on (files upload).'),
  name: z
    .string()
    .optional()
    .describe('The file name, with its extension (draft.md), so Markdown is read as Markdown.'),
  after: z
    .string()
    .optional()
    .describe('add: the chapter the new chapters go after; the end of the book by default.'),
  split: z
    .enum(['headings', 'pagebreaks', 'marker'])
    .optional()
    .describe('Word: where chapters and scenes start (headings by default).'),
  marker: z
    .string()
    .optional()
    .describe('Word and text: the line between scenes, such as *** or #.'),
})
type ImportInput = z.infer<typeof importSchema>

interface Chapter {
  title: string
  scenes: { title: string; body: string; meta: Record<string, unknown> }[]
}

interface Read {
  title: string
  chapters: Chapter[]
  notes: number
  entries: number
  report: ReportItem[]
}

async function fileOf(i: ImportInput, ctx: ToolCtx): Promise<ImportedFile | ToolResult> {
  if (!i.data?.trim() && !i.url?.trim() && !i.upload?.trim())
    return fail(
      'Give the document: a public https:// link (url), its bytes in base64 (data), or an upload id (upload).',
    )
  try {
    if (i.data?.trim()) return fromBase64(i.data, i.name, 'document')
    if (i.upload?.trim()) {
      const id = i.upload.trim()
      const kept = uploads.get(ctx.book.vault) ?? new Map<string, ImportedFile>()
      uploads.set(ctx.book.vault, kept)
      let up = kept.get(id) ?? null
      if (!up) {
        if (!ctx.takeUpload) return fail('Upload links are not available here.')
        up = await ctx.takeUpload(id)
        if (!up) return fail('Nothing was dropped on that upload link yet. Ask the writer to.')
        kept.set(id, up)
      }
      return namedDocument(up.data, i.name ?? up.name, 'Document')
    }
    if (!ctx.fetchFile)
      return fail('This Shiro cannot reach links. Pass the document as base64 in data instead.')
    return await ctx.fetchFile(i.url!.trim(), i.name, 'document')
  } catch (err) {
    return fail(`The document was not read. ${(err as Error).message}`)
  }
}

/** A node's scenes, those under it at any depth, each scene with its own text. */
function scenesUnder(n: ImportNode): Chapter['scenes'] {
  if (n.kind === 'folder') return n.children.flatMap(scenesUnder)
  const meta = { ...n.meta }
  delete meta.id
  delete meta.title
  return [{ title: n.title, body: n.body ?? '', meta }, ...n.children.flatMap(scenesUnder)]
}

/**
 * The document as chapters of scenes, the shape a book takes: a folder at the top is a chapter,
 * or a part whose folders are chapters; scenes outside any chapter go in one named after the
 * document.
 */
function chaptersOf(nodes: ImportNode[], title: string): Chapter[] {
  const out: Chapter[] = []
  let loose: Chapter | null = null
  const add = (c: Chapter) => {
    if (c.scenes.length) out.push(c)
  }
  for (const n of nodes) {
    if (n.kind !== 'folder') {
      if (!loose) {
        loose = { title: out.length ? `${title} (${out.length + 1})` : title, scenes: [] }
        out.push(loose)
      }
      loose.scenes.push(...scenesUnder(n))
      continue
    }
    loose = null
    if (n.children.some((c) => c.kind === 'folder')) {
      // A part: its chapters, and its own scenes in a chapter named after it.
      let own: Chapter | null = null
      for (const c of n.children) {
        if (c.kind === 'folder') {
          own = null
          add({ title: c.title, scenes: scenesUnder(c) })
        } else {
          if (!own) {
            own = { title: n.title, scenes: [] }
            out.push(own)
          }
          own.scenes.push(...scenesUnder(c))
        }
      }
    } else add({ title: n.title, scenes: scenesUnder(n) })
  }
  return out.filter((c) => c.scenes.length)
}

const count = (nodes: ImportNode[], kind: ImportNode['kind']): number =>
  nodes.reduce((n, x) => n + (x.kind === kind ? 1 : 0) + count(x.children, kind), 0)

async function readDocument(f: ImportedFile, i: ImportInput): Promise<Read> {
  const ext = f.name.split('.').pop()!.toLowerCase()
  const opts = {
    ...(i.split ? { split: i.split } : {}),
    ...(i.marker?.trim() ? { marker: i.marker.trim() } : {}),
  }
  const title = plainTitle(f.name.replace(/\.rtf$/i, ''))
  const fromNodes = (nodes: ImportNode[]): Read => ({
    title,
    chapters: chaptersOf(nodes, title),
    notes: 0,
    entries: 0,
    report: [],
  })
  if (ext === 'rtf')
    return fromNodes(
      splitHeadings(rtfToMarkdown(new TextDecoder('latin1').decode(f.data)).markdown),
    )
  if (ext === 'md')
    return fromNodes(splitHeadings(parseFile(new TextDecoder().decode(f.data)).body))
  const plan =
    ext === 'docx'
      ? await planWord(f.name, f.data, opts)
      : ext === 'zip'
        ? await planImport(sourceFromZip(f.name, f.data), opts)
        : await planText(f.name, f.data, opts.marker)
  return {
    title: plan.title || title,
    chapters: chaptersOf(plan.manuscript, plan.title || title),
    notes: count(plan.notes, 'scene') + count(plan.notes, 'note'),
    entries: plan.entries.length,
    report: plan.report,
  }
}

const words = (c: Chapter) => c.scenes.reduce((n, s) => n + countWords(s.body), 0)
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The top of the manuscript a chapter is in: itself, or the part that holds it. */
function topOf(v: Vault, n: BinderNode): BinderNode | undefined {
  let at: BinderNode | undefined = n
  while (at) {
    const parent = v.parentOf(at.id)
    if (!parent || parent.id === v.manuscript.id) return at
    at = parent
  }
  return undefined
}

export const importDocument = tool({
  name: 'import',
  description:
    'Bring a document into the open book: Word (.docx), Markdown, text, RTF, a zip of Markdown, a Shiro project’s zip (its chapters), a Scrivener project or a Novelcrafter export, up to 50 MB, from a public https:// link, base64 data, or an upload link the writer dropped it on. preview: the chapters and scenes it would make, with word counts. add: adds them after a chapter or at the end of the book; in Manual they wait for the writer as one proposal. Notes, World entries and pictures of the source are not brought in.',
  schema: importSchema,
  async run(i, ctx) {
    const b = ctx.book
    const v = b.vault
    const got = await fileOf(i, ctx)
    if ('content' in got) return got
    let doc: Read
    try {
      doc = await readDocument(got, i)
    } catch (err) {
      return fail(`${got.name} could not be read. ${(err as Error).message}`)
    }
    if (!doc.chapters.length) return fail(`${got.name} has no text to import.`)
    const scenes = doc.chapters.reduce((n, c) => n + c.scenes.length, 0)
    const total = doc.chapters.reduce((n, c) => n + words(c), 0)
    const after = i.after?.trim() ? findChapter(b, i.after) : undefined
    if (i.after?.trim() && !after)
      return fail(`No chapter "${i.after}". Read the outline for them.`)
    const left = [
      doc.notes ? plural(doc.notes, 'note') : '',
      doc.entries ? plural(doc.entries, 'World entry', 'World entries') : '',
    ].filter(Boolean)
    const summary = `${plural(doc.chapters.length, 'chapter')} and ${plural(scenes, 'scene')}, ${plural(total, 'word')}`
    if (i.action === 'preview') {
      const lines = doc.chapters.map(
        (c) =>
          `${c.title} (${plural(c.scenes.length, 'scene')}, ${plural(words(c), 'word')})\n${c.scenes
            .map((s) => `  - ${s.title} (${plural(countWords(s.body), 'word')})`)
            .join('\n')}`,
      )
      const notes = [
        left.length ? `Not brought in: ${left.join(', ')}.` : '',
        ...doc.report.map((r) => `Note: ${r.key}${r.count ? ` (${r.count})` : ''}.`),
      ].filter(Boolean)
      return ok(
        `${got.name} would add ${summary}${after ? `, after ${after.title}` : ', at the end of the book'}:\n${lines.join('\n')}${notes.length ? `\n\n${notes.join('\n')}` : ''}`,
        `Previewed ${got.name}: ${summary}`,
      )
    }
    if (isLocked(b, v.manuscript.id))
      return fail('The book is locked. Only the writer can unlock it.')
    const top = v.manuscript.children
    const ancestor = after ? topOf(v, after) : undefined
    const base = ancestor ? top.indexOf(ancestor) + 1 : undefined
    let refused = 0
    for (const [k, c] of doc.chapters.entries()) {
      const r = await addOp(ctx, {
        kind: 'create-chapter',
        chapter: '',
        title: c.title,
        ...(base !== undefined ? { index: base + k } : {}),
      })
      if (r === 'refused' || r === 'stale') refused++
      const parentOp = ctx.changes.ops.length - 1
      for (const s of c.scenes) {
        const rs = await addOp(ctx, {
          kind: 'create-scene',
          scene: '',
          title: s.title,
          parent: '',
          parentOp,
          body: s.body,
          ...(Object.keys(s.meta).length ? { meta: s.meta } : {}),
        })
        if (rs === 'refused' || rs === 'stale') refused++
      }
    }
    const where = after ? `after ${after.title}` : 'at the end of the book'
    const waiting = ctx.mode === 'manual'
    const line = waiting
      ? `Proposed ${summary} from ${got.name}, ${where}`
      : `Added ${summary} from ${got.name}, ${where}`
    const out = `${line}.${refused ? ` ${plural(refused, 'part')} could not be added.` : ''}${left.length ? ` Not brought in: ${left.join(', ')}.` : ''}`
    return refused ? fail(out, line) : ok(out, line)
  },
})

export const IMPORT_TOOLS = [importDocument] as const
