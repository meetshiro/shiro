<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { canEdit, type EntryKind } from '@shiro/core'
import { FileText, Search, SquarePen, StickyNote, UserRound } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onMounted, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { lensOfTab, parseTab, tabKey, useDeskTabs } from '../../composables/useDeskTabs'
import { useNewDoc } from '../../composables/useNewDoc'
import { useProjectRole } from '../../composables/useProjectRole'
import { useShortcuts } from '../../composables/useShortcuts'
import { useWorld } from '../../composables/useWorld'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useUiStore } from '../../stores/ui'
import { useAiStore } from '../../stores/ai'
import { useWorkspaceStore } from '../../stores/workspace'
import BrandArt from '../base/BrandArt.vue'
import { KIND_ICONS } from '../world/kindIcons'

// A blank tab, as in Obsidian: the + after the tabs and Cmd+T open one. In the middle of the sheet,
// under the heron, one list in three groups says what to do next: Make (a scene, a note, a World
// entry), Open (go to anything in the book, ask Shiro) and Continue (the last scene or note written
// in, the last entry open). Making comes first because that is why the + is pressed: New scene has
// the keyboard focus, so + then Enter makes a scene. Up and Down move through every row, Home and
// End jump to the ends. Whatever opens takes this tab's place (useDeskTabs).
const { t, te } = useI18n()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const role = useProjectRole()
const platform = usePlatform()
const shortcuts = useShortcutsStore()
const tabs = useDeskTabs()
const w = useWorld()
const { newScene, newNote } = useNewDoc()

/** Who may only read, comment or suggest makes nothing new here. */
const canMake = computed(() => !!workspace.vault && canEdit(role.access.value.role))

interface Row {
  id: string
  label: string
  detail?: string
  icon: Component
  keys?: string
  ai?: boolean
  run: () => void
}

const make = computed<Row[]>(() =>
  canMake.value
    ? [
        {
          id: 'scene',
          label: t('write.newScene'),
          icon: SquarePen,
          keys: shortcuts.show('new-scene', platform.mac),
          run: () => void newScene(),
        },
        { id: 'note', label: t('notes.newNote'), icon: StickyNote, run: () => void newNote() },
      ]
    : [],
)
/** New entry opens a menu of the kinds this World or Research makes. */
const canMakeEntry = computed(() => canMake.value && !!workspace.world)
const kinds = computed(() =>
  w.kinds.value.map((kind) => ({
    kind,
    label: t(`world.newName.${kind}`),
    icon: KIND_ICONS[kind],
  })),
)
async function newEntry(kind: EntryKind) {
  const wd = workspace.world
  if (!wd) return
  const e = await wd.create(kind, t(`world.newName.${kind}`))
  workspace.touchWorld()
  void tabs.open(tabKey({ kind: 'entry', id: e.id }), { newTab: true })
}

const ai = useAiStore()
const open = computed<Row[]>(() => [
  {
    id: 'find',
    label: t('tabs.goTo'),
    icon: Search,
    keys: shortcuts.show('tab-find', platform.mac),
    run: () => ui.run('open-tab'),
  },
  // With AI off in the app or the book, there is no chat to open.
  ...(ai.toolsOff
    ? []
    : [
        {
          id: 'shiro',
          label: t('shiro.selection.ask'),
          icon: AiMark,
          keys: shortcuts.show('shiro', platform.mac),
          ai: true,
          run: () => ui.run('ask-shiro'),
        },
      ]),
])

/** The last scene or note written in and the last entry open, when they still exist. */
const resume = computed<Row[]>(() => {
  void workspace.version
  void workspace.worldVersion
  const v = workspace.vault
  const wd = workspace.world
  const out: Row[] = []
  const doc = tabs.lastOf('write') ?? workspace.lastScene
  if (doc && v && lensOfTab(doc) === 'write') {
    const target = parseTab(doc)
    const node = target.kind === 'doc' ? v.node(target.id) : null
    if (node && (node.kind === 'scene' || node.kind === 'note')) {
      const note = node.kind === 'note'
      out.push({
        id: 'last-doc',
        label: node.title || t(note ? 'notes.untitled' : 'write.untitled'),
        detail: t(note ? 'tabs.kindNote' : 'tabs.kindScene'),
        icon: note ? StickyNote : FileText,
        run: () => void tabs.open(doc),
      })
    }
  }
  const entryKey = tabs.lastOf('world')
  if (entryKey && wd) {
    const target = parseTab(entryKey)
    const e = target.kind === 'entry' ? wd.get(target.id) : null
    if (e)
      out.push({
        id: 'last-entry',
        label: e.name,
        detail: te(`world.kind.${e.kind}`) ? t(`world.kind.${e.kind}`) : '',
        icon: KIND_ICONS[e.kind] ?? UserRound,
        run: () => void tabs.open(entryKey),
      })
  }
  return out
})

