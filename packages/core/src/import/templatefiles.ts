// What the readers of other apps' templates share (docs/templates/README.md,
// “Templates from other apps”): the report they give, and the template files they write, which are
// Shiro's own and pass the same checks.
import { fieldKey, type SceneFieldType } from '../fields'
import { templateId } from '../templates/apply'
import { serializeFile } from '../vault/frontmatter'
import type { EntryKind } from '../world/kinds'

/** The apps whose templates Import template… reads. */
export type TemplateApp = 'scrivener' | 'novelcrafter' | 'sudowrite'

/** What came across, by kind, in the import report. */
export type AppTemplateCount =
  | 'chapters'
  | 'scenes'
  | 'notes'
  | 'labels'
  | 'statuses'
  | 'keywords'
  | 'fields'
  | 'sceneTemplates'
  | 'noteTemplates'
  | 'entryTemplates'
  | 'folderDefaults'

/** What did not come across, or came across differently, each with what it is. */
export type AppTemplateNote =
  /** A Scrivener placeholder no variable says the same as: dropped. */
  | { code: 'tag'; item: string }
  /** Compile settings Shiro has no equivalent for. */
  | { code: 'compile' }
  /** A field whose type Shiro does not have: a text field. */
  | { code: 'text-field'; item: string; type: string }
  /** Documents or cards whose text is the writer's: a template never carries it. */
  | { code: 'text'; count: number }
  /** Research files and saved web pages: a template carries no files. */
  | { code: 'files'; count: number }
  /** Characters, places and notes of the writer's own: a template carries none. */
  | { code: 'cast'; count: number }
  /** A kind of card Shiro has no kind for: a Lore template. */
  | { code: 'kind'; item: string }
  /** Keywords inside another keyword, side by side now: Shiro's keywords are one list. */
  | { code: 'flat-keywords'; count: number }

/**
 * The import report of a template from another app (docs/templates/README.md,
 * “Templates from other apps”).
 */
export interface AppTemplateReport {
  app: TemplateApp
  counts: Partial<Record<AppTemplateCount, number>>
  notes: AppTemplateNote[]
}

/**
 * Templates read from another app's file, as files Shiro reads: a book template's folder
 * (`template.md` and what is beside it) under its `id`, or item templates in their kinds' folders
 * (`entries/<id>.md`) with no `id`.
 */
export interface AppTemplateFiles {
  /** The book template's id; absent when the files are item templates. */
  id?: string
  /** Its name, from the file's own or the file name. */
  name: string
  files: Record<string, string>
  report: AppTemplateReport
}

/** `base` as a template or card id, made free of those in `taken`, and taken. */
export function uniqueTemplateId(base: string, taken: Set<string>): string {
  const b = templateId(base)
  let id = b
  for (let n = 2; taken.has(id); n++) id = `${b}-${n}`
  taken.add(id)
  return id
}

/** A field of an entry template as another app had it: a name, a type and a prompt. */
export interface AppField {
  name: string
  /** A type of Shiro's; a plain field (the entry's alone) when absent. */
  type?: Extract<SceneFieldType, 'text' | 'number' | 'checkbox' | 'date' | 'list' | 'tags'>
  long?: boolean
  options?: string[]
  prompt?: string
}

/**
 * An entry template's file: its fields by key, typed or plain (`key: 'prompt'`), and prompts as
 * its body. Never a value: the fields come empty.
 */
export function entryTemplateFile(o: {
  name: string
  description?: string
  kind: EntryKind
  fields: AppField[]
  prompts?: string[]
}): string {
  const fields: Record<string, unknown> = {}
  const keys: string[] = []
  for (const f of o.fields) {
    const key = fieldKey(f.name, keys)
    keys.push(key)
    const typed = f.type && (f.type !== 'text' || f.long)
    fields[key] = typed
      ? {
          type: f.type,
          name: f.name,
          ...(f.long ? { long: true } : {}),
          ...(f.options?.length ? { options: f.options } : {}),
          ...(f.prompt ? { prompt: f.prompt } : {}),
        }
      : (f.prompt ?? '')
  }
  return serializeFile(
    {
      template: 'entry',
      name: o.name,
      ...(o.description ? { description: o.description } : {}),
      kind: o.kind,
      ...(keys.length ? { fields } : {}),
    },
    o.prompts?.length ? `${o.prompts.map((p) => `> ${p}`).join('\n\n')}\n` : '',
  )
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/

/**
 * The type a field takes from the values another app's entries hold: a checkbox, a number or a
 * date when every value is one, text otherwise, long when a value runs over a line.
 */
export function typeFromValues(values: unknown[]): Pick<AppField, 'type' | 'long'> {
  const set = values.filter((v) => v !== undefined && v !== null && v !== '')
  if (set.length && set.every((v) => typeof v === 'boolean')) return { type: 'checkbox' }
  if (set.length && set.every((v) => typeof v === 'number')) return { type: 'number' }
  if (
    set.length &&
    set.every((v) => v instanceof Date || (typeof v === 'string' && ISO_DAY.test(v)))
  )
    return { type: 'date' }
  const long = set.some((v) => typeof v === 'string' && (v.includes('\n') || v.length > 120))
  return { type: 'text', ...(long ? { long: true } : {}) }
}
