import type { z } from 'zod'
import type { ChangeSet } from '../agent/changes'
import type { McpHost } from './host'
import { proposalActions, saveProposal } from './proposals'

/**
 * One MCP tool result: text for the model, data for the client, and whether it failed. Clients
 * that read `structuredContent` alone (Claude does) get the text there too, unless the result
 * carries its own data, which the text only restates.
 */
export interface McpResult {
  [key: string]: unknown
  content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

export type Status = 'done' | 'proposed' | 'needs_confirmation' | 'error'

export function result(
  text: string,
  status: Status = 'done',
  data: Record<string, unknown> = {},
): McpResult {
  return {
    content: [{ type: 'text', text }],
    structuredContent: { status, ...('result' in data ? {} : { text }), ...data },
    ...(status === 'error' ? { isError: true } : {}),
  }
}

export const done = (text: string, data: Record<string, unknown> = {}) => result(text, 'done', data)
export const failed = (text: string) => result(text, 'error')
/** JSON for the model to read, and the same as data for the client. */
export const json = (value: unknown, text?: string) =>
  result(text ?? JSON.stringify(value, null, 2), 'done', { result: value })

/** A confirm-class call without the writer's yes: Shiro's chat asks them, then calls again. */
export const needsConfirmation = (question: string, tool: string) =>
  result(
    `Not done yet. ${question} Ask the writer, then call ${tool} again with the same input and "confirmed": true.`,
    'needs_confirmation',
    { question },
  )

/** How an app tool's call runs: on which host, and whether the writer confirmed it. */
export interface AppEnv {
  host: McpHost
  confirmed: boolean
  /**
   * Shiro's own chat in Manual: every write waits for the writer's yes on the chat's card, as a
   * confirm-class action does, in place of a proposal file.
   */
  askFirst?: boolean
}

/** An action of the app (spec section 5): a tool the MCP server adds beside Shiro's own. */
export interface AppTool<S extends z.ZodObject = z.ZodObject> {
  name: string
  description: string
  schema: S
  /** Whether this host can offer it; offered everywhere when absent. */
  offered?(host: McpHost): boolean
  run(i: z.infer<S>, env: AppEnv): Promise<McpResult>
}

export const appTool = <S extends z.ZodObject>(t: AppTool<S>): AppTool => t as unknown as AppTool

/**
 * Saves what an agent suggests (the `suggest` tool, docs/agents/mcp.md section 3) as one proposal
 * the writer applies or rejects in Shiro, change by change: nothing in it lands until then. Its
 * actions are signed by the host that made them (`sealActions`), so only they are ever run. A
 * proposal identical to one still waiting from the same agent keeps that one's id.
 */
export async function saveSuggestion(
  host: McpHost,
  cs: ChangeSet,
  notes: (string | null)[] = [],
): Promise<string> {
  const book = await host.book()
  const seal = host.sealActions?.(cs.id, proposalActions({ change: cs }))
  const id = await saveProposal(book, {
    client: host.client,
    ...(host.clientId ? { clientId: host.clientId } : {}),
    ...(host.surface ? { surface: host.surface } : {}),
    ...(seal ? { seal } : {}),
    ...(notes.some(Boolean) ? { notes } : {}),
    at: cs.at,
    change: cs,
  })
  host.changed?.()
  return id
}

/**
 * A write of the app: done at once, or after the writer's yes when `ask` is set (confirm-class:
 * deleting, sending, restoring) and the writer has not given it (Shiro's chat; an agent over MCP
 * acts as the writer would, `confirmed`). An agent that only suggests never reaches it: it is not
 * offered the tools that write (server.ts), and suggests the call instead.
 */
export async function writes(
  env: AppEnv,
  tool: string,
  input: Record<string, unknown>,
  summary: string,
  doIt: () => Promise<McpResult>,
  ask?: string,
): Promise<McpResult> {
  if (env.askFirst && !env.confirmed) return needsConfirmation(ask ?? `${summary}?`, tool)
  if (ask && !env.confirmed) return needsConfirmation(ask, tool)
  return doIt()
}
