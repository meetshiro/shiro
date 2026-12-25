import { healScenes } from './restoreImages'
import {
  diffText,
  historyItems,
  historyWords,
  thirdLens,
  undoHistory,
  typeOf,
  type DiffBlock,
  type HistoryEntry,
  type HistoryOp,
} from '@shiro/core'
import {
  Bot,
  FilePlus,
  FolderInput,
  Layers,
  LayoutTemplate,
  Pencil,
  Presentation,
  Puzzle,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-vue-next'
import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { saveEverything } from './saving'
import { useAlternativesStore } from '../stores/alternatives'
import { useStructuresStore } from '../stores/structures'
import { useWorkspaceStore } from '../stores/workspace'

export type HistoryFilter = 'all' | 'mine' | 'shiro' | 'others'

/**
 * Changes in a row that read the same (four "Changed the details of Scene 1" by the writer) are one
 * group: one line with how many, one Undo for all of them. An undone change stays on its own.
 */
export interface HistoryGroup {
  id: string
  entries: HistoryEntry[]
  /** The newest change's end: where the group sits in time. */
  at: string
}

// The project's history (docs/history): every change to the binder, newest first. Any one change
// can be undone; what came after it stays. An undone change offers Redo. Shown in Write's panel,
// under Versions: one scene's changes beside its versions, or every change to the book; on the
// Board, every change to the outline (`only`).
export function useHistoryList(
  scene: Ref<string | null>,
  only: (e: HistoryEntry) => boolean = () => true,
) {
  const { t, te } = useI18n()
  const workspace = useWorkspaceStore()
  const alternatives = useAlternativesStore()
  const structures = useStructuresStore()

  const filter = ref<HistoryFilter>('all')
  const entries = shallowRef<HistoryEntry[]>([])
  const busy = ref(false)
  const said = ref('')

  const me = computed(() => workspace.vault?.history.by)
  const fiction = computed(() =>
    workspace.vault ? thirdLens(typeOf(workspace.vault.project)) === 'world' : true,
  )

  async function load(fresh = false) {
    const v = workspace.vault
    entries.value = v ? await v.history.list({ fresh }).catch(() => []) : []
  }
  void load(true)
  watch(
    () => workspace.historyVersion,
    () => void load(),
  )
  watch(scene, () => (said.value = ''))

  const byId = computed(() => new Map(entries.value.map((e) => [e.id, e])))
  const isOthers = (e: HistoryEntry) => !!e.by && e.by !== me.value
  const hasOthers = computed(() => entries.value.some(isOthers))

  /** What is listed: undos stay out of sight, shown as "Undone" on what they undid. */
  const shown = computed(() =>
    entries.value.filter((e) => {
      if (e.undoes) return false
      if (scene.value && !e.ops.some((o) => o.node === scene.value)) return false
      if (!only(e)) return false
      if (filter.value === 'mine') return e.source === 'writer' && !isOthers(e)
      if (filter.value === 'shiro') return e.source !== 'writer'
      if (filter.value === 'others') return isOthers(e)
      return true
    }),
  )
  const groups = computed<HistoryGroup[]>(() => {
    const out: HistoryGroup[] = []
    let last: { g: HistoryGroup; key: string } | null = null
    for (const e of shown.value) {
      const key = e.undoneBy ? '' : `${describe(e)}|${who(e)}|${dayKey(e.end)}`
      if (key && last && last.key === key) last.g.entries.push(e)
      else {
        const g = { id: e.id, entries: [e], at: e.end }
        out.push(g)
        last = { g, key }
      }
    }
    return out
  })

  /** The entry in words: what `what` says, or what its one change was. */
  function describe(e: HistoryEntry): string {
    const items = historyItems(e)
    const title = items[0]?.title ?? ''
    const label = e.label ?? title
    if (e.what === 'alternative') {
      const op = e.ops.find((o) => o.kind === 'alternative')
      if (op) return describeOp(op)
    }
    if (e.what && e.what !== 'undo') {
      if (e.what === 'replace')
        return e.detail
          ? t('history.what.replace', { label, detail: e.detail })
          : t('history.what.replaceRemove', { label })
      if (e.what === 'restore') return t('history.what.restore', { title })
      if (te(`history.what.${e.what}`))
        return t(`history.what.${e.what}`, { label, detail: e.detail ?? '', title })
    }
    if (e.ops.length === 1) return describeOp(e.ops[0]!)
    return t('history.what.many', { n: e.ops.length })
  }
  function describeOp(op: HistoryOp): string {
    switch (op.kind) {
      case 'text':
        if (op.alt) return t('history.what.typingAlternative', { title: op.title })
        return t(op.typing ? 'history.what.typing' : 'history.what.text', { title: op.title })
      case 'alternative':
        return t(`history.what.alt.${op.action}`, { name: op.name, title: op.title })
      case 'meta':
        return t('history.what.meta', { title: op.title })
      case 'rename':
        return t('history.what.rename', { before: op.before, after: op.after })
      case 'move':
        return t(
          op.from.parent === op.to.parent ? 'history.what.moveWithin' : 'history.what.move',
          { title: op.title, folder: op.to.title },
        )
      case 'arrange':
        return t('history.what.arrange', { folder: op.title })
      case 'create':
        return t(op.nodeKind === 'folder' ? 'history.what.createFolder' : 'history.what.create', {
          title: op.title,
        })
      case 'trash':
        return t('history.what.trash', { title: op.title })
      case 'entry':
        return t(
          op.before === null
            ? 'history.what.entryNew'
            : op.after === null
              ? 'history.what.entryTrash'
              : 'history.what.entry',
          { title: op.title },
        )
      case 'reading':
        return t('history.what.reading', { title: op.title })
      case 'whiteboard':
        return t('history.what.whiteboard', { title: op.title })
      case 'template':
        return t('history.what.templateFiles', { label: op.title })
    }
  }

  function who(e: HistoryEntry): string {
    if (e.source === 'shiro') return t('history.who.shiro')
    if (e.source === 'plugin') return e.label ?? t('history.who.plugin')
    if (e.source === 'agent') return e.label?.split(':')[0] ?? t('history.who.agent')
    return isOthers(e) ? e.by! : t('history.who.me')
  }

  function words(list: HistoryEntry[]): string {
    const n = list.reduce((sum, e) => sum + historyWords(e), 0)
    if (!n) return ''
    return n > 0 ? t('history.added', { n }, n) : t('history.removed', { n: -n }, -n)
  }
  function count(e: HistoryEntry): string {
    const n = historyItems(e).length
    if (n < 2) return ''
    return fiction.value ? t('history.scenes', { n }, n) : t('history.sections', { n }, n)
  }

  const icons = {
    text: Type,
    meta: Pencil,
    rename: Pencil,
    move: FolderInput,
    arrange: FolderInput,
    create: FilePlus,
    trash: Trash2,
    alternative: Layers,
    entry: Pencil,
    reading: Sparkles,
    whiteboard: Presentation,
    template: LayoutTemplate,
  }
  function icon(e: HistoryEntry) {
    if (e.source === 'shiro' || e.what === 'shiroUndo') return Sparkles
    if (e.source === 'plugin') return Puzzle
    if (e.what === 'template') return LayoutTemplate
    if (e.source === 'agent') return Bot
    return icons[e.ops[0]?.kind ?? 'text']
  }

  // ---------------------------------------------------------------- details

  /** Per text op, the changed paragraphs; loaded when the entry is opened. */
  const previews = shallowRef(new Map<HistoryOp, DiffBlock[] | null>())
  async function loadPreviews(list: HistoryEntry[]) {
    const v = workspace.vault
    if (!v) return
    const next = new Map(previews.value)
    for (const e of list)
      for (const op of e.ops) {
        if (op.kind !== 'text' || next.has(op)) continue
        const texts = await v.history.texts(op)
        next.set(
          op,
          texts
            ? diffText(texts.before, texts.after).blocks.filter((b) => b.kind === 'changed')
            : null,
        )
      }
    previews.value = next
  }
  /** Unchanged words around a change, cut to a few on each side. */
  function around(text: string, side: 'before' | 'after' | 'both'): string {
    const max = 60
    if (text.length <= max * 2) return text
    if (side === 'before') return `…${text.slice(-max)}`
    if (side === 'after') return `${text.slice(0, max)}…`
    return `${text.slice(0, max)} … ${text.slice(-max)}`
  }
  function opLine(op: HistoryOp): string[] {
    if (op.kind === 'whiteboard')
      return op.cards
        ? [
            op.cards > 0
              ? t('history.cardsAdded', { n: op.cards }, op.cards)
              : t('history.cardsRemoved', { n: -op.cards }, -op.cards),
          ]
        : []
    if (op.kind !== 'meta') return []
    return op.changes.map((c) => {
      const field = te(`scene.${c.key}`) ? t(`scene.${c.key}`) : c.key
      if (!('to' in c) || c.to === '' || c.to === null) return t('history.fieldCleared', { field })
      const value = Array.isArray(c.to) ? c.to.join(', ') : String(c.to)
      return t('history.field', {
        field,
        value: value.length > 80 ? `${value.slice(0, 80)}…` : value,
      })
    })
  }

  // ---------------------------------------------------------------- undo and redo

  /** Undoes the changes given, newest first; says how it went once, for all of them. */
  async function undo(list: HistoryEntry[], redo = false) {
    const v = workspace.vault
    if (!v || busy.value || !list.length) return
    busy.value = true
    said.value = ''
    let kept = 0
    let missing = 0
    let none = 0
    try {
      // Typing still waiting to be saved goes in first, so the undo merges with it.
      await saveEverything()
      for (const e of list) {
        const r = await undoHistory(v, e.id, { world: workspace.world })
        // Text the undo brought back brings its images back too (never lose a file, C4).
        if (r.entry) await healScenes(e.ops.map((o) => o.node))
        if (!r.entry) none++
        kept += r.kept ?? 0
        missing += r.missing ?? 0
        if (e.ops.some((o) => o.kind === 'alternative' || (o.kind === 'text' && o.alt)))
          await alternatives.changed()
        if (e.ops.some((o) => o.kind === 'entry')) workspace.touchWorld()
        if (e.ops.some((o) => o.kind === 'whiteboard')) workspace.canvasVersion++
        // A template's structures went with it (docs/templates/README.md, “History”).
        if (e.ops.some((o) => o.kind === 'template')) await structures.reload()
      }
      if (none === list.length) said.value = t('history.nothing')
      else if (kept) said.value = t('history.doneKept', { n: kept }, kept)
      else if (missing) said.value = t('history.doneMissing', { n: missing }, missing)
      else said.value = redo ? t('history.redone') : t('history.done')
      workspace.touch()
      workspace.textChange++
    } catch {
      said.value = t('history.failed')
    } finally {
      busy.value = false
      await load()
    }
  }
  /** An undone entry's Redo undoes the undo. */
  function redo(e: HistoryEntry) {
    const u = e.undoneBy ? byId.value.get(e.undoneBy) : undefined
    if (u) void undo([u], true)
  }

  return {
    filter,
    entries,
    shown,
    groups,
    hasOthers,
    busy,
    said,
    byId,
    describe,
    describeOp,
    who,
    words,
    count,
    icon,
    previews,
    loadPreviews,
    around,
    opLine,
    undo,
    redo,
  }
}

export const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}
