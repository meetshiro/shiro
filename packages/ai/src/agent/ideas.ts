import {
  CHAPTER_WORDS_DEFAULT,
  fieldKey,
  fieldsOf,
  RESERVED_KEYS,
  plotlinesFor,
  RATING_MAX,
  readPublish,
  vaultLabels,
  RELATION_TYPES,
  sceneInfo,
  bookNames,
  structureBeatsOf,
  type Entry,
  type RelationType,
  withoutChapterNumbers,
} from '@shiro/core'
import { isHidden, textOf, visibleEntries, type Book } from './book'
import type { ModelHandle } from './harness'
import { fitSkills, type Skill } from './skills'
import { answerText, bookBrief, propose } from './propose'
import { partialJsonObjects, stripFence, structuredCall } from './structured'
import { writtenIn } from './spelling'

/**
 * The book-level proposals behind Shiro's buttons (docs/ai, "Proposals"): titles, chapter names, a
 * synopsis and query letter, an outline from a premise, relationships, and the art for a cover.
 * Each comes back to the app to show; the writer picks what to use.
 */

const lang = (b: Book) => writtenIn(b.vault.project)
const NEVER_INVENT = 'Use only what the material says. Never invent names, places or events.'

// ------------------------------------------------------------------------------- Titles

export interface TitleIdea {
  title: string
  subtitle: string
}

export const BOOK_TITLE_MAX = 80
export const SUBTITLE_MAX = 140

export async function suggestTitles(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<TitleIdea[] | null> {
  return propose(
    m,
    {
      name: 'titles',
      role: 'You are a publisher naming a novelist’s book.',
      prompt: [
        bookBrief(b, 'midpoint'),
        `Suggest eight titles for this book in ${lang(b)}, each with a subtitle that fits the genre's habits on the shelf (leave the subtitle empty where the genre rarely has one). Make them different from each other: short and long, concrete and figurative, a phrase from the story. None may repeat the current title. ${NEVER_INVENT}`,
      ].join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          titles: {
            type: 'array',
            items: {
              type: 'object',
              properties: { title: { type: 'string' }, subtitle: { type: 'string' } },
              required: ['title', 'subtitle'],
              additionalProperties: false,
            },
          },
        },
        required: ['titles'],
        additionalProperties: false,
      },
      read: (v) => readTitles(v, b.vault.project.title),
      maxTokens: 900,
    },
    signal,
  )
}

export function readTitles(v: unknown, current = ''): TitleIdea[] | null {
  const list = (v as { titles?: unknown })?.titles
  if (!Array.isArray(list)) return null
  const seen = new Set([current.trim().toLowerCase()])
  const out: TitleIdea[] = []
  for (const x of list) {
    const o = (x ?? {}) as Record<string, unknown>
    const title = answerText(o.title, { max: BOOK_TITLE_MAX })
    if (!title || seen.has(title.toLowerCase())) continue
    seen.add(title.toLowerCase())
    out.push({ title, subtitle: answerText(o.subtitle, { max: SUBTITLE_MAX }) })
  }
  return out.length ? out.slice(0, 8) : null
}

// ------------------------------------------------------------------------ Chapter names

export const CHAPTER_NAME_MAX = 60

