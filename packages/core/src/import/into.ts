import { bookOf, isScriptFormat, type BookFormat } from '../book'
import { addPage, PAGE_SIDE, type PageKind, type PageSide } from '../pages'
import type { BinderNode, Vault } from '../vault/vault'
import type { ImportNode, ImportPlan } from './plan'

/**
 * Brings files into a book that already exists, from Write's Upload and from files dropped on its
 * outline (docs/specs/2026-11-22-write-new.md). Home's import makes a new book
 * (`applyImport`); this adds chapters, scenes or pages where the writer asked, in one entry of
 * the book's history, and the text it brings is the book's, never the day's writing: scenes are
 * made with their text, which `recordWords` never sees.
 */

export interface IntoOptions {
  /** The folder it goes in and its place there (undefined: at the end). */
  at: { parentId: string; index?: number }
  /**
   * `tree`: chapters as chapters, scenes as scenes. `scenes`: every scene, in order, chapters
   * dropped (a writer who may write in one chapter only, or a drop on a scene). `pages`: each top
   * item a page before or after the story.
   */
  as: 'tree' | 'scenes' | 'pages'
  /** With `pages`: the side. */
  side?: PageSide
  /**
   * With `tree`: a file with no chapters of its own becomes one chapter named after it (always
   * so with several files; asked for a file of scenes dropped on a part, or in a book with none).
   */
  wrap?: boolean
  /** Items that become a book page instead (the preview's switches), by `nodeKey`. */
  pages?: Record<string, PageKind | null>
  /** The file's or folder's name, for the history entry ("Upload Draft.docx"). */
  name: string
  /** Told the history entry's id, for Undo. */
  onEntry?: (id: string) => void
}

export interface AddedImport {
  /** What was made at the top, in order: trashing these undoes it when history is off. */
  ids: string[]
  chapters: number
  scenes: number
  pages: number
  /** The first scene or page made, to open. */
  first?: string
}

/** An item's key in a list of plans: the plan, then its place at each depth ("0/2/1"). */
export const nodeKey = (plan: number, path: number[]) => [plan, ...path].join('/')

/** A chapter's name Shiro gives it by its place, as for chapters the writer didn't name. */
const AUTO_TITLE = /^\s*\d*\s*$/

export async function addImport(
  v: Vault,
  plans: ImportPlan[],
  opts: IntoOptions,
): Promise<AddedImport> {
  const out: AddedImport = { ids: [], chapters: 0, scenes: 0, pages: 0 }
  const book = bookOf(v.project, v.series).format ?? 'prose'
  const metaOf = (n: ImportNode, format: BookFormat | undefined) => {
    const meta: Record<string, unknown> = {}
    if (typeof n.meta.synopsis === 'string' && n.meta.synopsis) meta.synopsis = n.meta.synopsis
    // A screenplay into a prose book stays a screenplay, and prose into a script stays prose.
    const from = format ?? 'prose'
    if (isScriptFormat(from) !== isScriptFormat(book)) meta.format = from
    return meta
  }
  const seen = (n: BinderNode, top: boolean) => {
    if (top) out.ids.push(n.id)
    if (!out.first && n.kind !== 'folder') out.first = n.id
  }
  let index = opts.at.index

  async function scene(
    parentId: string,
    n: ImportNode,
    format: BookFormat | undefined,
    top: boolean,
  ) {
    const at = top ? index : undefined
    const made = await v.createScene(
      parentId,
      n.title || 'Untitled',
      at,
      n.body ?? '',
      metaOf(n, format),
    )
    if (top && index !== undefined) index++
    out.scenes++
    seen(made, top)
    return made
  }
  async function folder(parentId: string, title: string, top: boolean) {
    const at = top ? index : undefined
    const auto = AUTO_TITLE.test(title)
    const made = await v.createFolder(parentId, auto ? v.chapterTitle(1) : title, at, { auto })
    if (top && index !== undefined) index++
    out.chapters++
    if (top) out.ids.push(made.id)
    return made
  }
  /** Writes `nodes` into `parentId` as they are, folders as chapters. */
  async function tree(
    parentId: string,
    nodes: ImportNode[],
    format: BookFormat | undefined,
    key: (i: number) => number[],
    top: boolean,
  ) {
    for (const [i, n] of nodes.entries()) {
      if (await asPage(n, key(i))) continue
      if (n.kind === 'folder') {
        const f = await folder(parentId, n.title, top)
        await tree(f.id, n.children, format, (j) => [...key(i), j], false)
        continue
      }
      await scene(parentId, n, format, top)
      if (n.children.length) {
        // A document with children: they follow it in a folder of the same name, as on import.
        const f = await folder(parentId, n.title, top)
        await tree(f.id, n.children, format, (j) => [...key(i), j], false)
      }
    }
  }
  /** Every scene under `nodes`, depth first, each at the top. */
  async function flat(
    parentId: string,
    nodes: ImportNode[],
    format: BookFormat | undefined,
    key: (i: number) => number[],
  ) {
    for (const [i, n] of nodes.entries()) {
      if (await asPage(n, key(i))) continue
      if (n.kind !== 'folder') await scene(parentId, n, format, true)
      await flat(parentId, n.children, format, (j) => [...key(i), j])
    }
  }
  /** An item the preview made a book page: that page, its text written in. */
  let planIndex = 0
  async function asPage(n: ImportNode, path: number[]) {
    const kind = opts.pages?.[nodeKey(planIndex, path)]
    if (!kind) return false
    const page = await addPage(v, kind, { side: PAGE_SIDE[kind] })
    await v.saveScene(page.id, joined(n), {}, { record: false })
    out.pages++
    seen(page, true)
    return true
  }
  async function pages(side: PageSide, nodes: ImportNode[]) {
    for (const [i, n] of nodes.entries()) {
      if (await asPage(n, [i])) continue
      const made = await v.createPage(
        side,
        n.title || 'Untitled',
        { page: 'page' },
        joined(n),
        index,
      )
      if (index !== undefined) index++
      out.pages++
      seen(made, true)
    }
  }

  await v.history.batch(
    { what: 'import', label: opts.name, ...(opts.onEntry ? { onEntry: opts.onEntry } : {}) },
    async () => {
      for (const [p, plan] of plans.entries()) {
        planIndex = p
        const nodes = plan.manuscript
        const key = (i: number) => [i]
        if (opts.as === 'pages') await pages(opts.side ?? 'back', nodes)
        else if (opts.as === 'scenes') await flat(opts.at.parentId, nodes, plan.format, key)
        else if ((opts.wrap || plans.length > 1) && !nodes.some((n) => n.kind === 'folder')) {
          // Several files: one chapter per file that has none of its own, named after the file.
          const f = await folder(opts.at.parentId, plan.title, true)
          await tree(f.id, nodes, plan.format, key, false)
        } else await tree(opts.at.parentId, nodes, plan.format, key, true)
      }
    },
  )
  return out
}

/** An item's text as one page: a chapter's scenes joined, each under its title. */
function joined(n: ImportNode): string {
  if (n.kind !== 'folder' && !n.children.length) return n.body ?? ''
  const parts: string[] = []
  if (n.kind !== 'folder' && n.body) parts.push(n.body)
  for (const c of n.children) {
    const text = joined(c)
    parts.push(c.title && !AUTO_TITLE.test(c.title) ? `## ${c.title}\n\n${text}` : text)
  }
  return parts.filter((x) => x.trim()).join('\n\n')
}
