import { langOf } from '../src/language'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  addFromTemplate,
  beatCards,
  builtinTemplates,
  createChapterFromTemplate,
  MemoryFs,
  notebookRoot,
  parseFile,
  readOwnTemplates,
  removeOwnTemplate,
  templateBook,
  templateStructures,
  Vault,
  World,
  type BookTemplate,
  type ChapterTemplate,
  type ItemTemplate,
  type OutlineCard,
  type TemplateAdditions,
} from '../src'

// Five invariants of the book templates, over every one of Shiro's (docs/templates/README.md,
// “Rules”): a book made from a template is the blank book plus Add from a template (fix 6); Set up
// again and Add from a template are idempotent; they only add (4.9: "Nothing is ever removed or
// rewritten"); no `{{` is left outside `Templates/`; and what Set up again does with an item the
// writer trashed. Each `it.fails` names its defect, and passes once it is fixed.

type Lang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
type SetName = 'defaults' | 'filled'
type Answers = Record<string, string>
type N = { kind: string; title: string; meta: Record<string, unknown>; children: N[]; id: string }

const LANGS = ['en', 'fr'] as const
const SETS = ['defaults', 'filled'] as const
const starter = { chapter: 'Chapter 1', scene: 'Scene 1' }
const NAMES = ['Ada', 'Bram', 'Cleo', 'Dov', 'Esme', 'Finn', 'Gus', 'Hana', 'Ivo', 'Juno']

const books = (lang: Lang) =>
  (builtinTemplates(lang).filter((t) => t.kind === 'book') as BookTemplate[]).sort((a, b) =>
    a.id.localeCompare(b.id),
  )
const library = (lang: Lang) =>
  builtinTemplates(lang).filter((t) => t.kind !== 'book') as ItemTemplate[]
const IDS = books('en').map((t) => t.id)
const template = (id: string, lang: Lang) => books(lang).find((t) => t.id === id)!

/**
 * The second answer set: every name and text question answered, every choice off its default,
 * and three tropes (by sorted id, so English and French pick the same).
 */
function filled(t: BookTemplate): Answers {
  const a: Answers = {}
  let n = 0
  for (const q of t.ask) {
    if (q.type === 'name') a[q.id] = NAMES[n++ % NAMES.length]!
    else if (q.type === 'text') a[q.id] = `Answer to ${q.id}.`
    else if (q.type === 'tropes')
      a[q.id] = q.choices
        .map((c) => c.id)
        .sort()
        .slice(0, 3)
        .join(',')
    else {
      const c = q.choices.find((x) => x.id !== q.default)
      if (c) a[q.id] = c.id
    }
  }
  return a
}
const answersOf = (t: BookTemplate, set: SetName): Answers => (set === 'filled' ? filled(t) : {})

/** A book made from the template, as the title page makes one (`Vault.create` with `setup`). */
async function made(t: BookTemplate, lang: Lang, answers: Answers) {
  return Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: templateBook(t),
    language: lang,
    start: true,
    starter,
    setup: { answers, ...(t.genre ? {} : { template: t.id }) },
  })
}
/**
 * A book of the same genre with a line of the writer's in it: Add from a template adds to it.
 * On an empty book, Add from a template makes the book from the template, as creation does
 * (docs/templates/README.md, “Add from a template”), which `emptyBook` checks.
 */
async function blank(t: BookTemplate, lang: Lang) {
  const v = await emptyBook(t, lang)
  const first = v.scenes()[0]!
  await v.saveScene(first.id, 'The tide was out when she came back.\n')
  return v
}
/** A blank book of the same genre, nothing written in it. */
async function emptyBook(t: BookTemplate, lang: Lang) {
  return Vault.create(new MemoryFs(), {
    title: 'Low Water',
    book: templateBook(t),
    language: lang,
    start: true,
    starter,
  })
}
/** Add from a template, or Set up again, as Settings › Book does: structures, library, World. */
async function add(v: Vault, t: BookTemplate, answers: Answers): Promise<TemplateAdditions> {
  const lang: Lang = langOf(v.project.language)
  const { book, scene } = templateStructures(t, lang)
  const world = await World.open(v.fs, notebookRoot(v.project))
  return addFromTemplate(v, { template: t, answers, book, scene, available: library(lang), world })
}

