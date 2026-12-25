import { PROPOSALS_DIR, type HistorySource } from '@shiro/core'
import { isEntryLocked, isLocked, type Book } from '../agent/book'
import {
  applyAll,
  applyOp,
  newChangeSet,
  opTarget,
  settle,
  type ActionRunner,
  type ApplyReport,
  type ChangeSet,
  type Op,
} from '../agent/changes'

export { PROPOSALS_DIR }

/**
 * Proposals (spec docs/agents/mcp.md section 3): what outside agents suggest, and what plugins and
 * co-authors in Suggest leave, for the writer to apply, kept in the project so every device sees
 * them.
 */
export interface Proposal {
  client: string
  /** The connected client's id, beside the name it gives itself. */
  clientId?: string
  /** Where the agent worked: a cloud agent's actions are applied by Shiro Cloud. */
  surface?: 'local' | 'cloud'
  /**
   * The host's signature of this proposal's actions (`McpHost.sealActions`), when it signs them.
   * Shiro Cloud runs a proposal's actions only under its own signature: the file is in the shared
   * project, where any member who may suggest can write one.
   */
  seal?: string
  /**
   * Why each change is suggested, by its op's index, as the agent said it (`suggest`'s `note`):
   * the writer reads it beside the change.
   */
  notes?: (string | null)[]
  at: string
  change: ChangeSet
}

/** The actions of a proposal, in order: what a host signs and checks (`Proposal.seal`). */
export const proposalActions = (p: Pick<Proposal, 'change'>): Op[] =>
  p.change.ops.filter((o) => o.kind === 'action')

const pathOf = (id: string) => `${PROPOSALS_DIR}/${id}.json`

/** The last settled proposals, so an agent learns what the writer did with its own. */
export const SETTLED_FILE = '.shiro/proposals-settled.json'
const SETTLED_KEEP = 200

export interface SettledProposal {
  id: string
  client: string
  clientId?: string
  title: string
  /** applied (some or all of it), rejected, or stale. */
  state: string
  at: string
  settledAt: string
  ops: string[]
}

export async function readSettled(b: Book): Promise<SettledProposal[]> {
  const fs = b.vault.fs
  if (!(await fs.exists(SETTLED_FILE))) return []
  try {
    return JSON.parse(await fs.read(SETTLED_FILE)) as SettledProposal[]
  } catch {
    return []
  }
}

async function noteSettled(b: Book, p: Proposal) {
  const list = await readSettled(b)
  list.push({
    id: p.change.id,
    client: p.client,
    ...(p.clientId ? { clientId: p.clientId } : {}),
    title: p.change.title,
    state: p.change.state,
    at: p.at,
    settledAt: new Date().toISOString(),
    ops: [...p.change.opState],
  })
  await b.vault.fs.write(SETTLED_FILE, `${JSON.stringify(list.slice(-SETTLED_KEEP), null, 2)}\n`)
}

