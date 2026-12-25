import { langOf } from '@shiro/core'
import {
  BUILTIN_CHECKS,
  FINDINGS_FILE,
  LEDGER_SCHEMA,
  addStep,
  buildStoryData,
  checkArea,
  checksOf,
  contextOf,
  emptyFindings,
  displayValue,
  factTypeOf,
  factTypes,
  factsOf,
  fieldsOf,
  isExempt,
  knowledgeAt,
  linkTarget,
  lookups,
  markKinds,
  markName,
  marksIn,
  needsSchema,
  parseCalendar,
  parseMarkKinds,
  quoteIn,
  readDeclarations,
  readFindings,
  readRelationVocab,
  readTravel,
  runChecks,
  vaultReadings,
  whoKnows,
  writeFindings,
  type Calendar,
  type Fact,
  type FactType,
  type Finding,
  type FindingsFile,
  type MarkKind,
  type Reading,
  type StoryData,
} from '@shiro/core'
import { z } from 'zod'
import { findScene, isEntryLocked, isHidden, visibleEntries, type Book } from './book'
import { addOp, approved, clip, fail, needConfirm, ok, tool } from './toolkit'
import type { ToolCtx, ToolResult } from './tools'

/**
 * Story data for agents (docs/analysis sections 7, 8, 13, 14 and 15): facts of an entry or a type
 * as of a scene, who knows what, what the checks found, and the marks on passages. An agent can
 * record a fact on a scene, as Record a fact does in Write, and dismiss or restore a finding.
 * Nothing about an entry kept from Shiro, and nothing read in a scene hidden from it, comes back.
 */

export interface LoadedStory {
  data: StoryData
  /** What every rule check finds now, with the last results of AI checks; dismissed ones too. */
  findings: Finding[]
  file: FindingsFile
  types: FactType[]
  marks: MarkKind[]
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

/** The book's calendar: the one the vault already reads story times in, else the entry it names. */
function calendarOf(b: Book): Calendar | null {
  const v = b.vault
  if (v.calendar) return v.calendar
  const ref =
    v.project.calendar ?? (typeof v.series?.calendar === 'string' ? v.series.calendar : undefined)
  if (!ref || !b.world) return null
  const e = b.world.find(linkTarget(ref) ?? ref)
  if (!e || e.kind !== 'calendar') return null
  return parseCalendar(e.data, e.name, e.id).calendar ?? null
}

/**
 * The story as the app's checks and views read it (packages/ui stores/story.ts), from a Book: the
 * open book, its World, its ledger and its declarations, so the CLI and Shiro Cloud have it too.
 * Every check runs: Shiro's and the ones the project declares.
 */
export async function loadStory(b: Book): Promise<LoadedStory> {
  const v = b.vault
  const declared = await readDeclarations(v.fs).catch(() => ({ types: [], checks: [] }))
  const types = b.story?.types?.length
    ? [...b.story.types]
    : [...factTypes([...declared.types]).types]
  const marks = markKinds(
    parseMarkKinds(v.series?.marks),
    parseMarkKinds((v.project as { marks?: unknown }).marks),
  )
  const w = b.world
  const relations = w ? await readRelationVocab(w).catch(() => undefined) : undefined
  const own = readTravel(v.project.travel)
  const data = buildStoryData({
    books: [{ vault: v, readings: await vaultReadings(v).catch(() => new Map()) }],
    entries: (w?.list() ?? []).map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      aliases: e.aliases,
      data: e.data,
    })),
    types,
    fieldKeys: fieldsOf(v).map((f) => f.key),
    marks,
    calendar: calendarOf(b),
    ...(relations ? { relations } : {}),
    maps: (w?.boards ?? [])
      .filter((x) => x.map)
      .map((x) => ({ id: x.id, name: x.name, map: x.map ?? null })),
    travel: Object.keys(own).length ? own : readTravel(v.series?.travel),
  })
  const file = (await readFindings(v.fs).catch(() => null))?.file ?? emptyFindings()
  const lang = langOf(v.project.language)
  const checks = [...BUILTIN_CHECKS, ...checksOf(declared, data).checks]
  const rules = runChecks(data, checks, { lang, prefs: file.checks, book: v.project.id })
  const ai = Object.values(file.results)
    .flatMap((r) => r.findings)
    .filter((f) => !isExempt(data, f.passages, checkArea({ id: f.check }), f.check))
  const seen = new Set<string>()
  const findings = [...rules, ...ai].filter((f) => !seen.has(f.id) && !!seen.add(f.id))
  return { data, findings, file, types, marks, lang }
}