/** Names for one chapter, from its scenes: five to choose from. */
export async function suggestChapterNames(
  m: ModelHandle,
  b: Book,
  chapterId: string,
  signal?: AbortSignal,
): Promise<string[] | null> {
  const v = b.vault
  const chapter = v.node(chapterId)
  if (!chapter) return null
  const scenes = v.scenes().filter((s) => v.chapterOf(s.id)?.id === chapterId && !isHidden(b, s.id))
  if (!scenes.length) return null
  // Its scenes as Shiro may read them: the synopsis, else the opening of the text.
  const body = scenes
    .map((s) => {
      const syn = sceneInfo(s).synopsis.trim()
      const t = syn || textOf(b, s.id).split(/\s+/).slice(0, 350).join(' ')
      return `- ${s.title}: ${t}`
    })
    .join('\n')
    .slice(0, 12000)
  const others = [...v.chapterNumbers().keys()]
    .filter((c) => c.id !== chapterId)
    .map((c) => c.title)
    .slice(0, 60)
  return propose(
    m,
    {
      name: 'chapter_names',
      role: 'You are an editor naming the chapters of a novel.',
      prompt: [
        `Book: ${v.project.title}`,
        others.length ? `Its other chapters are called: ${others.join(' · ')}` : '',
        `The chapter to name, "${chapter.title}", holds these scenes:\n${body}`,
        `Suggest five names for this chapter in ${lang(b)}, in the manner of the book's other chapter names when they have one (not "Chapter 12"). Two to six words each, no spoilers beyond this chapter, no numbering.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: { names: { type: 'array', items: { type: 'string' } } },
        required: ['names'],
        additionalProperties: false,
      },
      read: (x) => readNames(x, chapter.title),
      maxTokens: 400,
    },
    signal,
  )
}

export function readNames(v: unknown, current = ''): string[] | null {
  const list = (v as { names?: unknown })?.names
  if (!Array.isArray(list)) return null
  const names = [
    ...new Set(
      list
        .map((n) => answerText(n, { max: CHAPTER_NAME_MAX }))
        .filter((n) => n && n.toLowerCase() !== current.trim().toLowerCase()),
    ),
  ]
  return names.length ? names.slice(0, 5) : null
}

// ----------------------------------------------------------- Synopsis and query letter

export interface Submission {
  /** One page, the whole story, ending included, in the present tense. */
  synopsis: string
  /** The query letter to an agent, with [brackets] where the writer fills in. */
  letter: string
}

export const SYNOPSIS_MAX = 6000
export const LETTER_MAX = 4000

export async function draftSubmission(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<Submission | null> {
  return propose(
    m,
    {
      name: 'submission',
      role: 'You help a novelist submit a finished book to literary agents.',
      prompt: [
        bookBrief(b, 'end'),
        `Write in ${lang(b)}.`,
        'synopsis: a one-page synopsis (400 to 700 words) of the whole story, the ending included, in the third person and the present tense. Name only the characters who drive the plot, give their arc, and follow the main turns in order. No teaser questions: agents want to know what happens.',
        'letter: a query letter to an agent (250 to 400 words). Open with the hook, then two short paragraphs on the protagonist, what they want, what stands in the way and what is at stake, without the ending. Then one line with the title, the genre and the word count, a line comparing it to two recent books written as [Comparable title 1] and [Comparable title 2], and a short bio written as [About you]. Start with "Dear [Agent name],". Do not sign it.',
        NEVER_INVENT,
      ].join('\n\n'),
      schema: {
        type: 'object',
        properties: { synopsis: { type: 'string' }, letter: { type: 'string' } },
        required: ['synopsis', 'letter'],
        additionalProperties: false,
      },
      read: readSubmission,
      maxTokens: 3000,
      temperature: 0.5,
    },
    signal,
  )
}

export function readSubmission(v: unknown): Submission | null {
  const o = (v ?? {}) as Record<string, unknown>
  const synopsis = answerText(o.synopsis, { lines: true }).slice(0, SYNOPSIS_MAX)
  const letter = answerText(o.letter, { lines: true }).slice(0, LETTER_MAX)
  return synopsis.split(/\s+/).length >= 80 ? { synopsis, letter } : null
}

// --------------------------------------------------------------------- Outline

export interface OutlineScene {
  title: string
  synopsis: string
  /** The book structure's beat this scene carries, by name. */
  beat?: string
  /** The template's beat card this scene is, by id. */
  card?: string
  /** The section template this section is built on, by id (outside fiction). */
  template?: string
  /** Its point of view character, by name: the turn it is in, or one of the book's cast. */
  pov?: string
  /** Its label, one of the book's, by name. */
  label?: string
  /** Who is in it besides the point of view character, by name, from the book's cast. */
  cast?: string[]
  /** Where it happens, a place's short name. */
  place?: string
  /** The plotline it advances, one of the book's, by name. */
  plotline?: string
  /** The book's properties Shiro gave it (a rating's 1 to 10, a list's choice), by key. */
  props?: Record<string, number | string | boolean>
}

export interface OutlineIdea {
  /**
   * The chapters in order. A chapter with `part` is in that part, with the chapters around it
   * that name the same one; a part's name is never in a chapter's title. The first may have an
   * empty title: its scenes go in the book outside any chapter, as a short story's do
   * (`isLoose`).
   */
  chapters: { title: string; part?: string; scenes: OutlineScene[] }[]
  /**
   * Properties Shiro proposes for a book that has none of its own (docs/start-with-ai, "The
   * outline"): at most two ratings, each scene's value in its `props`. The writer keeps or removes
   * them.
   */
  fields?: OutlineField[]
}

/** How long an outline the writer asked for: about this many chapters. */
export type OutlineLength = 'short' | 'medium' | 'long'
export const OUTLINE_CHAPTERS: Record<OutlineLength, number> = { short: 8, medium: 15, long: 24 }

/** A card of a template's outline, as the outline call reads it (docs/templates, "Beat cards"). */
export interface OutlineCard {
  id: string
  name: string
  /** Where it falls, as a share of the book. */
  at: number
  /** The structure beat it guides, by name. */
  beat?: string
  /** What the scene must do. */
  text?: string
}

/**
 * What the outline is built on (docs/start-with-ai, "The outline"): the writer's own plan, used as
 * given; a template's beat cards, one scene each; or the chapters `beatOutline` lays out on the
 * book's structure, with the beats each opens.
 */
export type OutlineScaffold =
  | { kind: 'writer'; outline: OutlineIdea }
  | { kind: 'cards'; cards: OutlineCard[] }
  | { kind: 'structure'; chapters: { part?: string; beats: string[] }[] }

/** Lines of an outline as the model reads it back: chapters numbered, scenes under them. */
export function outlineText(o: OutlineIdea): string {
  const loose = isLoose(o.chapters[0]) ? 1 : 0
  return o.chapters
    .map(
      (c, i) =>
        `${c.part && c.part !== o.chapters[i - 1]?.part ? `Part: ${c.part}\n` : ''}${isLoose(c) ? '(no chapter, empty title)' : `${i + 1 - loose}. ${c.title}`}${c.part ? ` (part ${c.part})` : ''}\n${c.scenes
          .map((s) => {
            const tags = [
              s.beat && `beat ${s.beat}`,
              s.card && `card ${s.card}`,
              s.template && `template ${s.template}`,
              s.pov && `pov ${s.pov}`,
              s.label && `label ${s.label}`,
              s.cast?.length && `cast ${s.cast.join(' + ')}`,
              s.place && `place ${s.place}`,
              s.plotline && `plotline ${s.plotline}`,
              ...Object.entries(s.props ?? {}).map(([k, v]) => `${k} ${String(v)}`),
            ].filter(Boolean)
            return `   - ${s.title}${tags.length ? ` [${tags.join(', ')}]` : ''}${s.synopsis ? `: ${s.synopsis.replace(/\s+/g, ' ')}` : ''}`
          })
          .join('\n')}`,
    )
    .join('\n')
}

/**
 * Whether an outline's chapter is no chapter at all: an empty title, its scenes in the book outside
 * any chapter (a short story's, an essay's). Only the first chapter may be one.
 */
export const isLoose = (c: { title: string } | undefined): boolean => !!c && !c.title.trim()

/** What the writer chose on the outline's start card (docs/board, "Outline"). */
export interface OutlineOptions {
  /**
   * What the writer settled beyond the brief, one answer a line ("How does it end?: She stays"):
   * With AI's answers, sent under their own heading.
   */
  settled?: string
  /** About how many chapters; read only when `words` is not given. */
  length?: OutlineLength
  /** About how long the book is, in words: the chapters follow from it. */
  words?: number
  /** A chapter's words: the genre's `chapterWords`, else `CHAPTER_WORDS_DEFAULT`. */
  chapterWords?: number
  /** How many chapters, as the writer set them: before `words` and `chapterWords`. */
  chapters?: number
  /** How the book should feel, in the writer's words or the card's ("tense", "quiet"). */
  feel?: string[]
  /** Chapters grouped in parts (true), chapters only (false), or as the writer said (unset). */
  parts?: boolean
  scaffold?: OutlineScaffold
  /** Section templates a section can be built on, outside fiction. */
  templates?: { id: string; name: string }[]
  /**
   * The points of view that take turns, by name, in the order they turn (a dual-POV romance's two
   * leads): every scene gets one, as a book made from the template without Shiro has.
   */
  povs?: string[]
  /**
   * May propose up to two properties of its own (ratings), for a book with none: With AI's outline.
   */
  invent?: boolean
  /**
   * The writer's skills for the book (docs/start-with-ai, "The outline"): how they plan, what
   * their genre wants. The outline follows them; voices are the draft's.
   */
  skills?: Skill[]
}

/**
 * What an outline waiting may hold, wherever it comes from: the outline call, Shiro's outline tools
 * and the writer's own sheet (With AI's outline) share these, so a change by comment never drops
 * what the writer may ask for or add.
 */
export const OUTLINE_MAX_CHAPTERS = 60
/** The scenes one chapter of an outline waiting may hold. */
export const OUTLINE_MAX_SCENES = 30

/** About how many chapters an outline of these options has; null when nothing says. */
export function outlineChapters(o: OutlineOptions): number | null {
  if (o.chapters && o.chapters > 0)
    return Math.min(OUTLINE_MAX_CHAPTERS, Math.max(1, Math.round(o.chapters)))
  if (o.words && o.words > 0) {
    const per = Math.max(500, o.chapterWords ?? CHAPTER_WORDS_DEFAULT)
    return Math.min(OUTLINE_MAX_CHAPTERS, Math.max(1, Math.round(o.words / per)))
  }
  return o.length ? OUTLINE_CHAPTERS[o.length] : null
}

/** A chapter's length in words, rounded to a figure a writer would say (2,500, not 2,463). */
export const chapterLength = (w: number): string =>
  (Math.round(w / (w >= 2000 ? 500 : 100)) * (w >= 2000 ? 500 : 100)).toLocaleString('en')

/**
 * How Shiro outlines, for the outline call and for the chat's outline tool alike: the same rules
 * whichever model writes it.
 */
export function outlineRules(
  language: string,
  o: OutlineOptions = {},
  unit: 'scene' | 'section' = 'scene',
): string {
  const n = outlineChapters(o)
  // The writer's count is kept as it is; the length is how long each chapter runs.
  const each = n && o.words && o.words > 0 ? chapterLength(o.words / n) : ''
  const size =
    n === 1
      ? 'one chapter'
      : n
        ? `${o.chapters ? `exactly ${n}` : `about ${n}`} chapters${each ? ` of about ${each} words each, the book about ${o.words!.toLocaleString('en')} words in all` : ''}`
        : 'between 8 and 24 chapters'
  const feel = o.feel?.length ? ` It should feel ${o.feel.join(', ')}.` : ''
  // A piece one chapter long may need no chapter at all: a short story, an essay.
  const none =
    n === 1
      ? ` A piece this short often has no chapters (a short story, an essay): then give one chapter with an empty title and its ${unit}s in it, and they go in the book without a chapter. Give it a title only when the writer wants it in chapters.`
      : ''
  return `Suggest an outline in ${language}: ${size}, each with a short title of its own and one to four ${unit}s.${none} ${NUMBER_RULE} Give each ${unit} a short title and a synopsis of one or two sentences: ${unit === 'section' ? 'what it explains or argues, and what the reader comes away with' : 'who, what they want, what changes'}. ${partRule(o.parts)} Build it on what the writer said and keep their names; invent only what a first outline needs.${feel}`
}

/**
 * Shiro numbers chapters itself (the Board, the Whole book, the export, and the outline as the
 * writer shapes it), so a chapter's title is its own name, never "Chapter 3" or "3.".
 */
export const NUMBER_RULE =
  'A chapter’s title is its own name, with no number and no "Chapter 3:" before it: Shiro numbers the chapters itself.'

/** What the scaffold asks of the outline, in the prompt's words; empty without one. */
export function scaffoldRule(s: OutlineScaffold | undefined, unit: 'scene' | 'section'): string {
  if (!s) return ''
  if (s.kind === 'writer')
    return `The writer already planned these chapters. Keep every chapter and ${unit} they planned, in their order and with their titles; write only the synopses they left empty, and add ${unit}s only where a chapter has none:\n${outlineText(s.outline)}`
  if (s.kind === 'cards')
    return `Build the outline on these beat cards, in this order: one ${unit} for each card, two ${unit}s to a chapter as a rule, and give each ${unit} the id of its card in card and the card's beat in beat. Give each ${unit} a title of its own for this story, not the card's name. Add a ${unit} with an empty card only where the story needs one between two cards.\n${s.cards
      .map(
        (c) =>
          `- ${c.id} (${Math.round(c.at)}%${c.beat ? `, beat ${c.beat}` : ''}): ${c.name}${c.text ? `. ${c.text}` : ''}`,
      )
      .join('\n')}`
  return `Lay the outline on these ${s.chapters.length} chapters, in order. Where a chapter opens a beat, its first ${unit} carries that beat: give its name in beat. Leave beat empty everywhere else; each beat is carried once.\n${s.chapters
    .map(
      (c, i) =>
        `${i + 1}.${c.part ? ` (${c.part})` : ''}${c.beats.length ? ` opens: ${c.beats.join(', ')}` : ''}`,
    )
    .join('\n')}`
}

/** How the points of view take turns, in the prompt's words; empty with fewer than two. */
export function povRule(povs: string[] | undefined, unit: 'scene' | 'section'): string {
  if (!povs || povs.length < 2) return ''
  return `The book's point of view takes turns between ${povs.join(' and ')}, by chapter, in that order, as a rule: give each ${unit} its point of view character in pov, the same for the ${unit}s of a chapter unless the story needs another. A card that names whose it is keeps that point of view.`
}

/** How an outline uses parts, for the outline call and the chat's outline tool alike. */
export function partRule(parts?: boolean): string {
  if (parts === false) return 'Chapters only, with no parts: leave part empty.'
  const how =
    'give each chapter the name of its part in part, the same for every chapter of that part, and keep the part out of the chapter’s title (title "A tractor for the mind", part "Part I: Demystifying the machine", never title "Part I: Demystifying the machine")'
  return parts
    ? `Group the chapters into two to six parts: ${how}.`
    : `Use parts only when the writer asked for them or the book already has them: then ${how}. Otherwise leave part empty.`
}

/** A property of the book's an outline fills on each scene: a rating, number, choice or yes/no. */
export interface OutlineField {
  key: string
  name: string
  type: 'rating' | 'number' | 'list' | 'checkbox'
  options?: string[]
  help?: string
}

/**
 * The values a scene's beat, card, template, point of view, label, cast, plotline and properties
 * may take; a list left out is not asked for.
 */
export interface OutlineKnown {
  beats?: string[]
  cards?: string[]
  templates?: string[]
  /** The points of view that take turns, in order. */
  povs?: string[]
  /** The book's cast, by name: a scene's point of view (without turns) and who is in it. */
  people?: string[]
  labels?: string[]
  /** The book's plotlines, when it has more than one. */
  plotlines?: string[]
  /** The places the book's Notebook has, for the outline to use first; any other may be named. */
  places?: string[]
  /** Whether a scene says where it happens: fiction's scenes do. */
  where?: boolean
  fields?: OutlineField[]
  /** May propose up to two ratings of its own, the book having no properties. */
  invent?: boolean
}

/** Property types an outline fills, and the most it fills: the rest are the writer's. */
const OUTLINE_FIELD_TYPES = new Set(['rating', 'number', 'list', 'checkbox'])
const OUTLINE_FIELDS_MAX = 6
/** A key a structured output takes as a property name. */
const SCHEMA_KEY = /^[A-Za-z0-9_.-]{1,64}$/

/** The book's scene properties an outline fills: none Shiro's analysis fills, none it cannot name. */
export function outlineFields(b: Book): OutlineField[] {
  return fieldsOf(b.vault)
    .filter(
      (f) =>
        OUTLINE_FIELD_TYPES.has(f.type) &&
        !f.filledBy &&
        f.store !== 'ledger' &&
        SCHEMA_KEY.test(f.key) &&
        (f.type !== 'list' || !!f.options?.length),
    )
    .slice(0, OUTLINE_FIELDS_MAX)
    .map((f) => ({
      key: f.key,
      name: f.name,
      type: f.type as OutlineField['type'],
      ...(f.type === 'list' ? { options: f.options } : {}),
      ...(f.help?.trim() ? { help: f.help.trim() } : {}),
    }))
}

/**
 * What an outline of this book may name: its structure's beats, the scaffold's cards, the
 * templates, the points of view, and the book's cast, labels, plotlines, places and properties.
 */
export function outlineKnown(b: Book, o: OutlineOptions = {}): OutlineKnown {
  // A beat belongs to one scene: those the book's scenes carry already are not offered again.
  const carried = new Set(b.vault.scenes().flatMap((s) => structureBeatsOf(s)))
  const beats = b.structures?.book?.beats.map((x) => x.name).filter((x) => !carried.has(x)) ?? []
  const cards = o.scaffold?.kind === 'cards' ? o.scaffold.cards.map((c) => c.id) : []
  const templates = o.templates?.map((t) => t.id) ?? []
  const povs = o.povs && o.povs.length > 1 ? o.povs : []
  const fiction = sectionsOrScenes(b) === 'scene'
  const entries = fiction ? visibleEntries(b) : []
  // The book's cast, else the Notebook's characters: who a scene's point of view and cast are.
  const castNames = b.cast.map((c) => c.entry.trim()).filter(Boolean)
  const people = [
    ...new Set(
      castNames.length
        ? castNames
        : entries.filter((e) => e.kind === 'character').map((e) => e.name),
    ),
  ].slice(0, 40)
  const places = [...new Set(entries.filter((e) => e.kind === 'place').map((e) => e.name))].slice(
    0,
    40,
  )
  const labels = vaultLabels(b.vault).map((l) => l.name)
  const lines = fiction ? plotlinesFor(b.vault.project).map((p) => p.name) : []
  const fields = outlineFields(b)
  return {
    ...(beats.length ? { beats } : {}),
    ...(cards.length ? { cards } : {}),
    ...(templates.length ? { templates } : {}),
    ...(povs.length ? { povs } : {}),
    ...(people.length ? { people } : {}),
    ...(labels.length ? { labels } : {}),
    ...(lines.length > 1 ? { plotlines: lines } : {}),
    ...(places.length ? { places } : {}),
    ...(fiction ? { where: true } : {}),
    ...(fields.length ? { fields } : {}),
    // Never on a book with properties of its own.
    ...(o.invent && !fields.length ? { invent: true } : {}),
  }
}

/** Who a scene's point of view may be: the turns, else the book's cast. */
const povChoices = (k: OutlineKnown) => (k.povs?.length ? k.povs : (k.people ?? []))

/** A property as the outline's schema asks for it. */
function fieldSchema(f: OutlineField): Record<string, unknown> {
  if (f.type === 'checkbox') return { type: 'boolean' }
  if (f.type === 'list') return { type: 'string', enum: ['', ...(f.options ?? [])] }
  return { type: f.type === 'rating' ? 'integer' : 'number' }
}

/** The outline's schema, with what a scene may carry as the book allows it. */
export function outlineSchema(k: OutlineKnown = {}): Record<string, unknown> {
  const extra: Record<string, unknown> = {}
  if (k.beats?.length) extra.beat = { type: 'string', enum: ['', ...k.beats] }
  if (k.cards?.length) extra.card = { type: 'string', enum: ['', ...k.cards] }
  if (k.templates?.length) extra.template = { type: 'string', enum: ['', ...k.templates] }
  const pov = povChoices(k)
  if (pov.length) extra.pov = { type: 'string', enum: ['', ...pov] }
  if (k.people?.length) extra.cast = { type: 'array', items: { type: 'string', enum: k.people } }
  if (k.labels?.length) extra.label = { type: 'string', enum: ['', ...k.labels] }
  if (k.where) extra.place = { type: 'string' }
  if (k.plotlines?.length) extra.plotline = { type: 'string', enum: ['', ...k.plotlines] }
  if (k.fields?.length)
    extra.props = {
      type: 'object',
      properties: Object.fromEntries(k.fields.map((f) => [f.key, fieldSchema(f)])),
      required: k.fields.map((f) => f.key),
      additionalProperties: false,
    }
  if (k.invent) extra.own = { type: 'array', items: { type: 'integer' } }
  // Shiro's own properties come first, so each scene's values follow what they measure.
  const own: Record<string, unknown> = k.invent
    ? {
        fields: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, help: { type: 'string' } },
            required: ['name', 'help'],
            additionalProperties: false,
          },
        },
      }
    : {}
  return {
    type: 'object',
    properties: {
      ...own,
      chapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            // Strict schemas want every property: an empty part is a chapter outside parts.
            part: { type: 'string' },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: { title: { type: 'string' }, synopsis: { type: 'string' }, ...extra },
                required: ['title', 'synopsis', ...Object.keys(extra)],
                additionalProperties: false,
              },
            },
          },
          required: ['title', 'part', 'scenes'],
          additionalProperties: false,
        },
      },
    },
    required: [...Object.keys(own), 'chapters'],
    additionalProperties: false,
  }
}

