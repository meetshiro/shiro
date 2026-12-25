import { isCarnet, newId } from '@shiro/core'
import {
  callUsd,
  HOSTED_MODELS,
  plainId,
  WEB_SEARCH_USD,
  type Effort,
  type Profile,
} from '../catalogue'
import { creditsFor } from '../cloud'
import {
  isCloudStop,
  complete,
  type ChatMessage,
  type ChatRequest,
  type Part,
  type Usage,
} from '../types'
import { findScene, isHidden, isLocked, textOf, type Book } from './book'
import { newChangeSet, readMemory, undoChangeSet, type ChangeSet, type UndoReport } from './changes'
import { buildContext } from './context'
import type { Task, TaskItem, Turn } from './conversation'
import { changeTitle, prose, toolbox, toolCtx, type ModelHandle, type TurnInput } from './harness'
import { countWords, tokens } from './text'
import type { PlanInput, PlanItem, ToolCtx, ToolResult } from './tools'

/**
 * Max conversations (AI System section 7). Max sizes the work itself.
 *
 * - A question or a small change is answered or made at once, in the opening step (the Agent
 *   loop of `harness.ts` with the plan tool): no plan, no review, one change set with Undo.
 * - Anything bigger becomes a task: Shiro reads what it needs and writes a plan with a checklist
 *   and an estimate, then works through the checklist item by item, each item in a fresh context
 *   that carries the plan, the ledger and the last recaps. Every item ends at a checkpoint (its
 *   change sets, each starting with a snapshot, and a recap). A report closes the task: a review
 *   of what changed, or the findings when nothing did.
 * - Long work (a whole book, a translation, a full revision) runs in phases. An early item adds
 *   the later ones once they are known (one per chapter once the outline exists), the task waits
 *   for the writer at each gate, and independent items run side by side.
 *
 * A tick is checked against what the item was meant to leave, an item that runs out of steps
 * starts again from what it did (and asks the writer rather than pass for done), and the task
 * pauses when its cost reaches its limit. Edits always land as they go; the writer reviews by
 * checkpoint.
 */

type Assistant = Extract<Turn, { type: 'assistant' }>

/** Max needs an Agent model whose profile allows long tasks. */
export function maxAvailable(profile: Profile): boolean {
  return profile.harness === 'agent' && profile.max
}

const ITEM_STEPS = 40
/** Fresh starts an item gets after running out of steps, before the task asks the writer. */
const ITEM_PASSES = 3
const SUB_STEPS = 20
const REVIEW_STEPS = 12
const REPORT_STEPS = 6
/** Items that run side by side, when the plan says they are independent. */
const LANES = 3
/** Done items whose recap an item still reads; the ledger carries what is older. */
const RECAPS_KEPT = 4
const LEDGER_MAX = 8000
const RESULT_MAX = 6000
/** A tick is refused this many times over its check, then taken with what is missing noted. */
const REFUSALS = 2
const READ_TOOLS = ['read', 'search', 'count', 'check', 'skill', 'conversations', 'web']
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

/** What the opening step of a Max request is told, after the writer's words. */
export const OPENING = `(Max. Size the work before you start.
- A question, or a small change the writer asked for or just agreed to (a title, a setting, a rename, a fix in one scene): answer it, or make the change now with your tools and say in a line what you did. No plan. "OK for that one" after you offered options means: do what you offered, with that one.
- Anything bigger (several scenes, a chapter or more, a pass over the book, new prose beyond a passage): read what you need, then call plan with action write before any edit: the goal, your approach, a checklist with one item per chapter or step, the skills you will use, the chapters you will edit, whether you will delete anything, and what you will leave alone.
- Long work (a whole book, a translation, a full revision) goes in phases, such as Premise, Cast, Outline, Draft, Revision. Give each item its phase. Put gate on the item after which the writer should look before you go on (the outline, before the draft). Plan only the items you can name now: the item that writes the outline adds one Draft item per chapter with plan add. Mark items that depend on no other as parallel, and give drafting items their scenes and words.
If the request is unclear, ask first with options.)`

/** What the engine itself says to the writer, in the book's language. */
const SAYS = {
  en: {
    stuck: (item: string) =>
      `“${item}” is not finished after several tries. What should I do with it?`,
    stuckOptions: ['Keep going', 'Skip this item', 'Stop the task'],
  },
  fr: {
    stuck: (item: string) =>
      `« ${item} » n’est pas terminé après plusieurs essais. Qu’est-ce que j’en fais ?`,
    stuckOptions: ['Continuer', 'Passer cet élément', 'Arrêter la tâche'],
  },
  de: {
    stuck: (item: string) =>
      `„${item}“ ist nach mehreren Versuchen nicht fertig. Was soll ich damit machen?`,
    stuckOptions: ['Weitermachen', 'Diesen Punkt überspringen', 'Aufgabe abbrechen'],
  },
  es: {
    stuck: (item: string) => `“${item}” no está terminado tras varios intentos. ¿Qué hago con él?`,
    stuckOptions: ['Seguir', 'Saltar este punto', 'Detener la tarea'],
  },
  hi: {
    stuck: (item: string) => `कई कोशिशों के बाद भी “${item}” पूरा नहीं हुआ। मैं इसका क्या करूँ?`,
    stuckOptions: ['जारी रखें', 'इसे स्किप करें', 'टास्क बंद करें'],
  },
  ja: {
    stuck: (item: string) =>
      `「${item}」は何度か試しましたが、まだ終わっていません。どうしますか？`,
    stuckOptions: ['続ける', 'この項目をスキップ', 'タスクを停止'],
  },
}

