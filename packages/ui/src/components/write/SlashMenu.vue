<script setup lang="ts">
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDock } from '../../composables/useDock'
import { useMoreBelow } from '../../composables/useMoreBelow'
import { pageRect, pageWindow } from '../../uiZoom'
import {
  browseRows,
  filterCommands,
  matchRange,
  rowGroup,
  type SlashCommand,
  type SlashFamily,
  type SlashRow,
} from './slashCommands'

// The slash menu at the caret (AI spec section 3.1). The word after the slash is typed in the
// text, so the menu never takes the focus: the editor hands it the arrows, Enter, Tab and Escape.
//
// Before anything is typed it is a short list by intent, families folded into submenus, with the
// description under each title. On an empty line a bar leads: Text, the headings,
// quotes and lists, one key each. Once a word is typed it is a flat list of matches, best first,
// each with its group, the families opened out.
//
// With a phone's keyboard up it is a tray docked on the keyboard, in the place of the keyboard bar:
// full width, one line a row (the lit row, the one Return picks, says what it does), no legend of
// keys, a family opening as a page of its own, the last commands used first, and the typed word
// in its head.
const props = defineProps<{
  commands: SlashCommand[]
  families?: Record<string, SlashFamily>
  query: string
  /**
   * The caret's box, to open under it (or above it near the bottom of the window). In the page's
   * own pixels: the editor reads it through uiZoom.
   */
  at: { x: number; top: number; bottom: number }
  /** The slash is alone on its line: the bar turns the line into a heading, a quote, a list. */
  emptyLine?: boolean
  /** An on-screen keyboard's height: the menu docks on it as a tray, full width. */
  dock?: number
}>()
const emit = defineEmits<{ pick: [c: SlashCommand]; close: [] }>()
const { t } = useI18n()

const searching = computed(() => !!props.query.trim())
const docked = computed(() => (props.dock ?? 0) > 0)

/** The commands used last, most recent first, kept on this device for the tray's first row. */
const RECENT_KEY = 'shiro.slash.recent'
function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function pick(c: SlashCommand) {
  try {
    const ids = [c.id, ...readRecent().filter((id) => id !== c.id)].slice(0, 8)
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids))
  } catch {
    // Private browsing: no recents, the command still runs.
  }
  emit('pick', c)
}
const bar = computed(() =>
  !searching.value && props.emptyLine ? props.commands.filter((c) => c.bar) : [],
)
/** The tray's first row before anything is typed: up to four commands used last, here. */
const recent = computed(() => {
  if (!docked.value || searching.value) return []
  const onBar = new Set(bar.value.map((c) => c.id))
  return readRecent()
    .map((id) => props.commands.find((c) => c.id === id))
    .filter((c): c is SlashCommand => !!c && !onBar.has(c.id))
    .slice(0, 4)
})
const rows = computed<SlashRow[]>(() =>
  searching.value
    ? filterCommands(props.commands, props.query).map((c) => ({
        kind: 'command' as const,
        id: c.id,
        command: c,
      }))
    : browseRows(props.commands, props.families ?? {}, { bar: bar.value.length > 0 }),
)

/** Where the arrows are: the bar, the list, or the open family's submenu. */
const zone = ref<'bar' | 'list' | 'sub'>('list')
const index = ref(0)
const barIndex = ref(0)
const subIndex = ref(0)
/** The index of the family row whose submenu is open, by the arrows or the pointer. */
const open = ref<number | null>(null)
watch(
  () => props.query,
  () => {
    zone.value = 'list'
    index.value = 0
    open.value = null
  },
)
watch(index, (i) => {
  if (open.value !== null && open.value !== i) open.value = null
})

const openRow = computed(() => {
  const r = open.value === null ? undefined : rows.value[open.value]
  return r?.kind === 'family' ? r : undefined
})
const subItems = computed(() => openRow.value?.members ?? [])

/** What the arrows are on: a command, or a family row. */
const active = computed<SlashCommand | SlashRow | undefined>(() => {
  if (zone.value === 'bar') return bar.value[barIndex.value]
  if (zone.value === 'sub') return subItems.value[subIndex.value]
  return rows.value[index.value]
})

const optionId = (id: string) => `slash-${id.replace(/[^\w-]/g, '-')}`
/** The id of the highlighted row, for the editor's aria-activedescendant. */
const activeId = computed(() => {
  const a = active.value
  return a ? optionId(a.id) : null
})
/** The lists the editor controls: the menu, and the submenu while one is open. */
const controls = computed(() => (openRow.value ? 'slash-menu slash-submenu' : 'slash-menu'))