const allScenes = (n: N[]): N[] =>
  n.flatMap((c) => (c.kind === 'scene' ? [c] : allScenes(c.children)))
const allNotes = (n: N[]): N[] =>
  n.flatMap((c) => (c.kind === 'folder' ? allNotes(c.children) : [c]))
const strip = (m: Record<string, unknown>) => {
  const rest = { ...m }
  delete rest.id
  delete rest.created
  return rest
}
const files = (v: Vault) => (v.fs as MemoryFs).files
const VOLATILE = /^\.shiro\/(cache|history|stats)\/|^\.trash\//

interface Snap {
  manuscript: string[]
  notes: Record<string, { kind: string; meta: Record<string, unknown>; body: string }>
  entries: Record<string, unknown>
  /** Every file but the binder's, World's, project.json and caches: `Templates/`, `.shiro/`. */
  other: Record<string, string>
  project: Record<string, unknown>
}
async function snap(v: Vault): Promise<Snap> {
  const notes: Snap['notes'] = {}
  const walk = async (ns: N[], pre: string) => {
    for (const n of ns) {
      notes[`${pre}${n.title}`] = {
        kind: n.kind,
        meta: strip(n.meta),
        body: n.kind === 'folder' ? '' : (await v.readScene(n.id)).body,
      }
      await walk(n.children, `${pre}${n.title}/`)
    }
  }
  await walk(v.notes.children as never, '')
  const world = await World.open(v.fs, notebookRoot(v.project))
  const entries: Snap['entries'] = {}
  for (const e of world.list())
    entries[`${e.folder}/${e.name}`] = {
      kind: e.kind,
      data: strip(e.data),
      body: e.body,
      relations: e.relations,
    }
  const other: Snap['other'] = {}
  for (const [p, f] of files(v))
    if (!/^(Manuscript|Notes|World|Research)\//.test(p) && p !== '.shiro/project.json')
      if (!VOLATILE.test(p))
        // A page's id (pages.ts) is its own in each book, as a scene's is.
        other[p] = /^(Front|Back) matter\//.test(p) ? f.text.replace(/^id: .*\n/m, '') : f.text
  const project = { ...v.project } as Record<string, unknown>
  delete project.id
  delete project.createdAt
  const manuscript = allScenes(v.manuscript.children as never).map((s) => s.title)
  return { manuscript, notes, entries, other, project }
}

/** The keys whose values differ between two records, with the ones only one has. */
function differs(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  )
}

interface Case {
  key: string
  id: string
  lang: Lang
  set: SetName
}
const CASES: Case[] = LANGS.flatMap((lang) =>
  IDS.flatMap((id) => SETS.map((set) => ({ key: `${id} ${lang} ${set}`, id, lang, set }))),
)
const tOf = (c: Case) => template(c.id, c.lang)
const aOf = (c: Case) => answersOf(tOf(c), c.set)

/** `it.fails` where the defect is known, `it` elsewhere. */
const check = (known: boolean) => (known ? it.fails : it)

// ---------------------------------------------------------------------------------------------
// 0. One path, by construction: an empty book with a template added is made from it
// (docs/templates/README.md, “Add from a template”), its binder, notes, World, files and settings
// the same.

describe('0. an empty book plus Add from a template is the book made from it', () => {
  const pairs = new Map<string, { made: Snap; added: Snap }>()
  beforeAll(async () => {
    for (const c of CASES) {
      const t = tOf(c)
      const e = await emptyBook(t, c.lang)
      await add(e, t, aOf(c))
      pairs.set(c.key, { made: await snap(await made(t, c.lang, aOf(c))), added: await snap(e) })
    }
  }, 120_000)
  for (const c of CASES)
    it(`${c.key}: the same binder, notes, World, files and settings`, () => {
      const { made, added } = pairs.get(c.key)!
      expect(added.manuscript).toEqual(made.manuscript)
      expect(differs(added.notes, made.notes)).toEqual([])
      expect(differs(added.entries, made.entries)).toEqual([])
      expect(differs(added.other, made.other)).toEqual([])
      // The process's step notes have ids of their own in each book, and it starts at the clock.
      const steps = (p: Record<string, unknown>) => {
        const process = p.process as
          { notes?: Record<string, string>; started?: string } | undefined
        if (!process) return p
        const { started: _started, ...rest } = process
        void _started
        return { ...p, process: { ...rest, notes: Object.keys(process.notes ?? {}) } }
      }
      expect(differs(steps(added.project), steps(made.project))).toEqual([])
    })
})

