import { ACCENTS } from '../marks'
import { LANGUAGES, type Language } from '../language'
import {
  AUDIENCES,
  BOOK_FORMATS,
  genreDef,
  isAudience,
  isBookFormat,
  isExtensionId,
  RETIRED_EXTENSIONS,
  typeOf,
  type Audience,
  type BookFormat,
  type ExtensionId,
  type Shape,
} from '../book'
import { parse as parseYaml } from 'yaml'
import type { ExportStyle } from '../compile/styles'
import {
  parseTemplateCompile,
  templateStyles,
  type TemplateCompile,
  type TemplateEdition,
} from './compile'
import { LABEL_COLORS, type LabelColor, type LabelDef } from '../meta'
import type { ProjectType } from '../project'
import {
  keywordsFor,
  helpOf,
  readFieldDefs,
  RESERVED_KEYS,
  type KeywordDef,
  type SceneFieldDef,
  type SceneFieldType,
} from '../fields'
import type { Goals } from '../goals'
import { builtinProcesses } from '../processes/process'
import {
  CHAPTER_WORDS,
  SCENE_NAMINGS,
  isSceneNaming,
  type ChapterWord,
  type SceneNaming,
} from '../vault/names'
import type { ProjectFile } from '../vault/vault'
import { ownChapterWord } from '../book'
import { BUILTIN_TEMPLATE_FILES } from './builtin-templates'
import { parseFile } from '../vault/frontmatter'
import {
  templateVariable,
  TEMPLATE_VARIABLE,
  TEMPLATE_VARIABLES,
  textParagraphs,
  type VariableKind,
} from './prompts'
import { KIND_FOLDERS, type EntryKind } from '../world/kinds'
import { isCustomKindId, type CustomKind, type KindId } from '../world/customkinds'
import { CAST_ROLES, type CastRole } from '../world/series'

/**
 * Templates (docs/templates): a template creates something once, a project, a scene, a World entry
 * or a note, and nothing links what it made back to it. Scene, entry and note templates are one
 * Markdown file; a book template is a folder.
 *
 * ```markdown
 * ---
 * template: scene
 * name: Letter
 * ---
 *
 * > Who is writing, and to whom?
 * ```
 *
 * Each blockquote paragraph is a prompt (see `prompts.ts`); other text goes in as it is.
 */

export type TemplateKind = 'book' | 'scene' | 'chapter' | 'entry' | 'note'
export const TEMPLATE_KINDS: readonly TemplateKind[] = ['book', 'scene', 'chapter', 'entry', 'note']

interface TemplateBase {
  id: string
  name: string
  description: string
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
}

interface ItemBase extends TemplateBase {
  /** The file as written, in `language`. */
  source: string
  /**
   * The file as written in each language it has, so copying it into a book's `Templates/` takes
   * the French version beside the English (docs/templates/README.md, “Subtemplates”).
   */
  sources: Partial<Record<Language, string>>
  /**
   * The genres it is for (`for`), as a trope's: a book of one of them offers it first in More
   * templates, a book of another leaves it to the search. Empty: for any book.
   */
  for: string[]
  /**
   * What it asks before the item is made (`ask`, docs/templates/README.md,
   * “Questions when an item is made”): questions of type `choice`, `text` or `name`, each answer
   * going where its `into` says (`ItemQuestionTarget`). Absent when it asks nothing. The answers
   * are given once and kept nowhere.
   */
  ask?: TemplateQuestion[]
}

/**
 * Where an item template's answer goes (`into`): `var.<name>` fills `{{<name>}}` in its text;
 * `title` names what is made; `pov` and `label` set a scene's (on a chapter template, the default
 * of its scenes that set none). Entry and note templates take `var.<name>` and `title` only.
 */
export type ItemQuestionTarget = `var.${string}` | 'title' | 'pov' | 'label'

/** The `into` targets each kind of item template takes, besides `var.<name>`. */
export const ITEM_QUESTION_TARGETS = {
  scene: ['title', 'pov', 'label'],
  chapter: ['title', 'pov', 'label'],
  entry: ['title'],
  note: ['title'],
} as const satisfies Record<'scene' | 'chapter' | 'entry' | 'note', readonly string[]>

/** A variable an item template's question declares (`var.<name>`): lowercase words, - and _. */
export const QUESTION_VARIABLE = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/

/**
 * The lists a book template names its subtemplates in (`subtemplates` in `template.md`), and the
 * kind of template each holds.
 */
export type SubtemplateList = 'chapters' | 'scenes' | 'entries' | 'notes'
export const SUBTEMPLATE_LISTS = {
  chapters: 'chapter',
  scenes: 'scene',
  entries: 'entry',
  notes: 'note',
} as const satisfies Record<SubtemplateList, string>

/** A book template's subtemplates by list, as ids. */
export type Subtemplates = Record<SubtemplateList, string[]>

export const noSubtemplates = (): Subtemplates => ({
  chapters: [],
  scenes: [],
  entries: [],
  notes: [],
})

/**
 * What New chapter, New scene, New note and New entry use in a book (`defaults` in
 * `template.md`, `template_defaults` in `project.json`): a template id, or `null` for the plain
 * item. An absent key says nothing, and the next rule decides (docs/templates/README.md,
 * “Defaults”).
 */
export interface TemplateDefaults {
  chapter?: string | null
  scene?: string | null
  note?: string | null
  /** By entry kind: one of Shiro's, or one of the book's own by id. */
  entry?: Record<string, string | null>
  /** By cast role: an entry made for that role. */
  role?: Partial<Record<CastRole, string | null>>
}

/**
 * What a scene template or a binder scene sets on the scene it makes (docs/templates/README.md,
 * “Scene, entry and note templates”), under the names a scene's front matter has.
 */
export interface SceneMeta {
  /** The point of view: a cast slot (`cast.lead-1`), read from the book's cast, or a name. */
  pov?: string
  label?: string
  status?: string
  keywords?: string[]
  /** A scene structure's id (`scene_structure`). */
  sceneStructure?: string
  /** The scene's target length in words. */
  target?: number
  /** Scene field values by key, as written; checked against the book's fields when applied. */
  values?: Record<string, unknown>
  /** Plotlines by name, as the book names them. */
  plotlines?: string[]
  /** Fields a value needs that the book may lack (`field_defs`, shaped as `outline.yaml` `fields`). */
  fieldDefs?: SceneFieldDef[]
}

/** A scene template's metadata: a scene's, and the synopsis it prompts for. */
export interface SceneTemplateMeta extends SceneMeta {
  /** A prompt, not the writer's text: it shows faint as the description (`brief`). */
  synopsis?: string
}

/** A scene or note template: text, with prompts. */
export interface TextTemplate extends ItemBase {
  kind: 'scene' | 'note'
  body: string
  /** A scene template's metadata; none for a note. */
  meta?: SceneTemplateMeta
  /**
   * How the scenes it makes are named (`names`, docs/specs/2026-11-22-scene-names.md): `number`,
   * `word`, `title`, or a pattern holding `{n}` ("Day {n}"). Absent: after the template when the
   * writer picks it, else as the book names its new scenes.
   */
  names?: string
}

/**
 * A field an entry template adds or fills, with the prompt its empty value shows. A plain field
 * (`key: 'prompt'`) is the entry's alone; a typed one (`key: { type, prompt, … }`) is a property of
 * the book on the template's kind (`property`, docs/templates/README.md, “Fields and properties”),
 * added to the book the first time the template is used in it.
 */
export interface TemplateField {
  key: string
  prompt: string
  /** A typed field's definition, as the book's properties keep it, `on` the template's kind. */
  property?: SceneFieldDef
}

/**
 * The types a typed field, or a property of a kind a book template brings, can have: those of the
 * book's properties, but for story time and the value a scene turns, which are a scene's.
 */
export const TEMPLATE_FIELD_TYPES = [
  'text',
  'number',
  'rating',
  'list',
  'checkbox',
  'date',
  'entry',
  'entries',
  'tags',
] as const satisfies readonly SceneFieldType[]

/**
 * A kind a book template brings (`kinds/<id>.md`, docs/templates/README.md, “Kinds”): the file a
 * book's own kind is, a name and an icon, with the properties of the book that show on it.
 */
export interface TemplateKindDef extends CustomKind {
  /** Its properties, each `on: [<id>]`. */
  properties: SceneFieldDef[]
}

/**
 * A World or Research entry template: a kind, the fields it adds to the kind's own, prompts. The
 * kind is one of Shiro's or one of the book's own (`.shiro/kinds`): the parser cannot know a
 * book's kinds, so a template of a kind the book lacks is read, and offered nowhere in it.
 */
export interface EntryTemplate extends ItemBase {
  kind: 'entry'
  entryKind: KindId
  fields: TemplateField[]
  body: string
  /**
   * The entry template it varies (`base`): an archetype of a lead keeps the lead's fields and
   * changes their prompts. Its own fields come after the base's, and win.
   */
  base?: string
  /**
   * What an archetype is called in a word or two (`archetype`): "Grumpy", shown in the entry's
   * kind line and sentence. Its own, never its base's.
   */
  archetype?: string
  /**
   * Who the entry is to someone of the cast (`relation`): the label it writes on the map, the
   * question the new entry's start asks, and the prompts that name the one chosen. Its base's
   * when it has none.
   */
  relation?: EntryRelation
}

/**
 * The relation an entry template makes (`relation` in its front matter): the map's label in the
 * template's language (`ex of`), the question asked when the entry is made (`Whose ex?`), whether
 * it can be to two of the cast at once (`both`), and prompts that replace the fields' own once it
 * is answered, `{{to}}` the name chosen.
 *
 * ```yaml
 * relation:
 *   label: 'ex of'
 *   ask: 'Whose ex?'
 *   prompts: { role: 'How did it end with {{to}}?' }
 * ```
 */
export interface EntryRelation {
  label: string
  ask: string
  both: boolean
  prompts: Record<string, string>
}

/** An entry template with its base's fields under its own (`base`), one level deep. */
export function withBase(t: EntryTemplate, all: readonly ItemTemplate[]): EntryTemplate {
  if (!t.base) return t
  const base = all.find((x): x is EntryTemplate => x.kind === 'entry' && x.id === t.base)
  if (!base) return t
  const fields = base.fields.map((f) => t.fields.find((x) => x.key === f.key) ?? f)
  for (const f of t.fields) if (!fields.some((x) => x.key === f.key)) fields.push(f)
  const relation = t.relation ?? base.relation
  return {
    ...t,
    entryKind: base.entryKind,
    fields,
    body: t.body || base.body,
    ...(relation ? { relation } : {}),
  }
}

/**
 * A chapter template (docs/templates/README.md, “Chapter templates”): a chapter with its scenes,
 * each a scene plan as `binder.yaml` writes one (a title, a scene template and every key of a
 * scene's metadata), and the notes it adds, as a book template's. Its body is prompts: they go in
 * the chapter's `brief`, shown faint where its summary goes until the writer writes one.
 *
 * ```markdown
 * ---
 * template: chapter
 * name: Romance chapter
 * for: [romance]
 * scenes:
 *   - { title: 'Scene 1', pov: cast.lead-1 }
 *   - { title: 'Scene 2', pov: cast.lead-2, template: reaction }
 * notes:
 *   - { title: 'Loose ends', template: loose-ends, slot: note.loose-ends }
 * ---
 *
 * > What does this chapter change between them?
 * ```
 */
export interface ChapterTemplate extends ItemBase {
  kind: 'chapter'
  body: string
  scenes: ScenePlan[]
  notes: NotePlan[]
}

export type ItemTemplate = TextTemplate | EntryTemplate | ChapterTemplate

/**
 * Slots (docs/templates, "Slots"): every prompt a template leaves (a note, a World entry, a
 * chapter's synopsis) can carry a stable id, saved as `slot` in what it makes. The writer fills
 * them; later the guided path (docs/start-with-ai) walks the same slots in order and proposes text
 * for each. A slot id is lowercase words and `-`, with `.` between levels: `cast.lead-1`.
 */
export const SLOT_ID = /^[a-z0-9]+(?:[-.][a-z0-9]+)*$/

/**
 * A scene a book template creates: a title, and optionally a synopsis, a scene template and the
 * scene's metadata, which wins over its template's.
 */
export interface ScenePlan extends SceneMeta {
  title: string
  synopsis?: string
  /** A prompt, not the writer's text: what the scene is for, shown faint as its description. */
  brief?: string
  /** A scene template's id, from the book template's own `scenes/` or any available one. */
  template?: string
  /** The book structure's beat this scene stands for, by name. */
  beat?: string
  slot?: string
  /** The answers its scene template's questions take, by question id; else their defaults. */
  answers?: Record<string, string>
  /** How Shiro named it (`names`): its title follows its place, as a new scene's would. */
  names?: string
}

/** A folder of the binder: a part holds chapters, a chapter holds scenes. */
export interface FolderPlan {
  title: string
  folders: FolderPlan[]
  scenes: ScenePlan[]
  slot?: string
  /**
   * The scene template New scene uses in it (`template` in `binder.yaml`), saved as the folder's
   * own default (docs/templates/README.md, “Defaults”): a subtemplate, as any template the binder
   * names.
   */
  template?: string
  /** A part's: the chapter template New chapter uses in it (`chapter_template`). */
  chapterTemplate?: string
}

export interface NotePlan {
  title: string
  template?: string
  slot?: string
}

/**
 * A World or Research entry a book template creates: a starter cast or a place, named for its
 * role ("Lead 1") and filled from an entry template's fields and prompts, never with text.
 */
export interface CastPlan {
  name: string
  /** An entry template's id: its kind, fields and prompts. */
  template?: string
  /** The kind, when no template gives one; character by default. */
  kind?: EntryKind
  /** Its role in the book's cast. */
  role?: CastRole
  slot?: string
  /**
   * Already in the series' shared World, as for a series' next book: the book's cast names the
   * entry and nothing is created.
   */
  returning?: boolean
  /**
   * Fields that link to other entries of the cast, by their slots: a couple's `members`. Written
   * as wikilinks to the names those entries end up with.
   */
  links?: Record<string, string[]>
  /** Values the writer gave on the setup screen, by field (`into: cast.lead-1.wound`). */
  values?: Record<string, string>
  /**
   * Who it is to others of the cast (`relations`): each a label of the map and the slot it is to,
   * written as the entry's relations once the whole cast is named.
   */
  relations?: { to: string; kind: string }[]
  /**
   * The field the outline's spark for the two leads goes in (`spark: why`): the line the setup
   * screen shows for their archetypes together, written there when it is empty.
   */
  spark?: string
  /**
   * What to try in its empty fields, by field: an archetype's wounds and lies from the outline,
   * offered under the field until the writer writes there. Made by the setup, never parsed.
   */
  suggestions?: Record<string, string[]>
}

