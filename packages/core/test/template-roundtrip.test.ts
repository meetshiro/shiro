import { beforeAll, describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  bookOf,
  bookTemplateFiles,
  builtinTemplates,
  editedTemplateFiles,
  EDITIONS_FILE,
  isBookTemplate,
  linkTarget,
  MemoryFs,
  mergeTemplateLanguages,
  notebookRoot,
  parseBookTemplate,
  parseFile,
  promptsIn,
  setupOf,
  structureBeatsOf,
  templateAsBook,
  templateStructures,
  World,
  type AvailableTemplate,
  type BinderNode,
  type BookTemplate,
  type TemplateKeep,
  type Vault,
} from '../src'
import { bookFrom, filesUnder, library, starter, words } from './fixtures/save-template'

// Save project as template, then a book from it, is the same set-up as the first book
// (docs/templates/README.md, “Save project as template” and “Rules”), for every one of Shiro's book
// templates in both languages, with answers of the writer's; and Edit template, saved with no
// change, gives the template's files back (4.10). Each aspect is one test: a mismatch is `it.fails`
// with its cause.

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

/** Every TemplateKeep option on: the strictest Save project as template there is. */
const KEEP_ALL: Required<TemplateKeep> = {
  binder: true,
  extensions: true,
  labels: true,
  compile: true,
  styles: true,
  structures: true,
  synopses: true,
  cast: true,
  pov: true,
  setup: true,
  templates: true,
  fields: true,
  kinds: true,
  keywords: true,
  plotlines: true,
  names: true,
  details: true,
  goals: true,
  sceneMeta: true,
}

/** Names no template's own words hold, so a name in a title is the cast's. */
const NAMES = ['Zelphine', 'Quarrick', 'Ondaline', 'Varrow', 'Mirelle', 'Tobiah', 'Esk', 'Brannoc']

/**
 * Answers of the writer's: a name for every name, a line for every text, two tropes, and for
 * every choice the last that is not its default, so the answers shape the book.
 */
function answersFor(t: BookTemplate): Record<string, string> {
  const out: Record<string, string> = {}
  let n = 0
  for (const q of t.ask) {
    if (q.type === 'name') out[q.id] = NAMES[n++ % NAMES.length]!
    else if (q.type === 'text') out[q.id] = `The writer’s answer to ${q.id}.`
    else if (q.type === 'tropes')
      out[q.id] = q.choices
        .slice(0, 2)
        .map((c) => c.id)
        .join(',')
    else {
      const other = q.choices.filter((c) => c.id !== q.default)
      const pick = other[other.length - 1] ?? q.choices[0]
      if (pick) out[q.id] = pick.id
    }
  }
  return out
}

/** A scene's own keys; any other is a field value it was set up with. */
const SCENE_KEYS = [
  'id',
  'type',
  'status',
  'synopsis',
  'brief',
  'pov',
  'plotlines',
  'structure_beat',
  'slot',
  'label',
  'keywords',
  'target',
  'scene_structure',
]

const without = (o: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)))

