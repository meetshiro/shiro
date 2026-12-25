import { z } from 'zod'
import type { McpHost } from '../host'
import { failed, result, type McpResult } from '../registry'
import { overviewOf, overviewText, readingOf, readingText, reviewOf, reviewText } from './data'

/**
 * Shiro's views in clients that show MCP Apps, such as Claude (docs/agents/mcp.md section 8.1).
 * One page, `ui://shiro/book`, draws all three: the book at a glance (`overview`), a chapter to
 * read (`reading`) and the changes waiting for the writer (`review`). Each answers as text too,
 * for clients without views.
 */
export const VIEW_URI = 'ui://shiro/book'
/** The MCP Apps type of a view's page (`RESOURCE_MIME_TYPE` in the MCP Apps SDK). */
export const VIEW_MIME = 'text/html;profile=mcp-app'

export interface ViewTool {
  name: string
  description: string
  schema: z.ZodObject
  meta: Record<string, unknown>
  offered?(host: McpHost): boolean
  run(input: Record<string, unknown>, host: McpHost): Promise<McpResult>
}

/** Drawn by the view; the legacy flat key is for hosts from before `_meta.ui`. */
const shown = { ui: { resourceUri: VIEW_URI }, 'ui/resourceUri': VIEW_URI }
/** Called only by the view, on the writer's click: the model never sees these. */
const viewOnly = { ui: { resourceUri: VIEW_URI, visibility: ['app'] } }

/**
 * Where the view's ticket travels: a result's `_meta`, which a client gives the view and never
 * the model. Only the view, on the writer's click, can apply or reject.
 */
export const TICKET_KEY = 'meetshiro.com/view-ticket'

/** One ticket per host that keeps none of its own (`ProposalReview.ticket`), made at first use. */
const tickets = new WeakMap<McpHost, string>()
function ticketOf(host: McpHost): string | null {
  const r = host.review
  if (!r) return null
  if (r.ticket) return r.ticket()
  let t = tickets.get(host)
  if (!t) {
    const bytes = crypto.getRandomValues(new Uint8Array(24))
    t = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    tickets.set(host, t)
  }
  return t
}
function takes(host: McpHost, ticket: unknown): boolean {
  if (typeof ticket !== 'string' || !ticket || !host.review) return false
  if (host.review.takes) return host.review.takes(ticket)
  return tickets.get(host) === ticket
}

/** A view's result, with the ticket for its buttons where the writer can apply. */
function forView(host: McpHost, r: McpResult): McpResult {
  const t = ticketOf(host)
  return t ? { ...r, _meta: { [TICKET_KEY]: t } } : r
}

const review = async (host: McpHost, extra: Record<string, unknown> = {}, lead?: string) => {
  const r = await reviewOf(await host.book(), !!host.review)
  const text = reviewText(r)
  return forView(host, result(lead ? `${lead}\n\n${text}` : text, 'done', { ...r, ...extra }))
}

const which = z.object({
  id: z.string().describe('The proposal id.'),
  op: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('One change of it, by its index; all when absent.'),
  ticket: z.string().optional().describe('Given to Shiro’s view only, for the writer’s click.'),
})

/** What a call without the view's ticket answers: applying and rejecting are the writer's. */
const NOT_THE_VIEW =
  'Only the writer applies or rejects a proposal: with Apply and Reject in Shiro’s view, or in Shiro. Call review to show them what waits.'

export const VIEW_TOOLS: ViewTool[] = [
  {
    name: 'overview',
    description:
      'The book at a glance: its chapters and scenes in reading order with words, status and POV, the word target and deadline, today’s words and the writer’s run (days or weeks in a row), and how many proposals wait for the writer. In a client that shows views, such as Claude, the writer sees it as Shiro’s outline, which opens full screen; elsewhere it is text. Use it when the writer asks to see the book, the outline or their progress.',
    schema: z.object({}),
    meta: shown,
    async run(_i, host) {
      const o = await overviewOf(await host.book(), await host.rhythm?.get())
      return forView(host, result(overviewText(o), 'done', { ...o }))
    },
  },
  {
    name: 'reading',
    description:
      'Shows the writer a chapter to read in Shiro’s reader: its scenes’ text in reading order, with the previous and next chapters a click away. Give a chapter (id or name) or a scene (then it opens on that scene); the first chapter when neither. In a client that shows views, such as Claude, it opens full screen; you get only what was shown, so to read the text yourself use read what chapter. Use it when the writer asks to see or read a chapter or scene.',
    schema: z.object({
      chapter: z.string().optional().describe('The chapter, by id or name.'),
      scene: z.string().optional().describe('A scene, by id or title: its chapter opens on it.'),
      from: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('For a long chapter: the scene of the chapter to start at, 1-based.'),
    }),
    meta: shown,
    async run(i, host) {
      const ask = i as { chapter?: string; scene?: string; from?: number }
      const r = await readingOf(await host.book(), ask)
      if (!r)
        return failed(
          ask.scene
            ? `No scene "${ask.scene}". Call overview for the outline.`
            : `No chapter "${ask.chapter}". Call overview for the outline.`,
        )
      return forView(host, result(readingText(r), 'done', { ...r }))
    },
  },
  {
    name: 'review',
    description:
      'The changes waiting for the writer (proposals, from you and other agents), each as a diff of what it would change and where. In a client that shows views, such as Claude, the writer applies or rejects them there, change by change; elsewhere they do it in Shiro. Use it after you suggest changes, or when the writer asks what is waiting.',
    schema: z.object({}),
    meta: shown,
    run: (_i, host) => review(host),
  },
  {
    name: 'review_apply',
    description:
      'Called only by Shiro’s view, when the writer clicks Apply: applies a waiting proposal, or one change of it. Hidden from the model; a call without the view’s ticket is refused.',
    schema: which,
    meta: viewOnly,
    offered: (h) => !!h.review,
    async run(i, host) {
      if (!takes(host, i.ticket)) return failed(NOT_THE_VIEW)
      const { id, op } = which.parse(i)
      const r = await host.review!.apply(id, op)
      return review(host, { applied: { id, op: op ?? null, ...r } }, r.skipped)
    },
  },
  {
    name: 'review_reject',
    description:
      'Called only by Shiro’s view, when the writer clicks Reject: rejects a waiting proposal, or one change of it. Hidden from the model; a call without the view’s ticket is refused.',
    schema: which,
    meta: viewOnly,
    offered: (h) => !!h.review,
    async run(i, host) {
      if (!takes(host, i.ticket)) return failed(NOT_THE_VIEW)
      const { id, op } = which.parse(i)
      await host.review!.reject(id, op)
      return review(host, { rejected: { id, op: op ?? null } })
    },
  },
]

/** The view's page, read by the client once per conversation and kept. */
export function viewResource(html: string) {
  return {
    uri: VIEW_URI,
    mimeType: VIEW_MIME,
    text: html,
    _meta: {
      ui: {
        // The host's own font (Anthropic Sans in Claude), which the view takes from the host.
        csp: { resourceDomains: ['https://assets.claude.ai'] },
        prefersBorder: true,
      },
    },
  }
}
