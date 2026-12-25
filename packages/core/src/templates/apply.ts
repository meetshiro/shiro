import { ACCENTS } from '../marks'
import { LANGUAGES, type Language, langOf } from '../language'
import { fileIn } from './languages'
import {
  bookNames,
  bookOf,
  CHAPTER_WORDS_DEFAULT,
  EXTENSION_IDS,
  extensionsOn,
  PARTS_DEFAULT,
  genreDef,
  notebookRoot,
  type BookFormat,
  type BookSettings,
  type ExtensionId,
} from '../book'
import { presetPath } from '../compile/file'
import { fold } from '../search'
import type { ExportStyle } from '../compile/styles'
import {
  keptCompileFiles,
  missingCompile,
  writeTemplateCompile,
  type TemplateEdition,
} from './compile'
import type { PresetId } from '../compile/presets'
import {
  bookStructureOf,
  builtinStructures,
  setBookStructure,
  setDefaultSceneStructure,
  STRUCTURES_DIR,
  structureBeatsOf,
} from '../structures/book'
import {
  partAt,
  structureFileName,
  type BookBeat,
  type BookStructure,
  type SceneStructure,
  type StructurePart,
} from '../structures/parse'
import { activeProcess, builtinProcesses, openStep, startProcess } from '../processes/process'
import { isChapterTitle, isPartTitle, isSceneNaming, partTitle } from '../vault/names'
import type { VaultFs } from '../vault/fs'
import { Vault, type BinderNode } from '../vault/vault'
import { KIND_FIELDS, KIND_FOLDERS, type EntryKind } from '../world/kinds'
import {
  addCustomKinds,
  customKindFolder,
  isCustomKindId,
  readCustomKinds,
  type KindId,
} from '../world/customkinds'
import {
  builtinTemplates,
  genreTemplate,
  isBookTemplate,
  readOwnTemplates,
  TEMPLATE_DIRS,
  type AvailableTemplate,
} from './load'
import {
  answerList,
  builtinItemLibrary,
  itemTemplatesFromFiles,
  noSubtemplates,
  placementsOf,
  sparkLine,
  SLOT_ID,
  slotFrom,
  SUBTEMPLATE_LISTS,
  templateFileName,
  withBase,
  TEMPLATE_FIELD_TYPES,
  type Lane,
  type SubtemplateList,
  type Subtemplates,
  type TemplateDefaults,
  type TemplateKindDef,
} from './parse'
import type {
  CastPlan,
  ChapterTemplate,
  BeatCard,
  SequenceScene,
  TemplateChoice,
  TemplateQuestion,
  EntryTemplate,
  FolderPlan,
  NotePlan,
  ItemTemplate,
  BookTemplate,
  SceneMeta,
  ScenePlan,
  SceneTemplateMeta,
  Template,
  TemplateStart,
  TextTemplate,
} from './parse'
import { parseBookTemplate } from './parse'
import {
  answeredTemplate,
  variantIds,
  withAnswers,
  type AnsweredTemplate,
  type ItemAnswers,
} from './answers'
import {
  bodyToTemplate,
  DATE_FORMAT,
  formatTemplateDate,
  promptOf,
  promptMarkdown,
  fillVariables,
  promptsIn,
  promptedBody,
  plannedScene,
  tipsOf,
  tipParts,
  renderTemplateBody,
  stripPrompts,
  TEMPLATE_VARIABLE,
  type TemplateVariables,
} from './prompts'
import { parseFile, serializeFile } from '../vault/frontmatter'
import { parse as parseYaml, parseDocument, stringify as stringifyYaml } from 'yaml'
import { MemoryFs } from '../vault/fs'
import { noteTrashed, trashFile } from '../vault/trash'
import {
  addLabels,
  linkTarget,
  statusesFor,
  vaultLabels,
  type LabelColor,
  type LabelDef,
} from '../meta'
import { namesOf, relink } from '../links'
import { plotlinesFor } from '../plot'
import {
  addKeywords,
  fieldData,
  fieldDefaults,
  fieldMeta,
  fieldsOf,
  keywordsFor,
  sceneFields,
  sceneKeywords,
  type KeywordDef,
  type SceneFieldDef,
} from '../fields'
import { readPublish } from '../compile/book'
import { builtinDefaultMeta } from '../details'
import { hash53 } from '../meaning'
import { authorOf } from '../pennames'
import { World } from '../world/world'
import type { WorldRoot } from '../world/kinds'
import { CAST_ROLES, readCast, type CastMember, type CastRole } from '../world/series'

/** What the writer chose on the template sheet; every choice is only a default. */
export interface BookFromTemplate {
  template: BookTemplate
  book: BookStructure | null
  scene: SceneStructure | null
  target: number | null
  start: TemplateStart
  /**
   * Titles for a book with no binder and no structure to start from, in its language; without
   * `scene`, its scene is named as the book names new ones.
   */
  starter: { chapter: string; scene?: string }
  /** Scene, entry and note templates a binder can name, besides the book template's own. */
  available?: ItemTemplate[]
  /** The writer's answers to the template's questions, by question id; the defaults otherwise. */
  answers?: Record<string, string>
  /** The book's World as the app holds it open (a series' shared one), so it sees the cast. */
  world?: World
  /** Keep the scene structure the book has (a template added to an empty book that has one). */
  keepSceneStructure?: boolean
  /**
   * Shiro writes the outline (With AI, docs/start-with-ai, "Make the book"): none of the
   * template's own chapters or sections, only the starter chapter, until the writer keeps Shiro's.
   */
  shiroOutlines?: boolean
}

const yamlLine = (k: string, v: string) => `${k}: ${JSON.stringify(v)}`

/**
 * What a book made from a template is, for its `project.json`: the template's genre, fiction and
 * shape, and its format and readers when it names them. Without a format of its own, the writer's
 * (from the title page) comes before the genre's.
 */
export function templateBook(
  t: BookTemplate,
  writer: { format?: BookFormat } = {},
): Omit<BookSettings, 'notebook'> {
  return {
    format: t.format ?? writer.format ?? genreDef(t.genre)?.format ?? 'prose',
    fiction: t.fiction,
    genre: t.genre,
    shape: t.shape,
    audience: t.audience,
  }
}

/**
 * The choices the answers pick: one per choice question (the default where there is no answer),
 * and every trope a tropes question holds. Text and name questions pick no choice.
 */
export function chosenAnswers(
  t: BookTemplate,
  answers: Record<string, string> = {},
): TemplateChoice[] {
  return t.ask.flatMap((q): TemplateChoice[] => {
    if (q.type === 'text' || q.type === 'name') return []
    if (q.type === 'tropes') {
      const ids = answerList(answers[q.id] ?? q.default)
      return q.choices.filter((c) => ids.includes(c.id))
    }
    const c =
      q.choices.find((x) => x.id === answers[q.id]) ?? q.choices.find((x) => x.id === q.default)
    return c ? [c] : []
  })
}

/** The text a text or name question was answered with, trimmed; empty when none. */
const textAnswer = (q: TemplateQuestion, answers: Record<string, string>) =>
  q.type === 'text' || q.type === 'name' ? (answers[q.id] ?? q.default ?? '').trim() : ''

/**
 * What an answer writes in a note (`into: note.<slot>`): the text typed; a choice's label, and its
 * description after it; each trope picked, a paragraph each. Empty when nothing was answered, and
 * the note keeps its prompt.
 */
function answerText(q: TemplateQuestion, answers: Record<string, string>): string {
  if (q.type === 'text' || q.type === 'name') return textAnswer(q, answers)
  const said = (c: TemplateChoice) =>
    c.description ? `${c.label}. ${c.description.replace(/\.$/, '')}.` : c.label
  if (q.type === 'tropes') {
    const ids = answerList(answers[q.id] ?? q.default)
    return q.choices
      .filter((c) => ids.includes(c.id))
      .map(said)
      .join('\n\n')
  }
  const c =
    q.choices.find((x) => x.id === answers[q.id]) ?? q.choices.find((x) => x.id === q.default)
  return c ? said(c) : ''
}

/**
 * What a book template sets up once its questions are answered: its binder's cast and notes
 * with what the answers add (names, archetypes and fields given on the setup screen), its labels
 * with theirs, the chapters' turns of point of view and labels, and its outline's cards. The
 * target the answers suggest comes last, so the writer's own wins in the sheet.
 */
export function resolvedPlan(t: BookTemplate, answers: Record<string, string> = {}) {
  const picked = chosenAnswers(t, answers)
  const labels = [...(t.labels ?? [])]
  for (const l of picked.flatMap((c) => c.labels ?? []))
    if (!labels.some((x) => x.name === l.name)) labels.push(l)
  const variant: Record<string, string> = Object.assign({}, ...picked.map((c) => c.variant ?? {}))
  // What the writer typed: a cast slot's name or one of its fields, or a note's first line.
  const names: Record<string, string> = {}
  const values: Record<string, Record<string, string>> = {}
  // A note's answers, in the order they are asked: each takes the note's next prompt.
  const noteText: Record<string, string[]> = {}
  for (const q of t.ask) {
    if (q.into?.startsWith('note.')) {
      // What the writer typed is their text; what a choice says is the template's, a prompt until
      // the writer writes their own (docs/templates/README.md, “No text”).
      const said = answerText(q, answers)
      ;(noteText[q.into] ??= []).push(
        q.type === 'text' || q.type === 'name'
          ? said
          : said
              .split(/\n\n+/)
              .filter(Boolean)
              .map((x) => promptMarkdown(x))
              .join('\n\n'),
      )
      continue
    }
    const text = textAnswer(q, answers)
    if (!text || !q.into) continue
    const m = /^(cast\.[a-z0-9-]+)(?:\.([a-z][a-z0-9_]*))?$/.exec(q.into)
    if (m && m[2]) (values[m[1]!] ??= {})[m[2]] = text
    else if (m) names[m[1]!] = text
  }
  // The outline's leads and the archetype each was given (`<lead>-type`), for what the setup
  // screen showed with them: the wounds and lies to try, and the spark of the two together.
  const extras = t.extras
  const archetypeOf = (slot: string) => {
    const lead = extras.leads.find((l) => `cast.${l}` === slot)
    const id = lead ? answers[`${lead}-type`] : undefined
    return id && extras.archetypes[id] ? id : undefined
  }
  const castIn = [...(t.binder?.cast ?? []), ...picked.flatMap((c) => c.cast ?? [])]
  const nameOfSlot = (slot: string) =>
    names[slot] ?? castIn.find((c) => c.slot === slot)?.name ?? ''
  const spark = (() => {
    const [a, b] = extras.leads.map((l) => `cast.${l}`)
    if (!a || !b) return ''
    const s = sparkLine(extras, archetypeOf(a), archetypeOf(b))
    if (!s) return ''
    if ('line' in s) return s.line
    // No line for the pair: each one's own, after their name.
    return [s.a ? `${nameOfSlot(a)} ${s.a}.` : '', s.b ? `${nameOfSlot(b)} ${s.b}.` : '']
      .filter(Boolean)
      .join(' ')
  })()
  const cast = castIn
    // A trope and the template can both bring the same slot: the first one stands.
    .filter((c, i, all) => !c.slot || all.findIndex((x) => x.slot === c.slot) === i)
    .map((c): CastPlan => {
      if (!c.slot) return c
      const v = { ...values[c.slot] }
      if (c.spark && spark && !v[c.spark]) v[c.spark] = spark
      const arch = archetypeOf(c.slot)
      const tries = arch ? extras.archetypes[arch]!.wounds : []
      const suggestions: Record<string, string[]> = {}
      for (const key of ['wound', 'lie'] as const) {
        const all = [...new Set(tries.map((x) => x[key]).filter(Boolean))]
        if (all.length && !v[key]) suggestions[key] = all
      }
      return {
        ...c,
        ...(names[c.slot] ? { name: names[c.slot]! } : {}),
        ...(variant[c.slot] ? { template: variant[c.slot]! } : {}),
        ...(Object.keys(v).length ? { values: { ...c.values, ...v } } : {}),
        ...(Object.keys(suggestions).length ? { suggestions } : {}),
      }
    })
  const notes = [...(t.binder?.notes ?? []), ...picked.flatMap((c) => c.notes ?? [])].filter(
    (n, i, all) => !n.slot || all.findIndex((x) => x.slot === n.slot) === i,
  )
  return {
    cast,
    notes,
    /** The first line of a note, by its slot, from the setup screen. */
    noteText,
    labels,
    pov: picked.flatMap((c) => c.pov ?? []),
    alternate: picked.flatMap((c) => c.alternate ?? []),
    target: picked.reduce<number | null>((n, c) => c.target ?? n, t.target),
    /** The extensions the answers turn on, besides the template's. */
    extensions: picked.flatMap((c) => c.extensions ?? []),
    /** The cards the answers add, and where they move cards to. */
    beats: picked.flatMap((c) => c.beats ?? []),
    // The writer's own placements (dragged on the setup screen) come last, over a trope's.
    moves: Object.assign(
      {},
      ...picked.map((c) => c.moves ?? {}),
      placementsOf(answers ?? {}),
    ) as Record<string, number>,
  }
}

/** A card of the outline once the template, the structure and the answers are put together. */
export interface OutlineCard extends BeatCard {
  /** The structure beat's own text when the card guides one. */
  structureText?: string
}

/**
 * The cards a book starts with on Beat cards (docs/templates, "Beat cards"): every beat of the
 * book structure, with the outline's guidance for it; the outline's own cards; and those the answers and
 * tropes add. Moves put a card elsewhere; then they are in the order they fall, and at one place,
 * the structure's beats first, then the order they were given in.
 */
export function beatCards(
  t: BookTemplate,
  book: BookStructure | null,
  answers: Record<string, string> = {},
): OutlineCard[] {
  const plan = resolvedPlan(t, answers)
  // An answer's or a trope's card guides a beat before the outline's own: a second chance meets again.
  const guides = [...plan.beats, ...t.beats]
  const cards: OutlineCard[] = []
  const lane = t.lanes[0]?.id
  for (const b of book?.beats ?? []) {
    const g = guides.find((x) => x.beat === b.name)
    cards.push({
      ...(lane ? { lane } : {}),
      ...g,
      id: g?.id ?? slotFrom('', b.name).slice(1),
      name: g?.name ?? b.name,
      at: b.at,
      beat: b.name,
      structureText: b.text,
    })
  }
  for (const g of guides) {
    if (g.beat && book?.beats.some((b) => b.name === g.beat)) continue
    if (cards.some((c) => c.id === g.id)) continue
    // A card that guides a beat the book's structure lacks stands on its own.
    const own: OutlineCard = { ...g }
    delete own.beat
    cards.push(own)
  }
  for (const c of cards) if (c.id in plan.moves) c.at = plan.moves[c.id]!
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.at - b.c.at || a.i - b.i)
    .map((x) => x.c)
}

/**
 * `{{cast.lead-1}}` in a card's title or prompts, as the cast ends up named. A slot the cast does
 * not have is left empty, as every other place that fills variables leaves it
 * (docs/templates/README.md, “Variables”); other variables stay as written.
 */
export function fillNames(text: string, names: Map<string, string>): string {
  if (!text.includes('{{')) return text
  return text.replace(TEMPLATE_VARIABLE, (all, name: string, format?: string) => {
    if (name.startsWith('cast.')) return names.get(name) ?? ''
    // The book's own, when the map carries them (`withBookNames`): every string a book template
    // supplies reads them as a scene template does (docs/templates/README.md, “Variables”).
    if (name === 'date' && names.has(TODAY))
      return formatTemplateDate(
        new Date(names.get(TODAY)!),
        format || DATE_FORMAT,
        langOf(names.get(LANGUAGE)),
      )
    return names.has(name) && BOOK_NAMES.includes(name) ? names.get(name)! : all
  })
}

/** What every string a book template supplies reads of the book, besides its cast. */
const BOOK_NAMES = ['book.title', 'author']
const TODAY = '@today'
const LANGUAGE = '@language'

/** `names` with the book's title, author, today and language, for `fillNames`. */
function withBookNames(v: Vault, names: Map<string, string>): Map<string, string> {
  const language = langOf(v.project.language)
  names.set('book.title', v.project.title ?? '')
  names.set('author', authorOf(readPublish(v.project), language).name)
  names.set(TODAY, new Date().toISOString())
  names.set(LANGUAGE, language)
  return names
}

/** The names a plan's cast will have, by slot, before anything is made: for previews. */
export function castNames(t: BookTemplate, answers: Record<string, string> = {}) {
  const names = new Map<string, string>()
  for (const c of resolvedPlan(t, answers).cast) if (c.slot) names.set(c.slot, c.name)
  for (const [slot, name] of names) names.set(slot, fillNames(name, names))
  return names
}

/** Around a role phrase in `setupNames`, for `fillSetupNames` to place it: private-use marks. */
const ROLE_OPEN = '\uE000'
const ROLE_CLOSE = '\uE001'

/**
 * The cast's names as the setup screens show them: the names given, and for a character with no
 * name yet what its question calls it (`called`, "the mentor"), never its placeholder name
 * ("Mentor") (docs/templates/README.md, “Setup screens”). Fill with `fillSetupNames`.
 */
export function setupNames(t: BookTemplate, answers: Record<string, string> = {}) {
  const names = castNames(t, answers)
  for (const q of t.ask)
    if (q.type === 'name' && q.called && q.into && !(answers[q.id] ?? '').trim())
      names.set(q.into, `${ROLE_OPEN}${q.called}${ROLE_CLOSE}`)
  // A name made of others' ("{{cast.lead-1}} & {{cast.lead-2}}"), again with the roles in it.
  for (const c of resolvedPlan(t, answers).cast)
    if (c.slot && c.name.includes('{{')) names.set(c.slot, fillNames(c.name, names))
  return names
}

/**
 * A setup screen's text with the cast named (`setupNames`): a role phrase starts with a capital
 * where a sentence starts, and in French "de le" and "à le" read "du" and "au".
 */
export function fillSetupNames(
  text: string,
  names: Map<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): string {
  const filled = fillNames(text, names)
  if (!filled.includes(ROLE_OPEN)) return filled
  let out = ''
  let rest = filled
  for (;;) {
    const i = rest.indexOf(ROLE_OPEN)
    if (i < 0) break
    const j = rest.indexOf(ROLE_CLOSE, i)
    let before = out + rest.slice(0, i)
    let role = rest.slice(i + 1, j < 0 ? undefined : j)
    if (!before.trim() || /[.!?:]\s*$/.test(before))
      role = role.charAt(0).toLocaleUpperCase(language) + role.slice(1)
    else if (language === 'fr') {
      const m = /(^|\s)(de|à) $/i.exec(before)
      const art = /^(le|les) /i.exec(role)
      if (m && art) {
        const of = m[2]!.toLowerCase() === 'de'
        const many = art[1]!.toLowerCase() === 'les'
        const word = of ? (many ? 'des' : 'du') : many ? 'aux' : 'au'
        const cased =
          m[2]![0] === m[2]![0]!.toUpperCase() ? word[0]!.toUpperCase() + word.slice(1) : word
        before = before.slice(0, before.length - m[2]!.length - 1) + cased + ' '
        role = role.slice(art[0].length)
      }
    }
    out = before + role
    rest = j < 0 ? '' : rest.slice(j + 1)
  }
  return out + rest
}

/** The extensions a book from a template has on: the template's (else `base`), and the answers'. */
export function templateExtensions(
  t: BookTemplate,
  answers: Record<string, string> = {},
  base: ExtensionId[] = [],
): ExtensionId[] {
  const on = [...(t.extensions ?? base), ...resolvedPlan(t, answers).extensions]
  return EXTENSION_IDS.filter((x) => on.includes(x))
}

/** A template's structures, from Shiro's own, in the book's language. */
export function templateStructures(
  t: BookTemplate,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
) {
  const all = builtinStructures(language)
  const book = all.find((s) => s.kind === 'book' && s.id === t.structure)
  const scene = all.find((s) => s.kind === 'scene' && s.id === t.sceneStructure)
  return {
    book: book?.kind === 'book' ? book : null,
    scene: scene?.kind === 'scene' ? scene : null,
  }
}

/**
 * Sets a new book up from its genre template (docs/book, "Genres"), the answers to the
 * template's questions given: its binder, cast, notes and labels. False when the book has no
 * genre template.
 */
export async function applyGenreTemplate(
  v: Vault,
  o: {
    answers?: Record<string, string>
    starter: { chapter: string; scene?: string }
    /** The template's own start, unless given: the outline's depth. */
    start?: TemplateStart
    /** A length the writer chose, in words, over the template's and its answers'. */
    target?: number
    /**
     * One of Shiro's book templates of no genre, by id, in place of the genre's: Young adult or
     * Snowflake planning, taken from the shelf.
     */
    template?: string
    /** A book template of the writer's or a plugin's, whole, in place of the genre's. */
    from?: BookTemplate
    /** Its structures as the app has them (a plugin's own, edited), over Shiro's by id. */
    structures?: { book: BookStructure | null; scene: SceneStructure | null }
  },
): Promise<boolean> {
  const lang = langOf(v.project.language)
  const own = o.from
    ? o.from
    : o.template
      ? (builtinTemplates(lang).filter(isBookTemplate) as BookTemplate[]).find(
          (t) => t.id === o.template,
        )
      : undefined
  const genre = own ?? genreTemplate(bookOf(v.project, v.series), lang)
  if (!genre) return false
  // A template of no genre names its readers itself: the genre's start set none.
  if (own?.audience && !v.project.audience) await v.saveProject({ audience: own.audience })
  const { book, scene } = o.structures ?? templateStructures(genre, lang)
  const plan = resolvedPlan(genre, o.answers)
  await applyBookTemplate(v, {
    template: genre,
    book,
    scene,
    // The genre's target is set already; an answer, or the writer, can choose another. A
    // template of no genre has its own, which no genre set.
    target: o.target ?? (own || plan.target !== genre.target ? plan.target : null),
    start: o.start ?? genre.start,
    starter: o.starter,
    available: builtinTemplates(lang).filter((t) => t.kind !== 'book') as ItemTemplate[],
    answers: o.answers,
  })
  // The pages a book of its kind has before and after the story (pages.ts).
  await (await import('../pages')).setUpPages(v)
  return true
}

/** Where a project's World or Research entries go. */
const rootOf = (v: Vault): WorldRoot => notebookRoot(v.project)

/**
 * Creates the starter cast: one empty entry per plan, its fields and prompts from the entry
 * template it names, and its role in the book's cast. Returns each entry's name by slot (and by
 * name), for points of view.
 */
async function createCast(
  v: Vault,
  plans: CastPlan[],
  entryTemplates: EntryTemplate[],
  skip: Set<string> = new Set(),
  open?: World,
): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (!plans.length) return names
  const world = open ?? (await World.open(v.fs, rootOf(v)))
  // The cast the book has already, so a couple added later is named after the leads it has.
  for (const [slot, name] of await castBySlot(v, world)) names.set(slot, name)
  const cast = readCast(v.project.cast)
  // An entry of a kind of the book's own goes in the folder named after it, as New makes one.
  const kinds = await readCustomKinds(world.fs)
  const used: EntryTemplate[] = []
  const made: { id: string; plan: CastPlan }[] = []
  for (const c of plans) {
    if (c.slot && skip.has(c.slot)) continue
    if (c.returning) {
      names.set(c.slot ?? c.name, c.name)
      if (!cast.some((m) => m.entry === c.name))
        cast.push({ entry: c.name, role: c.role ?? 'supporting' })
      continue
    }
    const found = c.template
      ? entryTemplates.find((x) => x.id === c.template && x.kind === 'entry')
      : undefined
    const tpl = found ? withBase(found, entryTemplates) : undefined
    if (tpl) used.push(tpl)
    // A couple is named after its two: "{{cast.lead-1}} & {{cast.lead-2}}".
    const name = fillNames(c.name, names)
    // One the book has already by that name is that person, never a second ("Anna 2"): it takes
    // the role's slot if it has none, and keeps its page.
    const had = world.find(name) ?? world.list().find((e) => fold(e.name) === fold(name))
    if (had) {
      if (c.slot && typeof had.data.slot !== 'string') await world.update(had.id, { slot: c.slot })
      names.set(c.slot ?? c.name, had.name)
      names.set(c.name, had.name)
      made.push({ id: had.id, plan: c })
      if (had.kind === 'character' && !cast.some((m) => m.entry === had.name))
        cast.push({ entry: had.name, role: c.role ?? 'supporting' })
      continue
    }
    const filled = tpl ? entryFromTemplate(tpl, bookValues(v, { title: name, cast: names })) : null
    const kind = filled?.kind ?? c.kind ?? 'character'
    const links: Record<string, string[]> = {}
    for (const [field, slots] of Object.entries(c.links ?? {}))
      links[field] = slots.flatMap((s) => (names.has(s) ? [`[[${names.get(s)}]]`] : []))
    const data: Record<string, unknown> = {
      ...(filled?.data ?? {}),
      ...links,
      ...(c.values ?? {}),
      ...(c.slot ? { slot: c.slot } : {}),
      ...(c.suggestions ? { suggestions: c.suggestions } : {}),
    }
    // A field the writer filled shows no prompt.
    const prompts = data.prompts as Record<string, string> | undefined
    if (prompts && c.values) {
      const left = Object.fromEntries(Object.entries(prompts).filter(([k]) => !(k in c.values!)))
      if (Object.keys(left).length) data.prompts = left
      else delete data.prompts
    }
    const own = kind === 'custom' ? kinds.find((k) => k.id === data.type) : undefined
    const e = await world.create(kind, name, data, own ? { folder: customKindFolder(own) } : {})
    if (filled?.body) await world.update(e.id, {}, filled.body)
    names.set(c.slot ?? c.name, e.name)
    names.set(c.name, e.name)
    made.push({ id: e.id, plan: c })
    if (kind === 'character') cast.push({ entry: e.name, role: c.role ?? 'supporting' })
  }
  // Who each is to the others, once the whole cast is named: a lead to the other lead, the best
  // friend to the first lead, a trope's part to the leads it belongs to.
  for (const { id, plan } of made) {
    const relations = (plan.relations ?? []).flatMap((r) => {
      const to = names.get(r.to)
      return to ? [{ to: `[[${to}]]`, kind: fillNames(r.kind, names) }] : []
    })
    if (!relations.length) continue
    const e = world.get(id)
    const had = Array.isArray(e?.data.relations) ? (e!.data.relations as unknown[]) : []
    // Those it has already stay once.
    const fresh = relations.filter((r) => !had.some((x) => JSON.stringify(x) === JSON.stringify(r)))
    if (fresh.length) await world.update(id, { relations: [...had, ...fresh] })
  }
  if (cast.length) await v.saveProject({ cast })
  await addTemplateProperties(v, used)
  return names
}

/** How many scenes each chapter of a template's outline starts with. */
export const SCENES_PER_CHAPTER = 2