const list = ref<HTMLElement>()
const menu = ref<HTMLElement>()
useDock(menu, docked)
const sub = ref<HTMLElement>()
/** Rows hidden below the fold: the foot fades the last ones out. */
const more = useMoreBelow(list)
watch([index, barIndex, subIndex, zone], async () => {
  await nextTick()
  const root = zone.value === 'sub' ? sub.value : list.value
  root?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
})

const WIDTH = 320
const SUB_WIDTH = 280
const HEIGHT = 440
const place = computed(() => {
  if (docked.value) return { bottom: `${props.dock}px` }
  const win = pageWindow()
  const below = props.at.bottom + 6 + HEIGHT < win.height
  return {
    left: `${Math.max(8, Math.min(props.at.x, win.width - WIDTH - 8))}px`,
    ...(below
      ? { top: `${props.at.bottom + 6}px` }
      : { bottom: `${win.height - props.at.top + 6}px` }),
  }
})

/**
 * The submenu beside its row: on the right, on the left when the window ends first, and over the
 * menu itself when neither side has room (a phone).
 */
const subPlace = ref<{ side: 'right' | 'left' | 'over'; top: number }>({ side: 'right', top: 0 })
watch(open, async (i) => {
  if (i === null) return
  await nextTick()
  placeSub(i)
})
function placeSub(i: number) {
  const box = menu.value ? pageRect(menu.value) : null
  const row = list.value?.querySelector<HTMLElement>(`#${optionId(rows.value[i]!.id)}`)
  if (!box || !row) return
  const win = pageWindow()
  const side = docked.value
    ? 'over'
    : box.right + 4 + SUB_WIDTH <= win.width - 8
      ? 'right'
      : box.left - 4 - SUB_WIDTH >= 8
        ? 'left'
        : 'over'
  const height = sub.value?.offsetHeight ?? 0
  const top = pageRect(row).top - box.top - 6
  subPlace.value = {
    side,
    top: side === 'over' ? 0 : Math.max(0, Math.min(top, win.height - box.top - height - 8)),
  }
}

function openFamily(i: number, focus: boolean) {
  open.value = i
  index.value = i
  if (focus) {
    zone.value = 'sub'
    subIndex.value = 0
  }
}
function closeFamily() {
  open.value = null
  zone.value = 'list'
}
function choose(r: SlashRow, i: number) {
  if (r.kind === 'family') openFamily(i, true)
  else pick(r.command)
}

/** Keys from the editor while the menu is open; true when the menu used it. */
function onKey(e: KeyboardEvent): boolean {
  const n = rows.value.length
  const step = (i: number, by: number, count: number) => (i + by + count) % count
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const by = e.key === 'ArrowDown' ? 1 : -1
    if (zone.value === 'sub') subIndex.value = step(subIndex.value, by, subItems.value.length)
    else if (zone.value === 'bar') {
      zone.value = 'list'
      index.value = by > 0 ? 0 : Math.max(n - 1, 0)
    } else if (
      bar.value.length &&
      ((by < 0 && index.value === 0) || (by > 0 && index.value === n - 1))
    )
      zone.value = 'bar'
    else if (n) index.value = step(index.value, by, n)
    return true
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    const by = e.key === 'ArrowRight' ? 1 : -1
    if (zone.value === 'bar') {
      barIndex.value = step(barIndex.value, by, bar.value.length)
      return true
    }
    if (zone.value === 'sub') {
      if (by < 0) closeFamily()
      return true
    }
    const r = rows.value[index.value]
    if (by > 0 && r?.kind === 'family') {
      openFamily(index.value, true)
      return true
    }
    return false
  }
  if (e.key === 'Home' || e.key === 'End') {
    const last = e.key === 'End'
    if (zone.value === 'sub') subIndex.value = last ? subItems.value.length - 1 : 0
    else if (zone.value === 'bar') barIndex.value = last ? bar.value.length - 1 : 0
    else if (n) index.value = last ? n - 1 : 0
    else return false
    return true
  }
  if (e.key === 'Enter' || e.key === 'Tab') {
    const a = active.value
    // Nothing matches: Enter goes on as a new line, the slash stays as typed.
    if (!a) {
      emit('close')
      return false
    }
    if (zone.value === 'list') choose(a as SlashRow, index.value)
    else pick(a as SlashCommand)
    return true
  }
  if (e.key === 'Escape') {
    if (zone.value === 'sub') closeFamily()
    else emit('close')
    return true
  }
  // A space after a word that matches nothing: the writer is writing, not choosing.
  if (e.key === ' ' && !n) emit('close')
  return false
}

