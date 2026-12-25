<script setup lang="ts">
import { allNotes, canEdit, fold, type EntryKind } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useBoard } from '../../composables/useBoard'
import {
  isBlankTab,
  lensOfTab,
  tabKey,
  useDeskTabs,
  type TabTarget,
} from '../../composables/useDeskTabs'
import { useNewDoc } from '../../composables/useNewDoc'
import { useProjectRole } from '../../composables/useProjectRole'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import { useNotebookName } from '../../composables/useNotebookName'

// The new tab's picker (a blank tab's Go to, Cmd+O): one field finds a scene, a note, several
// scenes as one text (the whole book, a chapter, a collection), an entry, a media board or one of
// World's pages to open in a new tab, or makes a new one there; opened from a blank tab, it fills
// that tab. What belongs to the lens in view comes first; the new things come last, named after
// what was typed.
const open = defineModel<boolean>('open', { required: true })
const { t, te } = useI18n()
const notebookName = useNotebookName()
const workspace = useWorkspaceStore()
const tabs = useDeskTabs()
const w = useWorld()
const role = useProjectRole()
const { collections } = useBoard()

const query = ref('')
const active = ref(0)
const input = ref<HTMLInputElement>()

type Group = 'scenes' | 'texts' | 'notes' | 'entries' | 'boards' | 'pages' | 'new'
interface Option {
  key: string
  group: Group
  title: string
  detail: string
  run: () => void | Promise<void>
}

const named = computed(() => query.value.trim())
const route = useRoute()
const worldFirst = computed(() => {
  const c = tabs.current.value
  // A blank tab stays in the lens it was opened in.
  if (c && isBlankTab(c)) return route.params.lens === 'world' || route.params.lens === 'research'
  return !!c && lensOfTab(c) === 'world'
})

function openTarget(target: TabTarget) {
  void tabs.open(tabKey(target), { newTab: true })
}

const found = computed<Option[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  if (!v) return []
  const docs: Option[] = []
  for (const s of v.scenes())
    docs.push({
      key: s.id,
      group: 'scenes',
      title: s.title || t('write.untitled'),
      detail: v.parentOf(s.id)?.title ?? '',
      run: () => openTarget({ kind: 'doc', id: s.id }),
    })
  // Several scenes as one text: the whole book, each collection.
  const texts: { target: TabTarget & { kind: 'text' }; title: string }[] = [
    { target: { kind: 'text', scope: 'book' }, title: t('continuous.wholeBook') },
    ...collections.value.map((c) => ({
      target: { kind: 'text' as const, scope: `collection:${c.id}` as const },
      title: t('continuous.wholeCollection', { name: c.name }),
    })),
  ]
  if (v.scenes().length)
    for (const x of texts)
      docs.push({
        key: tabKey(x.target),
        group: 'texts',
        title: x.title,
        detail: '',
        run: () => openTarget(x.target),
      })
  for (const n of allNotes(v.notes))
    docs.push({
      key: n.id,
      group: 'notes',
      title: n.title || t('notes.untitled'),
      detail: v.parentOf(n.id)?.id === v.notes.id ? '' : (v.parentOf(n.id)?.title ?? ''),
      run: () => openTarget({ kind: 'doc', id: n.id }),
    })
  const world: Option[] = []
  const wd = workspace.world
  if (wd) {
    for (const e of wd.list())
      world.push({
        key: `entry:${e.id}`,
        group: 'entries',
        title: e.name,
        detail: te(`world.kind.${e.kind}`) ? t(`world.kind.${e.kind}`) : e.kind,
        run: () => openTarget({ kind: 'entry', id: e.id }),
      })
    for (const b of wd.boards)
      world.push({
        key: `board:${b.id}`,
        group: 'boards',
        title: b.name,
        detail: '',
        run: () => openTarget({ kind: 'board', id: b.id }),
      })
    const pages = (
      [
        ['map', t('world.map.title')],
        ['continuity', t('world.continuity.title')],
        ['trackers', t('world.trackers.title')],
        ['threads', t('world.threadsPage.title')],
        ['queue', t('world.scan.queue')],
        ['style', t('world.kinds.style')],
      ] as const
    ).filter(([view]) => tabs.exists(`view:${view}`))
    for (const [view, title] of pages)
      world.push({
        key: `view:${view}`,
        group: 'pages',
        title,
        detail: '',
        run: () => openTarget({ kind: 'view', view }),
      })
  }
  const all = worldFirst.value ? [...world, ...docs] : [...docs, ...world]
  const q = fold(named.value)
  return all.filter((o) => !q || fold(`${o.title} ${o.detail}`).includes(q))
})

// ---------------------------------------------------------------- new things

/** Who may only read, comment or suggest makes nothing new here. */
const canMake = computed(() => canEdit(role.access.value.role))