/**
 * A card of a book template's outline (docs/templates, "Beat cards"): a moment of the book, made as a chapter
 * with one scene when the book starts on Beat cards. It is a beat of the book's structure when it
 * names one (`beat`), which it then guides; otherwise a beat of the outline's own, a trope's or an
 * answer's. Its title and text can name the cast by slot, `{{cast.lead-1}}`. Nothing in it is
 * written as the writer's text: the text, what readers expect, the trap and the pivot are prompts.
 */
export interface BeatCard {
  /** Stable id: the scene's slot is `beat.<id>`, and moves name it. */
  id: string
  /** The scene's working title. */
  name: string
  /** Where it falls, as a share of the book; a structure beat's own when it guides one. */
  at: number
  /** The structure beat it guides, by name. */
  beat?: string
  /** The lane it moves, by the outline's lane id. */
  lane?: string
  /** What the scene must do. */
  text?: string
  /** What readers of the genre or trope wait for here. */
  expect?: string
  /** The usual mistake. */
  trap?: string
  /** What to try when the scene stalls. */
  pivot?: string
  /** The point of view, a cast slot; else the chapter takes its turn. */
  pov?: string
  /** A scene template whose prompts follow the guidance. */
  template?: string
  /** The answers that scene template's questions take, by question id; else their defaults. */
  answers?: Record<string, string>
  /** A scene readers of the genre count on (the reader's contract). */
  promise?: boolean
  /** The scenes that lead into the card's own, in its chapter (docs/templates, "Beat cards"). */
  before?: SequenceScene[]
  /** The scenes that follow the card's own, in its chapter. */
  after?: SequenceScene[]
}

/** A scene of a card's sequence, before or after the card's own: its title and what it does. */
export interface SequenceScene {
  name: string
  text?: string
}

/** A lane of the outline: a plotline of the book (Board Grid), named with the cast's names. */
export interface Lane {
  id: string
  name: string
  /** The plotline's colour; else the next of the lanes' colours, in order. */
  color?: LabelColor
}

/** What a book template creates in the binder (`binder.yaml`). */
export interface BinderPlan {
  folders: FolderPlan[]
  /**
   * Scenes at the book's root, before its first chapter (`scenes` in `binder.yaml`): a
   * Scrivener Draft's documents outside a folder (docs/templates/README.md,
   * “Templates from other apps”).
   */
  scenes?: ScenePlan[]
  notes: NotePlan[]
  /** World or Research entries (`cast` in `binder.yaml`). */
  cast: CastPlan[]
}

/**
 * How a book from a book template starts: `structure`, the beats on the Board and nothing
 * written (Signposts); `beats`, the outline's cards (its beats, the structure's and those its answers
 * add) as scenes in chapters for the book's length, each with its guidance as prompts (Beat
 * cards); `chapters`, the binder, or chapters for the book's length in the structure's parts, each beat opening the chapter where it falls (`beatOutline`); `scenes`, the
 * same with the scene structure's slots as prompts in every scene that has no scene template
 * (Every scene).
 */
export type TemplateStart = 'structure' | 'beats' | 'chapters' | 'scenes'
export const TEMPLATE_STARTS: readonly TemplateStart[] = [
  'structure',
  'beats',
  'chapters',
  'scenes',
]

/**
 * One answer to a question a book template asks (`ask` in `template.md`). What it adds goes on
 * top of the template's own set-up; nothing here is written as text.
 */
export interface TemplateChoice {
  id: string
  label: string
  /** Labels to add to the project's. */
  labels?: LabelDef[]
  /** Entries to add to the starter cast. */
  cast?: CastPlan[]
  /** Notes to add. */
  notes?: NotePlan[]
  /** Cast slots whose entries take turns as point of view, one chapter each, in this order. */
  pov?: string[]
  /** Labels the chapters take in turn, one chapter each (a dual timeline: Then, Now). */
  alternate?: string[]
  /** The target length this answer suggests, in words. */
  target?: number
  /** Extensions it turns on, besides the template's: invented languages in a fantasy. */
  extensions?: ExtensionId[]
  /** Cards it adds to the outline. */
  beats?: BeatCard[]
  /** Cards it moves, by id: a slow burn's first kiss comes later. */
  moves?: Record<string, number>
  /** Another entry template for a cast slot: an archetype of a lead. */
  variant?: Record<string, string>
  /**
   * The subtemplates it adds when chosen: those it lists (`subtemplates`) and every template it
   * names (its cast's, notes', cards' and variants'), as the book template resolved them.
   */
  subtemplates?: Subtemplates
  /** The defaults it changes when chosen, over the book template's. */
  defaults?: TemplateDefaults
  /** A line under the label, on the setup screen. */
  description?: string
  /**
   * With AI's style question (docs/start-with-ai, "How it reads"): the book's first lines as this
   * answer would write them, shown in the book's type under the label.
   */
  sample?: string
  /** Where the answer comes from, in a word, under its sample ("Written for this book"). */
  source?: string
  /**
   * On an item template's question (docs/templates/README.md, “Questions when an item is made”):
   * the template of the same kind made in place of this one when this choice is picked, by id
   * (`variant` in the file), found as a subtemplate is, the book's own then the library.
   */
  variantId?: string
  /**
   * On an item template's question: what the answer puts where `into` says, when it is not the
   * label (a point of view as a cast slot, `cast.lead-1`).
   */
  value?: string
  /** The example the question that follows this one shows once it is picked (`after`). */
  example?: string
  /** A trope's: what readers expect of it, and how to make it new. */
  expect?: string
  fresh?: string
  /** A trope's group on the setup screen: what it brings (`tension`, `closeness`, `secret`, `past`). */
  group?: string
  /** Tropes it goes well with. */
  pairs?: string[]
  /** Tropes it fights with, and why. */
  clashes?: { with: string; why: string }[]
}

/** A lead archetype's line in a pair, and wounds to suggest, each with the lie it teaches. */
export interface Archetype {
  spark?: string
  wounds: { wound: string; lie: string }[]
}

/**
 * The second line on a setup's curve (`line` in `outline.yaml`): a choice question whose answer sets how
 * high it goes, from its first choice to its last, its label, and the cards it rises at, in order.
 * Romance's is the heat, rising at the first kiss and the first night; a horror template can name its
 * dread and its own cards.
 */
export interface CurveLine {
  question: string
  label: string
  rises: string[]
  /** The curve's title on the setup screen ("Where the heat lands"); else one made from the label. */
  title?: string
}

/**
 * What an outline says beyond its cards (`outline.yaml`): its two leads (their name questions, each with
 * `<id>-type`, `<id>-wound` and `<id>-lie` beside it), its archetypes, lines for pairs of them,
 * the tension curve readers feel across the book, the second line beside it, and the cards the
 * writer can drag along it.
 */
export interface SetupExtras {
  leads: string[]
  archetypes: Record<string, Archetype>
  sparks: { pair: [string, string]; line: string }[]
  /** Points (share of the book, 0-100) and tension (0-100). */
  curve: [number, number][]
  /** The second line beside the tension; null for the tension alone. */
  line: CurveLine | null
  drag: string[]
}

/**
 * How a question is answered: one of its choices, a line of text, a name, or any of the genre's
 * tropes (filled from Shiro's trope library, `templates/tropes/`). A text or name answer goes
 * where `into` says: a cast slot's name (`cast.lead-1`), one of its fields
 * (`cast.lead-1.wound`), or the first prompt of a note (`note.premise`).
 */
export type QuestionType = 'choice' | 'text' | 'name' | 'tropes'
export const QUESTION_TYPES: readonly QuestionType[] = ['choice', 'text', 'name', 'tropes']

/** A step of a book template's setup screen, grouping its questions. */
export interface TemplateStep {
  id: string
  title: string
  description?: string
  /** A craft tip shown under the step's questions. */
  tip?: string
}

/** A plain question a book template asks before it makes the book: points of view, timeline. */
export interface TemplateQuestion {
  id: string
  question: string
  type: QuestionType
  choices: TemplateChoice[]
  /**
   * The choice picked until the writer picks another: the first one when not given. Empty for a
   * text or name; for tropes, the ids picked, separated by commas.
   */
  default: string
  /** The setup screen's step it is asked on. */
  step?: string
  /** A line under the question on the setup screen: how its answer shapes the book. */
  why?: string
  /** A text or name answer's example, shown faint. */
  placeholder?: string
  /**
   * A name question's: what the setup screens call the character while it has no name, as in a
   * sentence ("the mentor", "le mentor"), so a card reads "The loss of the mentor", never
   * "The loss of Mentor" (docs/templates/README.md, “Setup screens”).
   */
  called?: string
  /** Where a text or name answer goes. */
  into?: string
  /**
   * The choice question it refines: shown on the setup screen once that one is picked, its
   * example the picked choice's own (`example`) when it has one.
   */
  after?: string
}

/** The trope ids a tropes answer holds. */
export const answerList = (a: string | undefined): string[] =>
  (a ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

export interface BookTemplate extends TemplateBase {
  kind: 'book'
  /**
   * The shelf's group it stands in among the writer's own templates (`category`); null: with the
   * others, ungrouped.
   */
  category: string | null
  /** Its icon on the shelf and in the lists of book templates (`icon`); null: none. */
  icon: TemplateIcon | null
  /**
   * Its version (docs/templates/README.md, “What's new”): `version` in `template.md`, else its
   * plugin's (`readPluginTemplates`), the writer's own included. Null for none: it is never newer.
   */
  version: string | null
  /**
   * The genre whose genre template it is (docs/book, "Genres"): the genre gives the structures, the
   * target and the extensions the template doesn't set itself. Null for a template of no genre.
   */
  genre: string | null
  fiction: boolean
  shape: Shape
  /**
   * The book's format (`format`), and who reads it (`audience`), when the template says. A book
   * of no genre, a poetry collection, has only this to come back as poetry. Null: the writer's
   * choice, else the genre's.
   */
  format: BookFormat | null
  audience: Audience | null
  /** The short way of saying what the book is, from genre, fiction and shape. */
  type: ProjectType
  /** The book structure it sets, by id; null for none. */
  structure: string | null
  sceneStructure: string | null
  /** The target length in words; null for none. */
  target: number | null
  /**
   * `structure`: one chapter and one scene, with the book structure's beats empty on the Structure
   * board. `chapters`: the binder, or chapters for the length with each beat opening the chapter
   * where it falls. `scenes`: the same, every scene with its scene structure's questions.
   */
  start: TemplateStart
  /** Questions it asks; their answers shape what it makes (`ask` in `template.md`). */
  ask: TemplateQuestion[]
  /** The steps of its setup screen (`steps` in `template.md`); none asks on the title page. */
  steps: TemplateStep[]
  /**
   * Its outline's cards and lanes, and the scene fields and properties it adds (`outline.yaml`):
   * a field with `on` is a property of notes or entries, as Settings › Fields keeps it.
   */
  beats: BeatCard[]
  lanes: Lane[]
  fields: SceneFieldDef[]
  extras: SetupExtras
  /** The Scene details layout a book made from it starts with (`details` in `outline.yaml`). */
  details: ProjectFile['details'] | null
  /** The keywords a book made from it starts with, with their colours (`keywords`, `labels.yaml`). */
  keywords: KeywordDef[] | null
  /** What its books call chapters and scenes (`names` in `template.md`); null: the book's own. */
  names: BookNamesPlan | null
  /** Goals beyond the target (`goals` in `template.md`): words a day and the writing days. */
  goals: GoalsPlan | null
  /**
   * The process a book made from it follows (`process` in `template.md`): one of Shiro's, by id.
   * The book starts on it, with the note of each of its steps made (`applyBookTemplate`), so the
   * notes the template promises are the process's own. Absent when it follows none.
   */
  process?: string
  /** The extensions on in the book (book.ts); null for the defaults. */
  extensions: ExtensionId[] | null
  binder: BinderPlan | null
  labels: LabelDef[] | null
  statuses: string[] | null
  /** Compile settings by preset, as `.shiro/compile/<preset>.json` holds them (`compile.yaml`). */
  compile: TemplateCompile['presets']
  /** The book's own editions it brings, with their settings (`compile.yaml` `editions`, 4.8). */
  editions: TemplateEdition[]
  /** The export styles it carries (`styles/<id>.json`), in its language. */
  styles: ExportStyle[]
  /**
   * Its subtemplates whatever the answers (docs/templates/README.md, “Subtemplates”): those it
   * lists, every template it names outside its answers, and those in its own folders unless only an
   * answer names them. An answer's own are on the answer (`TemplateChoice.subtemplates`).
   */
  subtemplates: Subtemplates
  /** What New chapter, New scene, New note and New entry use in a book made from it. */
  defaults: TemplateDefaults
  /**
   * The kinds it brings (`kinds/<id>.md`, docs/templates/README.md, “Kinds”), in its language:
   * written to the book's `.shiro/kinds/`, their properties to the book's, when the book has none
   * by id.
   */
  kinds: TemplateKindDef[]
  /**
   * Every chapter, scene, entry and note template it can put in the book's `Templates/`: those in its own
   * folders, then those of the library it names, its answers' included, once by kind and id and
   * each with both languages in `sources`. Which ones a book gets: `chosenSubtemplates`.
   */
  templates: ItemTemplate[]
  /**
   * Its files as written, by path inside its folder and in both languages: Save project as
   * template copies its setup from them (`outline.yaml`, `steps` and `ask`) for a book made from it.
   */
  files: Record<string, string>
}

export type Template = ItemTemplate | BookTemplate

/** What a book template calls chapters and scenes (`names: { chapter: story, scene: section }`). */
export type BookNamesPlan = NonNullable<ProjectFile['names']>

/** What a book template sets of the goals besides the target (`goals` in `template.md`). */
export type GoalsPlan = Pick<Goals, 'daily' | 'writingDays'>

export interface TemplateParse<T> {
  template: T | null
  problems: string[]
}

/** `<id>.md` or `<id>.fr.md` → id and language; null for any other name. */
export function templateFileName(
  file: string,
): { id: string; language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' } | null {
  const name = file.split('/').pop() ?? ''
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.(fr|de|es|hi|ja))?\.md$/.exec(name)
  return m ? { id: m[1]!, language: (m[2] as Language | undefined) ?? 'en' } : null
}