// ---------------------------------------------------------------------------------------------
// 1. One path: made from the template = blank book of its genre + Add from a template.

describe('1. a book made from a template is a blank book plus Add from a template', () => {
  const pairs = new Map<string, { made: Snap; added: Snap; additions: TemplateAdditions }>()
  beforeAll(async () => {
    for (const c of CASES) {
      const t = tOf(c)
      const b = await blank(t, c.lang)
      const additions = await add(b, t, aOf(c))
      pairs.set(c.key, {
        made: await snap(await made(t, c.lang, aOf(c))),
        added: await snap(b),
        additions,
      })
    }
  }, 60_000)
  const get = (c: Case) => pairs.get(c.key)!

  // Fixed (docs/templates/README.md, “Add from a template”): notes, their answers, the process, the
  // turns of point of view and Publish's edition are made the same way by creation and by Add from
  // a template.

  for (const c of CASES) {
    describe(c.key, () => {
      // A book with the writer's text: its chapters and text are never touched.
      it('Add from a template leaves the book’s binder as it was', () => {
        expect(get(c).added.manuscript).toEqual([starter.scene])
      })

      // Defect (process): the process's step notes are missing after Add from a template.
      it('the same notes, by title, with the same slot and template', () => {
        const { made, added } = get(c)
        const meta = (s: Snap) =>
          Object.fromEntries(Object.entries(s.notes).map(([k, n]) => [k, [n.kind, n.meta]]))
        expect(meta(added)).toEqual(meta(made))
      })

      // Defect (note text): an answer `into: note.x` stays a prompt in the note Add makes.
      it('the same text in each note both have', () => {
        const { made, added } = get(c)
        const both = Object.keys(made.notes).filter((k) => k in added.notes)
        expect(both.filter((k) => made.notes[k]!.body !== added.notes[k]!.body)).toEqual([])
      })

      it('the same World entries: names, kinds, fields, templates, slots, relations', () => {
        expect(get(c).added.entries).toEqual(get(c).made.entries)
      })

      it('the same files in Templates/ and .shiro/ (structures, kinds, compile, styles)', () => {
        expect(get(c).added.other).toEqual(get(c).made.other)
      })

      it('the same labels, keywords, names, details, goals, cast, structures and copies', () => {
        const { made, added } = get(c)
        const keys = [
          'labels',
          'keywords',
          'names',
          'details',
          'goals',
          'cast',
          'structure',
          'scene_structure',
          'template_copies',
          'format',
          'genre',
          'fiction',
          'shape',
          'audience',
        ]
        expect(differs(made.project, added.project).filter((k) => keys.includes(k))).toEqual([])
      })

      // By design, fix 6 (docs/templates/README.md, “Add from a template”): lanes, statuses and
      // extensions join the book's own.
      it('its lanes, statuses and extensions join the book’s own', () => {
        const { made, added } = get(c)
        const names = (x: unknown) =>
          ((x as { name: string }[] | undefined) ?? []).map((l) => l.name)
        for (const n of names(made.project.plotlines))
          expect(names(added.project.plotlines)).toContain(n)
        for (const s of (made.project.statuses as string[] | undefined) ?? [])
          expect(added.project.statuses).toContain(s)
        expect([...((added.project.extensions as string[]) ?? [])].sort()).toEqual(
          [...((made.project.extensions as string[]) ?? [])].sort(),
        )
      })

      // By design: a scene template's `field_defs` come with the first scene made from it (3.5),
      // and only a made book has scenes from the template.
      it('the same properties, but those a scene template brings with its first scene', () => {
        const { made, added } = get(c)
        const keys = (x: unknown) => ((x as { key: string }[] | undefined) ?? []).map((f) => f.key)
        const scenes = tOf(c).templates.flatMap((x) =>
          x.kind === 'scene' ? (x.meta?.fieldDefs ?? []).map((f) => f.key) : [],
        )
        expect(keys(made.project.fields)).toEqual(
          expect.arrayContaining(keys(added.project.fields)),
        )
        for (const k of keys(made.project.fields))
          if (!keys(added.project.fields).includes(k)) expect(scenes).toContain(k)
      })

      // By design (TemplateAdditions.defaults, 3.8): offered, not saved.
      it('the defaults are offered, not saved', () => {
        const { made, added, additions } = get(c)
        expect(added.project.template_defaults).toBeUndefined()
        expect(additions.defaults).toEqual(made.project.template_defaults ?? {})
      })

      // Undecided (docs/templates/README.md, “Later”): Add from a template never records
      // `template` (nor `setup`), so the book gets no Set up again and no What's new (apply.ts:1461,
      // set only at apply.ts:800). Skipped until decided.
      it.skip('the template it came from, and its setup, are recorded', () => {
        const { made, added } = get(c)
        expect(added.project.template).toBe(made.project.template)
        expect(added.project.setup).toEqual(made.project.setup)
      })

      // Defect (pov turns): `pov_turns` (fix 1) is saved at creation only (apply.ts:859).
      it('the turns of point of view', () => {
        expect(get(c).added.project.pov_turns).toEqual(get(c).made.project.pov_turns)
      })

      // Defect (publish): the first edition is Publish's only at creation (apply.ts:813-814).
      it('Publish opens on the template’s first edition', () => {
        expect(get(c).added.project.publish).toEqual(get(c).made.project.publish)
      })

      // Defect (process): see the notes above.
      it('the process it follows is started', () => {
        // Its step notes have ids of their own in each book, and it starts at the clock.
        const shape = (p: unknown) => {
          const x = p as
            { id?: string; steps?: unknown; notes?: Record<string, string> } | undefined
          return x ? { id: x.id, steps: x.steps, notes: Object.keys(x.notes ?? {}) } : undefined
        }
        expect(shape(get(c).added.project.process)).toEqual(shape(get(c).made.project.process))
      })

      it('no other key of project.json differs', () => {
        const told = [
          ...['labels', 'keywords', 'names', 'details', 'goals', 'cast', 'structure'],
          ...['scene_structure', 'template_copies', 'plotlines', 'statuses', 'extensions'],
          ...['fields', 'template_defaults', 'template', 'setup', 'pov_turns', 'publish'],
          'process',
        ]
        const { made, added } = get(c)
        expect(differs(made.project, added.project).filter((k) => !told.includes(k))).toEqual([])
      })
    })
  }
})

