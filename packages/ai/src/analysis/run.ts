import { langOf } from '@shiro/core'
import {
  isRun,
  linkTarget,
  markKinds,
  parseMarkKinds,
  projectFields,
  sceneInfo,
  unsyncedOf,
  type BinderNode,
  type RunRecord,
} from '@shiro/core'
import { stepPrompt, type Action, type WriteMode } from '../actions/format'
import { render } from '../actions/template'
import { variableGetter } from '../actions/variables'
import { isHidden, visibleEntries, type Book } from '../agent/book'
import type { ModelHandle } from '../agent/harness'
import { structuredCall } from '../agent/structured'
import type { SystemBlock, Usage } from '../types'
import { entryNamed, mirror, readingsFrom, type NewReading } from './apply'
import {
  analyzerSchema,
  mergedSchema,
  partsOf,
  type PartsContext,
  type ReadingPart,
} from './schema'
import { settingsText, type SettingValue } from './settings'
import { hashOf, scopeText } from './stale'

/**
 * One reading of a scene by one or more analyzers (docs/analysis sections 11.4 to 11.7):
 * analyzers that share a call get one prompt with each task as its own section and the schemas
 * side by side; each gets its own part of the answer and its own run record. Readings go to the
 * ledger, and fields are mirrored into front matter by the write rules. Background readings are
 * not History: they are Shiro's, replaced by the next reading.
 */

export interface AnalyzerJob {
  action: Action
  settings: Record<string, SettingValue>
  /** The definition's identity (`definitionId`), for its run record. */
  def: string
  /** The declared inputs' hash (`inputsHash`). */
  inputs: string
  /** How fields reach front matter: the action's own `write`, or `propose` for a run by hand. */
  write?: WriteMode
}

export interface AnalyzerOutcome {
  id: string
  ok: boolean
  error?: string
  /** Readings the run left for the scope. */
  readings: number
  /** Items dropped for want of a quote in the text. */
  dropped: number
  /** Front matter keys written. */
  written: string[]
  proposals: { key: string; value: unknown }[]
  /** Names that matched no entry, offered as new entries. */
  raw: string[]
}

export interface ReadSceneOptions {
  signal?: AbortSignal
  now?: () => string
  /** Asked again once the model has answered: the writer may have turned analysis off since. */
  stillAllowed?: () => boolean
  /** Readings may not be mirrored (a locked scene is never read; this is for tests and tools). */
  mirror?: boolean
}

/** About what one field costs to answer, for the call's output budget (11.7). */
const BUDGET = { base: 200, field: 120, entries: 200, data: 600, fact: 500, mark: 250 }

function budgetOf(parts: ReadingPart[]): number {
  return parts.reduce(
    (n, p) =>
      n +
      (p.kind === 'data'
        ? BUDGET.data
        : p.kind === 'fact'
          ? BUDGET.fact
          : p.kind === 'mark'
            ? BUDGET.mark
            : p.def?.type === 'entries'
              ? BUDGET.entries
              : BUDGET.field),
    BUDGET.base,
  )
}

/** The fact types and mark kinds an analyzer of this book may write (7.1, 14.1). */
export function partsContext(b: Book): PartsContext {
  const p = b.vault.project as { marks?: unknown }
  const series = (b.vault.series as { marks?: unknown } | null)?.marks
  return {
    types: b.story?.types ?? [],
    marks: markKinds(parseMarkKinds(series), parseMarkKinds(p.marks)),
  }
}

const INSTRUCTIONS =
  'You read a scene for a writing app and answer with JSON only. For each key give a list of items, each with its value and its quote: the exact words of the scene it comes from, copied as they are written, without the paragraph marker. Give an empty list when the scene does not say. Never invent a quote.'