export const TEMPLATE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * The icons a book template can show on the shelf and in the lists of book templates
 * (`icon` in `template.md`, docs/templates/README.md, “The library”): Lucide's names, drawn by the
 * app.
 */
export const TEMPLATE_ICONS = [
  'book-open',
  'feather',
  'pen-line',
  'heart',
  'skull',
  'ghost',
  'sword',
  'castle',
  'rocket',
  'search',
  'compass',
  'map',
  'scroll',
  'landmark',
  'gem',
  'flame',
  'moon',
  'leaf',
  'users',
  'lightbulb',
  'graduation-cap',
  'clapperboard',
  'drama',
  'sparkles',
] as const
export type TemplateIcon = (typeof TEMPLATE_ICONS)[number]
export const isTemplateIcon = (v: unknown): v is TemplateIcon =>
  typeof v === 'string' && (TEMPLATE_ICONS as readonly string[]).includes(v)
/** The longest `category` a book template can have: a shelf's group name, not a sentence. */
export const CATEGORY_LENGTH = 40

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** `for` on an item template: genre ids, each one Shiro knows. */
function genresFor(v: unknown, problems: string[]): string[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) {
    problems.push('`for` is a list of genres')
    return []
  }
  const out: string[] = []
  for (const g of v.map(str).filter(Boolean))
    if (!genreDef(g)) problems.push(`"${g}" in \`for\` is not a genre`)
    else if (!out.includes(g)) out.push(g)
  return out
}

/** `subtemplates` on a book template, an answer or a trope: template ids by list. */
function subtemplatesOf(v: unknown, problems: string[], where: string): Subtemplates {
  const out = noSubtemplates()
  if (v === undefined || v === null) return out
  if (typeof v !== 'object' || Array.isArray(v)) {
    problems.push(
      `${where}: \`subtemplates\` lists template ids by chapters, scenes, entries, notes`,
    )
    return out
  }
  for (const [k, ids] of Object.entries(v as Record<string, unknown>)) {
    if (!(k in SUBTEMPLATE_LISTS)) {
      problems.push(
        `${where}: "${k}" in \`subtemplates\` is not chapters, scenes, entries or notes`,
      )
      continue
    }
    if (!Array.isArray(ids)) problems.push(`${where}: \`subtemplates\` ${k} is a list of ids`)
    for (const id of list(ids).map(str).filter(Boolean))
      if (!TEMPLATE_ID.test(id)) problems.push(`${where}: "${id}" is not a template id`)
      else if (!out[k as SubtemplateList].includes(id)) out[k as SubtemplateList].push(id)
  }
  return out
}

/** A default's value: a template id, or null for the plain item; undefined when it is neither. */
function defaultId(v: unknown, problems: string[], where: string): string | null | undefined {
  if (v === null) return null
  const id = str(v)
  if (TEMPLATE_ID.test(id)) return id
  problems.push(`${where} is a template id, or null for the plain item`)
  return undefined
}

/** `defaults` on a book template, an answer or a trope. */
function defaultsOf(v: unknown, problems: string[], where: string): TemplateDefaults {
  const out: TemplateDefaults = {}
  if (v === undefined || v === null) return out
  if (typeof v !== 'object' || Array.isArray(v)) {
    problems.push(`${where}: \`defaults\` maps chapter, scene, note, entry and role to templates`)
    return out
  }
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (k === 'chapter' || k === 'scene' || k === 'note') {
      const id = defaultId(x, problems, `${where}: \`defaults\` ${k}`)
      if (id !== undefined) out[k] = id
    } else if (k === 'entry' || k === 'role') {
      if (!x || typeof x !== 'object' || Array.isArray(x)) {
        problems.push(
          `${where}: \`defaults\` ${k} maps each ${k === 'entry' ? 'kind' : 'role'} to a template`,
        )
        continue
      }
      const map: Record<string, string | null> = {}
      for (const [key, y] of Object.entries(x as Record<string, unknown>)) {
        // A kind of the book's own is checked against the kinds the book template brings.
        const known = k === 'entry' ? isKindId(key) : CAST_ROLES.includes(key as CastRole)
        if (!known) {
          problems.push(
            k === 'entry'
              ? `${where}: "${key}" in \`defaults\` entry is not a kind`
              : `${where}: "${key}" in \`defaults\` role is not a role (${CAST_ROLES.join(', ')})`,
          )
          continue
        }
        const id = defaultId(y, problems, `${where}: \`defaults\` ${k} ${key}`)
        if (id !== undefined) map[key] = id
      }
      if (Object.keys(map).length) out[k] = map
    } else
      problems.push(`${where}: "${k}" in \`defaults\` is not chapter, scene, note, entry or role`)
  }
  return out
}

/** A scene, entry or note template read from files, with where it was and what is wrong with it. */
export interface ItemFile {
  path: string
  template: ItemTemplate | null
  problems: string[]
}

/**
 * The scene, entry and note templates of a set of files by path: every `<id>.md` and its French
 * `<id>.fr.md` beside it are one template, read in `language` when it has that version, and
 * carrying both in `sources`.
 */
export function itemTemplatesFromFiles(
  files: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): ItemFile[] {
  const items = new Map<string, Partial<Record<Language, [string, string]>>>()
  for (const [path, text] of Object.entries(files)) {
    const f = templateFileName(path)
    if (!f) continue
    const key = `${path.slice(0, path.lastIndexOf('/') + 1)}${f.id}`
    const e = items.get(key) ?? {}
    e[f.language] = [path, text]
    items.set(key, e)
  }
  const out: ItemFile[] = []
  for (const [, e] of [...items].sort((a, b) => a[0].localeCompare(b[0]))) {
    const lang = e[language] ? language : e.en ? 'en' : LANGUAGES.find((l) => e[l])!
    const [path, text] = e[lang]!
    const r = parseItemTemplate(text, templateFileName(path)!.id, lang)
    if (r.template)
      r.template.sources = Object.fromEntries(
        LANGUAGES.filter((l) => e[l]).map((l) => [l, e[l]![1]]),
      )
    out.push({ path, template: r.template, problems: r.problems })
  }
  return out
}

const libraries: Partial<Record<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja', ItemTemplate[]>> = {}

/**
 * Shiro's own chapter, scene, entry and note templates, with no problem, in `language`: the end
 * of every book template's library, read once.
 */
export function builtinItemLibrary(
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): ItemTemplate[] {
  if (libraries[language]) return libraries[language]
  const read = itemTemplatesFromFiles(
    Object.fromEntries(
      Object.entries(BUILTIN_TEMPLATE_FILES).filter(([path]) =>
        /^(chapters|scenes|entries|notes)\//.test(path),
      ),
    ),
    language,
  ).flatMap((f) => (f.template && !f.problems.length ? [f.template] : []))
  // A variant one of them names is one of them.
  return (libraries[language] = read.filter((t) => !variantProblems(t, read).length))
}

/** Reads a chapter, scene, entry or note template. */
export function parseItemTemplate(
  text: string,
  id: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
): TemplateParse<ItemTemplate> {
  const problems: string[] = []
  const { data, body } = parseFile(text)
  const kind = str(data.template)
  const name = str(data.name)
  if (!kind) problems.push('Front matter needs `template: scene`, `chapter`, `entry` or `note`')
  else if (kind === 'book') problems.push('A book template is a folder with template.md')
  else if (!TEMPLATE_KINDS.includes(kind as TemplateKind))
    problems.push(`"template: ${kind}" must be scene, chapter, entry or note`)
  if (!name) problems.push('Front matter needs a `name`')
  if (!TEMPLATE_ID.test(id)) problems.push(`"${id}" is not a template id: lowercase words and -`)
  // Its questions, asked before the item is made: each `var.<name>` is a variable of its own.
  const item = (TEMPLATE_KINDS as readonly string[]).includes(kind) && kind !== 'book'
  const ask = item
    ? parseQuestions(data.ask, problems, { item: kind as ItemTemplate['kind'], self: id })
    : []
  const declared = questionVariables(ask)
  // Variables fill the body, a scene's synopsis and plotlines, and an entry's prompts.
  const texts = [
    body,
    ...(kind === 'scene' ? [str(data.synopsis), ...list(data.plotlines).map(str)] : []),
    ...(kind === 'entry' && data.fields && typeof data.fields === 'object'
      ? Object.values(data.fields as Record<string, unknown>).map((x) =>
          x && typeof x === 'object' ? str((x as Record<string, unknown>).prompt) : str(x),
        )
      : []),
    // What a choice puts where its question says can name the cast: `{{cast.lead-1}}`.
    ...ask.flatMap((q) => q.choices.flatMap((c) => (c.value ? [c.value] : []))),
  ]
  problems.push(...variableProblems(texts.join('\n'), kind, declared))
  // A chapter's scenes are made as scenes: their titles, synopses and plotlines read a scene's.
  if (kind === 'chapter')
    for (const p of variableProblems(
      list(data.scenes)
        .flatMap((x) =>
          x && typeof x === 'object'
            ? [
                str((x as Record<string, unknown>).title),
                str((x as Record<string, unknown>).synopsis),
                ...list((x as Record<string, unknown>).plotlines).map(str),
              ]
            : [str(x)],
        )
        .join('\n'),
      'scene',
      declared,
    ))
      if (!problems.includes(`scenes: ${p}`)) problems.push(`scenes: ${p}`)
  if (problems.length && (!kind || !name || kind === 'book')) return { template: null, problems }
  const base = {
    id,
    name,
    description: str(data.description),
    language,
    source: text,
    sources: { [language]: text },
    for: genresFor(data.for, problems),
    ...(ask.length ? { ask } : {}),
  }
  if (kind === 'entry') {
    const k = str(data.kind)
    if (!isKindId(k)) {
      problems.push(
        `An entry template needs a \`kind\`: ${Object.keys(KIND_FOLDERS).join(', ')}, or a kind of the book's own by its id`,
      )
      return { template: null, problems }
    }
    const fields: TemplateField[] = []
    const raw = data.fields
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [key, x] of Object.entries(raw as Record<string, unknown>)) {
        if (!/^[a-z][a-z0-9_]*$/.test(key)) {
          problems.push(`"${key}" is not a field name: lowercase letters, digits and _`)
          continue
        }
        if (x && typeof x === 'object' && !Array.isArray(x)) {
          const o = x as Record<string, unknown>
          const property = typedField(key, o, k, problems, 'fields', true)
          if (property) fields.push({ key, prompt: str(o.prompt), property })
        } else if (x === null || x === undefined || typeof x === 'string')
          fields.push({ key, prompt: str(x) })
        else problems.push(`fields: "${key}" is a prompt, or a typed field \`{ type, prompt }\``)
      }
    } else if (raw !== undefined)
      problems.push('`fields` maps each field to its prompt, or to a typed field')
    const from = str(data.base)
    if (from && !TEMPLATE_ID.test(from)) problems.push(`"base: ${from}" is not a template id`)
    const archetype = str(data.archetype)
    if (data.archetype !== undefined && (!archetype || archetype.length > 40))
      problems.push('`archetype` is what the archetype is called, in 40 characters at most')
    const relation = entryRelation(data.relation, problems, declared)
    return {
      template: {
        ...base,
        kind: 'entry',
        entryKind: k,
        fields,
        body: body.trim(),
        ...(from && TEMPLATE_ID.test(from) ? { base: from } : {}),
        ...(archetype && archetype.length <= 40 ? { archetype } : {}),
        ...(relation ? { relation } : {}),
      },
      problems,
    }
  }
  if (kind === 'chapter') {
    if (data.scenes !== undefined && !Array.isArray(data.scenes))
      problems.push('`scenes` is a list of scenes, each a title or `{ title, template, pov, … }`')
    if (data.notes !== undefined && !Array.isArray(data.notes))
      problems.push('`notes` is a list of notes, each a title or `{ title, template, slot }`')
    const scenes = list(data.scenes).flatMap((x) => scenePlan(x, problems, 'scenes') ?? [])
    for (const s of scenes)
      if (s.template && !TEMPLATE_ID.test(s.template))
        problems.push(`scenes: "${s.title}" names "${s.template}", which is not a template id`)
    const notes = list(data.notes).flatMap((n) => notePlan(n, problems))
    return {
      template: { ...base, kind: 'chapter', body: body.trim(), scenes, notes },
      problems,
    }
  }
  if (kind !== 'scene' && kind !== 'note') return { template: null, problems }
  const meta = kind === 'scene' ? sceneTemplateMeta(data, problems) : {}
  const names = kind === 'scene' && data.names !== undefined ? data.names : undefined
  if (names !== undefined && !isSceneNaming(names))
    problems.push(
      `"names: ${String(names)}" must be one of ${SCENE_NAMINGS.join(', ')}, or a pattern with {n}`,
    )
  return {
    template: {
      ...base,
      kind,
      body: body.trim(),
      ...(Object.keys(meta).length ? { meta } : {}),
      ...(isSceneNaming(names) ? { names } : {}),
    },
    problems,
  }
}

/** Shiro's kinds, or a kind of the book's own by its id (`.shiro/kinds`). */
const isKindId = (k: string): k is KindId => k in KIND_FOLDERS || isCustomKindId(k)

/** A field's key as a name, when it gives none: `controlled_by` → "Controlled by". */
const keyName = (key: string) => key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** The keys a typed field takes; a kind's property takes them but `prompt`. */
const TYPED_KEYS = ['type', 'name', 'prompt', 'help', 'long', 'options', 'kinds']

