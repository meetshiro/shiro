import { langOf, type Language } from '../language'
import { compareVersions } from '../sync/client'
import type { Vault } from '../vault/vault'
import type { World } from '../world/world'
import {
  addFromTemplate,
  castNames,
  chosenTemplates,
  fillNames,
  ownTemplatePaths,
  setupOf,
  templateAdditions,
  templateCopiesOf,
  templateCopyHash,
  templateAction,
  templateStructures,
  writeOwnTemplate,
  type TemplateAdditions,
} from './apply'
import { duplicateOf } from './copy'
import { TEMPLATE_DIRS } from './load'
import { templateFileName, type BookTemplate, type ItemTemplate } from './parse'

// What's new in this template (docs/templates/README.md, “What's new”): a book made from a book
// template keeps its version (`template_version`); when the installed template is newer, Settings ›
// Book › Setup offers what the book does not have, by the same diff Add from a template and Set up
// again use, and the new version of each subtemplate it copied, nothing switched on until the
// writer confirms. Nothing is ever removed, no text is touched, and a subtemplate the writer edited
// stays theirs.

/**
 * Whether the installed template's version is newer than the one the book has: a template with no
 * version never is; a book with none has any version as newer. Versions compare part by part, as
 * numbers (`compareVersions`): 1.10 is newer than 1.9.
 */
export function isNewerTemplate(installed: string | null, had: string | null): boolean {
  if (!installed) return false
  if (!had) return true
  return compareVersions(installed, had) > 0
}

/** The version of its template a book has, or null for none (`template_version`). */
export function templateVersionOf(p: { [key: string]: unknown }): string | null {
  return typeof p.template_version === 'string' && p.template_version ? p.template_version : null
}

/** The groups of `TemplateAdditions` a writer can switch on one item at a time, in order. */
export const ADDITION_GROUPS = [
  'cast',
  'notes',
  'labels',
  'extensions',
  'kinds',
  'templates',
  'fields',
  'lanes',
  'statuses',
  'keywords',
  'compile',
  'editions',
  'styles',
  'target',
  'cards',
] as const
export type AdditionGroup = (typeof ADDITION_GROUPS)[number]

/**
 * One thing of a template the book does not have, with an id the writer's choice names:
 * `cast:<slot>`, `note:<slot>`, `template:<kind>:<id>`, `card:<id>`… `name` is what the book
 * calls it, as the template names it (an extension's or a preset's id, an unnamed edition's
 * preset, the target in words).
 */
export interface AdditionItem {
  id: string
  group: AdditionGroup
  name: string
}

/**
 * Every item of a template's additions, by group: its cast, notes, labels, extensions, kinds,
 * subtemplates, fields, lanes, statuses, keywords, compile presets, editions, styles, target and
 * beat cards. Its
 * structures, defaults and renames are Add from a template's and Set up again's to offer.
 */
export function additionItems(a: TemplateAdditions): AdditionItem[] {
  const by: { [G in AdditionGroup]: AdditionItem[] } = {
    cast: a.cast.map((c) => ({ id: `cast:${c.slot ?? c.name}`, group: 'cast', name: c.name })),
    notes: a.notes.map((n) => ({ id: `note:${n.slot ?? n.title}`, group: 'notes', name: n.title })),
    labels: a.labels.map((l) => ({ id: `label:${l.name}`, group: 'labels', name: l.name })),
    extensions: a.extensions.map((k) => ({ id: `extension:${k}`, group: 'extensions', name: k })),
    kinds: a.kinds.map((k) => ({ id: `kind:${k.id}`, group: 'kinds', name: k.name })),
    templates: a.templates.map((x) => ({
      id: `template:${x.kind}:${x.id}`,
      group: 'templates',
      name: x.name,
    })),
    fields: a.fields.map((f) => ({ id: `field:${f.key}`, group: 'fields', name: f.name })),
    lanes: a.lanes.map((x) => ({ id: `lane:${x}`, group: 'lanes', name: x })),
    statuses: a.statuses.map((x) => ({ id: `status:${x}`, group: 'statuses', name: x })),
    keywords: a.keywords.map((k) => ({ id: `keyword:${k.name}`, group: 'keywords', name: k.name })),
    compile: a.compile.map((id) => ({ id: `compile:${id}`, group: 'compile', name: id })),
    editions: a.editions.map((e) => ({
      id: `edition:${e.id}`,
      group: 'editions',
      name: e.name ?? e.from,
    })),
    styles: a.styles.map((x) => ({ id: `style:${x.id}`, group: 'styles', name: x.name })),
    target: a.target ? [{ id: 'target', group: 'target', name: String(a.target) }] : [],
    cards: a.cards.map((c) => ({ id: `card:${c.id}`, group: 'cards', name: c.name })),
  }
  return ADDITION_GROUPS.flatMap((g) => by[g])
}