const { newScene: makeScene, newNote: makeNote } = useNewDoc()
const newScene = () => makeScene(named.value)
const newNote = () => makeNote(named.value)
async function newEntry(kind: EntryKind) {
  const wd = workspace.world
  if (!wd) return
  const e = await wd.create(kind, named.value || t(`world.newName.${kind}`))
  workspace.touchWorld()
  openTarget({ kind: 'entry', id: e.id })
}
async function newBoard() {
  const wd = workspace.world
  if (!wd) return
  const b = await wd.createBoard(named.value || t('world.newName.media'))
  workspace.touchWorld()
  openTarget({ kind: 'board', id: b.id })
}

const making = computed<Option[]>(() => {
  if (!canMake.value || !workspace.vault) return []
  const detail = named.value ? `“${named.value}”` : ''
  const docs: Option[] = [
    { key: 'new:scene', group: 'new', title: t('write.newScene'), detail, run: newScene },
    { key: 'new:note', group: 'new', title: t('notes.newNote'), detail, run: newNote },
  ]
  const world: Option[] = workspace.world
    ? [
        ...w.kinds.value.map((kind) => ({
          key: `new:${kind}`,
          group: 'new' as const,
          title: t(`world.newName.${kind}`),
          detail,
          run: () => newEntry(kind),
        })),
        {
          key: 'new:board',
          group: 'new' as const,
          title: t('world.newName.media'),
          detail,
          run: newBoard,
        },
      ]
    : []
  return worldFirst.value ? [...world, ...docs] : [...docs, ...world]
})

const options = computed(() => [...found.value, ...making.value])

const groups = computed(() => {
  const out: { name: Group; items: { o: Option; index: number }[] }[] = []
  options.value.forEach((o, index) => {
    let g = out.find((x) => x.name === o.group)
    if (!g) out.push((g = { name: o.group, items: [] }))
    g.items.push({ o, index })
  })
  return out
})
const groupName = (g: Group) => (g === 'entries' ? notebookName.value : t(`tabs.groups.${g}`))

watch(query, () => (active.value = 0))
watch(
  open,
  async (o) => {
    if (!o) return
    query.value = ''
    active.value = 0
    await nextTick()
    input.value?.focus()
  },
  { immediate: true },
)

function choose(i: number) {
  const o = options.value[i]
  if (!o) return
  open.value = false
  void o.run()
}
function onKey(e: KeyboardEvent) {
  const max = options.value.length
  if (e.key === 'ArrowDown') active.value = (active.value + 1) % Math.max(1, max)
  else if (e.key === 'ArrowUp') active.value = (active.value - 1 + max) % Math.max(1, max)
  else if (e.key === 'Enter') choose(active.value)
  else return
  e.preventDefault()
  void nextTick(() =>
    document.getElementById(`tp-${active.value}`)?.scrollIntoView({ block: 'nearest' }),
  )
}
/** Already a tab: picking it shows that tab. */
const isOpen = (key: string) => !key.startsWith('new:') && tabs.tabs.value.includes(key)
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="picker" :aria-describedby="undefined" data-testid="tab-picker">
        <DialogTitle class="sr-only">{{ t('tabs.new') }}</DialogTitle>
        <input
          ref="input"
          v-model="query"
          class="field"
          role="combobox"
          aria-expanded="true"
          aria-controls="tab-options"
          :aria-activedescendant="options.length ? `tp-${active}` : undefined"
          :aria-label="t('tabs.new')"
          :placeholder="t('tabs.search')"
          spellcheck="false"
          @keydown="onKey"
        />
        <div id="tab-options" class="list" role="listbox" :aria-label="t('beside.results')">
          <div v-for="g in groups" :key="g.name" role="group" :aria-label="groupName(g.name)">
            <p class="group" aria-hidden="true">{{ groupName(g.name) }}</p>
            <div
              v-for="{ o, index } in g.items"
              :id="`tp-${index}`"
              :key="o.key"
              role="option"
              class="row"
              :class="{ on: index === active, make: o.group === 'new' }"
              :aria-selected="index === active"
              @mousemove="active = index"
              @click="choose(index)"
            >
              <span class="title">{{ o.title }}</span>
              <span v-if="isOpen(o.key)" class="badge">{{ t('tabs.isOpen') }}</span>
              <span v-if="o.detail" class="detail">{{ o.detail }}</span>
            </div>
          </div>
          <p v-if="!options.length" class="none" role="status">{{ t('notes.noMatch') }}</p>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.picker {
  position: fixed;
  z-index: 41;
  top: calc(12 * var(--vh));
  left: 50%;
  transform: translateX(-50%);
  width: min(560px, calc(100 * var(--vw) - 32px));
  max-height: calc(70 * var(--vh));
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
  overflow: hidden;
}
.field {
  height: 52px;
  padding: 0 16px;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
}
.field::placeholder {
  color: var(--ink-faint);
}
.list {
  overflow-y: auto;
  padding: 6px;
}
.group {
  margin: 8px 10px 4px;
  font: var(--type-overline);
  color: var(--ink-faint);
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  cursor: pointer;
}
.row.on {
  background: var(--hover);
}
.title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
}
.make .title {
  color: var(--ink-muted);
}
.badge {
  flex: none;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.detail {
  flex: none;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
.none {
  margin: 16px 10px;
  color: var(--ink-faint);
}
</style>