/** A chapter of a template's outline: the part it is in (by its place), the beat it opens. */
export interface OutlineChapterPlan {
  /** Its part, by its place in `parts`; null when the structure has a single part. */
  part: number | null
  /** The beat its first scene starts, at most one. */
  beats: BookBeat[]
}

/**
 * The outline a template makes from a book structure (docs/templates, "The outline"). The target
 * over the genre's chapter length gives the number of chapters, never fewer than the beats. Each
 * beat opens the chapter where its share of the book falls, one beat to a chapter and in order,
 * so the chapters between beats are the writer's to fill. A chapter is in the part its beat opens,
 * else the part its start falls in, and the parts never go back. A structure with a single part
 * has no parts, nor does a book whose genre has none (`GenreDef.parts`).
 */
export function beatOutline(
  book: BookStructure,
  o: { target: number | null; chapterWords: number; parts?: boolean },
): { chapters: OutlineChapterPlan[]; parts: StructurePart[] } {
  const beats = book.beats
  const per = Math.max(500, o.chapterWords)
  const wanted = o.target && o.target > 0 ? Math.round(o.target / per) : beats.length
  const count = Math.max(1, beats.length, Math.min(wanted, 200))
  // Where each beat lands: its share of the chapters, after the beat before it, and leaving room
  // for the beats after it.
  const at: number[] = []
  beats.forEach((b, k) => {
    const want = Math.floor((Math.min(100, Math.max(0, b.at)) / 100) * count)
    at.push(Math.max(want, k > 0 ? at[k - 1]! + 1 : 0))
  })
  for (let k = beats.length - 1; k >= 0; k--)
    at[k] = Math.min(at[k]!, k < beats.length - 1 ? at[k + 1]! - 1 : count - 1)
  const parts = o.parts !== false && book.parts.length > 1 ? book.parts : []
  const partIndex = (share: number) => parts.indexOf(partAt(book, share))
  const chapters: OutlineChapterPlan[] = []
  let part = 0
  for (let i = 0; i < count; i++) {
    const k = at.indexOf(i)
    const beat = k >= 0 ? beats[k] : undefined
    if (parts.length) part = Math.max(part, partIndex(beat ? beat.at : (i / count) * 100))
    chapters.push({ part: parts.length ? part : null, beats: beat ? [beat] : [] })
  }
  return { chapters, parts }
}

/** How many scenes a chapter of an outline's beat cards holds: two as a rule, three for a sequence. */
export const CARD_CHAPTER_SCENES = { min: 2, max: 3 } as const

/**
 * Where a scene stands in a card's chapter (docs/templates/README.md, “Slots”): the card's own
 * scene is `beat.<card>`, a scene of its sequence `beat.<card>.before-<n>` or
 * `beat.<card>.after-<n>`, and the scene after a card alone `beat.<card>.reaction`. Set up again
 * finds them by these slots, and makes only those the book does not have.
 */
export function cardSceneSlot(
  card: Pick<BeatCard, 'id' | 'before' | 'after'>,
  step?: SequenceScene | 'reaction',
): string {
  if (!step) return `beat.${card.id}`
  if (step === 'reaction') return `beat.${card.id}.reaction`
  const before = card.before?.indexOf(step) ?? -1
  if (before >= 0) return `beat.${card.id}.before-${before + 1}`
  const after = card.after?.indexOf(step) ?? -1
  if (after < 0) throw new Error(`"${step.name}" is not a scene of card "${card.id}"`)
  return `beat.${card.id}.after-${after + 1}`
}

/**
 * What a beat card's own scene carries (docs/templates, "Beat cards"): its slot, its beat, its lane
 * and what it must do as its description prompt, and its guidance as the body's prompts. Making a
 * book from a template and keeping an outline built on its cards both write it, so the two agree.
 */
export function cardScene(
  card: OutlineCard,
  names: Map<string, string>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  lane?: string,
): { meta: Record<string, unknown>; body: string } {
  return plannedScene(cardPrompts(card, names, lang), {
    ...(lane ? { plotlines: [lane] } : {}),
    ...(card.beat ? { structure_beat: card.beat } : {}),
    ...(card.text ? { brief: fillNames(card.text, names) } : {}),
    slot: cardSceneSlot(card),
  })
}

/** Whether a slot is a beat card's own scene, not one of its sequence's. */
export const isCardSlot = (slot: string): boolean => /^beat\.[^.]+$/.test(slot)

/** A scene of a chapter laid out from beat cards (`cardOutline`): every one is a card's. */
export type CardScenePlan =
  /** A card's own scene, or (with `step`) one of the scenes before or after it in its sequence. */
  | { card: OutlineCard; step?: SequenceScene; reaction?: undefined }
  /**
   * A card with no neighbour to share its chapter: the scene after it, where the chapter's lead
   * takes in what just happened (the reaction of scene and sequel).
   */
  | { card: OutlineCard; reaction: true; step?: undefined }

/**
 * A chapter laid out from beat cards: its place among the turns of point of view, the part it is
 * in, its scenes.
 */
export interface CardChapterPlan {
  /** The point of view it takes, by its place in `povs`; null when the book has fewer than two. */
  pov: number | null
  /** Its part, by its place among the structure's parts; null for a book without parts. */
  part: number | null
  scenes: CardScenePlan[]
}

/**
 * Where the parts of a book made on beat cards begin, as shares of the book: every part's start
 * but the first's, or none when the book has no parts (its genre has none, or its structure a
 * single one), as `beatOutline` decides.
 */
export function cardPartStarts(book: BookStructure | null, parts: boolean): number[] {
  if (!parts || !book || book.parts.length < 2) return []
  return book.parts.slice(0, -1).map((p) => p.to)
}

/** How far ahead a chapter looks for a card in its point of view, before the one next in line. */
const CARD_LOOKAHEAD = 2

/**
 * The chapters an outline's beat cards make (docs/templates, "Beat cards"). Every scene is a card's:
 * the cards in the order they fall, each with the scenes of its sequence, fill chapters of two
 * scenes (three for a sequence that needs them). The chapters take turns of point of view, and a
 * card in a lead's point of view waits for that lead's chapter while a card just after it fits
 * this one. A card left alone in its chapter joins the chapter before when it has room, else gets
 * the scene after it (the reaction). The book's
 * length only sets how long each scene runs. In a book with parts (`parts`, where each part after
 * the first begins: `cardPartStarts`), a card is in the part its place falls in, and a chapter
 * never holds cards of two parts: a part opens on a chapter of its own, on the beat its act starts.
 */
export function cardOutline(
  cards: OutlineCard[],
  o: { povs?: string[]; parts?: number[] } = {},
): CardChapterPlan[] {
  const { min, max } = CARD_CHAPTER_SCENES
  const povs = o.povs && o.povs.length > 1 ? o.povs : []
  const starts = o.parts ?? []
  const partOf = (card: OutlineCard) =>
    starts.length ? starts.filter((s) => card.at >= s).length : null
  const left = cards.map((card) => ({
    card,
    scenes: [
      ...(card.before ?? []).map((step) => ({ card, step })),
      { card },
      ...(card.after ?? []).map((step) => ({ card, step })),
    ] as CardScenePlan[],
  }))
  const chapters: CardChapterPlan[] = []
  let pov = 0
  while (left.length) {
    const ch: CardChapterPlan = {
      pov: povs.length ? pov : null,
      part: partOf(left[0]!.card),
      scenes: [],
    }
    const fits = (u: (typeof left)[number]) => {
      const want = u.card.pov ? povs.indexOf(u.card.pov) : -1
      return (
        partOf(u.card) === ch.part &&
        (want < 0 || want === ch.pov) &&
        (!ch.scenes.length || ch.scenes.length + u.scenes.length <= max)
      )
    }
    while (ch.scenes.length < min && left.length) {
      const k = left.slice(0, CARD_LOOKAHEAD).findIndex(fits)
      if (k < 0) {
        if (ch.scenes.length) break
        // Neither card next in line is in this lead's point of view: the chapter turns to theirs.
        const want = povs.indexOf(left[0]!.card.pov!)
        ch.pov = want
        pov = want
        continue
      }
      ch.scenes.push(...left.splice(k, 1)[0]!.scenes)
    }
    if (ch.scenes.length < min) {
      // Alone in its chapter: it joins the chapter before when that has room and its point of
      // view, else it gets the scene after it.
      const card = ch.scenes[0]!.card
      const prev = chapters.at(-1)
      const want = card.pov ? povs.indexOf(card.pov) : -1
      if (
        prev &&
        prev.part === ch.part &&
        prev.scenes.length < max &&
        (want < 0 || want === prev.pov)
      ) {
        prev.scenes.push(...ch.scenes)
        continue
      }
      ch.scenes.push({ card, reaction: true })
    }
    chapters.push(ch)
    if (povs.length) pov = (pov + 1) % povs.length
  }
  return chapters
}

/**
 * How many chapters and scenes a template's outline starts with, as `applyBookTemplate` makes
 * them, without making the book: for the title page's Inside list. `target` is the book's length.
 */
export function outlineSize(
  t: BookTemplate,
  o: {
    book: BookStructure | null
    target: number | null
    start: TemplateStart
    answers?: Record<string, string>
  },
): { chapters: number; scenes: number; beats: boolean } {
  const outline = o.start !== 'structure'
  if (o.start === 'beats' && !t.binder?.folders.length) {
    const cards = beatCards(t, o.book, o.answers)
    if (cards.length) {
      const chapters = cardOutline(cards, {
        povs: resolvedPlan(t, o.answers ?? {}).pov,
        parts: cardPartStarts(o.book, genreDef(t.genre)?.parts ?? PARTS_DEFAULT),
      })
      const scenes = chapters.reduce((n, c) => n + c.scenes.length, 0)
      return { chapters: chapters.length, scenes, beats: true }
    }
  }
  if (t.binder?.folders.length && (outline || !o.book)) {
    let chapters = 0
    let scenes = 0
    const walk = (f: FolderPlan) => {
      if (f.scenes.length) chapters++
      scenes += f.scenes.length
      f.folders.forEach(walk)
    }
    t.binder.folders.forEach(walk)
    return { chapters, scenes, beats: false }
  }
  if (outline && o.book) {
    const { chapters } = beatOutline(o.book, {
      target: o.target ?? t.target,
      chapterWords: genreDef(t.genre)?.chapterWords ?? CHAPTER_WORDS_DEFAULT,
      parts: genreDef(t.genre)?.parts ?? PARTS_DEFAULT,
    })
    return { chapters: chapters.length, scenes: chapters.length * SCENES_PER_CHAPTER, beats: true }
  }
  return { chapters: 1, scenes: 1, beats: false }
}

/**
 * The notes a book template makes, the same whether it makes the book or is added to one
 * (docs/templates/README.md, “Add from a template”): titles with the cast's names, the template's
 * text from the book's variables and its variant in the library, an answer meant for the note in
 * place of its first prompt, and its slot and template kept.
 */
async function makeTemplateNotes(
  v: Vault,
  notes: readonly NotePlan[],
  o: {
    textTemplates: readonly ItemTemplate[]
    cast: Map<string, string>
    noteText: Record<string, string[]>
  },
): Promise<void> {
  for (const n of notes) {
    const tpl = o.textTemplates.find((x) => x.kind === 'note' && x.id === n.template) as
      TextTemplate | undefined
    const slot = n.slot ?? slotFrom('note', n.template ?? n.title)
    const title = fillNames(n.title, withBookNames(v, new Map(o.cast)))
    const body = tpl
      ? templateText(tpl, bookValues(v, { title, cast: o.cast }), { library: [...o.textTemplates] })
      : ''
    const note = await v.createScene(
      v.notes.id,
      title,
      undefined,
      o.noteText[slot] ? answerIn(body, o.noteText[slot]!) : body,
    )
    await v.updateMeta(note.id, { slot, ...noteTemplateMeta(tpl) })
  }
}

/**
 * The process a book template follows (Snowflake planning, a proposal), started with the note of
 * each of its steps, as `openStep` names them; nothing when the book follows one already.
 */
async function followTemplateProcess(v: Vault, t: BookTemplate): Promise<void> {
  const followed = templateProcess(t, langOf(v.project.language))
  if (!followed || activeProcess(v)) return
  await startProcess(v, followed)
  for (const step of followed.steps) await openStep(v, followed, step)
}

/** The settings a new book has before anything is done to it (`Vault.create`). */
const NEW_BOOK_KEYS = new Set([
  'id',
  'title',
  'format',
  'fiction',
  'genre',
  'shape',
  'audience',
  'extensions',
  'language',
  'spelling',
  'schema',
  'prefixes',
  'createdAt',
  'labels',
  'passes',
  'structure',
  'scene_structure',
  'plotlines',
  'goals',
  'series',
  // A book being set up is still empty (docs/start-with-ai, "Coming back").
  'setting_up',
])
/**
 * Where a book keeps what is the writer's own beyond its text: its templates, its inbox, its
 * compile settings, export styles and kinds (and its World or Research, `rootOf`).
 */
const WRITERS_OWN = ['Templates', 'Inbox', '.shiro/compile', '.shiro/styles', '.shiro/kinds']

/**
 * Whether a book has nothing of the writer's yet (docs/templates/README.md, “Add from a template”):
 * no text in any scene or note, no template, no setting a new book does not have, no label, and
 * nothing in its templates, World, inbox, compile settings, styles, editions or kinds. Adding a
 * template to such a book makes it from the template.
 */
async function isEmptyBook(v: Vault): Promise<boolean> {
  const empty = (n: BinderNode): boolean =>
    n.kind === 'folder' ? n.children.every(empty) : !v.bodyOf(n.id).trim()
  if (!empty(v.manuscript) || !empty(v.notes)) return false
  if (v.project.template) return false
  if (Object.keys(v.project).some((k) => !NEW_BOOK_KEYS.has(k))) return false
  if (Array.isArray(v.project.labels) && v.project.labels.length) return false
  if (await v.fs.exists('.shiro/editions.json')) return false
  const holds = async (dir: string): Promise<boolean> => {
    if (!(await v.fs.exists(dir))) return false
    for (const e of await v.fs.list(dir)) {
      if (e.name.startsWith('.')) continue
      if (e.kind === 'file' || (await holds(`${dir}/${e.name}`))) return true
    }
    return false
  }
  for (const dir of [...WRITERS_OWN, rootOf(v)]) if (await holds(dir)) return false
  return true
}

/**
 * Whether the manuscript is still what a new book starts with: nothing, or one chapter Shiro
 * named, holding at most one scene and no text. A chapter the writer named, a second chapter or a
 * second scene is the writer's outline, never the starter's.
 */
function starterAlone(v: Vault): boolean {
  const all = v.manuscript.children
  if (!all.length) return true
  const ch = all[0]!
  if (all.length > 1 || ch.kind !== 'folder' || !v.autoNamed(ch)) return false
  return (
    ch.children.length <= 1 &&
    ch.children.every((n) => n.kind === 'scene' && !v.bodyOf(n.id).trim())
  )
}

/**
 * Sets up a new, empty project from a book template: its labels and statuses, target length,
 * kinds, compile settings, its subtemplates (into the project's `Templates/`, in both languages)
 * and its defaults (`template_defaults` in `project.json`), its book
 * and scene structures, the binder, the notes and the starter cast. It never writes any of the
 * writer's text: a scene, note or entry it makes holds only prompts, and every one of them that a
 * plan gives a slot keeps it as `slot` (docs/templates, "Slots").
 */
export async function applyBookTemplate(v: Vault, o: BookFromTemplate): Promise<void> {
  const t = o.template
  const plan = resolvedPlan(t, o.answers)
  const defaults = chosenDefaults(t, o.answers)
  await v.saveProject({
    ...(plan.labels.length ? { labels: plan.labels } : {}),
    ...(t.statuses ? { statuses: t.statuses } : {}),
    ...(t.extensions || plan.extensions.length
      ? { extensions: templateExtensions(t, o.answers, extensionsOn(v.project)) }
      : {}),
    ...(o.target ? { goals: { ...v.project.goals, target: o.target } } : {}),
    template: t.id,
    // Its version, so Settings › Book › Setup knows when the installed one is newer (4.9).
    ...(t.version ? { template_version: t.version } : {}),
    ...(hasDefaults(defaults) ? { template_defaults: defaults } : {}),
  })
  await applyBookSettings(v, t)
  // Its kinds, then the properties it brings: the outline's, its kinds', its entry templates' typed
  // fields (docs/templates/README.md, “Fields and properties”), each added by key when the book
  // lacks it.
  await addCustomKinds(v.fs, t.kinds)
  await addProperties(v, templateProperties(t, chosenTemplates(t, o.answers)))
  // Its presets' settings, styles and editions (docs/templates/README.md, “Editions and styles”);
  // Publish opens on its first edition.
  await writeTemplateCompile(v, { presets: t.compile, editions: t.editions, styles: t.styles })
  if (t.editions[0])
    await v.saveProject({ publish: { ...readPublish(v.project), preset: t.editions[0].id } })
  // Every subtemplate the answers give is the book's, in both languages: the book is complete on
  // its own, as its structures are (docs/templates/README.md, “Subtemplates”).
  for (const it of chosenTemplates(t, o.answers)) await writeOwnTemplate(v, it)
  // The structures chosen are the book's, none included: a new book may have the genre's already
  // (`startBook`), and the writer can choose another, or none, on the template sheet.
  await setBookStructure(v, o.book)
  if (!o.keepSceneStructure) await setDefaultSceneStructure(v, o.scene)

  const textTemplates = [...t.templates, ...(o.available ?? [])]
  const find = (kind: 'scene' | 'note', id?: string) =>
    id
      ? (textTemplates.find((x) => x.kind === kind && x.id === id) as TextTemplate | undefined)
      : undefined
  const entryTemplates = textTemplates.filter((x): x is EntryTemplate => x.kind === 'entry')

  // The cast first, so the chapters can name their points of view.
  const names = withBookNames(v, await createCast(v, plan.cast, entryTemplates, new Set(), o.world))
  const povs = plan.pov.map((s) => names.get(s)).filter((x): x is string => !!x)
  const cards = o.start === 'beats' ? beatCards(t, o.book, o.answers) : []
  // The outline's lanes are the book's plotlines, named with the cast's names; and its answers
  // stay with the book, for Settings › Book › Setup and the genre's own checks (`SetupState`).
  const lanes = t.lanes.map((l) => ({ ...l, name: fillNames(l.name, names) }))
  await v.saveProject({
    ...(lanes.length
      ? {
          plotlines: lanes.map((l, i) => ({
            name: l.name,
            color: l.color ?? LANE_COLORS[i % LANE_COLORS.length]!,
          })),
        }
      : {}),
    ...(t.ask.length || cards.length
      ? {
          setup: {
            answers: {
              ...Object.fromEntries(t.ask.map((q) => [q.id, o.answers?.[q.id] ?? q.default])),
              ...(o.answers?.at ? { at: o.answers.at } : {}),
            },
            promises: readerPromises(t, o.book, o.answers),
          } satisfies SetupState,
        }
      : {}),
    // The turns stay with the book, by slot, so a scene added later to an empty chapter takes
    // the next one under the name its lead has then (`newSceneVariables`).
    ...(plan.pov.length ? { pov_turns: plan.pov } : {}),
  })
  let chapterIndex = 0
  /** What a chapter's scenes take in turn: a point of view and a label. */
  const turn = () => {
    const i = chapterIndex++
    return {
      ...(povs.length ? { pov: povs[i % povs.length] } : {}),
      ...(plan.alternate.length ? { label: plan.alternate[i % plan.alternate.length] } : {}),
    }
  }

  // What the outline sets goes in as the scene is made, over the Fields defaults.
  const scene = (
    parent: BinderNode,
    title: string,
    meta: Record<string, unknown> = {},
    body = '',
  ) => {
    // Its prompts are the plan's tips, its brief the aim (docs/templates, “The scene's plan”).
    const p = plannedScene(body, meta)
    return v.createScene(parent.id, title, undefined, p.body, p.meta)
  }
  // The cast by slot as it is now made, for the scene templates' points of view and variables; a
  // series' returning cast keeps no slot in its entry, so the names given here come too.
  const cast = new Map(await castBySlot(v, o.world))
  for (const [slot, name] of names) if (slot.startsWith('cast.')) cast.set(slot, name)
  /**
   * A scene of the outline from the scene template it names (`sceneFromTemplate`): the outline's
   * own keys win over the template's. Without a template, `body` is its text.
   */
  const fromTemplate = async (
    parent: BinderNode,
    tpl: TextTemplate | undefined,
    title: string,
    meta: Record<string, unknown>,
    o: { plan?: SceneMeta; before?: string; body?: string; answers?: ItemAnswers } = {},
  ) => {
    // Its questions are not asked here: the outline's answers, else their defaults (4.2).
    const made = await sceneFromTemplate(
      v,
      tpl ?? null,
      { parentId: parent.id, title, meta, ...(o.plan ? { plan: o.plan } : {}) },
      { cast, ...(o.answers ? { answers: o.answers } : {}) },
    )
    return scene(parent, title, made.meta, (o.before ?? '') + (tpl ? made.body : (o.body ?? '')))
  }
  const lang = v.project.language
  /**
   * A chapter or part as the rest of Shiro makes them: a chapter still named "Chapter 3" is
   * Shiro's to number, and a folder of chapters at the top of the book is a part, even empty.
   */
  const folder = (parent: BinderNode, title: string, part = false) =>
    v.createFolder(parent.id, title, undefined, {
      ...(part ? { part: true } : {}),
      ...(isChapterTitle(lang, title) || isPartTitle(lang, title) ? { auto: true } : {}),
    })

  const outline = o.start !== 'structure'
  const binder = t.binder?.folders.length || t.binder?.scenes?.length ? t.binder : null
  if (binder && !o.shiroOutlines && (outline || !o.book)) {
    // The template's own binder. Without a structure (a thesis) it is the book's shape at every
    // depth; with one, Signposts leaves it for the beats on the Board. Its chapters take turns
    // of point of view and label from Chapters on.
    const turns = outline
    const make = async (parent: BinderNode, f: FolderPlan, top: boolean) => {
      // A title can name the cast by slot, as a saved book's do: "Introducing {{cast.lead-1}}".
      const made = await folder(parent, fillNames(f.title, names), top && f.folders.length > 0)
      // The folder's own defaults, as New scenes here use… and a part's chapter template set them.
      if (f.template || f.chapterTemplate)
        await v.updateFolder(made.id, {
          ...(f.template ? { template: f.template } : {}),
          ...(f.chapterTemplate ? { chapter_template: f.chapterTemplate } : {}),
        })
      for (const sub of f.folders) await make(made, sub, false)
      await scenesIn(made, f.scenes)
    }
    const scenesIn = async (made: BinderNode, scenes: ScenePlan[]) => {
      if (!scenes.length) return
      const shared = turns ? turn() : {}
      for (const s of scenes) {
        const synopsis = fillNames(s.synopsis ?? '', names)
        const { title, synopsis: _s, brief, template, beat, slot, answers, names: how, ...plan } = s
        void _s
        await fromTemplate(
          made,
          find('scene', template),
          fillNames(title, names),
          {
            ...shared,
            ...(synopsis ? { synopsis } : {}),
            ...(brief ? { brief: fillNames(brief, names) } : {}),
            ...(beat ? { structure_beat: beat } : {}),
            ...(slot || beat ? { slot: slot ?? slotFrom('beat', beat!) } : {}),
            ...(how ? { auto_title: how } : {}),
          },
          { plan, ...(answers ? { answers } : {}) },
        )
      }
    }
    // Its scenes before the first chapter (a Scrivener Draft's own documents), then its folders.
    await scenesIn(v.manuscript, binder.scenes ?? [])
    for (const f of binder.folders) await make(v.manuscript, f, true)
  } else if (cards.length) {
    // Beat cards: every scene a card's, two to a chapter, in turns of point of view
    // (cardOutline). The card's guidance is its scene's prompts (docs/templates, "Beat cards").
    // Where the genre's books come in parts, each act of the structure is a part, named as Shiro
    // names parts ("Part 2"), as on the chapters for the book's length.
    const laneName = (id?: string) => (id ? lanes.find((l) => l.id === id)?.name : undefined)
    const povSlots = plan.pov.filter((s) => names.has(s))
    const shape = cardOutline(cards, {
      povs: povSlots,
      parts: cardPartStarts(o.book, genreDef(t.genre)?.parts ?? PARTS_DEFAULT),
    })
    const words = langOf(lang)
    const parts = new Map<number, BinderNode>()
    let n = 0
    for (const ch of shape) {
      let parent = v.manuscript
      if (ch.part !== null) {
        if (!parts.has(ch.part))
          parts.set(ch.part, await folder(v.manuscript, partTitle(lang, parts.size + 1), true))
        parent = parts.get(ch.part)!
      }
      const chapter = await folder(parent, v.chapterTitle(++n))
      const shared = {
        ...turn(),
        ...(ch.pov !== null ? { pov: names.get(povSlots[ch.pov]!)! } : {}),
      }
      for (const s of ch.scenes) {
        const card = s.card
        const pov = card.pov ? names.get(card.pov) : undefined
        const lane = laneName(card.lane)
        const meta = {
          ...shared,
          ...(pov ? { pov } : {}),
          ...(lane ? { plotlines: [lane] } : {}),
          // The scenes of a beat's sequence carry its beat too, so every card shows its beat.
          ...(card.beat ? { structure_beat: card.beat } : {}),
        }
        if (s.step || s.reaction) {
          const step = s.step ?? reactionStep(card, names, words, (meta.pov as string) ?? '')
          await scene(
            chapter,
            fillNames(step.name, names),
            {
              ...meta,
              ...(step.text ? { brief: fillNames(step.text, names) } : {}),
              slot: cardSceneSlot(card, s.step ?? 'reaction'),
            },
            cardPrompts(
              { id: card.id, name: step.name, at: card.at, text: step.text },
              names,
              words,
            ),
          )
          continue
        }
        const own = cardScene(card, names, words, lane)
        await fromTemplate(
          chapter,
          find('scene', card.template),
          fillNames(card.name, names),
          { ...meta, ...own.meta },
          {
            before: own.body,
            ...(card.answers ? { answers: card.answers } : {}),
          },
        )
      }
    }
  } else if (outline && o.book) {
    // Chapters for the book's length, each beat opening the chapter where it falls (beatOutline).
    // The beat's text is no synopsis: the scene's description stays the writer's, and shows the
    // beat's text until they write one.
    const target = o.target ?? v.project.goals?.target ?? plan.target ?? null
    const shape = beatOutline(o.book, {
      target,
      chapterWords: genreDef(t.genre)?.chapterWords ?? CHAPTER_WORDS_DEFAULT,
      parts: genreDef(t.genre)?.parts ?? PARTS_DEFAULT,
    })
    const parts = new Map<number, BinderNode>()
    let n = 0
    for (const ch of shape.chapters) {
      let parent = v.manuscript
      if (ch.part !== null) {
        // Named as Shiro names parts, "Part 2": an act's name ("Falling in love") is a craft
        // word for the Structure board, not a title the book prints.
        if (!parts.has(ch.part))
          parts.set(ch.part, await folder(v.manuscript, partTitle(lang, parts.size + 1), true))
        parent = parts.get(ch.part)!
      }
      const chapter = await folder(parent, v.chapterTitle(++n))
      const shared = turn()
      for (let i = 0; i < SCENES_PER_CHAPTER; i++) {
        const beat = i === 0 ? ch.beats[0] : undefined
        // Every scene the outline makes has a slot (docs/templates/README.md, “Slots”): its
        // beat's, else its place, so Save project as template tells it from the writer's own.
        // Named as the book names its new scenes, "1" or "Scene 1", and numbered with them.
        const named = v.newSceneName(chapter.id)
        await scene(chapter, named.title, {
          ...named.meta,
          ...shared,
          ...(beat
            ? { structure_beat: beat.name, slot: slotFrom('beat', beat.name) }
            : { slot: `outline.${n}.${i + 1}` }),
        })
      }
    }
  } else {
    const ch = await folder(v.manuscript, o.starter.chapter)
    const named = o.starter.scene ? { title: o.starter.scene, meta: {} } : v.newSceneName(ch.id)
    await scene(ch, named.title, { ...named.meta, ...turn(), slot: 'outline.1.1' })
  }
  await makeTemplateNotes(v, plan.notes, { textTemplates, cast, noteText: plan.noteText })
  // The process it follows starts with the book, the note of each of its steps made now as the
  // process makes them (`openStep`): the template's notes and the process's are the same notes.
  await followTemplateProcess(v, t)
}