// ---------------------------------------------------------------------------------------------
// 2. Idempotence.

/** The files that changed, appeared or went between two states of a vault. */
function changed(before: Map<string, string>, v: Vault): string[] {
  const now = new Map([...files(v)].filter(([p]) => !VOLATILE.test(p)).map(([p, f]) => [p, f.text]))
  return [...new Set([...before.keys(), ...now.keys()])].filter((p) => before.get(p) !== now.get(p))
}
const state = (v: Vault) =>
  new Map([...files(v)].filter(([p]) => !VOLATILE.test(p)).map(([p, f]) => [p, f.text]))

/** A beat card's scene, and what it was before it was trashed. */
interface Trashed {
  card: string
  /** The title of the card's scene. */
  title: string
  sequence: boolean
  /** The scenes Set up again made, by title. */
  added: string[]
  /** Those of them that are still in the book under the same title. */
  doubled: string[]
  /** The keys of the card's scene that differ from the one trashed (title, body, meta). */
  differs: string[]
}

describe('2. Add from a template and Set up again are idempotent', () => {
  const again = new Map<string, { setup: string[]; add: string[] }>()
  const trashed = new Map<string, Trashed[]>()
  const chapters = new Map<string, { id: string; notes: number[] }[]>()
  beforeAll(async () => {
    for (const c of CASES) {
      const t = tOf(c)
      const a = aOf(c)
      const m = await made(t, c.lang, a)
      const before = state(m)
      await add(m, t, a)
      const b = await blank(t, c.lang)
      await add(b, t, a)
      const once = state(b)
      await add(b, t, a)
      again.set(c.key, { setup: changed(before, m), add: changed(once, b) })

      if (t.start === 'beats') {
        const { book } = templateStructures(t, c.lang)
        const cards = beatCards(t, book, a)
        const pick = [
          cards.find((x) => x.before?.length || x.after?.length),
          cards.find((x) => !x.before?.length && !x.after?.length),
        ].filter((x): x is OutlineCard => !!x)
        const out: Trashed[] = []
        for (const card of pick) {
          const v = await made(t, c.lang, a)
          const s = allScenes(v.manuscript.children as never).find(
            (x) => x.meta.slot === `beat.${card.id}`,
          )!
          const was = { title: s.title, body: (await v.readScene(s.id)).body, ...strip(s.meta) }
          const ids = new Set(v.scenes().map((x) => x.id))
          await v.trash(s.id)
          const left = v.scenes().map((x) => x.title)
          await add(v, t, a)
          const fresh = v.scenes().filter((x) => !ids.has(x.id))
          const back = fresh.find((x) => x.meta.slot === `beat.${card.id}`)
          const now = back
            ? { title: back.title, body: (await v.readScene(back.id)).body, ...strip(back.meta) }
            : {}
          out.push({
            card: card.id,
            title: s.title,
            sequence: !!(card.before?.length || card.after?.length),
            added: fresh.map((x) => x.title),
            doubled: fresh.map((x) => x.title).filter((x) => left.includes(x)),
            differs: differs(was, now),
          })
        }
        trashed.set(c.key, out)
      }

      if (c.set === 'filled') {
        const v = await made(t, c.lang, a)
        const own = (await readOwnTemplates(v.fs, c.lang)).templates.filter(
          (x) => x.kind === 'chapter',
        ) as ChapterTemplate[]
        const out: { id: string; notes: number[] }[] = []
        for (const ch of own) {
          const n0 = v.notes.children.length
          await createChapterFromTemplate(v, ch, { parentId: v.manuscript.id })
          const n1 = v.notes.children.length
          await createChapterFromTemplate(v, ch, { parentId: v.manuscript.id })
          out.push({ id: ch.id, notes: [n0, n1, v.notes.children.length] })
        }
        chapters.set(c.key, out)
      }
    }
  }, 60_000)

  for (const c of CASES)
    describe(c.key, () => {
      it('Set up again with the same answers changes no file', () => {
        expect(again.get(c.key)!.setup).toEqual([])
      })
      it('Add from a template twice: the second changes no file', () => {
        expect(again.get(c.key)!.add).toEqual([])
      })
    })

  // Fixed (docs/templates/README.md, “Slots”): a card's scenes have slots of their own, and Set up
  // again makes only those the book does not have, in the chapter the card was in.
  const BEATS = CASES.filter((c) => tOf(c).start === 'beats')
  const seqOf = (c: Case) => {
    const { book } = templateStructures(tOf(c), c.lang)
    return beatCards(tOf(c), book, aOf(c)).some((x) => x.before?.length || x.after?.length)
  }
  // Fixed (2.1): a card made again in its chapter takes the chapter's turn of point of view.
  const POV_LOST = new Set<string>()
  const REACTION_DOUBLED = new Set<string>()
  for (const c of BEATS)
    describe(`${c.key}, a trashed beat card`, () => {
      const one = (sequence: boolean) => trashed.get(c.key)!.find((x) => x.sequence === sequence)!
      if (seqOf(c)) {
        it('Set up again adds the card’s own scene alone (card with a sequence)', () => {
          expect(one(true).added).toEqual([one(true).title])
        })
        it('Set up again doubles no scene still in the book (card with a sequence)', () => {
          expect(one(true).doubled).toEqual([])
        })
        it('the card’s scene comes back as it was made, but its pov (card with a sequence)', () => {
          expect(one(true).differs.filter((k) => k !== 'pov')).toEqual([])
        })
        check(POV_LOST.has(`${c.key} sequence`))(
          'the card’s scene comes back with its pov (card with a sequence)',
          () => {
            expect(one(true).differs).not.toContain('pov')
          },
        )
      }
      // Undecided (docs/templates/README.md, “Later”, proposed: keep): addCards gives a lone
      // card a reaction scene on purpose (apply.ts:1661-1663). Skipped until decided.
      it.skip('Set up again adds the card’s own scene alone (lone card)', () => {
        expect(one(false).added).toEqual([one(false).title])
      })
      // Defect (sequence), where creation gave the lone card a reaction scene: it is made again.
      check(REACTION_DOUBLED.has(c.key))(
        'Set up again doubles no scene still in the book (lone card)',
        () => {
          expect(one(false).doubled).toEqual([])
        },
      )
      it('the card’s scene comes back as it was made, but its pov (lone card)', () => {
        expect(one(false).differs.filter((k) => k !== 'pov')).toEqual([])
      })
      check(POV_LOST.has(`${c.key} lone`))(
        'the card’s scene comes back with its pov (lone card)',
        () => {
          expect(one(false).differs).not.toContain('pov')
        },
      )
    })

  it('a chapter template applied twice does not double its notes', () => {
    const all = [...chapters.entries()].flatMap(([k, xs]) => xs.map((x) => ({ k, ...x })))
    expect(all.length).toBeGreaterThan(0)
    for (const x of all) expect(x.notes[2], `${x.k} ${x.id}`).toBe(x.notes[1])
  })
})