// ---------------------------------------------------------------- what the agent may see

/** Entries the agent may see, by id. */
const visibleIds = (b: Book) => new Set(visibleEntries(b, { pages: true }).map((e) => e.id))

/** A scene the agent may know of: in this book, and not hidden from Shiro. */
const seen = (b: Book, scene: string | undefined) =>
  !!scene && !!b.vault.node(scene) && !isHidden(b, scene)

/** A value that names an entry kept from Shiro. */
function namesHidden(v: unknown, ok: Set<string>): boolean {
  if (Array.isArray(v)) return v.some((x) => namesHidden(x, ok))
  return typeof v === 'string' && v.startsWith('entry:') && !ok.has(v.slice(6))
}

/**
 * A fact as the agent may see it, or null: about an entry it may see, never read in a scene
 * hidden from it. A fact the writer kept from a hidden scene still holds, without where it came
 * from (docs/analysis 15). No quote is sent.
 */
function shown(b: Book, f: Fact, ok: Set<string>): Fact | null {
  if (f.subject !== 'reader' && !ok.has(f.subject)) return null
  if (namesHidden(f.value, ok)) return null
  const hiddenScene = (s: string | undefined) => !!s && !!b.vault.node(s) && isHidden(b, s)
  const from = hiddenScene(f.from) || hiddenScene(f.scene)
  if (from && f.state !== 'kept') return null
  const rest: Fact = { ...f }
  delete rest.quote
  if (!from) return rest
  delete rest.from
  delete rest.scene
  delete rest.until
  return rest
}

const sceneTitle = (b: Book, id: string | undefined) =>
  id && b.vault.node(id) ? `"${b.vault.node(id)!.title}"` : id ? id : ''

function factLine(b: Book, d: StoryData, f: Fact, who?: boolean): string {
  const l = lookups(d)
  const subject =
    f.subject === 'reader' ? 'the reader' : (l.entry.get(f.subject)?.name ?? f.subject)
  const where = f.from
    ? l.scene.has(f.from)
      ? `from ${sceneTitle(b, f.from)}`
      : `from ${f.from}`
    : ''
  const until = f.until ? `until ${l.scene.has(f.until) ? sceneTitle(b, f.until) : f.until}` : ''
  const bits = [
    f.stance && f.stance !== 'knows' ? f.stance : '',
    f.how ?? '',
    where,
    until,
    f.derived ? 'derived' : f.state === 'found' ? `found by ${f.by}` : 'kept',
  ].filter(Boolean)
  return `- ${who ? `${subject}: ` : ''}${f.type} = ${displayValue(d, f.value) || '(empty)'} (${bits.join(', ')})`
}

/** The facts of a list that hold as of a scene, in each type's order; one value for single types. */
function asOf(d: StoryData, list: Fact[], scene: string): Fact[] {
  const out: Fact[] = []
  const groups = new Map<string, Fact[]>()
  for (const f of list) {
    const k = `${f.subject}\u0000${f.type}`
    groups.set(k, [...(groups.get(k) ?? []), f])
  }
  for (const facts of groups.values()) {
    const t = factTypeOf(d.types, facts[0]!.type)
    const o = lookups(d).order(t.order)
    const here = o.rank(scene)
    if (here === null) continue
    const held = facts
      .map((f) => ({ f, r: f.from ? o.rank(f.from) : -Infinity }))
      .filter(({ f, r }) => {
        if (r === null || r > here) return false
        const u = f.until ? o.rank(f.until) : null
        return u === null || u > here
      })
      .sort((a, z) => (a.r ?? 0) - (z.r ?? 0))
    if (!held.length) continue
    out.push(...(t.many ? held.map((x) => x.f) : [held[held.length - 1]!.f]))
  }
  return out
}

