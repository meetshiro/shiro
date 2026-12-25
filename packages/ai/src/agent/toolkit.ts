import type { z } from 'zod'
import { applyOp, type Op } from './changes'
import type { Tool, ToolCtx, ToolResult } from './tools'

/** What every agent tool is made of: results, the change set, and the writer's confirmations. */

export const ok = (content: string, receipt: string): ToolResult => ({ content, receipt })
export const fail = (content: string, receipt = content): ToolResult => ({
  content,
  receipt,
  isError: true,
})

export function tool<S extends z.ZodType>(t: Tool<S>): Tool<S> {
  return t
}

/** Adds an edit to the turn's change set; Auto lands it at once so later reads see it. */
export async function addOp(
  ctx: ToolCtx,
  op: Op,
): Promise<'applied' | 'waiting' | 'stale' | 'refused'> {
  ctx.changes.ops.push(op)
  ctx.changes.opState.push('waiting')
  const i = ctx.changes.ops.length - 1
  if ((op.kind === 'text' || op.kind === 'insert') && op.findings)
    ctx.changes.findings.push(...op.findings)
  if (ctx.mode === 'manual') return 'waiting'
  const r = await applyOp(ctx.book, ctx.changes, i)
  ctx.changes.opState[i] = r === 'applied' ? 'applied' : r === 'stale' ? 'stale' : 'rejected'
  return r
}

/** JSON with object keys sorted, so the same input matches whatever order its keys came in. */
function sameJson(v: unknown): string {
  return JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  )
}

/**
 * Whether the writer already said yes to this call. Keys may come in any order: an outside agent
 * sends them as it likes, and the tool reads them in its schema's order.
 */
export function approved(ctx: ToolCtx, name: string, input: unknown): boolean {
  if (ctx.trusted) return true
  return !!ctx.approved?.some((a) => a.tool === name && sameJson(a.input) === sameJson(input))
}

export function needConfirm(
  ctx: ToolCtx,
  name: string,
  input: unknown,
  question: string,
): ToolResult {
  ctx.pause = { question, options: ['Yes', 'No'], confirm: { tool: name, input } }
  return ok('Waiting for the writer to confirm.', question)
}

/**
 * Asks the writer first in Manual, for a small write with no change of its own to propose (over
 * MCP, the call becomes the proposal). Null: go ahead.
 */
export function askInManual(
  ctx: ToolCtx,
  name: string,
  input: unknown,
  question: string,
): ToolResult | null {
  return ctx.mode === 'manual' && !approved(ctx, name, input)
    ? needConfirm(ctx, name, input, question)
    : null
}

/** Asks the writer first in every mode, for what is hard to undo. Null: go ahead. */
export function asks(
  ctx: ToolCtx,
  name: string,
  input: unknown,
  question: string,
): ToolResult | null {
  return approved(ctx, name, input) ? null : needConfirm(ctx, name, input, question)
}

export const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60).trimEnd()}…` : s)