/** The highest effort the model supports up to `want`; the writer's own choice wins. */
export function effortFor(profile: Profile, want: Effort, chosen?: Effort): Effort | undefined {
  if (chosen) return chosen
  const list = profile.effort
  if (!list?.length) return undefined
  const cap = EFFORTS.indexOf(want)
  return [...list].reverse().find((e) => EFFORTS.indexOf(e) <= cap)
}

/** Dollars on the writer's key, credits on Shiro Cloud, nothing for local models. */
export function priceOf(m: ModelHandle): { unit: Task['costUnit']; of: (u: Usage) => number } {
  if (m.route === 'local') return { unit: null, of: () => 0 }
  if (m.route === 'cloud')
    return {
      unit: 'credits',
      of: (u) =>
        creditsFor(
          m.id,
          u.inputTokens,
          u.outputTokens,
          u.cachedTokens,
          u.cacheWriteTokens,
          u.cacheWriteLongTokens,
        ),
    }
  // As the catalogue writes it: a key at OpenRouter names Claude `anthropic/claude-sonnet-5.5`.
  // A variant (`:free`, `:batch`) is billed at another price, so it has none here.
  const bare = plainId(m.id)
  const p = HOSTED_MODELS.find((h) => h.id === bare)?.price
  if (!p) return { unit: null, of: () => 0 }
  return {
    unit: 'usd',
    of: (u) =>
      callUsd(
        p,
        u.inputTokens,
        u.outputTokens,
        u.cachedTokens,
        u.cacheWriteTokens,
        u.cacheWriteLongTokens,
      ) +
      // Claude's own web search on the writer's key costs apart from the tokens.
      (u.webSearches ?? 0) * WEB_SEARCH_USD,
  }
}

function addUsage(task: Task, m: ModelHandle, u: Usage, item?: TaskItem) {
  task.usage.inputTokens += u.inputTokens
  task.usage.outputTokens += u.outputTokens
  if (item) {
    item.usage ??= { inputTokens: 0, outputTokens: 0 }
    item.usage.inputTokens += u.inputTokens
    item.usage.outputTokens += u.outputTokens
  }
  const p = priceOf(m)
  // A helper on another route than the task's (a local small model) costs nothing here.
  if (p.unit && p.unit === task.costUnit) task.cost = (task.cost ?? 0) + p.of(u)
}

/** The opening step's own tokens and the skills it loaded count for the task it planned. */
export function addOpeningUsage(task: Task, m: ModelHandle, u: Usage, loaded: string[]) {
  addUsage(task, m, u)
  task.skills = [...new Set([...task.skills, ...loaded])]
}

const isOpen = (it: TaskItem) => it.state === 'todo' || it.state === 'doing'

/**
 * A rough estimate before the first item: an item that edits a chapter reads it about four times
 * and writes it once over; one that edits none reads a little and answers; one that drafts
 * writes its words. Once items are done, `reestimate` works from what they used.
 */
function estimate(b: Book, m: ModelHandle, items: TaskItem[], chapters: string[]) {
  const scenes = b.vault.scenes()
  const bookTokens = scenes.reduce((n, s) => n + tokens(textOf(b, s.id)), 0)
  const folders = new Set(scenes.map((s) => b.vault.parentOf(s.id)?.id)).size || 1
  const perChapter = Math.round(bookTokens / folders)
  const edits = chapters.length > 0
  let inputTokens = 15_000
  let outputTokens = 1_500
  for (const it of items) {
    const words = it.check?.words
    if (words) {
      inputTokens += 20_000 + Math.min(perChapter, 8_000) * 2
      outputTokens += 1_500 + Math.round(words * 1.5)
    } else if (edits) {
      inputTokens += 15_400 + perChapter * 4
      outputTokens += 1_500 + Math.round(perChapter * 1.2)
    } else {
      inputTokens += 12_000 + Math.min(perChapter, 6_000)
      outputTokens += 1_000
    }
  }
  const p = priceOf(m)
  return {
    inputTokens,
    outputTokens,
    minutes: Math.max(1, Math.ceil(outputTokens / 2_400) + items.length),
    cost: p.unit ? p.of({ inputTokens, outputTokens }) : null,
  }
}

/**
 * The estimate again, from what the items done so far used: each open item is taken to cost what
 * the done items of its phase did on average (of the whole task when its phase has none yet).
 */
function reestimate(task: Task, m: ModelHandle) {
  const done = task.items.filter((it) => it.state === 'done' && it.usage)
  const open = task.items.filter(isOpen)
  if (!done.length) return
  const mean = (list: TaskItem[]) => ({
    inputTokens: list.reduce((n, it) => n + it.usage!.inputTokens, 0) / list.length,
    outputTokens: list.reduce((n, it) => n + it.usage!.outputTokens, 0) / list.length,
  })
  const all = mean(done)
  let inputTokens = task.usage.inputTokens
  let outputTokens = task.usage.outputTokens
  for (const it of open) {
    const same = done.filter((d) => d.phase === it.phase)
    const per = it.phase && same.length ? mean(same) : all
    inputTokens += per.inputTokens
    outputTokens += per.outputTokens
  }
  // The report at the end reads a little of everything.
  if (open.length) inputTokens += 15_000
  const p = priceOf(m)
  task.estimate = {
    inputTokens: Math.round(inputTokens),
    outputTokens: Math.round(outputTokens),
    minutes: Math.max(1, Math.ceil(outputTokens / 2_400) + task.items.length),
    cost: p.unit ? p.of({ inputTokens, outputTokens }) : null,
    revised: true,
  }
  // The limit stays where the writer saw it: a task that costs more than planned pauses there,
  // and Resume, with the new estimate on the card, is what raises it.
}