/** What a book is set up with, item by item and in project.json: what the round trip compares. */
async function snapshot(v: Vault) {
  const p = v.project
  const world = await World.open(v.fs, notebookRoot(p))
  const slotOf = new Map(world.list().map((e) => [e.name, e.data.slot]))
  const bySlot = (x: unknown) => {
    const name = linkTarget(x)
    return name ? (slotOf.get(name) ?? `name:${name}`) : undefined
  }
  const scenes: Record<string, unknown>[] = []
  const folders: Record<string, unknown>[] = []
  const walk = (n: BinderNode, at: string[]) => {
    for (const c of n.children) {
      const m = c.meta as Record<string, unknown>
      if (c.kind === 'folder') {
        folders.push({ at, title: c.title, meta: without(m, 'id', 'type') })
        walk(c, [...at, c.title])
      } else if (c.kind === 'scene')
        scenes.push({
          at,
          title: c.title,
          slot: m.slot,
          beat: structureBeatsOf(c),
          pov: bySlot(m.pov),
          label: m.label,
          status: m.status,
          keywords: m.keywords,
          plotlines: m.plotlines,
          target: m.target,
          sceneStructure: m.scene_structure,
          values: without(m, ...SCENE_KEYS),
          brief: m.brief,
          synopsis: m.synopsis,
          prompts: promptsIn(v.bodyOf(c.id)),
        })
    }
  }
  walk(v.manuscript, [])
  const notes: Record<string, unknown>[] = []
  const walkNotes = (n: BinderNode, at: string[]) => {
    for (const c of n.children) {
      notes.push({
        at,
        title: c.title,
        kind: c.kind,
        slot: c.meta.slot,
        template: c.meta.template,
        ...(c.kind === 'folder' ? {} : { body: v.bodyOf(c.id) }),
      })
      if (c.kind === 'folder') walkNotes(c, [...at, c.title])
    }
  }
  walkNotes(v.notes, [])
  const process = p.process as
    { id?: string; steps?: unknown; notes?: Record<string, string> } | undefined
  return {
    scenes,
    folders,
    notes,
    entries: world
      .list()
      .map((e): Record<string, unknown> => ({
        name: e.name,
        kind: e.kind,
        ...without(e.data, 'id', 'created'),
      }))
      .sort((a, b) => `${a.slot ?? ''}${a.name}`.localeCompare(`${b.slot ?? ''}${b.name}`)),
    templates: await filesUnder(v, 'Templates'),
    book: bookOf(p),
    structures: { book: p.structure, scene: p.scene_structure },
    fields: p.fields,
    keywords: p.keywords,
    plotlines: p.plotlines,
    labels: { labels: p.labels, statuses: p.statuses },
    defaults: p.template_defaults,
    setup: setupOf(p),
    extensions: p.extensions,
    goals: p.goals,
    names: p.names,
    details: p.details,
    kinds: await filesUnder(v, '.shiro/kinds'),
    publish: {
      editions: (await v.fs.exists(EDITIONS_FILE)) ? await v.fs.read(EDITIONS_FILE) : null,
      styles: await filesUnder(v, '.shiro/styles'),
      compile: await filesUnder(v, '.shiro/compile'),
    },
    cast: { cast: p.cast, turns: p.pov_turns },
    process: process
      ? {
          id: process.id,
          steps: process.steps,
          notes: Object.fromEntries(
            Object.entries(process.notes ?? {}).map(([k, id]) => [k, v.node(id)?.title]),
          ),
        }
      : null,
  }
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>

interface RoundTrip {
  /** The saved template's files, and what reading them says. */
  saved: Record<string, string>
  problems: string[]
  s: BookTemplate | null
  a: Snapshot
  b: Snapshot | null
}

/** Book A from `t` with answers; S saved from it with everything; book B from S, same answers. */
async function roundTrip(t: BookTemplate, lang: Lang): Promise<RoundTrip> {
  const answers = answersFor(t)
  const a = await bookFrom(t, answers, lang)
  const { files } = await bookTemplateFiles(a, { id: 'saved', name: 'Saved' }, KEEP_ALL, words, t)
  const r = parseBookTemplate(files, 'saved', lang)
  const s = r.template ?? null
  // The same answers, where S asks the question.
  const asked = Object.fromEntries(
    (s?.ask ?? []).flatMap((q) => (q.id in answers ? [[q.id, answers[q.id]!]] : [])),
  )
  const b = s ? await bookFrom(s, asked, lang) : null
  return {
    saved: files,
    problems: r.problems,
    s,
    a: await snapshot(a),
    b: b ? await snapshot(b) : null,
  }
}

/** Edit template: `t` opened as a book in `lang`, saved with no change, over `before`. */
async function editedNoChange(t: BookTemplate, before: Record<string, string>, lang: Lang) {
  const v = await templateAsBook(new MemoryFs(), {
    template: t,
    language: lang,
    ...templateStructures(t, lang),
    starter,
    available: library(lang),
  })
  const { files } = await editedTemplateFiles(v, t, words)
  return mergeTemplateLanguages(before, files, lang, { madeFrom: true })
}

/** A template file as it reads: front matter and body, or YAML; formatting aside. */
const content = (path: string, text: string | undefined) => {
  if (text === undefined) return undefined
  if (!path.endsWith('.md')) return parseYaml(text) as unknown
  const { data, body } = parseFile(text)
  return { data, body }
}
const pick = (files: Record<string, string>, paths: string[]) =>
  Object.fromEntries(paths.map((p) => [p, files[p]]))

// ---------------------------------------------------------------- what is known to differ

const ALL: Record<Lang, BookTemplate[]> = {
  en: builtinTemplates('en').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
  fr: builtinTemplates('fr').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
  de: builtinTemplates('de').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
  es: builtinTemplates('es').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
  hi: builtinTemplates('hi').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
  ja: builtinTemplates('ja').filter((x): x is AvailableTemplate<BookTemplate> => isBookTemplate(x)),
}
/** Every template, in each language: `<lang>:<id>`. */
const EVERY = (['en', 'fr'] as const).flatMap((l) => ALL[l].map((t) => `${l}:${t.id}`))

/** Template ids, the same in both languages: `<lang>:<id>` for each. */
const both = (ids: string) =>
  ids
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((id) => [`en:${id}`, `fr:${id}`])
const SCRIPTS = 'feature-film full-length-play half-hour one-act-play snowflake-planning tv-hour'

/**
 * The templates each aspect differs for: their test is `it.fails`, with its cause beside it.
 */
const FAILS: Record<string, string[]> = {
  // A template that starts on its structure and keeps its binder starts the next book on that
  // binder (`start: chapters`): the same book, its start written differently. On beat cards it
  // stays on them (fixed, docs/templates/README.md, “Save project as template”).
  'S starts its books as the template does (start)': both('how-to-book short-stories thesis'),
  // Undecided (docs/templates/README.md, “Later”): Keep the pov adds a points-of-view question
  // to a template that asked none (apply.ts:3482).
  'S asks the template’s questions, and no more': both(SCRIPTS),
  'B has A’s setup': both(SCRIPTS),
  // Fixed (docs/templates/README.md, “Save project as template”): briefs, prompts, values and scene
  // templates come back.

  // Edit template on Shiro's own, as if it were the writer's.
  // The library's templates it names are carried as its own files.
  'the template’s own: no file is added': EVERY.filter((k) => !k.endsWith(':short-stories')),
  // template.md and the other files are written again: comments, quoting and flow style go.
  'the template’s own: each file is byte for byte the same': EVERY,
  // A template that leaves the format to the writer is saved with the book's.
  'the template’s own: its format reads the same, both languages': EVERY,
  // The genre's properties, and an entry template's, become the template's own fields.
  'the template’s own: its fields reads the same, both languages': both(
    'cozy-mystery mystery snowflake-planning young-adult',
  ),
  // The genre's plotlines become the template's lanes.
  'the template’s own: its lanes reads the same, both languages': both(
    'feature-film half-hour novel young-adult',
  ),
  // The default answer's chapter default becomes the template's.
  'the template’s own: its defaults reads the same, both languages': both('romance romantasy'),

  // Edit template on one Save project as template made.
  // template.md written again (edit.ts:136): `extensions: [ a, b ]` for `[a, b]`.
  'a saved one: byte for byte the same': EVERY,
  // A beat's derived slot is written, a point of view that is now the chapter's turn dropped
  // (sceneKeys, apply.ts:3609), and the default answer's templates kept as the template's.
  'a saved one: the same files, saying the same': both('romance romantasy'),
}

/**
 * Where an aspect differs by design (docs/templates/README.md, “Rules”): Edit template is never
 * offered on Shiro's own templates, which leave their format, fields and lanes to the genre and
 * name the library's templates; and a saved file is written again in Shiro's own style. These are
 * skipped where they differ, never fixed.
 */
const BY_DESIGN = new Set([
  'the template’s own: no file is added',
  'the template’s own: each file is byte for byte the same',
  'the template’s own: its format reads the same, both languages',
  'the template’s own: its fields reads the same, both languages',
  'the template’s own: its lanes reads the same, both languages',
  'a saved one: byte for byte the same',
])

/** One aspect's test: `it.fails` where it is known to differ, skipped where by design. */
const aspect = (key: string, name: string, test: () => void | Promise<void>) =>
  (FAILS[name]?.includes(key) ? (BY_DESIGN.has(name) ? it.skip : it.fails) : it)(name, test)

const SAME_IN_B = [
  'folders',
  'notes',
  'entries',
  'templates',
  'book',
  'structures',
  'fields',
  'keywords',
  'plotlines',
  'labels',
  'defaults',
  'setup',
  'extensions',
  'goals',
  'names',
  'details',
  'kinds',
  'publish',
  'cast',
  'process',
] as const
const SCENE_ASPECTS = [
  'slot',
  'beat',
  'pov',
  'label',
  'status',
  'keywords',
  'plotlines',
  'target',
  'sceneStructure',
  'values',
  'brief',
  'synopsis',
  'prompts',
] as const

describe('Save project as template, then a book from it: the same set-up (4.5)', () => {
  it('runs for every book template, 25 in each language', () => {
    expect([ALL.en.length, ALL.fr.length]).toEqual([25, 25])
    expect(ALL.fr.map((t) => t.id)).toEqual(ALL.en.map((t) => t.id))
  })

  for (const lang of ['en', 'fr'] as const)
    for (const t of ALL[lang]) {
      const key = `${lang}:${t.id}`
      describe(key, () => {
        let r: RoundTrip
        beforeAll(async () => {
          r = await roundTrip(t, lang)
        })

        it('the saved template reads with no problem, and makes a book', () => {
          expect({ problems: r.problems, made: !!r.b }).toEqual({ problems: [], made: true })
        })

        // The setup screen: what the saved template asks, and how its books start.
        aspect(key, 'S keeps the setup’s steps', () => {
          expect(r.s?.steps).toEqual(t.steps)
        })
        aspect(key, 'S asks the template’s questions, and no more', () => {
          expect(r.s?.ask).toEqual(t.ask)
        })
        aspect(key, 'S starts its books as the template does (start)', () => {
          expect(r.s?.start).toBe(t.start)
        })
        aspect(key, 'S keeps the beat cards', () => {
          expect(r.s?.beats).toEqual(t.beats)
        })
        aspect(key, 'S’s subtemplates are the template’s, an answer’s staying the answer’s', () => {
          const sorted = (x: BookTemplate['subtemplates'] | undefined) =>
            Object.fromEntries(Object.entries(x ?? {}).map(([k, ids]) => [k, [...ids].sort()]))
          expect(sorted(r.s?.subtemplates)).toEqual(sorted(t.subtemplates))
        })

        // Item by item.
        aspect(key, 'B has the same scenes, where A has them', () => {
          expect(r.b?.scenes.map((s) => [s.at, s.title])).toEqual(
            r.a.scenes.map((s) => [s.at, s.title]),
          )
        })
        for (const k of SCENE_ASPECTS)
          aspect(key, `each scene keeps its ${k}`, () => {
            expect(r.b?.scenes.map((s) => [s.title, s[k]])).toEqual(
              r.a.scenes.map((s) => [s.title, s[k]]),
            )
          })
        for (const k of SAME_IN_B)
          aspect(key, `B has A’s ${k}`, () => {
            expect(r.b?.[k]).toEqual(r.a[k])
          })
      })
    }
})

/** What a book template reads as, key by key: what Edit template must give back. */
const READ_KEYS = [
  'name',
  'description',
  'genre',
  'fiction',
  'shape',
  'format',
  'audience',
  'structure',
  'sceneStructure',
  'target',
  'start',
  'ask',
  'steps',
  'beats',
  'lanes',
  'fields',
  'details',
  'keywords',
  'names',
  'goals',
  'process',
  'extensions',
  'binder',
  'labels',
  'statuses',
  'compile',
  'editions',
  'styles',
  'subtemplates',
  'defaults',
  'kinds',
] as const
/** A key as it reads, order aside where order means nothing (lists of ids). */
function readAs(t: BookTemplate | null, k: (typeof READ_KEYS)[number]): unknown {
  const x = t?.[k]
  if (k === 'extensions' && Array.isArray(x)) return [...x].sort()
  if (k === 'subtemplates' && x)
    return Object.fromEntries(
      Object.entries(x).map(([l, ids]) => [l, [...(ids as string[])].sort()]),
    )
  return x
}

describe('Edit template as a book, then Save template with no change (4.10)', () => {
  for (const lang of ['en', 'fr'] as const)
    for (const t of ALL[lang]) {
      const key = `${lang}:${t.id}`
      describe(key, () => {
        let mine: { before: Record<string, string>; out: Record<string, string> }
        /** Both, read in each language, before and after. */
        let reads: Record<'before' | 'out', Record<Lang, BookTemplate | null>>
        let saved: { before: Record<string, string>; out: Record<string, string> }
        beforeAll(async () => {
          // The template as Shiro has it, in both languages, as if it were the writer's.
          mine = { before: t.files, out: await editedNoChange(t, t.files, lang) }
          const read = (files: Record<string, string>) => ({
            en: parseBookTemplate(files, t.id, 'en', library('en')).template,
            fr: parseBookTemplate(files, t.id, 'fr', library('fr')).template,
            de: parseBookTemplate(files, t.id, 'de', library('de')).template,
            es: parseBookTemplate(files, t.id, 'es', library('es')).template,
            hi: parseBookTemplate(files, t.id, 'hi', library('hi')).template,
            ja: parseBookTemplate(files, t.id, 'ja', library('ja')).template,
          })
          reads = { before: read(mine.before), out: read(mine.out) }
          // The template Save project as template made (one language), the writer's own.
          const { saved: files, s } = await roundTrip(t, lang)
          saved = { before: files, out: s ? await editedNoChange(s, files, lang) : {} }
        })

        aspect(key, 'the template’s own: no file is dropped', () => {
          expect(Object.keys(mine.before).filter((p) => !(p in mine.out))).toEqual([])
        })
        aspect(key, 'the template’s own: no file is added', () => {
          expect(Object.keys(mine.out).filter((p) => !(p in mine.before))).toEqual([])
        })
        aspect(key, 'the template’s own: each file is byte for byte the same', () => {
          expect(pick(mine.out, Object.keys(mine.before))).toEqual(mine.before)
        })
        for (const k of READ_KEYS)
          aspect(key, `the template’s own: its ${k} reads the same, both languages`, () => {
            expect([readAs(reads.out.en, k), readAs(reads.out.fr, k)]).toEqual([
              readAs(reads.before.en, k),
              readAs(reads.before.fr, k),
            ])
          })
        aspect(key, 'a saved one: the same files, saying the same', () => {
          const paths = [...new Set([...Object.keys(saved.before), ...Object.keys(saved.out)])]
          expect(paths.map((p) => [p, content(p, saved.out[p])])).toEqual(
            paths.map((p) => [p, content(p, saved.before[p])]),
          )
        })
        aspect(key, 'a saved one: byte for byte the same', () => {
          expect(saved.out).toEqual(saved.before)
        })
      })
    }
})