const firstOfGroup = (i: number) =>
  !searching.value && (i === 0 || rowGroup(rows.value[i]!) !== rowGroup(rows.value[i - 1]!))
/** The title cut around the typed word, to underline it. */
function parts(title: string) {
  const at = searching.value ? matchRange(title, props.query) : null
  return at
    ? { before: title.slice(0, at[0]), hit: title.slice(at[0], at[1]), after: title.slice(at[1]) }
    : { before: title, hit: '', after: '' }
}
/** A Markdown shortcut short enough to sit beside the title; longer ones show at the foot. */
const shortcut = (c: SlashCommand) =>
  !c.hint && c.markdown && c.markdown.length <= 3 ? c.markdown : ''
/** The highlighted command's longer Markdown shortcut, for the foot. */
const longShortcut = computed(() => {
  const a = active.value
  const c = !a ? undefined : !('kind' in a) ? a : a.kind === 'command' ? a.command : undefined
  return c && !c.hint && c.markdown && !shortcut(c) ? c.markdown : ''
})
// A long shortcut can take the foot to two lines: keep the highlighted row, and its submenu, in view.
watch(longShortcut, async () => {
  await nextTick()
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  if (open.value !== null) placeSub(open.value)
})

// Docked on a phone there is no pointer to follow: a tap's own mousemove would open a family's
// page under the finger, and the tap would land on the row there.
function hoverRow(r: SlashRow, i: number) {
  if (docked.value) return
  zone.value = 'list'
  index.value = i
  if (r.kind === 'family' && open.value !== i) openFamily(i, false)
}
function hoverSub(i: number) {
  if (docked.value) return
  zone.value = 'sub'
  subIndex.value = i
}
function hoverBar(i: number) {
  if (docked.value) return
  zone.value = 'bar'
  barIndex.value = i
}

defineExpose({ onKey, activeId, controls })
</script>