/**
 * Three times the estimate, and never so low that a short task trips on it: the estimate is
 * rough before the first item, and a task should pause on a real overrun, not on its own guess.
 */
function defaultLimit(cost: number, unit: Task['costUnit']): number {
  if (unit === 'credits') return Math.max(10, Math.ceil(cost * 3))
  return Math.max(0.5, Math.ceil(cost * 300) / 100)
}

function toItem(x: PlanItem, phase?: string): TaskItem | null {
  const o = typeof x === 'string' ? { text: x } : x
  const text = o.text?.trim()
  if (!text) return null
  const scenes = 'scenes' in o ? o.scenes?.filter((s) => s.trim()) : undefined
  const words = 'words' in o ? o.words : undefined
  const own = 'phase' in o ? o.phase?.trim() : undefined
  return {
    id: newId(),
    text,
    state: 'todo',
    changes: [],
    receipts: [],
    ...(own || phase ? { phase: own || phase } : {}),
    ...('gate' in o && o.gate ? { gate: true } : {}),
    ...('parallel' in o && o.parallel ? { parallel: true } : {}),
    ...(scenes?.length || words
      ? { check: { ...(scenes?.length ? { scenes } : {}), ...(words ? { words } : {}) } }
      : {}),
  }
}

function newTask(b: Book, m: ModelHandle, i: PlanInput): Task {
  const items = (i.items ?? []).flatMap((x) => toItem(x) ?? [])
  const chapters = i.chapters ?? []
  const locked = b.vault
    .scenes()
    .filter((s) => isLocked(b, s.id) && !isHidden(b, s.id))
    .map((s) => `${s.title} (locked)`)
  const p = priceOf(m)
  const est = estimate(b, m, items, chapters)
  // Work in phases is long: it always starts on the writer's OK, as more than one chapter does.
  const long = new Set(items.map((it) => it.phase).filter(Boolean)).size > 1
  return {
    id: newId(),
    goal: i.goal?.trim() || '',
    approach: i.approach?.trim() || '',
    items,
    skills: i.skills ?? [],
    untouched: [...(i.untouched ?? []), ...locked],
    chapters,
    deletes: !!i.deletes,
    needsOk: chapters.length > 1 || !!i.deletes || long || items.some((it) => it.gate),
    model: m.name,
    estimate: est,
    state: 'waiting',
    usage: { inputTokens: 0, outputTokens: 0 },
    cost: p.unit ? 0 : null,
    costUnit: p.unit,
    limit: p.unit && est.cost != null ? defaultLimit(est.cost, p.unit) : null,
    answers: [],
    approved: [],
  }
}

/** The plan tool in the opening step: the plan is written once, and the task starts from it. */
export function planOpening(
  input: Pick<TurnInput, 'book' | 'model'>,
  i: PlanInput,
): { task?: Task; result: ToolResult } {
  if (i.action !== 'write')
    return { result: fail('There is no plan yet. Write it first, with action write.') }
  if (!(i.items ?? []).some((x) => (typeof x === 'string' ? x : x.text)?.trim()))
    return { result: fail('The plan needs at least one checklist item.') }
  return {
    task: newTask(input.book, input.model, i),
    result: ok('Plan saved. Stop here: the task starts from the plan.', 'Wrote the plan'),
  }
}

/** One model call; on Shiro Cloud a stop (plan, credits) comes back as an AiError. */
async function step(
  m: ModelHandle,
  req: Omit<ChatRequest, 'model'>,
  signal: AbortSignal | undefined,
  onText?: (d: string) => void,
) {
  return complete(m.adapter, { ...req, model: m.id }, signal, onText)
}

type Box = ReturnType<typeof toolbox>

/**
 * Runs tool calls, collecting receipts; stops early once the task must wait for the writer.
 * Helpers called together in one step run side by side: each has its own context.
 */
async function runCalls(
  calls: { id: string; name: string; input: unknown }[],
  box: Box,
  tctx: ToolCtx,
) {
  const results: Part[] = []
  const receipts: string[] = []
  // Images a tool showed go after every result: providers want the results first.
  const seen: Part[] = []
  const keep = (id: string, r: ToolResult) => {
    receipts.push(r.receipt)
    results.push({
      type: 'tool_result',
      id,
      content: r.content,
      ...(r.isError ? { isError: true } : {}),
    })
    if (r.images) seen.push(...r.images)
  }
  if (calls.length > 1 && calls.every((c) => c.name === 'subagent')) {
    const rs = await Promise.all(calls.map((c) => box.run(c, tctx)))
    calls.forEach((c, i) => keep(c.id, rs[i]!))
    return { results: [...results, ...seen], receipts }
  }
  for (const call of calls) {
    if (tctx.pause) {
      results.push({
        type: 'tool_result',
        id: call.id,
        content: 'Skipped: waiting for the writer.',
      })
      continue
    }
    keep(call.id, await box.run(call, tctx))
  }
  return { results: [...results, ...seen], receipts }
}

