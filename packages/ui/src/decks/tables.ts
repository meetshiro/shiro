import { startTable, type DeckEdition, type TableLayout } from '@shiro/core'
import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDecksStore } from '../stores/decks'

const newId = () => Math.random().toString(36).slice(2, 10)

/**
 * The tables of one deck (docs/decks.md, "The table"): several per deck, kept on this device, one
 * of them open. Each change can be undone (50 steps, this sitting). The 3D table and the flat
 * spine both play on the open one.
 */
export function useDeckTables(deckId: Ref<string>, edition: Ref<DeckEdition>) {
  const decks = useDecksStore()
  const { t } = useI18n()
  const saved = computed(() => decks.table(deckId.value))

  /** Every table, with a first one made from the old flat spine, or fresh. */
  const tables = computed<TableLayout[]>(() => {
    const s = saved.value
    if (s.tables?.length) return s.tables
    const first = startTable(edition.value, 'first', t('decks.table.first'), 0)
    return [s.spine?.length ? { ...first, line: s.spine } : first]
  })
  const layout = computed<TableLayout>(
    () => tables.value.find((x) => x.id === saved.value.current) ?? tables.value[0]!,
  )

  const past = ref<TableLayout[][]>([])
  const ahead = ref<TableLayout[][]>([])
  function keep(list: TableLayout[], current = layout.value.id, remember = true) {
    if (remember) {
      past.value = [...past.value.slice(-49), tables.value]
      ahead.value = []
    }
    decks.setTable(deckId.value, { tables: list, current })
  }

  /** Puts the open table's new state in place of the old one. */
  const set = (l: TableLayout) =>
    keep(
      tables.value.map((x) => (x.id === l.id ? l : x)),
      l.id,
    )
  const open = (id: string) => keep(tables.value, id, false)
  function create(name: string) {
    const l = startTable(edition.value, newId(), name, Date.now())
    keep([...tables.value, l], l.id)
  }
  function duplicate() {
    const l = {
      ...layout.value,
      id: newId(),
      name: t('decks.table.copyOf', { name: layout.value.name }),
      at: Date.now(),
    }
    keep([...tables.value, l], l.id)
  }
  const rename = (name: string) => set({ ...layout.value, name: name.trim() || layout.value.name })
  function remove() {
    if (tables.value.length < 2) return
    const list = tables.value.filter((x) => x.id !== layout.value.id)
    keep(list, list[0]!.id)
  }
  function undo() {
    const prev = past.value.at(-1)
    if (!prev) return
    past.value = past.value.slice(0, -1)
    ahead.value = [...ahead.value, tables.value]
    decks.setTable(deckId.value, { tables: prev, current: layout.value.id })
  }
  function redo() {
    const next = ahead.value.at(-1)
    if (!next) return
    ahead.value = ahead.value.slice(0, -1)
    past.value = [...past.value, tables.value]
    decks.setTable(deckId.value, { tables: next, current: layout.value.id })
  }

  return {
    tables,
    layout,
    set,
    open,
    create,
    duplicate,
    rename,
    remove,
    undo,
    redo,
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => ahead.value.length > 0),
  }
}
