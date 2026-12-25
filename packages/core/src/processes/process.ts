import { langOf } from '../language'
import { bookOf } from '../book'
import { allNotes } from '../notes'
import { promptMarkdown, stripPrompts } from '../templates/prompts'
import type { BinderNode, Vault } from '../vault/vault'
import { parseFile } from '../vault/frontmatter'
import { countWords } from '../vault/words'
import { BUILTIN_PROCESS_FILES } from './builtin-processes'

/**
 * Processes (docs/book, "Processes"): a method followed over time, not something the book is. A
 * process is an ordered list of steps. Each step has its prompts, a place its answer goes (a note
 * of its own in Notes, or the manuscript) and a way it counts as done: the note has words of the
 * writer's, or the manuscript reaches a number of words. The writer can also tick a step done or
 * skip it. One process is active per book, kept in `project.json` (`process`); any genre can
 * follow any process. Shiro's own are Markdown files in packages/core/processes.
 */

export type ProcessKind = 'planning' | 'drafting' | 'revision' | 'publishing'
const KINDS: readonly ProcessKind[] = ['planning', 'drafting', 'revision', 'publishing']

export interface ProcessStep {
  id: string
  name: string
  prompts: string[]
  /** Where the answer goes: a note of the step's own, or the manuscript. */
  into: 'note' | 'manuscript'
  /** For the manuscript: done once it has this many words. */
  words?: number
}

