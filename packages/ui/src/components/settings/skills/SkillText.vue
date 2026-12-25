<script setup lang="ts">
import { ACCENTS } from '@shiro/core'
import { clearSlashQuery, closeSlashMenu, SlashMenu, type SlashQuery } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  TextQuote,
  type LucideIcon,
} from 'lucide-vue-next'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import RichField from '../../base/RichField.vue'

// A skill's text (its instructions, its short version) written as in Write: the field is a Tiptap
// editor whose value is Markdown, so SKILL.md stays as it is. Selecting text shows a small bar
// (bold, italics, headings, lists, a quote); typing / at the start of a line or after a space
// opens the blocks menu, filtered by the word typed after it. Markdown typed as Markdown (##, -,
// **) formats as it goes. Text the field would flatten (a table, a code block) shows as plain
// text instead, so nothing in a skill is lost.
const props = defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  testid?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [markdown: string] }>()
const { t } = useI18n()

const editor = shallowRef<Editor | null>(null)
const field = ref<InstanceType<typeof RichField>>()
/**
 * Where the bar and the menu float: inside the window the text is in (Settings, a sheet), since a
 * modal window takes no clicks outside itself, else the page. A window that moves or scales (a
 * transform) holds what is fixed inside it, so positions are made relative to it.
 */
const host = shallowRef<HTMLElement | null>(null)
function at(x: number, y: number) {
  const h = host.value
  if (!h || h === document.body || getComputedStyle(h).transform === 'none')
    return { left: x, top: y }
  const r = h.getBoundingClientRect()
  return { left: x - r.left, top: y - r.top }
}

// ---------------------------------------------------------------- the bar over a selection

