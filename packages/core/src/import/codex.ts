// Codex exports as entry templates (docs/templates/README.md, “Templates from other apps”):
// Novelcrafter's (a zip of one Markdown file per entry, read by `readCodex`) and a codex as a
// spreadsheet (CSV), as Sudowrite's Story Bible can be kept. One template for each kind of card
// (character, place, item, lore…), its fields the details its entries have, by name and never with
// their values.
import type { EntryKind } from '../world/kinds'
import { parseCsv } from '../world/language'
import { codexKind, readCodex } from './novelcrafter'
import type { ImportSource } from './plan'
import {
  entryTemplateFile,
  typeFromValues,
  uniqueTemplateId,
  type AppField,
  type AppTemplateFiles,
  type AppTemplateNote,
  type TemplateApp,
} from './templatefiles'

/** What an entry of a codex says that a template's fields come from. */
interface CodexCard {
  kind: EntryKind
  /** The type the export gives it, for the report when Shiro has no kind for it. */
  type: string
  /** Its details by name, as written. */
  details: Record<string, unknown>
  /** The headings of its text, which are its sections. */
  headings: string[]
}

/** Front matter every codex entry has, which a template's fields never take. */
const STANDARD = new Set([
  'type',
  'name',
  'title',
  'aliases',
  'tags',
  'description',
  'color',
  'colour',
  'image',
  'id',
  'created',
  'updated',
  'order',
])

const KIND_NAMES: Partial<Record<EntryKind, string>> = {
  character: 'Character',
  place: 'Place',
  item: 'Item',
  group: 'Group',
  event: 'Event',
  lore: 'Lore',
}

/** One entry template for each kind of card, with every detail and section its cards have. */
function templatesByKind(
  app: TemplateApp,
  cards: CodexCard[],
  label: string,
  /** The details every entry has, which are no field: a codex's front matter. */
  standard: ReadonlySet<string> = STANDARD,
): AppTemplateFiles {
  const notes: AppTemplateNote[] = []
  const kinds = new Map<EntryKind, CodexCard[]>()
  for (const c of cards) kinds.set(c.kind, [...(kinds.get(c.kind) ?? []), c])
  for (const t of new Set(cards.filter((c) => !codexKind(c.type)).map((c) => c.type)))
    notes.push({ code: 'kind', item: t || '?' })
  const files: Record<string, string> = {}
  const taken = new Set<string>()
  for (const [kind, list] of kinds) {
    const names: string[] = []
    for (const c of list)
      for (const k of [...Object.keys(c.details), ...c.headings])
        if (!standard.has(k.toLowerCase()) && !names.includes(k)) names.push(k)
    const fields: AppField[] = names.map((name) => ({
      // A detail kept as a key (`hair_colour`) is named as it reads: "Hair colour".
      name: name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      ...typeFromValues(list.map((c) => c.details[name])),
    }))
    const name = `${KIND_NAMES[kind] ?? kind} (${label})`
    files[`entries/${uniqueTemplateId(`${app}-${kind}`, taken)}.md`] = entryTemplateFile({
      name,
      kind,
      fields,
    })
  }
  return {
    name: label,
    files,
    report: {
      app,
      counts: { entryTemplates: Object.keys(files).length },
      // The entries themselves are the writer's: a template carries their details' names only.
      notes: [...notes, ...(cards.length ? [{ code: 'cast' as const, count: cards.length }] : [])],
    },
  }
}

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/gm

/** A Novelcrafter export's codex as entry templates. */
export async function novelcrafterTemplates(source: ImportSource): Promise<AppTemplateFiles> {
  const cards = (await readCodex(source)).map((e): CodexCard => ({
    kind: e.kind,
    type: e.type,
    details: e.data,
    headings: [...e.body.matchAll(HEADING)].map((m) => m[1]!),
  }))
  return templatesByKind('novelcrafter', cards, 'Novelcrafter')
}

/** The most rows and columns a codex spreadsheet is read with: more is no codex. */
const MAX_CSV_ROWS = 10_000
const MAX_CSV_COLUMNS = 200

/** A codex spreadsheet's rows (`parseCsv`, as a language's words are read), or null past its size. */
export function codexRows(text: string): string[][] | null {
  const rows = parseCsv(text)
  return rows.length > MAX_CSV_ROWS || rows.some((r) => r.length > MAX_CSV_COLUMNS) ? null : rows
}

