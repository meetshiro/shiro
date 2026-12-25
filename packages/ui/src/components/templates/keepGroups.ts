import type { TemplateKeep } from '@shiro/core'

/**
 * Save project as template's checklist (docs/templates/README.md, “Save project as template”): what
 * can be kept of a book, in five groups, each saying what it holds.
 */
export type KeepKey = Exclude<keyof TemplateKeep, 'sceneMeta'>

export const KEEP_GROUPS = [
  { id: 'setup', keys: ['setup', 'structures', 'extensions', 'names', 'goals'] },
  {
    id: 'outline',
    keys: ['binder', 'synopses', 'plotlines', 'fields', 'details', 'labels', 'keywords'],
  },
  { id: 'cast', keys: ['cast', 'pov', 'kinds'] },
  { id: 'templates', keys: ['templates'] },
  { id: 'publish', keys: ['compile', 'styles'] },
] as const satisfies readonly { id: string; keys: readonly KeepKey[] }[]

export type KeepGroupId = (typeof KEEP_GROUPS)[number]['id']

/**
 * Every key the checklist can show, ticked: what the dialog starts with. A scene's metadata is
 * Save template's alone (Edit template, docs/templates/README.md, “Edit template”), no line of it.
 */
export const KEEP_ALL: Required<Omit<TemplateKeep, 'sceneMeta'>> = {
  binder: true,
  synopses: true,
  cast: true,
  pov: true,
  extensions: true,
  labels: true,
  compile: true,
  styles: true,
  structures: true,
  setup: true,
  templates: true,
  fields: true,
  kinds: true,
  keywords: true,
  plotlines: true,
  names: true,
  details: true,
  goals: true,
}

/** What the book has, which decides which lines show and what each one says it holds. */
export interface KeepBook {
  /** The template it was made from has a setup the book was set up with, and is installed. */
  setup: boolean
  cast: number
  leads: number
  /** Its own templates (`Templates/`) and defaults. */
  templates: number
  defaults: number
  fields: number
  /** Its own kinds (`.shiro/kinds`, 4.3). */
  kinds: number
  keywords: number
  plotlines: number
  /** The writer chose the words for chapter or scene. */
  names: boolean
  details: boolean
  /** A target, words a day or writing days. */
  goals: boolean
  /** Its own export styles (`.shiro/styles`, 4.8). */
  styles: number
}

/** Whether a line shows: it needs what it keeps in the book, or the line it depends on ticked. */
export function keepShown(k: KeepKey, keep: TemplateKeep, b: KeepBook): boolean {
  switch (k) {
    case 'synopses':
      return keep.binder
    case 'cast':
      return b.cast > 0
    case 'pov':
      return !!keep.cast && b.leads > 1
    case 'setup':
      return b.setup
    case 'templates':
      return b.templates + b.defaults > 0
    case 'fields':
      return b.fields > 0
    case 'kinds':
      return b.kinds > 0
    case 'keywords':
      return b.keywords > 0
    case 'plotlines':
      return b.plotlines > 0
    case 'names':
      return b.names
    case 'details':
      return b.details
    case 'goals':
      return b.goals
    case 'styles':
      return !!keep.compile && b.styles > 0
    default:
      return true
  }
}

/**
 * A line under another one: synopses under the binder, the question under the cast, the styles
 * under the compile settings whose editions use them.
 */
export const keepSub = (k: KeepKey) => k === 'synopses' || k === 'pov' || k === 'styles'

/**
 * The checklist's groups, in order, each with the lines it shows and how many of them are ticked.
 * A group with nothing in this book still shows, saying so.
 */
export function keepGroups(
  keep: TemplateKeep,
  b: KeepBook,
): { id: KeepGroupId; keys: KeepKey[]; on: number }[] {
  return KEEP_GROUPS.map((g) => {
    const keys = (g.keys as readonly KeepKey[]).filter((k) => keepShown(k, keep, b))
    return { id: g.id, keys, on: keys.filter((k) => !!keep[k]).length }
  })
}

/**
 * What is kept, for `bookTemplateFiles`: a line not shown keeps nothing, and synopses go with the
 * binder.
 */
export function keptOf(keep: TemplateKeep, b: KeepBook): TemplateKeep {
  const out = { ...keep }
  for (const k of Object.keys(KEEP_ALL) as KeepKey[])
    if (!keepShown(k, keep, b)) (out as Record<string, boolean>)[k] = false
  out.synopses = !!(keep.binder && keep.synopses)
  return out
}