/**
 * A typed field of an entry template (`fields`), or a property of a kind a book template brings
 * (`properties`), as the property of the book it becomes, `on` the kind: a type the book's
 * properties have, a list with its options, `long` on a text field, `kinds` on a link. Anything
 * else is a problem, so the template is refused. Null when it cannot be read.
 */
function typedField(
  key: string,
  x: Record<string, unknown>,
  on: string,
  problems: string[],
  where: string,
  prompt: boolean,
): SceneFieldDef | null {
  const keys = prompt ? TYPED_KEYS : TYPED_KEYS.filter((k) => k !== 'prompt')
  let ok = true
  const no = (p: string) => {
    problems.push(`${where}: "${key}" ${p}`)
    ok = false
  }
  for (const k of Object.keys(x))
    if (!keys.includes(k)) no(`has "${k}", which is not one of ${keys.join(', ')}`)
  if (RESERVED_KEYS.has(key)) no('is a key Shiro keeps for itself')
  const type = str(x.type) as SceneFieldType
  const typed = (TEMPLATE_FIELD_TYPES as readonly string[]).includes(type)
  if (!typed) no(`needs a \`type\`: ${TEMPLATE_FIELD_TYPES.join(', ')}`)
  if (x.name !== undefined && !str(x.name)) no('has a `name` that is not a name')
  if (x.prompt !== undefined && typeof x.prompt !== 'string') no('has a `prompt` that is not text')
  if (x.help !== undefined && typeof x.help !== 'string') no('has a `help` that is not text')
  if (x.long !== undefined && (typeof x.long !== 'boolean' || type !== 'text'))
    no('can be `long: true` only on a text field')
  const options = Array.isArray(x.options) ? [...new Set(x.options.map(str).filter(Boolean))] : []
  if (x.options !== undefined && type !== 'list' && type !== 'tags')
    no('has `options`, which only a list or tags field has')
  else if (x.options !== undefined && !Array.isArray(x.options))
    no('has `options` that are not a list')
  if (type === 'list' && !options.length) no('is a list with no `options`')
  const kinds = Array.isArray(x.kinds) ? [...new Set(x.kinds.map(str).filter(Boolean))] : []
  if (x.kinds !== undefined && type !== 'entry' && type !== 'entries')
    no('has `kinds`, which only an entry or entries field has')
  else if (x.kinds !== undefined && !Array.isArray(x.kinds)) no('has `kinds` that are not a list')
  for (const k of kinds) if (!isKindId(k)) no(`has "${k}" in \`kinds\`, which is not a kind`)
  if (!ok) return null
  return {
    key,
    name: str(x.name) || keyName(key),
    type,
    ...(type === 'list' || type === 'tags' ? { options } : {}),
    ...helpOf(x.help),
    ...(x.long === true ? { long: true } : {}),
    ...(kinds.length ? { kinds } : {}),
    on: [on],
  }
}

/**
 * A kind a book template brings (`kinds/<id>.md`, docs/templates/README.md, “Kinds”): its `name`,
 * its `icon` and its `properties`, each a typed field without a prompt (`typedField`), `on` the
 * kind. Null when it has a problem.
 */
export function parseTemplateKind(
  text: string,
  id: string,
  problems: string[] = [],
): TemplateKindDef | null {
  const at = `kinds/${id}.md`
  const { data } = parseFile(text)
  const before = problems.length
  const no = (p: string) => problems.push(`${at}: ${p}`)
  if (!isCustomKindId(id))
    no(`"${id}" is not a kind's id: lowercase words and -, and none of Shiro's kinds`)
  for (const k of Object.keys(data))
    if (!['name', 'icon', 'properties'].includes(k))
      no(`"${k}" is not one of name, icon, properties`)
  const name = str(data.name)
  if (!name) no('Front matter needs a `name`')
  const icon = str(data.icon)
  if (data.icon !== undefined && !TEMPLATE_ID.test(icon))
    no("`icon` is an icon's name: lowercase words and -")
  const properties: SceneFieldDef[] = []
  const raw = data.properties
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [key, x] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[a-z][a-z0-9_]*$/.test(key))
        no(`"${key}" is not a key: lowercase letters, digits and _`)
      else if (!x || typeof x !== 'object' || Array.isArray(x))
        no(`properties: "${key}" is a typed field, \`{ type, name, … }\``)
      else {
        const def = typedField(
          key,
          x as Record<string, unknown>,
          id,
          problems,
          `${at}: properties`,
          false,
        )
        if (def) properties.push(def)
      }
    }
  } else if (raw !== undefined) no('`properties` maps each property to its type')
  return problems.length > before ? null : { id, name, ...(icon ? { icon } : {}), properties }
}

/** A scene template's front matter beyond its name: the scene's metadata and its synopsis. */
function sceneTemplateMeta(data: Record<string, unknown>, problems: string[]): SceneTemplateMeta {
  return {
    ...(str(data.synopsis) ? { synopsis: str(data.synopsis) } : {}),
    ...sceneMetaOf(data, problems),
  }
}

/**
 * The scene's metadata in a scene template's front matter or a binder scene, under a scene's own
 * front matter keys (`scene_structure`, `field_defs`), each checked as the scene would keep it.
 */
function sceneMetaOf(o: Record<string, unknown>, problems: string[], where = ''): SceneMeta {
  const at = where ? `${where}: ` : ''
  const out: SceneMeta = {}
  const pov = str(o.pov)
  if (pov.startsWith('cast.') && !SLOT_ID.test(pov))
    problems.push(`${at}"pov: ${pov}" is not a cast slot: lowercase words, - and .`)
  else if (pov) out.pov = pov
  if (str(o.label)) out.label = str(o.label)
  if (str(o.status)) out.status = str(o.status)
  if (o.keywords !== undefined) {
    const keywords = list(o.keywords).map(str).filter(Boolean)
    if (!Array.isArray(o.keywords)) problems.push(`${at}\`keywords\` is a list`)
    if (keywords.length) out.keywords = keywords
  }
  const structure = str(o.scene_structure)
  if (structure && !TEMPLATE_ID.test(structure))
    problems.push(`${at}"scene_structure: ${structure}" is not a scene structure's id`)
  else if (structure) out.sceneStructure = structure
  if (o.target !== undefined && o.target !== null) {
    const target = Number(o.target)
    if (Number.isInteger(target) && target > 0) out.target = target
    else problems.push(`${at}\`target\` is a number of words`)
  }
  if (o.plotlines !== undefined) {
    const plotlines = list(o.plotlines).map(str).filter(Boolean)
    if (!Array.isArray(o.plotlines)) problems.push(`${at}\`plotlines\` is a list`)
    if (plotlines.length) out.plotlines = plotlines
  }
  if (o.values !== undefined) {
    if (!o.values || typeof o.values !== 'object' || Array.isArray(o.values))
      problems.push(`${at}\`values\` maps each scene field to its value`)
    else {
      const values: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(o.values as Record<string, unknown>)) {
        // A key Shiro keeps for itself (`pov`, `status`) is set by its own key, never as a field.
        if (!/^[a-z][a-z0-9_]*$/.test(key) || RESERVED_KEYS.has(key))
          problems.push(`${at}"${key}" in \`values\` is not a scene field's key`)
        else values[key] = value
      }
      if (Object.keys(values).length) out.values = values
    }
  }
  if (o.field_defs !== undefined) {
    if (!Array.isArray(o.field_defs))
      problems.push(`${at}\`field_defs\` is a list of fields, as \`fields\` in outline.yaml`)
    const defs = readFieldDefs(o.field_defs).filter((f) => !RESERVED_KEYS.has(f.key))
    if (defs.length) out.fieldDefs = defs
  }
  return out
}

/**
 * The variables of a template's text that Shiro does not fill: one it does not know at all, a
 * format on one that takes none, or one filled only in other kinds of template (a scene's point
 * of view in a note or an entry), where it would always come out empty. Each refuses the template,
 * so the app never offers what the gallery's check would turn down.
 */
function variableProblems(
  text: string,
  kind: string,
  declared: ReadonlySet<string> = new Set(),
): string[] {
  const out: string[] = []
  const item = kind === 'scene' || kind === 'chapter' || kind === 'entry' || kind === 'note'
  const known = TEMPLATE_VARIABLES.map((v) => (v.slot ? `{{${v.name}.<slot>}}` : `{{${v.name}}}`))
  const only = `${known.slice(0, -1).join(', ')} and ${known[known.length - 1]}`
  const article = (k: string) => (k === 'entry' ? 'an entry' : `a ${k}`)
  for (const [, name, format] of text.matchAll(TEMPLATE_VARIABLE)) {
    // An answer the template's own questions give (`into: var.<name>`): known here, and only here.
    if (declared.has(name!)) {
      const problem = `{{${name}}} takes no format: it is an answer`
      if (format !== undefined && !out.includes(problem)) out.push(problem)
      continue
    }
    const v = templateVariable(name!)
    const problem = !v
      ? declared.size && QUESTION_VARIABLE.test(name!)
        ? `{{${name}}} is not one of Shiro's variables, and no question in \`ask\` declares it (\`into: var.${name}\`)`
        : `Only ${only} can be used in a template`
      : format !== undefined && !v.format
        ? `{{${name}}} takes no format: only {{date}} does, as {{date:D MMMM YYYY}}`
        : item && !v.in.includes(kind as VariableKind)
          ? `{{${name}}} is filled in a new ${v.in.join(' or ')} only, not in ${article(kind)}`
          : null
    if (problem && !out.includes(problem)) out.push(problem)
  }
  return out
}

/** `slot`, when it is a slot id. */
function slotOf(o: Record<string, unknown>, problems?: string[]): { slot?: string } {
  const slot = str(o.slot)
  if (!slot) return {}
  if (!SLOT_ID.test(slot)) {
    problems?.push(`"${slot}" is not a slot id: lowercase words, - and .`)
    return {}
  }
  return { slot }
}

/**
 * A scene of a `binder.yaml` or of a chapter template (`where`, for its problems): a title, or a
 * title with a synopsis, a scene template, a beat, a slot and every key of a scene's metadata.
 */
function scenePlan(v: unknown, problems?: string[], where = 'binder.yaml'): ScenePlan | null {
  if (typeof v === 'string') return v.trim() ? { title: v.trim() } : null
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const title = str(o.title)
  if (!title) return null
  // A template never writes the writer's text (docs/templates/README.md, “No text”).
  if (o.text !== undefined)
    problems?.push(
      `${where}: "${title}" has \`text\`: a scene here has a title and a synopsis, never text; its prompts go in a scene template`,
    )
  return {
    title,
    ...(str(o.synopsis) ? { synopsis: str(o.synopsis) } : {}),
    ...(str(o.brief) ? { brief: str(o.brief) } : {}),
    ...(str(o.template) ? { template: str(o.template) } : {}),
    ...(str(o.beat) ? { beat: str(o.beat) } : {}),
    // A name Shiro gave, kept so (docs/specs/2026-11-22-scene-names.md): it follows the place.
    ...(isSceneNaming(o.names) ? { names: o.names } : {}),
    ...slotOf(o, problems),
    ...sceneMetaOf(o, problems ?? [], `${where}: "${title}"`),
    ...answersOf(o.answers, problems, `${where}: "${title}"`),
  }
}

/**
 * `answers` on a binder scene, a chapter template's scene or a beat card: what the questions of
 * the scene template it names are answered with, by question id, a choice by its id
 * (docs/templates/README.md, “Questions when an item is made”). A question it leaves takes its
 * default.
 */
function answersOf(
  v: unknown,
  problems: string[] | undefined,
  where: string,
): { answers?: Record<string, string> } {
  if (v === undefined || v === null) return {}
  if (typeof v !== 'object' || Array.isArray(v)) {
    problems?.push(`${where}: \`answers\` maps each question's id to its answer`)
    return {}
  }
  const out: Record<string, string> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>))
    if (typeof x === 'string' || typeof x === 'number') out[k] = String(x).trim()
    else problems?.push(`${where}: the answer to "${k}" in \`answers\` is a line of text`)
  return Object.keys(out).length ? { answers: out } : {}
}

function folderPlan(v: unknown, problems?: string[]): FolderPlan | null {
  if (typeof v === 'string') return v.trim() ? { title: v.trim(), folders: [], scenes: [] } : null
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const title = str(o.title)
  if (!title) return null
  const list = (x: unknown) => (Array.isArray(x) ? x : [])
  return {
    title,
    folders: list(o.chapters).flatMap((c) => folderPlan(c, problems) ?? []),
    scenes: list(o.scenes).flatMap((s) => scenePlan(s, problems) ?? []),
    ...slotOf(o, problems),
    ...folderDefaultsOf(o, problems, title),
  }
}

/** A binder folder's own defaults: `template` (its new scenes') and `chapter_template` (a part's). */
function folderDefaultsOf(
  o: Record<string, unknown>,
  problems: string[] | undefined,
  title: string,
): Pick<FolderPlan, 'template' | 'chapterTemplate'> {
  const out: Pick<FolderPlan, 'template' | 'chapterTemplate'> = {}
  for (const [key, to] of [
    ['template', 'template'],
    ['chapter_template', 'chapterTemplate'],
  ] as const) {
    const id = str(o[key])
    if (!id) continue
    if (TEMPLATE_ID.test(id)) out[to] = id
    else problems?.push(`binder.yaml: "${title}": "${key}: ${id}" is not a template id`)
  }
  return out
}

function notePlan(n: unknown, problems?: string[]): NotePlan[] {
  if (typeof n === 'string') return n.trim() ? [{ title: n.trim() }] : []
  const x = (n ?? {}) as Record<string, unknown>
  return str(x.title)
    ? [
        {
          title: str(x.title),
          ...(str(x.template) ? { template: str(x.template) } : {}),
          ...slotOf(x, problems),
        },
      ]
    : []
}