const TYPE_COLUMN = /^(type|kind|category|catégorie|categorie|element|élément)$/i
/** Sudowrite's Role ("Protagonist", "Setting"), which says the kind when nothing else does. */
const ROLE_COLUMN = /^(role|rôle)$/i
/** The kind a file's name says, in words a codex file is named with (`worldbuilding`). */
const FILE_KINDS: [RegExp, EntryKind][] = [
  [/world ?building|lore|world|setting/i, 'lore'],
  [/character|people|cast|personnage/i, 'character'],
  [/location|place|lieu/i, 'place'],
  [/item|object|objet/i, 'item'],
  [/group|faction|organi[sz]ation/i, 'group'],
  [/event|événement|evenement/i, 'event'],
]
/** A spreadsheet's own columns: no detail is standard there but its name and type. */
const CSV_STANDARD = new Set([...STANDARD].filter((k) => k !== 'description'))
const NAME_COLUMN = /^(name|title|nom|titre)$/i
const TRAIT_COLUMN = /^(trait|traits|attribute|field|detail|détail|champ)$/i
const VALUE_COLUMN = /^(value|valeur|content|contenu|description)$/i

/** A cell as the value it reads as: yes or no a checkbox's, a number a number's. */
const cellValue = (v: string): unknown => {
  const t = v.trim()
  if (/^(true|false|yes|no|oui|non)$/i.test(t)) return /^(true|yes|oui)$/i.test(t)
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  return t
}

/** A spreadsheet that is a codex: a column of names, and a type, a trait or details beside it. */
export function isCodexCsv(rows: string[][]): boolean {
  const head = rows[0]?.map((c) => c.trim()) ?? []
  return head.some((c) => NAME_COLUMN.test(c)) && head.length > 1
}

/**
 * A codex spreadsheet as entry templates. Read in either shape: a row for each entry, a column
 * for each detail (`Type`, `Name`, then `Age`, `Appearance`…); or a row for each detail of an
 * entry (`Name`, `Trait`, `Value`). With no type column, the file's name says the kind
 * (`characters.csv`), else Character.
 */
export function csvTemplates(name: string, rows: string[][]): AppTemplateFiles {
  const head = rows[0]!.map((c) => c.trim())
  const col = (re: RegExp) => head.findIndex((c) => re.test(c))
  const typeAt = col(TYPE_COLUMN)
  const nameAt = col(NAME_COLUMN)
  const traitAt = col(TRAIT_COLUMN)
  const valueAt = col(VALUE_COLUMN)
  const fileType =
    name
      .replace(/\.[^.]+$/, '')
      .split(/[\\/]/)
      .pop() ?? ''
  // Its kind: a type column's, else what the file's name says (Sudowrite's worldbuilding template
  // has no type), else its Role's, else Character (docs/templates/README.md,
  // “Templates from other apps”).
  const named = codexKind(fileType)
    ? fileType
    : (FILE_KINDS.find(([re]) => re.test(fileType))?.[1] ?? '')
  const roleAt = col(ROLE_COLUMN)
  const cards = new Map<string, CodexCard>()
  for (const r of rows.slice(1)) {
    const role = roleAt >= 0 ? (r[roleAt]?.trim() ?? '') : ''
    const type =
      (typeAt >= 0 ? r[typeAt]?.trim() : '') ||
      named ||
      (codexKind(role) ? role : '') ||
      'Character'
    const entry = r[nameAt]?.trim() ?? ''
    const key = `${type}\u0000${entry}`
    const card = cards.get(key) ?? {
      kind: codexKind(type) ?? 'lore',
      type,
      details: {},
      headings: [],
    }
    cards.set(key, card)
    if (traitAt >= 0 && valueAt >= 0) {
      const trait = r[traitAt]?.trim()
      if (trait) card.details[trait] = cellValue(r[valueAt] ?? '')
      continue
    }
    head.forEach((h, i) => {
      // A detail is a kind's when one of its entries has it.
      if (!h || i === typeAt || i === nameAt || !r[i]?.trim()) return
      card.details[h] = cellValue(r[i] ?? '')
    })
  }
  return templatesByKind('sudowrite', [...cards.values()], 'Sudowrite', CSV_STANDARD)
}