<template>
  <Teleport to="body">
    <div
      ref="menu"
      class="slash-menu"
      :class="{ docked }"
      :style="place"
      data-testid="slash-menu"
      @mousedown.prevent
    >
      <header v-if="docked && searching" class="typed">
        <code>/{{ query.trim() }}</code>
        <button type="button" :aria-label="t('slash.close')" @click="emit('close')">
          <X :size="18" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </header>
      <ul id="slash-menu" ref="list" role="listbox" :aria-label="t('slash.label')">
        <li v-if="recent.length" class="recent" role="group" :aria-label="t('slash.recent')">
          <span class="group" aria-hidden="true">{{ t('slash.recent') }}</span>
          <span class="chips">
            <span
              v-for="c in recent"
              :id="optionId(`recent-${c.id}`)"
              :key="c.id"
              role="option"
              aria-selected="false"
              :aria-description="c.description"
              class="chip"
              @click="pick(c)"
            >
              <component :is="c.icon" :size="15" :stroke-width="1.6" aria-hidden="true" />
              {{ c.title }}
            </span>
          </span>
        </li>
        <li v-if="bar.length" class="bar" role="group" :aria-label="t('slash.bar')">
          <span class="group" aria-hidden="true">{{ t('slash.bar') }}</span>
          <span class="bar-buttons">
            <span
              v-for="(c, i) in bar"
              :id="optionId(c.id)"
              :key="c.id"
              role="option"
              :aria-selected="zone === 'bar' && i === barIndex"
              :aria-label="c.title"
              :aria-description="c.description"
              :title="c.title"
              class="bar-button"
              @mousemove="hoverBar(i)"
              @click="pick(c)"
            >
              <component :is="c.icon" :size="17" :stroke-width="1.6" aria-hidden="true" />
            </span>
          </span>
        </li>
        <template v-for="(r, i) in rows" :key="r.id">
          <li v-if="firstOfGroup(i)" class="group" role="presentation">
            {{ t(`slash.groups.${rowGroup(r)}`) }}
          </li>
          <li
            v-if="r.kind === 'family'"
            :id="optionId(r.id)"
            role="option"
            aria-haspopup="listbox"
            :aria-expanded="open === i"
            :aria-selected="zone !== 'bar' && i === index"
            :aria-description="r.family.description"
            :class="{ opened: open === i }"
            @mousemove="hoverRow(r, i)"
            @click="openFamily(i, true)"
          >
            <component
              :is="r.family.icon"
              :size="16"
              :stroke-width="1.6"
              class="icon"
              aria-hidden="true"
            />
            <span class="label">
              <span class="title">{{ r.family.title }}</span>
              <span
                v-if="r.family.description && (!docked || (zone !== 'bar' && i === index))"
                class="description"
                >{{ r.family.description }}</span
              >
            </span>
            <span class="count" aria-hidden="true">{{ r.members.length }}</span>
            <ChevronRight :size="14" :stroke-width="2" class="chevron" aria-hidden="true" />
          </li>
          <li
            v-else
            :id="optionId(r.id)"
            role="option"
            :aria-selected="zone === 'list' && i === index"
            :aria-description="r.command.description"
            @mousemove="hoverRow(r, i)"
            @click="pick(r.command)"
          >
            <component
              :is="r.command.icon"
              :size="16"
              :stroke-width="1.6"
              class="icon"
              aria-hidden="true"
            />
            <span class="label">
              <span class="title"
                >{{ parts(r.command.title).before
                }}<mark v-if="parts(r.command.title).hit">{{ parts(r.command.title).hit }}</mark
                >{{ parts(r.command.title).after }}</span
              >
              <span
                v-if="r.command.description && (!docked || (zone === 'list' && i === index))"
                class="description"
                >{{ r.command.description }}</span
              >
            </span>
            <kbd v-if="r.command.hint">{{ r.command.hint }}</kbd>
            <code v-else-if="shortcut(r.command)" :title="t('slash.markdown')">{{
              shortcut(r.command)
            }}</code>
            <span v-if="searching && !docked" class="where" aria-hidden="true">{{
              t(`slash.groups.${r.command.group}`)
            }}</span>
          </li>
        </template>
        <li v-if="!rows.length" class="empty" role="presentation">
          <b>{{ t('slash.none', { query: query.trim() }) }}</b>
          <span>{{ t('slash.noneHint') }}</span>
        </li>
      </ul>

      <ul
        v-if="openRow"
        id="slash-submenu"
        ref="sub"
        role="listbox"
        class="submenu"
        :class="subPlace.side"
        :style="subPlace.side === 'over' ? undefined : { top: `${subPlace.top}px` }"
        :aria-label="openRow.family.title"
      >
        <li v-if="subPlace.side === 'over'" class="back" role="presentation" @click="closeFamily">
          <ChevronLeft :size="14" :stroke-width="2" aria-hidden="true" />
          {{ openRow.family.title }}
        </li>
        <li
          v-for="(c, i) in subItems"
          :id="optionId(c.id)"
          :key="c.id"
          role="option"
          :aria-selected="zone === 'sub' && i === subIndex"
          :aria-description="c.description"
          @mousemove="hoverSub(i)"
          @click="pick(c)"
        >
          <component :is="c.icon" :size="16" :stroke-width="1.6" class="icon" aria-hidden="true" />
          <span class="label">
            <span class="title">{{ c.title }}</span>
            <span
              v-if="c.description && (!docked || (zone === 'sub' && i === subIndex))"
              class="description"
              >{{ c.description }}</span
            >
          </span>
          <kbd v-if="c.hint">{{ c.hint }}</kbd>
          <code v-else-if="shortcut(c)" :title="t('slash.markdown')">{{ shortcut(c) }}</code>
        </li>
      </ul>

      <footer :class="{ fade: more }">
        <p v-if="!docked" class="keys key-legend" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd>{{ t('slash.keys.move') }}</span>
          <span v-if="zone === 'bar'"><kbd>←</kbd><kbd>→</kbd>{{ t('slash.keys.move') }}</span>
          <span v-else-if="zone === 'sub'"><kbd>←</kbd>{{ t('slash.keys.back') }}</span>
          <span v-else-if="openRow || rows[index]?.kind === 'family'"
            ><kbd>→</kbd>{{ t('slash.keys.open') }}</span
          >
          <span><kbd>↵</kbd>{{ t('slash.keys.choose') }}</span>
          <code v-if="longShortcut" class="markdown" :title="t('slash.markdown')">{{
            longShortcut
          }}</code>
        </p>
      </footer>
    </div>
  </Teleport>
</template>