/** A finding the agent may see: about entries it may see, in scenes it may see. */
function findingShown(b: Book, f: Finding, ok: Set<string>): boolean {
  if (f.passages.some((p) => b.vault.node(p.scene) && isHidden(b, p.scene))) return false
  return !(f.subjects ?? []).some((s) => !ok.has(s))
}

function findingLine(f: Finding, title: (id: string) => string): string {
  const where = f.passages
    .map((p) => `${title(p.scene)}${p.quote ? `: “${clip(p.quote)}”` : ''}`)
    .join('; ')
  return `- [${f.id}] ${f.severity}, ${f.check}: ${f.message}${where ? ` (${where})` : ''}`
}

// ---------------------------------------------------------------- the tool

const value = z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())])

const storySchema = z.object({
  action: z.enum(['facts', 'knowledge', 'findings', 'marks', 'record', 'dismiss', 'restore']),
  entry: z
    .string()
    .optional()
    .describe('facts: the entry, by name or alias. record: the entry the fact is about.'),
  type: z
    .string()
    .optional()
    .describe('facts: a fact type (age, allegiance, knows…) across entries. record: the fact.'),
  scene: z
    .string()
    .optional()
    .describe(
      'facts, knowledge: as of this scene. findings, marks: in this scene. record: the scene the fact comes from.',
    ),
  who: z
    .array(z.string())
    .optional()
    .describe('knowledge: only these holders, by name, or "reader".'),
  check: z.string().optional().describe("findings: one check's findings, by its id."),
  dismissed: z.boolean().optional().describe('findings: true lists the dismissed ones instead.'),
  finding: z.string().optional().describe('dismiss, restore: the finding id.'),
  value: value.optional().describe('record: the value, as of the scene. Entries as [[Name]].'),
  quote: z
    .string()
    .optional()
    .describe('record: the exact words of the scene the fact comes from.'),
  stance: z
    .enum(['knows', 'suspects', 'believes', 'pretends'])
    .optional()
    .describe('record, for knows: how the holder holds it.'),
})
type StoryInput = z.infer<typeof storySchema>

export const story = tool({
  name: 'story',
  description:
    "Story data (docs/analysis): facts, knowledge, check findings and marks. facts: an entry's facts, or one type's across entries, as of a scene when given. knowledge: who knows what as of a scene, or without one where each character and the reader first learn each secret. findings: what the checks found (one check or one scene), without the ones the writer dismissed. marks: passages marked as unreliable, a lie, a dream and so on. record: a fact from a scene, as Record a fact does in Write: a value of the entry from that scene on, or an observation kept with the scene. dismiss and restore a finding. Record, dismiss and restore wait for the writer in Manual. Facts are read from the text; never treat a found fact as the writer's decision.",
  schema: storySchema,
  async run(i, ctx) {
    const b = ctx.book
    if (i.action === 'record') return record(i, ctx)
    if (i.action === 'dismiss' || i.action === 'restore') return dismissal(i, ctx)
    const s = await loadStory(b)
    const d = s.data
    const visible = visibleIds(b)
    const scene = i.scene?.trim() ? findScene(b, i.scene) : undefined
    if (i.scene?.trim() && (!scene || scene.kind !== 'scene' || isHidden(b, scene.id)))
      return fail(`No scene "${i.scene}". Read the outline for ids.`)
    if (i.action === 'facts') return facts(i, b, d, visible, scene?.id)
    if (i.action === 'knowledge') return knowledge(i, b, d, s.lang, visible, scene?.id)
    if (i.action === 'findings') {
      const title = (id: string) => sceneTitle(b, id) || id
      const list = s.findings
        .filter((f) => (i.dismissed ? f.id in s.file.dismissed : !(f.id in s.file.dismissed)))
        .filter((f) => !i.check?.trim() || f.check === i.check.trim())
        .filter((f) => !scene || f.passages.some((p) => p.scene === scene.id))
        .filter((f) => findingShown(b, f, visible))
      const what = `${i.dismissed ? 'dismissed ' : ''}findings${i.check ? ` of ${i.check}` : ''}${scene ? ` in ${scene.title}` : ''}`
      if (!list.length) return ok(`No ${what}.`, `No ${what}`)
      return ok(list.map((f) => findingLine(f, title)).join('\n'), `Read ${list.length} ${what}`)
    }
    // marks
    const scenes = scene
      ? [scene.id]
      : lookups(d)
          .scenes.map((x) => x.id)
          .filter((id) => seen(b, id))
    const lines: string[] = []
    for (const id of scenes) {
      const list = marksIn(d.readings(id))
      if (!list.length) continue
      lines.push(`${sceneTitle(b, id)}:`)
      for (const m of list) {
        const k = d.marks.find((x) => x.id === m.kind)
        lines.push(
          `- ${k ? markName(k, s.lang) : m.kind}: “${clip(m.quote)}” (${m.state === 'kept' ? 'kept' : `found by ${m.by}`})${m.note ? ` ${m.note}` : ''}`,
        )
      }
    }
    const kinds = d.marks.map((k) => k.id).join(', ')
    return ok(
      `${lines.join('\n') || `No marks${scene ? ` in ${scene.title}` : ''}.`}\n\nMark kinds: ${kinds}.`,
      `Read the marks${scene ? ` in ${scene.title}` : ''}`,
    )
  },
})