function baseCtx(input: TaskInput, changes: ChangeSet): ToolCtx {
  return toolCtx(
    // A task's edits are shown by checkpoint, not streamed into the page one by one.
    { ...input, onLive: undefined, replay: undefined, approved: undefined },
    changes,
    'max',
    (instructions, before) => prose(input as unknown as TurnInput, instructions, before),
  )
}

const ok = (content: string, receipt: string): ToolResult => ({ content, receipt })
const fail = (content: string): ToolResult => ({ content, receipt: content, isError: true })

// ---------------------------------------------------------------- running

export interface TaskInput extends Omit<TurnInput, 'text' | 'quick' | 'approved'> {
  /** The assistant turn that holds the task. */
  turn: Assistant
  /**
   * Why the run is ending, asked when the signal aborts and between items: the writer paused or
   * stopped it, or switched out of Max (the current item finishes, then the task stops).
   */
  control?: () => 'pause' | 'stop' | 'finish' | null
}

/** An item that needs the writer: its question, held until the lanes beside it have settled. */
interface Ask {
  question: NonNullable<Task['question']>
  why: 'question' | 'stuck'
}

/** The task stops where it is and waits: its cost reached the limit. */
class Hold extends Error {
  constructor(readonly why: 'limit') {
    super(why)
  }
}

const overLimit = (task: Task) => task.limit != null && task.cost != null && task.cost >= task.limit

/**
 * The checklist as an item reads it. Only the last done items keep their recap, unless `all`:
 * what is older and still matters is in the ledger.
 */
function checklist(task: Task, current?: TaskItem, all = false): string {
  const done = task.items.filter((it) => it.checkpoint)
  const kept = new Set(all ? done : done.slice(-RECAPS_KEPT))
  return task.items
    .map((it, i) => {
      const mark = it === current ? 'now' : it.state === 'doing' ? 'todo' : it.state
      const phase = it.phase ? `(${it.phase}) ` : ''
      const gate = it.gate ? ' Then the writer looks.' : ''
      const recap = kept.has(it) && it.checkpoint?.recap ? `\n   Recap: ${it.checkpoint.recap}` : ''
      const short = it.checkpoint?.short?.length
        ? `\n   Left short: ${it.checkpoint.short.join(' ')}`
        : ''
      return `${i + 1}. [${mark}] ${phase}${it.text} (id ${it.id})${gate}${recap}${short}`
    })
    .join('\n')
}

function brief(task: Task): string {
  const answers = task.answers.length
    ? `\nThe writer's answers so far:\n${task.answers.map((a) => `- ${a.question} ${a.answer}`).join('\n')}`
    : ''
  const leave = task.untouched.length ? `\nLeave alone: ${task.untouched.join(', ')}.` : ''
  const ledger = task.ledger?.trim()
    ? `\nLedger (what earlier items left for the later ones):\n${task.ledger.trim()}`
    : ''
  return `Task: ${task.goal}\nApproach: ${task.approach}${leave}${answers}${ledger}`
}

function closeChangeSet(cs: ChangeSet, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
  cs.title = cs.ops.length ? changeTitle(cs, locale) : cs.title
  cs.state = cs.opState.some((s) => s === 'applied') ? 'applied' : 'stale'
}

/** Words written or changed, and guard flags, in an item's change sets. */
function tally(changes: ChangeSet[]) {
  let words = 0
  let flags = 0
  for (const cs of changes) {
    flags += cs.findings.filter((f) => !f.fixed).length
    cs.ops.forEach((op, i) => {
      if (op.kind === 'text' && cs.opState[i] === 'applied') words += countWords(op.new)
      if (op.kind === 'insert' && cs.opState[i] === 'applied') words += countWords(op.text)
    })
  }
  return { words, flags }
}

/** What the item was meant to leave and has not: a scene still empty, words far short. */
function unmet(b: Book, item: TaskItem): string[] {
  const c = item.check
  if (!c) return []
  const out: string[] = []
  let inScenes = 0
  for (const ref of c.scenes ?? []) {
    const n = findScene(b, ref)
    if (!n) {
      out.push(`There is no scene “${ref}” yet.`)
      continue
    }
    const w = countWords(textOf(b, n.id))
    inScenes += w
    if (!w) out.push(`“${n.title}” is still empty.`)
  }
  if (c.words) {
    const got = c.scenes?.length ? inScenes : tally(item.changes).words
    if (got < c.words * 0.8) out.push(`About ${c.words} words were planned; there are ${got}.`)
  }
  return out
}

/**
 * Runs a task from its next open item to its report. Returns when the task is done, or paused
 * (by the writer, a question, a gate, its limit or Shiro Cloud), stopped or failed; `task.state`
 * says which.
 */