function castPlan(c: unknown, problems: string[] = []): CastPlan[] {
  if (typeof c === 'string') return c.trim() ? [{ name: c.trim() }] : []
  const x = (c ?? {}) as Record<string, unknown>
  const name = str(x.name)
  if (!name) return []
  const kind = str(x.kind)
  if (kind && !(kind in KIND_FOLDERS)) problems.push(`cast: "${kind}" is not a kind`)
  const role = str(x.role)
  if (role && !CAST_ROLES.includes(role as CastRole))
    problems.push(`cast: "${role}" is not a role (${CAST_ROLES.join(', ')})`)
  return [
    {
      name,
      ...(str(x.template) ? { template: str(x.template) } : {}),
      ...(kind in KIND_FOLDERS ? { kind: kind as EntryKind } : {}),
      ...(CAST_ROLES.includes(role as CastRole) ? { role: role as CastRole } : {}),
      ...slotOf(x, problems),
      ...(x.returning === true ? { returning: true } : {}),
      ...linksOf(x.links, problems),
      ...relationsOf(x.relations, problems),
      ...sparkOf(x.spark, problems),
    },
  ]
}

function relationsOf(v: unknown, problems: string[]): { relations?: CastPlan['relations'] } {
  if (v === undefined) return {}
  if (!Array.isArray(v)) {
    problems.push('cast: `relations` is a list of `{ to: <slot>, kind: <label> }`')
    return {}
  }
  const out: { to: string; kind: string }[] = []
  for (const r of v) {
    const o = (r ?? {}) as Record<string, unknown>
    const to = str(o.to)
    const kind = str(o.kind)
    if (!SLOT_ID.test(to) || !kind)
      problems.push('cast: each of `relations` needs `to`, a cast slot, and `kind`, its label')
    else out.push({ to, kind })
  }
  return out.length ? { relations: out } : {}
}

function sparkOf(v: unknown, problems: string[]): { spark?: string } {
  if (v === undefined) return {}
  const k = str(v)
  if (!/^[a-z][a-z0-9_]*$/.test(k)) {
    problems.push("cast: `spark` names the field the leads' spark goes in")
    return {}
  }
  return { spark: k }
}

function linksOf(v: unknown, problems: string[]): { links?: Record<string, string[]> } {
  if (v === undefined) return {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    problems.push('cast: `links` maps a field to the slots it links to')
    return {}
  }
  const out: Record<string, string[]> = {}
  for (const [k, slots] of Object.entries(v as Record<string, unknown>)) {
    const ok = list(slots)
      .map(str)
      .filter((x) => SLOT_ID.test(x))
    if (ok.length) out[k] = ok
  }
  return Object.keys(out).length ? { links: out } : {}
}

const BEAT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A card of an outline, a trope or an answer (`beats` in `outline.yaml` or a trope's front matter). */
export function parseBeatCard(
  v: unknown,
  problems: string[] = [],
  where = 'beats',
): BeatCard | null {
  const o = (v ?? {}) as Record<string, unknown>
  const id = str(o.id)
  const name = str(o.name)
  const at = Number(o.at)
  if (!BEAT_ID.test(id) || !name) {
    problems.push(`${where}: each card needs an \`id\` (lowercase words and -) and a \`name\``)
    return null
  }
  if (o.at === undefined || !Number.isFinite(at) || at < 0 || at > 100) {
    problems.push(`${where}: "${id}" needs \`at\`, a share of the book from 0 to 100`)
    return null
  }
  const pov = str(o.pov)
  const out: BeatCard = { id, name, at }
  for (const k of ['beat', 'lane', 'text', 'expect', 'trap', 'pivot', 'template'] as const)
    if (str(o[k])) out[k] = str(o[k])
  if (pov) {
    if (SLOT_ID.test(pov)) out.pov = pov
    else problems.push(`${where}: "${id}" names the point of view "${pov}", which is no slot`)
  }
  if (o.promise === true) out.promise = true
  Object.assign(out, answersOf(o.answers, problems, `${where}: "${id}"`))
  for (const k of ['before', 'after'] as const) {
    if (o[k] === undefined) continue
    const steps = list(o[k]).flatMap((x): SequenceScene[] => {
      const y = (typeof x === 'string' ? { name: x } : (x ?? {})) as Record<string, unknown>
      if (str(y.name)) return [{ name: str(y.name), ...(str(y.text) ? { text: str(y.text) } : {}) }]
      problems.push(`${where}: "${id}" has a scene in \`${k}\` with no \`name\``)
      return []
    })
    if (steps.length) out[k] = steps
  }
  return out
}

/** `moves` of a choice or trope: card id → its new share of the book. */
function movesOf(v: unknown, problems: string[], where: string): Record<string, number> {
  if (v === undefined) return {}
  const out: Record<string, number> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    problems.push(`${where}: \`moves\` maps a card's id to its new place, 0 to 100`)
    return out
  }
  for (const [k, at] of Object.entries(v as Record<string, unknown>)) {
    const n = Number(at)
    if (Number.isFinite(n) && n >= 0 && n <= 100) out[k] = n
    else problems.push(`${where}: \`moves\` ${k} is not a share of the book`)
  }
  return out
}

/** `variant` of a choice: cast slot → entry template id. */
function variantOf(v: unknown, problems: string[], where: string): Record<string, string> {
  if (v === undefined) return {}
  const out: Record<string, string> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    problems.push(`${where}: \`variant\` maps a cast slot to an entry template`)
    return out
  }
  for (const [slot, t] of Object.entries(v as Record<string, unknown>))
    if (SLOT_ID.test(slot) && TEMPLATE_ID.test(str(t))) out[slot] = str(t)
    else problems.push(`${where}: \`variant\` ${slot} needs a slot and a template id`)
  return out
}

/**
 * What any choice can add, besides its id and label: shared by a question's choices and the
 * tropes of Shiro's library.
 */
function choiceAdds(x: Record<string, unknown>, problems: string[], where: string) {
  const names = (k: string) => list(x[k]).map(str).filter(Boolean)
  const out: Omit<TemplateChoice, 'id' | 'label'> = {}
  const labels = labelList(x.labels)
  if (labels.length) out.labels = labels
  const cast = list(x.cast).flatMap((m) => castPlan(m, problems))
  if (cast.length) out.cast = cast
  const notes = list(x.notes).flatMap((n) => notePlan(n, problems))
  if (notes.length) out.notes = notes
  if (names('pov').length) out.pov = names('pov')
  if (names('alternate').length) out.alternate = names('alternate')
  const target = x.target === undefined ? undefined : Number(x.target)
  if (target !== undefined && !(Number.isInteger(target) && target > 0))
    problems.push(`${where}: \`target\` is a number of words`)
  if (target && Number.isInteger(target) && target > 0) out.target = target
  const extensions = names('extensions').filter((k): k is ExtensionId => {
    const ok = isExtensionId(k)
    if (!ok && !RETIRED_EXTENSIONS.includes(k))
      problems.push(`${where}: "${k}" in \`extensions\` is not an extension`)
    return ok
  })
  if (extensions.length) out.extensions = extensions
  const beats = list(x.beats).flatMap((b) => parseBeatCard(b, problems, where) ?? [])
  if (beats.length) out.beats = beats
  const moves = movesOf(x.moves, problems, where)
  if (Object.keys(moves).length) out.moves = moves
  const variant = variantOf(x.variant, problems, where)
  if (Object.keys(variant).length) out.variant = variant
  // What it lists; the book template adds what it names, once it knows its own folders.
  const subtemplates = subtemplatesOf(x.subtemplates, problems, where)
  if (Object.values(subtemplates).some((ids) => ids.length)) out.subtemplates = subtemplates
  const defaults = defaultsOf(x.defaults, problems, where)
  if (Object.keys(defaults).length) out.defaults = defaults
  for (const k of ['description', 'expect', 'fresh', 'group', 'example'] as const)
    if (str(x[k])) out[k] = str(x[k])
  if (names('pairs').length) out.pairs = names('pairs')
  const clashes = list(x.clashes).flatMap((c) => {
    const o = (c ?? {}) as Record<string, unknown>
    if (str(o.with) && str(o.why)) return [{ with: str(o.with), why: str(o.why) }]
    problems.push(`${where}: each of \`clashes\` needs \`with\` and \`why\``)
    return []
  })
  if (clashes.length) out.clashes = clashes
  return out
}

/**
 * What a choice of an item template's question carries besides its id and label: a line under
 * it, the value it gives (`value`, else its label), and another template of the same kind made in
 * its place (`variant`, a template id). What a book template's choice adds (cast, notes, beats…)
 * has no place in an item.
 */
function itemChoiceAdds(
  x: Record<string, unknown>,
  problems: string[],
  where: string,
  self?: string,
): Omit<TemplateChoice, 'id' | 'label'> {
  const out: Omit<TemplateChoice, 'id' | 'label'> = {}
  for (const k of Object.keys(x))
    if (!ITEM_CHOICE_KEYS.has(k))
      problems.push(
        `${where}: \`${k}\` is not for an item template's choice, which takes \`label\`, \`description\`, \`value\` and \`variant\``,
      )
  if (str(x.description)) out.description = str(x.description)
  if (str(x.value)) out.value = str(x.value)
  if (x.variant !== undefined) {
    const id = str(x.variant)
    if (!TEMPLATE_ID.test(id))
      problems.push(`${where}: \`variant\` is the id of another template of the same kind`)
    else if (id === self) problems.push(`${where}: \`variant\` names this template itself`)
    else out.variantId = id
  }
  return out
}

/**
 * The variants an item template's choices name (`variant`) that `library` lacks, as problems: one
 * that resolves nowhere is refused, as a subtemplate that resolves nowhere is. `library` is what
 * the template's own place can use: the files beside it, then Shiro's own.
 */
export function variantProblems(t: ItemTemplate, library: readonly ItemTemplate[]): string[] {
  const out: string[] = []
  for (const q of t.ask ?? [])
    for (const c of q.choices)
      if (c.variantId && !library.some((x) => x.kind === t.kind && x.id === c.variantId))
        out.push(
          `ask ${q.id}.${c.id}: the variant "${c.variantId}" is no ${t.kind} template here or in the library`,
        )
  return out
}

// ---------------------------------------------------------------- tropes

/**
 * A trope of Shiro's library (`templates/tropes/<id>.md`, a French version beside it): front
 * matter only, read as a choice of a tropes question. `for` lists the genres it is offered in.
 *
 * ```markdown
 * ---
 * trope: fake-dating
 * name: Fake dating
 * for: [romance, romantasy]
 * description: They pretend to be a couple, until they don't have to.
 * expect: Terms said out loud, one rule that will be broken, an audience to fool.
 * fresh: Give both a real need for the lie, and make the audience matter.
 * beats:
 *   - { id: the-deal, name: The deal, at: 14, lane: romance, text: Why they agree to pretend. }
 * moves: { first-kiss: 45 }
 * ---
 * ```
 */
export interface Trope extends TemplateChoice {
  for: string[]
}

export function parseTrope(text: string, id: string, problems: string[] = []): Trope | null {
  const { data } = parseFile(text)
  const name = str(data.name)
  if (str(data.trope) !== id || !name) {
    problems.push(`tropes/${id}: front matter needs \`trope: ${id}\` and a \`name\``)
    return null
  }
  return {
    id,
    label: name,
    for: list(data.for).map(str).filter(Boolean),
    ...choiceAdds(data, problems, `tropes/${id}`),
  }
}

/** Shiro's tropes for a genre, in the language asked, in the library's order (by name). */
export function tropesFor(
  genre: string | null,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
): Trope[] {
  const out: Trope[] = []
  for (const path of Object.keys(BUILTIN_TEMPLATE_FILES).sort()) {
    const m = /^tropes\/([a-z0-9-]+)\.md$/.exec(path)
    if (!m) continue
    const own =
      language === 'en' ? undefined : BUILTIN_TEMPLATE_FILES[`tropes/${m[1]}.${language}.md`]
    const t = parseTrope(own ?? BUILTIN_TEMPLATE_FILES[path]!, m[1]!)
    if (t && (!genre || !t.for.length || t.for.includes(genre))) out.push(t)
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, language))
}

const list = (x: unknown) => (Array.isArray(x) ? x : [])

function labelList(v: unknown): LabelDef[] {
  return list(v).flatMap((l, i): LabelDef[] => {
    const x = (typeof l === 'string' ? { name: l } : (l ?? {})) as Record<string, unknown>
    const name = str(x.name)
    if (!name) return []
    const color = LABEL_COLORS.includes(x.color as never)
      ? (x.color as LabelDef['color'])
      : LABEL_COLORS[i % LABEL_COLORS.length]!
    return [{ name, color }]
  })
}

/**
 * The first part of each of Shiro's own variables (`pov`, `book` of `{{book.title}}`, `cast`): a
 * question's `var.<name>` cannot take one, or `{{<name>}}` would read two things.
 */
const BUILTIN_VARIABLE_NAMES = new Set(TEMPLATE_VARIABLES.map((x) => x.name.split('.')[0]!))

/**
 * What a choice of an item template's question can carry (docs/templates/README.md,
 * “Questions when an item is made”).
 */
const ITEM_CHOICE_KEYS = new Set(['id', 'label', 'description', 'value', 'variant'])

/** The variables an item template's questions declare (`into: var.<name>`), by name. */
export function questionVariables(ask: readonly TemplateQuestion[] | undefined): Set<string> {
  return new Set(
    (ask ?? []).flatMap((q) => (q.into?.startsWith('var.') ? [q.into.slice('var.'.length)] : [])),
  )
}

/**
 * An item template's `into`, checked for its kind (`ITEM_QUESTION_TARGETS`): a problem, or null
 * when it is one the kind takes.
 */
function itemTargetProblem(into: string, kind: ItemTemplate['kind'], id: string): string | null {
  if (into.startsWith('var.')) {
    const name = into.slice('var.'.length)
    if (!QUESTION_VARIABLE.test(name))
      return `ask ${id}: "${into}" in \`into\` needs a name after var.: lowercase words, - and _`
    if (BUILTIN_VARIABLE_NAMES.has(name))
      return `ask ${id}: "${into}" is one of Shiro's own variables ({{${name}}}): give it another name`
    return null
  }
  const takes: readonly string[] = ITEM_QUESTION_TARGETS[kind]
  if (takes.includes(into)) return null
  const all = ['var.<name>', ...takes].map((x) => `\`${x}\``)
  return `ask ${id}: "${into}" in \`into\` is not one ${kind === 'entry' ? 'an entry' : `a ${kind}`} template takes: ${all.slice(0, -1).join(', ')} or ${all[all.length - 1]}`
}

