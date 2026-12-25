import { z } from 'zod'
import type { AppToolbox } from '../agent/harness'
import { TOOLS } from '../agent/tools'
import type { ToolSpec } from '../types'
import { APP_TOOLS } from './app-tools'
import type { McpHost } from './host'
import { HOST_TOOLS } from './host-tools'
import { readsOnly } from './meta'
import type { AppTool } from './registry'

/**
 * The app's own tools for Shiro's chat (AI System section 7, "one registry"): what an outside
 * agent reaches over MCP, Shiro reaches in the app through the same definitions. Every MCP tool
 * is in the chat as one of Shiro's own (`TOOLS`), here, or in `NOT_IN_CHAT` with the sentence that
 * keeps it out; `test/chat-tools.test.ts` fails on a tool with no entry.
 */

/** App tools the chat gets, where the host can offer them. */
export const CHAT_APP_TOOLS = [
  'project',
  'snapshots',
  'goals',
  'publish',
  'series',
  'plugins',
  'account',
  'feedback',
] as const

/** MCP tools the chat does not get, each with why. */
export const NOT_IN_CHAT: Record<string, string> = {
  compile: 'The chat exports through export, which covers every preset and edition.',
  export: 'The app gives the chat its own export tool, on the Publish page’s host.',
  proposals:
    'Proposals are how an outside agent waits for the writer; Shiro’s own are the chat’s change sets.',
  files:
    'Download and upload links are for agents outside the app; in the app the writer has the files.',
  members: 'Who shares the book is the writer’s to manage, on the Share page.',
  pen_names: 'Pen names and author pages are published from their own page, by the writer.',
  readers: 'The reader list and its questions are answered from the Readers page.',
  rhythm: 'How the writer counts their writing is theirs to set, in You › Rhythm.',
}

/** In the chat a project tool acts on the open book only: another book is another conversation. */
const ACTIONS: Record<string, { actions: string[]; description: string }> = {
  project: {
    actions: ['card', 'rename', 'settings'],
    description:
      'The open book’s file. card: title, type, language and spelling, size, cast, style sheet. rename: the book’s title (book set does the same, with the subtitle). settings: its language and spelling.',
  },
}

function specOf(t: AppTool): ToolSpec {
  const schema = z.toJSONSchema(t.schema, { target: 'draft-7' }) as {
    $schema?: unknown
    properties?: Record<string, { enum?: string[] }>
    required?: string[]
  }
  delete schema.$schema
  // The writer's yes comes from the chat's own card, never from the model.
  if (schema.properties) delete schema.properties.confirmed
  const own = ACTIONS[t.name]
  if (own && schema.properties?.action) schema.properties.action.enum = own.actions
  // Over MCP an agent sets `confirmed` after asking; here the chat asks on its own card.
  const description = (own?.description ?? t.description)
    .replace(/\s*\((?:needs confirmed|delete: needs confirmed)\)/g, ' (asks the writer)')
    .replace(/needs confirmed/g, 'asks the writer')
    .replace(/All but list need confirmed\./g, 'All but list ask the writer.')
  return {
    name: t.name,
    description,
    parameters: schema as Record<string, unknown>,
  }
}

const actionOf = (input: Record<string, unknown>) =>
  typeof input.action === 'string' ? input.action : ''

/**
 * The app tools this host offers the chat. `host` is the app's own, which acts: the chat asks the
 * writer itself, in the chat's Manual mode before any write and always before a confirm-class one.
 */
export function chatAppTools(host: McpHost): AppToolbox {
  const own = new Set<string>(TOOLS.map((t) => t.name))
  const tools = [...APP_TOOLS, ...HOST_TOOLS].filter(
    (t: AppTool) =>
      (CHAT_APP_TOOLS as readonly string[]).includes(t.name) &&
      !own.has(t.name) &&
      (!t.offered || t.offered(host)),
  )
  return {
    specs: tools.map(specOf),
    async run(name, raw, opts) {
      const t = tools.find((x) => x.name === name)
      const { confirmed: _c, ...input } = (raw ?? {}) as Record<string, unknown>
      void _c
      const action = actionOf(input)
      const reads = readsOnly(name, input)
      const label = action ? `${name} ${action}` : name
      if (!t) return { text: `Unknown tool ${name}.`, receipt: label, isError: true, reads }
      const allowed = ACTIONS[name]?.actions
      if (allowed && !allowed.includes(action))
        return {
          text: `${name} ${action} is not available in the chat: it acts on the open book only (${allowed.join(', ')}).`,
          receipt: label,
          isError: true,
          reads,
        }
      const parsed = t.schema.safeParse(input)
      if (!parsed.success)
        return {
          text: `Invalid input for ${name}: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
          receipt: `${name}: invalid input`,
          isError: true,
          reads,
        }
      try {
        const r = await t.run(parsed.data, {
          host,
          confirmed: opts.confirmed,
          ...(opts.manual ? { askFirst: true } : {}),
        })
        const text = r.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n')
        const status = (r.structuredContent as { status?: string } | undefined)?.status
        if (status === 'needs_confirmation') {
          const q = (r.structuredContent as { question?: string }).question
          return { text, receipt: label, ask: q ?? `${label}?`, reads }
        }
        const first = text.split('\n').find((l) => l.trim()) ?? label
        return {
          text,
          receipt:
            reads || r.isError ? label : first.length > 90 ? `${first.slice(0, 89)}…` : first,
          ...(r.isError ? { isError: true } : {}),
          reads,
        }
      } catch (e) {
        return {
          text: `${name} failed: ${e instanceof Error ? e.message : String(e)}`,
          receipt: label,
          isError: true,
          reads,
        }
      }
    },
  }
}