export async function runTask(input: TaskInput): Promise<Task> {
  const task = input.turn.task!
  const update = () =>
    input.onUpdate?.({
      ...input.turn,
      receipts: [...input.turn.receipts],
      cards: [...input.turn.cards],
    })
  // Resuming is the writer's yes. Past the limit: as much again as their own limit, or another
  // estimate's worth, unless they already set it higher. Past a gate, where the card showed the
  // estimate redone from real use: the limit follows that estimate up.
  const spent = task.cost ?? 0
  if (task.waitingFor === 'limit' && task.limit != null && task.limit <= spent)
    task.limit =
      spent + (task.limitOwn ? task.limit : Math.max(task.estimate.cost ?? 0, task.limit / 2))
  if (
    task.waitingFor === 'gate' &&
    !task.limitOwn &&
    task.limit != null &&
    task.estimate.cost != null
  )
    task.limit = Math.max(task.limit, defaultLimit(task.estimate.cost, task.costUnit))
  task.state = 'running'
  task.waitingFor = undefined
  task.gate = undefined
  task.error = undefined
  task.startedAt ??= new Date().toISOString()
  update()
  try {
    while (task.state === 'running') {
      const open = task.items.filter(isOpen)
      if (!open.length) break
      if (input.control?.() === 'finish' || input.control?.() === 'stop') {
        task.state = 'stopped'
        break
      }
      // A gate is waited at once: checked here, so one reached while another lane asked a
      // question still stops the task after the answer.
      const gate = task.items.find((it) => it.gate && it.state === 'done')
      if (gate) {
        gate.gate = false
        task.state = 'paused'
        task.waitingFor = 'gate'
        task.gate = gate.id
        update()
        return task
      }
      // Independent items of one phase run side by side; anything else runs alone, in order.
      const first = open[0]!
      const lane = first.parallel
        ? open.filter((it) => it.parallel && it.phase === first.phase).slice(0, LANES)
        : [first]
      const rs = await Promise.allSettled(lane.map((it) => runItem(input, task, it, update)))
      reestimate(task, input.model)
      update()
      const broke = rs.find((r) => r.status === 'rejected')
      if (broke) throw (broke as PromiseRejectedResult).reason
      // A lane that needs the writer waits until every lane has settled: the question is shown
      // once nothing else is running, so its answer resumes a task that is really paused. A
      // second lane with a question of its own asks again when the task goes on.
      const asks = rs.flatMap((r) =>
        r.status === 'fulfilled' && r.value !== 'done' ? [r.value] : [],
      )
      if (asks.length) {
        task.question = asks[0]!.question
        task.state = 'paused'
        task.waitingFor = asks[0]!.why
        update()
        return task
      }
    }
    if (task.state === 'running') {
      await report(input, task, update)
      task.state = 'done'
    }
  } catch (e) {
    const why = input.control?.()
    if (input.signal?.aborted || why === 'pause' || why === 'stop')
      task.state = why === 'stop' || why === 'finish' ? 'stopped' : 'paused'
    else if (e instanceof Hold) {
      task.state = 'paused'
      task.waitingFor = e.why
    } else if (isCloudStop(e)) {
      task.state = 'paused'
      task.waitingFor = e.kind === 'plan' ? 'plan' : 'credits'
      input.turn.stopped = e.kind
    } else {
      task.state = 'failed'
      task.error = e instanceof Error ? e.message : String(e)
    }
  }
  for (const it of task.items)
    for (const cs of it.changes) if (cs.state === 'proposed') closeChangeSet(cs, input.locale)
  if (task.state === 'done' || task.state === 'stopped' || task.state === 'failed')
    task.endedAt = new Date().toISOString()
  update()
  return task
}

/**
 * One item, to its tick. A pass is a fresh context of up to `ITEM_STEPS` steps; an item that
 * runs out starts another from what it did, and after `ITEM_PASSES` the task asks the writer:
 * an item is never counted done because it ran out of room.
 */
async function runItem(
  input: TaskInput,
  task: Task,
  item: TaskItem,
  update: () => void,
): Promise<'done' | Ask> {
  for (;;) {
    const r = await runPass(input, task, item, update)
    if (r !== 'again') return r
    item.passes = (item.passes ?? 0) + 1
    if (item.passes < ITEM_PASSES) continue
    const says = SAYS[input.locale]
    return {
      question: {
        text: says.stuck(item.text),
        options: [...says.stuckOptions],
        stuck: item.id,
      },
      why: 'stuck',
    }
  }
}