function facts(
  i: StoryInput,
  b: Book,
  d: StoryData,
  visible: Set<string>,
  scene: string | undefined,
): ToolResult {
  const l = lookups(d)
  const e = i.entry?.trim() ? l.byName(i.entry) : null
  if (i.entry?.trim() && (!e || !visible.has(e.id))) return fail(`No entry "${i.entry}".`)
  const type = i.type?.trim().toLowerCase().replace(/\s+/g, '_')
  if (!e && !type)
    return fail(
      `Give an entry, a fact type, or both. Fact types: ${d.types.map((t) => t.id).join(', ')}.`,
    )
  let list = factsOf(d, type)
    .filter((f) => !e || f.subject === e.id)
    .map((f) => shown(b, f, visible))
    .filter((f): f is Fact => !!f)
  if (scene) list = asOf(d, list, scene)
  const what = `${e ? `${e.name}'s ` : ''}${type ? `${type} ` : ''}facts${scene ? ` as of ${sceneTitle(b, scene)}` : ''}`
  if (!list.length) return ok(`No ${what}.`, `No ${what}`)
  return ok(list.map((f) => factLine(b, d, f, !e)).join('\n'), `Read ${what}`)
}

function knowledge(
  i: StoryInput,
  b: Book,
  d: StoryData,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  visible: Set<string>,
  scene: string | undefined,
): ToolResult {
  const l = lookups(d)
  const subjects = i.who?.map((w) =>
    w.trim().toLowerCase() === 'reader' ? 'reader' : (l.byName(w)?.id ?? `?${w}`),
  )
  const missing = subjects?.find((x) => x.startsWith('?') || (x !== 'reader' && !visible.has(x)))
  if (missing) return fail(`No entry "${missing.replace(/^\?/, '')}".`)
  if (!scene) {
    const m = whoKnows(d, { book: b.vault.project.id, lang })
    const cols = m.columns.filter((c) => visible.has(c.id))
    const rows = m.rows.filter(
      (r) => (r.id === 'reader' || visible.has(r.id)) && (!subjects || subjects.includes(r.id)),
    )
    const lines: string[] = []
    for (const c of cols) {
      const who = rows.flatMap((r) => {
        const cell = m.cells[r.id]?.[c.id]
        if (!cell || isHidden(b, cell.scene)) return []
        return [
          `${r.label} in ${sceneTitle(b, cell.scene)}${cell.stance !== 'knows' ? ` (${cell.stance})` : ''}`,
        ]
      })
      const irony = m.irony[c.id]
      lines.push(
        `${c.label}${c.truth ? ` (truth: ${c.truth})` : ''}: ${who.join('; ') || 'nobody yet'}${irony === 'more' ? '. The reader learns it first.' : irony === 'less' ? '. The cast learns it before the reader.' : ''}`,
      )
    }
    return ok(
      lines.join('\n') ||
        'No secrets yet. Give a scene to read what each character knows as of it.',
      'Read who knows what',
    )
  }
  const k = knowledgeAt(d, scene, subjects ? { subjects } : {})
  const lines: string[] = []
  for (const [subject, list] of k) {
    if (subject !== 'reader' && !visible.has(subject)) continue
    const items = list.filter(
      (x) =>
        !namesHidden(x.value, visible) && !(x.from && isHidden(b, x.from) && x.state !== 'kept'),
    )
    if (!items.length) continue
    const name = subject === 'reader' ? 'The reader' : (l.entry.get(subject)?.name ?? subject)
    lines.push(
      `${name}: ${items
        .map((x) => {
          const where =
            x.from && !isHidden(b, x.from) ? `, learned in ${sceneTitle(b, x.from)}` : ''
          return `${displayValue(d, x.value)}${x.stance !== 'knows' ? ` (${x.stance})` : ''}${where}${x.state === 'found' ? ', found' : ''}`
        })
        .join('; ')}`,
    )
  }
  const at = sceneTitle(b, scene)
  return ok(
    lines.join('\n') || `Nobody knows anything yet as of ${at}.`,
    `Read who knows what as of ${at}`,
  )
}