/** A property's line in the prompt: its name, what it takes, and what it is for. */
function fieldLine(f: OutlineField): string {
  const takes =
    f.type === 'rating'
      ? `1 to ${RATING_MAX}, 0 when it does not apply`
      : f.type === 'number'
        ? 'a number, 0 when it does not apply'
        : f.type === 'checkbox'
          ? 'true or false'
          : `one of ${f.options!.join(', ')}, or empty`
  return `- ${f.key} (${f.name}): ${takes}${f.help ? `. ${f.help}` : ''}`
}

/**
 * What a scene carries besides its title and synopsis, in the prompt's words (docs/start-with-ai,
 * "The outline"): its label, point of view, cast, place, plotline and the book's properties, as a
 * book the writer made by hand would have them. Empty when the book has none of them.
 */
export function fieldsRule(k: OutlineKnown, unit: 'scene' | 'section'): string {
  const out: string[] = []
  if (k.labels?.length)
    out.push(
      `In label, the label that fits the ${unit} best, from the book's own: ${k.labels.join(', ')}. Leave it empty when none fits; a label is worth something only when it tells ${unit}s apart.`,
    )
  if (k.people?.length && !k.povs?.length)
    out.push(
      `In pov, whose point of view the scene is told from, from the cast: ${k.people.join(', ')}. Keep it steady: change it only where the story needs another character's eyes.`,
    )
  if (k.people?.length)
    out.push(
      'In cast, the other characters of the cast who are in the scene, by name; none who are only mentioned.',
    )
  if (k.where)
    out.push(
      `In place, where the scene happens, in a few words, the same name each time the story comes back there${k.places?.length ? `; the book's places first: ${k.places.join(', ')}` : ''}.`,
    )
  if (k.plotlines?.length)
    out.push(
      `In plotline, the plotline the scene moves forward most, from the book's: ${k.plotlines.join(', ')}.`,
    )
  if (k.fields?.length)
    out.push(
      `In props, the book's own properties for each ${unit}, read from what the ${unit} does:\n${k.fields.map(fieldLine).join('\n')}`,
    )
  if (k.invent)
    out.push(
      `The book has no properties of its own yet. If following one or two things on every ${unit} would help the writer see the shape of this book, name them in fields, at most two, each a rating from 1 to ${RATING_MAX}. Draw each from this book alone: something its own ${unit === 'section' ? 'subject, method or promise to the reader' : 'story, cast or stakes'} rises and falls on, named in the book's own words, never a measure any book of its kind would share. Give each a short name in the book's language and a sentence on what 1 and ${RATING_MAX} mean. Give each ${unit} its values in own, in the same order (0 when it does not apply). Leave fields and own empty when nothing is worth following; never a property the labels or the synopsis already say.`,
    )
  return out.join('\n')
}