// ---------------------------------------------------------------------------------------------
// 3. Additive only.

interface Item {
  path: string
  /** Its title as its path says it: the file's name, or a folder's, without Shiro's number. */
  title: string
  data: Record<string, unknown>
  body: string
}
const titleOf = (p: string) =>
  (p.endsWith('/.folder.json') ? p.split('/').slice(-2, -1)[0]! : p.split('/').pop()!)
    .replace(/\.(md|json)$/, '')
    .replace(/^\d+ /, '')
/** Every file by the id in it (front matter, or a folder's `.folder.json`), else by path. */
function byId(v: Vault): Map<string, Item> {
  const out = new Map<string, Item>()
  for (const [p, f] of files(v)) {
    if (VOLATILE.test(p)) continue
    let id = `path:${p}`
    const title = titleOf(p)
    let item: Item = { path: p, title, data: {}, body: f.text }
    if (p.endsWith('.md')) {
      const pf = parseFile(f.text)
      item = { path: p, title, data: pf.data, body: pf.body }
      if (typeof pf.data.id === 'string') id = pf.data.id
    } else if (p.endsWith('.json')) {
      const data = JSON.parse(f.text) as Record<string, unknown>
      item = { path: p, title, data, body: '' }
      if (p.endsWith('/.folder.json') && typeof data.id === 'string') id = data.id
    }
    out.set(id, item)
  }
  return out
}