// ---------------------------------------------------------------- writes

/**
 * Whether this call writes as the writer: they said yes to it (Manual's proposal applied). An
 * outside agent acting on its own (`trusted`) writes as itself.
 */
const asWriter = (ctx: ToolCtx, i: StoryInput) => !ctx.trusted && approved(ctx, 'story', i)

/** In Manual, the call waits for the writer; null: go ahead. */
function askInManual(ctx: ToolCtx, i: StoryInput, question: string): ToolResult | null {
  return ctx.mode === 'manual' && !asWriter(ctx, i) ? needConfirm(ctx, 'story', i, question) : null
}

/** An entry reference as front matter keeps it: `[[Name]]`. */
function frontMatter(b: Book, v: unknown): unknown {
  if (typeof v === 'string' && v.startsWith('entry:')) {
    const e = b.world?.get(v.slice(6))
    return e ? `[[${e.name}]]` : v
  }
  return Array.isArray(v) ? v.map((x) => frontMatter(b, x)) : v
}

/**
 * Record a fact (docs/analysis 7.4): a fact kept with the entry becomes a step from the scene on,
 * with the quote as its source, through the change set (a proposal in Manual); an observation
 * kept with the scene is a reading in the ledger, the writer's when they said yes to it, else
 * found by the agent and waiting for the writer's Keep.
 */