async function runPass(
  input: TaskInput,
  task: Task,
  item: TaskItem,
  update: () => void,
): Promise<'done' | 'again' | Ask> {
  const m = input.model
  const resumed = item.state === 'doing' && item.receipts.length > 0
  item.state = 'doing'
  const cs = newChangeSet(item.text, m.name, task.skills)
  item.changes.push(cs)
  update()
  let ticked: string | null = null
  const tctx: ToolCtx = {
    ...baseCtx(input, cs),
    approved: task.approved,
    plan: (i) => planEdit(input.book, task, item, i, (recap) => (ticked = recap)),
    subagent: (b, names, light) => subagent(input, task, item, b, names, light, update),
  }
  const memory = await readMemory(input.book)
  const ctx = buildContext(input.book, {
    harness: 'agent',
    focus: { view: 'none' },
    viewOn: false,
    pinned: input.conversation.pinned,
    skills: input.skills.filter((s) => task.skills.includes(s.name) || input.active.includes(s)),
    memory,
    locale: input.locale,
    mode: 'max',
    ...(input.conversation.excluded?.length ? { excluded: input.conversation.excluded } : {}),
  })
  const index = task.items.indexOf(item) + 1
  const check = item.check
    ? ` The tick is checked: ${[
        item.check.scenes?.length
          ? `these scenes must have their text: ${item.check.scenes.join(', ')}`
          : '',
        item.check.words ? `about ${item.check.words} words` : '',
      ]
        .filter(Boolean)
        .join('; ')}.`
    : ''
  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `${brief(task)}\n\nChecklist:\n${checklist(task, item)}\n\n${resumed ? `Part of this item was done before it stopped:\n${item.receipts.slice(-60).join('\n')}\nRead the text again before you go on.\n\n` : ''}Work on item ${index} now: ${item.text}. Read what you need and do the work. When the item is done, call plan with action tick and a short recap (what changed, open questions); put in ledger what later items must know and cannot read back from the book. If the item's work is words for the writer (a list, findings, options), write them out in full before the tick: they are what the writer gets. Do only this item. Use subagent for narrow work that would fill your context.${check}`,
        },
      ],
    },
  ]
  const effort = effortFor(m.profile, 'high', input.conversation.effort)
  // Everything Shiro has in Auto, with the plan and helpers: a task is never the smaller mode.
  const box = toolbox(input.services, { max: true, carnet: isCarnet(input.book.vault.project) })
  let last = ''
  let nudged = false
  let ended = false
  const close = () => {
    task.skills = [...new Set([...task.skills, ...tctx.loaded])]
    closeChangeSet(cs, input.locale)
    if (!cs.ops.length) item.changes.splice(item.changes.indexOf(cs), 1)
  }
  try {
    for (let n = 0; n < ITEM_STEPS && ticked === null; n++) {
      if (input.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      if (overLimit(task)) throw new Hold('limit')
      const res = await step(
        m,
        {
          system: ctx.system,
          messages,
          tools: box.specs,
          maxTokens: 8192,
          ...(effort ? { effort } : {}),
        },
        input.signal,
      )
      addUsage(task, m, res.usage, item)
      last = res.text.trim() || last
      const parts: Part[] = []
      if (res.text) parts.push({ type: 'text', text: res.text })
      parts.push(...res.calls)
      messages.push({
        role: 'assistant',
        content: parts.length ? parts : [{ type: 'text', text: '' }],
      })
      if (!res.calls.length) {
        // It stopped without saying the item is done: asked once, then its word is taken.
        if (nudged) {
          ended = true
          break
        }
        nudged = true
        messages.push({
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'If the item is done, call plan with action tick and a recap. If it is not, go on with it.',
            },
          ],
        })
        continue
      }
      const r = await runCalls(res.calls, box, tctx)
      item.receipts.push(...r.receipts.filter((x) => x !== 'Ticked the plan'))
      update()
      messages.push({ role: 'user', content: r.results })
      if (tctx.pause) {
        close()
        update()
        return {
          question: {
            text: tctx.pause.question,
            options: tctx.pause.options,
            ...(tctx.pause.confirm ? { confirm: tctx.pause.confirm } : {}),
          },
          why: 'question',
        }
      }
    }
  } catch (e) {
    close()
    throw e
  }
  close()
  // Out of steps with no tick, or stopped with its check unmet: the item is not done.
  const short = ticked === null ? unmet(input.book, item) : []
  if (ticked === null && (!ended || short.length)) {
    update()
    return 'again'
  }
  const t = tally(item.changes)
  const recap = (ticked ?? last) || 'Done.'
  const result = last && last !== recap ? last.slice(0, RESULT_MAX) : ''
  const left = item.check && (item.refused ?? 0) >= REFUSALS ? unmet(input.book, item) : []
  item.checkpoint = {
    at: new Date().toISOString(),
    recap,
    words: t.words,
    flags: t.flags,
    ...(result ? { result } : {}),
    ...(left.length ? { short: left } : {}),
  }
  item.state = 'done'
  update()
  return 'done'
}

/** The plan tool while a task runs: tick the current item, add items, reorder, keep the ledger. */
function planEdit(
  b: Book,
  task: Task,
  item: TaskItem,
  i: PlanInput,
  tick: (recap: string) => void,
): ToolResult {
  const note = (text: string): ToolResult | null => {
    const next = [task.ledger?.trim(), text.trim()].filter(Boolean).join('\n')
    if (next.length > LEDGER_MAX)
      return fail(
        `The ledger would pass ${LEDGER_MAX} characters. Rewrite it shorter first with action ledger, keeping only what later items still need, then add this.`,
      )
    task.ledger = next
    return null
  }
  switch (i.action) {
    case 'write':
      return fail('The plan is written. Use add or reorder to change it.')
    case 'tick': {
      const short = unmet(b, item)
      if (short.length && (item.refused ?? 0) < REFUSALS) {
        item.refused = (item.refused ?? 0) + 1
        return fail(
          `Not done yet: ${short.join(' ')} Finish the item, then tick again. If it cannot be done, tick again and say why in the recap.`,
        )
      }
      if (i.ledger?.trim()) {
        const full = note(i.ledger)
        if (full) return full
      }
      tick(i.recap?.trim() || 'Done.')
      return ok('Item done. Stop here.', 'Ticked the plan')
    }
    case 'add': {
      const list = [...(i.items ?? []), ...(i.text?.trim() ? [i.text] : [])]
      // A new item belongs to the phase of the one that adds it, unless it names its own.
      const made = list.flatMap((x) => toItem(x, item.phase) ?? [])
      if (!made.length) return fail('add needs text, or items.')
      const at = i.after ? task.items.findIndex((x) => x.id === i.after) : -1
      const pos = at >= 0 ? at + 1 : task.items.length
      task.items.splice(Math.max(pos, task.items.indexOf(item) + 1), 0, ...made)
      return ok(
        `Added ${made.map((x) => `${x.id} (${x.text})`).join(', ')}.`,
        made.length === 1
          ? `Added to the plan: ${made[0]!.text}`
          : `Added ${made.length} items to the plan`,
      )
    }
    case 'reorder': {
      const order = i.order ?? []
      const open = task.items.filter((x) => x.state === 'todo' && order.includes(x.id))
      if (open.length !== order.length) return fail('Only items not started can move.')
      const rest = task.items.filter((x) => !open.includes(x))
      const sorted = [...open].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
      task.items = [
        ...rest.filter((x) => x.state !== 'todo'),
        ...sorted,
        ...rest.filter((x) => x.state === 'todo'),
      ]
      return ok('Reordered.', 'Reordered the plan')
    }
    case 'note': {
      if (!i.text?.trim()) return fail('note needs text.')
      return note(i.text) ?? ok('Noted in the ledger.', 'Noted in the ledger')
    }
    case 'ledger': {
      const text = i.text?.trim() ?? ''
      if (text.length > LEDGER_MAX) return fail(`Keep the ledger under ${LEDGER_MAX} characters.`)
      task.ledger = text
      return ok('Ledger rewritten.', 'Rewrote the ledger')
    }
  }
}