/** project.json keys Set up again and Add from a template may change, and how. */
const APPENDED = [
  'labels',
  'extensions',
  'plotlines',
  'fields',
  'statuses',
  'keywords',
  'cast',
  'template_copies',
  // A new key only: the turns the answers now bring, for scenes added later (2.2).
  'pov_turns',
]
/**
 * What was removed or rewritten: an item gone, its text, its title (but for the entries the
 * template renamed, `renamed`, and the chapters Shiro numbers, `auto`), its front matter but for
 * what project.json may gain.
 */
function rewritten(
  before: Map<string, Item>,
  after: Map<string, Item>,
  renamed: ReadonlySet<string> = new Set(),
  names: ReadonlyMap<string, string> = new Map(),
): string[] {
  // A cast member the template renamed is renamed wherever the book names it
  // (docs/templates/README.md, “Set up again”): what changed only by that name is not rewritten.
  const swap = (text: string) => [...names].reduce((t, [from, to]) => t.split(from).join(to), text)
  const same = (x: unknown, y: unknown) =>
    JSON.stringify(y) === swap(JSON.stringify(x) ?? 'undefined') ||
    JSON.stringify(x) === JSON.stringify(y)
  const out: string[] = []
  for (const [id, b] of before) {
    const a = after.get(id)
    if (!a) {
      out.push(`removed ${b.path}`)
      continue
    }
    if (
      a.title !== b.title &&
      !renamed.has(id) &&
      b.data.auto !== true &&
      swap(b.title) !== a.title
    )
      out.push(`title of ${b.path} (now ${a.title})`)
    if (a.body !== b.body && swap(b.body) !== a.body) out.push(`text of ${b.path}`)
    for (const k of differs(b.data, a.data)) {
      if (same(b.data[k], a.data[k])) continue
      if (b.path === '.shiro/project.json') {
        if (k === 'setup') continue
        const was = b.data[k]
        const now = a.data[k]
        if (APPENDED.includes(k) && was === undefined) continue
        // Appended to, each item as it was or renamed (a name the writer gave is kept).
        if (APPENDED.includes(k) && Array.isArray(was) && Array.isArray(now))
          if (was.every((x, i) => same(x, now[i]))) continue
        if (APPENDED.includes(k) && was && now && typeof was === 'object' && !Array.isArray(was))
          if (
            Object.entries(was).every(
              ([x, y]) => JSON.stringify((now as never)[x]) === JSON.stringify(y),
            )
          )
            continue
        if (k === 'goals' && !(was as { target?: number } | undefined)?.target) continue
      }
      out.push(`${k} of ${b.path}`)
    }
  }
  return out
}