/** The prompts as they will be sent, without calling a model: for Preview and the evaluations. */
export function analysisPrompt(
  b: Book,
  scene: string,
  jobs: AnalyzerJob[],
): {
  /**
   * What every scene of the run shares (the analyzers that read nothing of the scene but its text,
   * the World's names), after the instructions: the provider caches it from one scene to the next.
   */
  system: SystemBlock[]
  /** The analyzers that read the scene's details, then the scene itself, last. */
  text: string
  schema: Record<string, unknown>
  parts: Map<string, ReadingPart[]>
  maxTokens: number
} {
  const lang = langOf(b.vault.project.language)
  const parts = new Map<string, ReadingPart[]>()
  const pc = partsContext(b)
  for (const j of jobs) parts.set(j.action.id, partsOf(j.action, projectFields(b.vault), pc).parts)
  const sections: string[] = []
  /** Whether a job's prompt reads nothing of the scene but its text: the same for every scene. */
  const same: boolean[] = []
  let numbered = ''
  for (const j of jobs) {
    const step = j.action.steps[j.action.steps.length - 1]!
    const get = variableGetter({
      book: b,
      place: { scene },
      settings: settingsText(j.action, j.settings, lang),
    })
    const t = stepPrompt(step, lang)
    numbered ||= render('{{scene | numbered}}', get)
    sections.push(render(t, get).trim())
    same.push(!t.replace(/\{\{\s*scene\s*\|\s*numbered\s*\}\}/g, '').includes('{{'))
  }
  const merged = jobs.length > 1
  const below = {
    en: '(the scene, below)',
    fr: '(la scène, plus bas)',
    de: '(die Szene, weiter unten)',
    es: '(la escena, más abajo)',
    hi: '(दृश्य, नीचे)',
    ja: '（シーン、下記）',
  }[lang]
  // The scene goes last, after everything that does not change with it: a prompt that starts the
  // same way for every scene is read from the cache instead of paid for again.
  const section = (i: number) => {
    const t = numbered ? sections[i]!.split(numbered).join(below) : sections[i]!
    return merged ? `## ${jobs[i]!.action.id}\n\n${t}` : t
  }
  const scenePart = numbered ? `## Scene\n\n${numbered}` : ''
  const shared = jobs.flatMap((_, i) => (same[i] ? [section(i)] : []))
  const own = jobs.flatMap((_, i) => (same[i] ? [] : [section(i)]))
  // Entry fields name the World's entries exactly when they are in it (11.5).
  const kinds = new Set<string>()
  let entryFields = false
  for (const ps of parts.values())
    for (const p of ps)
      if (p.def?.type === 'entry' || p.def?.type === 'entries') {
        entryFields = true
        for (const k of p.def.kinds ?? []) kinds.add(k)
      }
  const names = entryFields
    ? visibleEntries(b)
        .filter((e) => !kinds.size || kinds.has(e.kind) || e.kind === 'group' || e.kind === 'place')
        .map((e) => `${e.name} (${e.kind})`)
    : []
  const world = entryFields ? `Names in the World: ${names.join(', ') || 'none'}.` : ''
  const schema = merged
    ? mergedSchema(jobs.map((j) => ({ id: j.action.id, parts: parts.get(j.action.id)! })))
    : analyzerSchema(parts.get(jobs[0]!.action.id)!)
  const maxTokens = [...parts.values()].reduce((n, ps) => n + budgetOf(ps), 0)
  const common = [...shared, ...(world ? [world] : [])].join('\n\n')
  return {
    system: [
      { text: INSTRUCTIONS, stable: true },
      ...(common ? [{ text: common, stable: true }] : []),
    ],
    text: [...own, scenePart].filter(Boolean).join('\n\n'),
    schema,
    parts,
    maxTokens,
  }
}

/**
 * Reads one scene with these analyzers in one model call. A scene hidden from Shiro is never
 * read: nothing of it reaches the model.
 */