/** A narrow helper with a fresh context: no plan, no sub-agents, no questions. */
async function subagent(
  input: TaskInput,
  task: Task,
  item: TaskItem,
  briefText: string,
  names: string[] | undefined,
  light: boolean | undefined,
  update: () => void,
): Promise<ToolResult> {
  // A mechanical job goes to the small model when the app has one that can use tools.
  const m =
    light && input.helper && input.helper.profile.harness === 'agent' ? input.helper : input.model
  const allowed = (names?.length ? names : READ_TOOLS).filter(
    (n) => !['plan', 'subagent', 'ask'].includes(n),
  )
  const cs = newChangeSet(`Sub-agent: ${briefText.slice(0, 40)}`, m.name, task.skills)
  const tctx = baseCtx(input, cs)
  const ctx = buildContext(input.book, {
    harness: 'agent',
    focus: { view: 'none' },
    viewOn: false,
    pinned: [],
    skills: input.skills.filter((s) => task.skills.includes(s.name)),
    memory: '',
    locale: input.locale,
    mode: 'max',
  })
  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `You are a helper on one narrow part of a larger task. Brief:\n${briefText}\n\nReturn only your result, briefly.`,
        },
      ],
    },
  ]
  const box = toolbox(input.services, { only: allowed, carnet: isCarnet(input.book.vault.project) })
  const effort = effortFor(m.profile, 'high', input.conversation.effort)
  let text = ''
  // Whatever cuts it short (Pause, Shiro Cloud), the edits it made stay with the item to undo.
  try {
    for (let n = 0; n < SUB_STEPS; n++) {
      if (overLimit(task)) break
      const res = await step(
        m,
        {
          system: ctx.system,
          messages,
          tools: box.specs,
          maxTokens: 4096,
          ...(effort ? { effort } : {}),
        },
        input.signal,
      )
      addUsage(task, m, res.usage, item)
      text = res.text.trim() || text
      const parts: Part[] = []
      if (res.text) parts.push({ type: 'text', text: res.text })
      parts.push(...res.calls)
      messages.push({
        role: 'assistant',
        content: parts.length ? parts : [{ type: 'text', text: '' }],
      })
      if (!res.calls.length) break
      const r = await runCalls(res.calls, box, tctx)
      messages.push({ role: 'user', content: r.results })
      if (tctx.pause) break
    }
  } finally {
    if (cs.ops.length) {
      closeChangeSet(cs, input.locale)
      cs.title = `Sub-agent: ${cs.title}`
      item.changes.push(cs)
    }
  }
  update()
  const short = briefText.length > 60 ? `${briefText.slice(0, 59).trimEnd()}…` : briefText
  return ok(text || 'No result.', `Sub-agent: ${short}`)
}

/** The scenes and entries a task's applied changes touched, by name. */
function touched(task: Task): string[] {
  const names = new Set<string>()
  for (const cs of taskChanges(task))
    cs.ops.forEach((op, i) => {
      if (cs.opState[i] !== 'applied') return
      if ('title' in op && op.title) names.add(op.title)
      else if (op.kind === 'entry') names.add(op.name)
    })
  return [...names]
}

/**
 * Closes the task with what the writer reads. When the book changed, a review of the changes
 * (read where it matters, run the checks, say what to look at). When nothing changed, the task
 * was a question at scale: the report is its findings, from what the items returned, and a
 * single item's own words are the report as they are.
 */
