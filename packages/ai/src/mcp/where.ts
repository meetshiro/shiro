import { isHidden, type Book } from '../agent/book'
import { latelyBlock } from '../agent/context'
import type { McpHost, WriterPlace } from './host'
import { listProposals } from './proposals'
import { json, type McpResult } from './registry'

/**
 * Where the writer is, for an agent (`project focus`, the card, a tool's result). On a host whose
 * agent works on one book of several (Shiro Cloud), the writer may have another open: the book
 * they have open is the one they mean, unless they name another, so the agent is told.
 */

const LENSES: Record<string, string> = {
  board: 'Board',
  write: 'Write',
  world: 'World',
  research: 'Research',
  publish: 'Publish',
}

/** The lens in the app's own words ("Write"), or null for one it does not name. */
export const lensName = (lens: string | undefined) => (lens ? (LENSES[lens] ?? null) : null)

/** The view a place is in, as `project focus` says it on the desktop app. */
function viewOf(p: WriterPlace): string {
  if (p.lens === 'write' || p.lens === 'board' || p.lens === 'publish') return p.lens
  if (p.lens === 'world' || p.lens === 'research') return 'world'
  if (p.scene) return 'write'
  if (p.page) return 'world'
  return 'book'
}

/**
 * The line an agent reads when the writer has another book open in Shiro than the one it works
 * on. Null when they are in its book, or have none open.
 */
export function elsewhereLine(
  p: WriterPlace | null,
  current: { id: string; title: string } | null,
): string | null {
  if (!p || !current || p.project.id === current.id) return null
  const lens = lensName(p.lens)
  return `The writer has “${p.project.title}” open in Shiro${lens ? ` (${lens})` : ''}, not “${current.title}”, the book you work on. Unless they named “${current.title}”, they mean the book they have open: open it with project open id ${p.project.id} first.`
}

/** The writer's place and the book the agent works on, for the card and for `notice`. */
export async function writerElsewhere(host: McpHost, book?: Book): Promise<string | null> {
  if (!host.whereWriter) return null
  const place = await host.whereWriter().catch(() => null)
  if (!place) return null
  const id = (await host.lifecycle?.current?.().catch(() => null)) ?? null
  if (!id || id === place.project.id) return null
  const b = book ?? (await host.book().catch(() => null))
  return elsewhereLine(place, { id, title: b?.vault.project.title ?? id })
}

/**
 * `project focus`: where the writer is in Shiro now. Never an error: with no app open, or a host
 * that cannot see the app, it says so as a result.
 */
export async function focusResult(host: McpHost): Promise<McpResult> {
  if (host.whereWriter) return whereResult(host)
  if (!host.focus)
    return json(
      { view: 'none' },
      'Shiro cannot see where the writer is from here (no Shiro app is connected to this server). Ask them which scene or page they mean, or work on the open project.',
    )
  const f = await host.focus()
  const b = await host.book()
  const title = (id: string) => b.vault.node(id)?.title ?? id
  if (!f || f.view === 'none') return json({ view: 'none' }, 'The writer has no project view open.')
  // A hidden scene is not the agent's to know about, even as the one open.
  if (f.view === 'write') {
    if (isHidden(b, f.scene)) return json({ view: 'write' })
    return json({
      view: 'write',
      scene: { id: f.scene, title: title(f.scene) },
      ...(f.selection ? { selection: f.selection } : {}),
    })
  }
  if (f.view === 'board')
    return json({
      view: 'board',
      ...(f.mode ? { mode: f.mode } : {}),
      scenes: f.scenes.filter((id) => !isHidden(b, id)).map((id) => ({ id, title: title(id) })),
    })
  return json(f)
}

async function whereResult(host: McpHost): Promise<McpResult> {
  const p = await host.whereWriter!().catch(() => null)
  if (!p)
    return json(
      { view: 'none' },
      'The writer has no book open in Shiro right now. Work on the book you are on, or ask which one they mean.',
    )
  const id = (await host.lifecycle?.current?.().catch(() => null)) ?? null
  const lens = lensName(p.lens)
  const base = {
    project: p.project,
    view: viewOf(p),
    ...(p.lens ? { lens: p.lens } : {}),
    ...(p.away ? { away: true } : {}),
  }
  const inLens = lens ? `, in ${lens}` : ''
  // Another book than the agent's: its scenes are named by id, read once it is open.
  if (id !== p.project.id) {
    const b = id ? await host.book().catch(() => null) : null
    const current = id ? { id, title: b?.vault.project.title ?? id } : null
    const note = elsewhereLine(p, current)
    const value = {
      ...base,
      ...(p.scene ? { scene: { id: p.scene } } : {}),
      ...(p.page ? { page: p.page } : {}),
      ...(current ? { working: current } : {}),
    }
    return json(
      value,
      `${note ?? `The writer has “${p.project.title}” open in Shiro${inLens}. Open it with project open id ${p.project.id} to work on it.`}\n${JSON.stringify(value)}`,
    )
  }
  const b = await host.book()
  const value: Record<string, unknown> = { ...base }
  let where = ''
  if (p.scene && b.vault.node(p.scene) && !isHidden(b, p.scene)) {
    const t = b.vault.node(p.scene)!.title
    value.scene = { id: p.scene, title: t }
    where = `, on “${t}”`
  }
  const entry = p.page?.startsWith('entry:') ? b.world?.get(p.page.slice(6)) : null
  if (entry && entry.include !== 'never') {
    value.entry = { id: entry.id, name: entry.name }
    where = `, on “${entry.name}”`
  } else if (p.page && !p.page.startsWith('entry:')) value.page = p.page
  const away = p.away ? ' They have been away from it for a while.' : ''
  return json(
    value,
    `The writer has this book, “${p.project.title}”, open in Shiro${inLens}${where}.${away}\n${JSON.stringify(value)}`,
  )
}

/**
 * What an outside agent's card says around Shiro's: first, when the writer has another book open
 * than this one; last, what happened in the book lately and the agent's suggestions that wait.
 */
export async function cardAround(
  host: McpHost,
  book: Book,
): Promise<{ before: string | null; after: string | null }> {
  const before = await writerElsewhere(host, book).catch(() => null)
  const mine = (await listProposals(book).catch(() => [])).filter(
    (p) =>
      p.client === host.client &&
      (p.clientId ?? null) === (host.clientId ?? null) &&
      p.change.opState.some((s) => s === 'waiting'),
  )
  const after = await latelyBlock(book, { waiting: mine.length }).catch(() => null)
  return { before, after }
}
