import {
  addPage,
  bookPages,
  isMadePage,
  moveToBackMatter,
  PAGE_ORDER,
  setPageOff,
  type PageKind,
} from '@shiro/core'
import { z } from 'zod'
import { findFolder } from './tools'
import { asks, fail, ok, tool } from './toolkit'

/**
 * The book's pages before and after the story (core pages.ts, docs/write/book-pages.md): the cover,
 * the title page, then front matter (copyright, dedication, contents…) and back matter
 * (acknowledgements, about the author…). An agent lists them, adds one where it usually goes,
 * switches one off or on, removes one, or moves a chapter of the writer's after the story. A page
 * the writer writes is a scene: its text is read and edited with read and edit, by its id.
 */
const schema = z.object({
  action: z.enum(['list', 'add', 'off', 'on', 'remove', 'to_back']),
  kind: z
    .enum(PAGE_ORDER as unknown as [PageKind, ...PageKind[]])
    .optional()
    .describe('For add: the kind of page; `page` is a blank page of the writer’s naming.'),
  title: z.string().optional().describe('For add with kind page: its name.'),
  id: z
    .string()
    .optional()
    .describe('For off, on and remove: the page, by id from list. For to_back: the chapter.'),
})

const pages = tool({
  name: 'pages',
  description:
    'The book’s pages before and after the story, in print order: front matter (copyright, dedication, epigraph, contents, foreword, map…) and back matter (acknowledgements, notes, about the author, also by…). Some the writer writes (their text is a scene: read and edit it by id); the others Shiro makes at export from Publish details. list them; add one where it usually goes; off leaves one out of the book, on puts it back; remove one; to_back moves a chapter of the writer’s (appendices) after the story. remove and to_back ask the writer.',
  schema,
  async run(i, ctx) {
    const v = ctx.book.vault
    const all = bookPages(v)
    const cover = (v.project.publish as { cover?: string } | undefined)?.cover
    if (i.action === 'list') {
      const line = (p: (typeof all.front)[number]) =>
        `- [${p.node.id}] ${p.node.title} (${p.kind}${p.made ? ', made at export' : ', written'}${p.off ? ', off' : ''})`
      return ok(
        [
          cover ? 'Cover: set.' : 'Cover: none.',
          'Front:',
          '- Title page',
          ...all.front.map(line),
          'Back:',
          ...(all.back.length ? all.back.map(line) : ['- none']),
        ].join('\n'),
        `Listed ${all.front.length + all.back.length} book pages`,
      )
    }
    if (i.action === 'add') {
      if (!i.kind) return fail('Give the kind of page.')
      const n = await addPage(v, i.kind, i.title ? { title: i.title } : {})
      return ok(
        `Added ${n.title} [${n.id}]${isMadePage(i.kind) ? ', made at export from Publish details' : ''}.`,
        `Added ${n.title}`,
      )
    }
    if (i.action === 'to_back') {
      const f = i.id ? findFolder(ctx.book, i.id) : undefined
      if (!f || v.parentOf(f.id)?.id !== v.manuscript.id)
        return fail(`No chapter "${i.id ?? ''}" at the top of the book.`)
      const wait = asks(ctx, 'pages', i, `Move ${f.title} after the story?`)
      if (wait) return wait
      await moveToBackMatter(v, f.id)
      return ok(`Moved ${f.title} after the story.`, `Moved ${f.title} to the back`)
    }
    const p = [...all.front, ...all.back].find((x) => x.node.id === i.id)
    if (!p) return fail(`No page ${i.id ?? ''}. List them for ids.`)
    if (i.action === 'remove') {
      const wait = asks(ctx, 'pages', i, `Remove the page ${p.node.title}?`)
      if (wait) return wait
      await v.trash(p.node.id)
      return ok(`Removed ${p.node.title}; it is in the trash.`, `Removed ${p.node.title}`)
    }
    await setPageOff(v, p.node.id, i.action === 'off')
    return ok(
      i.action === 'off'
        ? `${p.node.title} is left out of the book.`
        : `${p.node.title} is in the book.`,
      i.action === 'off' ? `Left out ${p.node.title}` : `Put in ${p.node.title}`,
    )
  },
})

export const PAGE_TOOLS = [pages]