const OUTLINE_SCHEMA = outlineSchema()

/**
 * The most an outline's answer is asked to hold in one call, in tokens: a longer one is asked part
 * by part, `OUTLINE_PART_CHAPTERS` chapters at most a call. One answer of 24,000 tokens was cut off
 * by the model's own limit, asked again and cut again, and the whole outline was lost.
 */
const OUTLINE_CALL_TOKENS = 12000
/** A part's answer, in tokens, at most. */
const OUTLINE_PART_TOKENS = 8000
/** A part's chapters, at most: a few a call, each call given the plan and the chapters so far. */
const OUTLINE_PART_CHAPTERS = 12

/**
 * An outline as `suggestOutline` gives it: when fewer chapters came than were asked (a part failed,
 * the writer stopped it, or the parts ran out before the end), how many were asked and why the
 * rest did not come. Its chapters are kept, and the rest is asked from the next one (`rest`).
 */
export interface OutlineReply extends OutlineIdea {
  /** Fewer chapters came than were asked: the chapters the whole outline was asked for. */
  asked?: number
  /** The writer stopped it before the rest came. */
  stopped?: boolean
  /** What the part that failed threw: a credit stop, the network, the provider. */
  error?: unknown
}

/**
 * A first outline from what the writer says the book is about. With a scaffold it is built on the
 * writer's plan, a template's cards or the structure's beats (docs/start-with-ai, "The outline").
 *
 * It is sized on the chapters it will hold: the writer's plan's, when they gave one, else the
 * length's, raised to the structure's chapters when it has more beats than that. One that fits is
 * asked in one call; a longer one part by part, each call given the plan and the chapters so far,
 * `signal` heard between them and `onProgress` told the chapters written of those asked. An answer
 * cut off keeps its whole chapters and the rest is asked after them, never the whole outline
 * thrown away. A part that fails or is stopped keeps the chapters before it too, said with
 * `asked`; `rest` (those chapters, and the ratings proposed with them) asks from the next one.
 */
