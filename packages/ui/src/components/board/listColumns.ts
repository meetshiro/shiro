import {
  fieldValue,
  parseShift,
  scenePass,
  sceneInfo,
  sceneKeywords,
  SCENE_STEPS,
  shiftField,
  structureBeatsOf,
  tensionField,
  turnOf,
  type BinderNode,
  type PassDef,
  type SceneFieldDef,
} from '@shiro/core'
import type { CardFace, ListSort } from '../../stores/board'

// List mode's columns (docs/board, "List"): every one the project can show, the ones each face
// shows, and how a column sorts. Kept apart from the table so what shows and in what order can be
// tested without drawing it.

export type ListKind =
  | 'number'
  | 'title'
  | 'synopsis'
  | 'status'
  | 'label'
  | 'keywords'
  | 'pov'
  | 'cast'
  | 'place'
  | 'storyTime'
  | 'beat'
  | 'tension'
  | 'shift'
  | 'field'
  | 'pass'
  | 'edited'
  | 'words'

export interface ListColumn {
  /** `number`, `title`, `status`…, `field:<key>` for a field, `pass:<id>` for a revision pass. */
  id: string
  kind: ListKind
  /** The project's field, for a field column (tension and value shift are fields too). */
  def?: SceneFieldDef
  pass?: PassDef
  /** Figures, set to the right. */
  numeric: boolean
  /** Changed in place by the writer. */
  editable: boolean
  /** Always shown: the scene's number and title. */
  fixed: boolean
}

export interface ListContext {
  fields: SceneFieldDef[]
  passes: PassDef[]
  /** The project uses keywords. */
  keywords: boolean
  /** The book has a structure, so scenes carry book beats. */
  structure: boolean
  /** The whole book is told from one point of view. */
  lonePov: boolean
}

const col = (id: string, kind: ListKind, more: Partial<ListColumn> = {}): ListColumn => ({
  id,
  kind,
  numeric: false,
  editable: true,
  fixed: false,
  ...more,
})

const META_OF: Partial<Record<ListKind, string>> = {
  synopsis: 'synopsis',
  status: 'status',
  label: 'label',
  keywords: 'keywords',
  pov: 'pov',
  cast: 'cast',
  place: 'location',
  storyTime: 'story_time',
}
/** The front matter key a column shows, to tell a cell an outside agent changed; null for a
 * column that is no detail of the scene's own (its number, its words, a pass). */
export function columnMetaKey(c: ListColumn): string | null {
  return c.def?.key ?? META_OF[c.kind] ?? null
}

/** Every column the project can show, in the order All details shows them. */
export function listColumns(ctx: ListContext): ListColumn[] {
  const tension = tensionField(ctx.fields)
  const shift = shiftField(ctx.fields)
  const out: ListColumn[] = [
    col('number', 'number', { numeric: true, editable: false, fixed: true }),
    col('title', 'title', { fixed: true }),
    col('synopsis', 'synopsis'),
    col('status', 'status'),
    col('label', 'label'),
  ]
  if (ctx.keywords) out.push(col('keywords', 'keywords'))
  out.push(col('pov', 'pov'), col('cast', 'cast'), col('place', 'place'))
  out.push(col('storyTime', 'storyTime'))
  if (ctx.structure) out.push(col('beat', 'beat', { editable: false }))
  for (const def of ctx.fields) {
    if (def === tension)
      out.push(col(`field:${def.key}`, 'tension', { def, numeric: def.type === 'number' }))
    else if (def === shift) out.push(col(`field:${def.key}`, 'shift', { def }))
    else
      out.push(
        col(`field:${def.key}`, 'field', {
          def,
          numeric: def.type === 'number' || def.type === 'rating',
        }),
      )
  }
  for (const pass of ctx.passes) out.push(col(`pass:${pass.id}`, 'pass', { pass }))
  out.push(col('edited', 'edited', { editable: false }))
  out.push(col('words', 'words', { numeric: true, editable: false }))
  return out
}

/**
 * What each face shows after the number and title, as card faces keep to what one kind of work
 * needs (cardFaces.ts). `fields` stands for every field but tension and value shift, `passes`
 * for every revision pass.
 */
export const FACE_COLUMNS: Record<CardFace, readonly string[]> = {
  all: [
    'synopsis',
    'status',
    'label',
    'keywords',
    'pov',
    'beat',
    'tension',
    'shift',
    'fields',
    'passes',
    'words',
  ],
  draft: ['synopsis', 'status', 'cast', 'words'],
  plot: ['synopsis', 'tension', 'shift', 'beat', 'keywords', 'cast'],
  revise: ['status', 'passes', 'edited', 'words'],
  continuity: ['storyTime', 'place', 'pov', 'cast'],
}