const bar = ref<{ left: number; top: number } | null>(null)
interface Tool {
  id: string
  icon: LucideIcon
  on: (e: Editor) => boolean
  run: (e: Editor) => void
}
const TOOLS: Tool[] = [
  {
    id: 'bold',
    icon: Bold,
    on: (e) => e.isActive('bold'),
    run: (e) => e.chain().focus().toggleBold().run(),
  },
  {
    id: 'italic',
    icon: Italic,
    on: (e) => e.isActive('italic'),
    run: (e) => e.chain().focus().toggleItalic().run(),
  },
  {
    id: 'heading',
    icon: Heading2,
    on: (e) => e.isActive('heading', { level: 2 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'subheading',
    icon: Heading3,
    on: (e) => e.isActive('heading', { level: 3 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'bullets',
    icon: List,
    on: (e) => e.isActive('bulletList'),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'numbers',
    icon: ListOrdered,
    on: (e) => e.isActive('orderedList'),
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'quote',
    icon: TextQuote,
    on: (e) => e.isActive('blockquote'),
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
]
/** Bumped on every editor change, so which tools are on is read again. */
const tick = ref(0)
const active = computed(() => {
  void tick.value
  const e = editor.value
  return new Set(e && !e.isDestroyed ? TOOLS.filter((x) => x.on(e)).map((x) => x.id) : [])
})

function place() {
  tick.value++
  const e = editor.value
  if (!e || e.isDestroyed || !e.isFocused || slash.value) return void (bar.value = null)
  const { from, to, empty } = e.state.selection
  if (empty || !e.state.doc.textBetween(from, to, ' ').trim()) return void (bar.value = null)
  const a = e.view.coordsAtPos(from)
  const b = e.view.coordsAtPos(to)
  const left = Math.max(8, Math.min((a.left + b.right) / 2, window.innerWidth - 8))
  bar.value = at(left, Math.min(a.top, b.top))
}

// ---------------------------------------------------------------- the / menu

interface Block {
  id: string
  icon: LucideIcon
  /** Words that find it besides its name, in every language. */
  also: string[]
  run: (e: Editor) => void
}
const BLOCKS: Block[] = [
  {
    id: 'heading',
    icon: Heading2,
    also: ['h2', 'title', 'titre', 'überschrift', 'título'],
    run: (e) => e.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: 'subheading',
    icon: Heading3,
    also: ['h3', 'sous-titre', 'subtítulo'],
    run: (e) => e.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: 'bullets',
    icon: List,
    also: ['list', 'liste', 'lista', 'ul'],
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'numbers',
    icon: ListOrdered,
    also: ['ol', 'numbered', 'numéros', 'nummer'],
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'quote',
    icon: TextQuote,
    also: ['citation', 'zitat', 'cita', 'blockquote'],
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'divider',
    icon: Minus,
    also: ['hr', 'line', 'ligne', 'linie', 'línea', 'separator', 'séparateur'],
    run: (e) => e.chain().focus().setHorizontalRule().run(),
  },
]
const slash = ref<SlashQuery | null>(null)
const slashAt = ref<{ left: number; top: number } | null>(null)
const pick = ref(0)
const fold = (s: string) => s.normalize('NFD').replace(ACCENTS, '').toLowerCase()
const found = computed(() => {
  const q = fold(slash.value?.query ?? '')
  if (!q) return BLOCKS
  return BLOCKS.filter((b) =>
    [t(`settings.skills.page.tools.${b.id}`), ...b.also].some((w) => fold(w).startsWith(q)),
  )
})
watch(found, () => (pick.value = 0))

function onSlash(q: SlashQuery | null) {
  slash.value = q
  const e = editor.value
  if (!q || !e || e.isDestroyed) return void (slashAt.value = null)
  const c = e.view.coordsAtPos(q.from)
  slashAt.value = at(Math.min(c.left, window.innerWidth - 228), c.bottom + 6)
  bar.value = null
}
function choose(b: Block | undefined) {
  const e = editor.value
  if (!b || !e || e.isDestroyed) return
  clearSlashQuery(e.view)
  b.run(e)
  slash.value = null
}
function onSlashKey(ev: KeyboardEvent): boolean {
  const list = found.value
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    if (!list.length) return false
    const n = list.length
    pick.value = (pick.value + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n
    return true
  }
  if (ev.key === 'Enter' || ev.key === 'Tab') {
    if (!list.length) return false
    choose(list[pick.value])
    return true
  }
  if (ev.key === 'Escape') {
    const e = editor.value
    if (e && !e.isDestroyed) closeSlashMenu(e.view)
    return true
  }
  return false
}
const extensions = [SlashMenu.configure({ onChange: onSlash, onKey: onSlashKey })]

// ---------------------------------------------------------------- the editor

function ready(e: Editor | null) {
  editor.value?.off('selectionUpdate', place)
  editor.value?.off('transaction', place)
  editor.value?.off('blur', hide)
  editor.value = e
  if (!e) return hide()
  host.value = e.view.dom.closest<HTMLElement>('[role="dialog"]') ?? document.body
  e.on('selectionUpdate', place)
  e.on('transaction', place)
  e.on('blur', hide)
}
function hide() {
  // A click on the bar keeps the focus in the text (mousedown is stopped), so blur means it left.
  bar.value = null
}
function onScroll() {
  if (bar.value) place()
  if (slash.value) onSlash(slash.value)
}
window.addEventListener('scroll', onScroll, true)
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll, true)
  ready(null)
})

defineExpose({ focus: (at?: 'start' | 'end') => field.value?.focus(at) })
</script>

<template>
  <div class="skill-text">
    <RichField
      ref="field"
      :model-value="props.modelValue"
      :label="label"
      :placeholder="placeholder"
      :testid="testid"
      :extensions="extensions"
      @update:model-value="(v: string) => emit('update:modelValue', v)"
      @ready="ready"
    />
    <Teleport v-if="host" :to="host">
      <div
        v-if="bar && editor"
        class="format-bar"
        role="toolbar"
        :aria-label="t('settings.skills.page.tools.label')"
        :style="{ left: `${bar.left}px`, top: `${bar.top}px` }"
        data-testid="skill-format-bar"
        @mousedown.prevent
      >
        <button
          v-for="x in TOOLS"
          :key="x.id"
          type="button"
          :class="{ on: active.has(x.id) }"
          :aria-pressed="active.has(x.id)"
          :aria-label="t(`settings.skills.page.tools.${x.id}`)"
          :title="t(`settings.skills.page.tools.${x.id}`)"
          @click="x.run(editor)"
        >
          <component :is="x.icon" :size="15" :stroke-width="1.9" aria-hidden="true" />
        </button>
      </div>
      <div
        v-if="slash && slashAt"
        class="shiro-menu slash-menu"
        role="listbox"
        :aria-label="t('settings.skills.page.tools.blocks')"
        :style="{ left: `${slashAt.left}px`, top: `${slashAt.top}px` }"
        data-testid="skill-slash-menu"
        @mousedown.prevent
      >
        <p v-if="!found.length" class="none">{{ t('settings.skills.page.tools.none') }}</p>
        <button
          v-for="(b, i) in found"
          :key="b.id"
          type="button"
          role="option"
          class="shiro-menu-item with-icon"
          :aria-selected="i === pick"
          :data-highlighted="i === pick ? '' : undefined"
          @mouseenter="pick = i"
          @click="choose(b)"
        >
          <component :is="b.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
          {{ t(`settings.skills.page.tools.${b.id}`) }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.skill-text {
  min-width: 0;
}
.format-bar {
  position: fixed;
  z-index: 62;
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-md);
  background: var(--ink);
  box-shadow: var(--shadow-float);
  transform: translate(-50%, calc(-100% - 8px));
}
.format-bar button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 28px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--on-ink);
  cursor: pointer;
}
.format-bar button:hover,
.format-bar button.on {
  background: color-mix(in srgb, var(--on-ink) 20%, transparent);
}
.format-bar button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.slash-menu {
  position: fixed;
  width: 220px;
}
.slash-menu .shiro-menu-item {
  width: 100%;
}
.none {
  margin: 0;
  padding: 6px 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
