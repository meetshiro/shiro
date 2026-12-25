import { BOOK_SETTINGS } from '@shiro/core'
import { SETUP_KINDS, type SetupKind } from '../setups'
import { approved, fail, needConfirm, ok } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * The book's AI Setup, for the book tool (docs/ai/setups.md): which setup it runs on, and putting
 * it on another. In the app the writer's own setups are there by name; elsewhere (MCP, CLI) the
 * book's settings file is all there is, and Shiro's three kinds are the choice. A book on Local
 * keeps its text on this computer: moving it off Local always asks the writer.
 */

/** One of the writer's setups, as the book tool lists it. */
export interface SetupInfo {
  id: string
  name: string
  kind: SetupKind
}

/** The app's setups, for the book tool. Absent outside the app. */
export interface SetupService {
  list(): SetupInfo[]
  /** The setup the open book runs on, by id. */
  current(): string | null
  /** Puts the open book on a setup. */
  use(id: string): Promise<void>
}

const KIND_NAMES: Record<SetupKind, string> = {
  local: 'Local',
  light: 'Light',
  balanced: 'Balanced',
  best: 'Best',
}

interface FileAi {
  setup?: string
  kind?: SetupKind
  off?: boolean
}

async function readAi(ctx: ToolCtx): Promise<{ all: Record<string, unknown>; ai: FileAi }> {
  try {
    const all = JSON.parse(await ctx.book.vault.fs.read(BOOK_SETTINGS)) as Record<string, unknown>
    const ai = all.ai && typeof all.ai === 'object' ? (all.ai as FileAi) : {}
    return { all, ai }
  } catch {
    return { all: {}, ai: {} }
  }
}

/** The setups to choose from, and the one the book is on. */
async function state(ctx: ToolCtx): Promise<{ list: SetupInfo[]; now: SetupInfo | null }> {
  if (ctx.setups) {
    const list = ctx.setups.list()
    const id = ctx.setups.current()
    return { list, now: list.find((s) => s.id === id) ?? null }
  }
  const { ai } = await readAi(ctx)
  const list = SETUP_KINDS.map((k) => ({ id: k, name: KIND_NAMES[k], kind: k }))
  const kind = ai.kind ?? (SETUP_KINDS as string[]).find((k) => k === ai.setup)
  return { list, now: list.find((s) => s.kind === kind) ?? null }
}

const label = (s: SetupInfo) =>
  `${s.name} [${s.id}]${s.name.toLowerCase() === s.kind ? '' : ` (${s.kind})`}`

/** The `book get` line. */
export async function setupLine(ctx: ToolCtx): Promise<string> {
  const { list, now } = await state(ctx)
  const off = !ctx.setups && (await readAi(ctx)).ai.off
  return `AI setup: ${off ? 'AI is off for this book' : now ? label(now) : 'not chosen (Balanced)'}. Setups: ${list.map(label).join(', ')}.`
}

/** `book setup`: puts the book on another setup, by id, name or kind. */
export async function bookSetup(
  i: { action: string; setup?: string },
  ctx: ToolCtx,
): Promise<ToolResult> {
  const { list, now } = await state(ctx)
  const want = i.setup?.trim().toLowerCase()
  if (!want) return ok(await setupLine(ctx), 'Read the AI setup')
  const to =
    list.find((s) => s.id.toLowerCase() === want) ??
    list.find((s) => s.name.toLowerCase() === want) ??
    list.find((s) => s.kind === want)
  if (!to) return fail(`No setup "${i.setup}". Setups: ${list.map(label).join(', ')}.`)
  if (now?.id === to.id) return ok(`The book is already on ${to.name}.`, 'Nothing to change')
  const leaving = (now?.kind ?? null) === 'local' && to.kind !== 'local'
  if ((leaving || ctx.mode === 'manual') && !approved(ctx, 'book', i))
    return needConfirm(
      ctx,
      'book',
      i,
      leaving
        ? `Put the book on ${to.name}? Its text may then go to models off this computer.`
        : `Put the book on the ${to.name} setup?`,
    )
  if (ctx.setups) await ctx.setups.use(to.id)
  else {
    const { all, ai } = await readAi(ctx)
    await ctx.book.vault.fs.write(
      BOOK_SETTINGS,
      `${JSON.stringify({ ...all, ai: { ...ai, setup: to.id, kind: to.kind } }, null, 2)}\n`,
    )
  }
  return ok(`The book runs on ${to.name} now.`, `Put the book on ${to.name}`)
}
