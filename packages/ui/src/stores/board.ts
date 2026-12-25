import type { Collection, FieldMatch, SceneFilter, SceneStep } from '@shiro/core'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

/** A Board mode: one of Shiro's own, or a plugin's board panel (`plugin:<plugin id>/<panel>`). */
export type BoardMode = 'cards' | 'list' | 'grid' | 'timeline' | 'charts' | `plugin:${string}`

/** The Structure board, the bundled plugin's Board mode (docs/structures). */
export const STRUCTURE_BOARD = 'plugin:com.meetshiro.structure-board/structure'

/**
 * What a card shows (docs/board, "Card faces"): every detail the project puts on cards, or the
 * few one kind of work needs.
 */
export type CardFace = 'all' | 'draft' | 'plot' | 'revise' | 'continuity'
export const CARD_FACES: readonly CardFace[] = ['all', 'draft', 'plot', 'revise', 'continuity']
/** Cards, each scene in two lines, or the whole book at a glance as tiles. */
export type BoardZoom = 'cards' | 'compact' | 'tiles'
export const BOARD_ZOOMS: readonly BoardZoom[] = ['cards', 'compact', 'tiles']

/** How the Board looks for one project on this device: face, colour and zoom. */
export interface BoardLook {
  face: CardFace
  /** What colours the cards (useCardColor): '' for nothing. */
  colorBy: string
  zoom: BoardZoom
}
const LOOK_KEY = 'shiro.board.look'
const DEFAULT_LOOK: BoardLook = { face: 'all', colorBy: '', zoom: 'cards' }
function readLooks(): Record<string, Partial<BoardLook>> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(LOOK_KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, Partial<BoardLook>>) : {}
  } catch {
    return {}
  }
}

/** How List mode reads: one row each with its description in full lines, or in one line. */
export type ListDensity = 'comfortable' | 'compact'
/** List mode sorted by one column, high to low or low to high; null keeps the book's order. */
export interface ListSort {
  column: string
  dir: 'asc' | 'desc'
}
/**
 * How List mode looks for one project on this device (docs/board, "List"): its columns for each
 * face (the columns shown, in order; a face the writer has not changed shows its own), the density,
 * and the chapters folded to their heading.
 */
export interface ListLook {
  columns: Partial<Record<CardFace, string[]>>
  density: ListDensity
  folded: string[]
  /** Widths the writer dragged columns to, in px, by column id; a column not here fits its content. */
  widths: Record<string, number>
}
const LIST_KEY = 'shiro.board.list'
const DEFAULT_LIST: ListLook = { columns: {}, density: 'comfortable', folded: [], widths: {} }
function readLists(): Record<string, Partial<ListLook>> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(LIST_KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, Partial<ListLook>>) : {}
  } catch {
    return {}
  }
}

