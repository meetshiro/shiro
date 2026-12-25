import { langOf } from '@shiro/core'
import {
  findingId,
  mentionMatcher,
  normalizeQuote,
  quoteIn,
  type Entry,
  type Finding,
} from '@shiro/core'
import { stepPrompt, type Action } from '../actions/format'
import { render } from '../actions/template'
import { variableGetter } from '../actions/variables'
import { factOfEntry, isHidden, textOf, visibleEntries, type Book } from '../agent/book'
import type { ModelHandle } from '../agent/harness'
import { structuredCall } from '../agent/structured'
import type { Usage } from '../types'
import { cleanQuote, entryNamed } from './apply'
import { settingsText, type SettingValue } from './settings'

/**
 * AI checks over a chapter (docs/analysis 13.5), as Knowledge's review is (8.3): one call that
 * reads the chapter with what the caller gives it, and answers with findings, each quoting the
 * passage. A finding whose quote is in no scene of the chapter is dropped. Findings are not
 * readings: no analyzer reads them, so a review never sets off more reading.
 */

export interface ChapterReview {
  findings: Finding[]
  /** Findings dropped for want of a quote in the chapter. */
  dropped: number
  usage: Usage
}

const INSTRUCTIONS =
  'You check a chapter for a writing app and answer with JSON only. Report only what the rule asks for, each finding with its message and its quote: the exact words of the chapter, copied as they are written, without the paragraph marker. Give an empty list when nothing breaks the rule. Never invent a quote.'

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          quote: { type: 'string' },
          subject: { type: 'string', description: 'The character it is about, by name.' },
        },
        required: ['message', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['findings'],
  additionalProperties: false,
}

/** The chapter's scenes Shiro may read, in order, each under its title. */
function chapterScenes(b: Book, chapter: string) {
  return b.vault
    .scenes()
    .filter((s) => b.vault.parentOf(s.id)?.id === chapter && !isHidden(b, s.id))
    .map((s) => ({ id: s.id, title: s.title, text: textOf(b, s.id) }))
}

/** The prompt as it will be sent, for Preview and the evaluations. */
export function reviewPrompt(
  b: Book,
  chapter: string,
  job: { action: Action; settings: Record<string, SettingValue> },
  known: string,
  opts: { rule?: string; only?: ReadonlySet<string> } = {},
): { text: string; scenes: { id: string; title: string; text: string }[] } {
  const lang = langOf(b.vault.project.language)
  const only = opts.only
  const scenes = chapterScenes(b, chapter).filter((s) => !only || only.has(s.id))
  const first = scenes[0]?.id
  const step = job.action.steps[job.action.steps.length - 1]!
  const get = variableGetter({
    book: b,
    place: { ...(first ? { scene: first } : {}), chapter },
    settings: settingsText(job.action, job.settings, lang),
    known,
    ...(opts.rule !== undefined ? { rule: opts.rule } : {}),
  })
  const scope = scenes.map((s) => `## ${s.title}\n\n${s.text}`).join('\n\n')
  const t = stepPrompt(step, lang)
  return { text: render(t, (n) => (n === 'scope' ? scope : get(n))).trim(), scenes }
}

/** One call over a prompt: the findings it quotes, each read from the answer by `make`. */
async function askReview(
  m: ModelHandle,
  text: string,
  scenes: { id: string; title: string; text: string }[],
  make: (
    o: Record<string, unknown>,
    quote: string,
    s: { id: string; title: string },
  ) => {
    id: string
    subjects?: string[]
  },
  check: string,
  signal?: AbortSignal,
): Promise<ChapterReview> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 }
  const r = await structuredCall<{ findings?: unknown[] }>(
    m,
    {
      system: [{ text: INSTRUCTIONS }],
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      temperature: 0.2,
      maxTokens: 1500,
    },
    { name: 'chapter_review', schema: REVIEW_SCHEMA },
    (v) =>
      v && typeof v === 'object' && Array.isArray((v as { findings?: unknown }).findings)
        ? null
        : 'Answer with an object holding a findings list.',
    signal,
  )
  usage.inputTokens += r.usage.inputTokens
  usage.outputTokens += r.usage.outputTokens
  const findings: Finding[] = []
  let dropped = 0
  const seen = new Set<string>()
  for (const x of r.value?.findings ?? []) {
    const o = x && typeof x === 'object' ? (x as Record<string, unknown>) : {}
    const quote = typeof o.quote === 'string' ? cleanQuote(o.quote) : ''
    const message = typeof o.message === 'string' ? o.message.trim() : ''
    const s = quote ? scenes.find((sc) => quoteIn(sc.text, quote)) : undefined
    if (!s || !message) {
      dropped++
      continue
    }
    const { id, subjects } = make(o, quote, s)
    if (seen.has(id)) continue
    seen.add(id)
    findings.push({
      id,
      check,
      severity: 'warning',
      message,
      passages: [{ scene: s.id, title: s.title, quote }],
      ...(subjects ? { subjects } : {}),
      by: 'ai',
    })
  }
  return { findings, dropped, usage }
}