/**
 * `ask` in `template.md`: each question with its choices and what each choice adds. A tropes
 * question offers the genre's tropes from Shiro's library (`tropesFor`).
 *
 * With `item`, the questions of a chapter, scene, entry or note template (docs/templates/README.md,
 * “Questions when an item is made”), read by the same rules where they fit: types `choice`, `text`
 * and `name` (tropes are a book's), no steps, each answer going somewhere (`into` a target its kind
 * takes, or a choice's `variant`), and a choice carrying only `label`, `description`, `value` and
 * `variant` (another template of the same kind, by id; `self` is the template's own id, which it
 * cannot name).
 */
export function parseQuestions(
  v: unknown,
  problems: string[] = [],
  o: {
    genre?: string | null
    language?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    item?: ItemTemplate['kind']
    self?: string
  } = {},
): TemplateQuestion[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) {
    problems.push('`ask` is a list of questions')
    return []
  }
  const ids = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  const item = o.item
  const seen = new Set<string>()
  return v.flatMap((q): TemplateQuestion[] => {
    const o2 = (q ?? {}) as Record<string, unknown>
    const id = str(o2.id)
    const question = str(o2.question)
    if (!ids.test(id) || !question) {
      problems.push('Each question in `ask` needs an `id` and a `question`')
      return []
    }
    if (item && seen.has(id)) problems.push(`ask ${id}: two questions have this id`)
    seen.add(id)
    const t = str(o2.type) || 'choice'
    if (!QUESTION_TYPES.includes(t as QuestionType))
      problems.push(`ask ${id}: \`type\` is ${QUESTION_TYPES.join(', ')}`)
    const type: QuestionType = QUESTION_TYPES.includes(t as QuestionType)
      ? (t as QuestionType)
      : 'choice'
    const extra = {
      ...(str(o2.step) ? { step: str(o2.step) } : {}),
      ...(str(o2.placeholder) ? { placeholder: str(o2.placeholder) } : {}),
      ...(t === 'name' && str(o2.called) ? { called: str(o2.called) } : {}),
      ...(str(o2.into) ? { into: str(o2.into) } : {}),
      ...(str(o2.after) ? { after: str(o2.after) } : {}),
      ...(str(o2.why) ? { why: str(o2.why) } : {}),
    }
    const into = str(o2.into)
    if (item) {
      // One sheet, asked as the item is made: no steps, no question waiting on another.
      for (const k of ['step', 'after'] as const)
        if (o2[k] !== undefined)
          problems.push(
            `ask ${id}: \`${k}\` is a book template's setup; an item template asks on one sheet`,
          )
      if (type === 'tropes') {
        problems.push(
          `ask ${id}: \`tropes\` is a book template's question; an item template asks \`choice\`, \`text\` or \`name\``,
        )
        return []
      }
      const wrong = into ? itemTargetProblem(into, item, id) : null
      if (wrong) problems.push(wrong)
      if (!into && type !== 'choice')
        problems.push(`ask ${id}: say where the answer goes with \`into\` (\`var.<name>\`, …)`)
    }
    if (type === 'text' || type === 'name') {
      if (!item && into && !SLOT_ID.test(into))
        problems.push(`ask ${id}: "${into}" in \`into\` is no slot`)
      return [{ id, question, type, choices: [], default: str(o2.default), ...extra }]
    }
    if (type === 'tropes') {
      const choices = tropesFor(o.genre ?? null, o.language ?? 'en')
      const picked = answerList(str(o2.default)).filter((x) => choices.some((c) => c.id === x))
      return [{ id, question, type, choices, default: picked.join(','), ...extra }]
    }
    const choices = list(o2.choices).flatMap((c): TemplateChoice[] => {
      const x = (c ?? {}) as Record<string, unknown>
      const cid = str(x.id)
      const label = str(x.label)
      if (!ids.test(cid) || !label) {
        problems.push(`ask ${id}: each choice needs an \`id\` and a \`label\``)
        return []
      }
      return [
        {
          id: cid,
          label,
          ...(item
            ? itemChoiceAdds(x, problems, `ask ${id}.${cid}`, o.self)
            : choiceAdds(x, problems, `ask ${id}.${cid}`)),
        },
      ]
    })
    if (!choices.length) {
      problems.push(`ask ${id}: give at least one choice`)
      return []
    }
    if (item && !into && !choices.some((c) => c.variantId))
      problems.push(
        `ask ${id}: say where the answer goes with \`into\` (\`var.<name>\`, …), or give its choices a \`variant\``,
      )
    const d = str(o2.default)
    if (d && !choices.some((c) => c.id === d)) problems.push(`ask ${id}: "${d}" is not a choice`)
    return [
      {
        id,
        question,
        type,
        choices,
        default: choices.some((c) => c.id === d) ? d : choices[0]!.id,
        ...extra,
      },
    ]
  })
}

/** `steps` in `template.md`: the setup screen's steps, in order. */
function parseSteps(v: unknown, problems: string[]): TemplateStep[] {
  return list(v).flatMap((x): TemplateStep[] => {
    const o = (x ?? {}) as Record<string, unknown>
    const id = str(o.id)
    const title = str(o.title)
    if (!TEMPLATE_ID.test(id) || !title) {
      problems.push('Each step in `steps` needs an `id` and a `title`')
      return []
    }
    return [
      {
        id,
        title,
        ...(str(o.description) ? { description: str(o.description) } : {}),
        ...(str(o.tip) ? { tip: str(o.tip) } : {}),
      },
    ]
  })
}

/** `outline.yaml`: the outline's lanes and cards, and the scene fields it adds. */
export function parseOutline(
  text: string,
  problems: string[] = [],
): {
  lanes: Lane[]
  beats: BeatCard[]
  fields: SceneFieldDef[]
  extras: SetupExtras
  details: ProjectFile['details'] | null
} {
  let raw: unknown
  try {
    raw = parseYaml(text)
  } catch (e) {
    problems.push(`outline.yaml: ${(e as Error).message.split('\n')[0]}`)
    return { lanes: [], beats: [], fields: [], extras: noSetupExtras(), details: null }
  }
  const o = (raw ?? {}) as Record<string, unknown>
  const lanes = list(o.lanes).flatMap((l): Lane[] => {
    const x = (l ?? {}) as Record<string, unknown>
    const color = str(x.color)
    const known = LABEL_COLORS.includes(color as LabelColor)
    if (color && !known)
      problems.push(`outline.yaml: "${color}" is not a colour (${LABEL_COLORS.join(', ')})`)
    if (BEAT_ID.test(str(x.id)) && str(x.name))
      return [
        { id: str(x.id), name: str(x.name), ...(known ? { color: color as LabelColor } : {}) },
      ]
    problems.push('outline.yaml: each lane needs an `id` and a `name`')
    return []
  })
  const beats = list(o.beats).flatMap((b) => parseBeatCard(b, problems, 'outline.yaml') ?? [])
  for (const b of beats)
    if (b.lane && !lanes.some((l) => l.id === b.lane))
      problems.push(`outline.yaml: "${b.id}" is in the lane "${b.lane}", which \`lanes\` lacks`)
  return {
    lanes,
    beats,
    fields: readFieldDefs(o.fields),
    extras: setupExtras(o, problems),
    details: detailsOf(o.details, problems),
  }
}

/**
 * `details` in `outline.yaml`: the Scene details layout as `project.json` keeps it (details.ts):
 * its categories, and Shiro's details renamed, hidden, off the cards or set for a new scene. What
 * it names that the book lacks is left out where the book reads it (`detailsFor`).
 */
function detailsOf(v: unknown, problems: string[]): ProjectFile['details'] | null {
  if (v === undefined || v === null) return null
  if (
    typeof v !== 'object' ||
    Array.isArray(v) ||
    !Array.isArray((v as { groups?: unknown }).groups)
  ) {
    problems.push('outline.yaml: `details` needs its `groups`, as Settings › Fields keeps them')
    return null
  }
  return v as NonNullable<ProjectFile['details']>
}