export async function readScene(
  m: ModelHandle,
  b: Book,
  scene: string,
  jobs: AnalyzerJob[],
  opts: ReadSceneOptions = {},
): Promise<{ outcomes: AnalyzerOutcome[]; usage: Usage }> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 }
  const n = b.vault.node(scene)
  if (!n || n.kind !== 'scene' || isHidden(b, scene) || !jobs.length) return { outcomes: [], usage }
  const now = opts.now ?? (() => new Date().toISOString())
  const text = scopeText(b, scene)
  const run = (j: AnalyzerJob, ok: boolean, error?: string): Omit<RunRecord, 'key' | 'by'> => ({
    text: hashOf(text),
    def: j.def,
    inputs: j.inputs,
    when: now(),
    model: m.id,
    ok,
    ...(error ? { error } : {}),
  })
  let answer: unknown = null
  let failed: string | null = null
  if (text.trim()) {
    const p = analysisPrompt(b, scene, jobs)
    try {
      const r = await structuredCall<Record<string, unknown>>(
        m,
        {
          system: p.system,
          messages: [{ role: 'user', content: [{ type: 'text', text: p.text }] }],
          temperature: 0.2,
          maxTokens: p.maxTokens,
        },
        { name: 'scene_reading', schema: p.schema },
        (v) => (v && typeof v === 'object' && !Array.isArray(v) ? null : 'Answer with an object.'),
        opts.signal,
      )
      usage.inputTokens += r.usage.inputTokens
      usage.outputTokens += r.usage.outputTokens
      answer = r.value
      if (!answer) failed = 'The model did not answer with JSON.'
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      failed = (e as Error).message || 'The model failed.'
    }
  }
  if (opts.stillAllowed && !opts.stillAllowed()) return { outcomes: [], usage }
  const outcomes: AnalyzerOutcome[] = []
  const entries = visibleEntries(b)
  const pc = partsContext(b)
  // "I" in a first-person scene is its point of view: as the writer set it, else as the same
  // call read it (scene-info shares the call, 8.3).
  const povName =
    sceneInfo(n).pov ??
    (() => {
      const own = (answer as Record<string, unknown> | null)?.['scene-info']
      const list = own && typeof own === 'object' ? (own as Record<string, unknown>).pov : null
      const first = Array.isArray(list) ? (list[0] as { value?: unknown } | undefined) : undefined
      return typeof first?.value === 'string' ? first.value : null
    })()
  const pov = povName
    ? entryNamed(entries, linkTarget(povName) ?? povName, ['character'])?.id
    : undefined
  for (const j of jobs) {
    const id = j.action.id
    if (failed) {
      // A failed run changes nothing but its run record: the readings from before stay.
      await b.vault.ledger.update(scene, (f) => ({
        ...f,
        readings: [
          ...f.readings.filter((x) => !(isRun(x) && x.by === id)),
          { key: '_run', by: id, ...run(j, false, failed!) },
        ],
      }))
      outcomes.push({
        id,
        ok: false,
        error: failed,
        readings: 0,
        dropped: 0,
        written: [],
        proposals: [],
        raw: [],
      })
      continue
    }
    const part = jobs.length > 1 ? (answer as Record<string, unknown> | null)?.[id] : answer
    const parts = partsOf(j.action, projectFields(b.vault), pc).parts
    const got = readingsFrom(parts, part, {
      text,
      entries,
      when: now(),
      model: m.id,
      scene,
      ...(pov ? { pov } : {}),
    })
    const res = await b.vault.readings.run(scene, {
      by: id,
      readings: got.readings,
      run: run(j, true),
      text,
    })
    const outcome: AnalyzerOutcome = {
      id,
      ok: true,
      readings: res.file.readings.filter((r) => !isRun(r) && r.by === id).length,
      dropped: got.dropped,
      written: [],
      proposals: [],
      raw: [...got.readings.filter((r) => r.raw).map((r) => r.raw!), ...(got.unknown ?? [])],
    }
    if (opts.mirror !== false) {
      const fields = j.action.outputs
        .filter((o) => o.to === 'fields')
        .flatMap((o) =>
          parts
            .filter((p) => p.kind === 'field' && p.def)
            .map((p) => ({ def: p.def!, write: j.write ?? o.write ?? 'fill' })),
        )
      const node = b.vault.node(scene) as BinderNode
      // A field Shiro keeps in sync in no scene is only offered, unless this scene was handed back.
      const off = unsyncedOf(b.vault.project)
      const handed = Array.isArray(node.meta.ai_filled) ? (node.meta.ai_filled as string[]) : []
      for (const f of fields)
        if (off.has(f.def.key) && !handed.includes(f.def.key)) f.write = 'propose'
      const mm = mirror(node, res.file, id, fields, entries)
      outcome.proposals = mm.proposals
      if (Object.keys(mm.meta).length) {
        // What the fields held goes to their earlier values, for the writer to take back.
        const filled = Array.isArray(node.meta.ai_filled) ? (node.meta.ai_filled as string[]) : []
        const leaving = Object.keys(mm.meta)
          .filter((k) => k !== 'ai_filled')
          .map((k) => ({
            key: k,
            value: node.meta[k],
            by: filled.includes(k) ? ('shiro' as const) : ('writer' as const),
            when: now(),
          }))
        await b.vault.readings.remember(scene, leaving, 'shiro')
        await b.vault.asOrigin('shiro', () => b.vault.updateMeta(scene, mm.meta))
        outcome.written = Object.keys(mm.meta).filter((k) => k !== 'ai_filled')
      }
    }
    outcomes.push(outcome)
  }
  return { outcomes, usage }
}

/**
 * Try on this scene (docs/analysis 12): one analyzer's reading of a scene, without writing
 * anything, so the writer sees what it would record before turning it on.
 */
export async function tryScene(
  m: ModelHandle,
  b: Book,
  scene: string,
  job: AnalyzerJob,
  opts: { signal?: AbortSignal } = {},
): Promise<{ readings: NewReading[]; dropped: number; unknown: string[]; error?: string }> {
  const n = b.vault.node(scene)
  if (!n || n.kind !== 'scene' || isHidden(b, scene))
    return { readings: [], dropped: 0, unknown: [], error: 'hidden' }
  const text = scopeText(b, scene)
  if (!text.trim()) return { readings: [], dropped: 0, unknown: [] }
  const p = analysisPrompt(b, scene, [job])
  try {
    const r = await structuredCall<Record<string, unknown>>(
      m,
      {
        system: p.system,
        messages: [{ role: 'user', content: [{ type: 'text', text: p.text }] }],
        temperature: 0.2,
        maxTokens: p.maxTokens,
      },
      { name: 'scene_reading', schema: p.schema },
      (v) => (v && typeof v === 'object' && !Array.isArray(v) ? null : 'Answer with an object.'),
      opts.signal,
    )
    if (!r.value) return { readings: [], dropped: 0, unknown: [], error: 'no-json' }
    const entries = visibleEntries(b)
    const info = sceneInfo(n)
    const pov = info.pov
      ? entryNamed(entries, linkTarget(info.pov) ?? info.pov, ['character'])?.id
      : undefined
    const got = readingsFrom(p.parts.get(job.action.id) ?? [], r.value, {
      text,
      entries,
      when: new Date().toISOString(),
      model: m.id,
      scene,
      ...(pov ? { pov } : {}),
    })
    return { readings: got.readings, dropped: got.dropped, unknown: got.unknown ?? [] }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    return { readings: [], dropped: 0, unknown: [], error: (e as Error).message || 'failed' }
  }
}