/** Reads one chapter with an AI check and returns its findings under the check's id. */
export async function reviewChapter(
  m: ModelHandle,
  b: Book,
  chapter: string,
  job: { action: Action; settings: Record<string, SettingValue> },
  known: string,
  opts: { signal?: AbortSignal } = {},
): Promise<ChapterReview> {
  const p = reviewPrompt(b, chapter, job, known)
  if (!p.scenes.some((s) => s.text.trim()))
    return { findings: [], dropped: 0, usage: { inputTokens: 0, outputTokens: 0 } }
  const entries = visibleEntries(b)
  const id = job.action.id
  return askReview(
    m,
    p.text,
    p.scenes,
    (o, quote, s) => {
      const who =
        typeof o.subject === 'string' ? entryNamed(entries, o.subject, ['character']) : null
      return {
        id: findingId(id, who?.id ?? '', s.id, normalizeQuote(quote)),
        ...(who ? { subjects: [who.id] } : {}),
      }
    },
    id,
    opts.signal,
  )
}

// ---------------------------------------------------------------- World rules (13.6)

/** A rule's own words: the fields of a lore entry the book is checked against. */
const RULE_FIELDS = ['rule', 'limits', 'costs'] as const
const RULE_LABELS = {
  en: { rule: 'Rule', limits: 'Limits', costs: 'Costs' },
  fr: { rule: 'Règle', limits: 'Limites', costs: 'Coûts' },
  de: { rule: 'Regel', limits: 'Grenzen', costs: 'Kosten' },
  es: { rule: 'Regla', limits: 'Límites', costs: 'Costes' },
  hi: { rule: 'नियम', limits: 'सीमाएँ', costs: 'कीमत' },
  ja: { rule: 'ルール', limits: '制約', costs: '代償' },
}

const hasWords = (v: unknown) =>
  v !== null && v !== undefined && (typeof v !== 'string' || !!v.trim())

/** The lore entries the writer asks Shiro to check the book against, of those Shiro may read. */
export function checkedRules(b: Book): Entry[] {
  return visibleEntries(b).filter(
    (e) =>
      e.kind === 'lore' && e.data.check === true && RULE_FIELDS.some((k) => hasWords(e.data[k])),
  )
}

/** A rule as of a scene, field by field, in the book's language. */
function ruleText(b: Book, e: Entry, at: string | null): string {
  const labels = RULE_LABELS[langOf(b.vault.project.language)]
  const lines = [`${e.name}${e.aliases.length ? ` (${e.aliases.join(', ')})` : ''}`]
  for (const k of RULE_FIELDS) {
    const v = k in e.data ? factOfEntry(b, e, k, at).value : null
    if (hasWords(v)) lines.push(`${labels[k]}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
  }
  return lines.length > 1 ? lines.join('\n') : ''
}

/** The scenes Shiro may read that name a rule, by chapter, in reading order. */
function scenesNaming(b: Book, e: Entry): { chapter: string; scenes: string[] }[] {
  // A rule's name is often a common noun ("salt magic"), written in lower case mid-sentence, so
  // unlike a character's it is matched whatever its case.
  const source = mentionMatcher([e]).regex?.source
  const names = source ? new RegExp(source, 'iu') : null
  const out: { chapter: string; scenes: string[] }[] = []
  for (const s of b.vault.scenes()) {
    if (isHidden(b, s.id) || !names?.test(textOf(b, s.id))) continue
    const chapter = b.vault.parentOf(s.id)?.id
    if (!chapter) continue
    const last = out[out.length - 1]
    if (last?.chapter === chapter) last.scenes.push(s.id)
    else out.push({ chapter, scenes: [s.id] })
  }
  return out
}

export interface WorldRulesResult extends ChapterReview {
  /** False when the model did not answer for every chapter. */
  ok: boolean
}

/**
 * Checks the book against each rule the writer switched on, reading only the scenes that name it.
 * A rule that read every chapter replaces its last findings; one whose call failed keeps those it
 * could not read again. Findings of a rule no longer checked are gone.
 */
export async function checkWorldRules(
  m: ModelHandle,
  b: Book,
  job: { action: Action; settings: Record<string, SettingValue> },
  before: readonly Finding[],
  opts: { signal?: AbortSignal } = {},
): Promise<WorldRulesResult> {
  const usage: Usage = { inputTokens: 0, outputTokens: 0 }
  const findings: Finding[] = []
  const id = job.action.id
  let dropped = 0
  let ok = true
  for (const e of checkedRules(b)) {
    const read = new Set<string>()
    let failed = false
    for (const c of scenesNaming(b, e)) {
      const rule = ruleText(b, e, c.scenes[0]!)
      if (!rule) continue
      const p = reviewPrompt(b, c.chapter, job, '', { rule, only: new Set(c.scenes) })
      try {
        const r = await askReview(
          m,
          p.text,
          p.scenes,
          (_, quote, s) => ({
            id: findingId(id, e.id, s.id, normalizeQuote(quote)),
            subjects: [e.id],
          }),
          id,
          opts.signal,
        )
        findings.push(...r.findings)
        dropped += r.dropped
        usage.inputTokens += r.usage.inputTokens
        usage.outputTokens += r.usage.outputTokens
        for (const s of c.scenes) read.add(s)
      } catch {
        failed = true
      }
    }
    if (!failed) continue
    ok = false
    findings.push(
      ...before.filter(
        (f) => f.subjects?.includes(e.id) && !f.passages.some((p) => read.has(p.scene)),
      ),
    )
  }
  return { findings, dropped, usage, ok }
}
