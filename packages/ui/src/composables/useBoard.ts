import {
  fieldsOf,
  inCollection,
  keywordColor,
  keywordsFor,
  sceneFields,
  sceneKeywords,
  isEmptyFilter,
  matchesFilter,
  passCoverage,
  sceneInfo,
  statusesFor,
  type BinderNode,
  type Collection,
  type KeywordDef,
  type LabelDef,
  type SceneFieldDef,
  type SceneFieldValue,
  type SceneInfo,
} from '@shiro/core'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardStore } from '../stores/board'
import { leadingStatus, statusSteps, type StatusStep } from './statusSteps'
import { useWorkspaceStore } from '../stores/workspace'

export interface BoardScene {
  node: BinderNode
  info: SceneInfo
  label: LabelDef | null
  /** Its keywords with their colours (docs/fields). */
  keywords: KeywordDef[]
  /** Its custom fields that have a value, in the project's order. */
  fields: { def: SceneFieldDef; value: SceneFieldValue }[]
}

/** A scene as Board cards show it, against the project's labels, keywords and fields. */
export function boardScene(
  n: BinderNode,
  labels: LabelDef[],
  keywords: KeywordDef[],
  fields: SceneFieldDef[],
): BoardScene {
  const info = sceneInfo(n)
  return {
    node: n,
    info,
    label: labels.find((l) => l.name === info.label) ?? null,
    keywords: sceneKeywords(n).map((name) => ({ name, color: keywordColor(keywords, name) })),
    fields: sceneFields(n, fields),
  }
}

export interface BoardColumn {
  /**
   * Its own among the Board's columns: the folder's id, or for a later run of scenes outside
   * chapters in the same folder, that id and the run's place among them.
   */
  key: string
  /**
   * The chapter folder; or, for scenes outside any chapter (`loose`), the folder that holds
   * them, the manuscript or a part. An empty part is a column of the part's with no scene.
   */
  folder: BinderNode
  /**
   * A run of scenes outside any chapter, in the book or in a part, where it sits among the
   * chapters; or an empty part's column.
   */
  loose?: boolean
  title: string
  /** The part of the book the column's chapter is in (Vault.outline), if any. */
  part?: BinderNode
  scenes: BoardScene[]
  /** Its scenes before filtering, in order: where a run outside chapters sits in its folder. */
  nodes: BinderNode[]
  /** Scenes before filtering, for counts and moves. */
  total: number
  /** The words of all its scenes, before filtering. */
  words: number
  /** The chapter's number (Vault.chapterNumbers), unless its title already says it (saysNumber). */
  number: number | null
  /** Its scenes by status, before filtering: the line of progress under its heading. */
  steps: StatusStep[]
  /**
   * The status most of its scenes have ('' when most have none), said once on the heading so
   * cards only say theirs when it differs; null when no status leads.
   */
  status: string | null
  /** The label every one of its scenes carries, shown once over the heading; else null. */
  label: LabelDef | null
}

/** The open project's chapters and scenes as Board and List show them, with filters applied. */
/**
 * Whether a chapter's title already says its number: Shiro's own name for it ("Chapter 3"), or a
 * name that starts with it ("Chapter 3 The Tap"), which would read "3 Chapter 3 The Tap" with the
 * number before it. "Chapter 30" is not "Chapter 3".
 */
export function saysNumber(title: string, auto: string): boolean {
  const a = auto.toLocaleLowerCase()
  const s = title.trim().toLocaleLowerCase()
  return s === a || (s.startsWith(a) && !/[\p{N}\p{M}\p{L}]/u.test(s.charAt(a.length)))
}