// Write is not here to take Cmd+N: the blank tab makes the scene itself.
useShortcuts(() => (canMake.value ? { 'new-scene': () => void newScene() } : {}), platform.mac)

const list = ref<HTMLElement>()
const rows = () => [...(list.value?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]

/** Up and Down move through every row of the three groups, wrapping; Home and End jump. */
function onKey(e: KeyboardEvent) {
  const all = rows()
  if (!all.length) return
  const i = all.indexOf(document.activeElement as HTMLElement)
  let next: number
  if (e.key === 'ArrowDown') next = i < 0 ? 0 : (i + 1) % all.length
  else if (e.key === 'ArrowUp') next = i < 0 ? all.length - 1 : (i - 1 + all.length) % all.length
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = all.length - 1
  else return
  // Prevented here, the New entry row's menu does not open on Down: Enter or Space opens it.
  e.preventDefault()
  all[next]?.focus()
}

onMounted(async () => {
  // The keyboard starts on the first row (the + or the tab that opened this one lets it go),
  // unless a field or a dialog has it.
  await nextTick()
  const el = document.activeElement as HTMLElement | null
  const busy =
    !!el &&
    (el.isContentEditable ||
      el.matches('input, textarea, select') ||
      !!el.closest('[role="dialog"], [role="menu"]'))
  if (!busy) rows()[0]?.focus({ preventScroll: true })
})
</script>

<template>
  <div class="blank" data-testid="blank-tab">
    <div ref="list" class="inner" @keydown.capture="onKey">
      <BrandArt name="heron-still" class="heron" />
      <h2 class="sr-only">{{ t('tabs.new') }}</h2>

      <section v-if="make.length || canMakeEntry" class="group" aria-labelledby="blank-make">
        <h3 id="blank-make" class="t-section-title title">{{ t('tabs.groups.make') }}</h3>
        <ul>
          <li v-for="a in make" :key="a.id">
            <button type="button" class="nav-row row" :data-action="a.id" data-row @click="a.run">
              <component :is="a.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="label">{{ a.label }}</span>
              <kbd v-if="a.keys" class="keys-hint">{{ a.keys }}</kbd>
            </button>
          </li>
          <li v-if="canMakeEntry">
            <DropdownMenuRoot>
              <DropdownMenuTrigger class="nav-row row" data-action="entry" data-row>
                <UserRound :size="16" :stroke-width="1.8" aria-hidden="true" />
                <span class="label">{{ t('world.newEntry') }}</span>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="start" :side-offset="6">
                  <DropdownMenuItem
                    v-for="k in kinds"
                    :key="k.kind"
                    class="shiro-menu-item with-icon"
                    :data-testid="`blank-new-${k.kind}`"
                    @select="newEntry(k.kind)"
                  >
                    <component :is="k.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />{{
                      k.label
                    }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </li>
        </ul>
      </section>

      <section class="group" aria-labelledby="blank-open">
        <h3 id="blank-open" class="t-section-title title">{{ t('tabs.groups.open') }}</h3>
        <ul>
          <li v-for="a in open" :key="a.id">
            <button
              type="button"
              class="nav-row row"
              :class="{ ai: a.ai }"
              :data-action="a.id"
              data-row
              @click="a.run"
            >
              <component :is="a.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="label">{{ a.label }}</span>
              <kbd v-if="a.keys" class="keys-hint">{{ a.keys }}</kbd>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="resume.length" class="group" aria-labelledby="blank-continue">
        <h3 id="blank-continue" class="t-section-title title">
          {{ t('tabs.groups.continue') }}
        </h3>
        <ul>
          <li v-for="a in resume" :key="a.id">
            <button type="button" class="nav-row row" :data-action="a.id" data-row @click="a.run">
              <component :is="a.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="label">{{ a.label }}</span>
              <span v-if="a.detail" class="detail">{{ a.detail }}</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.blank {
  flex: 1;
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  display: flex;
  background: var(--sheet);
}
/* Centred on the sheet; `margin: auto` keeps the top reachable when the sheet is short. */
.inner {
  margin: auto;
  width: 100%;
  max-width: 320px;
  padding: var(--space-6) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.heron {
  align-self: center;
  width: 80px;
  height: 76px;
  color: var(--ink);
}
.group ul {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.title {
  margin: 0 0 var(--space-1);
  padding: 0 10px;
  color: var(--ink-muted);
}
.row {
  width: 100%;
  color: var(--ink);
  cursor: pointer;
}
.row:focus-visible {
  background: var(--nav-hover);
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.row[data-state='open'] {
  background: var(--nav-selected);
}
.row.ai > svg {
  color: var(--ai);
}
.label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.detail {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