/** The process a book template follows, in a language; null for none. */
export function templateProcess(
  t: Pick<BookTemplate, 'process'>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
) {
  return (t.process && builtinProcesses(language).find((p) => p.id === t.process)) || null
}

/**
 * The titles of the notes a book template's process makes, as `openStep` names them ("1. One
 * sentence"): what the title page lists among the notes the book starts with.
 */
export function processNoteTitles(
  t: Pick<BookTemplate, 'process'>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
) {
  const p = templateProcess(t, language)
  return p ? p.steps.flatMap((s, i) => (s.into === 'note' ? [`${i + 1}. ${s.name}`] : [])) : []
}

/**
 * The note template a note was made from, kept in its front matter (`template`), so Save project
 * as template names it again and the next book's note is made from it (docs/templates/README.md,
 * “Save project as template”).
 */
export const noteTemplateMeta = (t: { id: string } | null | undefined): { template?: string } =>
  t ? { template: t.id } : {}

/**
 * What a book template sets of the book besides its structures, outline and cast: its keywords
 * (`labels.yaml`), its words for chapter and scene and its goals beyond the target (`template.md`),
 * and its Scene details layout (`outline.yaml`). Keywords join the book's own; the rest is set
 * only where the template says.
 */
async function applyBookSettings(v: Vault, t: BookTemplate): Promise<void> {
  const keywords = keywordsFor(v.project)
  const fresh = (t.keywords ?? []).filter(
    (k) => !keywords.some((x) => x.name.toLowerCase() === k.name.toLowerCase()),
  )
  await v.saveProject({
    ...(fresh.length ? { keywords: [...keywords, ...fresh] } : {}),
    ...(t.names ? { names: { ...v.project.names, ...t.names } } : {}),
    ...(t.details ? { details: t.details } : {}),
    ...(t.goals ? { goals: { ...v.project.goals, ...t.goals } } : {}),
  })
}

/** Colours of the outline's lanes, in order: the romance first. */
const LANE_COLORS: LabelColor[] = ['vermilion', 'ochre', 'indigo', 'moss', 'plum', 'slate']

/** What a property shows on: its `on`, scenes when it has none. */
const shownOn = (f: Pick<SceneFieldDef, 'on'>): string[] => (f.on?.length ? f.on : ['scene'])

/**
 * The outline's scene fields after the book's, a key once: the first of a key keeps its type and
 * name, and shows on every kind any of them shows on (docs/templates/README.md,
 * “Fields and properties”).
 */
function mergedFields(had: SceneFieldDef[] | undefined, add: SceneFieldDef[]): SceneFieldDef[] {
  const out = [...(had ?? [])]
  for (const f of add) {
    const i = out.findIndex((x) => x.key === f.key)
    if (i < 0) {
      out.push(f)
      continue
    }
    const on = shownOn(out[i]!)
    const more = shownOn(f).filter((k) => !on.includes(k))
    if (more.length) out[i] = { ...out[i]!, on: [...on, ...more] }
  }
  return out
}

/**
 * The properties a book template brings (docs/templates/README.md, “Fields and properties”): its
 * outline's scene fields and properties, its kinds', and the typed fields of the entry templates
 * given (those the book gets), each key once, the first winning.
 */
function templateProperties(t: BookTemplate, templates: readonly ItemTemplate[]): SceneFieldDef[] {
  const entries = templates.filter((x): x is EntryTemplate => x.kind === 'entry')
  return mergedFields(
    [],
    [
      ...t.fields,
      ...t.kinds.flatMap((k) => k.properties),
      ...entries.flatMap((x) => entryProperties(withBase(x, templates))),
    ],
  )
}

/** An entry template's typed fields, as the properties of the book they become. */
export const entryProperties = (t: EntryTemplate): SceneFieldDef[] =>
  t.fields.flatMap((f) => (f.property ? [f.property] : []))

/**
 * The properties of `add` the book lacks, by key and kind (docs/templates/README.md,
 * “Fields and properties”), its series' included: one whose key it has none of, whole; one whose
 * key it has on other kinds, as the book's with those kinds added, its type and name kept. A
 * series' property extended this way becomes the book's own, which takes its place in this book.
 */
function missingProperties(v: Vault, add: SceneFieldDef[]): SceneFieldDef[] {
  const have = new Map(fieldsOf(v, 'all').map((f) => [f.key, f]))
  return mergedFields([], add).flatMap((f) => {
    const had = have.get(f.key)
    if (!had) return [f]
    const on = shownOn(had)
    const more = shownOn(f).filter((k) => !on.includes(k))
    return more.length ? [{ ...fieldData(had), on: [...on, ...more] }] : []
  })
}

/** Adds the properties of `add` the book lacks by key and kind; one it has keeps its type. */
async function addProperties(v: Vault, add: SceneFieldDef[]): Promise<string[]> {
  const fresh = missingProperties(v, add)
  if (fresh.length)
    await v.saveProject({ fields: mergedFields(v.project.fields, fresh.map(fieldData)) })
  return fresh.map((f) => f.key)
}

/**
 * The first time entry templates are used in a book (docs/templates/README.md,
 * “Fields and properties”), their typed fields become the book's properties on their kind: each
 * added by key when the book lacks it, never replacing one it has. Returns the keys added. Used
 * wherever an entry is made from a template; a book made from a book template adds its
 * subtemplates' at once.
 */
export async function addTemplateProperties(
  v: Vault,
  templates: readonly EntryTemplate[],
): Promise<string[]> {
  return addProperties(v, templates.flatMap(entryProperties))
}

/** A note's body with the writer's answer in place of its first prompt (`into: note.premise`). */
function answerIn(body: string, answers: readonly string[]): string {
  const paras = body.split(/\n[ \t]*\n/)
  const prompts = paras.flatMap((p, i) => (promptOf(p) !== null ? [i] : []))
  const before: string[] = []
  answers.forEach((a, n) => {
    if (!a) return
    const i = prompts[n]
    if (i === undefined) before.push(a)
    else paras[i] = a
  })
  return `${[...before, ...paras].join('\n\n').trim()}\n`
}

/**
 * The scene after a card that has no neighbour in its chapter: the lead takes in what just
 * happened and decides what now (`cardOutline`).
 */
function reactionStep(
  card: OutlineCard,
  names: Map<string, string>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  pov: string,
): SequenceScene {
  const name = fillNames(card.name, names)
  if (lang === 'fr')
    return {
      name: `${name}, après`,
      text: pov
        ? `Ce qui vient d’arriver, vécu par ${pov}, et ce qui change maintenant.`
        : 'Ce qui vient d’arriver, et ce qui change maintenant.',
    }
  if (lang === 'de')
    return {
      name: `Nach: ${name}`,
      text: pov
        ? `Was gerade geschehen ist, wie ${pov} es erlebt, und was sich jetzt ändert.`
        : 'Was gerade geschehen ist, und was sich jetzt ändert.',
    }
  if (lang === 'es')
    return {
      name: `Después: ${name}`,
      text: pov
        ? `Lo que acaba de pasar, tal como lo vive ${pov}, y lo que cambia ahora.`
        : 'Lo que acaba de pasar, y lo que cambia ahora.',
    }
  if (lang === 'hi')
    return {
      name: `${name} के बाद`,
      text: pov
        ? `अभी जो हुआ, ${pov} की नज़र से, और अब क्या बदलता है।`
        : 'अभी जो हुआ, और अब क्या बदलता है।',
    }
  if (lang === 'ja')
    return {
      name: `${name}のあと`,
      text: pov
        ? `いま起きたことを${pov}がどう受け止めるか、そしてここから何が変わるか。`
        : 'いま起きたこと、そしてここから何が変わるか。',
    }
  return {
    // The card's own words take a small letter, never a name the cast gave it ("After Bram stirs").
    name: `After ${fillNames(lowerFirst(card.name), names)}`,
    text: pov
      ? `What just happened, as ${pov} lives it, and what changes now.`
      : 'What just happened, and what changes now.',
  }
}

