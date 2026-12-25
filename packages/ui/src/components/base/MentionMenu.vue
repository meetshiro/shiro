<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useForYouStore } from '../../stores/forYou'
import { initialsOf, usePresenceStore } from '../../stores/presence'
import { pageRect } from '../../uiZoom'
import type { MentionTarget } from './mentionTarget'

// Tagging someone (notifications pick 3B): typing @ in a comment, a reply, a note or a card's
// description offers the people of the book (and Shiro, where Shiro answers). The pick is written
// as "@Name", which their For you finds. Attached to a textarea with its v-model, or to a
// RichField by its `mention`; arrows choose, Enter or Tab writes it, Escape lets the @ be.
const props = defineProps<{
  field: HTMLTextAreaElement | HTMLInputElement | MentionTarget | null | undefined
  /** Offer Shiro too: in comments, where @shiro gets an answer. */
  shiro?: boolean
}>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const presence = usePresenceStore()
const forYou = useForYouStore()

const query = ref<string | null>(null)
const from = ref(0)
const at = ref(0)
const place = ref<{ left: string; top: string } | null>(null)

const people = computed(() => {
  const me = new Set(forYou.me.map((n) => n.toLowerCase()))
  const names = [...new Set([...presence.people.values()].map((p) => p.name))].filter(
    (n) => !me.has(n.toLowerCase()),
  )
  const list = names.map((name) => ({
    name,
    colour: [...presence.people.values()].find((p) => p.name === name)?.colour ?? '',
  }))
  if (props.shiro) list.push({ name: 'Shiro', colour: '' })
  const q = (query.value ?? '').toLowerCase()
  return list
    .filter(
      (p) =>
        !q ||
        p.name
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.startsWith(q)) ||
        p.name.toLowerCase().startsWith(q),
    )
    .slice(0, 6)
})
const open = computed(() => query.value !== null && people.value.length > 0)

/** A text box, rather than a rich field, whose value is the text itself. */
const isBox = (f: typeof props.field): f is HTMLTextAreaElement | HTMLInputElement =>
  f instanceof HTMLElement
const elementOf = (f: typeof props.field) => (!f ? null : isBox(f) ? f : f.el)

function read() {
  const f = props.field
  if (!f) return
  const caret = isBox(f) ? (f.selectionStart ?? model.value.length) : 0
  const m = /(^|\s)@([\p{L}\p{M}\p{N}_-]*)$/u.exec(
    isBox(f) ? model.value.slice(0, caret) : f.before(),
  )
  if (!m) {
    query.value = null
    return
  }
  presence.loadPeople()
  query.value = m[2]!
  from.value = caret - m[2]!.length - 1
  at.value = 0
  const r = pageRect(elementOf(f)!)
  place.value = { left: `${Math.round(r.left)}px`, top: `${Math.round(r.bottom + 4)}px` }
}
function pick(name: string) {
  const f = props.field
  const tag = name === 'Shiro' ? '@shiro ' : `@${name} `
  // A rich field writes the name itself, as typed text, and its Markdown follows.
  if (f && !isBox(f)) {
    f.insert((query.value ?? '').length + 1, tag)
    query.value = null
    return
  }
  const el = f
  const caret = el?.selectionStart ?? model.value.length
  model.value = model.value.slice(0, from.value) + tag + model.value.slice(caret)
  query.value = null
  const end = from.value + tag.length
  requestAnimationFrame(() => {
    el?.focus()
    el?.setSelectionRange(end, end)
    // What saves as the writer types (a note, a card) hears it too.
    el?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function onKey(e: Event) {
  const k = e as KeyboardEvent
  // A rich field's last letter may not have been read yet (read waits a tick after typing), but
  // the editor holds it by the next key: read it now, so Enter picks with the whole name typed.
  if (open.value && !isBox(props.field)) read()
  if (!open.value) return
  if (k.key === 'ArrowDown' || k.key === 'ArrowUp') {
    const n = people.value.length
    at.value = (at.value + (k.key === 'ArrowDown' ? 1 : n - 1)) % n
  } else if (k.key === 'Enter' || k.key === 'Tab') pick(people.value[at.value]!.name)
  else if (k.key === 'Escape') query.value = null
  else return
  k.preventDefault()
  k.stopImmediatePropagation()
}
// A rich field takes in what was typed after the event (ProseMirror reads the page's changes then).
const onInput = () => (isBox(props.field) ? read() : setTimeout(read))
const onBlur = () => setTimeout(() => (query.value = null), 150)

// Listens on the field itself, in the capture phase, so its own Enter (send, save) waits.
let bound: HTMLElement | null = null
function bind(el: HTMLElement | null | undefined) {
  if (bound) {
    bound.removeEventListener('keydown', onKey, true)
    bound.removeEventListener('input', onInput)
    bound.removeEventListener('click', onInput)
    bound.removeEventListener('blur', onBlur)
  }
  bound = el ?? null
  if (!bound) return
  bound.addEventListener('keydown', onKey, true)
  bound.addEventListener('input', onInput)
  bound.addEventListener('click', onInput)
  bound.addEventListener('blur', onBlur)
}
onMounted(() => bind(elementOf(props.field)))
watch(
  () => elementOf(props.field),
  (el) => bind(el),
)
onBeforeUnmount(() => bind(null))
defineExpose({ open } as { open: Ref<boolean> })
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && place"
      class="mention-menu shiro-menu"
      role="listbox"
      :aria-label="t('forYou.tagPeople')"
      :style="place"
      data-testid="mention-menu"
    >
      <button
        v-for="(p, i) in people"
        :key="p.name"
        type="button"
        class="shiro-menu-item"
        role="option"
        :aria-selected="i === at"
        :data-highlighted="i === at ? '' : undefined"
        @mousedown.prevent="pick(p.name)"
      >
        <span
          class="face"
          :class="{ shiro: p.name === 'Shiro' }"
          :style="p.colour ? { background: p.colour } : undefined"
          aria-hidden="true"
          >{{ initialsOf(p.name).slice(0, 1) }}</span
        >{{ p.name }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.mention-menu {
  position: fixed;
  z-index: 60;
  min-width: 200px;
}
.shiro-menu-item {
  width: 100%;
  border: 0;
  background: none;
  text-align: left;
}
.face {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-right: 8px;
  border-radius: 50%;
  background: var(--ink-muted);
  color: var(--sheet);
  font: var(--type-ui-label);
  font-size: 10px;
}
.face.shiro {
  background: var(--ai-soft);
  color: var(--ai);
}
</style>