/** Board view state shared by the sheet header and the lens: mode, filters, collection, selection. */
export const useBoardStore = defineStore('board', () => {
  const mode = ref<BoardMode>('cards')
  const filter = ref<SceneFilter>({})
  const collectionId = ref<string | null>(null)
  /** The open project's collections, from `.shiro/collections.json`. */
  const collections = ref<Collection[]>([])
  const collectionsFor = ref<string | null>(null)
  /** The card whose scene the panel beside the Board shows; none, no panel. */
  const selected = ref<string | null>(null)
  /** A detail the panel puts the caret in when it shows the scene, once. */
  const detailsField = ref<'storyTime' | null>(null)
  /** A card or chapter to bring into sight, from the Board's Versions; `n` tells asks apart. */
  const reveal = ref<{ id: string; n: number } | null>(null)
  function revealCard(id: string) {
    reveal.value = { id, n: (reveal.value?.n ?? 0) + 1 }
  }

  function toggle(
    key: 'status' | 'label' | 'keyword' | 'pov' | 'with' | 'where' | 'beat',
    value: string,
  ) {
    const list = filter.value[key] ?? []
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
    filter.value = { ...filter.value, [key]: next.length ? next : undefined }
  }
  /** Adds or takes off one step of a revision pass in the filter (front matter `passes:`). */
  function toggleStep(pass: string, step: SceneStep) {
    const was = filter.value.step?.pass === pass ? filter.value.step.steps : []
    const steps = was.includes(step) ? was.filter((x) => x !== step) : [...was, step]
    filter.value = { ...filter.value, step: steps.length ? { pass, steps } : undefined }
  }
  /** Sets how one custom field filters (docs/fields); an empty match removes it. */
  function setField(key: string, match: FieldMatch | undefined) {
    const fields = { ...filter.value.fields }
    const clean = Object.fromEntries(
      Object.entries(match ?? {}).filter(([, v]) =>
        Array.isArray(v) ? v.length : v !== undefined && v !== '',
      ),
    ) as FieldMatch
    if (Object.keys(clean).length) fields[key] = clean
    else delete fields[key]
    filter.value = { ...filter.value, fields: Object.keys(fields).length ? fields : undefined }
  }
  // The look of the Board, kept per project on this device.
  const face = ref<CardFace>(DEFAULT_LOOK.face)
  const colorBy = ref(DEFAULT_LOOK.colorBy)
  const zoom = ref<BoardZoom>(DEFAULT_LOOK.zoom)
  const lookFor = ref<string | null>(null)
  const list = ref<ListLook>({ ...DEFAULT_LIST })
  /** List mode's sort, for this visit: the book's order is where scenes move. */
  const listSort = ref<ListSort | null>(null)
  function loadLook(projectId: string | null) {
    lookFor.value = null
    const saved = projectId ? readLists()[projectId] : undefined
    list.value = {
      columns:
        saved?.columns && typeof saved.columns === 'object' && !Array.isArray(saved.columns)
          ? Object.fromEntries(
              Object.entries(saved.columns).filter(
                ([f, ids]) =>
                  CARD_FACES.includes(f as CardFace) &&
                  Array.isArray(ids) &&
                  ids.every((x) => typeof x === 'string'),
              ),
            )
          : {},
      density: saved?.density === 'compact' ? 'compact' : 'comfortable',
      folded: Array.isArray(saved?.folded)
        ? saved.folded.filter((x): x is string => typeof x === 'string')
        : [],
      widths:
        saved?.widths && typeof saved.widths === 'object' && !Array.isArray(saved.widths)
          ? Object.fromEntries(
              Object.entries(saved.widths).filter(
                ([, w]) => typeof w === 'number' && Number.isFinite(w) && w > 0,
              ),
            )
          : {},
    }
    listSort.value = null
    const l = { ...DEFAULT_LOOK, ...(projectId ? readLooks()[projectId] : {}) }
    face.value = CARD_FACES.includes(l.face) ? l.face : DEFAULT_LOOK.face
    colorBy.value = typeof l.colorBy === 'string' ? l.colorBy : ''
    zoom.value = BOARD_ZOOMS.includes(l.zoom as BoardZoom) ? (l.zoom as BoardZoom) : 'cards'
    lookFor.value = projectId
  }
  watch([face, colorBy, zoom], ([f, c, z]) => {
    const id = lookFor.value
    if (!id) return
    try {
      globalThis.localStorage?.setItem(
        LOOK_KEY,
        JSON.stringify({ ...readLooks(), [id]: { face: f, colorBy: c, zoom: z } }),
      )
    } catch {
      // A look not kept is the default look next time.
    }
  })
  watch(
    list,
    (l) => {
      const id = lookFor.value
      if (!id) return
      try {
        globalThis.localStorage?.setItem(LIST_KEY, JSON.stringify({ ...readLists(), [id]: l }))
      } catch {
        // A look not kept is the default look next time.
      }
    },
    { deep: true },
  )
  /** Sets List mode's columns for the face shown; null gives the face its own again. */
  function setListColumns(ids: string[] | null) {
    const columns = { ...list.value.columns }
    if (ids) columns[face.value] = ids
    else delete columns[face.value]
    list.value = { ...list.value, columns }
  }
  /** Sets one List column's width; null lets it fit its content again. */
  function setListWidth(id: string, width: number | null) {
    const widths = { ...list.value.widths }
    if (width === null) delete widths[id]
    else widths[id] = Math.round(width)
    list.value = { ...list.value, widths }
  }
  function setDensity(d: ListDensity) {
    list.value = { ...list.value, density: d }
  }
  /** Folds a chapter of List mode to its heading, or opens it. */
  function fold(id: string, on: boolean) {
    const has = list.value.folded.includes(id)
    if (on === has) return
    list.value = {
      ...list.value,
      folded: on ? [...list.value.folded, id] : list.value.folded.filter((x) => x !== id),
    }
  }
  function foldAll(ids: string[]) {
    list.value = { ...list.value, folded: ids }
  }
  /** Scenes the Board points out (a gap the writer opened), ringed until it is closed. */
  const lit = ref<string[]>([])

  function clear() {
    filter.value = {}
    collectionId.value = null
  }
  return {
    mode,
    filter,
    toggleStep,
    collectionId,
    collections,
    collectionsFor,
    selected,
    detailsField,
    reveal,
    revealCard,
    toggle,
    setField,
    clear,
    face,
    colorBy,
    zoom,
    loadLook,
    lookFor,
    lit,
    list,
    listSort,
    setListColumns,
    setListWidth,
    setDensity,
    fold,
    foldAll,
  }
})