export function useBoard() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const board = useBoardStore()
  const collections = computed(() => board.collections)

  async function loadCollections() {
    board.collections = (await workspace.vault?.readCollections()) ?? []
    board.collectionsFor = workspace.currentId
  }
  watch(
    () => workspace.currentId,
    (id) => {
      if (id !== board.collectionsFor) {
        board.clear()
        void loadCollections()
      }
    },
    { immediate: true },
  )
  // The Board's look (face, colour, zoom) is the project's on this device.
  watch(
    () => workspace.currentId,
    (id) => {
      if ((id ?? null) !== board.lookFor) board.loadLook(id ?? null)
    },
    { immediate: true },
  )

  async function saveCollections(list: Collection[]) {
    board.collections = list
    await workspace.vault?.saveCollections(list)
  }

  // `version` ticks when the label or status editor saves project.json.
  const labels = computed(() => workspace.labels)
  const statuses = computed(() => {
    void workspace.version
    return workspace.vault ? statusesFor(workspace.vault.project) : []
  })
  const keywords = computed(() => {
    void workspace.version
    return workspace.vault ? keywordsFor(workspace.vault.project) : []
  })
  const fields = computed(() => {
    void workspace.version
    return workspace.vault ? fieldsOf(workspace.vault) : []
  })
  const collection = computed(
    () => collections.value.find((c) => c.id === board.collectionId) ?? null,
  )

  const columns = computed<BoardColumn[]>(() => {
    void workspace.version
    const v = workspace.vault
    if (!v) return []
    const toScene = (n: BinderNode) => boardScene(n, labels.value, keywords.value, fields.value)
    const covers = passCoverage(v)
    const keep = (s: BoardScene) =>
      matchesFilter(
        s.node,
        board.filter,
        board.filter.text ? v.bodyOf(s.node.id) : '',
        fields.value,
        covers,
      ) &&
      (!collection.value ||
        inCollection(s.node, collection.value, v.bodyOf(s.node.id), fields.value, covers))
    // A column per chapter (Vault.outline), in reading order, those in a part marked with it. The
    // scenes outside any chapter are a column of their own where they sit, in the book or in a
    // part, each run of them; an empty part is a column of the part's with no scene.
    const cols: BoardColumn[] = []
    const numbers = v.chapterNumbers()
    const chaptered = v.manuscript.children.some((c) => c.kind === 'folder')
    const runs = new Map<string, number>()
    const column = (folder: BinderNode, all: BinderNode[], part?: BinderNode, loose = false) => {
      const number = loose ? null : (numbers.get(folder) ?? null)
      const steps = statusSteps(all, statuses.value)
      const first = all.length ? sceneInfo(all[0]!).label : null
      const shared = first && all.every((n) => sceneInfo(n).label === first) ? first : null
      // The first run of loose scenes in a folder keeps the folder's id, as a chapter does.
      const run = loose ? (runs.get(folder.id) ?? 0) : 0
      if (loose) runs.set(folder.id, run + 1)
      cols.push({
        key: run ? `${folder.id}#${run}` : folder.id,
        folder,
        ...(loose ? { loose } : {}),
        // Scenes outside chapters are named for that, in a book that has chapters; an empty part's
        // column and a book with no chapter keep the folder's name.
        title: loose && all.length && chaptered ? t('board.outsideChapters') : folder.title,
        scenes: all.map(toScene).filter(keep),
        nodes: all,
        total: all.length,
        words: all.reduce((sum, n) => sum + n.words, 0),
        number:
          number !== null && !saysNumber(folder.title, v.chapterTitle(number)) ? number : null,
        steps,
        status: leadingStatus(steps),
        label: (shared && labels.value.find((l) => l.name === shared)) || null,
        ...(part ? { part } : {}),
      })
    }
    /** What a folder holds, in order: each chapter, and each run of scenes outside chapters. */
    const columnsOf = (
      folder: BinderNode,
      items: { kind: string; node: BinderNode }[],
      part?: BinderNode,
    ) => {
      let run: BinderNode[] = []
      const flush = () => {
        if (run.length) column(folder, run, part, true)
        run = []
      }
      for (const x of items) {
        if (x.kind === 'scene') run.push(x.node)
        else {
          flush()
          column(x.node, v.scenes(x.node), part)
        }
      }
      flush()
    }
    const top: { kind: string; node: BinderNode }[] = []
    const flushTop = () => {
      columnsOf(v.manuscript, top.splice(0))
    }
    for (const item of v.outline().items) {
      if (item.kind !== 'part') top.push(item)
      else {
        flushTop()
        const { node, items } = item.part
        if (items.length) columnsOf(node, items, node)
        else column(node, [], node, true)
      }
    }
    flushTop()
    return cols
  })

  /** Values found in the manuscript, for the filter menus. */
  const values = computed(() => {
    void workspace.version
    const v = workspace.vault
    const pov = new Set<string>()
    const people = new Set<string>()
    const places = new Set<string>()
    const tags = new Set(keywords.value.map((k) => k.name))
    for (const n of v?.scenes() ?? []) {
      sceneKeywords(n).forEach((k) => tags.add(k))
      const i = sceneInfo(n)
      if (i.pov) pov.add(i.pov)
      i.cast.concat(i.mentioned).forEach((c) => people.add(c))
      if (i.location) places.add(i.location)
    }
    const sort = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b))
    // Keywords in the project's order, then any a scene has that the list does not.
    const known = keywords.value.map((k) => k.name)
    const extra = sort(new Set([...tags].filter((k) => !known.includes(k))))
    return {
      pov: sort(pov),
      with: sort(people),
      where: sort(places),
      keyword: [...known, ...extra],
    }
  })

  const filtered = computed(() => !isEmptyFilter(board.filter) || !!collection.value)
  const counts = computed(() => {
    void workspace.version
    const v = workspace.vault
    return {
      chapters: v ? v.outline().chapters.length : 0,
      scenes: v ? v.scenes().length : 0,
    }
  })

  return {
    columns,
    values,
    labels,
    statuses,
    keywords,
    fields,
    collections,
    collection,
    filtered,
    counts,
    saveCollections,
    loadCollections,
  }
}
