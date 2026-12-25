/**
 * Kinds of Notebook entries (World or Research: one engine, its name a setting of the book). Which
 * kinds a book shows comes from its extensions (`book.ts`). Folder names are part of the vault
 * format, so they stay in English whatever the interface language.
 */
export type EntryKind =
  | 'character'
  | 'place'
  | 'item'
  | 'group'
  | 'lore'
  | 'event'
  | 'source'
  | 'claim'
  | 'idea'
  | 'secret'
  | 'calendar'
  | 'language'
  | 'app'
  | 'diagram'
  | 'mindmap'
  | 'picture'
  | 'whiteboard'
  | 'custom'

/** Where a Notebook lives: `World` or `Research` in a book, the project's own folder (`''`) in a Carnet. */
export type WorldRoot = 'World' | 'Research' | ''

export const KIND_FOLDERS: Record<EntryKind, string> = {
  character: 'Characters',
  place: 'Places',
  item: 'Items',
  group: 'Groups',
  lore: 'Lore',
  event: 'Events',
  source: 'Sources',
  claim: 'Claims',
  idea: 'Ideas',
  secret: 'Secrets',
  calendar: 'Calendars',
  language: 'Languages',
  app: 'Apps',
  diagram: 'Diagrams',
  mindmap: 'Mind maps',
  picture: 'Pictures',
  whiteboard: 'Whiteboards',
  custom: 'Custom',
}

/**
 * Every kind in book order. Which ones a book shows comes from its extensions (see `book.ts`):
 * People brings characters (people, in non-fiction) and groups, Places places, and so on.
 * A character and a real person are one kind, `character`, shown as Person in non-fiction; a group
 * and an organisation are one kind, `group`.
 */
export const ALL_KINDS: readonly EntryKind[] = [
  'character',
  'group',
  'app',
  'place',
  'event',
  'calendar',
  'lore',
  'item',
  'secret',
  'language',
  'source',
  'claim',
  'idea',
]

/**
 * The folder a kind's new entries go to, in English on disk. In non-fiction, characters live in
 * `People` and groups in `Organisations`; both names read as the kind wherever they are.
 */
export function kindFolder(kind: EntryKind, fiction = true): string {
  if (!fiction && kind === 'character') return 'People'
  if (!fiction && kind === 'group') return 'Organisations'
  return KIND_FOLDERS[kind]
}

/** Folder names that read as a kind besides `KIND_FOLDERS`. */
const ALSO_FOLDERS: Record<string, EntryKind> = { people: 'character', organisations: 'group' }
/** Front matter types that read as a kind besides the kinds' own ids. */
const ALSO_TYPES: Record<string, EntryKind> = { person: 'character', organisation: 'group' }

/**
 * Kinds that are pages of the writer's own (a diagram, a mind map, a picture, a whiteboard) rather than things of the
 * story: they live in World or Research like entries, but are never named in the text, never sent
 * to Shiro as context and never drawn on the relationship map. `World.list()` leaves them out.
 */
export const PAGE_KINDS: readonly EntryKind[] = ['diagram', 'mindmap', 'picture', 'whiteboard']
export const isPageKind = (k: EntryKind) => PAGE_KINDS.includes(k)

export interface FieldDef {
  key: string
  /** Long text: shown as a paragraph, edited in a text area. */
  long?: boolean
  /** Holds wikilinks to other entries. */
  links?: boolean
}

const f = (key: string, opts: Omit<FieldDef, 'key'> = {}): FieldDef => ({ key, ...opts })