<style scoped>
.slash-menu {
  position: fixed;
  z-index: 46;
  display: flex;
  flex-direction: column;
  width: min(320px, calc(100 * var(--vw) - 32px));
  max-height: 440px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
ul {
  margin: 0;
  padding: 6px;
  overflow-y: auto;
  list-style: none;
}
#slash-menu {
  flex: 1;
  min-height: 0;
  /* The row the arrows reach clears the fade at the foot. */
  scroll-padding-bottom: 20px;
}
.group {
  display: block;
  padding: 8px 8px 4px;
  font: var(--type-ui-caption);
  line-height: 1.4;
  color: var(--ink-faint);
}
.group:first-child {
  padding-top: 2px;
}
[role='option'] {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  padding: 5px 8px;
  border-radius: var(--radius-md);
  cursor: default;
}
[role='option'][aria-selected='true'],
[role='option'].opened {
  background: var(--hover);
}
.icon {
  flex: none;
  color: var(--ink-muted);
}
[role='option'][aria-selected='true'] .icon {
  color: var(--ink);
}
.label {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.title,
.description {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.description {
  font: var(--type-ui-caption);
  font-weight: 400;
  line-height: 16px;
  color: var(--ink-faint);
}
[role='option'][aria-selected='true'] .description {
  color: var(--ink-muted);
}
mark {
  background: none;
  color: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-decoration-color: var(--focus);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}
[role='option'] > kbd {
  flex: none;
  font: var(--type-ui-caption);
  font-weight: 400;
  line-height: 1;
  color: var(--ink-faint);
}
code {
  flex: none;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--sheet-sunken);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 16px;
  color: var(--ink-muted);
}
.count {
  font: var(--type-ui-caption);
  font-weight: 400;
  color: var(--ink-faint);
}
.chevron {
  flex: none;
  margin-left: -4px;
  color: var(--ink-faint);
}
.where {
  flex: none;
  min-width: 48px;
  font: var(--type-ui-caption);
  font-weight: 400;
  text-align: right;
  color: var(--ink-faint);
}

/* On an empty line: the bar that turns the line into a heading, a quote or a list. */
.bar {
  margin: 0 0 4px;
  padding: 0 0 6px;
  border-bottom: 1px solid var(--line);
}
.bar .group {
  padding-top: 2px;
}
.bar-buttons {
  display: flex;
  gap: 2px;
  padding: 0 2px;
}
.bar-button {
  flex: 1;
  justify-content: center;
  min-height: 32px;
  max-width: 36px;
  padding: 0;
  color: var(--ink-muted);
}
.bar-button[aria-selected='true'] {
  color: var(--ink);
}

/* A family's submenu, beside its row. */
.submenu {
  position: absolute;
  z-index: 1;
  width: 280px;
  max-height: 360px;
  border-radius: var(--radius-card);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.submenu.right {
  left: calc(100% + 4px);
}
.submenu.left {
  right: calc(100% + 4px);
}
.submenu.over {
  inset: 0;
  width: auto;
  max-height: none;
}
.back {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
  cursor: pointer;
}

/* Docked on a phone's keyboard: a tray the width of the screen, in the keyboard bar's place. */
.slash-menu.docked {
  z-index: 50;
  left: 0;
  right: 0;
  width: auto;
  height: min(264px, calc(var(--viewport-height, 100svh) * 0.5));
  max-height: none;
  padding: 0 env(safe-area-inset-right, 0) 0 env(safe-area-inset-left, 0);
  border-radius: 0;
  box-shadow:
    0 -1px 0 var(--line),
    0 -8px 20px color-mix(in srgb, var(--ink) 6%, transparent);
}
.docked ul {
  padding: 4px 8px 8px;
}
.docked [role='option'] {
  min-height: 40px;
}
/* Only the lit row has its description, so it is never cut. */
.docked .description {
  white-space: normal;
}
.docked .bar-button {
  max-width: none;
  min-height: 40px;
  background: var(--sheet-sunken);
}
.docked .bar-buttons {
  gap: 6px;
}
.docked .submenu.over {
  border-radius: 0;
  box-shadow: none;
}
.docked .back {
  min-height: 40px;
  font: var(--type-ui-body-strong, var(--type-ui-body));
  color: var(--ink);
}
.typed {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px 2px 16px;
}
.typed code {
  max-width: none;
  font-size: 13px;
}
.typed button {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: 36px;
  margin-left: auto;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
}
.recent {
  margin: 0 0 4px;
}
.chips {
  display: flex;
  gap: 6px;
  padding: 0 2px 4px;
  overflow-x: auto;
  scrollbar-width: none;
}
.chip {
  flex: none;
  gap: 6px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  white-space: nowrap;
}
.chip .lucide {
  color: var(--ink-muted);
}

.empty {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  color: var(--ink-muted);
}
.empty b {
  font-weight: 500;
  color: var(--ink);
}
/* No rule above the foot: while rows go on below, the list fades out into the sheet. */
footer {
  position: relative;
}
footer::before {
  content: '';
  position: absolute;
  inset: auto 0 100%;
  height: 28px;
  background: linear-gradient(to bottom, transparent, var(--sheet));
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--dur-press) var(--ease);
}
footer.fade::before {
  opacity: 1;
}
.keys {
  padding: 6px 12px 10px;
}
.keys .markdown {
  max-width: none;
  margin-left: auto;
}
</style>