async function report(input: TaskInput, task: Task, update: () => void) {
  const m = input.model
  const changed = taskChanges(task).some((cs) => cs.opState.some((s) => s === 'applied'))
  const done = task.items.filter((it) => it.checkpoint)
  if (!changed && done.length === 1) {
    const cp = done[0]!.checkpoint!
    task.review = cp.result || cp.recap
    update()
    return
  }
  const ctx = buildContext(input.book, {
    harness: 'agent',
    focus: { view: 'none' },
    viewOn: false,
    pinned: [],
    skills: [],
    memory: '',
    locale: input.locale,
    mode: 'max',
  })
  const results = done
    .filter((it) => it.checkpoint!.result)
    .map((it) => `Item ${task.items.indexOf(it) + 1} returned:\n${it.checkpoint!.result}`)
    .join('\n\n')
  const names = touched(task)
  const ask = changed
    ? `Every item is done. Review the work: read what changed where it matters${names.length ? ` (${names.slice(0, 40).join(', ')})` : ''}, run the checks that fit what changed (continuity, names), and report in a few short lines what was done, what the writer should look at, and open questions. Do not edit.`
    : `Every item is done, and nothing in the book changed: the writer asked for findings, not edits. Write the report they asked for from what the items returned, the most useful first, and end with what they can ask you to do next. Do not run checks the task did not call for. Do not edit.`
  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `${brief(task)}\n\nChecklist:\n${checklist(task, undefined, true)}${results ? `\n\n${results}` : ''}\n\n${ask}`,
        },
      ],
    },
  ]
  const box = toolbox(input.services, {
    only: ['read', 'search', 'count', 'check'],
    carnet: isCarnet(input.book.vault.project),
  })
  const effort = effortFor(m.profile, changed ? 'xhigh' : 'high', input.conversation.effort)
  const tctx = baseCtx(input, newChangeSet('', m.name))
  let text = ''
  for (let n = 0; n < (changed ? REVIEW_STEPS : REPORT_STEPS); n++) {
    const res = await step(
      m,
      {
        system: ctx.system,
        messages,
        tools: box.specs,
        maxTokens: 4096,
        ...(effort ? { effort } : {}),
      },
      input.signal,
    )
    addUsage(task, m, res.usage)
    text = res.text.trim() || text
    const parts: Part[] = []
    if (res.text) parts.push({ type: 'text', text: res.text })
    parts.push(...res.calls)
    messages.push({
      role: 'assistant',
      content: parts.length ? parts : [{ type: 'text', text: '' }],
    })
    if (!res.calls.length) break
    const r = await runCalls(res.calls, box, tctx)
    messages.push({ role: 'user', content: r.results })
  }
  task.review = text || 'Done.'
  update()
}

// ---------------------------------------------------------------- review

/**
 * The writer answered the task's question; the caller resumes the task. An item that ran out of
 * steps takes one of three answers, by its place in the options: keep going, skip it, stop.
 */
export function answerTask(task: Task, answer: string) {
  const q = task.question
  if (!q) return
  if (q.stuck) {
    const item = task.items.find((it) => it.id === q.stuck)
    const pick = q.options.indexOf(answer)
    if (item && pick === 1) item.state = 'skipped'
    else if (item) item.passes = 0
    if (pick === 2) {
      task.state = 'stopped'
      task.endedAt = new Date().toISOString()
    }
    // Anything else the writer wrote is how to go on with it.
    if (pick < 0) task.answers.push({ question: q.text, answer })
  } else {
    task.answers.push({ question: q.text, answer })
    if (q.confirm && /^(yes|oui)$/i.test(answer)) task.approved.push(q.confirm)
  }
  task.question = undefined
  task.waitingFor = undefined
}

/**
 * What the writer says while a task runs or waits: it is read at the next item, with the
 * answers, so a long task can be steered without stopping it. Said at a gate, it is a change to
 * the work the gate shows.
 */
export function steerTask(task: Task, text: string) {
  const said = text.trim()
  if (!said) return
  // At a gate the writer is looking at what an item left: what they say is about that work, so
  // it becomes the next item, done before the task goes on, with the writer looking again after.
  const at = task.waitingFor === 'gate' ? task.items.findIndex((it) => it.id === task.gate) : -1
  if (at >= 0) {
    const from = task.items[at]!
    task.items.splice(at + 1, 0, {
      id: newId(),
      text: said,
      state: 'todo',
      changes: [],
      receipts: [],
      ...(from.phase ? { phase: from.phase } : {}),
      gate: true,
    })
    return
  }
  task.answers.push({ question: 'The writer adds:', answer: said })
}

/** The writer's own limit for the task, in its cost unit; null lifts it. */
export function limitTask(task: Task, limit: number | null) {
  task.limit = limit
  task.limitOwn = true
}

/** Every change set of the task, oldest first. */
export function taskChanges(task: Task): ChangeSet[] {
  return task.items.flatMap((it) => it.changes)
}

/** Reverts one change set of the task. */
export async function revertTaskChange(b: Book, task: Task, csId: string): Promise<UndoReport> {
  const cs = taskChanges(task).find((c) => c.id === csId)
  if (!cs || cs.state !== 'applied') return { undone: 0, kept: 0 }
  return undoChangeSet(b, cs)
}

/**
 * Rolls the book back to a checkpoint: every change set after that item is undone, newest
 * first, and the later items are marked undone in the plan. Earlier items keep their work.
 */
export async function rollbackTask(b: Book, task: Task, itemId: string): Promise<UndoReport> {
  const at = task.items.findIndex((x) => x.id === itemId)
  const r: UndoReport = { undone: 0, kept: 0 }
  if (at < 0) return r
  const later = task.items.slice(at + 1)
  for (const it of [...later].reverse()) {
    for (const cs of [...it.changes].reverse()) {
      if (cs.state !== 'applied') continue
      const u = await undoChangeSet(b, cs)
      r.undone += u.undone
      r.kept += u.kept
    }
    if (it.state !== 'todo') it.state = 'undone'
  }
  if (task.state === 'done') task.review = undefined
  return r
}

/** Desktop tasks pause when the app closes; on reopen they wait for Resume. */
export function settleTasks(turns: Turn[]) {
  for (const t of turns)
    if (t.type === 'assistant' && t.task?.state === 'running') t.task.state = 'paused'
}