/** "First kiss" → "first kiss", leaving a name ("Nell’s lie") as it is. */
function lowerFirst(s: string): string {
  return /^[A-Z][a-z]/.test(s) && !/[’']s\b/.test(s.split(' ')[0]!)
    ? s[0]!.toLowerCase() + s.slice(1)
    : s
}

/** What a card's tips are called, in the book's language. */
const CARD_WORDS = {
  en: { expect: 'Readers expect', trap: 'Trap', pivot: 'If it stalls' },
  fr: { expect: 'Les lecteurs attendent', trap: 'Piège', pivot: 'Si ça bloque' },
  de: { expect: 'Leser erwarten', trap: 'Falle', pivot: 'Wenn es hakt' },
  es: { expect: 'Los lectores esperan', trap: 'Trampa', pivot: 'Si se atasca' },
  hi: { expect: 'पाठक उम्मीद करते हैं', trap: 'जाल', pivot: 'अगर अटक जाए' },
  ja: { expect: '読者が期待すること', trap: '落とし穴', pivot: '行き詰まったら' },
} as const

/**
 * A tip a beat card left (“Trap: …”), told from a template's by its kind, in any of the languages
 * a card writes: the scene's plan shows where each tip comes from.
 */
export function isCardTip(text: string): boolean {
  const kind = tipParts(text).kind.toLowerCase()
  return (
    !!kind &&
    Object.values(CARD_WORDS).some((w) => Object.values(w).some((x) => x.toLowerCase() === kind))
  )
}

/**
 * A card's guidance as prompts, which become the scene's tips (plannedScene): what readers expect,
 * the trap and what to try when it stalls. What it must do is the scene's aim, its description.
 */
export function cardPrompts(
  card: OutlineCard,
  names: Map<string, string>,
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): string {
  const w = CARD_WORDS[lang]
  // Japanese takes the full-width colon; `tipParts` still needs the space after it to find the kind.
  const sep = lang === 'fr' ? ' : ' : lang === 'ja' ? '： ' : ': '
  const lines = (['expect', 'trap', 'pivot'] as const).flatMap((k) =>
    card[k] ? [promptMarkdown(`${w[k]}${sep}${fillNames(card[k]!, names)}`)] : [],
  )
  return lines.length ? `${lines.join('\n\n')}\n\n` : ''
}

/**
 * What a book keeps of its setup in `project.json` (`setup`): the answers it was set up with, so
 * Settings › Book › Setup can open them again, and the scenes readers of its genre count on, so the
 * genre's checks can find them (by slot) and know where they should fall.
 */
export interface SetupState {
  answers: Record<string, string>
  promises: { slot: string; name: string; at: number }[]
}

/** The reader's contract of a book template: the cards it marks as promises, where they should fall. */
export function readerPromises(
  t: BookTemplate,
  book: BookStructure | null,
  answers: Record<string, string> = {},
): SetupState['promises'] {
  const names = castNames(t, answers)
  return beatCards(t, book, answers)
    .filter((c) => c.promise)
    .map((c) => ({ slot: `beat.${c.id}`, name: fillNames(c.name, names), at: c.at }))
}

/** The setup a book keeps, or null for a book that has none. */
export function setupOf(p: { [key: string]: unknown }): SetupState | null {
  const k = p.setup as Partial<SetupState> | undefined
  if (!k || typeof k !== 'object' || !k.answers || typeof k.answers !== 'object') return null
  return {
    answers: Object.fromEntries(
      Object.entries(k.answers).filter((e): e is [string, string] => typeof e[1] === 'string'),
    ),
    promises: Array.isArray(k.promises)
      ? k.promises.filter(
          (x): x is SetupState['promises'][number] =>
            !!x &&
            typeof x.slot === 'string' &&
            typeof x.name === 'string' &&
            typeof x.at === 'number',
        )
      : [],
  }
}

/** What Add from a template changes in a book, before it does. */
export interface TemplateAdditions {
  cast: CastPlan[]
  notes: NotePlan[]
  labels: LabelDef[]
  extensions: ExtensionId[]
  /**
   * The template's subtemplates (for these answers) the book has none of by id, in its
   * `Templates/`: each is copied with both languages.
   */
  templates: ItemTemplate[]
  /**
   * The template's defaults (for these answers) where the book has none, so the interface can
   * offer them (docs/templates/README.md, “Add from a template”). Not saved: `setTemplateDefault`
   * saves one.
   */
  defaults: TemplateDefaults
  /** The template's book structure, when the book has none yet. */
  structure: string | null
  sceneStructure: string | null
  /**
   * The kinds it brings (`kinds/`) the book has none of by id (docs/templates/README.md, “Kinds”):
   * written to its `.shiro/kinds/`.
   */
  kinds: TemplateKindDef[]
  /**
   * Its scene fields and properties the book doesn't have yet by key, its kinds' and its new
   * entry templates' typed fields among them; then its lanes (as the book's plotlines) and
   * statuses the book doesn't have yet.
   */
  fields: SceneFieldDef[]
  lanes: string[]
  statuses: string[]
  /** Its keywords the book doesn't have yet, by name, with their colours. */
  keywords: KeywordDef[]
  /** The compile presets it sets that the book has no settings for yet. */
  compile: PresetId[]
  /** Its editions the book has none of by id, and the styles it carries the book lacks (4.8). */
  editions: TemplateEdition[]
  styles: ExportStyle[]
  /** Its target length, when the book has none. */
  target: number | null
  /**
   * A book made from the template, set up again (Settings › Book › Setup): the beat cards its new answers
   * add, which it has no scene for yet; they come in as chapters where they fall.
   */
  cards: OutlineCard[]
  /** Its cast still named as the template named them, and the new names the answers give. */
  renames: { slot: string; id: string; from: string; to: string }[]
  /**
   * Whether the book has nothing of the writer's yet, so the template makes it, its outline
   * included, as a new book from it (docs/templates/README.md, “Add from a template”).
   */
  makes: boolean
}

/** The slots a book's notes and entries already fill, so a template never adds the same one twice. */
async function slotsIn(v: Vault, open?: World): Promise<Set<string>> {
  const out = new Set<string>()
  const walk = (n: BinderNode) => {
    if (typeof n.meta.slot === 'string') out.add(n.meta.slot)
    n.children.forEach(walk)
  }
  walk(v.notes)
  walk(v.manuscript)
  const world = open ?? (await World.open(v.fs, rootOf(v)))
  for (const e of world.list()) if (typeof e.data.slot === 'string') out.add(e.data.slot)
  return out
}

/**
 * What adding a book template to a book that already exists would add (Add from a template): the cast,
 * notes, labels, kinds and subtemplates it doesn't have yet (by id), the defaults it has none of
 * (offered, not saved), and the structures when it has none. Its chapters and text are never
 * touched.
 */
export async function templateAdditions(
  v: Vault,
  t: BookTemplate,
  answers: Record<string, string> = {},
  world?: World,
  book?: BookStructure | null,
): Promise<TemplateAdditions> {
  const plan = resolvedPlan(t, answers)
  const have = await slotsIn(v, world)
  // Set up again: the book was made from this template, and keeps the answers it was made with.
  const state = v.project.template === t.id ? setupOf(v.project) : null
  const cards =
    state && t.start === 'beats'
      ? beatCards(t, book ?? null, answers).filter((c) => !have.has(`beat.${c.id}`))
      : []
  const renames: TemplateAdditions['renames'] = []
  if (state) {
    const was = castNames(t, state.answers)
    const now = castNames(t, answers)
    const w = world ?? (await World.open(v.fs, rootOf(v)))
    for (const e of w.list()) {
      const slot = typeof e.data.slot === 'string' ? e.data.slot : ''
      const to = now.get(slot)
      if (to && to !== e.name && was.get(slot) === e.name)
        renames.push({ slot, id: e.id, from: e.name, to })
    }
  }
  const labels = (Array.isArray(v.project.labels) ? v.project.labels : []).map((l) => l.name)
  // A lane is the book's already under its name now, or under the name the book was set up with.
  const plotlines = new Set(plotlinesFor(v.project).map((l) => l.name))
  const named = [castNames(t, answers), ...(state ? [castNames(t, state.answers)] : [])]
  const statuses = statusesFor(v.project)
  const compile: PresetId[] = []
  for (const id of Object.keys(t.compile) as PresetId[])
    if (!(await v.fs.exists(presetPath(id)))) compile.push(id)
  const on = extensionsOn(v.project, v.series)
  // The book has a template by id when it has either language of it.
  const own = new Set<string>()
  for (const [kind, dir] of Object.entries(TEMPLATE_DIRS))
    if (await v.fs.exists(dir))
      for (const e of await v.fs.list(dir)) {
        const f = templateFileName(e.name)
        if (e.kind === 'file' && f) own.add(`${kind}:${f.id}`)
      }
  const templates = chosenTemplates(t, answers).filter((it) => !own.has(`${it.kind}:${it.id}`))
  const kinds = new Set((await readCustomKinds((world ?? v).fs)).map((k) => k.id))
  return {
    cast: plan.cast.filter((c) => !c.slot || !have.has(c.slot)),
    // Found by slot alone (docs/templates/README.md, “Slots”): a note the writer renamed is
    // still the template's, and one of theirs of the same title is not.
    notes: plan.notes.filter((n) => !have.has(n.slot ?? slotFrom('note', n.template ?? n.title))),
    labels: plan.labels.filter((l) => !labels.includes(l.name)),
    extensions: templateExtensions(t, answers).filter((k) => !on.includes(k)),
    templates,
    kinds: t.kinds.filter((k) => !kinds.has(k.id)),
    defaults: missingDefaults(templateDefaultsOf(v.project), chosenDefaults(t, answers)),
    structure: typeof v.project.structure === 'string' && v.project.structure ? null : t.structure,
    sceneStructure:
      typeof v.project.scene_structure === 'string' && v.project.scene_structure
        ? null
        : t.sceneStructure,
    fields: missingProperties(v, templateProperties(t, templates)),
    lanes: t.lanes
      .filter((l) => !named.some((n) => plotlines.has(fillNames(l.name, n))))
      .map((l) => fillNames(l.name, named[0]!)),
    statuses: (t.statuses ?? []).filter((x) => !statuses.includes(x)),
    keywords: (t.keywords ?? []).filter(
      (k) => !keywordsFor(v.project).some((x) => x.name.toLowerCase() === k.name.toLowerCase()),
    ),
    compile,
    ...(await missingCompile(v, t)),
    target: v.project.goals?.target ? null : plan.target,
    cards,
    renames,
    // Fiction to non-fiction would move its World to Research: such a book is added to.
    makes: (v.project.fiction ?? true) === t.fiction && (await isEmptyBook(v)),
  }
}

/**
 * Adds a book template to a book that already exists: what `templateAdditions` lists, and nothing
 * else. The book's chapters, scenes and text stay as they are.
 */
async function addFromTemplateNow(
  v: Vault,
  o: {
    template: BookTemplate
    answers?: Record<string, string>
    available?: ItemTemplate[]
    book?: BookStructure | null
    scene?: SceneStructure | null
    /** The book's World as the app holds it open (a series' shared one), so it sees the cast. */
    world?: World
    /**
     * What's new (docs/templates/README.md, “What's new”): only what the writer switched on of the
     * additions.
     */
    pick?: (all: TemplateAdditions) => TemplateAdditions
    /**
     * Makes the book from the template even when it is not empty any more: a book With AI set up,
     * whose uploads and braindump came first (docs/start-with-ai, "Make the book"), while its
     * manuscript is the starter chapter alone; otherwise the template is added to the book.
     */
    makes?: boolean
    /** The outline's depth, over the template's own (With AI: `structure`). */
    start?: TemplateStart
    /** With AI: Shiro writes the outline, so the template's own chapters are not made. */
    shiroOutlines?: boolean
    /** The book's length, over the template's and its answers'. */
    target?: number | null
  },
): Promise<TemplateAdditions> {
  const t = o.template
  const all = await templateAdditions(v, t, o.answers, o.world, o.book)
  const add = o.pick ? o.pick(all) : all
  const state = v.project.template === t.id ? setupOf(v.project) : null
  // One path (docs/templates/README.md, “Add from a template”): a book with nothing of the writer's
  // yet is made from the template, outline included, exactly as a new book from it; its empty
  // starter chapter goes. Set up again and What's new then work on it as on any book made from a
  // template.
  // With AI's book is made from the template only while its manuscript is the starter alone: a
  // skeleton of the writer's own chapters stays, and the template is added to it.
  // Made a second time (Make the book again after a stop), the book has the template already:
  // it is added to, so nothing it made is made twice.
  if (!o.pick && (o.makes ? starterAlone(v) && v.project.template !== t.id : all.makes)) {
    // The empty starter chapter goes to the trash, where Undo finds it, and the book is the kind
    // of book the template makes: its genre, format, shape and readers.
    for (const n of [...v.manuscript.children]) await v.trash(n.id)
    const kind = templateBook(t)
    await v.saveProject({
      genre: kind.genre,
      format: kind.format,
      shape: kind.shape,
      audience: kind.audience ?? undefined,
    })
    // The structures the book has stay, as Add from a template leaves them; the template's are
    // taken where it has none.
    await applyBookTemplate(v, {
      template: t,
      book: all.structure ? (o.book ?? null) : await bookStructureOf(v),
      scene: o.scene ?? null,
      keepSceneStructure: !all.sceneStructure,
      ...(o.world ? { world: o.world } : {}),
      target: o.target ?? v.project.goals?.target ?? resolvedPlan(t, o.answers).target ?? null,
      start: o.start ?? t.start,
      starter: { chapter: v.chapterTitle(1) },
      ...(o.shiroOutlines ? { shiroOutlines: true } : {}),
      ...(o.available ? { available: o.available } : {}),
      ...(o.answers ? { answers: o.answers } : {}),
    })
    await (await import('../pages')).setUpPages(v)
    return all
  }
  const existing = Array.isArray(v.project.labels) ? v.project.labels : []
  // Lanes and statuses join the book's own, the defaults it shows included: none is replaced.
  const plotlines = plotlinesFor(v.project)
  await v.saveProject({
    ...(add.labels.length ? { labels: [...existing, ...add.labels] } : {}),
    ...(add.extensions.length
      ? { extensions: [...extensionsOn(v.project), ...add.extensions] }
      : {}),
    ...(add.fields.length ? { fields: mergedFields(v.project.fields, add.fields) } : {}),
    ...(add.lanes.length
      ? {
          plotlines: [
            ...plotlines,
            ...add.lanes.map((name, i) => ({
              name,
              color: LANE_COLORS[(plotlines.length + i) % LANE_COLORS.length]!,
            })),
          ],
        }
      : {}),
    ...(add.statuses.length ? { statuses: [...statusesFor(v.project), ...add.statuses] } : {}),
    ...(add.keywords.length ? { keywords: [...keywordsFor(v.project), ...add.keywords] } : {}),
    ...(add.target ? { goals: { ...v.project.goals, target: add.target } } : {}),
  })
  await writeTemplateCompile(v, {
    presets: Object.fromEntries(add.compile.map((id) => [id, t.compile[id]!])),
    editions: add.editions,
    styles: add.styles,
  })
  for (const it of add.templates) await writeOwnTemplate(v, it)
  await addCustomKinds((o.world ?? v).fs, add.kinds)
  if (add.structure && o.book) await setBookStructure(v, o.book)
  if (add.sceneStructure && o.scene) await setDefaultSceneStructure(v, o.scene)
  const textTemplates = [...t.templates, ...(o.available ?? [])]
  await createCast(
    v,
    add.cast,
    textTemplates.filter((x): x is EntryTemplate => x.kind === 'entry'),
    new Set(),
    o.world,
  )
  // The notes, the process and the turns of point of view, as creation makes them
  // (docs/templates/README.md, “Add from a template”): one path, whether the template makes the
  // book or is added.
  const plan = resolvedPlan(t, o.answers)
  const cast = await castBySlot(v, o.world)
  await makeTemplateNotes(v, add.notes, { textTemplates, cast, noteText: plan.noteText })
  await followTemplateProcess(v, t)
  if (plan.pov.length && !povTurnsOf(v.project).length) await v.saveProject({ pov_turns: plan.pov })
  // Publish opens on the template's first edition, when adding it brought that edition and the
  // book has not chosen one.
  const first = t.editions[0]
  if (first && add.editions.some((e) => e.id === first.id) && !v.project.publish)
    await v.saveProject({ publish: { ...readPublish(v.project), preset: first.id } })
  if (add.renames.length && state)
    await renameTemplateCast(v, t, add.renames, {
      world: o.world ?? (await World.open(v.fs, rootOf(v))),
      was: state.answers,
      now: o.answers ?? {},
      book: o.book ?? null,
    })
  // With AI's outline is Shiro's, kept from its own page: none of the template's cards.
  if (add.cards.length && !o.shiroOutlines)
    await addCards(v, t, add.cards, o.answers ?? {}, o.book ?? null, o.available ?? [], o.world, {
      was: state?.answers ?? null,
    })
  if (state) {
    // The answers the template was set up with again, and its reader's contract as they make it.
    await v.saveProject({
      setup: {
        // Merged, never replaced (docs/templates/README.md, “Set up again”): a question this
        // version no longer asks keeps its answer, unshown.
        answers: {
          ...state.answers,
          ...Object.fromEntries(t.ask.map((q) => [q.id, o.answers?.[q.id] ?? q.default])),
          ...(o.answers?.at ? { at: o.answers.at } : {}),
        },
        // The promises of the cards it has: a card left out is no promise yet.
        promises: readerPromises(t, o.book ?? null, o.answers).filter(
          (p) =>
            !o.pick ||
            state.promises.some((x) => x.slot === p.slot) ||
            add.cards.some((c) => p.slot === `beat.${c.id}`),
        ),
      } satisfies SetupState,
    })
  }
  // The pages its kind has before and after the story, as a book made from it has (pages.ts).
  await (await import('../pages')).setUpPages(v)
  return add
}

/**
 * Renames the cast members a template named and the writer did not (Set up again with other
 * names, docs/templates/README.md, “Set up again”), as the World renames an entry for the writer:
 * its links everywhere (`relink`), and every place the book names it plainly, its scenes' points of
 * view, the book's cast, the lanes named after it, and the titles the template made with the old
 * name that the writer has not changed. Nothing the writer wrote is touched.
 */
async function renameTemplateCast(
  v: Vault,
  t: BookTemplate,
  renames: TemplateAdditions['renames'],
  o: {
    world: World
    was: Record<string, string>
    now: Record<string, string>
    book: BookStructure | null
  },
): Promise<void> {
  const to = new Map(renames.map((r) => [r.from, r.to]))
  for (const r of renames) {
    const e = o.world.get(r.id)
    if (!e) continue
    const from = namesOf({ title: e.name, path: e.path })
    await o.world.rename(r.id, r.to)
    await relink(v, o.world, from, r.to)
  }
  for (const n of v.scenes())
    if (typeof n.meta.pov === 'string' && to.has(n.meta.pov))
      await v.updateMeta(n.id, { pov: to.get(n.meta.pov) })
  const cast = readCast(v.project.cast)
  if (cast.some((c) => to.has(c.entry)))
    await v.saveProject({
      cast: cast.map((c) => (to.has(c.entry) ? { ...c, entry: to.get(c.entry)! } : c)),
    })
  // The template's names before and after, by slot, for its lanes and its titles: only those
  // renamed change; a name the writer gave stays as the titles have it.
  const was = new Map(castNames(t, o.was))
  const now = new Map(was)
  for (const r of renames) {
    was.set(r.slot, r.from)
    now.set(r.slot, r.to)
  }
  const lanes = t.lanes
    .map((l) => ({ from: fillNames(l.name, was), to: fillNames(l.name, now) }))
    .filter((l) => l.from !== l.to)
  if (lanes.length) {
    const renamed = new Map(lanes.map((l) => [l.from, l.to]))
    const plotlines = plotlinesFor(v.project)
    if (plotlines.some((p) => renamed.has(p.name)))
      await v.saveProject({
        plotlines: plotlines.map((p) =>
          renamed.has(p.name) ? { ...p, name: renamed.get(p.name)! } : p,
        ),
      })
    for (const n of v.scenes()) {
      const list = Array.isArray(n.meta.plotlines) ? (n.meta.plotlines as unknown[]) : []
      if (list.some((x) => typeof x === 'string' && renamed.has(x)))
        await v.updateMeta(n.id, {
          plotlines: list.map((x) => (typeof x === 'string' ? (renamed.get(x) ?? x) : x)),
        })
    }
  }
  // The titles the cards gave their scenes, where the writer kept them.
  const lang = langOf(v.project.language)
  const titles = new Map<string, { from: string; to: string }>()
  for (const card of beatCards(t, o.book, o.was)) {
    const steps: (SequenceScene | 'reaction' | undefined)[] = [
      undefined,
      ...(card.before ?? []),
      ...(card.after ?? []),
      'reaction',
    ]
    for (const step of steps) {
      const name =
        step === 'reaction'
          ? (n: Map<string, string>) => reactionStep(card, n, lang, '').name
          : (n: Map<string, string>) => fillNames(step ? step.name : card.name, n)
      titles.set(cardSceneSlot(card, step), { from: name(was), to: name(now) })
    }
  }
  for (const n of v.scenes()) {
    const slot = typeof n.meta.slot === 'string' ? n.meta.slot : ''
    const title = titles.get(slot)
    if (title && title.from !== title.to && n.title === title.from) await v.rename(n.id, title.to)
  }
}

/** The files of a template action history keeps: text, never a font or an image. */
const TEMPLATE_TEXT = /\.(md|json|ya?ml|css|txt|fountain)$/i

/** Where a template action writes besides the binder and the World, as history keeps it. */
const TEMPLATE_PLACES = [
  'Templates',
  '.shiro/compile',
  '.shiro/styles',
  '.shiro/kinds',
  '.shiro/structures',
]

/**
 * A template action as one entry of the book's history (docs/templates/README.md, “History”): what
 * it makes in the binder and the World, the files it writes under `Templates/` and `.shiro/`, and
 * the settings it changes, all undone together.
 */
export async function templateAction<T>(
  v: Vault,
  t: { id: string; name: string },
  fn: () => Promise<T>,
  world?: World,
): Promise<T> {
  // An action inside another (What's new adds from its template) is part of it.
  if (inTemplateAction.has(v)) return fn()
  // Its World's entries are this book's history too, as the app has them.
  const attach = world && !world.history
  if (attach) world.history = v.history
  try {
    inTemplateAction.add(v)
    return await v.history.batch({ what: 'template', label: t.name }, async () => {
      // What the action wrote, as text; never stops the action (history never does).
      const files = async (): Promise<Map<string, string> | null> => {
        if (!v.history.enabled) return null
        try {
          const out = new Map<string, string>()
          const walk = async (dir: string) => {
            if (!(await v.fs.exists(dir))) return
            for (const e of await v.fs.list(dir)) {
              const path = `${dir}/${e.name}`
              if (e.kind === 'file') {
                if (TEMPLATE_TEXT.test(e.name)) out.set(path, await v.fs.read(path))
              } else await walk(path)
            }
          }
          for (const dir of TEMPLATE_PLACES) await walk(dir)
          const editions = '.shiro/editions.json'
          if (await v.fs.exists(editions)) out.set(editions, await v.fs.read(editions))
          return out
        } catch {
          return null
        }
      }
      const before = await files()
      const settings = JSON.parse(JSON.stringify(v.project)) as Record<string, unknown>
      const out = await fn()
      const after = before && (await files())
      if (!before || !after) return out
      const changed = [...new Set([...before.keys(), ...after.keys()])]
        .filter((path) => before.get(path) !== after.get(path))
        .map((path) => ({
          path,
          before: before.get(path) ?? null,
          after: after.get(path) ?? null,
        }))
      const now = v.project as Record<string, unknown>
      const keys = [...new Set([...Object.keys(settings), ...Object.keys(now)])].filter(
        (k) => JSON.stringify(settings[k]) !== JSON.stringify(now[k]),
      )
      await v.history.template(
        t.id,
        t.name,
        changed,
        keys.length
          ? {
              before: Object.fromEntries(keys.map((k) => [k, settings[k]])),
              after: Object.fromEntries(keys.map((k) => [k, now[k]])),
            }
          : null,
      )
      return out
    })
  } finally {
    inTemplateAction.delete(v)
    if (attach) world.history = null
  }
}

/** The books a template action is under way in. */
const inTemplateAction = new WeakSet<Vault>()

/** Add from a template, Set up again: one entry of the book's history, undone whole (2.9). */
export function addFromTemplate(
  v: Vault,
  o: Parameters<typeof addFromTemplateNow>[1],
): Promise<TemplateAdditions> {
  return templateAction(v, o.template, () => addFromTemplateNow(v, o), o.world)
}

/** New chapter from a chapter template: one entry of the book's history, undone whole (2.9). */
export function createChapterFromTemplate(
  v: Vault,
  asked: ChapterTemplate | null,
  at: ChapterPlace,
  o: ChapterOptions = {},
): Promise<ChapterFromTemplate> {
  return templateAction(
    v,
    asked ?? { id: 'chapter', name: '' },
    () => createChapterFromTemplateNow(v, asked, at, o),
    o.world,
  )
}

/** Where a scene sits in the book, as a fraction of it: its place among the scenes. */
function scenesInOrder(v: Vault): { node: BinderNode; chapter: BinderNode }[] {
  const out: { node: BinderNode; chapter: BinderNode }[] = []
  const walk = (n: BinderNode, parent: BinderNode) => {
    if (n.kind === 'folder') n.children.forEach((c) => walk(c, n))
    else out.push({ node: n, chapter: parent })
  }
  v.manuscript.children.forEach((c) => walk(c, v.manuscript))
  return out
}

/**
 * The cards a template set up again adds to a book made from it: each a chapter of its own (the card,
 * its sequence, or the scene after it when it has none), right
 * after the chapter of the card before it, or before the chapter of the card after it; a card
 * with neither in the book goes where it falls by its place. Nothing in the book moves.
 */
async function addCards(
  v: Vault,
  t: BookTemplate,
  cards: OutlineCard[],
  answers: Record<string, string>,
  book: BookStructure | null,
  available: ItemTemplate[],
  world?: World,
  o: {
    /** The answers the book was set up with: a card it had then goes back in its chapter. */
    was?: Record<string, string> | null
  } = {},
): Promise<void> {
  const names = withBookNames(v, castNames(t, answers))
  // The book's cast as it is named now, for the scene templates' points of view and variables.
  const cast = await castBySlot(v, world)
  const all = beatCards(t, book, answers)
  const lanes = t.lanes.map((l) => ({ ...l, name: fillNames(l.name, names) }))
  const lang = langOf(v.project.language)
  // A card's scene template is the template's own, else one of the library's, as at creation.
  const textTemplates = [...t.templates, ...available]
  const find = (id?: string) =>
    id
      ? (textTemplates.find((x) => x.kind === 'scene' && x.id === id) as TextTemplate | undefined)
      : undefined
  // In a book with parts, a card's part is the one its place falls in, as at creation.
  const starts = cardPartStarts(book, genreDef(t.genre)?.parts ?? PARTS_DEFAULT)
  const partOf = (c: OutlineCard) => starts.filter((s) => c.at >= s).length
  // The chapters as the book was made, with the answers it was set up with: a card made then
  // goes back in the chapter it was in, beside the scenes that share it. A card new with these
  // answers is a chapter of its own, as the book was never laid out with it.
  const layout = o.was
    ? cardOutline(beatCards(t, book, o.was), {
        povs: resolvedPlan(t, o.was).pov.filter((x) => castNames(t, o.was!).has(x)),
        parts: starts,
      })
    : []
  // A card's own scenes in the order creation makes them: its sequence before it, the card, the
  // sequence after it, and the scene after a card alone.
  const ownScenes = (card: OutlineCard): CardScenePlan[] => [
    ...(card.before ?? []).map((step) => ({ card, step })),
    { card },
    ...(card.after ?? []).map((step) => ({ card, step })),
    ...(1 + (card.before?.length ?? 0) + (card.after?.length ?? 0) < CARD_CHAPTER_SCENES.min
      ? [{ card, reaction: true as const }]
      : []),
  ]
  for (const card of cards) {
    const placed = scenesInOrder(v)
    const at = all.findIndex((c) => c.id === card.id)
    const slotOf = (n: BinderNode) => (typeof n.meta.slot === 'string' ? n.meta.slot : '')
    // The chapter the card fell in when the book was made, as creation lays the cards out
    // (cardOutline): its scenes in order, the card's own, its sequence's, the scene after a card
    // alone, and other cards' that share it (docs/templates/README.md, “Slots”). Only the card's
    // that the book does not have are made; a scene the writer kept stays, and is not made again.
    const planned = layout.find((ch) =>
      ch.scenes.some((x) => x.card.id === card.id && !x.step && !x.reaction),
    )
    const order: {
      slot: string
      mine: boolean
      card: OutlineCard
      step?: SequenceScene | 'reaction'
    }[] = (planned?.scenes ?? ownScenes(card)).map((x) => ({
      slot: cardSceneSlot(x.card, x.step ?? (x.reaction ? 'reaction' : undefined)),
      mine: x.card.id === card.id,
      card: x.card,
      ...(x.step ? { step: x.step } : x.reaction ? { step: 'reaction' as const } : {}),
    }))
    const home = order
      .map((o) => placed.find((x) => slotOf(x.node) === o.slot))
      .find((x) => x !== undefined)
    let chapter: BinderNode
    if (home) chapter = home.chapter
    else {
      const neighbour = (list: OutlineCard[]) =>
        list
          .map((c) => {
            const p = placed.find((x) => slotOf(x.node) === cardSceneSlot(c))
            return p ? { ...p, card: c } : undefined
          })
          .find(Boolean)
      const before = neighbour(all.slice(0, at).reverse())
      const after = neighbour(all.slice(at + 1))
      // The chapter goes beside its neighbour's chapter, in that chapter's parent (a part or the
      // book), the one in its own part first; with neither, at its place in the book.
      const near =
        before &&
        after &&
        partOf(before.card) !== partOf(card) &&
        partOf(after.card) === partOf(card)
          ? after
          : (before ?? after)
      const parent = (near && v.parentOf(near.chapter.id)) || v.manuscript
      const siblings = parent.children
      const index = near
        ? siblings.findIndex((c) => c.id === near.chapter.id) + (near === before ? 1 : 0)
        : Math.round((card.at / 100) * siblings.length)
      chapter = await v.createFolder(parent.id, v.chapterTitle(siblings.length + 1), undefined, {
        auto: true,
      })
      await v.move(chapter.id, parent.id, Math.max(0, index))
    }
    // In a chapter that is already there, the card takes its turn of point of view, as at
    // creation: the point of view its other scenes have.
    const turn = home
      ? chapter.children.find((c) => c.kind === 'scene' && typeof c.meta.pov === 'string')?.meta.pov
      : undefined
    const pov = (card.pov ? names.get(card.pov) : undefined) ?? (turn as string | undefined)
    const lane = card.lane ? lanes.find((l) => l.id === card.lane)?.name : undefined
    const meta = {
      ...(pov ? { pov } : {}),
      ...(lane ? { plotlines: [lane] } : {}),
      ...(card.beat ? { structure_beat: card.beat } : {}),
    }
    for (let k = 0; k < order.length; k++) {
      const o = order[k]!
      const kids = (v.node(chapter.id) ?? chapter).children
      if (!o.mine || kids.some((c) => slotOf(c) === o.slot)) continue
      // Right after the last scene of the chapter that comes before it, else before the first
      // that comes after it.
      let index = -1
      for (let m = k - 1; m >= 0 && index < 0; m--) {
        const p = kids.findIndex((c) => slotOf(c) === order[m]!.slot)
        if (p >= 0) index = p + 1
      }
      for (let m = k + 1; m < order.length && index < 0; m++) {
        const p = kids.findIndex((c) => slotOf(c) === order[m]!.slot)
        if (p >= 0) index = p
      }
      const where = index >= 0 ? index : kids.length
      if (o.step) {
        const step = o.step === 'reaction' ? reactionStep(card, names, lang, pov ?? '') : o.step
        const p = plannedScene(
          cardPrompts({ id: card.id, name: step.name, at: card.at, text: step.text }, names, lang),
          {
            ...meta,
            ...(step.text ? { brief: fillNames(step.text, names) } : {}),
            slot: o.slot,
          },
        )
        await v.createScene(chapter.id, fillNames(step.name, names), where, p.body, p.meta)
        continue
      }
      // The card's own scene from its scene template, the card's keys winning over the template's.
      const tpl = find(card.template)
      const title = fillNames(card.name, names)
      const made = await sceneFromTemplate(
        v,
        tpl ?? null,
        {
          parentId: chapter.id,
          title,
          // The card's aim and tips first, then the template's, as at creation (cardScene).
          meta: { ...meta, ...cardScene(card, names, lang).meta, slot: o.slot },
        },
        { cast, world, ...(card.answers ? { answers: card.answers } : {}) },
      )
      await v.createScene(chapter.id, title, where, made.body, made.meta)
    }
  }
}

/** One row of a template's preview: a folder, a scene or a note, as Write will show it. */
export interface PreviewNode {
  kind: 'folder' | 'scene' | 'note'
  title: string
  synopsis?: string
  pov?: string
  label?: string
  /** The book beat a scene starts. */
  beat?: string
  children: PreviewNode[]
}

/** What a template will make, as the sheet previews it: the binder, the notes and the World. */
export interface TemplatePreview {
  outline: PreviewNode[]
  notes: string[]
  cast: { name: string; kind: EntryKind; prompts: string[] }[]
  labels: LabelDef[]
  statuses: string[]
  /** The book's own templates it will have (This book), by kind and name. */
  templates: { kind: ItemTemplate['kind']; id: string; name: string }[]
  /** The scenes the outline holds. */
  scenes: number
  chapters: number
}

/**
 * Makes the book in memory and reads back what it would hold: the sheet's preview, exactly what
 * the writer will find. Nothing touches the disk.
 */
export async function previewBookTemplate(
  o: BookFromTemplate & { title: string; language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
): Promise<TemplatePreview> {
  const v = await Vault.create(new MemoryFs(), {
    title: o.title,
    book: templateBook(o.template),
    language: o.language,
  })
  await applyBookTemplate(v, o)
  const node = (n: BinderNode): PreviewNode => ({
    kind: n.kind,
    title: n.title,
    ...(typeof n.meta.synopsis === 'string' && n.meta.synopsis
      ? { synopsis: n.meta.synopsis }
      : {}),
    ...(typeof n.meta.pov === 'string' ? { pov: n.meta.pov } : {}),
    ...(typeof n.meta.label === 'string' ? { label: n.meta.label } : {}),
    ...(structureBeatsOf(n)[0] ? { beat: structureBeatsOf(n)[0] } : {}),
    children: n.children.map(node),
  })
  const outline = v.manuscript.children.map(node)
  let scenes = 0
  let chapters = 0
  const count = (n: PreviewNode) => {
    if (n.kind === 'scene') scenes++
    else if (n.children.some((c) => c.kind === 'scene')) chapters++
    n.children.forEach(count)
  }
  outline.forEach(count)
  const world = await World.open(v.fs, rootOf(v))
  const made = world.list()
  // A series' returning cast is already in its World: the book only names them.
  const returning = readCast(v.project.cast)
    .filter((c) => !made.some((e) => e.name === c.entry))
    .map((c) => ({ name: c.entry, kind: 'character' as EntryKind, prompts: [] as string[] }))
  return {
    outline,
    notes: v.notes.children.map((n) => n.title),
    cast: [
      ...made.map((e) => {
        const p = (e.data.prompts ?? {}) as Record<string, unknown>
        return {
          name: e.name,
          kind: e.kind,
          prompts: Object.values(p).filter((x): x is string => typeof x === 'string'),
        }
      }),
      ...returning,
    ],
    labels: Array.isArray(v.project.labels) ? v.project.labels : [],
    statuses: Array.isArray(v.project.statuses) ? (v.project.statuses as string[]) : [],
    templates: (await readOwnTemplates(v.fs, o.language)).templates.map((x) => ({
      kind: x.kind,
      id: x.id,
      name: x.name,
    })),
    scenes,
    chapters,
  }
}

// ---------------------------------------------------------------- subtemplates and defaults

/** The subtemplate list each kind of item template is in. */
const LIST_OF_KIND = {
  chapter: 'chapters',
  scene: 'scenes',
  entry: 'entries',
  note: 'notes',
} as const

/**
 * The subtemplates a book made from `t` gets with these answers, as ids by list
 * (docs/templates/README.md, “Subtemplates”): the template's own, then each chosen answer's and
 * trope's.
 */
export function chosenSubtemplates(
  t: BookTemplate,
  answers: Record<string, string> = {},
): Subtemplates {
  const out = noSubtemplates()
  for (const s of [t.subtemplates, ...chosenAnswers(t, answers).map((c) => c.subtemplates)])
    for (const k of Object.keys(out) as (keyof Subtemplates)[])
      for (const id of s?.[k] ?? []) if (!out[k].includes(id)) out[k].push(id)
  return out
}

/**
 * The scene, entry and note templates a book made from `t` gets with these answers, as `t`
 * carries them (its own folder's winning), each with both languages in `sources`.
 */
export function chosenTemplates(
  t: BookTemplate,
  answers: Record<string, string> = {},
): ItemTemplate[] {
  const ids = chosenSubtemplates(t, answers)
  return t.templates.filter(
    (x, i, all) =>
      ids[LIST_OF_KIND[x.kind]].includes(x.id) &&
      all.findIndex((y) => y.kind === x.kind && y.id === x.id) === i,
  )
}

/** `b`'s defaults over `a`'s: a key `b` sets wins, an entry kind or a role at a time. */
function overDefaults(a: TemplateDefaults, b: TemplateDefaults | undefined): TemplateDefaults {
  if (!b) return a
  const out: TemplateDefaults = { ...a }
  for (const k of ['chapter', 'scene', 'note'] as const) if (b[k] !== undefined) out[k] = b[k]
  if (b.entry) out.entry = { ...a.entry, ...b.entry }
  if (b.role) out.role = { ...a.role, ...b.role }
  return out
}

const hasDefaults = (d: TemplateDefaults) =>
  d.chapter !== undefined ||
  d.scene !== undefined ||
  d.note !== undefined ||
  Object.keys(d.entry ?? {}).length > 0 ||
  Object.keys(d.role ?? {}).length > 0

/**
 * The defaults a book made from `t` gets with these answers (`template_defaults`): the
 * template's, then each chosen answer's over them, in the order they are asked.
 */
export function chosenDefaults(
  t: BookTemplate,
  answers: Record<string, string> = {},
): TemplateDefaults {
  return chosenAnswers(t, answers).reduce((d, c) => overDefaults(d, c.defaults), t.defaults)
}

/** The defaults of `offered` that `have` says nothing about. */
function missingDefaults(have: TemplateDefaults, offered: TemplateDefaults): TemplateDefaults {
  const out: TemplateDefaults = {}
  for (const k of ['chapter', 'scene', 'note'] as const)
    if (offered[k] !== undefined && have[k] === undefined) out[k] = offered[k]
  for (const k of ['entry', 'role'] as const) {
    const left = Object.entries(offered[k] ?? {}).filter(
      ([key]) => (have[k] as Record<string, unknown> | undefined)?.[key] === undefined,
    )
    if (left.length) out[k] = Object.fromEntries(left)
  }
  return out
}

const DEFAULT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A book's defaults as `project.json` keeps them (`template_defaults`), anything else left out. */
export function templateDefaultsOf(p: { [key: string]: unknown }): TemplateDefaults {
  const d = p.template_defaults
  if (!d || typeof d !== 'object' || Array.isArray(d)) return {}
  const x = d as Record<string, unknown>
  const id = (y: unknown): string | null | undefined =>
    y === null ? null : typeof y === 'string' && DEFAULT_ID.test(y) ? y : undefined
  const out: TemplateDefaults = {}
  for (const k of ['chapter', 'scene', 'note'] as const)
    if (id(x[k]) !== undefined) out[k] = id(x[k])
  for (const k of ['entry', 'role'] as const) {
    const m = x[k]
    if (!m || typeof m !== 'object' || Array.isArray(m)) continue
    const known = (key: string) =>
      k === 'entry'
        ? key in KIND_FOLDERS || isCustomKindId(key)
        : CAST_ROLES.includes(key as CastRole)
    const kept = Object.entries(m as Record<string, unknown>).filter(
      ([key, y]) => known(key) && id(y) !== undefined,
    )
    if (kept.length) out[k] = Object.fromEntries(kept) as Record<string, string | null>
  }
  return out
}

/**
 * Which default a setter or a reader means: New chapter's, New scene's or New note's; New
 * entry's for an entry kind; or New entry's for a cast role.
 */
export type DefaultFor =
  | { kind: 'chapter' | 'scene' | 'note' }
  | { kind: 'entry'; entryKind: KindId }
  | { kind: 'role'; role: CastRole }

/** A default of `d`: a template id, `null` for the plain item, or undefined when it sets none. */
export function defaultIn(d: TemplateDefaults, at: DefaultFor): string | null | undefined {
  if (at.kind === 'entry') return d.entry?.[at.entryKind]
  if (at.kind === 'role') return d.role?.[at.role]
  return d[at.kind]
}

/** `d` with one default set to `id` (a template id, or null for the plain item), or cleared. */
function withDefault(
  d: TemplateDefaults,
  at: DefaultFor,
  id: string | null | undefined,
): TemplateDefaults {
  const out: TemplateDefaults = { ...d }
  const put = <T extends Record<string, string | null>>(m: T | undefined, key: string) => {
    const next: Record<string, string | null> = { ...m }
    if (id === undefined) delete next[key]
    else next[key] = id
    return Object.keys(next).length ? next : undefined
  }
  if (at.kind === 'entry') out.entry = put(d.entry, at.entryKind)
  else if (at.kind === 'role') out.role = put(d.role, at.role)
  else if (id === undefined) delete out[at.kind]
  else out[at.kind] = id
  if (!out.entry) delete out.entry
  if (!out.role) delete out.role
  return out
}

/** Saves a book's defaults, none at all leaving `template_defaults` out of `project.json`. */
async function saveDefaults(v: Vault, d: TemplateDefaults) {
  await v.saveProject({ template_defaults: hasDefaults(d) ? d : undefined })
}

/**
 * Sets one of the book's defaults (Settings › Book › Templates, or a default Add from a template
 * offers): a template id among the book's own, or `null` for the plain item, which also stops
 * the next rule (a role's plain entry is not the kind's default).
 */
export async function setTemplateDefault(
  v: Vault,
  at: DefaultFor,
  id: string | null,
): Promise<void> {
  await saveDefaults(v, withDefault(templateDefaultsOf(v.project), at, id))
}

/**
 * Clears one of the book's defaults, so the next rule decides (docs/templates/README.md,
 * “Defaults”).
 */
export async function clearTemplateDefault(v: Vault, at: DefaultFor): Promise<void> {
  await saveDefaults(v, withDefault(templateDefaultsOf(v.project), at, undefined))
}

/**
 * Sets or clears (`null`) a chapter's or part's default (the folder menu, **New scenes here
 * use…**): `scene` is the scene template its new scenes use, and its folders' unless they set
 * their own; `chapter` is the chapter template a part's new chapters use.
 */
export async function setFolderTemplate(
  v: Vault,
  folderId: string,
  which: 'scene' | 'chapter',
  id: string | null,
): Promise<BinderNode> {
  return v.updateFolder(folderId, which === 'scene' ? { template: id } : { chapter_template: id })
}

/** Where a default came from: a folder (`folderId`), the book's `template_defaults`, or none. */
export interface DefaultTemplate {
  /** The template's id; null for the plain item. */
  id: string | null
  from: 'folder' | 'book' | 'plain'
  /** The folder whose default it is, for `from: 'folder'`. */
  folderId?: string
}

/** A folder and the folders it is in, the deepest first, up to the manuscript. */
function folderChain(v: Vault, folderId: string | undefined): BinderNode[] {
  const out: BinderNode[] = []
  let n = folderId ? v.node(folderId) : undefined
  while (n && n.kind === 'folder' && n !== v.manuscript && n !== v.notes) {
    out.push(n)
    n = v.parentOf(n.id)
  }
  return out
}

/** Whether the book's own templates hold this one; without them, every id counts. */
const hasIn =
  (own: readonly ItemTemplate[] | undefined) => (kind: ItemTemplate['kind'], id: string) =>
    !own || own.some((x) => x.kind === kind && x.id === id)

/**
 * The first rule that gives a template, of a folder's key, its parents', then the book's: a
 * template id `has` lacks (removed from the book by hand) is passed over for the next rule.
 */
function firstDefault(
  folders: BinderNode[],
  key: 'template' | 'chapter_template',
  book: string | null | undefined,
  ok: (id: string) => boolean,
): DefaultTemplate {
  for (const f of folders) {
    const id = f.meta[key]
    if (typeof id === 'string' && ok(id)) return { id, from: 'folder', folderId: f.id }
  }
  if (book === null) return { id: null, from: 'book' }
  if (book && ok(book)) return { id: book, from: 'book' }
  return { id: null, from: 'plain' }
}

/**
 * The scene template New scene uses in `folderId` with none picked (docs/templates/README.md,
 * “Defaults”): the nearest folder's (`template` in a chapter's or part's file, the deepest
 * winning), then the book's (`template_defaults.scene`), then a plain scene. With `own` (the book's
 * own templates), an id it does not hold is passed over.
 */
export function defaultSceneTemplate(
  v: Vault,
  folderId: string | undefined,
  own?: readonly ItemTemplate[],
): DefaultTemplate {
  const has = hasIn(own)
  return firstDefault(
    folderChain(v, folderId),
    'template',
    templateDefaultsOf(v.project).scene,
    (id) => has('scene', id),
  )
}

/**
 * The chapter template New chapter uses in `parentId` (a part, or the manuscript): the part's
 * `chapter_template`, then the book's `template_defaults.chapter`, then a plain chapter. With
 * `own` (the book's own templates), an id it does not hold is passed over.
 */
export function defaultChapterTemplate(
  v: Vault,
  parentId?: string,
  own?: readonly ItemTemplate[],
): DefaultTemplate {
  const has = hasIn(own)
  return firstDefault(
    folderChain(v, parentId),
    'chapter_template',
    templateDefaultsOf(v.project).chapter,
    (id) => has('chapter', id),
  )
}

/**
 * The entry template New entry uses for a kind, and for a cast role when the entry is made for
 * one: the role's default, then the kind's, then the plain entry. A role's or kind's `null` is
 * the plain entry and stops there.
 */
export function defaultEntryTemplate(
  v: Vault,
  entryKind: KindId,
  role?: CastRole,
  own?: readonly ItemTemplate[],
): DefaultTemplate {
  const d = templateDefaultsOf(v.project)
  const has = hasIn(own)
  for (const id of [role ? d.role?.[role] : undefined, d.entry?.[entryKind]]) {
    if (id === null) return { id: null, from: 'book' }
    if (id && has('entry', id)) return { id, from: 'book' }
  }
  return { id: null, from: 'plain' }
}

/** The note template New note uses: the book's `template_defaults.note`, else a plain note. */
export function defaultNoteTemplate(v: Vault, own?: readonly ItemTemplate[]): DefaultTemplate {
  const has = hasIn(own)
  return firstDefault([], 'template', templateDefaultsOf(v.project).note, (id) => has('note', id))
}

/** What `sceneDefaults` reads besides the folder: the new scene's title and maker's keys. */
export interface SceneDefaultsOptions extends Omit<VariableSources, 'title'> {
  /** Its title; else the template's name, else a new scene's. */
  title?: string
  /** What the caller sets itself, as front matter: it wins over the template's. */
  meta?: Record<string, unknown>
  /** The book's own templates, when the caller holds them; else read from `Templates/`. */
  own?: readonly ItemTemplate[]
}

/** A new scene as `sceneDefaults` makes it: what `sceneFromTemplate` gives, and which template. */
export interface SceneDefaults extends SceneFromTemplate {
  /** The book's own scene template it is made from; null for a plain scene. */
  template: TextTemplate | null
  /** Which rule chose it (`defaultSceneTemplate`). */
  default: DefaultTemplate
}

/**
 * What New scene makes in `folderId` with no template picked (docs/templates/README.md,
 * “Defaults”), for every place the writer makes a scene by hand, so each makes the same one: the
 * template `defaultSceneTemplate` chooses, among the book's own, read by `sceneFromTemplate`.
 * Nothing is created: make the scene with its title, body and meta (`createScene`'s `meta`, so the
 * template wins over the Fields defaults), or call `createDefaultScene`. The template the outline
 * names applies at creation (`applyBookTemplate`), not here.
 */
export async function sceneDefaults(
  v: Vault,
  folderId: string,
  o: SceneDefaultsOptions = {},
): Promise<SceneDefaults> {
  const own = o.own ?? (await readOwnTemplates(v.fs, v.project.language)).templates
  const chosen = defaultSceneTemplate(v, folderId, own)
  const template =
    (own.find((x) => x.kind === 'scene' && x.id === chosen.id) as TextTemplate | undefined) ?? null
  const { title, meta, own: _own, ...sources } = o
  void _own
  const made = await sceneFromTemplate(
    v,
    template,
    { parentId: folderId, ...(title ? { title } : {}), ...(meta ? { meta } : {}) },
    { ...sources, asDefault: true },
  )
  return { ...made, template, default: chosen }
}

/** Makes New scene's scene in `folderId` (`sceneDefaults`), at `index` among its siblings. */
export async function createDefaultScene(
  v: Vault,
  folderId: string,
  o: SceneDefaultsOptions & { index?: number } = {},
): Promise<{ node: BinderNode; made: SceneDefaults }> {
  const { index, ...rest } = o
  const made = await sceneDefaults(v, folderId, rest)
  const node = await v.createScene(folderId, made.title, index, made.body, made.meta)
  return { node, made }
}

// ---------------------------------------------------------------- chapter templates

/** Where New chapter puts a chapter (docs/templates/README.md, “Chapter templates”). */
export interface ChapterPlace {
  /** The part, or the manuscript, it goes in. */
  parentId: string
  /** Its place among the parent's children; at the end when not given. */
  index?: number
  /**
   * Its title; else Shiro names it after its place ("Chapter 4"), and renumbers it as it moves
   * (`auto`), as New chapter does everywhere.
   */
  title?: string
}

/** What making a chapter reads besides its place. */
export interface ChapterOptions extends Omit<VariableSources, 'title'>, TemplateAnswerOptions {
  /** The book's own templates, when the caller holds them; else read from `Templates/`. */
  own?: readonly ItemTemplate[]
  /**
   * Whether a chapter whose template has no scenes, or a plain one, gets a first scene to write
   * in, made as New scene makes one (`createDefaultScene`). True unless said otherwise: the Board
   * makes an empty column.
   */
  firstScene?: boolean
}

/** A chapter made from a chapter template, or plain (`createChapterFromTemplate`). */
export interface ChapterFromTemplate {
  chapter: BinderNode
  /** Its scenes, in order. */
  scenes: BinderNode[]
  /** The notes its template added; none for a slot the book already fills. */
  notes: BinderNode[]
  /** The chapter template it was made from; null for a plain chapter. */
  template: ChapterTemplate | null
  /**
   * What its scenes named that the book has no place for and was left out (as
   * `SceneFromTemplate.skipped`), and the scene and note templates it named that the book has
   * none of, by id: those scenes and notes are made plain.
   */
  skipped: { fields: string[]; plotlines: string[]; templates: string[] }
}

/** A chapter template's body as its chapter's `brief`: each prompt, or line of text, one a line. */
function briefOf(rendered: string): string {
  return rendered
    .split(/\n[ \t]*\n/)
    .map((p) => promptOf(p) ?? p.trim())
    .filter(Boolean)
    .join('\n')
}

/**
 * Makes a chapter where New chapter puts one (docs/templates/README.md, “Chapter templates”), from
 * a chapter template or, with none, plain. The folder is named and numbered as Shiro numbers
 * chapters (`auto`); each of the template's scenes is made through `sceneFromTemplate`, from the
 * scene template it names among the book's own (else the chapter's or the book's default, as New
 * scene would), the plan's own keys winning over the template's; its synopsis is a prompt, in
 * `brief`. Its notes are added with their slots, a slot the book already fills (a second chapter
 * from the same template) not filled twice, as Add from a template does. The template's body goes
 * in the chapter's `brief`, never its `summary`: `{{pov}}` there is the first scene's point of
 * view, and `{{chapter}}` and `{{title}}` the new chapter's title. Every place the writer makes a
 * chapter by hand comes here; an import, a process or Shiro's AI tools make their own.
 *
 * Its questions' answers (`o.answers`, docs/templates/README.md, “Questions when an item is made”),
 * the defaults for any not given: a choice's variant is the chapter template it is made from;
 * `into: var.<name>` fills `{{<name>}}` in its body, its scenes' titles, synopses and plotlines and
 * its notes' titles; `into: title` names the chapter when the caller does not; `into: pov` and
 * `into: label` are the point of view and label of its scenes whose plan and scene template set
 * none. The scene templates its scenes name take the answers too, by question id, and their
 * defaults for the rest; a scene's own `answers` win.
 */
async function createChapterFromTemplateNow(
  v: Vault,
  asked: ChapterTemplate | null,
  at: ChapterPlace,
  o: ChapterOptions = {},
): Promise<ChapterFromTemplate> {
  const own = o.own ?? (await readOwnTemplates(v.fs, v.project.language)).templates
  const cast = o.cast ?? (await castBySlot(v, o.world))
  const sources = {
    cast,
    ...(o.world ? { world: o.world } : {}),
    ...(o.today ? { today: o.today } : {}),
  }
  const a = asked ? await answered(v, asked, { library: own, ...o }, bookValues(v, { cast })) : null
  const t = a?.template ?? asked
  const values = a?.values ?? {}
  const fromChapter = {
    values,
    ...(a?.pov ? { pov: a.pov } : {}),
    ...(a?.label ? { label: a.label } : {}),
  }
  const named = (at.title ?? a?.title)?.trim()
  const title = named || v.chapterTitle(v.outline().chapters.length + 1)
  const chapter = await v.createFolder(
    at.parentId,
    title,
    at.index,
    !named || isChapterTitle(v.project.language, named) ? { auto: true } : {},
  )
  const skipped: ChapterFromTemplate['skipped'] = { fields: [], plotlines: [], templates: [] }
  const add = (to: string[], ids: readonly string[]) => {
    for (const x of ids) if (!to.includes(x)) to.push(x)
  }
  const find = (kind: 'scene' | 'note', id: string) =>
    own.find((x): x is TextTemplate => x.kind === kind && x.id === id) ?? null
  const have =
    t && (t.scenes.some((s) => s.slot) || t.notes.length) ? await slotsIn(v, o.world) : null
  const scenes: BinderNode[] = []
  for (const s of t?.scenes ?? []) {
    const { title: name, synopsis, template, beat, slot, answers, ...plan } = s
    // The scene template it names, else the one New scene would use in this chapter.
    const id = template ?? defaultSceneTemplate(v, chapter.id, own).id
    const tpl = id ? find('scene', id) : null
    if (template && !tpl) add(skipped.templates, [template])
    const vars = await newSceneVariables(v, chapter.id, { ...sources, title: name })
    Object.assign(vars.values, values)
    const brief = synopsis ? fillVariables(synopsis, vars).trim() : ''
    const free = slot && !have?.has(slot) ? slot : undefined
    const made = await sceneFromTemplate(
      v,
      tpl,
      {
        parentId: chapter.id,
        title: fillVariables(name, vars).trim() || name,
        meta: {
          ...(brief ? { brief } : {}),
          ...(beat ? { structure_beat: beat } : {}),
          ...(free ? { slot: free } : {}),
        },
        plan,
        fromChapter,
      },
      {
        ...sources,
        answers: { ...a?.answers, ...answers },
        ...(o.library ? { library: o.library } : { library: own }),
      },
    )
    if (free) have?.add(free)
    add(skipped.fields, made.skipped.fields)
    add(skipped.plotlines, made.skipped.plotlines)
    scenes.push(await v.createScene(chapter.id, made.title, undefined, made.body, made.meta))
  }
  if (!scenes.length && o.firstScene !== false) {
    const { node, made } = await createDefaultScene(v, chapter.id, { ...sources, own })
    add(skipped.fields, made.skipped.fields)
    add(skipped.plotlines, made.skipped.plotlines)
    scenes.push(node)
  }
  const notes: BinderNode[] = []
  for (const n of t?.notes ?? []) {
    const slot = n.slot ?? slotFrom('note', n.template ?? n.title)
    if (have?.has(slot)) continue
    const tpl = n.template ? find('note', n.template) : null
    if (n.template && !tpl) add(skipped.templates, [n.template])
    const name =
      fillVariables(
        n.title,
        withAnswers(bookValues(v, { title: n.title, cast, today: o.today }), { values }),
      ).trim() || n.title
    const body = tpl
      ? templateText(tpl, bookValues(v, { title: name, cast, today: o.today }), {
          library: o.library ?? own,
        })
      : ''
    // Its slot and the template it was made from, as every note a template makes
    // (docs/templates/README.md, “Save project as template”).
    notes.push(
      await v.createScene(v.notes.id, name, undefined, body, { slot, ...noteTemplateMeta(tpl) }),
    )
    have?.add(slot)
  }
  if (t?.body) {
    const vars = bookValues(v, { title: chapter.title, cast, today: o.today })
    Object.assign(vars.values, values, {
      pov: linkTarget(scenes[0]?.meta.pov) ?? '',
      chapter: chapter.title,
    })
    const brief = briefOf(renderTemplateBody(t.body, vars))
    if (brief) await v.updateFolder(chapter.id, { brief })
  }
  return { chapter, scenes, notes, template: t, skipped }
}

/** A chapter as New chapter makes it with no template picked, and which rule chose its template. */
export interface DefaultChapter extends ChapterFromTemplate {
  default: DefaultTemplate
}

/**
 * Makes New chapter's chapter in `parentId` with no template picked (docs/templates/README.md,
 * “Defaults”): the part's `chapter_template`, then the book's `template_defaults.chapter`, among
 * the book's own templates (`defaultChapterTemplate`), then a plain chapter, made by
 * `createChapterFromTemplate`.
 */
export async function createDefaultChapter(
  v: Vault,
  parentId: string,
  o: ChapterOptions & Omit<ChapterPlace, 'parentId'> = {},
): Promise<DefaultChapter> {
  const { index, title, ...rest } = o
  const own = rest.own ?? (await readOwnTemplates(v.fs, v.project.language)).templates
  const chosen = defaultChapterTemplate(v, parentId, own)
  const template =
    own.find((x): x is ChapterTemplate => x.kind === 'chapter' && x.id === chosen.id) ?? null
  const made = await createChapterFromTemplate(
    v,
    template,
    { parentId, ...(index !== undefined ? { index } : {}), ...(title ? { title } : {}) },
    { ...rest, own },
  )
  return { ...made, default: chosen }
}

/** A part the writer made (`startPart`): what it took in, or the first chapter made for it. */
export interface StartedPart {
  part: BinderNode
  /** The chapters and scenes that followed it, now in it, in order. */
  taken: BinderNode[]
  /** Its first chapter, made as New chapter makes one when nothing followed it. */
  made: DefaultChapter | null
}

/**
 * New part, by hand, where the writer is (`from`: the scene, chapter or part they are at). A part
 * holds everything under it, so the new one takes in what follows it (`Vault.newPartPlace`): the
 * whole book from its first chapter for the book's first part, else the rest of the part it
 * splits, or the chapters up to the next part. It is named by Shiro ("Part 2") until the writer
 * names it. With nothing to take, it gets a first chapter as New chapter makes one
 * (`createDefaultChapter`: the book's chapter default, and its scene defaults). What it took can
 * be dragged out of it again. A part an import, a process or the AI makes stays
 * `Vault.createPart`'s plain one, which takes nothing.
 */
export async function startPart(
  v: Vault,
  from?: string,
  o: ChapterOptions = {},
): Promise<StartedPart> {
  const { index, take } = v.newPartPlace(from)
  // Named after its place among the parts, as Shiro renames it when it moves.
  const before = v.manuscript.children.slice(0, index).filter((c) => v.isPart(c)).length
  const title = partTitle(v.project.language, before + 1)
  // One entry in History: undone, what it took goes back where it was and the part goes.
  return v.history.batch({ what: 'part', label: title }, async () => {
    const part = await v.createFolder(v.manuscript.id, title, index, { auto: true, part: true })
    if (!take.length) return { part, taken: [], made: await createDefaultChapter(v, part.id, o) }
    await v.moveAll(
      take.map((n) => n.id),
      part.id,
      0,
    )
    return { part, taken: take, made: null }
  })
}

/**
 * Where a chapter could start at `sceneId` (Start a chapter here): a scene right in a chapter,
 * after its first one. Null where it cannot: a scene loose in the book or a part, one inside
 * another scene, or a chapter's first scene, where a chapter already starts.
 */
export function chapterStartAt(
  v: Vault,
  sceneId: string,
): { chapter: BinderNode; take: BinderNode[] } | null {
  const scene = v.node(sceneId)
  const chapter = scene?.kind === 'scene' ? v.parentOf(sceneId) : undefined
  if (!scene || !chapter || v.chapterOf(sceneId) !== chapter) return null
  const at = chapter.children.indexOf(scene)
  if (at <= 0) return null
  return { chapter, take: chapter.children.slice(at) }
}

/**
 * Start a chapter here: a new chapter right after the scene's takes in the scene and everything
 * after it in its chapter. It is plain, with no first scene and no template, as the scenes it takes
 * are already written. Named by Shiro ("Chapter 4") until the writer names it; one entry in
 * History. Null where no chapter can start (`chapterStartAt`).
 */
export async function startChapter(v: Vault, sceneId: string): Promise<BinderNode | null> {
  const place = chapterStartAt(v, sceneId)
  const outer = place && v.parentOf(place.chapter.id)
  if (!place || !outer) return null
  const index = outer.children.indexOf(place.chapter) + 1
  // Named after its place, as Shiro renames it once it is in.
  const title = v.chapterTitle(v.outline().chapters.indexOf(place.chapter) + 2)
  return v.history.batch({ what: 'chapter', label: title }, async () => {
    const chapter = await v.createFolder(outer.id, title, index, { auto: true })
    await v.moveAll(
      place.take.map((n) => n.id),
      chapter.id,
      0,
    )
    return v.node(chapter.id) ?? chapter
  })
}

/** The files a template of the book's own is kept in, by language. */
export function ownTemplatePaths(kind: ItemTemplate['kind'], id: string) {
  const dir = TEMPLATE_DIRS[kind]
  return Object.fromEntries(
    LANGUAGES.map((l) => [l, l === 'en' ? `${dir}/${id}.md` : `${dir}/${id}.${l}.md`]),
  ) as Record<Language, string>
}

/**
 * A hash of a template file's text, as the book keeps it for each copy (`template_copies`): the
 * same text gives the same hash whatever its line endings and the blank lines at its end.
 */
export function templateCopyHash(text: string): string {
  return hash53(text.replace(/\r\n?/g, '\n').trimEnd()).toString(36)
}

/**
 * The hashes of the book's copies of templates as they were copied, by path (`template_copies`
 * in `project.json`): a copy whose text still has its hash was never edited, so What's new can
 * offer the template's new version in its place (docs/templates/README.md, “What's new”).
 */
export function templateCopiesOf(p: { [key: string]: unknown }): Record<string, string> {
  const c = p.template_copies
  if (!c || typeof c !== 'object' || Array.isArray(c)) return {}
  return Object.fromEntries(
    Object.entries(c).filter((e): e is [string, string] => typeof e[1] === 'string'),
  )
}

/**
 * Writes a template into the book's `Templates/`, the French version beside the English
 * (`<id>.md`, `<id>.fr.md`), so the book keeps it whatever happens to its library, and keeps the
 * hash of each file as copied (`templateCopyHash`).
 */
export async function writeOwnTemplate(v: Vault, t: ItemTemplate): Promise<void> {
  const paths = ownTemplatePaths(t.kind, t.id)
  await v.fs.mkdir(TEMPLATE_DIRS[t.kind])
  const sources: Partial<Record<Language, string>> = Object.keys(t.sources).length
    ? t.sources
    : { [t.language]: t.source }
  const copies: Record<string, string> = {}
  for (const lang of LANGUAGES) {
    const text = sources[lang]
    if (text === undefined) continue
    await v.fs.write(paths[lang], text)
    copies[paths[lang]] = templateCopyHash(text)
  }
  await v.saveProject({ template_copies: { ...templateCopiesOf(v.project), ...copies } })
}

/**
 * Takes a template from More templates into the book (docs/templates/README.md, “Template menus”):
 * copies it, both languages, into the book's `Templates/`, so it is in This book from then on, and
 * returns the book's copy, as `ownTemplates` reads it. A template the book has by that id already
 * is left as the writer has it, and that copy is returned. A chapter template brings the scene and
 * note templates it names that the book lacks, from `library` (the templates the book can use).
 */
export async function takeTemplate<T extends ItemTemplate>(
  v: Vault,
  t: T,
  library: readonly Template[] = [],
): Promise<AvailableTemplate<T>> {
  const has = async (kind: ItemTemplate['kind'], id: string) => {
    const paths = ownTemplatePaths(kind, id)
    return (await v.fs.exists(paths.en)) || (await v.fs.exists(paths.fr))
  }
  if (!(await has(t.kind, t.id))) await writeOwnTemplate(v, t)
  // What it names comes with it: a chapter template's scene and note templates, and the variants
  // its choices name (docs/templates/README.md, “Questions when an item is made”), and theirs, one
  // level down.
  const named: (readonly [ItemTemplate['kind'], string])[] = [
    ...(t.kind === 'chapter'
      ? [
          ...t.scenes.flatMap((s) => (s.template ? [['scene', s.template] as const] : [])),
          ...t.notes.flatMap((n) => (n.template ? [['note', n.template] as const] : [])),
        ]
      : []),
    ...variantIds(t).map((id) => [t.kind, id] as const),
  ]
  const lib = [...library, ...builtinItemLibrary(t.language)]
  for (const [kind, id] of named) {
    const found = lib.find((x): x is ItemTemplate => x.kind === kind && x.id === id)
    if (!found) continue
    if (!(await has(kind, id))) await writeOwnTemplate(v, found)
    // A chapter template's scene template's variants: one of them can be picked by default.
    if (found !== t && t.kind === 'chapter')
      for (const vid of variantIds(found)) {
        const x = lib.find((y): y is ItemTemplate => y.kind === found.kind && y.id === vid)
        if (x && !(await has(x.kind, vid))) await writeOwnTemplate(v, x)
      }
  }
  const own = (await readOwnTemplates(v.fs, v.project.language)).templates
  const copy = own.find((x) => x.kind === t.kind && x.id === t.id)
  if (!copy) throw new Error(`The book's copy of "${t.id}" cannot be read`)
  return copy as AvailableTemplate<T>
}

/** What removing a template from the book cleared besides its files. */
export interface RemovedTemplate {
  /** The book's defaults that named it, now cleared. */
  defaults: DefaultFor[]
  /**
   * The folders whose default it was, by id, now cleared: for a scene template their `template`,
   * for a chapter template a part's `chapter_template`.
   */
  folders: string[]
}

/**
 * Removes a template from the book (Settings › Book › Templates, Remove from this book): both
 * languages of it in `Templates/` go to the trash, as one item the writer can restore (the writer
 * may have edited the book's copy), and every default that named it, the book's and its
 * folders', is cleared, so the next rule decides rather than a template that is gone.
 */
export async function removeOwnTemplate(
  v: Vault,
  kind: ItemTemplate['kind'],
  id: string,
): Promise<RemovedTemplate> {
  const paths = ownTemplatePaths(kind, id)
  const there: string[] = []
  // Every language it is kept in: a version left behind (German, Spanish) was the template
  // again at the next read, in that language, under the name just removed.
  for (const path of Object.values(paths)) if (await v.fs.exists(path)) there.push(path)
  if (there.length) {
    const [first, ...rest] = there
    const item = await trashFile(v.fs, first!)
    const files: { from: string; to: string }[] = []
    for (const from of rest) files.push({ from, to: await trashFile(v.fs, from) })
    await noteTrashed(v.fs, item, first!, files)
    const copies = templateCopiesOf(v.project)
    for (const path of there) delete copies[path]
    await v.saveProject({ template_copies: copies })
  }
  const d = templateDefaultsOf(v.project)
  const cleared: DefaultFor[] = []
  if (kind === 'scene' && d.scene === id) cleared.push({ kind: 'scene' })
  if (kind === 'chapter' && d.chapter === id) cleared.push({ kind: 'chapter' })
  if (kind === 'note' && d.note === id) cleared.push({ kind: 'note' })
  if (kind === 'entry') {
    for (const [k, x] of Object.entries(d.entry ?? {}))
      if (x === id) cleared.push({ kind: 'entry', entryKind: k })
    for (const [r, x] of Object.entries(d.role ?? {}))
      if (x === id) cleared.push({ kind: 'role', role: r as CastRole })
  }
  if (cleared.length)
    await saveDefaults(
      v,
      cleared.reduce((acc, at) => withDefault(acc, at, undefined), d),
    )
  const folders: string[] = []
  // A scene template is a chapter's or part's for its new scenes; a chapter template a part's.
  const key = kind === 'scene' ? 'template' : kind === 'chapter' ? 'chapter_template' : null
  if (key) {
    const walk = async (n: BinderNode) => {
      if (n.kind !== 'folder') return
      if (n !== v.manuscript && n.meta[key] === id) {
        await v.updateFolder(n.id, { [key]: null })
        folders.push(n.id)
      }
      for (const c of n.children) await walk(c)
    }
    await walk(v.manuscript)
  }
  return { defaults: cleared, folders }
}

// ---------------------------------------------------------------- scene, entry and note templates

/**
 * A question's choices as this book can answer it (docs/templates/README.md,
 * “Questions when an item is made”): a choice that names one of the cast
 * (`value: '{{cast.suspect-3}}'`) only when the book has that member, and under the name it has;
 * the others as they are. A question no choice is left for is not asked.
 */
export function choicesInBook(
  q: TemplateQuestion,
  values: Record<string, string | undefined>,
): TemplateChoice[] {
  return q.choices.flatMap((c) => {
    const slot = /^\{\{\s*(cast\.[\w.-]+)\s*\}\}$/.exec(c.value ?? '')?.[1]
    if (!slot) return [c]
    const name = values[slot]?.trim()
    return name ? [{ ...c, label: name }] : []
  })
}

/** The text a scene or note template puts in a new scene or note, its variables filled. */
export function templateText(
  t: TextTemplate,
  vars: Partial<TemplateVariables> = {},
  o: TemplateAnswerOptions = {},
) {
  return noteFromTemplate(t, vars, o).body
}

/**
 * A note from a note template (or a scene template's text at the caret, the slash command): its
 * questions' answers (`o.answers`, docs/templates/README.md, “Questions when an item is made”), the
 * defaults for any not given, pick a variant from `o.library` (else Shiro's own), fill
 * `{{<name>}}`, and name it (`into: title`, empty when no question does). `{{title}}` reads that
 * name when it has one.
 */
export function noteFromTemplate(
  asked: TextTemplate,
  vars: Partial<TemplateVariables> = {},
  o: TemplateAnswerOptions = {},
): { template: TextTemplate; title: string; body: string } {
  const a = answeredTemplate(asked, o.answers, o.library, vars)
  const filled = withAnswers(vars, a)
  if (a.title) filled.values = { ...filled.values, title: a.title }
  return {
    template: a.template,
    title: a.title ?? '',
    body: renderTemplateBody(a.template.body, filled),
  }
}

/**
 * What every template reads in a book (docs/templates/README.md, “Variables”): the title of what is
 * being made, the book's title and author (its pen name), today in the book's language, and the
 * cast by slot as `cast` holds it. Only `cast.` slots are read from it.
 */
function bookValues(
  v: Vault,
  o: { title?: string; cast?: Map<string, string>; today?: Date },
): TemplateVariables {
  const language = langOf(v.project.language)
  const values: Record<string, string> = {
    title: o.title ?? '',
    'book.title': v.project.title ?? '',
    author: authorOf(readPublish(v.project), language).name,
  }
  for (const [slot, name] of o.cast ?? []) if (slot.startsWith('cast.')) values[slot] = name
  return { values, language, today: o.today ?? new Date() }
}

/** Where a template's variables are read from, beyond the book: what the caller already holds. */
export interface VariableSources {
  /** The title of what is being made. */
  title?: string
  /** The book's World as the app holds it open (a series' shared one), so it sees the cast. */
  world?: World
  /** The cast by slot, when the caller has read it already (`castBySlot`). */
  cast?: Map<string, string>
  /** Today; the clock's when not given. */
  today?: Date
}

/**
 * What a note or entry template reads in this book: the book's variables, and the title of the
 * note or entry being made. A scene's point of view and synopsis are not among them.
 */
export async function bookVariables(v: Vault, o: VariableSources = {}): Promise<TemplateVariables> {
  return bookValues(v, { ...o, cast: o.cast ?? (await castBySlot(v, o.world)) })
}

/** The title of the chapter a scene goes in, or is in ("Chapter 4"); empty outside a chapter. */
function chapterTitleOf(v: Vault, parentId: string | undefined): string {
  if (!parentId) return ''
  return v.outline().chapters.find((c) => c.id === parentId)?.title ?? ''
}

/** The cast slots a book's chapters take their points of view from in turn (`pov_turns`). */
export function povTurnsOf(p: { [key: string]: unknown }): string[] {
  return Array.isArray(p.pov_turns)
    ? p.pov_turns.filter((x): x is string => typeof x === 'string')
    : []
}

/**
 * The book's cast by slot, each under the name its entry has now: a renamed lead gives the new
 * name. A slot no entry keeps (a blank book, a deleted entry, another template's book) is absent.
 */
export async function castBySlot(v: Vault, open?: World): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const world = open ?? (await World.open(v.fs, rootOf(v)))
  for (const e of world.list())
    if (typeof e.data.slot === 'string' && !out.has(e.data.slot)) out.set(e.data.slot, e.name)
  return out
}

/**
 * The point of view most of a chapter's scenes have, by name (a scene can keep it as a link,
 * `[[Mara]]`); empty when none has one.
 */
function chapterPov(chapter: BinderNode): string {
  const count = new Map<string, number>()
  for (const c of chapter.children) {
    const pov = c.kind === 'scene' ? linkTarget(c.meta.pov) : null
    if (pov) count.set(pov, (count.get(pov) ?? 0) + 1)
  }
  let best = ''
  for (const [pov, n] of count) if (n > (count.get(best) ?? 0)) best = pov
  return best
}

/**
 * The chapter's point of view for a scene about to be made in `parentId`: its scenes' (a chapter
 * keeps none of its own). In an empty chapter it is the next of the book's turns after the
 * chapter before it; in a book with no turns, or for a scene outside a chapter, none.
 */
function chapterTurn(v: Vault, parentId: string, cast: Map<string, string>): string {
  const parent = v.node(parentId)
  const own = parent ? chapterPov(parent) : ''
  if (own || !parent) return own
  const slots = povTurnsOf(v.project)
  const chapters = v.outline().chapters
  const at = chapters.findIndex((c) => c.id === parent.id)
  // The book's own folder or a part holds loose scenes, which take no turn.
  if (!slots.length || at < 0) return ''
  const turns = slots.map((s) => cast.get(s) ?? '')
  // With no chapter before it in a turn under the name its lead has now (a lead renamed since,
  // whose scenes keep the old name), the turn its place gives, as the book was laid out.
  let next = at % turns.length
  for (let i = at - 1; i >= 0; i--) {
    const pov = chapterPov(chapters[i]!)
    const was = pov ? turns.indexOf(pov) : -1
    if (was < 0) continue
    next = (was + 1) % turns.length
    break
  }
  return turns[next] ?? ''
}

/**
 * What a scene template reads in a scene about to be made in `parentId`: the book's variables, no
 * synopsis yet, its chapter's title and the chapter's point of view (`chapterTurn`).
 */
export async function newSceneVariables(
  v: Vault,
  parentId: string,
  o: VariableSources = {},
): Promise<TemplateVariables> {
  const cast = o.cast ?? (await castBySlot(v, o.world))
  const vars = bookValues(v, { ...o, cast })
  Object.assign(vars.values, {
    pov: chapterTurn(v, parentId, cast),
    synopsis: '',
    chapter: chapterTitleOf(v, parentId),
  })
  return vars
}

/**
 * What a scene template reads in a scene that exists (the slash command): the book's variables,
 * and the scene's title, point of view (by name), synopsis and chapter.
 */
export async function sceneVariables(
  v: Vault,
  n: BinderNode | undefined,
  o: Omit<VariableSources, 'title'> = {},
): Promise<TemplateVariables> {
  const vars = await bookVariables(v, { ...o, title: n?.title ?? '' })
  const synopsis = n?.meta.synopsis
  Object.assign(vars.values, {
    pov: linkTarget(n?.meta.pov) ?? '',
    synopsis: typeof synopsis === 'string' ? synopsis : '',
    chapter: chapterTitleOf(v, n ? v.parentOf(n.id)?.id : undefined),
  })
  return vars
}

/** Where a scene from a scene template goes, and what its maker sets itself. */
export interface ScenePlace {
  /** The folder it goes in: its chapter, for the chapter's title and point of view. */
  parentId: string
  /** Its title; else the template's name, else a new scene's. */
  title?: string
  /**
   * What the maker sets, as front matter (an outline's turn of point of view and label, a beat
   * card's brief and plotline, a synopsis, a slot): it wins over the template's.
   */
  meta?: Record<string, unknown>
  /** An outline scene's own metadata (`binder.yaml`): it wins over the maker's and the template's. */
  plan?: SceneMeta
  /**
   * What a chapter template's answers give its scenes (docs/templates/README.md,
   * “Questions when an item is made”): `values` its `{{<name>}}` read beside the scene template's
   * own, and the point of view and label of a scene whose plan and template set none.
   */
  fromChapter?: { values?: Record<string, string>; pov?: string; label?: string }
}

/** What a maker of an item from a template reads besides the book: the template's answers. */
export interface TemplateAnswerOptions {
  /**
   * The answers to the template's questions, by question id (docs/templates/README.md,
   * “Questions when an item is made”); a question left out takes its default. Given once, kept
   * nowhere.
   */
  answers?: ItemAnswers
  /**
   * The templates a choice's `variant` can name: the book's own, then its plugins' and Shiro's
   * own. Without it, the book's own `Templates/`, then Shiro's own.
   */
  library?: readonly ItemTemplate[]
}

/** What `sceneFromTemplate` reads besides the scene's place. */
export interface SceneTemplateOptions
  extends Omit<VariableSources, 'title'>, TemplateAnswerOptions {
  /**
   * The template is the chapter's or the book's default, not one the writer picked: with no `names`
   * of its own, it leaves the scene's name to the book (docs/specs/2026-11-22-scene-names.md).
   */
  asDefault?: boolean
}

/**
 * A template with its answers (`answeredTemplate`), its variants looked for in `o.library`, else
 * in the book's own templates (read only when a choice names one).
 */
async function answered<T extends ItemTemplate>(
  v: Vault,
  t: T,
  o: TemplateAnswerOptions,
  vars: Partial<TemplateVariables>,
): Promise<AnsweredTemplate<T>> {
  const library =
    o.library ??
    (variantIds(t).length ? (await readOwnTemplates(v.fs, v.project.language)).templates : [])
  return answeredTemplate(t, o.answers, library, vars)
}

/** A scene as a scene template makes it, before it is made (`sceneFromTemplate`). */
export interface SceneFromTemplate {
  title: string
  /** The template's text, its blockquotes as prompts and its variables filled. */
  body: string
  /** The scene's front matter: `createScene`'s `meta`, so it wins over the Fields defaults. */
  meta: Record<string, unknown>
  /** What the template brought that the book did not have, and that is now the book's. */
  added: { labels: string[]; statuses: string[]; keywords: string[]; fields: string[] }
  /**
   * What it named that the book has no place for and was left out: field values with no such
   * field in the book nor in the template's `field_defs` (or a value the field cannot hold), and
   * plotlines the book does not have.
   */
  skipped: { fields: string[]; plotlines: string[] }
}

/** The front matter key each of a scene template's keys sets (`values` sets the fields' own). */
const SCENE_META_KEYS: Record<Exclude<keyof SceneMeta, 'values' | 'fieldDefs'>, string> = {
  pov: 'pov',
  label: 'label',
  status: 'status',
  keywords: 'keywords',
  sceneStructure: 'scene_structure',
  target: 'target',
  plotlines: 'plotlines',
}

/** The name Shiro gives a scene in `parentId` (`Vault.newSceneName`); "New scene" outside a folder. */
function autoName(
  v: Vault,
  parentId: string | undefined,
  names: string | undefined,
): { title: string; meta: Record<string, unknown> } {
  return parentId && v.node(parentId)?.kind === 'folder'
    ? v.newSceneName(parentId, names)
    : { title: v.newSceneTitle(), meta: {} }
}

/** A name as the book already spells it (labels, statuses, keywords), ignoring case. */
const spelled = (have: readonly string[], name: string) =>
  have.find((x) => x.toLowerCase() === name.toLowerCase())

/**
 * A scene made from a scene template (docs/templates/README.md, “Scene, entry and note templates”):
 * its text, and the metadata the template carries, read against this book. A point of view given as
 * a cast slot is the entry's name as it is now; a label, status or keyword the book lacks is added
 * to the book; a field value is checked against the book's scene fields, a field it lacks added
 * when the template defines it (`field_defs`) and otherwise skipped and reported; the template's
 * synopsis is a prompt and goes in `brief`, never in `synopsis`. What the maker sets (`meta`) wins
 * over the template, and an outline scene's own keys (`plan`) over both.
 *
 * Its questions' answers (`o.answers`, docs/templates/README.md, “Questions when an item is made”),
 * the defaults for any not given, come first: a choice's variant is the template the scene is made
 * from, `into: var.<name>` fills `{{<name>}}` in its text, synopsis and plotlines, and `into: pov`,
 * `label` and `title` stand for the template's own point of view, label and name, so the maker's
 * keys still win.
 *
 * Nothing is created: the caller makes the scene with the title, body and meta it gives back.
 * With no template, the outline's keys alone are read the same way.
 */
export async function sceneFromTemplate(
  v: Vault,
  asked: TextTemplate | null,
  at: ScenePlace,
  o: SceneTemplateOptions = {},
): Promise<SceneFromTemplate> {
  const cast = o.cast ?? (await castBySlot(v, o.world))
  const { answers: _answers, library: _library, asDefault, ...sources } = o
  void _answers
  void _library
  const book = bookValues(v, { cast })
  const a = asked ? await answered(v, asked, o, book) : null
  const t = a?.template ?? asked
  // Its name (docs/specs/2026-11-22-scene-names.md): the one given, else the template's way of
  // naming, else the template's own name when the writer picked it, else the book's way.
  const given = at.title ?? a?.title ?? (t && !t.names && !asDefault ? t.name : undefined)
  const named = given ? null : autoName(v, at.parentId, t?.names)
  const title = given ?? named!.title
  const vars = await newSceneVariables(v, at.parentId, { ...sources, cast, title })
  Object.assign(vars.values, at.fromChapter?.values ?? {}, a?.values ?? {})
  const own = at.meta ?? {}
  const { answers: _planAnswers, ...plan } = (at.plan ?? {}) as ScenePlan
  void _planAnswers
  // The answers stand for the template's own point of view and label; a chapter's, under both.
  const m: SceneTemplateMeta = {
    ...(at.fromChapter?.pov ? { pov: at.fromChapter.pov } : {}),
    ...(at.fromChapter?.label ? { label: at.fromChapter.label } : {}),
    ...t?.meta,
    ...(a?.pov ? { pov: a.pov } : {}),
    ...(a?.label ? { label: a.label } : {}),
  }
  // The template's keys the maker does not set, then the outline scene's own over them.
  const fromTemplate: Record<string, unknown> = {}
  for (const [k, front] of Object.entries(SCENE_META_KEYS))
    if (m[k as keyof SceneMeta] !== undefined && !(front in own))
      fromTemplate[k] = m[k as keyof SceneMeta]
  const keys: SceneMeta = { ...fromTemplate, ...plan }
  const values = {
    ...Object.fromEntries(Object.entries(m.values ?? {}).filter(([k]) => !(k in own))),
    ...plan.values,
  }
  const defs = [...(plan.fieldDefs ?? []), ...(m.fieldDefs ?? [])]
  const added: SceneFromTemplate['added'] = { labels: [], statuses: [], keywords: [], fields: [] }
  const skipped: SceneFromTemplate['skipped'] = { fields: [], plotlines: [] }
  const meta: Record<string, unknown> = {}

  if (keys.pov) {
    const pov = keys.pov.startsWith('cast.') ? cast.get(keys.pov) : keys.pov
    // A slot this book's cast does not have leaves the point of view to the writer.
    if (pov) meta.pov = pov
  }
  if (keys.label) {
    const have = vaultLabels(v).map((l) => l.name)
    const name = spelled(have, keys.label)
    if (!name) {
      await addLabels(v, [keys.label])
      added.labels.push(keys.label)
    }
    meta.label = name ?? keys.label
  }
  if (keys.status) {
    const have = statusesFor(v.project)
    const name = spelled(have, keys.status)
    if (!name) {
      await v.saveProject({ statuses: [...have, keys.status] })
      added.statuses.push(keys.status)
    }
    meta.status = name ?? keys.status
  }
  if (keys.keywords?.length) {
    const have = keywordsFor(v.project).map((k) => k.name)
    const fresh = keys.keywords.filter((k) => !spelled(have, k))
    if (fresh.length) {
      await addKeywords(v, fresh)
      added.keywords.push(...fresh)
    }
    meta.keywords = [...new Set(keys.keywords.map((k) => spelled(have, k) ?? k))]
  }
  if (keys.sceneStructure) meta.scene_structure = keys.sceneStructure
  if (keys.target) meta.target = keys.target
  if (keys.plotlines?.length) {
    const have = plotlinesFor(v.project).map((p) => p.name)
    const lines: string[] = []
    for (const raw of keys.plotlines) {
      const name = fillVariables(raw, vars)
      const found = spelled(have, name)
      if (found) lines.push(found)
      else if (name) skipped.plotlines.push(name)
    }
    if (lines.length) meta.plotlines = lines
  }
  for (const [key, raw] of Object.entries(values)) {
    let def = fieldsOf(v).find((f) => f.key === key)
    if (!def) {
      def = defs.find((f) => f.key === key)
      if (def) {
        await v.saveProject({ fields: mergedFields(v.project.fields, [fieldData(def)]) })
        added.fields.push(key)
      }
    }
    const value = def ? fieldMeta(def, raw) : undefined
    if (value === undefined) skipped.fields.push(key)
    else meta[key] = value
  }
  if (m.synopsis && !('brief' in own)) {
    const brief = fillVariables(m.synopsis, vars).trim()
    if (brief) meta.brief = brief
  }
  // The maker's keys over the template's; the outline scene's own stay over the maker's turns,
  // unless they came to nothing here (a slot this cast lacks leaves the turn's point of view).
  const planned = new Set(
    [
      ...Object.entries(SCENE_META_KEYS).flatMap(([k, front]) =>
        plan[k as keyof SceneMeta] !== undefined ? [front] : [],
      ),
      ...Object.keys(plan.values ?? {}),
    ].filter((k) => meta[k] !== undefined),
  )
  for (const [k, x] of Object.entries(own)) if (!planned.has(k)) meta[k] = x
  // The template it was made from, as a note keeps its own: Save project as template names it.
  if (asked && meta.template === undefined) meta.template = asked.id
  if (named && meta.auto_title === undefined) Object.assign(meta, named.meta)
  const synopsis = typeof meta.synopsis === 'string' ? meta.synopsis : ''
  const body = t
    ? renderTemplateBody(t.body, {
        ...vars,
        values: { ...vars.values, pov: linkTarget(meta.pov) ?? vars.values.pov ?? '', synopsis },
      })
    : ''
  // Its prompts are the plan's tips, its synopsis the aim (docs/templates, “The scene's plan”).
  const p = plannedScene(body, meta)
  return { title, body: p.body, meta: p.meta, added, skipped }
}

/**
 * What an entry template gives a new entry: its fields, empty, so they show (the kind's own first,
 * then the template's), the prompts their empty values show, and the body's text, the variables
 * of its text and prompts filled from `given` (`bookVariables`). Its questions' answers
 * (`o.answers`, docs/templates/README.md, “Questions when an item is made”), the defaults for any
 * not given, fill `{{<name>}}`, name it (`title`, for the caller to rename the entry) and can pick
 * a variant from `o.library` (else Shiro's own), its base's fields kept.
 */
export function entryFromTemplate(
  asked: EntryTemplate,
  given: Partial<TemplateVariables> = {},
  o: TemplateAnswerOptions = {},
): {
  kind: EntryKind
  data: Record<string, unknown>
  body: string
  /** Its name, from a question `into: title`; absent when none names it. */
  title?: string
  /** The entry template it was made from: a choice's variant, else the one asked. */
  template: EntryTemplate
} {
  // Its questions' answers, the defaults for any not given (docs/templates/README.md,
  // “Questions when an item is made”).
  const a = answeredTemplate(asked, o.answers, o.library, given)
  const t = a.template
  const vars = withAnswers(given, a)
  if (a.title) vars.values = { ...vars.values, title: a.title }
  // A kind of the book's own is `custom` with its id as the entry's `type` (customkinds.ts).
  const shiro = t.entryKind in KIND_FOLDERS
  const own = shiro ? KIND_FIELDS[t.entryKind as EntryKind].map((f) => f.key) : []
  const data: Record<string, unknown> = shiro ? {} : { type: t.entryKind }
  const prompts: Record<string, string> = {}
  for (const f of t.fields) {
    // A typed field is a property of the kind, which shows on every entry of it already.
    if (!f.property) data[f.key] = ''
    const prompt = fillVariables(f.prompt, vars)
    if (prompt) prompts[f.key] = prompt
  }
  // The kind's own fields with a prompt show too; the others stay behind Add field, as always.
  for (const k of own)
    if (k in prompts && !t.fields.some((f) => f.key === k && f.property)) data[k] = ''
  // The body's prompts show in the empty notes, as a field's prompt shows in the empty field.
  const body = renderTemplateBody(t.body, vars)
  const questions = promptsIn(body)
  if (questions.length) prompts.notes = questions.join(' ')
  return {
    kind: shiro ? (t.entryKind as EntryKind) : 'custom',
    // Which template it came from, as a note keeps it: its kind line and sentence read it.
    data: { ...data, ...(Object.keys(prompts).length ? { prompts } : {}), template: t.id },
    body: stripPrompts(body).trim() ? `${stripPrompts(body).trim()}\n` : '',
    ...(a.title ? { title: a.title } : {}),
    template: t,
  }
}

// ---------------------------------------------------------------- a project as a template

/**
 * What Save project as template keeps (docs/templates/README.md, “Save project as template”). Text,
 * notes' text, comments, entries' contents and scene values are never kept. The checklist shows
 * these in five groups: Setup, Outline, Cast, Templates and Publish.
 */
export interface TemplateKeep {
  binder: boolean
  extensions: boolean
  /** Labels and statuses (`labels.yaml`). */
  labels: boolean
  /** The presets' settings and the book's own editions with theirs (`compile.yaml`). */
  compile: boolean
  /** The book's own export styles its kept editions and presets use (`styles/`, 4.8). */
  styles?: boolean
  structures: boolean
  /** The scenes' synopses and beats, as the next book's prompts (with the binder). */
  synopses?: boolean
  /**
   * The cast as empty slots: one new entry of the same kind and role for each, named for its role
   * ("Lead 1") and never with the entry's name or fields. An entry keeps the slot it was made with.
   */
  cast?: boolean
  /** Asks how many points of view, when the cast has two leads or more. */
  pov?: boolean
  /**
   * The setup and outline of the template the book was made from (`outline.yaml`, `steps` and
   * `ask`), with the cast and notes of its binder its questions fill and every template it names,
   * so the next book asks its questions again. Never the answers. Needs that template.
   */
  setup?: boolean
  /**
   * The book's own templates, every kind it has in `Templates/` in both languages (its
   * subtemplates), and its defaults (`template_defaults`), whatever the binder.
   */
  templates?: boolean
  /** The book's scene fields and its properties on notes and entries (`outline.yaml` `fields`). */
  fields?: boolean
  /**
   * The book's own kinds (`.shiro/kinds`, docs/templates/README.md, “Kinds”), each as
   * `kinds/<id>.md` with the properties that show on it alone, in the book's language.
   */
  kinds?: boolean
  /** Its keywords and their colours (`labels.yaml` `keywords`). */
  keywords?: boolean
  /** Its plotlines, as the outline's lanes (`outline.yaml` `lanes`). */
  plotlines?: boolean
  /** What it calls chapters and scenes, when the writer chose (`template.md` `names`). */
  names?: boolean
  /** The Scene details layout (`outline.yaml` `details`). */
  details?: boolean
  /** The target length, words a day and the writing days (`template.md` `target` and `goals`). */
  goals?: boolean
  /**
   * With the binder, what each scene is set up with, as `binder.yaml` writes it (Save template,
   * docs/templates/README.md, “Edit template”): its point of view by slot when it is not its
   * chapter's turn, label, status, keywords, plotlines, target, scene structure and slot. Never its
   * text or values.
   */
  sceneMeta?: boolean
}

/** The words a saved template's cast slots and its point of view question are made of. */
export interface TemplateKeepWords {
  /** "Lead {n}", "Supporting {n}", one per role. */
  role: Record<CastRole, string>
  pov: { question: string; one: string; turns: string }
}

/** A folder's own defaults as `binder.yaml` writes them, for those the saved template carries. */
type FolderDefaults = (n: BinderNode) => { template?: string; chapter_template?: string }
/** What a scene is set up with, as `binder.yaml` writes it (`TemplateKeep.sceneMeta`). */
type SceneKeys = (s: BinderNode) => Record<string, unknown>

/**
 * The scenes the writer added to a book on beat cards, as cards of its saved outline
 * (docs/templates/README.md, “Save project as template”): its title by slot, its point of view by
 * slot, where it falls in the book, and its synopsis when they are kept. The template made every
 * scene with a slot; one without is the writer's.
 */
function addedCards(
  v: Vault,
  files: Record<string, string>,
  o: { synopses: boolean; slots: Map<string, string> },
): void {
  const all = v.scenes()
  const added = all.filter((s) => typeof s.meta.slot !== 'string')
  if (!added.length) return
  const own = fileIn('outline.yaml', langOf(v.project.language))
  const name = files[own] !== undefined ? own : 'outline.yaml'
  const doc = parseDocument(files[name] ?? '')
  const taken = new Set<string>()
  for (const b of (doc.get('beats') as { items?: unknown[] } | undefined)?.items ?? []) {
    const id = (b as { get?: (k: string) => unknown }).get?.('id')
    if (typeof id === 'string') taken.add(id)
  }
  const cards = added.map((s) => {
    // From the title as the template writes it, the cast by slot: never the writer's names.
    const base = idFrom(namesAsSlots(s.title, o.slots)) || 'scene'
    let id = `added-${base}`
    for (let i = 2; taken.has(id); i++) id = `added-${base}-${i}`
    taken.add(id)
    const pov = typeof s.meta.pov === 'string' ? o.slots.get(s.meta.pov) : undefined
    const synopsis = o.synopses && typeof s.meta.synopsis === 'string' ? s.meta.synopsis.trim() : ''
    return {
      id,
      name: namesAsSlots(s.title, o.slots),
      at: Math.round((all.indexOf(s) / Math.max(1, all.length)) * 100),
      ...(pov ? { pov } : {}),
      ...(synopsis ? { text: namesAsSlots(synopsis, o.slots) } : {}),
    }
  })
  if (!doc.has('beats')) doc.set('beats', [])
  for (const c of cards) doc.addIn(['beats'], doc.createNode(c, { flow: true }))
  files[name] = String(doc)
}

/**
 * The titles of a binder folder, as `binder.yaml` holds them, never any text. With `synopses`,
 * each scene's synopsis and beat come too: the next book's prompts. `defaults` gives the folder's
 * own defaults that come with it.
 */
function folderYaml(
  n: BinderNode,
  indent: string,
  synopses = false,
  defaults: FolderDefaults = () => ({}),
  /** A title or synopsis as the template writes it: the cast it names by slot. */
  named: (s: string) => string = (s) => s,
  keys: SceneKeys = () => ({}),
  /** The scene template a scene was made from, when the saved template carries it. */
  sceneTemplate: (s: BinderNode) => string | undefined = () => undefined,
  /** Its place in the binder, `.2.1` for the first chapter of the second part. */
  here = '',
): string[] {
  const out = [`${indent}- title: ${JSON.stringify(named(n.title))}`]
  for (const [k, id] of Object.entries(defaults(n))) out.push(`${indent}  ${k}: ${id}`)
  const folders = n.children.filter((c) => c.kind === 'folder')
  const scenes = n.children.filter((c) => c.kind === 'scene')
  if (folders.length) {
    out.push(`${indent}  chapters:`)
    for (const f of folders)
      out.push(
        ...folderYaml(
          f,
          `${indent}    `,
          synopses,
          defaults,
          named,
          keys,
          sceneTemplate,
          `${here}.${folders.indexOf(f) + 1}`,
        ),
      )
  }
  if (scenes.length) {
    out.push(`${indent}  scenes:`)
    for (const s of scenes) {
      // The aim the template wrote in (its `brief`, kept as made) is the template's, not the
      // writer's: it goes back as the brief, never as a synopsis.
      const fromTemplate =
        typeof s.meta.brief === 'string' &&
        typeof s.meta.synopsis === 'string' &&
        s.meta.synopsis.trim() === s.meta.brief.trim()
      const synopsis =
        synopses && !fromTemplate && typeof s.meta.synopsis === 'string'
          ? named(s.meta.synopsis.trim())
          : ''
      const beat = synopses ? structureBeatsOf(s)[0] : undefined
      // Its slot, scene template and brief come too: the template made them, not the writer
      // (docs/templates/README.md, “Save project as template”).
      // A slot the binder gives anyway (its place, or its beat when the beat is written) is not
      // written; nor a brief its scene template gives.
      const tpl = sceneTemplate(s)
      const beatOf = synopses ? structureBeatsOf(s)[0] : undefined
      const given = [
        `binder${here}.${scenes.indexOf(s) + 1}`,
        ...(beatOf ? [slotFrom('beat', beatOf)] : []),
      ]
      const slot =
        typeof s.meta.slot === 'string' && SLOT_ID.test(s.meta.slot) && !given.includes(s.meta.slot)
          ? s.meta.slot
          : ''
      const brief = !tpl && typeof s.meta.brief === 'string' ? named(s.meta.brief.trim()) : ''
      const own = {
        ...(brief ? { brief } : {}),
        ...(tpl ? { template: tpl } : {}),
        ...(slot ? { slot } : {}),
        ...(isSceneNaming(s.meta.auto_title) ? { names: s.meta.auto_title } : {}),
      }
      const merged: Record<string, unknown> = { ...keys(s), ...own }
      if (typeof merged.slot === 'string' && given.includes(merged.slot)) delete merged.slot
      const more = Object.entries(merged).map(
        ([k, x]) => `, ${k}: ${stringifyYaml(x, { collectionStyle: 'flow', lineWidth: 0 }).trim()}`,
      )
      const title = JSON.stringify(named(s.title))
      out.push(
        synopsis || beat || more.length
          ? `${indent}    - { title: ${title}${synopsis ? `, synopsis: ${JSON.stringify(synopsis)}` : ''}${beat ? `, beat: ${JSON.stringify(beat)}` : ''}${more.join('')} }`
          : `${indent}    - ${title}`,
      )
    }
  }
  return out
}

/**
 * The points of view a book's chapters took in turn when it was made (`pov_turns`), by chapter id,
 * in the order `applyBookTemplate` gave them: a scene whose point of view is still its chapter's
 * turn needs none of its own in a saved template.
 */
function turnsByChapter(v: Vault, cast: Map<string, string>): Map<string, string> {
  const povs = povTurnsOf(v.project).flatMap((s) => cast.get(s) ?? [])
  const out = new Map<string, string>()
  if (!povs.length) return out
  let i = 0
  const walk = (f: BinderNode) => {
    for (const c of f.children) if (c.kind === 'folder') walk(c)
    if (f !== v.manuscript && f.children.some((c) => c.kind === 'scene'))
      out.set(f.id, povs[i++ % povs.length]!)
  }
  for (const c of v.manuscript.children) if (c.kind === 'folder') walk(c)
  return out
}

async function readDir(fs: VaultFs, dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (!(await fs.exists(dir))) return out
  for (const e of await fs.list(dir))
    if (e.kind === 'file') out[e.name] = await fs.read(`${dir}/${e.name}`)
  return out
}

/** Templates by subtemplate list, as ids, and their files by path in a book template's folder. */
interface CarriedTemplates {
  ids: Subtemplates
  files: Record<string, string>
  /** The names of those that held text, now prompts (`promptedBody`). */
  prompted?: string[]
}

/** Every kind of template a book keeps, its folder in `Templates/` and its list in a book template. */
const KEPT_KINDS = (Object.entries(SUBTEMPLATE_LISTS) as [SubtemplateList, TemplateDirKind][]).map(
  ([list, kind]) => ({ list, kind, dir: TEMPLATE_DIRS[kind] }),
)
type TemplateDirKind = keyof typeof TEMPLATE_DIRS

/** A template's files as a book template's folder keeps them: `<list>/<id>.md`, `.fr.md`… */
function templateFiles(list: SubtemplateList, t: ItemTemplate): Record<string, string> {
  const sources: Partial<Record<Language, string>> = Object.keys(t.sources).length
    ? t.sources
    : { [t.language]: t.source }
  const out: Record<string, string> = {}
  for (const l of LANGUAGES)
    if (sources[l] !== undefined) out[fileIn(`${list}/${t.id}.md`, l)] = sources[l]
  return out
}

/**
 * The book's own templates (its `Templates/`), every kind it has and both languages, as a book
 * template's folder carries them (`scenes/`, `entries/`, `notes/`, and `chapters/` once chapter
 * templates are read). One the book cannot use for a problem is left behind, as the saved
 * template would be refused for it.
 */
async function ownTemplateFiles(
  v: Vault,
  /** The kinds the saved template brings: an entry template of another of the book's is left behind. */
  kinds: ReadonlySet<string>,
): Promise<CarriedTemplates> {
  const out: CarriedTemplates = { ids: noSubtemplates(), files: {}, prompted: [] }
  const lang = langOf(v.project.language)
  for (const { list, kind, dir } of KEPT_KINDS) {
    const files: Record<string, string> = {}
    for (const [file, text] of Object.entries(await readDir(v.fs, dir)))
      if (/\.md$/.test(file)) files[`${dir}/${file}`] = text
    for (const f of itemTemplatesFromFiles(files, lang)) {
      const t = f.template
      if (!t || f.problems.length || (t.kind as string) !== kind) continue
      if (t.kind === 'entry' && !(t.entryKind in KIND_FOLDERS) && !kinds.has(t.entryKind)) continue
      if (!out.ids[list].includes(t.id)) out.ids[list].push(t.id)
      // A book template holds no text (docs/templates/README.md, “No text”): a paragraph of the
      // writer's in a template of the book's becomes a prompt that holds it, and is said so.
      const own = templateFiles(list, t)
      for (const [path, text] of Object.entries(own)) {
        const { data, body, yaml } = parseFile(text)
        // A Fountain synopsis line is a script's; in a prose book it is text
        // (docs/templates/README.md, “No text”).
        const prompted = promptedBody(body, { script: (v.project.format ?? 'prose') !== 'prose' })
        if (prompted === body) continue
        own[path] = serializeFile(data, prompted, yaml)
        if (!out.prompted!.includes(t.name)) out.prompted!.push(t.name)
      }
      Object.assign(out.files, own)
    }
  }
  return out
}

/** The subtemplate list a kind of template is in (`scene` → `scenes`). */
const listOfKind = (kind: string): SubtemplateList | undefined =>
  KEPT_KINDS.find((k) => k.kind === kind)?.list

/**
 * The templates a kept setup names (Keep the setup): its answers' and tropes' (each choice's
 * subtemplates, as the template resolved them), its cards', and those of the cast and notes of
 * its binder that come with it, with the bases of its entry templates; found among the templates
 * the setup's book template carries, its library's included, so the saved template carries them
 * all and is refused for none.
 */
function setupTemplates(
  source: BookTemplate,
  plans: { cast: CastPlan[]; notes: NotePlan[] },
): CarriedTemplates {
  const want = noSubtemplates()
  const add = (list: SubtemplateList, id?: string) => {
    if (id && !want[list].includes(id)) want[list].push(id)
  }
  for (const q of source.ask)
    for (const c of q.choices)
      for (const [list, ids] of Object.entries(c.subtemplates ?? {}))
        for (const id of ids) add(list as SubtemplateList, id)
  for (const b of source.beats) add('scenes', b.template)
  for (const c of plans.cast) add('entries', c.template)
  for (const n of plans.notes) add('notes', n.template)
  const out: CarriedTemplates = { ids: noSubtemplates(), files: {} }
  for (const list of Object.keys(want) as SubtemplateList[])
    for (let i = 0; i < want[list].length; i++) {
      const id = want[list][i]!
      const t = source.templates.find((x) => listOfKind(x.kind) === list && x.id === id)
      if (!t) continue
      out.ids[list].push(id)
      Object.assign(out.files, templateFiles(list, t))
      if (t.kind === 'entry' && t.base) add('entries', t.base)
    }
  return out
}

/**
 * The cast and notes a kept setup brings from its template's binder, as the template wrote them
 * (its slots, templates and links): the entries and notes its questions write into (`into:`) and
 * those beside them, so the saved template's questions have somewhere to write.
 */
function setupBinder(source: BookTemplate): {
  cast: unknown[]
  notes: unknown[]
  plans: { cast: CastPlan[]; notes: NotePlan[] }
} {
  const f = source.files
  const text = f[fileIn('binder.yaml', source.language)] ?? f['binder.yaml'] ?? ''
  let raw: Record<string, unknown> = {}
  try {
    raw = (parseYaml(text) ?? {}) as Record<string, unknown>
  } catch {
    // The source template was read already: a broken binder made it refused.
  }
  const list = (x: unknown) => (Array.isArray(x) ? x : [])
  return {
    cast: list(raw.cast),
    notes: list(raw.notes),
    plans: { cast: source.binder?.cast ?? [], notes: source.binder?.notes ?? [] },
  }
}

/** A template's id-like word from a name: `{{cast.lead-1}}` → `cast-lead-1`. */
const idFrom = (name: string) => slotFrom('', name).slice(1)

/** `text` with each of the names replaced by its variable (`Nell` → `{{cast.lead-1}}`). */
function namesAsSlots(text: string, slots: Map<string, string>): string {
  let out = text
  for (const [name, slot] of [...slots].sort((a, b) => b[0].length - a[0].length)) {
    if (!name.trim()) continue
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(
      new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${esc}(?![\\p{L}\\p{M}\\p{N}])`, 'gu'),
      `{{${slot}}}`,
    )
  }
  return out
}

/** A scene field or property as a book template's `outline.yaml` writes it: not its books. */
function fieldYaml(f: SceneFieldDef): Record<string, unknown> {
  const { books: _books, scope: _scope, ...rest } = fieldData(f) as SceneFieldDef
  void _books
  void _scope
  return rest as unknown as Record<string, unknown>
}

/**
 * The files of a book template made from this project's set-up (Save project as template),
 * by path inside the template's folder, and the structures that go with it: the book's copies of
 * its structures when they differ from Shiro's own, for the plugin that carries the template.
 * What each kept thing becomes (docs/templates/README.md, “Save project as template”):
 *
 * - `template.md`: what the book is (`genre`, `fiction`, `shape`, `format`, `audience`), its
 *   structures, `extensions`, `names`, `target` and `goals`, its `subtemplates` and `defaults`,
 *   and the kept setup's `steps` and `ask`;
 * - `binder.yaml`: its parts, chapters (with their own `template` and `chapter_template`) and
 *   scene titles, its notes by title, template and slot, and its cast as empty slots, with the
 *   kept setup's cast and notes;
 * - `outline.yaml` (and `outline.fr.yaml`, a kept setup's): its plotlines as `lanes`, its scene
 *   fields and properties as `fields`, its Scene details layout as `details`;
 * - `labels.yaml`: `labels`, `statuses` and `keywords`; `compile.yaml`: its presets' settings and
 *   its own editions, and `styles/`: the styles of its own they use;
 * - `scenes/`, `entries/`, `notes/` (and `chapters/`): its own templates, and every template the
 *   kept setup names.
 */
export async function bookTemplateFiles(
  v: Vault,
  /** Its name and description, and its shelf group and icon among the writer's own (4.10). */
  meta: { id: string; name: string; description?: string; category?: string; icon?: string },
  keep: TemplateKeep,
  words?: TemplateKeepWords,
  /** The template the book was made from, as installed: Keep the setup copies its setup. */
  source?: BookTemplate | null,
  /** The book's World as the app holds it open (a series' shared one), for its own kinds. */
  open?: World,
): Promise<{
  files: Record<string, string>
  structures: Record<string, string>
  /** The book's own templates that held text, by name, kept as prompts. */
  prompted: string[]
}> {
  const p = v.project
  // Only the setup of the template this book was made from, and only when it was set up with one.
  const setup = keep.setup && source && p.template === source.id && setupOf(p) ? source.files : null
  const setupHead: Record<string, unknown> = setup
    ? parseFile(setup[fileIn('template.md', source!.language)] ?? setup['template.md'] ?? '').data
    : {}
  const setupAsk = Array.isArray(setupHead.ask) && setupHead.ask.length ? setupHead.ask : null
  const fromSetup = setup ? setupBinder(source!) : { cast: [], notes: [], plans: null }
  // The kinds it brings: a kept setup's, as its template has them, then the book's own over them.
  const kinds = await keptKinds(v, keep, setup, open)
  const brought = new Set(
    Object.keys(kinds.files).map((path) =>
      path.replace(/^kinds\/|(\.(fr|de|es|hi|ja))?\.md$/g, ''),
    ),
  )
  // The templates the saved template carries: the book's own, and every one the setup names (the
  // book's own copy winning, with the writer's edits).
  const own = keep.templates
    ? await ownTemplateFiles(v, brought)
    : { ids: noSubtemplates(), files: {} }
  const named = fromSetup.plans
    ? setupTemplates(source!, fromSetup.plans)
    : { ids: noSubtemplates(), files: {} }
  const carries = (list: SubtemplateList, id: string) =>
    own.ids[list].includes(id) || named.ids[list].includes(id)

  const head = [
    '---',
    'template: book',
    yamlLine('name', meta.name),
    ...(meta.description ? [yamlLine('description', meta.description)] : []),
    ...(meta.category?.trim() ? [yamlLine('category', meta.category.trim())] : []),
    ...(meta.icon ? [`icon: ${meta.icon}`] : []),
  ]
  // What the book is, so the next one is the same: its genre, or fiction and shape, its format and
  // its readers.
  const b = bookOf(p, v.series)
  if (b.genre) head.push(`genre: ${b.genre}`)
  head.push(`fiction: ${b.fiction}`, `shape: ${b.shape}`, `format: ${b.format}`)
  if (b.audience) head.push(`audience: ${b.audience}`)
  // Its words for chapter and scene, when the writer chose them; else the next book's own.
  const names = bookNames(p, v.series)
  if (keep.names && (names.own.chapter || names.own.scene || names.own.newScenes))
    head.push(
      `names: { ${[
        ...(names.own.chapter
          ? [`chapter: ${JSON.stringify(names.ownWord ?? names.chapter)}`]
          : []),
        ...(names.own.scene ? [`scene: ${names.scene}`] : []),
        ...(names.own.newScenes ? [`new_scenes: ${names.newScenes}`] : []),
      ].join(', ')} }`,
    )
  const structures: Record<string, string> = {}
  if (keep.structures) {
    const id = typeof p.structure === 'string' ? p.structure : ''
    const sid = typeof p.scene_structure === 'string' ? p.scene_structure : ''
    if (id) head.push(`structure: ${id}`)
    if (sid) head.push(`scene_structure: ${sid}`)
    // The book's copies travel only when the writer changed them, or they are not Shiro's own.
    const own = new Map(builtinStructures(p.language).map((s) => [s.id, s] as const))
    const copies = await readDir(v.fs, STRUCTURES_DIR)
    for (const [file, text] of Object.entries(copies)) {
      const f = structureFileName(file)
      if (!f || (f.id !== id && f.id !== sid)) continue
      const b = own.get(f.id)
      if (!b || b.text.trim() !== text.trim()) structures[file] = text
    }
  }
  if (keep.goals && p.goals?.target) head.push(`target: ${p.goals.target}`)
  // Words a day and the writing days; never a deadline, which is this book's date.
  if (keep.goals) {
    const g = p.goals ?? {}
    const days = Array.isArray(g.writingDays) ? g.writingDays : []
    const parts = [
      ...(g.daily && g.daily > 0 ? [`daily: ${g.daily}`] : []),
      ...(days.length && days.length < 7 ? [`writing_days: [${days.join(', ')}]`] : []),
    ]
    if (parts.length) head.push(`goals: { ${parts.join(', ')} }`)
  }
  if (keep.extensions && extensionsOn(p).length)
    head.push(`extensions: [${extensionsOn(p).join(', ')}]`)
  // A setup's beat cards are how the next book starts, its answers shaping them again
  // (docs/templates/README.md, “Save project as template”); else its binder, when it has chapters.
  const onCards = !!setup && source!.start === 'beats'
  if (onCards) head.push('start: beats')
  else if (keep.binder && v.manuscript.children.some((c) => c.kind === 'folder'))
    head.push('start: chapters')
  // The process the book follows, with its notes: the next book starts on it too. Its notes are
  // the process's (in its folder of Notes), so the binder below never keeps them.
  const followed = activeProcess(v)
  if (keep.binder && followed) head.push(`process: ${followed.def.id}`)
  // Its own templates by list, and the defaults that name what it carries.
  if (keep.templates) {
    // With its setup, what an answer brings stays the answer's: the files come, the list does not
    // name them (docs/templates/README.md, “Save project as template”).
    const byAnswer = noSubtemplates()
    if (setup)
      for (const c of chosenAnswers(source!, setupOf(p)?.answers ?? {}))
        for (const k of Object.keys(byAnswer) as SubtemplateList[])
          for (const id of c.subtemplates?.[k] ?? [])
            if (!source!.subtemplates[k].includes(id)) byAnswer[k].push(id)
    const lists = Object.fromEntries(
      (Object.entries(own.ids) as [SubtemplateList, string[]][])
        .map(([k, ids]) => [k, ids.filter((id) => !byAnswer[k].includes(id))] as const)
        .filter(([, ids]) => ids.length),
    )
    if (Object.keys(lists).length)
      head.push(stringifyYaml({ subtemplates: lists }, { lineWidth: 0 }).trimEnd())
    const d = keptDefaults(templateDefaultsOf(p), carries, brought)
    if (hasDefaults(d)) head.push(stringifyYaml({ defaults: d }, { lineWidth: 0 }).trimEnd())
  }

  // The cast as empty slots. An entry the template the book was made from created keeps that
  // template's own line for it (its slot, name as the template wrote it, template and links), and
  // one a kept setup brings is the setup's: its questions write into those slots. Any other lead
  // or supporting role is named for its role, "Lead 1", "Supporting 2".
  const made = source && p.template === source.id ? source : null
  const madeBinder = made ? (setup ? fromSetup : setupBinder(made)) : null
  const world = await World.open(v.fs, rootOf(v))
  const slotOfEntry = (e: { data: Record<string, unknown> } | undefined) =>
    typeof e?.data.slot === 'string' && /^cast\./.test(e.data.slot) && SLOT_ID.test(e.data.slot)
      ? e.data.slot
      : ''
  const held = new Set(world.list().map(slotOfEntry).filter(Boolean))
  const answerCast = made ? made.ask.flatMap((q) => q.choices.flatMap((c) => c.cast ?? [])) : []
  const lib = builtinItemLibrary(langOf(p.language))
  // A template the saved one carries or Shiro has; another is left out, so it is never refused.
  const known = (id: unknown) =>
    typeof id === 'string' &&
    (carries('entries', id) || lib.some((x) => x.kind === 'entry' && x.id === id))
  const planLines: unknown[] = []
  /** Slots that are the setup's or the template's: the role-named slots never take them. */
  const theirs = new Set<string>()
  /** A slot a kept setup's question writes into (`into: note.premise`, `cast.magic.rule`). */
  const written = (slot: string) =>
    !!setup &&
    source!.ask.some((q) => !!q.into && (q.into === slot || q.into.startsWith(`${slot}.`)))
  if (setup) {
    // The setup's cast, but for a member the writer removed from the book that no question needs.
    planLines.push(
      ...fromSetup.cast.filter((raw) => {
        const slot = (raw as { slot?: unknown } | null)?.slot
        return !keep.cast || typeof slot !== 'string' || held.has(slot) || written(slot)
      }),
    )
    for (const c of [...(fromSetup.plans?.cast ?? []), ...answerCast])
      if (c.slot) theirs.add(c.slot)
  } else if (keep.cast && madeBinder) {
    for (const raw of madeBinder.cast) {
      const slot = (raw as { slot?: unknown } | null)?.slot
      if (typeof slot !== 'string' || !held.has(slot)) continue
      const { template, ...rest } = raw as Record<string, unknown>
      planLines.push(known(template) ? raw : rest)
      theirs.add(slot)
    }
    for (const c of answerCast) {
      if (!c.slot || !held.has(c.slot) || theirs.has(c.slot)) continue
      planLines.push({
        name: c.name,
        ...(known(c.template) ? { template: c.template } : {}),
        ...(c.kind ? { kind: c.kind } : {}),
        ...(c.role ? { role: c.role } : {}),
        slot: c.slot,
        ...(c.links ? { links: c.links } : {}),
        ...(c.relations ? { relations: c.relations } : {}),
        ...(c.spark ? { spark: c.spark } : {}),
      })
      theirs.add(c.slot)
    }
  }
  const slots: string[] = []
  /** The saved slot of each entry of the cast, by its name now: plotlines name them so. */
  const slotOf = new Map<string, string>()
  // A name the template gave and no question asks for ("The threat") is the template's words, not
  // the writer's: a title that says it stays as it is (docs/templates/README.md,
  // “Save project as template”).
  const asked = new Set(
    (made?.ask ?? []).flatMap((q) => (q.type === 'name' && q.into ? [q.into] : [])),
  )
  const given = made ? castNames(made, {}) : new Map<string, string>()
  for (const e of world.list()) {
    const slot = slotOfEntry(e)
    if (!theirs.has(slot)) continue
    if (!asked.has(slot) && given.get(slot) === e.name) continue
    slotOf.set(e.name, slot)
  }
  const leads = [
    ...[...(fromSetup.plans?.cast ?? []), ...(planLines as CastPlan[])].flatMap((c) =>
      c && c.role === 'lead' && typeof c.slot === 'string' ? [c.slot] : [],
    ),
  ]
  if (keep.cast && words) {
    const seen = new Map<string, number>()
    const used = new Set(theirs)
    // A character made from one of the book's entry templates is named for it ("Detective"), as
    // the template's own slots are (docs/templates/README.md, “Save project as template”); another
    // by its role.
    const entryTemplates = (await readOwnTemplates(v.fs, p.language)).templates.filter(
      (x) => x.kind === 'entry',
    )
    const castMembers = readCast(v.project.cast).filter(
      (m) => m.role === 'lead' || m.role === 'supporting',
    )
    const castEntries = castMembers.map((c) => world.list().find((x) => x.name === c.entry))
    const madeFrom = (e: { data: Record<string, unknown> } | undefined) => {
      const id = e?.data.template
      return typeof id === 'string' ? entryTemplates.find((x) => x.id === id) : undefined
    }
    // Numbered only when the book has more than one of it.
    const many = new Map<string, number>()
    castMembers.forEach((c, n) => {
      const base = madeFrom(castEntries[n])?.id ?? c.role
      many.set(base, (many.get(base) ?? 0) + 1)
    })
    // Leads and supporting roles; a character only mentioned, or new, is no slot to fill.
    castMembers.forEach((c, n) => {
      const e = castEntries[n]
      const mine = slotOfEntry(e)
      if (mine && theirs.has(mine)) return
      const from = madeFrom(e)
      const base = from?.id ?? c.role
      let i = (seen.get(base) ?? 0) + 1
      let slot = mine && !used.has(mine) ? mine : `cast.${base}-${i}`
      while (used.has(slot)) slot = `cast.${base}-${++i}`
      seen.set(base, i)
      used.add(slot)
      slotOf.set(c.entry, slot)
      if (c.role === 'lead') leads.push(slot)
      const name = from
        ? (many.get(base) ?? 0) > 1
          ? `${from.name} ${i}`
          : from.name
        : words.role[c.role].replace('{n}', String(i))
      slots.push(
        `  - { name: ${JSON.stringify(name)}, kind: ${e?.kind ?? 'character'}, role: ${c.role}, slot: ${slot} }`,
      )
    })
    // A setup kept asks its own questions, its points of view among them.
    if (keep.pov && [...new Set(leads)].length > 1 && !setupAsk)
      head.push(
        'ask:',
        '  - id: pov',
        `    question: ${JSON.stringify(words.pov.question)}`,
        '    choices:',
        '      - id: one',
        `        label: ${JSON.stringify(words.pov.one)}`,
        '      - id: turns',
        `        label: ${JSON.stringify(words.pov.turns)}`,
        `        pov: [${[...new Set(leads)].join(', ')}]`,
      )
  }
  if (setup) {
    const kept = {
      ...(Array.isArray(setupHead.steps) && setupHead.steps.length
        ? { steps: setupHead.steps }
        : {}),
      ...(setupAsk ? { ask: setupAsk } : {}),
    }
    if (Object.keys(kept).length) head.push(stringifyYaml(kept, { lineWidth: 0 }).trimEnd())
  }
  head.push('---', '')
  const files: Record<string, string> = { 'template.md': `${head.join('\n')}\n` }
  // The templates it carries: the setup's first, then the book's own copies over them.
  Object.assign(files, named.files, own.files, kinds.files)
  Object.assign(files, await outlineFiles(v, keep, setup, source ?? null, slotOf, kinds.keys))
  // On cards, the scenes the writer added (those with no slot: the template made every other)
  // become cards of the outline where they fall in the book, in the book's language.
  if (onCards && keep.binder) addedCards(v, files, { synopses: !!keep.synopses, slots: slotOf })

  // The binder: its folders, its notes and its cast, and the kept setup's cast and notes. On
  // cards, its chapters are the outline's to make.
  const lines: string[] = []
  if (keep.binder && !onCards) {
    const top = v.manuscript.children.filter((c) => c.kind === 'folder')
    const parts = top.length > 0 && top.every((f) => f.children.some((c) => c.kind === 'folder'))
    // A folder's own defaults come when it carries the template they name.
    const defaults: FolderDefaults = (n) => ({
      ...(typeof n.meta.template === 'string' && carries('scenes', n.meta.template)
        ? { template: n.meta.template }
        : {}),
      ...(typeof n.meta.chapter_template === 'string' &&
      carries('chapters', n.meta.chapter_template)
        ? { chapter_template: n.meta.chapter_template }
        : {}),
    })
    const keys = keep.sceneMeta ? sceneKeys(v, slotOf, await castBySlot(v, world)) : undefined
    // Scenes at the book's root, before its first chapter, in place 0 (docs/templates/README.md,
    // “Templates from other apps”).
    const rootScenes = v.manuscript.children.filter((c) => c.kind === 'scene')
    if (rootScenes.length) {
      const yaml = folderYaml(
        { ...v.manuscript, children: rootScenes },
        '',
        !!keep.synopses,
        () => ({}),
        (s) => namesAsSlots(s, slotOf),
        keys,
        (s) =>
          typeof s.meta.template === 'string' && carries('scenes', s.meta.template)
            ? s.meta.template
            : undefined,
        '.0',
      )
      lines.push('scenes:', ...yaml.slice(yaml.indexOf('  scenes:') + 1).map((l) => l.slice(2)))
    }
    if (top.length) {
      lines.push(parts ? 'parts:' : 'chapters:')
      for (const f of top)
        lines.push(
          ...folderYaml(
            f,
            '  ',
            !!keep.synopses,
            defaults,
            (s) => namesAsSlots(s, slotOf),
            keys,
            (s) =>
              typeof s.meta.template === 'string' && carries('scenes', s.meta.template)
                ? s.meta.template
                : undefined,
            `.${top.indexOf(f) + 1}`,
          ),
        )
    }
  }
  const notes: string[] = []
  const noteSlots = new Set<string>()
  // The notes the template made, by slot, as it titled them and as this book has them: one whose
  // title the writer kept is saved with the template's own title, its variables included.
  const madeNotes = new Map<string, { title: string; as: string }>()
  if (made) {
    const answersMade = setupOf(p)?.answers ?? {}
    const names = castNames(made, answersMade)
    for (const n of resolvedPlan(made, answersMade).notes)
      if (n.slot) madeNotes.set(n.slot, { title: n.title, as: fillNames(n.title, names) })
  }
  const noteTitle = (n: BinderNode, slot: string) => {
    const m = madeNotes.get(slot)
    return m && m.as === n.title ? m.title : namesAsSlots(n.title, slotOf)
  }
  // Every note, those in folders too (a Scrivener project's Characters folder), by title: a
  // template's notes have no folders (docs/templates/README.md, “Templates from other apps”). A
  // process's step notes are its process's to make again, not the binder's.
  const allNotes = (ns: BinderNode[]): BinderNode[] =>
    ns.flatMap((c) =>
      c.kind === 'note'
        ? typeof c.meta.process === 'string'
          ? []
          : [c]
        : c.kind === 'folder'
          ? allNotes(c.children)
          : [],
    )
  if (keep.binder)
    for (const n of allNotes(v.notes.children)) {
      // A note keeps its slot, and the template it was made from when that template comes too.
      const slot = typeof n.meta.slot === 'string' && SLOT_ID.test(n.meta.slot) ? n.meta.slot : ''
      const tpl =
        typeof n.meta.template === 'string' && carries('notes', n.meta.template)
          ? n.meta.template
          : ''
      if (slot) noteSlots.add(slot)
      notes.push(
        slot || tpl
          ? `  - { title: ${JSON.stringify(noteTitle(n, slot))}${tpl ? `, template: ${tpl}` : ''}${slot ? `, slot: ${slot}` : ''} }`
          : `  - ${JSON.stringify(namesAsSlots(n.title, slotOf))}`,
      )
    }
  const flow = (x: unknown) =>
    `  - ${stringifyYaml(x, { collectionStyle: 'flow', lineWidth: 0 }).trim()}`
  for (const n of fromSetup.notes) {
    const slot = (n as { slot?: unknown } | null)?.slot
    if (typeof slot === 'string' && noteSlots.has(slot)) continue
    // One the writer removed from the book stays out, unless a question writes into it.
    if (keep.binder && typeof slot === 'string' && !written(slot)) continue
    notes.push(flow(n))
  }
  if (notes.length) lines.push('notes:', ...notes)
  const cast = [...planLines.map(flow), ...slots]
  if (cast.length) lines.push('cast:', ...cast)
  if (lines.length) files['binder.yaml'] = `${lines.join('\n')}\n`

  if (keep.labels || keep.keywords) {
    const lines: string[] = []
    if (keep.labels && Array.isArray(p.labels) && p.labels.length) {
      lines.push('labels:')
      for (const l of p.labels)
        lines.push(`  - { name: ${JSON.stringify(l.name)}, color: ${l.color} }`)
    }
    if (keep.labels && Array.isArray(p.statuses) && p.statuses.length) {
      lines.push('statuses:')
      for (const s of p.statuses) lines.push(`  - ${JSON.stringify(s)}`)
    }
    const keywords = keep.keywords ? keywordsFor(p) : []
    if (keywords.length) {
      lines.push('keywords:')
      for (const k of keywords)
        lines.push(`  - { name: ${JSON.stringify(k.name)}, color: ${k.color} }`)
    }
    if (lines.length) files['labels.yaml'] = `${lines.join('\n')}\n`
  }
  Object.assign(files, await keptCompileFiles(v, keep))
  return { files, structures, prompted: own.prompted ?? [] }
}

/**
 * What each scene of the book is set up with, as a template's `binder.yaml` writes it
 * (`TemplateKeep.sceneMeta`): its point of view by its slot, unless it is its chapter's turn; a
 * point of view the cast has no slot for is the writer's character, and stays behind.
 */
function sceneKeys(v: Vault, slots: Map<string, string>, cast: Map<string, string>): SceneKeys {
  const turns = turnsByChapter(v, cast)
  const named = (s: string) => namesAsSlots(s, slots)
  // What every new scene of the book starts with is no setting of this one.
  const fresh: Record<string, unknown> = {
    status: statusesFor(v.project)[0],
    ...builtinDefaultMeta(v.project),
    ...fieldDefaults(v),
  }
  return (s) => {
    const m = Object.fromEntries(
      Object.entries(s.meta).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(fresh[k])),
    )
    const out: Record<string, unknown> = {}
    const pov = linkTarget(m.pov)
    const turn = turns.get(v.parentOf(s.id)?.id ?? '')
    if (pov && pov !== turn && slots.has(pov)) out.pov = slots.get(pov)
    for (const k of ['label', 'status'] as const)
      if (typeof m[k] === 'string' && m[k]) out[k] = m[k]
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === 'string') : [])
    if (list(m.keywords).length) out.keywords = list(m.keywords)
    if (list(m.plotlines).length) out.plotlines = list(m.plotlines).map(named)
    if (typeof m.target === 'number' && m.target > 0) out.target = m.target
    if (typeof m.scene_structure === 'string' && m.scene_structure)
      out.scene_structure = m.scene_structure
    if (typeof m.slot === 'string' && SLOT_ID.test(m.slot)) out.slot = m.slot
    return out
  }
}

/**
 * The kinds a saved template brings (`kinds/<id>.md`), and the properties their files hold: a kept
 * setup's kinds as its template wrote them, in both languages, then each of the book's own kinds
 * (`keep.kinds`) in its language, over the setup's by id, with the book's properties that show on
 * it alone and that a kind's file can hold. A property it holds is left out of `outline.yaml`.
 */
async function keptKinds(
  v: Vault,
  keep: TemplateKeep,
  setup: Record<string, string> | null,
  open?: World,
): Promise<{ files: Record<string, string>; keys: Set<string> }> {
  const files: Record<string, string> = {}
  const keys = new Set<string>()
  for (const [path, text] of Object.entries(setup ?? {}))
    if (/^kinds\/[^/]+\.md$/.test(path)) files[path] = text
  if (!keep.kinds) return { files, keys }
  const all = fieldsOf(v, 'all')
  for (const k of await readCustomKinds((open ?? v).fs)) {
    if (!isCustomKindId(k.id)) continue
    const properties: Record<string, Record<string, unknown>> = {}
    for (const f of all) {
      if (f.on?.length !== 1 || f.on[0] !== k.id) continue
      if (!(TEMPLATE_FIELD_TYPES as readonly string[]).includes(f.type)) continue
      properties[f.key] = {
        type: f.type,
        name: f.name,
        ...(f.long ? { long: true } : {}),
        ...(f.options && (f.type === 'list' ? f.options.length : true)
          ? { options: f.options }
          : {}),
        ...(f.kinds?.length ? { kinds: f.kinds } : {}),
      }
      keys.add(f.key)
    }
    for (const l of LANGUAGES) if (l !== 'en') delete files[fileIn(`kinds/${k.id}.md`, l)]
    files[`kinds/${k.id}.md`] = serializeFile(
      {
        name: k.name,
        ...(k.icon ? { icon: k.icon } : {}),
        ...(Object.keys(properties).length ? { properties } : {}),
      },
      '',
    )
  }
  return { files, keys }
}

/** The book's defaults that name a template the saved template carries, or the plain item. */
function keptDefaults(
  d: TemplateDefaults,
  carries: (list: SubtemplateList, id: string) => boolean,
  kinds: ReadonlySet<string>,
): TemplateDefaults {
  const out: TemplateDefaults = {}
  for (const k of ['chapter', 'scene', 'note'] as const) {
    const id = d[k]
    if (id === null || (id && carries(`${k}s`, id))) out[k] = id
  }
  for (const k of ['entry', 'role'] as const) {
    const kept = Object.entries(d[k] ?? {}).filter(
      ([key, id]) =>
        (id === null || (!!id && carries('entries', id))) &&
        // A kind of the book's own needs to come with the template.
        (k === 'role' || key in KIND_FOLDERS || kinds.has(key)),
    )
    if (kept.length) out[k] = Object.fromEntries(kept)
  }
  return out
}

/**
 * `outline.yaml` for a saved template: the kept setup's outline in both languages, as its
 * template wrote it, with the book's own plotlines, fields and details layout beside what it
 * holds; or, with no setup kept, the book's alone. A plotline that names the cast names it by
 * slot (`{{cast.lead-1}}`), so the next book's lane takes its lead's name.
 */
async function outlineFiles(
  v: Vault,
  keep: TemplateKeep,
  setup: Record<string, string> | null,
  source: BookTemplate | null,
  slots: Map<string, string>,
  /** The properties its kinds' files hold already. */
  inKinds: ReadonlySet<string>,
): Promise<Record<string, string>> {
  const p = v.project
  const fromSetup = setup && source ? source : null
  // The setup's lanes as this book has them, named with its cast now.
  const cast = await castBySlot(v)
  const theirs = new Set((fromSetup?.lanes ?? []).map((l) => fillNames(l.name, cast)))
  const ids = new Set((fromSetup?.lanes ?? []).map((l) => l.id))
  const lanes: Lane[] = []
  if (keep.plotlines)
    for (const pl of p.plotlines ?? []) {
      if (theirs.has(pl.name)) continue
      const name = namesAsSlots(pl.name, slots)
      let id = idFrom(name) || 'lane'
      for (let i = 2; ids.has(id); i++) id = `${idFrom(name) || 'lane'}-${i}`
      ids.add(id)
      lanes.push({ id, name, color: pl.color })
    }
  const setupKeys = new Set((fromSetup?.fields ?? []).map((f) => f.key))
  const fields = keep.fields
    ? (p.fields ?? []).filter((f) => !setupKeys.has(f.key) && !inKinds.has(f.key)).map(fieldYaml)
    : []
  const details = keep.details && p.details ? p.details : null
  if (!lanes.length && !fields.length && !details)
    return Object.fromEntries(
      LANGUAGES.map((l) => fileIn('outline.yaml', l)).flatMap((n) =>
        setup?.[n] !== undefined ? [[n, setup[n]!]] : [],
      ),
    )
  const out: Record<string, string> = {}
  const texts = setup
    ? LANGUAGES.map((l) => fileIn('outline.yaml', l)).filter((n) => setup[n] !== undefined)
    : []
  if (!texts.length) {
    out['outline.yaml'] = stringifyYaml(
      {
        ...(lanes.length ? { lanes } : {}),
        ...(fields.length ? { fields } : {}),
        ...(details ? { details } : {}),
      },
      { lineWidth: 0 },
    )
    return out
  }
  for (const name of texts) {
    const doc = parseDocument(setup![name]!)
    const add = (key: string, items: unknown[]) => {
      if (!items.length) return
      if (!doc.has(key)) doc.set(key, doc.createNode([]))
      for (const x of items) doc.addIn([key], doc.createNode(x, { flow: true }))
    }
    add('lanes', lanes)
    add('fields', fields)
    if (details) doc.set('details', doc.createNode(details))
    out[name] = doc.toString({ lineWidth: 0 })
  }
  return out
}

// ---------------------------------------------------------------- a series' next book

/** The words Next book in this series is made of, in the book's language. */
export interface NextBookWords {
  /** "Next book in The Tides". */
  name: string
  description: string
  /** "Who comes back?", and its three answers. */
  question: string
  leads: string
  everyone: string
  nobody: string
  /** "Where we left them". */
  note: string
  /** The note's prompts about the book before. */
  prompts: string[]
  /** One prompt for each returning character, with `{name}`. */
  person: string
}

/**
 * A series' next book as a book template, made from the open book (8A): its structures,
 * labels, statuses, kinds, compile settings, target and templates, never its text. A question
 * asks who comes back: they join the new book's cast from the series' shared World, and a
 * "Where we left them" note asks about each of them.
 */
export async function nextBookTemplate(
  v: Vault,
  w: NextBookWords,
  /** The series' World as the app holds it open, which keeps the kinds of its books. */
  open?: World,
): Promise<BookTemplate> {
  // The next book starts without this one's binder, its plotlines or its cast, but writes the
  // same way: the book's own templates of every kind and its defaults come whatever the binder,
  // with its fields, keywords, words, details layout and goals.
  const { files } = await bookTemplateFiles(
    v,
    { id: 'next-book', name: w.name, description: w.description },
    {
      binder: false,
      extensions: true,
      labels: true,
      compile: true,
      styles: true,
      structures: true,
      templates: true,
      fields: true,
      kinds: true,
      keywords: true,
      names: true,
      details: true,
      goals: true,
    },
    undefined,
    null,
    open,
  )
  const q = JSON.stringify
  const cast = readCast(v.project.cast)
  const leads = cast.filter((c) => c.role === 'lead')
  const note = (id: string, who: CastMember[]) => {
    const prompts = [...w.prompts, ...who.map((c) => w.person.replace('{name}', c.entry))]
    files[`notes/${id}.md`] = [
      '---',
      'template: note',
      `name: ${q(w.note)}`,
      '---',
      '',
      ...prompts.flatMap((p) => [`> ${p}`, '']),
    ].join('\n')
  }
  const head: string[] = []
  if (typeof v.project.structure === 'string' && v.project.structure) head.push('start: chapters')
  const noteLine = (id: string) =>
    `[{ title: ${q(w.note)}, template: ${id}, slot: note.where-we-left-them }]`
  const castLine = (who: CastMember[]) =>
    `[${who.map((c) => `{ name: ${q(c.entry)}, role: ${c.role}, returning: true }`).join(', ')}]`
  if (cast.length) {
    const choices: string[] = []
    const choice = (id: string, label: string, who: CastMember[]) => {
      note(`where-${id}`, who)
      choices.push(
        `      - id: ${id}`,
        `        label: ${q(label)}`,
        ...(who.length ? [`        cast: ${castLine(who)}`] : []),
        `        notes: ${noteLine(`where-${id}`)}`,
      )
    }
    if (leads.length && leads.length < cast.length) choice('leads', w.leads, leads)
    choice('everyone', w.everyone, cast)
    choice('nobody', w.nobody, [])
    head.push('ask:', '  - id: cast', `    question: ${q(w.question)}`, '    choices:', ...choices)
  } else {
    note('where-we-left-them', [])
    files['binder.yaml'] = `notes: ${noteLine('where-we-left-them')}\n`
  }
  const md = files['template.md']!
  const end = md.lastIndexOf('\n---\n')
  files['template.md'] = `${md.slice(0, end)}\n${head.join('\n')}${head.length ? '\n' : ''}---\n`
  const parsed = parseBookTemplate(files, 'next-book', langOf(v.project.language))
  if (!parsed.template) throw new Error(parsed.problems.join('; '))
  return parsed.template
}

// ---------------------------------------------------------------- Save as template

/** A template id from a name: lowercase words joined by `-`, accents dropped. */
export function templateId(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(ACCENTS, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'template'
  )
}

/**
 * What Save as template can keep of a scene besides its headings and prompts
 * (docs/templates/README.md, “Scene, entry and note templates”). Its synopsis is kept only when the
 * writer ticks it, and then as the prompt for the next scene's description; its text and point of
 * view never are.
 */
export type SceneKeep =
  'label' | 'status' | 'keywords' | 'scene_structure' | 'target' | 'values' | 'synopsis'
export const SCENE_KEEPS: readonly SceneKeep[] = [
  'label',
  'status',
  'keywords',
  'scene_structure',
  'target',
  'values',
  'synopsis',
]

/** A scene's metadata as Save as template reads it: its front matter and the book's fields. */
export interface SceneKeepSource {
  meta: Record<string, unknown>
  /** The book's scene fields, for the values it has and their definitions. */
  fields: SceneFieldDef[]
}

/**
 * What of a scene Save as template can keep, for its checklist: each thing the scene has, with
 * what it holds as plain text (the fields' names for its values), and whether it is ticked to
 * start with. The synopsis never is.
 */
export function sceneKeeps(s: SceneKeepSource): { key: SceneKeep; value: string; on: boolean }[] {
  const out: { key: SceneKeep; value: string; on: boolean }[] = []
  const text = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  for (const key of SCENE_KEEPS) {
    const value =
      key === 'keywords'
        ? sceneKeywords({ meta: s.meta }).join(', ')
        : key === 'target'
          ? typeof s.meta.target === 'number' && s.meta.target > 0
            ? String(s.meta.target)
            : ''
          : key === 'values'
            ? keptValues(s)
                .map((x) => x.def.name)
                .join(', ')
            : text(s.meta[key])
    if (value) out.push({ key, value, on: key !== 'synopsis' })
  }
  return out
}

/** The scene's field values Save as template keeps: those it has, but the ledger's. */
function keptValues(s: SceneKeepSource) {
  return sceneFields(
    { meta: s.meta },
    s.fields.filter((f) => f.store !== 'ledger'),
  )
}

/** A scene's kept metadata as a scene template's front matter keys. */
function keptSceneMeta(s: SceneKeepSource, keep: readonly SceneKeep[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const have = new Set(sceneKeeps(s).map((k) => k.key))
  const on = (k: SceneKeep) => keep.includes(k) && have.has(k)
  if (on('synopsis')) out.synopsis = String(s.meta.synopsis).trim()
  for (const k of ['label', 'status', 'scene_structure'] as const)
    if (on(k)) out[k] = String(s.meta[k]).trim()
  if (on('keywords')) out.keywords = sceneKeywords({ meta: s.meta })
  if (on('target')) out.target = s.meta.target
  if (on('values')) {
    const kept = keptValues(s)
    out.values = Object.fromEntries(kept.map((x) => [x.def.key, x.value]))
    // Their definitions come too, so a book without these fields gets them (`field_defs`).
    // A series' narrowing to some of its books means nothing in another book.
    out.field_defs = kept.map((x) => {
      const { books: _books, ...def } = fieldData(x.def)
      void _books
      return def
    })
  }
  return out
}

/**
 * A template file made from a scene or note (Save as template): headings stay, paragraphs become
 * prompts. From a scene, what of its metadata the checklist ticks comes too (`sceneKeeps`). From
 * an entry, its fields become the template's fields, each with the prompt it shows (an entry's
 * values are never kept), and its body becomes prompts.
 */
export function templateSource(
  o:
    | {
        kind: 'scene' | 'note'
        name: string
        description?: string
        body: string
        /** A scene's metadata, and what of it to keep (`sceneKeeps`). */
        scene?: SceneKeepSource & { keep: readonly SceneKeep[] }
      }
    | {
        kind: 'entry'
        name: string
        description?: string
        entryKind: KindId
        /** The entry's front matter: its field names are kept, never their values. */
        data: Record<string, unknown>
        body: string
      },
): string {
  const head: Record<string, unknown> = {
    template: o.kind,
    name: o.name.trim(),
    ...(o.description?.trim() ? { description: o.description.trim() } : {}),
  }
  if (o.kind === 'entry') {
    const prompts = (
      o.data.prompts && typeof o.data.prompts === 'object' ? o.data.prompts : {}
    ) as Record<string, unknown>
    const fields: Record<string, string> = {}
    for (const key of Object.keys(o.data))
      if (!ENTRY_KEYS.has(key) && key !== 'notes' && /^[a-z][a-z0-9_]*$/.test(key))
        fields[key] = typeof prompts[key] === 'string' ? (prompts[key] as string) : ''
    head.kind = o.entryKind
    if (Object.keys(fields).length) head.fields = fields
  } else if (o.kind === 'scene' && o.scene)
    Object.assign(head, keptSceneMeta(o.scene, o.scene.keep))
  // A scene's tips come back as the template's prompts, before its text's (docs/templates, “The
  // scene's plan”): ticked or open, never their answers.
  const tips =
    o.kind === 'scene' && o.scene
      ? tipsOf(o.scene.meta).map((x) => `> ${x.text.replace(/\s+/g, ' ')}`)
      : []
  const body = bodyToTemplate(o.body)
  return serializeFile(
    head,
    tips.length ? `${[...tips, body.trim()].filter(Boolean).join('\n\n')}\n` : body,
  )
}

/**
 * What Save as template can keep of a chapter (docs/templates/README.md, “Chapter templates”)
 * besides its scenes' titles, which it always keeps: its scenes' points of view and metadata, and
 * its brief or summary as prompts. Its scenes' text and synopses never are. Which scene template
 * made a scene is not recorded anywhere, so a scene's template is not kept either.
 */
export type ChapterKeep =
  | 'pov'
  | 'label'
  | 'status'
  | 'keywords'
  | 'scene_structure'
  | 'target'
  | 'values'
  | 'brief'
  | 'summary'
export const CHAPTER_KEEPS: readonly ChapterKeep[] = [
  'pov',
  'label',
  'status',
  'keywords',
  'scene_structure',
  'target',
  'values',
  'brief',
  'summary',
]

/** A chapter as Save as template reads it. */
export interface ChapterKeepSource {
  /** The chapter folder's own details (`summary`, `brief`). */
  meta: Record<string, unknown>
  /** Its scenes in order: their titles and front matter. */
  scenes: { title: string; meta: Record<string, unknown> }[]
  /** The book's scene fields, for the values its scenes have and their definitions. */
  fields: SceneFieldDef[]
  /**
   * The book's cast by slot (`castBySlot`): a point of view is kept as its entry's slot when it
   * has one (`cast.lead-1`), so the template gives the same lead in another book of the same book
   * template; otherwise by name.
   */
  cast?: Map<string, string>
}

/** A scene's point of view as a chapter template keeps it: a cast slot, else the name. */
function povKept(meta: Record<string, unknown>, cast?: Map<string, string>): string {
  const name = linkTarget(meta.pov) ?? ''
  if (!name) return ''
  for (const [slot, n] of cast ?? []) if (slot.startsWith('cast.') && n === name) return slot
  return name
}

const SCENE_KEEP_OF: Partial<Record<ChapterKeep, SceneKeep>> = {
  label: 'label',
  status: 'status',
  keywords: 'keywords',
  scene_structure: 'scene_structure',
  target: 'target',
  values: 'values',
}

/**
 * What of a chapter Save as template can keep, for its checklist: each thing the chapter or one
 * of its scenes has, with what it holds as plain text (each point of view or label once), and
 * whether it is ticked to start with. Its brief is a prompt already and is ticked; its summary
 * is the writer's own words and is not.
 */
export function chapterKeeps(
  s: ChapterKeepSource,
): { key: ChapterKeep; value: string; on: boolean }[] {
  const out: { key: ChapterKeep; value: string; on: boolean }[] = []
  const text = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  const each = s.scenes.map((x) => sceneKeeps({ meta: x.meta, fields: s.fields }))
  for (const key of CHAPTER_KEEPS) {
    const values =
      key === 'pov'
        ? s.scenes.map((x) => linkTarget(x.meta.pov) ?? '')
        : key === 'brief' || key === 'summary'
          ? [text(s.meta[key])]
          : each.flatMap((k) => k.filter((x) => x.key === SCENE_KEEP_OF[key]).map((x) => x.value))
    const value = [...new Set(values.filter(Boolean))].join(', ')
    if (value) out.push({ key, value, on: key !== 'summary' })
  }
  return out
}

/**
 * A chapter template file made from a chapter (Save as template on a chapter): its scenes'
 * titles, with what the checklist ticks of their points of view and metadata (`chapterKeeps`),
 * never their text; and its brief and summary, when ticked, as the template's prompts.
 */
export function chapterTemplateSource(o: {
  name: string
  description?: string
  chapter: ChapterKeepSource & { keep: readonly ChapterKeep[] }
}): string {
  const c = o.chapter
  const keep = new Set(c.keep)
  const sceneKeep = c.keep.flatMap((k) => SCENE_KEEP_OF[k] ?? [])
  const scenes = c.scenes.map((x) => {
    const pov = keep.has('pov') ? povKept(x.meta, c.cast) : ''
    return {
      title: x.title.trim() || 'Scene',
      ...(pov ? { pov } : {}),
      ...keptSceneMeta({ meta: x.meta, fields: c.fields }, sceneKeep),
    }
  })
  const head: Record<string, unknown> = {
    template: 'chapter',
    name: o.name.trim(),
    ...(o.description?.trim() ? { description: o.description.trim() } : {}),
    ...(scenes.length ? { scenes } : {}),
  }
  const text = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
  const prompts: string[] = []
  // The brief is the prompts a template left, one a line; the summary the writer's paragraphs.
  if (keep.has('brief'))
    for (const line of text(c.meta.brief).split('\n')) if (line.trim()) prompts.push(line)
  const body = [
    ...prompts.map((p) => `> ${p.trim()}`),
    ...(keep.has('summary') && text(c.meta.summary)
      ? [bodyToTemplate(text(c.meta.summary)).trim()]
      : []),
  ].join('\n\n')
  return serializeFile(head, body ? `${body}\n` : '')
}

/** An entry's own keys, which are not fields a template carries. */
const ENTRY_KEYS = new Set([
  'id',
  'type',
  'name',
  'aliases',
  'image',
  'images',
  'prompts',
  'slot',
  'template',
  'suggestions',
  'threads',
  'key',
  'csl',
  'highlights',
  'image_view',
  'cover_image',
  'cover_y',
  'ai_filled',
  'sources',
  'status',
  'verified',
  'verdict',
  'pinned',
  'spoilers',
  'created',
  'updated',
])