/** The additions the writer switched on, by item id (`additionItems`); nothing else. */
export function pickAdditions(a: TemplateAdditions, on: ReadonlySet<string>): TemplateAdditions {
  const keep = new Set(additionItems(a).flatMap((i) => (on.has(i.id) ? [i.id] : [])))
  return {
    // What's new applies to a book made from the template: never empty.
    makes: false,
    cast: a.cast.filter((c) => keep.has(`cast:${c.slot ?? c.name}`)),
    notes: a.notes.filter((n) => keep.has(`note:${n.slot ?? n.title}`)),
    labels: a.labels.filter((l) => keep.has(`label:${l.name}`)),
    extensions: a.extensions.filter((k) => keep.has(`extension:${k}`)),
    kinds: a.kinds.filter((k) => keep.has(`kind:${k.id}`)),
    templates: a.templates.filter((x) => keep.has(`template:${x.kind}:${x.id}`)),
    fields: a.fields.filter((f) => keep.has(`field:${f.key}`)),
    lanes: a.lanes.filter((x) => keep.has(`lane:${x}`)),
    statuses: a.statuses.filter((x) => keep.has(`status:${x}`)),
    keywords: a.keywords.filter((k) => keep.has(`keyword:${k.name}`)),
    compile: a.compile.filter((id) => keep.has(`compile:${id}`)),
    editions: a.editions.filter((e) => keep.has(`edition:${e.id}`)),
    styles: a.styles.filter((x) => keep.has(`style:${x.id}`)),
    target: keep.has('target') ? a.target : null,
    cards: a.cards.filter((c) => keep.has(`card:${c.id}`)),
    defaults: {},
    structure: null,
    sceneStructure: null,
    renames: [],
  }
}

/** One file of a subtemplate the book has: its copy and the template's, in one language. */
export interface TemplateChangeFile {
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  path: string
  /** The book's copy as it is, or null when the book has no copy in this language. */
  book: string | null
  template: string
}

/** A subtemplate the book has whose new version differs from the book's copy. */
export interface TemplateChange {
  kind: ItemTemplate['kind']
  id: string
  name: string
  /** The new version, as the template carries it. */
  template: ItemTemplate
  files: TemplateChangeFile[]
}

export type WhatsNewItem = AdditionItem | { id: string; group: 'updates' | 'copies'; name: string }

/** What a newer version of its template brings a book (`whatsNew`). */
export interface WhatsNew {
  /** The template's id and name. */
  template: string
  name: string
  /** The version the book has (null for none) and the installed one. */
  from: string | null
  to: string
  /** The answers it is read with: the book's setup's. */
  answers: Record<string, string>
  /** What the book does not have, as `templateAdditions` gives it. */
  additions: TemplateAdditions
  /** Subtemplates the book never edited whose new version differs: replaced, both languages. */
  updates: TemplateChange[]
  /**
   * Subtemplates the writer edited whose template changed since: theirs is left alone, and the new
   * version is added beside it as a copy with a name of its own.
   */
  copies: TemplateChange[]
  /** Every switch, in order: the additions by group, then the updates, then the copies. */
  items: WhatsNewItem[]
}

const same = (a: string, b: string) => templateCopyHash(a) === templateCopyHash(b)

/** A template's text by language, as `writeOwnTemplate` writes it. */
const sourcesOf = (x: ItemTemplate): Partial<Record<Language, string>> =>
  Object.keys(x.sources).length ? x.sources : { [x.language]: x.source }

/**
 * What the installed template `t` has new for the book, or null when the book was not made from
 * it or the book has this version already, or a newer one (`isNewerTemplate`). The additions are
 * `templateAdditions` with the book's own setup answers. A subtemplate the book has is compared
 * file by file with the template's: one whose every file still has the hash it was copied with
 * (`template_copies`) is an update; one edited since, or with no hash kept, is left alone, and
 * its new version is a copy when the template's text is not the one the book took.
 */
export async function whatsNew(
  v: Vault,
  t: BookTemplate,
  o: { world?: World } = {},
): Promise<WhatsNew | null> {
  const from = templateVersionOf(v.project)
  if (v.project.template !== t.id || !t.version || !isNewerTemplate(t.version, from)) return null
  const answers = setupOf(v.project)?.answers ?? {}
  const lang = langOf(v.project.language)
  const book = templateStructures(t, lang).book
  const additions = await templateAdditions(v, t, answers, o.world, book)
  const copied = templateCopiesOf(v.project)
  const updates: TemplateChange[] = []
  const copies: TemplateChange[] = []
  for (const x of chosenTemplates(t, answers)) {
    const paths = ownTemplatePaths(x.kind, x.id)
    const files: TemplateChangeFile[] = []
    for (const [language, text] of Object.entries(sourcesOf(x)) as [
      'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
      string,
    ][]) {
      if (text === undefined) continue
      const path = paths[language]
      files.push({
        language,
        path,
        book: (await v.fs.exists(path)) ? await v.fs.read(path) : null,
        template: text,
      })
    }
    const had = files.filter((f) => f.book !== null)
    // None in the book: an addition. The same text everywhere: nothing new.
    if (!had.length || files.every((f) => f.book !== null && same(f.book, f.template))) continue
    const change = { kind: x.kind, id: x.id, name: x.name, template: x, files }
    if (had.every((f) => copied[f.path] === templateCopyHash(f.book!))) updates.push(change)
    else if (files.some((f) => copied[f.path] !== templateCopyHash(f.template))) copies.push(change)
  }
  // A card's name can name the cast: the book's names for its slots, as Set up again shows them.
  const names = castNames(t, answers)
  const items: WhatsNewItem[] = [
    ...additionItems(additions).map((i) =>
      i.group === 'cards' ? { ...i, name: fillNames(i.name, names) } : i,
    ),
    ...updates.map((u) => ({
      id: `update:${u.kind}:${u.id}`,
      group: 'updates' as const,
      name: u.name,
    })),
    ...copies.map((c) => ({
      id: `copy:${c.kind}:${c.id}`,
      group: 'copies' as const,
      name: c.name,
    })),
  ]
  return {
    template: t.id,
    name: t.name,
    from,
    to: t.version,
    answers,
    additions,
    updates,
    copies,
    items,
  }
}