/** `names` in `template.md`: what the book calls its chapters and scenes. */
function namesOf(v: unknown, problems: string[]): BookNamesPlan | null {
  if (v === undefined || v === null) return null
  const o = (typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
  if (o !== v) problems.push('`names` maps chapter and scene to their words')
  const out: BookNamesPlan = {}
  const chapter = str(o.chapter)
  const scene = str(o.scene)
  // A built-in word, or a template's own ("Lesson", "Day {n}").
  if ((CHAPTER_WORDS as readonly string[]).includes(chapter)) out.chapter = chapter as ChapterWord
  else if (chapter && ownChapterWord(chapter)) out.chapter = ownChapterWord(chapter)!
  else if (chapter)
    problems.push(
      `"names: chapter: ${chapter}" must be one of ${CHAPTER_WORDS.join(', ')} or a word of its own`,
    )
  if (scene === 'scene' || scene === 'section') out.scene = scene
  else if (scene) problems.push(`"names: scene: ${scene}" must be scene or section`)
  // How the book's new scenes are named (docs/specs/2026-11-22-scene-names.md).
  const fresh = str(o.new_scenes)
  if ((SCENE_NAMINGS as readonly string[]).includes(fresh)) out.newScenes = fresh as SceneNaming
  else if (fresh)
    problems.push(`"names: new_scenes: ${fresh}" must be one of ${SCENE_NAMINGS.join(', ')}`)
  for (const k of Object.keys(o))
    if (k !== 'chapter' && k !== 'scene' && k !== 'new_scenes')
      problems.push(`"${k}" in \`names\` is not chapter, scene or new_scenes`)
  return Object.keys(out).length ? out : null
}

/** `goals` in `template.md`: words a day (`daily`) and the days of the week (`writing_days`). */
function goalsOf(v: unknown, problems: string[]): GoalsPlan | null {
  if (v === undefined || v === null) return null
  const o = (typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
  if (o !== v) problems.push('`goals` maps daily and writing_days to their values')
  const out: GoalsPlan = {}
  if (o.daily !== undefined) {
    const n = Number(o.daily)
    if (Number.isInteger(n) && n > 0) out.daily = n
    else problems.push('`goals` daily is a number of words')
  }
  if (o.writing_days !== undefined) {
    const days = list(o.writing_days).map(Number)
    if (!days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
      problems.push('`goals` writing_days lists days of the week, 0 for Sunday to 6 for Saturday')
    else out.writingDays = [...new Set(days)].sort((a, b) => a - b)
  }
  for (const k of Object.keys(o))
    if (k !== 'daily' && k !== 'writing_days')
      problems.push(`"${k}" in \`goals\` is not daily or writing_days`)
  return Object.keys(out).length ? out : null
}

/**
 * `process` in `template.md` (docs/book, "Processes"): one of Shiro's processes by id, for books
 * like the one the template makes. Null when it names none, or one that cannot be followed.
 */
function processOf(
  v: unknown,
  fiction: boolean,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  problems: string[],
): string | null {
  if (v === undefined || v === null) return null
  const all = builtinProcesses(language)
  const def = all.find((p) => p.id === str(v))
  if (!def) {
    problems.push(
      `"process: ${String(v)}" is not one of Shiro's processes: ${all.map((p) => p.id).join(', ')}`,
    )
    return null
  }
  if (def.for && !def.for.includes(fiction ? 'fiction' : 'non-fiction')) {
    problems.push(`"process: ${def.id}" is for ${def.for.join(' and ')} books`)
    return null
  }
  return def.id
}

export const noSetupExtras = (): SetupExtras => ({
  leads: [],
  archetypes: {},
  sparks: [],
  curve: [],
  line: null,
  drag: [],
})

function setupExtras(o: Record<string, unknown>, problems: string[]): SetupExtras {
  const out = noSetupExtras()
  out.leads = list(o.leads).map(str).filter(Boolean)
  const arch = o.archetypes
  if (arch && typeof arch === 'object' && !Array.isArray(arch))
    for (const [id, v] of Object.entries(arch as Record<string, unknown>)) {
      const x = (v ?? {}) as Record<string, unknown>
      out.archetypes[id] = {
        ...(str(x.spark) ? { spark: str(x.spark) } : {}),
        wounds: list(x.wounds).flatMap((w) => {
          const y = (w ?? {}) as Record<string, unknown>
          return str(y.wound) && str(y.lie) ? [{ wound: str(y.wound), lie: str(y.lie) }] : []
        }),
      }
    }
  out.sparks = list(o.sparks).flatMap((x) => {
    const y = (x ?? {}) as Record<string, unknown>
    const pair = list(y.pair).map(str)
    if (pair.length === 2 && str(y.line)) return [{ pair: [pair[0]!, pair[1]!], line: str(y.line) }]
    problems.push('outline.yaml: each of `sparks` needs a `pair` of two archetypes and a `line`')
    return []
  })
  out.curve = list(o.curve).flatMap((p) => {
    const xy = list(p).map(Number)
    return xy.length === 2 && xy.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
      ? [[xy[0]!, xy[1]!] as [number, number]]
      : []
  })
  if (o.line !== undefined && o.line !== null) {
    const y = (typeof o.line === 'object' && !Array.isArray(o.line) ? o.line : {}) as Record<
      string,
      unknown
    >
    const rises = list(y.rises).map(str).filter(Boolean)
    if (y.title !== undefined && y.title !== null && typeof y.title !== 'string')
      problems.push('outline.yaml: the `title` of `line` needs to be text')
    const title = str(y.title)
    if (str(y.question) && str(y.label) && rises.length)
      out.line = {
        question: str(y.question),
        label: str(y.label),
        rises,
        ...(title ? { title } : {}),
      }
    else
      problems.push(
        'outline.yaml: `line` needs a `question`, a `label` and the cards it `rises` at',
      )
  }
  out.drag = list(o.drag).map(str).filter(Boolean)
  return out
}

/** The line for two archetypes together: the outline's own, else each one's spark. */
export function sparkLine(
  e: SetupExtras,
  a: string | undefined,
  b: string | undefined,
): { line: string } | { a?: string; b?: string } | null {
  if (!a || !b) return null
  const own = e.sparks.find(
    (s) => (s.pair[0] === a && s.pair[1] === b) || (s.pair[0] === b && s.pair[1] === a),
  )
  if (own) return { line: own.line }
  const sa = e.archetypes[a]?.spark
  const sb = e.archetypes[b]?.spark
  return sa || sb ? { ...(sa ? { a: sa } : {}), ...(sb ? { b: sb } : {}) } : null
}

/** Card placements the writer dragged, kept in the `at` answer as `id:share,id:share`. */
export function placementsOf(answers: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const part of (answers.at ?? '').split(',')) {
    const [id, n] = part.split(':')
    const at = Number(n)
    if (id && Number.isFinite(at) && at >= 0 && at <= 100) out[id.trim()] = at
  }
  return out
}
export const placementsText = (p: Record<string, number>) =>
  Object.entries(p)
    .map(([id, at]) => `${id}:${Math.round(at)}`)
    .join(',')

/**
 * `binder.yaml`: `parts` (each with `chapters`) or `chapters` (each with `scenes`), and `notes`.
 * A scene or note is a title, or `{ title, synopsis, template }`.
 */
export function parseBinder(text: string, problems: string[] = []): BinderPlan | null {
  let raw: unknown
  try {
    raw = parseYaml(text)
  } catch (e) {
    problems.push(`binder.yaml: ${(e as Error).message.split('\n')[0]}`)
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const parts = list(o.parts).flatMap((p) => folderPlan(p, problems) ?? [])
  const chapters = list(o.chapters).flatMap((c) => folderPlan(c, problems) ?? [])
  if (parts.length && chapters.length)
    problems.push('binder.yaml: give `parts` with their chapters, or `chapters`, not both')
  const notes = list(o.notes).flatMap((n) => notePlan(n, problems))
  const cast = list(o.cast).flatMap((c) => castPlan(c, problems))
  const folders = parts.length ? parts : chapters
  const rootScenes = list(o.scenes).flatMap((x) => scenePlan(x, problems) ?? [])
  // Every scene of the binder has a slot (docs/templates/README.md, “Slots”): its beat's, as
  // books have always had it, else its place in the binder, `binder.<folder>.<scene>`.
  // A slot the binder gives a scene explicitly is that scene's: a scene the writer added before it
  // takes the next free one, so no two scenes share a slot.
  const taken = new Set<string>()
  const declared = (fs: FolderPlan[]) =>
    fs.forEach((f) => {
      for (const x of f.scenes) if (x.slot) taken.add(x.slot)
      declared(f.folders)
    })
  declared(folders)
  for (const x of rootScenes) if (x.slot) taken.add(x.slot)
  // The root's scenes are in place 0, before the first chapter.
  rootScenes.forEach((x, j) => {
    if (x.slot) return
    let slot = `binder.0.${j + 1}`
    for (let n = 2; taken.has(slot); n++) slot = `binder.0.${j + 1}-${n}`
    taken.add(slot)
    x.slot = slot
  })
  const place = (fs: FolderPlan[], at: string) =>
    fs.forEach((f, i) => {
      const here = `${at}.${i + 1}`
      f.scenes.forEach((x, j) => {
        if (x.slot) return
        let slot = x.beat ? slotFrom('beat', x.beat) : `binder${here}.${j + 1}`
        for (let n = 2; taken.has(slot); n++)
          slot = `${x.beat ? slotFrom('beat', x.beat) : `binder${here}.${j + 1}`}-${n}`
        taken.add(slot)
        x.slot = slot
      })
      place(f.folders, here)
    })
  place(folders, '')
  return { folders, notes, cast, ...(rootScenes.length ? { scenes: rootScenes } : {}) }
}

function parseLabels(text: string, problems: string[]) {
  let raw: unknown
  try {
    raw = parseYaml(text)
  } catch (e) {
    problems.push(`labels.yaml: ${(e as Error).message.split('\n')[0]}`)
    return { labels: null, statuses: null, keywords: null }
  }
  const o = (raw ?? {}) as Record<string, unknown>
  const labels = Array.isArray(o.labels) ? labelList(o.labels) : null
  const statuses = Array.isArray(o.statuses) ? o.statuses.map(str).filter(Boolean) : null
  // Keywords are written as labels are, a name and a colour, and read as a book reads its own.
  const keywords = Array.isArray(o.keywords)
    ? keywordsFor({ keywords: labelList(o.keywords) })
    : null
  return {
    labels: labels?.length ? labels : null,
    statuses: statuses?.length ? statuses : null,
    keywords: keywords?.length ? keywords : null,
  }
}

/** The files of a book template that hold the chapter, scene, entry and note templates it carries. */
const INNER = /^(chapters|scenes|entries|notes)\/([^/]+\.md)$/

/**
 * The kinds a book template brings, from `kinds/<id>.md` and its French `kinds/<id>.fr.md`, read in
 * `language` when it has that version.
 */
function templateKinds(
  files: Record<string, string>,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  problems: string[],
): TemplateKindDef[] {
  const ids = new Set<string>()
  for (const path of Object.keys(files)) {
    const m = /^kinds\/([^/]+?)(\.(?:fr|de|es|hi|ja))?\.md$/.exec(path)
    if (m) ids.add(m[1]!)
    else if (path.startsWith('kinds/')) problems.push(`${path}: a kind is kinds/<id>.md`)
  }
  const out: TemplateKindDef[] = []
  for (const id of [...ids].sort()) {
    const own = language === 'en' ? undefined : files[`kinds/${id}.${language}.md`]
    const text =
      own ??
      files[`kinds/${id}.md`] ??
      LANGUAGES.map((l) => files[`kinds/${id}.${l}.md`]).find((t) => t !== undefined)!
    const k = parseTemplateKind(text, id, problems)
    if (k) out.push(k)
  }
  return out
}

/** The subtemplate list each kind of item template goes in. */
const LIST_OF = {
  chapter: 'chapters',
  scene: 'scenes',
  entry: 'entries',
  note: 'notes',
} as const satisfies Record<ItemTemplate['kind'], SubtemplateList>

/** The kind of item template each of a book template's own folders holds. */
const KIND_IN = {
  chapters: 'chapter',
  scenes: 'scene',
  entries: 'entry',
  notes: 'note',
} as const satisfies Record<SubtemplateList, ItemTemplate['kind']>

/** The templates a set of plans names, by list: a binder's, an answer's or a trope's. */
function namedIn(o: {
  folders?: FolderPlan[]
  notes?: NotePlan[]
  cast?: CastPlan[]
  beats?: BeatCard[]
  variant?: Record<string, string>
}): Subtemplates {
  const out = noSubtemplates()
  const add = (list: SubtemplateList, id?: string) => {
    if (id && !out[list].includes(id)) out[list].push(id)
  }
  const walk = (f: FolderPlan) => {
    add('scenes', f.template)
    add('chapters', f.chapterTemplate)
    for (const s of f.scenes) add('scenes', s.template)
    f.folders.forEach(walk)
  }
  o.folders?.forEach(walk)
  for (const b of o.beats ?? []) add('scenes', b.template)
  for (const n of o.notes ?? []) add('notes', n.template)
  for (const c of o.cast ?? []) add('entries', c.template)
  for (const id of Object.values(o.variant ?? {})) add('entries', id)
  return out
}

/** Two lists of subtemplates as one, each id once. */
function joined(a: Subtemplates, b: Subtemplates | undefined): Subtemplates {
  const out = noSubtemplates()
  for (const k of Object.keys(out) as SubtemplateList[])
    out[k] = [...new Set([...a[k], ...(b?.[k] ?? [])])]
  return out
}

/**
 * A book template's subtemplates (docs/templates/README.md, “Subtemplates”), resolved: every id it
 * lists, and every template it names anywhere (a binder scene's or note's, a cast member's, a
 * card's), is looked for in its own folders, then in the library, the own folder winning on a
 * clash. An answer's and a trope's are its own, made only when it is chosen. Fills `t.subtemplates`
 * and each choice's with what they name, reports an id found nowhere and a default that names no
 * subtemplate, and returns every template the book can get: its own, then the library's it uses.
 */
function resolveSubtemplates(
  t: {
    subtemplates: Subtemplates
    defaults: TemplateDefaults
    binder: BinderPlan | null
    beats: BeatCard[]
    ask: TemplateQuestion[]
  },
  own: ItemTemplate[],
  library: readonly ItemTemplate[],
  problems: string[],
): ItemTemplate[] {
  const find = (kind: ItemTemplate['kind'], id: string) =>
    own.find((x) => x.kind === kind && x.id === id) ??
    library.find((x) => x.kind === kind && x.id === id)
  const choices = t.ask.flatMap((q) =>
    q.choices.map((c) => ({
      c,
      where: q.type === 'tropes' ? `tropes/${c.id}` : `ask ${q.id}.${c.id}`,
    })),
  )
  Object.assign(t.subtemplates, joined(t.subtemplates, namedIn({ ...t.binder, beats: t.beats })))
  for (const { c } of choices) {
    const all = joined(c.subtemplates ?? noSubtemplates(), namedIn(c))
    if (Object.values(all).some((ids) => ids.length)) c.subtemplates = all
  }
  // The templates in its own folders are its subtemplates too, but for one only an answer names.
  for (const x of own) {
    const list = LIST_OF[x.kind]
    if (t.subtemplates[list].includes(x.id)) continue
    if (!choices.some(({ c }) => c.subtemplates?.[list].includes(x.id)))
      t.subtemplates[list].push(x.id)
  }
  const out: ItemTemplate[] = [...own]
  const resolve = (subs: Subtemplates, where: string) => {
    // Chapters first: the scene and note templates a chapter template names come with it.
    for (const [list, kind] of [
      ['chapters', 'chapter'],
      ['scenes', 'scene'],
      ['entries', 'entry'],
      ['notes', 'note'],
    ] as const)
      // An entry template's base comes with it, so the book's copy keeps the fields it adds to.
      for (let i = 0; i < subs[list].length; i++) {
        const id = subs[list][i]!
        const found = find(kind, id)
        if (!found) {
          problems.push(`${where}: there is no ${kind} template "${id}" in ${list}/ or the library`)
          continue
        }
        if (!out.includes(found)) out.push(found)
        // The variants its choices name come with it, as the book's own (docs/templates/README.md,
        // “Questions when an item is made”).
        for (const c of (found.ask ?? []).flatMap((q) => q.choices))
          if (c.variantId && !subs[list].includes(c.variantId)) subs[list].push(c.variantId)
        if (found.kind === 'entry' && found.base && !subs.entries.includes(found.base))
          subs.entries.push(found.base)
        if (found.kind === 'chapter') {
          const named = namedIn({
            folders: [{ title: found.name, folders: [], scenes: found.scenes }],
            notes: found.notes,
          })
          for (const k of ['scenes', 'notes'] as const)
            for (const x of named[k]) if (!subs[k].includes(x)) subs[k].push(x)
        }
      }
  }
  const check = (d: TemplateDefaults, subs: Subtemplates, where: string) => {
    const no = (key: string, id: string) =>
      problems.push(`${where}: \`defaults\` ${key} is "${id}", which is no subtemplate`)
    for (const k of ['chapter', 'scene', 'note'] as const) {
      const id = d[k]
      if (id && !subs[`${k}s`].includes(id)) no(k, id)
    }
    for (const [key, id] of Object.entries(d.entry ?? {})) {
      if (!id) continue
      if (!subs.entries.includes(id)) no(`entry ${key}`, id)
      else {
        const e = find('entry', id)
        if (e?.kind === 'entry' && e.entryKind !== key)
          problems.push(`${where}: \`defaults\` entry ${key} is "${id}", a ${e.entryKind} template`)
      }
    }
    for (const [key, id] of Object.entries(d.role ?? {}))
      if (id && !subs.entries.includes(id)) no(`role ${key}`, id)
  }
  resolve(t.subtemplates, 'template.md')
  check(t.defaults, t.subtemplates, 'template.md')
  for (const { c, where } of choices) {
    if (c.subtemplates) resolve(c.subtemplates, where)
    if (c.defaults) check(c.defaults, joined(t.subtemplates, c.subtemplates), where)
  }
  return out
}

/** A version: numbers joined by dots, `2`, `1.4`, `1.10.3`. */
export const TEMPLATE_VERSION = /^\d+(?:\.\d+)*$/

/**
 * `version` in `template.md` (docs/templates/README.md, “What's new”), or null for none. A number
 * with a dot is a problem: YAML reads `1.10` as 1.1, so a version with parts is written in quotes.
 */
function versionOf(v: unknown, problems: string[]): string | null {
  if (v === undefined || v === null) return null
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return String(v)
  if (typeof v === 'string' && TEMPLATE_VERSION.test(v.trim())) return v.trim()
  problems.push(
    typeof v === 'number'
      ? `\`version\` ${v} is a number: write it in quotes ('1.10'), or 1.10 reads as 1.1`
      : '`version` is numbers joined by dots, such as 1.4.0',
  )
  return null
}

/** A slot id from a title: `beat.midpoint`. */
export const slotFrom = (prefix: string, title: string) =>
  `${prefix}.${
    title
      .normalize('NFD')
      .replace(ACCENTS, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'x'
  }`

/**
 * Slots for what a template declares without one (docs/templates/README.md, “Slots”), so that
 * everything it makes is found again by slot alone: a cast member is `cast.<template>-<n>`
 * (`cast.member-<n>` with none), counted in the order the template declares them, its binder
 * first, then its questions' choices, past any number a declared slot already takes; a note is
 * `note.<template or title>`, as books have always derived it.
 */
function declareSlots(binder: BinderPlan | null, ask: TemplateQuestion[]): void {
  const cast = [
    ...(binder?.cast ?? []),
    ...ask.flatMap((q) => q.choices.flatMap((c) => c.cast ?? [])),
  ]
  const notes = [
    ...(binder?.notes ?? []),
    ...ask.flatMap((q) => q.choices.flatMap((c) => c.notes ?? [])),
  ]
  const taken = new Set(cast.flatMap((c) => (c.slot ? [c.slot] : [])))
  const count = new Map<string, number>()
  for (const c of cast) {
    if (c.slot) continue
    const base = c.template ?? 'member'
    let n = count.get(base) ?? 0
    do n++
    while (taken.has(`cast.${base}-${n}`))
    count.set(base, n)
    c.slot = `cast.${base}-${n}`
    taken.add(c.slot)
  }
  for (const n of notes) n.slot ??= slotFrom('note', n.template ?? n.title)
}

/** Every string a book template supplies that a made book shows, by the file it is in. */
function bookStrings(
  binder: BinderPlan | null,
  outline: { beats?: BeatCard[]; lanes?: Lane[] },
  ask: TemplateQuestion[],
): [string, string][] {
  const out: [string, string][] = []
  const add = (where: string, ...texts: (string | undefined)[]) => {
    for (const t of texts) if (t && t.includes('{{')) out.push([where, t])
  }
  const cards = (where: string, beats: BeatCard[] = []) => {
    for (const b of beats) {
      add(where, b.name, b.text, b.expect, b.trap, b.pivot)
      for (const x of [...(b.before ?? []), ...(b.after ?? [])]) add(where, x.name, x.text)
    }
  }
  const folders = (fs: FolderPlan[]) => {
    for (const f of fs) {
      add('binder.yaml', f.title)
      for (const x of f.scenes) add('binder.yaml', x.title, x.synopsis, x.brief)
      folders(f.folders)
    }
  }
  folders(binder?.folders ?? [])
  for (const n of binder?.notes ?? []) add('binder.yaml', n.title)
  for (const c of binder?.cast ?? []) add('binder.yaml', c.name)
  cards('outline.yaml', outline.beats)
  for (const l of outline.lanes ?? []) add('outline.yaml', l.name)
  for (const q of ask)
    for (const c of q.choices) {
      for (const n of c.notes ?? []) add('template.md', n.title)
      for (const x of c.cast ?? []) add('template.md', x.name)
      cards('template.md', c.beats)
    }
  return out
}

/**
 * Reads a book template folder, given its files by path relative to the folder:
 * `template.md` (and `template.fr.md`), `binder.yaml`, `labels.yaml`, `compile.yaml` and the
 * styles it names (`styles/`), and the
 * chapter, scene, entry and note templates it carries in `chapters/`, `scenes/`, `entries/` and
 * `notes/`. A French
 * `binder.fr.yaml`, `labels.fr.yaml` or `compile.fr.yaml` is used for a French book. Its subtemplates are resolved
 * here, against its own folders and then `library` (`resolveSubtemplates`): one found nowhere is
 * a problem, so the template is refused rather than make a book with a template missing.
 */
export function parseBookTemplate(
  files: Record<string, string>,
  id: string,
  language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en',
  /**
   * Where a subtemplate it names but does not carry is looked for, in order: the plugin's
   * templates, then Shiro's own (the default).
   */
  library: readonly ItemTemplate[] = builtinItemLibrary(language),
): TemplateParse<BookTemplate> {
  const problems: string[] = []
  const pick = (name: string) => {
    const own = name.replace(/\.(md|yaml)$/, `.${language}.$1`)
    return language !== 'en' && files[own] !== undefined ? files[own] : files[name]
  }
  const head = pick('template.md')
  if (head === undefined) return { template: null, problems: ['A book template needs template.md'] }
  const { data } = parseFile(head)
  if (str(data.template) !== 'book') problems.push('template.md needs `template: book`')
  const name = str(data.name)
  if (!name) problems.push('Front matter needs a `name`')
  if (!TEMPLATE_ID.test(id)) problems.push(`"${id}" is not a template id: lowercase words and -`)
  if (!name) return { template: null, problems }
  const category = typeof data.category === 'string' ? data.category.trim() : ''
  if (data.category !== undefined && data.category !== null && typeof data.category !== 'string')
    problems.push('`category` is the name of a shelf group')
  else if (category.length > CATEGORY_LENGTH)
    problems.push(`\`category\` is at most ${CATEGORY_LENGTH} characters`)
  const icon = isTemplateIcon(data.icon) ? data.icon : null
  if (data.icon !== undefined && data.icon !== null && !icon)
    problems.push(
      `"icon: ${String(data.icon)}" is not one of Shiro's icons: ${TEMPLATE_ICONS.join(', ')}`,
    )
  // What the book is: a genre, else `fiction` and `shape`; and its format and readers.
  const genre = genreDef(str(data.genre))
  if (str(data.genre) && !genre) problems.push(`"genre: ${str(data.genre)}" is not a genre`)
  const shape: Shape = str(data.shape) === 'collection' ? 'collection' : 'book'
  const fiction = genre ? genre.fiction : typeof data.fiction === 'boolean' ? data.fiction : true
  const format = isBookFormat(str(data.format)) ? (str(data.format) as BookFormat) : null
  if (str(data.format) && !format)
    problems.push(`"format: ${str(data.format)}" must be one of ${BOOK_FORMATS.join(', ')}`)
  const audience = isAudience(str(data.audience)) ? (str(data.audience) as Audience) : null
  if (str(data.audience) && !audience)
    problems.push(`"audience: ${str(data.audience)}" must be one of ${AUDIENCES.join(', ')}`)
  const book = {
    format: format ?? genre?.format ?? ('prose' as const),
    fiction,
    genre: genre?.id ?? null,
    shape,
  }
  const version = versionOf(data.version, problems)
  const target = data.target === undefined || data.target === null ? null : Number(data.target)
  if (target !== null && !(Number.isInteger(target) && target > 0))
    problems.push('`target` is a number of words')
  const start = str(data.start) || 'structure'
  if (!TEMPLATE_STARTS.includes(start as TemplateStart))
    problems.push('`start` is `structure`, `beats`, `chapters` or `scenes`')
  const extensions = Array.isArray(data.extensions)
    ? data.extensions.map(str).filter((k): k is ExtensionId => {
        const ok = isExtensionId(k)
        if (!ok && !RETIRED_EXTENSIONS.includes(k))
          problems.push(`"${k}" in \`extensions\` is not an extension`)
        return ok
      })
    : null
  const binderText = pick('binder.yaml')
  const outlineText = pick('outline.yaml')
  const outline = outlineText
    ? parseOutline(outlineText, problems)
    : { lanes: [], beats: [], fields: [], extras: noSetupExtras(), details: null }
  const steps = parseSteps(data.steps, problems)
  const ask = parseQuestions(data.ask, problems, { genre: book.genre, language })
  for (const q of ask)
    if (q.step && !steps.some((x) => x.id === q.step))
      problems.push(`ask ${q.id}: "${q.step}" is not one of \`steps\``)
  const line = outline.extras.line
  if (line && !ask.some((q) => q.id === line.question && q.type === 'choice'))
    problems.push(
      `outline.yaml: \`line\` reads "${line.question}", which is not a choice in \`ask\``,
    )
  const labelsText = pick('labels.yaml')
  // Its styles before its compile settings, which may name them (docs/templates/README.md,
  // “Editions and styles”).
  const styles = templateStyles(files, language, problems)
  const ownCompile = `compile.${language}.yaml`
  const compileFile =
    language !== 'en' && files[ownCompile] !== undefined ? ownCompile : 'compile.yaml'
  const compile = files[compileFile]
    ? parseTemplateCompile(files[compileFile]!, compileFile, styles, problems)
    : { presets: {}, editions: [] }
  const { labels, statuses, keywords } = labelsText
    ? parseLabels(labelsText, problems)
    : { labels: null, statuses: null, keywords: null }
  const names = namesOf(data.names, problems)
  const goals = goalsOf(data.goals, problems)
  const processId = processOf(data.process, fiction, language, problems)

  // The templates it carries in its own folders, in the book's language, with both versions.
  const inner: Record<string, string> = {}
  for (const path of Object.keys(files)) if (INNER.test(path)) inner[path] = files[path]!
  const own: ItemTemplate[] = []
  for (const r of itemTemplatesFromFiles(inner, language)) {
    const dir = r.path.split('/')[0] as SubtemplateList
    problems.push(...r.problems.map((p) => `${r.path}: ${p}`))
    const want = KIND_IN[dir]
    if (r.template && r.template.kind !== want)
      problems.push(`${r.path}: a template in ${dir}/ must be \`template: ${want}\``)
    else if (r.template) own.push(r.template)
  }
  // Its templates are prompts and headings: a book template holds none of the writer's text. A
  // Fountain synopsis (`= …`) is a script's, plain text in prose (docs/templates/README.md,
  // “No text”).
  const script = book.format !== 'prose'
  for (const t of own) {
    const text = textParagraphs(t.body, { script })[0]
    if (text)
      problems.push(
        `${t.kind === 'entry' ? 'entries' : `${t.kind}s`}/${t.id}.md: holds text, not prompts ("${text.split('\n')[0]!.slice(0, 40)}"): write it as a prompt, \`> …\``,
      )
  }
  // A subtemplate's variant resolves as the subtemplates do: the template's own, then the library.
  for (const t of own)
    for (const p of variantProblems(t, [...own, ...library]))
      problems.push(`${t.kind === 'entry' ? 'entries' : `${t.kind}s`}/${t.id}.md: ${p}`)
  const binder = binderText ? parseBinder(binderText, problems) : null
  const subtemplates = subtemplatesOf(data.subtemplates, problems, 'template.md')
  const defaults = defaultsOf(data.defaults, problems, 'template.md')
  const templates = resolveSubtemplates(
    { subtemplates, defaults, binder, beats: outline.beats, ask },
    own,
    library,
    problems,
  )
  // The library's templates it takes are checked as its own are: a plugin's beside it as much as
  // the template's folder (docs/templates/README.md, “No text”).
  for (const t of templates) {
    if (own.includes(t) || !('body' in t)) continue
    const text = textParagraphs(t.body, { script })[0]
    if (text)
      problems.push(
        `${t.kind === 'entry' ? 'entries' : `${t.kind}s`}/${t.id}.md: holds text, not prompts ("${text.split('\n')[0]!.slice(0, 40)}"): write it as a prompt, \`> …\``,
      )
  }
  // A kind its entry templates and defaults name is Shiro's or one it brings, so that a book made
  // from it has every kind they need.
  const kinds = templateKinds(files, language, problems)
  const brought = (k: string) => k in KIND_FOLDERS || kinds.some((x) => x.id === k)
  for (const x of templates)
    if (x.kind === 'entry' && !brought(x.entryKind))
      problems.push(
        `entries/${x.id}.md: "kind: ${x.entryKind}" is none of Shiro's kinds, and not in kinds/`,
      )
  for (const [where, d] of [
    ['template.md', defaults] as const,
    ...ask.flatMap((q) =>
      q.choices.map(
        (c) =>
          [q.type === 'tropes' ? `tropes/${c.id}` : `ask ${q.id}.${c.id}`, c.defaults] as const,
      ),
    ),
  ])
    for (const k of Object.keys(d?.entry ?? {}))
      if (!brought(k))
        problems.push(
          `${where}: "${k}" in \`defaults\` entry is none of Shiro's kinds, and not in kinds/`,
        )

  declareSlots(binder, ask)
  // Every string the binder, the outline and the answers supply is checked for variables, as a
  // scene template's text is (docs/templates/README.md, “Variables”).
  for (const [where, text] of bookStrings(binder, outline, ask)) {
    const found = variableProblems(text, 'book')
    for (const p of found) problems.push(`${where}: ${p}`)
    if (found.length) continue
    // What a new scene, chapter or note reads ({{pov}}, {{title}}, {{chapter}}, {{synopsis}}) has
    // nothing to read in the binder: only the cast, the book's title, its author and the date.
    for (const [, name] of text.matchAll(TEMPLATE_VARIABLE))
      if (!/^cast\./.test(name!) && !['book.title', 'author', 'date'].includes(name!)) {
        const problem = `${where}: {{${name}}} is filled in a new item only; here use {{cast.<slot>}}, {{book.title}}, {{author}} or {{date}}`
        if (!problems.includes(problem)) problems.push(problem)
      }
  }

  return {
    template: {
      id,
      kind: 'book',
      name,
      description: str(data.description),
      version,
      language,
      category: category && category.length <= CATEGORY_LENGTH ? category : null,
      icon,
      genre: book.genre,
      fiction,
      shape,
      format,
      audience,
      type: typeOf(book),
      structure: str(data.structure) || genre?.structure || null,
      sceneStructure: str(data.scene_structure) || genre?.sceneStructure || null,
      target:
        target !== null && Number.isInteger(target) && target > 0
          ? target
          : (genre?.target ?? null),
      start: TEMPLATE_STARTS.includes(start as TemplateStart)
        ? (start as TemplateStart)
        : 'structure',
      ask,
      steps,
      ...outline,
      extensions: extensions?.length ? extensions : genre ? [...genre.extensions] : null,
      binder,
      labels,
      statuses,
      keywords,
      names,
      goals,
      ...(processId ? { process: processId } : {}),
      compile: compile.presets,
      editions: compile.editions,
      styles,
      subtemplates,
      defaults,
      kinds,
      templates,
      files,
    },
    problems,
  }
}

/**
 * An entry template's `relation`: its label and question, and the prompts that name the one
 * chosen, where `{{to}}` is that name and the template's other variables are as in its prompts.
 */
function entryRelation(
  v: unknown,
  problems: string[],
  declared: ReadonlySet<string>,
): EntryRelation | null {
  if (v === undefined) return null
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    problems.push("`relation` needs a `label`, the map's, and `ask`, the question")
    return null
  }
  const o = v as Record<string, unknown>
  const label = str(o.label)
  const ask = str(o.ask)
  if (!label || !ask) {
    problems.push("`relation` needs a `label`, the map's, and `ask`, the question")
    return null
  }
  const prompts: Record<string, string> = {}
  if (o.prompts !== undefined) {
    if (!o.prompts || typeof o.prompts !== 'object' || Array.isArray(o.prompts))
      problems.push('`relation.prompts` maps a field to its prompt once the relation is answered')
    else
      for (const [k, x] of Object.entries(o.prompts as Record<string, unknown>))
        if (/^[a-z][a-z0-9_]*$/.test(k) && str(x)) prompts[k] = str(x)
        else problems.push(`relation.prompts: "${k}" maps a field to its prompt`)
  }
  for (const p of variableProblems(
    Object.values(prompts)
      .join('\n')
      .replace(/\{\{\s*to\s*\}\}/g, ''),
    'entry',
    declared,
  ))
    problems.push(`relation.prompts: ${p}`)
  return { label, ask, both: o.both === true, prompts }
}