/** The columns a face shows when the writer has not chosen them, by id. */
export function faceColumns(face: CardFace, all: ListColumn[], ctx: ListContext): string[] {
  const out = ['number', 'title']
  for (const token of FACE_COLUMNS[face]) {
    const want =
      token === 'fields'
        ? all.filter((c) => c.kind === 'field')
        : token === 'passes'
          ? all.filter((c) => c.kind === 'pass')
          : all.filter((c) => c.kind === token)
    // With one point of view across the book, its column says nothing (docs/board, "The card").
    for (const c of want) if (!(c.kind === 'pov' && ctx.lonePov && face === 'all')) out.push(c.id)
  }
  return out
}

/**
 * The columns shown: the writer's own choice for the face, if any, else the face's. Columns the
 * project no longer has are left out; the number and title always lead.
 */
export function shownColumns(
  face: CardFace,
  saved: readonly string[] | undefined,
  all: ListColumn[],
  ctx: ListContext,
): ListColumn[] {
  const byId = new Map(all.map((c) => [c.id, c]))
  const ids = (saved ?? faceColumns(face, all, ctx)).filter((id) => byId.has(id))
  const rest = ids.filter((id) => id !== 'number' && id !== 'title')
  return ['number', 'title', ...rest].map((id) => byId.get(id)!)
}

/** What a sort reads from each scene, besides its front matter. */
export interface SortContext {
  numbers: Map<string, number>
  statuses: string[]
  labels: string[]
  editedAt: (id: string) => number | null
}

const STEP_ORDER = new Map(SCENE_STEPS.map((s, i) => [s, i]))
const TURN_ORDER = { down: 0, flat: 1, up: 2 } as const

/** The value a column sorts a scene by; null sorts last whichever way. */
export function sortValue(c: ListColumn, n: BinderNode, ctx: SortContext): string | number | null {
  const info = sceneInfo(n)
  const rank = (list: string[], v: string | null) => {
    if (!v) return null
    const i = list.indexOf(v)
    return i < 0 ? list.length : i
  }
  switch (c.kind) {
    case 'number':
      return ctx.numbers.get(n.id) ?? null
    case 'title':
      return n.title || null
    case 'synopsis':
      return info.synopsis || null
    case 'status':
      return rank(ctx.statuses, info.status)
    case 'label':
      return rank(ctx.labels, info.label)
    case 'keywords':
      return sceneKeywords(n).join(', ') || null
    case 'pov':
      return info.pov
    case 'cast':
      return info.cast.join(', ') || null
    case 'place':
      return info.location
    case 'storyTime':
      return info.storyTime
    case 'beat':
      return structureBeatsOf(n).join(', ') || null
    case 'shift': {
      const s = c.def ? parseShift(n.meta[c.def.key]) : null
      return s ? TURN_ORDER[turnOf(s)] : null
    }
    case 'tension':
    case 'field': {
      const v = c.def ? fieldValue(n, c.def) : null
      if (v === null || v === false) return null
      if (typeof v === 'number') return v
      if (v === true) return 1
      if (Array.isArray(v)) return v.join(', ') || null
      if (c.def?.type === 'list') return rank(c.def.options ?? [], v)
      return v
    }
    case 'pass': {
      const p = c.pass ? scenePass(n, c.pass.id) : null
      return p ? (STEP_ORDER.get(p.step) ?? null) : null
    }
    case 'edited':
      return ctx.editedAt(n.id)
    case 'words':
      return n.words
  }
}

/**
 * Scenes in a column's order: low to high (`asc`) or high to low, the book's order between equals,
 * and a scene with no value after all the others either way.
 */
export function sortScenes<T extends { node: BinderNode }>(
  scenes: T[],
  sort: ListSort,
  c: ListColumn,
  ctx: SortContext,
): T[] {
  const keyed = scenes.map((s) => ({
    s,
    v: sortValue(c, s.node, ctx),
    at: ctx.numbers.get(s.node.id) ?? 0,
  }))
  const dir = sort.dir === 'asc' ? 1 : -1
  keyed.sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? a.at - b.at : a.v === null ? 1 : -1
    const d =
      typeof a.v === 'number' && typeof b.v === 'number'
        ? a.v - b.v
        : String(a.v).localeCompare(String(b.v), undefined, { numeric: true, sensitivity: 'base' })
    return d ? d * dir : a.at - b.at
  })
  return keyed.map((x) => x.s)
}