/** What applying What's new did. */
export interface WhatsNewApplied {
  /** The ids applied, of those offered. */
  applied: string[]
  /** The copies added beside the writer's edited templates, by kind and new id. */
  copies: { kind: ItemTemplate['kind']; id: string; of: string }[]
  /** Everything offered was applied: the book now has the template's version. */
  done: boolean
}

/** The ids the book's templates of a kind take, and the template's, so a copy takes none of them. */
async function takenIds(v: Vault, t: BookTemplate, kind: ItemTemplate['kind']) {
  const out = new Set(t.templates.filter((x) => x.kind === kind).map((x) => x.id))
  const dir = TEMPLATE_DIRS[kind]
  if (await v.fs.exists(dir))
    for (const e of await v.fs.list(dir)) {
      const f = templateFileName(e.name)
      if (e.kind === 'file' && f) out.add(f.id)
    }
  return out
}

/**
 * Applies what the writer switched on of What's new (`ids`, among `whatsNew`'s items): the
 * additions through `addFromTemplate`, an update over the book's copy in every language the
 * template has, and a copy beside the writer's own (`<id>-new`, named by `copyName`), whose text
 * becomes the one the book has taken, so the same version is not offered again. When every item
 * offered is applied, the book has the template's version; else the rest stays offered.
 */
/**
 * What's new, applied: one entry of the book's history, undone whole (docs/templates/README.md,
 * “History”).
 */
export function applyWhatsNew(
  v: Vault,
  t: BookTemplate,
  o: Parameters<typeof applyWhatsNewNow>[2],
): Promise<WhatsNewApplied> {
  return templateAction(v, t, () => applyWhatsNewNow(v, t, o), o.world)
}

async function applyWhatsNewNow(
  v: Vault,
  t: BookTemplate,
  o: {
    ids: readonly string[]
    /** "Meet cute (new version)", "La rencontre (nouvelle version)". */
    copyName: (name: string, language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') => string
    /** The templates the book can use, for a cast member's or a card's template. */
    available?: ItemTemplate[]
    world?: World
  },
): Promise<WhatsNewApplied> {
  const news = await whatsNew(v, t, o)
  if (!news) return { applied: [], copies: [], done: true }
  const on = new Set(o.ids.filter((id) => news.items.some((i) => i.id === id)))
  const out: WhatsNewApplied = { applied: [...on], copies: [], done: false }
  if (additionItems(news.additions).some((i) => on.has(i.id)))
    await addFromTemplate(v, {
      template: t,
      answers: news.answers,
      book: templateStructures(t, langOf(v.project.language)).book,
      ...(o.available ? { available: o.available } : {}),
      ...(o.world ? { world: o.world } : {}),
      pick: (all) => pickAdditions(all, on),
    })
  for (const u of news.updates)
    if (on.has(`update:${u.kind}:${u.id}`)) await writeOwnTemplate(v, u.template)
  for (const c of news.copies) {
    if (!on.has(`copy:${c.kind}:${c.id}`)) continue
    const copy = duplicateOf(c.template, await takenIds(v, t, c.kind), o.copyName, 'new')
    await writeOwnTemplate(v, copy)
    out.copies.push({ kind: c.kind, id: copy.id, of: c.id })
    // The writer's copy stays edited; the template's text is the one the book has seen.
    const seen: Record<string, string> = {}
    // Every file of it, a language the book did not have included: it is not offered again.
    for (const f of c.files) seen[f.path] = templateCopyHash(f.template)
    await v.saveProject({ template_copies: { ...templateCopiesOf(v.project), ...seen } })
  }
  out.done = news.items.every((i) => on.has(i.id))
  if (out.done) await v.saveProject({ template_version: news.to })
  return out
}

/**
 * Skip this version: the book has the template's version from now on, without what it brings, so
 * nothing is offered until a newer one.
 */
export async function skipWhatsNew(v: Vault, t: BookTemplate): Promise<void> {
  if (v.project.template === t.id && t.version) await v.saveProject({ template_version: t.version })
}