// Fixed (docs/templates/README.md, “Set up again”): Set up again renames the cast wherever the book
// names it.
const RENAMED = new Set<string>()

describe('3. Add from a template and Set up again only add', () => {
  const runs = new Map<
    string,
    { setup: string[]; add: string[]; stale: string[]; kept: string | null }
  >()
  beforeAll(async () => {
    for (const lang of LANGS)
      for (const id of IDS) {
        const t = template(id, lang)
        const write = async (v: Vault) => {
          const s = v.scenes()[0]
          if (s) await v.saveScene(s.id, 'What the writer wrote.\n')
          const n = allNotes(v.notes.children as never)[0]
          if (n) await v.saveScene(n.id, 'A note of mine.\n')
          const w = await World.open(v.fs, notebookRoot(v.project))
          const e = w.list()[0]
          if (e) await w.update(e.id, {}, 'Notes of mine.\n')
        }
        // A book made with the defaults, set up again with other answers.
        const m = await made(t, lang, {})
        await write(m)
        // The writer renames one of the cast the template named: Set up again keeps their name.
        const w0 = await World.open(m.fs, notebookRoot(m.project))
        const mine = w0.list().find((e) => typeof e.data.slot === 'string')
        if (mine) await w0.rename(mine.id, 'Named by me')
        const before = byId(m)
        const r = await add(m, t, filled(t))
        const setup = rewritten(
          before,
          byId(m),
          new Set(r.renames.map((x) => x.id)),
          new Map(r.renames.map((x) => [x.from, x.to])),
        )
        // The names Set up again gave: nothing in the book names the cast by its old name.
        const old = new Set(r.renames.map((x) => x.from))
        const stale: string[] = []
        for (const x of (m.project.cast as { entry: string }[] | undefined) ?? [])
          if (old.has(x.entry)) stale.push(`project cast ${x.entry}`)
        for (const p of m.project.plotlines ?? []) if (old.has(p.name)) stale.push(`lane ${p.name}`)
        for (const s of m.scenes()) if (old.has(String(s.meta.pov))) stale.push(`pov of ${s.title}`)
        const w = await World.open(m.fs, notebookRoot(m.project))
        const kept = mine ? (w.list().find((e) => e.id === mine.id)?.name ?? '(gone)') : null
        for (const e of w.list()) {
          for (const x of e.relations) if (old.has(x.to)) stale.push(`${e.name} ${x.kind} ${x.to}`)
          for (const n of old)
            if (JSON.stringify(e.data).includes(`[[${n}]]`)) stale.push(`${e.name} [[${n}]]`)
        }
        // A blank book given the template with its defaults, then again with other answers.
        const b = await blank(t, lang)
        await add(b, t, {})
        await write(b)
        const once = byId(b)
        await add(b, t, filled(t))
        runs.set(`${id} ${lang}`, { setup, add: rewritten(once, byId(b)), stale, kept })
      }
  }, 60_000)

  for (const lang of LANGS)
    for (const id of IDS)
      describe(`${id} ${lang}`, () => {
        it('Set up again with other answers removes and rewrites nothing', () => {
          expect(runs.get(`${id} ${lang}`)!.setup).toEqual([])
        })
        it('Add from a template with other answers removes and rewrites nothing', () => {
          expect(runs.get(`${id} ${lang}`)!.add).toEqual([])
        })
        it('a name the writer gave the cast is kept by Set up again', () => {
          const { kept } = runs.get(`${id} ${lang}`)!
          if (kept !== null) expect(kept).toBe('Named by me')
        })
        // Defect (renames): Set up again renames the cast's entries with `world.rename` alone
        // (apply.ts:1517-1520), which updates no mention (world.ts:435), and the app's Set up
        // again drops the `renames` it returns (SetupDialog.vue:141-147): project.json `cast`,
        // the scenes' `pov`, lanes named after the cast and links in entries keep the old name.
        check(RENAMED.has(id))('a name Set up again changes leaves no stale reference', () => {
          expect(runs.get(`${id} ${lang}`)!.stale).toEqual([])
        })
      })
})