async function record(i: StoryInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const v = b.vault
  if (!b.world) return fail('This project has no World yet.')
  const n = i.scene?.trim() ? findScene(b, i.scene) : undefined
  if (!n || n.kind !== 'scene' || isHidden(b, n.id))
    return fail(`No scene "${i.scene ?? ''}". Give the scene the fact comes from.`)
  const e = visibleEntries(b, { pages: true }).find(
    (x) =>
      x.id === i.entry ||
      [x.name, ...x.aliases].some((a) => a.toLowerCase() === (i.entry ?? '').trim().toLowerCase()),
  )
  if (!e) return fail(`No entry "${i.entry ?? ''}".`)
  const key = (i.type ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  if (!key) return fail('Give the fact, such as allegiance, rank or knows.')
  if (i.value === undefined) return fail('Give the value.')
  const quote = i.quote?.trim()
  const text = v.bodyOf(n.id)
  if (quote && !quoteIn(text, quote)) return fail(`"${clip(quote)}" is not in ${n.title}.`)
  const s = await loadStory(b)
  const type = factTypeOf(s.types, key, e.kind)
  const shownValue = Array.isArray(i.value) ? i.value.join(', ') : String(i.value)
  const what = `${key} of ${e.name} is ${shownValue} from ${n.title}`
  if (type.keep === 'entry') {
    if (isEntryLocked(e)) return fail(`${e.name} is locked.`)
    const next = addStep(
      e.data[key],
      {
        value: frontMatter(b, i.value),
        from: n.id,
        ...(quote ? { source: quote } : {}),
        ...(i.stance && i.stance !== 'knows' ? { stance: i.stance } : {}),
      },
      { index: s.data.index },
      type,
    )
    if (needsSchema(next) && (v.project.schema ?? 1) < LEDGER_SCHEMA) {
      // The project's schema goes up with the first fact that changes from a scene.
      const wait = askInManual(ctx, i, `Record that ${what}?`)
      if (wait) return wait
      await v.raiseSchema(LEDGER_SCHEMA)
    }
    const r = await addOp(ctx, {
      kind: 'entry',
      entry: e.id,
      name: e.name,
      before: { data: { ...e.data }, body: e.body },
      after: { data: { ...e.data, [key]: next }, body: e.body },
    })
    if (r === 'refused' || r === 'stale') return fail(`Could not record that ${what}.`)
    const line = r === 'waiting' ? `Proposed: ${what}.` : `Recorded: ${what}.`
    return ok(line, line)
  }
  const wait = askInManual(ctx, i, `Record that ${what}?`)
  if (wait) return wait
  const writer = asWriter(ctx, i)
  const reading = {
    by: writer
      ? `writer:${b.hooks?.writer?.() ?? 'me'}`
      : ctx.changes.source === 'agent'
        ? 'mcp'
        : 'agent',
    subject: `entry:${e.id}`,
    key,
    value: i.value,
    ...(quote ? { quote, context: contextOf(text, quote) } : {}),
    ...(i.stance && i.stance !== 'knows' ? { stance: i.stance } : {}),
    state: writer ? 'kept' : 'found',
    when: new Date().toISOString(),
  } as Omit<Reading, 'id'>
  const added = await v.readings.add(n.id, [reading], writer ? 'writer' : 'shiro')
  if (!added.length) return ok(`Already recorded: ${what}.`, 'Nothing to change')
  b.hooks?.worldChanged?.()
  const line = writer
    ? `Recorded: ${what}.`
    : `Recorded: ${what}. It waits for the writer's Keep in World's Review.`
  return ok(line, `Recorded ${key} of ${e.name}`)
}

/** Dismiss or restore a finding (World › Checks), in `.shiro/findings.json`. */
async function dismissal(i: StoryInput, ctx: ToolCtx): Promise<ToolResult> {
  const b = ctx.book
  const id = i.finding?.trim()
  if (!id) return fail('Give the finding id (story findings lists them).')
  const s = await loadStory(b)
  const f = s.findings.find((x) => x.id === id)
  const known = !!f || id in s.file.dismissed
  if (!known || (f && !findingShown(b, f, visibleIds(b))))
    return fail(`No finding "${id}". List them with story findings.`)
  const dismissed = id in s.file.dismissed
  if (i.action === 'dismiss' && dismissed) return ok('Already dismissed.', 'Nothing to change')
  if (i.action === 'restore' && !dismissed) return ok('It is not dismissed.', 'Nothing to change')
  const about = f ? `“${clip(f.message)}”` : id
  const wait = askInManual(
    ctx,
    i,
    i.action === 'dismiss' ? `Dismiss the finding ${about}?` : `Bring back the finding ${about}?`,
  )
  if (wait) return wait
  const next = { ...s.file, dismissed: { ...s.file.dismissed } }
  if (i.action === 'dismiss')
    next.dismissed[id] = {
      by: asWriter(ctx, i)
        ? (b.hooks?.writer?.() ?? 'me')
        : ctx.changes.source === 'agent'
          ? ctx.changes.model
          : 'Shiro',
      when: new Date().toISOString(),
    }
  else delete next.dismissed[id]
  await writeFindings(b.vault.fs, next)
  b.vault.changes.emit({ files: [FINDINGS_FILE], origin: asWriter(ctx, i) ? 'writer' : 'shiro' })
  const line = i.action === 'dismiss' ? `Dismissed ${about}.` : `Brought back ${about}.`
  return ok(line, line)
}

export const STORY_TOOLS = [story] as const