export async function suggestOutline(
  m: ModelHandle,
  b: Book,
  premise: string,
  signal?: AbortSignal,
  opts: OutlineOptions = {},
  onProgress?: (done: number, total: number) => void,
  rest?: OutlineIdea,
): Promise<OutlineReply | null> {
  const p = premise.trim()
  if (!p && opts.scaffold?.kind !== 'writer') return null
  const structure = b.structures?.book
  const unit = sectionsOrScenes(b)
  const known = outlineKnown(b, opts)
  // The writer's plan is kept whole: its chapters are the count, whatever the length makes it.
  const plan = opts.scaffold?.kind === 'writer' ? opts.scaffold.outline.chapters : null
  // The structure's chapters, laid on the same count, or more when it has more beats than that:
  // the count rises to them, so no beat is left after the last chapter asked.
  const laid = opts.scaffold?.kind === 'structure' ? opts.scaffold.chapters.length : 0
  const counted = outlineChapters(opts)
  const n =
    plan?.length || Math.min(OUTLINE_MAX_CHAPTERS, Math.max(laid, counted ?? (laid ? 0 : 24)))
  const templates = opts.templates?.length
    ? `Build each section on one of these section templates where one fits, giving its id in template, else leave template empty:\n${opts.templates.map((t) => `- ${t.id}: ${t.name}`).join('\n')}`
    : ''
  const base = [
    bookBrief(b, 'end'),
    p ? `What the book is about, in the writer's words:\n${p.slice(0, 4000)}` : '',
    opts.settled?.trim() ? `What the writer settled:\n${opts.settled.trim().slice(0, 4000)}` : '',
    structure ? `The book follows this structure: ${structure.name}.` : '',
    scaffoldRule(opts.scaffold, unit),
    povRule(known.povs, unit),
    fieldsRule(known, unit),
    outlineSkills(opts.skills),
    templates,
    outlineRules(
      lang(b),
      {
        ...opts,
        ...(plan?.length
          ? { chapters: plan.length }
          : laid > (counted ?? 0)
            ? { chapters: n }
            : {}),
        parts: opts.parts ?? (bookHasParts(b) || undefined),
      },
      unit,
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
  // About 300 tokens a chapter of two scenes with their synopses, and the JSON around them; about
  // 50 more for a scene's label, cast, place and properties; more for a planned chapter of more.
  const sizes = Array.from({ length: n }, (_, i) =>
    Math.round(((320 + extraTokens(known)) * Math.max(2, plan?.[i]?.scenes.length ?? 2)) / 2),
  )
  const total = sizes.reduce((x, y) => x + y, 0)
  const calls =
    total <= OUTLINE_CALL_TOKENS
      ? 1
      : Math.max(Math.ceil(n / OUTLINE_PART_CHAPTERS), Math.ceil(total / OUTLINE_PART_TOKENS))
  const size = Math.ceil(n / calls)
  // The scenes outside chapters, when the plan opens with them, are not numbered.
  const loose = plan && isLoose(plan[0]) ? 1 : 0

  const got: OutlineIdea['chapters'] = [...(rest?.chapters ?? [])]
  let fields: OutlineField[] = rest?.fields ?? []
  let k: OutlineKnown = fields.length
    ? { ...known, invent: false, fields: [...(known.fields ?? []), ...fields] }
    : known
  const name = (t: string) => t.trim().toLowerCase()
  /**
   * Where the next part starts: after the chapters so far, and with the writer's plan after the
   * last planned chapter that came, by its title, so one dropped (no scene in it) does not shift
   * the next part onto the plan's wrong chapters.
   */
  const reached = () => {
    if (!plan) return got.length
    const at = Math.max(
      0,
      ...got.map((c) =>
        name(c.title) ? plan.findIndex((x) => name(x.title) === name(c.title)) + 1 : 0,
      ),
    )
    return at || got.length
  }
  let stopped = false
  let error: unknown
  /** Asked chapter by chapter (in parts, or to a plan's end): fewer than asked is said. */
  let counts = !!plan || !!rest
  for (let call = 0; reached() < n && call < calls + 3; call++) {
    if (signal?.aborted) {
      stopped = true
      break
    }
    // A beat or a card is carried once in the whole outline.
    const used = got.flatMap((c) => c.scenes)
    const beats = k.beats?.filter((x) => !used.some((s) => s.beat === x))
    const cards = k.cards?.filter((x) => !used.some((s) => s.card === x))
    k = { ...k, ...(beats ? { beats } : {}), ...(cards ? { cards } : {}) }
    const from = reached()
    const whole = call === 0 && calls === 1 && !got.length
    const to = whole ? n : Math.min(n, from + size)
    if (!whole) counts = true
    const ask = whole ? '' : partAsk(got, from, to, n, loose, !!plan, unit)
    let r: Awaited<ReturnType<typeof outlineCall>>
    try {
      r = await outlineCall(
        m,
        unit,
        base,
        ask,
        k,
        Math.max(
          6000,
          Math.min(
            24000,
            sizes.slice(from, to).reduce((x, y) => x + y, 0),
          ),
        ),
        signal,
      )
    } catch (e) {
      // Nothing yet: the call failed, as it says. Chapters came before it: they are kept.
      if (!got.length && !signal?.aborted) throw e
      if (signal?.aborted) stopped = true
      else error = e
      break
    }
    if (signal?.aborted) {
      stopped = true
      break
    }
    if (!r) break
    // After the first chapters, an untitled one is no chapter of the book's: it is dropped. A
    // chapter whose title is already there is one given again: dropped too.
    const titles = new Set(got.map((c) => name(c.title)).filter(Boolean))
    const came: OutlineIdea['chapters'] = []
    for (const c of from ? r.outline.chapters.filter((x) => x.title) : r.outline.chapters) {
      if (!whole && came.length >= to - from) break
      const t = name(c.title)
      if (t && titles.has(t)) continue
      if (t) titles.add(t)
      came.push(c)
    }
    if (!came.length) break
    got.push(...came)
    // The ratings Shiro proposed in the first answer are every later part's to fill.
    if (!from && !rest && r.outline.fields?.length) {
      fields = r.outline.fields
      k = { ...k, invent: false, fields: [...(k.fields ?? []), ...fields] }
    }
    if (!whole || r.cut) onProgress?.(got.length, n)
    if (r.cut) counts = true
    // One answer that came whole is the outline, unless the writer's plan has chapters left.
    if (whole && !r.cut && !plan) break
  }
  if (!got.length) return null
  // A rating no scene has a value for is not worth proposing.
  const rated = fields.filter((f) => got.some((c) => c.scenes.some((s) => s.props?.[f.key])))
  const chapters = got.slice(0, OUTLINE_MAX_CHAPTERS)
  // Fewer than asked, by count: said, with the way to ask for the rest. An outline asked whole,
  // "about" so many chapters, is as long as it came.
  const short = chapters.length < n && (counts || stopped || error !== undefined)
  return {
    chapters,
    ...(rated.length ? { fields: rated } : {}),
    ...(short ? { asked: n } : {}),
    ...(short && stopped ? { stopped: true } : {}),
    ...(short && error !== undefined ? { error } : {}),
  }
}

/**
 * What a part of a long outline asks for, after the whole outline's rules: its chapters, with the
 * chapters so far by their titles to carry on from.
 */
function partAsk(
  so: OutlineIdea['chapters'],
  from: number,
  to: number,
  n: number,
  loose: number,
  planned: boolean,
  unit: 'scene' | 'section',
): string {
  const of = `${planned ? '' : 'about '}${n - loose}${planned ? ' in the writer’s plan' : ''}`
  const which = from
    ? `only chapters ${from + 1 - loose} to ${to - loose} of the ${of}, carrying on from where the chapters so far stop${to >= n ? ', and ending the book' : ''}`
    : `only the opening of the outline, up to chapter ${to - loose} of the ${of}`
  const sofar = from
    ? `\nThe chapters so far, already written, by their titles:\n${outlineText({
        chapters: so.map((c) => ({
          ...c,
          scenes: c.scenes.map((s) => ({
            title: s.title,
            synopsis: '',
            ...(s.beat ? { beat: s.beat } : {}),
            ...(s.card ? { card: s.card } : {}),
            ...(s.pov ? { pov: s.pov } : {}),
          })),
        })),
      })}`
    : ''
  return `This outline is long, so it is written in parts, a few chapters at a time.${sofar}\nGive ${which}, each with its ${unit}s. Never give a chapter so far again.`
}

/**
 * One call of the outline: what it holds, and whether its answer was cut off. Of an answer cut off
 * at its token limit, the chapters that came whole are kept (`partialJsonObjects`), not asked
 * again from the start.
 */
async function outlineCall(
  m: ModelHandle,
  unit: 'scene' | 'section',
  base: string,
  ask: string,
  k: OutlineKnown,
  maxTokens: number,
  signal?: AbortSignal,
): Promise<{ outline: OutlineIdea; cut: boolean } | null> {
  let read: OutlineIdea | null = null
  let cut = false
  const { value } = await structuredCall<unknown>(
    m,
    {
      system: [
        {
          text: `${unit === 'section' ? 'You are an editor drafting a first outline with a writer.' : 'You are a story editor drafting a first outline with a novelist.'} Answer with JSON only.`,
        },
      ],
      // What every part of a long outline sends the same (the brief, the plan, the rules) is
      // marked for the cache; the part's own ask comes after it.
      messages: [
        {
          role: 'user',
          content: ask
            ? [
                { type: 'text', text: base, breakpoint: true },
                { type: 'text', text: ask },
              ]
            : [{ type: 'text', text: base }],
        },
      ],
      temperature: 0.8,
      maxTokens,
      effort: 'low',
    },
    { name: 'outline', schema: Object.keys(k).length ? outlineSchema(k) : OUTLINE_SCHEMA },
    (v) => {
      // One chapter is an outline too: a short story, a short guide.
      read = readOutline(v, 1, k)
      return read ? null : 'Nothing usable in that answer. Follow the schema.'
    },
    signal,
    undefined,
    (raw) => {
      // Whole JSON that failed the check has nothing more to give: asked again instead.
      try {
        JSON.parse(stripFence(raw))
        return null
      } catch {
        // Cut off: its whole chapters, read as any answer is.
      }
      const chapters = partialJsonObjects(raw, 'chapters')
      if (!chapters.length) return null
      const fields = k.invent ? partialJsonObjects(raw, 'fields') : []
      read = readOutline({ fields, chapters }, 1, k)
      cut = !!read
      return read
    },
  )
  const out = read as OutlineIdea | null
  return value != null && out ? { outline: out, cut } : null
}

/**
 * The chapter that comes next, after the book's last one (docs/board, "Nudges"): one chapter with
 * its scenes, from the outline so far and what the book is about. Null when there is too little
 * to go on.
 */
export async function suggestNextChapter(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<OutlineIdea | null> {
  const about = (readPublish(b.vault.project).description ?? '').trim()
  if (!b.vault.scenes().length && !about) return null
  const structure = b.structures?.book
  const unit = sectionsOrScenes(b)
  return propose(
    m,
    {
      name: 'next_chapter',
      role:
        unit === 'section'
          ? 'You are an editor helping a writer plan the chapter that comes next.'
          : 'You are a story editor helping a novelist plan the chapter that comes next.',
      prompt: [
        bookBrief(b, 'end'),
        about ? `What the book is about, in the writer's words:\n${about.slice(0, 4000)}` : '',
        structure ? `The book follows this structure: ${structure.name}.` : '',
        `Suggest the one chapter that comes after the last chapter above, in ${lang(b)}: a short title and one to four ${unit}s, each with a short title and a synopsis of one or two sentences: ${unit === 'section' ? 'what it explains or argues, and what the reader comes away with' : 'who, what they want, what changes'}. Carry on from where the outline stops, keep its names and its manner, and invent only what the chapter needs. Leave part empty: the chapter goes after the last one, in its part if it has one. Answer with a list of exactly one chapter.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: OUTLINE_SCHEMA,
      read: (v) => {
        const o = readOutline(v, 1)
        // It follows the book's last chapter, in that chapter's part: never a part of its own,
        // and always a chapter.
        return o && !isLoose(o.chapters[0])
          ? { chapters: o.chapters.slice(0, 1).map(({ part: _p, ...c }) => c) }
          : null
      },
      maxTokens: 1500,
      temperature: 0.8,
    },
    signal,
  )
}

/** The writer's skills, for the outline to follow where they say how to plan. */
export function outlineSkills(skills: Skill[] | undefined): string {
  const own = (skills ?? []).filter((s) => s.kind !== 'voice')
  if (!own.length) return ''
  const { text } = fitSkills(own, true, 1500)
  return text
    ? `The writer's skills for this book. Follow what they say about planning, structure and the genre; the rest is for later:\n${text}`
    : ''
}

/** A chapter's tokens for what its scenes carry besides a title and a synopsis. */
const extraTokens = (k: OutlineKnown) =>
  (k.labels?.length ? 16 : 0) +
  (k.people?.length ? 40 : 0) +
  (k.where ? 24 : 0) +
  (k.plotlines?.length ? 16 : 0) +
  (k.fields?.length ?? 0) * 16 +
  (k.invent ? 24 : 0)

/** What the book's outline holds under its chapters, in the prompt's English. */
const sectionsOrScenes = (b: Book): 'scene' | 'section' =>
  bookNames(b.vault.project, b.vault.series).scene === 'section' ? 'section' : 'scene'

/** Whether the book already holds a part. */
const bookHasParts = (b: Book) => b.vault.manuscript.children.some((c) => b.vault.isPart(c))

/**
 * The usable part of an outline: chapters with a title and scenes, the first one also without a
 * title (`isLoose`); at least `min` of them. A scene's beat, card and template are kept only when
 * `known` lists them, and a beat only once. `sheet` reads it as the writer's sheet holds it (the
 * outline tools): a named chapter with no scene yet, and a scene with a synopsis but no name.
 */
export function readOutline(
  v: unknown,
  min = 2,
  known: OutlineKnown = {},
  sheet = false,
): OutlineIdea | null {
  const list = (v as { chapters?: unknown })?.chapters
  if (!Array.isArray(list)) return null
  const carried = new Set<string>()
  const invented = known.invent ? readInvented((v as { fields?: unknown }).fields, known) : []
  const pick = (x: unknown, of?: string[]) => {
    const s = typeof x === 'string' ? x.trim() : ''
    return s && of?.includes(s) ? s : ''
  }
  const read = list.map((c) => {
    const o = (c ?? {}) as Record<string, unknown>
    const scenes = (Array.isArray(o.scenes) ? o.scenes : [])
      .map((s): OutlineScene => {
        const x = (s ?? {}) as Record<string, unknown>
        let beat = pick(x.beat, known.beats)
        if (beat && carried.has(beat)) beat = ''
        if (beat) carried.add(beat)
        const card = pick(x.card, known.cards)
        const template = pick(x.template, known.templates)
        const pov = pick(x.pov, povChoices(known))
        const label = pick(x.label, known.labels)
        const cast = [
          ...new Set(
            (Array.isArray(x.cast) ? x.cast : [])
              .map((c) => pick(c, known.people))
              .filter((c) => c && c !== pov),
          ),
        ]
        const place = known.where ? answerText(x.place, { max: 80 }) : ''
        const plotline = pick(x.plotline, known.plotlines)
        const props = {
          ...readProps(x.props, known.fields),
          ...readOwn(x.own, invented),
        }
        return {
          title: answerText(x.title, { max: 120 }),
          synopsis: answerText(x.synopsis, { lines: true }),
          ...(beat ? { beat } : {}),
          ...(card ? { card } : {}),
          ...(template ? { template } : {}),
          ...(pov ? { pov } : {}),
          ...(label ? { label } : {}),
          ...(cast.length ? { cast } : {}),
          ...(place ? { place } : {}),
          ...(plotline ? { plotline } : {}),
          ...(Object.keys(props).length ? { props } : {}),
        }
      })
      .filter((s) => s.title || (sheet && s.synopsis))
      .slice(0, OUTLINE_MAX_SCENES)
    const part = answerText(o.part, { max: 120 })
    return { title: answerText(o.title, { max: 120 }), ...(part ? { part } : {}), scenes }
  })
  // Shiro numbers the chapters: a number the model put in the names would be said twice. Only
  // numbers in a row are a count; "5. Mai" alone is a name.
  const own = withoutChapterNumbers(read.map((c) => c.title))
  const chapters = read
    .map((c, i) => ({ ...c, title: own[i]! }))
    // The first may be no chapter at all: an empty title, its scenes outside any chapter.
    .filter((c, i) => (c.title || i === 0) && (c.scenes.length || (sheet && c.title)))
    .slice(0, OUTLINE_MAX_CHAPTERS)
  if (chapters.length < min) return null
  // A property no scene has a value for is not worth proposing.
  const used = invented.filter((f) => chapters.some((c) => c.scenes.some((s) => s.props?.[f.key])))
  return { chapters, ...(used.length ? { fields: used } : {}) }
}

/** Shiro's own properties, at most two ratings, each with a key none of the book's has. */
function readInvented(v: unknown, known: OutlineKnown): OutlineField[] {
  if (!Array.isArray(v)) return []
  const taken = new Set([...RESERVED_KEYS, ...(known.fields ?? []).map((f) => f.key)])
  const out: OutlineField[] = []
  for (const x of v.slice(0, 2)) {
    const o = (x ?? {}) as Record<string, unknown>
    const name = answerText(o.name, { max: 40 })
    if (!name || out.some((f) => f.name.toLowerCase() === name.toLowerCase())) continue
    const key = fieldKey(name, taken)
    taken.add(key)
    const help = answerText(o.help, { lines: true, max: 200 }).replace(/\s+/g, ' ')
    out.push({ key, name, type: 'rating', ...(help ? { help } : {}) })
  }
  return out
}

/** A scene's values for Shiro's own properties, in their order; 0 is none. */
function readOwn(v: unknown, fields: OutlineField[]): Record<string, number> {
  if (!fields.length || !Array.isArray(v)) return {}
  const out: Record<string, number> = {}
  fields.forEach((f, i) => {
    const n = Number(v[i])
    if (Number.isFinite(n) && n > 0) out[f.key] = Math.min(RATING_MAX, Math.max(1, Math.round(n)))
  })
  return out
}

/** The properties an outline gave a scene, as the book's fields take them; null when none. */
function readProps(
  v: unknown,
  fields: OutlineField[] | undefined,
): Record<string, number | string | boolean> | null {
  if (!fields?.length || !v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const out: Record<string, number | string | boolean> = {}
  for (const f of fields) {
    const x = o[f.key]
    if (f.type === 'checkbox') {
      if (x === true || x === 'true') out[f.key] = true
    } else if (f.type === 'list') {
      const s = typeof x === 'string' ? x.trim() : ''
      if (s && f.options?.includes(s)) out[f.key] = s
    } else {
      const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN
      if (!Number.isFinite(n) || n === 0) continue
      out[f.key] = f.type === 'rating' ? Math.max(1, Math.min(RATING_MAX, Math.round(n))) : n
    }
  }
  return Object.keys(out).length ? out : null
}

// ---------------------------------------------------------------- Relationships

export interface RelationIdea {
  /** Entry names, as World has them. */
  from: string
  to: string
  /** A free label in the book's language, "sister of", "rival of". */
  label: string
  type: RelationType
  /** Words from the book that show it. */
  quote: string
}

const KINDS_WITH_RELATIONS = new Set(['character', 'group', 'faction', 'organisation'])
/** About 15,000 words of the book: enough to see who is whose sister, cheap enough to ask. */
const RELATION_BUDGET = 90000

/** Relationships between World's characters the book shows and World does not have yet. */
export async function findRelationships(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<RelationIdea[] | null> {
  const people = visibleEntries(b).filter((e) => KINDS_WITH_RELATIONS.has(e.kind))
  if (people.length < 2) return null
  const known = people.flatMap((e) => relationLines(e))
  const scenes = b.vault.scenes().filter((s) => !isHidden(b, s.id))
  // Each scene gets its share of the budget, so the end of the book is read too.
  const share = Math.max(600, Math.floor(RELATION_BUDGET / Math.max(1, scenes.length)))
  const book = scenes
    .map((s) => `## ${s.title}\n${textOf(b, s.id).slice(0, share)}`)
    .join('\n\n')
    .slice(0, RELATION_BUDGET)
  const ideas = await propose(
    m,
    {
      name: 'relationships',
      role: 'You read a novel and note who is related to whom.',
      prompt: [
        `Characters and groups in the book's World:\n${people
          .slice(0, 120)
          .map((e) => `- ${e.name}${e.aliases.length ? ` (also ${e.aliases.join(', ')})` : ''}`)
          .join('\n')}`,
        known.length ? `Relationships World already has:\n${known.join('\n')}` : '',
        `The book:\n${book}`,
        `List the relationships between these characters and groups that the book shows and World does not have yet: family, love, friendship, rivalry, loyalty, membership. Use the names exactly as listed. Give each a short label in ${lang(b)} read from "from" to "to" ("sister of", "works for"), its type, and a quote of at most 25 words from the book that shows it. Only what the text says; nothing you guess.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          relationships: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                from: { type: 'string' },
                to: { type: 'string' },
                label: { type: 'string' },
                type: { type: 'string', enum: [...RELATION_TYPES] },
                quote: { type: 'string' },
              },
              required: ['from', 'to', 'label', 'type', 'quote'],
              additionalProperties: false,
            },
          },
        },
        required: ['relationships'],
        additionalProperties: false,
      },
      read: (v) => readRelations(v, people),
      maxTokens: 2500,
      temperature: 0.2,
    },
    signal,
  )
  return ideas
}

function relationLines(e: Entry): string[] {
  const raw = Array.isArray(e.data.relations) ? (e.data.relations as unknown[]) : []
  return raw.flatMap((r) => {
    const o = (r ?? {}) as { to?: unknown; kind?: unknown }
    const to = typeof o.to === 'string' ? o.to.replace(/^\[\[|\]\]$/g, '') : ''
    return to ? [`- ${e.name} → ${to}: ${typeof o.kind === 'string' ? o.kind : ''}`] : []
  })
}

/** Keeps relationships between two listed entries, once each, that World does not have yet. */
export function readRelations(v: unknown, people: Entry[]): RelationIdea[] | null {
  const list = (v as { relationships?: unknown })?.relationships
  if (!Array.isArray(list)) return null
  const byName = new Map<string, Entry>()
  for (const e of people) for (const n of [e.name, ...e.aliases]) byName.set(n.toLowerCase(), e)
  const has = new Set(
    people.flatMap((e) => relationLines(e).map((l) => l.replace(/:.*$/, '').toLowerCase())),
  )
  const seen = new Set<string>()
  const out: RelationIdea[] = []
  for (const x of list) {
    const o = (x ?? {}) as Record<string, unknown>
    const from = byName.get(answerText(o.from).toLowerCase())
    const to = byName.get(answerText(o.to).toLowerCase())
    const label = answerText(o.label, { max: 40 }).toLowerCase()
    if (!from || !to || from.id === to.id || !label) continue
    const pair = `- ${from.name} → ${to.name}`.toLowerCase()
    const back = `- ${to.name} → ${from.name}`.toLowerCase()
    if (has.has(pair) || has.has(back) || seen.has(pair) || seen.has(back)) continue
    seen.add(pair)
    const type = (RELATION_TYPES as readonly string[]).includes(o.type as string)
      ? (o.type as RelationType)
      : 'other'
    out.push({
      from: from.name,
      to: to.name,
      label,
      type,
      quote: answerText(o.quote, { lines: true }),
    })
  }
  return out.length ? out.slice(0, 30) : null
}

// ------------------------------------------------------------------------ Cover art

/**
 * Three directions for a cover's art, as prompts for an image model: no lettering (image models
 * garble it), with room at the top and bottom where Shiro sets the title and the author's name.
 */
export async function coverIdeas(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<string[] | null> {
  return propose(
    m,
    {
      name: 'cover_art',
      role: 'You are a cover designer briefing an illustrator for a book cover.',
      prompt: [
        bookBrief(b, 'midpoint'),
        'Describe three different covers for this book as prompts for an image model, in English, 40 to 80 words each: the subject, the setting, the mood, the colours and the light, in the visual habits of the genre on the shelf. Leave the top third and the bottom fifth calm, with room for type. No letters, words, titles or logos anywhere in the picture. No spoilers past the midpoint.',
      ].join('\n\n'),
      schema: {
        type: 'object',
        properties: { covers: { type: 'array', items: { type: 'string' } } },
        required: ['covers'],
        additionalProperties: false,
      },
      read: (v) => {
        const list = (v as { covers?: unknown })?.covers
        const out = Array.isArray(list)
          ? list.map((s) => answerText(s, { lines: true })).filter((s) => s.length > 20)
          : []
        return out.length ? out.slice(0, 3) : null
      },
      // Room for the thinking before the reply, as With AI's covers need (start/cover.ts).
      maxTokens: 8000,
    },
    signal,
  )
}

// ------------------------------------------------------------------------- Categories

export interface CategoryIdea {
  /** A browse path as Amazon's store shows it: "Literature & Fiction › Mystery › Literary". */
  path: string
  /** Why the book belongs there, in a sentence. */
  why: string
}

const STORE_LANG: Record<string, string> = {
  en: 'English, as amazon.com shows them',
  fr: 'French, as amazon.fr shows them',
  de: 'German, as amazon.de shows them',
  es: 'Spanish, as amazon.es shows them',
  // Amazon.in's Kindle store and KDP's category picker list categories in English, also for Hindi books.
  hi: 'English, as amazon.in shows them',
  ja: 'Japanese, as amazon.co.jp shows them',
}

/**
 * Where the book could sit in Amazon's Kindle store (docs/publish, "Categories"). Amazon publishes
 * no list of its categories and changes them often, so these are suggestions to look up in KDP's
 * own category picker, never codes Shiro stands behind. Specific shelves beat broad ones.
 */
export async function suggestCategories(
  m: ModelHandle,
  b: Book,
  signal?: AbortSignal,
): Promise<CategoryIdea[] | null> {
  return propose(
    m,
    {
      name: 'categories',
      role: 'You are a self-publishing consultant who knows the Kindle store’s categories.',
      prompt: [
        bookBrief(b, 'midpoint'),
        `Suggest six Kindle eBook categories this book fits, the way KDP's category picker lists them, in ${STORE_LANG[b.vault.project.language] ?? STORE_LANG.en}. Give each as a path from the top shelf under Kindle eBooks down to the narrowest shelf, joined with " › ", without "Kindle Store" or "Kindle eBooks". Prefer narrow, accurate shelves where the book can stand out over broad ones. For each, one sentence on why it fits. Only categories you are confident exist.`,
      ].join('\n\n'),
      schema: {
        type: 'object',
        properties: {
          categories: {
            type: 'array',
            items: {
              type: 'object',
              properties: { path: { type: 'string' }, why: { type: 'string' } },
              required: ['path', 'why'],
              additionalProperties: false,
            },
          },
        },
        required: ['categories'],
        additionalProperties: false,
      },
      read: readCategories,
      maxTokens: 900,
      temperature: 0.3,
    },
    signal,
  )
}

/** Paths of two to six shelves, once each, with a single kind of separator. */
export function readCategories(v: unknown): CategoryIdea[] | null {
  const list = (v as { categories?: unknown })?.categories
  if (!Array.isArray(list)) return null
  const seen = new Set<string>()
  const out: CategoryIdea[] = []
  for (const x of list) {
    const o = (x ?? {}) as Record<string, unknown>
    const parts = answerText(o.path, { lines: true })
      .split(/\s*(?:›|>|\/|»)\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !/^kindle (store|e-?books)$/i.test(p))
    if (parts.length < 2 || parts.length > 6) continue
    const path = parts.join(' › ')
    if (seen.has(path.toLowerCase())) continue
    seen.add(path.toLowerCase())
    out.push({ path, why: answerText(o.why, { lines: true }) })
  }
  return out.length ? out.slice(0, 6) : null
}