export interface ProcessDef {
  id: string
  kind: ProcessKind
  name: string
  description: string
  /** Books it suits; every book when absent. */
  for?: ('fiction' | 'non-fiction')[]
  steps: ProcessStep[]
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

/** The book's process as `project.json` keeps it. */
export interface ProcessState {
  id: string
  /** Steps ticked done or skipped by hand; the others follow their done check. */
  steps?: Record<string, 'done' | 'skipped'>
  /** The notes the process made, by step. */
  notes?: Record<string, string>
  started?: string
}

export type StepState = 'done' | 'skipped' | 'todo'

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** A process file: front matter with `process`, `name`, `description` and `steps`. */
export function parseProcess(
  text: string,
  id: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): ProcessDef | null {
  const { data } = parseFile(text)
  const kind = str(data.process) as ProcessKind
  if (!KINDS.includes(kind) || !Array.isArray(data.steps)) return null
  const steps = (data.steps as unknown[]).flatMap((s): ProcessStep[] => {
    if (!s || typeof s !== 'object') return []
    const o = s as Record<string, unknown>
    const sid = str(o.id)
    if (!sid) return []
    const prompts = Array.isArray(o.prompts)
      ? o.prompts.map(String).filter(Boolean)
      : str(o.prompts)
        ? [str(o.prompts)]
        : []
    const words = typeof o.words === 'number' && o.words > 0 ? o.words : undefined
    return [
      {
        id: sid,
        name: str(o.name) || sid,
        prompts,
        into: o.into === 'manuscript' ? 'manuscript' : 'note',
        ...(words ? { words } : {}),
      },
    ]
  })
  if (!steps.length) return null
  const fors = Array.isArray(data.for)
    ? (data.for as unknown[]).filter((x): x is 'fiction' | 'non-fiction' =>
        ['fiction', 'non-fiction'].includes(String(x)),
      )
    : []
  return {
    id,
    kind,
    name: str(data.name) || id,
    description: str(data.description),
    ...(fors.length ? { for: fors } : {}),
    steps,
    language,
  }
}

/** Shiro's own processes in a language (English where there is no translation). */
export function builtinProcesses(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'): ProcessDef[] {
  const ids = [
    ...new Set(
      Object.keys(BUILTIN_PROCESS_FILES).map((f) => f.replace(/(\.(?:fr|de|es|hi|ja))?\.md$/, '')),
    ),
  ]
  return ids.flatMap((id) => {
    const own = language === 'en' ? undefined : BUILTIN_PROCESS_FILES[`${id}.${language}.md`]
    const text = own ?? BUILTIN_PROCESS_FILES[`${id}.md`]
    const p = text ? parseProcess(text, id, own ? language : 'en') : null
    return p ? [p] : []
  })
}

/** The processes that suit a book, in menu order: planning, drafting, revision, publishing. */
export function processesFor(v: Vault): ProcessDef[] {
  const lang = langOf(v.project.language)
  const fiction = bookOf(v.project, v.series).fiction
  return builtinProcesses(lang)
    .filter((p) => !p.for || p.for.includes(fiction ? 'fiction' : 'non-fiction'))
    .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
}

export function processState(v: Vault): ProcessState | null {
  const p = v.project.process as ProcessState | undefined
  return p && typeof p === 'object' && typeof p.id === 'string' ? p : null
}

/** The book's active process and its state, or null. */
export function activeProcess(v: Vault): { def: ProcessDef; state: ProcessState } | null {
  const state = processState(v)
  if (!state) return null
  const lang = langOf(v.project.language)
  const def = builtinProcesses(lang).find((p) => p.id === state.id)
  return def ? { def, state } : null
}

/** The note a step writes into, if it is still there. */
export function stepNote(v: Vault, state: ProcessState, step: string): BinderNode | null {
  const id = state.notes?.[step]
  return id ? (v.node(id) ?? null) : null
}

/** Where a step is: ticked by hand, else its done check. */
export function stepState(v: Vault, state: ProcessState, step: ProcessStep): StepState {
  const hand = state.steps?.[step.id]
  if (hand) return hand
  if (step.into === 'manuscript') return step.words && v.words >= step.words ? 'done' : 'todo'
  const n = stepNote(v, state, step.id)
  return n && countWords(stripPrompts(v.bodyOf(n.id))) > 0 ? 'done' : 'todo'
}

/** The first step not done or skipped; null when the process is over. */
export function nextStep(v: Vault, def: ProcessDef, state: ProcessState): ProcessStep | null {
  return def.steps.find((s) => stepState(v, state, s) === 'todo') ?? null
}

/** Starts a process: the one before it is set aside, with its notes kept. */
export async function startProcess(v: Vault, def: ProcessDef, now = new Date()): Promise<void> {
  await v.saveProject({
    process: { id: def.id, steps: {}, notes: {}, started: now.toISOString() },
  })
}

/** Stops following the process; its notes stay. */
export async function stopProcess(v: Vault): Promise<void> {
  await v.saveProject({ process: undefined })
}

/** Ticks a step done or skipped, or (null) leaves it to its done check. */
export async function markStep(v: Vault, step: string, mark: 'done' | 'skipped' | null) {
  const s = processState(v)
  if (!s) return
  const steps = { ...(s.steps ?? {}) }
  if (mark) steps[step] = mark
  else delete steps[step]
  await v.saveProject({ process: { ...s, steps } })
}

/**
 * The place to work on a step: its note (made on first use, in a folder of Notes named after the
 * process, with the step's prompts), or null for a step that goes in the manuscript.
 */
export async function openStep(
  v: Vault,
  def: ProcessDef,
  step: ProcessStep,
): Promise<BinderNode | null> {
  const s = processState(v)
  if (!s || step.into !== 'note') return null
  const have = stepNote(v, s, step.id)
  if (have) return have
  let folder = v.notes.children.find(
    (c): c is BinderNode => c.kind === 'folder' && c.title === def.name,
  )
  if (!folder) folder = await v.createFolder(v.notes.id, def.name)
  const i = def.steps.indexOf(step) + 1
  const body = step.prompts.length ? `${step.prompts.map(promptMarkdown).join('\n\n')}\n` : ''
  const n = await v.createScene(folder.id, `${i}. ${step.name}`, undefined, body, {
    process: `${def.id}/${step.id}`,
  })
  await v.saveProject({ process: { ...s, notes: { ...(s.notes ?? {}), [step.id]: n.id } } })
  return n
}

/** Every note a process made, for lists that group them. */
export const processNotes = (v: Vault) =>
  allNotes(v.notes).filter((n) => typeof n.meta.process === 'string')