// ---------------------------------------------------------------------------------------------
// 4. No `{{` outside Templates/.

describe('4. no raw {{ outside Templates/', () => {
  /** Every answer of every choice and every trope, one at a time over the defaults. */
  const every = (t: BookTemplate): Answers[] => [
    {},
    filled(t),
    ...t.ask.flatMap((q) =>
      q.type === 'choice' || q.type === 'tropes' ? q.choices.map((c) => ({ [q.id]: c.id })) : [],
    ),
  ]
  const raw = (v: Vault) =>
    [...files(v)]
      .filter(([p]) => !p.startsWith('Templates/') && !VOLATILE.test(p))
      .filter(([p, f]) => p.includes('{{') || f.text.includes('{{'))
      .map(([p, f]) => `${p}: ${f.text.slice(f.text.indexOf('{{'), f.text.indexOf('{{') + 40)}`)
  for (const lang of LANGS)
    for (const id of IDS)
      it(`${id} ${lang}: made with every answer, added, and set up again`, async () => {
        const t = template(id, lang)
        const found: string[] = []
        for (const a of every(t)) found.push(...raw(await made(t, lang, a)))
        for (const set of SETS) {
          const b = await blank(t, lang)
          await add(b, t, answersOf(t, set))
          found.push(...raw(b))
        }
        const m = await made(t, lang, {})
        await add(m, t, filled(t))
        found.push(...raw(m))
        expect(found).toEqual([])
      }, 30_000)
})

// ---------------------------------------------------------------------------------------------
// 5. Trashed items and Set up again: what it does, recorded (a product decision).

describe('5. Set up again after the writer trashed what the template made', () => {
  for (const lang of LANGS)
    for (const id of IDS)
      it(`${id} ${lang}`, async () => {
        const t = template(id, lang)
        const v = await made(t, lang, {})
        const scene = v.scenes()[0]!
        const note = allNotes(v.notes.children as never).find((n) => n.meta.slot)
        let w = await World.open(v.fs, notebookRoot(v.project))
        const entry = w.list().find((e) => e.data.slot)
        const copy = (await readOwnTemplates(v.fs, lang)).templates[0]
        // A scene of another card's sequence: it has no slot, and its card stays in the book.
        const first = v.parentOf(scene.id)!.id
        const step =
          t.start === 'beats'
            ? v.scenes().find((s) => !s.meta.slot && v.parentOf(s.id)!.id !== first)
            : undefined
        const ids = new Set(v.scenes().map((s) => s.id))
        await v.trash(scene.id)
        if (step) await v.trash(step.id)
        if (note) await v.trash(note.id)
        if (entry) await w.trash(entry.id)
        // Settings › Book › Templates › Remove from this book.
        if (copy) await removeOwnTemplate(v, copy.kind, copy.id)
        await add(v, t, {})
        w = await World.open(v.fs, notebookRoot(v.project))
        const back = {
          // A beat card's scene comes back (by its slot); the rest of a binder never does.
          scene: v.scenes().some((s) => !ids.has(s.id) && s.title === scene.title),
          note: note
            ? allNotes(v.notes.children as never).some((n) => n.meta.slot === note.meta.slot)
            : null,
          entry: entry ? w.list().some((e) => e.data.slot === entry.data.slot) : null,
          step: step ? v.scenes().some((s) => !ids.has(s.id) && s.title === step.title) : null,
          copy: copy
            ? (await readOwnTemplates(v.fs, lang)).templates.some((x) => x.id === copy.id)
            : null,
        }
        expect(back).toEqual({
          scene: t.start === 'beats',
          note: note ? true : null,
          entry: entry ? true : null,
          // A step of a sequence is no card: it never comes back on its own.
          step: step ? false : null,
          copy: copy ? true : null,
        })
      }, 30_000)
})