/** Default fields per kind (spec section 9). The interface translates `world.fields.<key>`. */
export const KIND_FIELDS: Record<EntryKind, FieldDef[]> = {
  character: [
    f('role'),
    f('age'),
    f('appearance', { long: true }),
    f('voice', { long: true }),
    f('wants', { long: true }),
    f('fears', { long: true }),
    f('secrets', { long: true }),
    f('arc', { long: true }),
  ],
  place: [
    f('place_kind'),
    f('description', { long: true }),
    f('senses', { long: true }),
    f('parent', { links: true }),
  ],
  item: [
    f('description', { long: true }),
    f('owner', { links: true }),
    f('significance', { long: true }),
  ],
  group: [
    f('purpose', { long: true }),
    f('members', { links: true }),
    f('allies', { links: true }),
    f('enemies', { links: true }),
  ],
  lore: [
    f('rule', { long: true }),
    f('limits', { long: true }),
    f('costs', { long: true }),
    f('examples', { long: true }),
  ],
  event: [f('date'), f('participants', { links: true }), f('consequences', { long: true })],
  source: [f('source_type'), f('summary', { long: true })],
  claim: [f('statement', { long: true })],
  idea: [f('definition', { long: true })],
  // A piece of information characters can know, suspect or believe (docs/analysis 8.1).
  secret: [f('statement', { long: true }), f('truth'), f('about', { links: true })],
  // An invented calendar (docs/analysis 18.1): its rules are front matter the calendar editor
  // shows, so it has no plain fields.
  calendar: [],
  // An invented language: who speaks it, how it is written and sounds. Its lexicon and samples are
  // front matter the language page edits; its grammar is the notes.
  language: [f('speakers', { links: true }), f('script'), f('phonology', { long: true })],
  // An invented app the story's screens show (docs/write/screens.md): what it is, and each
  // character's handle on it, front matter its page edits.
  app: [f('description', { long: true })],
  // Pages, not things of the story: a diagram's Mermaid and a mind map's list are their notes.
  diagram: [],
  mindmap: [],
  // A picture dropped into World (docs/world/pictures.md): its caption and what Shiro sees in it
  // are front matter the picture page shows, so it has no plain fields.
  picture: [],
  // A freeform board (docs/world/README.md, "Whiteboards"): its cards and arrows are its own
  // JSON Canvas file beside the page, so it has no fields.
  whiteboard: [],
  custom: [],
}

/** Kinds of source, for the Source type field and citation formatting. */
export const SOURCE_TYPES = [
  'book',
  'article',
  'chapter',
  'web',
  'interview',
  'podcast',
  'video',
  'dataset',
  'report',
] as const
export type SourceType = (typeof SOURCE_TYPES)[number]

/**
 * Fields for a kind in non-fiction, where a character is a real person and a group an
 * organisation. Other kinds keep `KIND_FIELDS`.
 */
const TRUE_FIELDS: Partial<Record<EntryKind, FieldDef[]>> = {
  character: [
    f('role'),
    f('who', { long: true }),
    f('why', { long: true }),
    f('consent', { long: true }),
  ],
  group: [f('what', { long: true }), f('part', { long: true }), f('members', { links: true })],
}

/** A kind's fields: `KIND_FIELDS`, or its non-fiction set when the book is non-fiction. */
export function kindFields(kind: EntryKind, fiction = true): FieldDef[] {
  return (!fiction && TRUE_FIELDS[kind]) || KIND_FIELDS[kind] || []
}

/**
 * A kind from the file's front matter (`type:`), which wins wherever the file lives, else from its
 * top folder's name; unknown values fall back to `custom` (a page with no kind).
 */
export function kindOf(type: unknown, folder: string): EntryKind {
  if (typeof type === 'string' && type in KIND_FOLDERS) return type as EntryKind
  if (typeof type === 'string' && ALSO_TYPES[type]) return ALSO_TYPES[type]
  if (ALSO_FOLDERS[folder.toLowerCase()]) return ALSO_FOLDERS[folder.toLowerCase()]!
  const hit = (Object.entries(KIND_FOLDERS) as [EntryKind, string][]).find(
    ([, name]) => name.toLowerCase() === folder.toLowerCase(),
  )
  return hit ? hit[0] : 'custom'
}