/** Pending proposals, oldest first, for the Shiro panel's review list and the proposals tool. */
export async function listProposals(b: Book): Promise<Proposal[]> {
  const fs = b.vault.fs
  if (!(await fs.exists(PROPOSALS_DIR))) return []
  const out: Proposal[] = []
  for (const e of await fs.list(PROPOSALS_DIR)) {
    if (!e.name.endsWith('.json')) continue
    try {
      out.push(JSON.parse(await fs.read(`${PROPOSALS_DIR}/${e.name}`)) as Proposal)
    } catch {
      // A damaged proposal is skipped, not fatal.
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}

/** Settles a proposal after the writer acted on it: kept while any op still waits, else removed. */
async function storeOrDrop(b: Book, p: Proposal) {
  settle(p.change)
  if (p.change.state === 'proposed')
    await b.vault.fs.write(pathOf(p.change.id), `${JSON.stringify(p, null, 2)}\n`)
  else {
    await b.vault.fs.remove(pathOf(p.change.id))
    await noteSettled(b, p).catch(() => {})
  }
}

export async function loadProposal(b: Book, id: string): Promise<Proposal | null> {
  if (!/^[\w-]+$/.test(id) || !(await b.vault.fs.exists(pathOf(id)))) return null
  return JSON.parse(await b.vault.fs.read(pathOf(id))) as Proposal
}

/** The ops of a proposal without what applying fills in, to tell two proposals apart. */
function sameOps(a: Op[], b: Op[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Saves a proposal, unless the same client already has an identical one waiting: then that one's
 * id comes back, so a retried call never asks the writer twice.
 */
export async function saveProposal(b: Book, p: Proposal): Promise<string> {
  for (const q of await listProposals(b))
    if (
      q.client === p.client &&
      q.clientId === p.clientId &&
      q.change.state === 'proposed' &&
      q.change.opState.every((s) => s === 'waiting') &&
      sameOps(q.change.ops, p.change.ops)
    )
      return q.change.id
  await b.vault.fs.mkdir(PROPOSALS_DIR)
  await b.vault.fs.write(pathOf(p.change.id), `${JSON.stringify(p, null, 2)}\n`)
  return p.change.id
}

/**
 * What an op changes that the writer locked, by name, or null: a locked scene or World entry,
 * which stays as it is until the writer unlocks it (`applyOp` refuses it).
 */
export function lockedTarget(b: Book, op: Op): string | null {
  if (op.kind === 'entry') {
    const e = b.world?.get(op.entry)
    return e && isEntryLocked(e) ? op.name : null
  }
  if ('scene' in op && op.kind !== 'create-scene' && isLocked(b, op.scene))
    return b.vault.node(op.scene)?.title ?? op.scene
  return null
}

/** What applying a proposal did; `locked` names what waits because the writer locked it. */
export type ProposalApplied = ApplyReport & { locked?: string[] }

const lockedLine = (names: string[]) =>
  `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} locked, so ${names.length === 1 ? 'its change waits' : 'their changes wait'}: the writer unlocks ${names.length === 1 ? 'it' : 'them'} in Shiro, then applies.`

/**
 * Applies a proposal, all of it or one op; `run` executes its actions where the agent's host is.
 * A change to something the writer locked is not applied and keeps waiting, so they can unlock it
 * and apply it then, instead of losing it as refused.
 */
export async function applyProposal(
  b: Book,
  id: string,
  op?: number,
  opts: { run?: ActionRunner } = {},
): Promise<ProposalApplied | null> {
  const p = await loadProposal(b, id)
  if (!p) return null
  const held = p.change.ops
    .map((o, i) => ({ i, name: p.change.opState[i] === 'waiting' ? lockedTarget(b, o) : null }))
    .filter((x): x is { i: number; name: string } => !!x.name && (op === undefined || x.i === op))
  const locked = [...new Set(held.map((x) => x.name))]
  let r: ProposalApplied
  if (op === undefined) {
    const rest = p.change.opState.filter((s) => s === 'waiting').length - held.length
    if (!rest) return { applied: 0, stale: 0, refused: [], locked, skipped: lockedLine(locked) }
    // Held out of the run as if settled, then waiting again.
    for (const x of held) p.change.opState[x.i] = 'rejected'
    r = await applyAll(b, p.change, opts.run)
    for (const x of held) p.change.opState[x.i] = 'waiting'
    settle(p.change)
  } else {
    r = { applied: 0, stale: 0, refused: [] }
    // A change applied or rejected already (a second click on its Apply) changes nothing again.
    const state = p.change.opState[op]
    if (state !== 'waiting')
      return {
        ...r,
        skipped: state
          ? `Change ${op} of this proposal no longer waits: it was ${state} already.`
          : `This proposal has no change ${op}.`,
      }
    if (held.length) return { ...r, locked, skipped: lockedLine(locked) }
    const res = await applyOp(b, p.change, op, opts.run)
    if (res !== 'waiting') p.change.opState[op] = res === 'refused' ? 'rejected' : res
    if (res === 'applied') r.applied++
    else if (res === 'stale') r.stale++
    else if (res === 'refused') r.refused.push(opTarget(p.change.ops[op]!))
  }
  await storeOrDrop(b, p)
  return locked.length
    ? { ...r, locked, ...(r.applied || r.stale ? {} : { skipped: lockedLine(locked) }) }
    : r
}

export async function rejectProposal(b: Book, id: string, op?: number): Promise<void> {
  const p = await loadProposal(b, id)
  if (!p) return
  p.change.opState = p.change.opState.map((s, i) =>
    s === 'waiting' && (op === undefined || op === i) ? 'rejected' : s,
  )
  await storeOrDrop(b, p)
}

/** An agent takes back its own proposal, or one op of it, while it waits. */
export async function withdrawProposal(
  b: Book,
  id: string,
  client: { client: string; clientId?: string },
  op?: number,
): Promise<'withdrawn' | 'missing' | 'not-yours'> {
  const p = await loadProposal(b, id)
  if (!p) return 'missing'
  if (p.client !== client.client || (p.clientId ?? null) !== (client.clientId ?? null))
    return 'not-yours'
  await rejectProposal(b, id, op)
  return 'withdrawn'
}

/**
 * Suggested changes from a plugin (plugin SDK, `suggest`) or a co-author, saved as a proposal the
 * writer reviews in the Shiro panel like an outside agent's. Never applied here, and not counted
 * as AI text once applied. Returns the proposal's id.
 */
export async function proposeFrom(
  b: Book,
  plugin: string,
  changes: { scene: string; find: string; replace: string; note?: string }[],
): Promise<string> {
  const cs = newChangeSet(plugin, plugin)
  cs.source = 'plugin'
  for (const c of changes) {
    const n = b.vault.node(c.scene)
    if (!n || n.kind === 'folder') throw new Error(`No scene ${c.scene}`)
    if (isLocked(b, n.id)) throw new Error(`${n.title} is locked`)
    cs.ops.push({
      kind: 'text',
      scene: n.id,
      title: n.title,
      old: c.find,
      new: c.replace,
      origin: 'plugin',
    })
    cs.opState.push('waiting')
  }
  const first = cs.ops[0]
  cs.title =
    changes.length === 1 && first?.kind === 'text'
      ? `${plugin}: ${first.title}`
      : `${plugin}: ${changes.length} changes`
  return saveProposal(b, { client: plugin, at: cs.at, change: cs })
}

/**
 * Changes of any kind from a plugin or an agent, saved as one proposal the writer reviews: the
 * same as `proposeFrom`, for insertions, fields and other ops.
 */
export async function proposeOps(
  b: Book,
  client: string,
  ops: Op[],
  title?: string,
  /** Who proposes, for the history once applied: an agent, or a co-author in Suggest mode. */
  source: HistorySource = 'agent',
) {
  if (!ops.length) throw new Error('Nothing to propose')
  const cs = newChangeSet(client, client)
  cs.source = source
  for (const op of ops) {
    if ('scene' in op && op.kind !== 'create-scene' && isLocked(b, op.scene))
      throw new Error(`${b.vault.node(op.scene)?.title ?? op.scene} is locked`)
    cs.ops.push(op)
    cs.opState.push('waiting')
  }
  const first = cs.ops[0]!
  cs.title =
    title ??
    (ops.length === 1 && 'title' in first
      ? `${client}: ${first.title}`
      : `${client}: ${ops.length} changes`)
  return saveProposal(b, { client, at: cs.at, change: cs })
}

/** One proposal per line, for the proposals tool. */
export function describeProposal(p: Proposal): Record<string, unknown> {
  return {
    id: p.change.id,
    title: p.change.title,
    at: p.at,
    state: p.change.state,
    ops: p.change.ops.map((op, i) => ({
      op: i,
      kind: op.kind,
      target: opTarget(op),
      state: p.change.opState[i],
      ...(p.notes?.[i] ? { note: p.notes[i] } : {}),
    })),
  }
}
