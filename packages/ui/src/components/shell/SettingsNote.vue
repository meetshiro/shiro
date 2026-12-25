<script setup lang="ts">
/**
 * Something Shiro needs set up first, said where the writer meets it, with the one button that
 * opens the place in Settings that sets it up. The sentence says what is missing and leaves the
 * path out; the button names the page as Settings' menu does ("Open Local models"), so every way
 * into Settings reads the same. Boxed where the writer is about to act (above a message box),
 * inline under a field or in a line of text. ModelNote is this, for a model.
 */
import { Info } from 'lucide-vue-next'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenSettings, type SettingsPlace } from '../../composables/useOpenSettings'

const props = defineProps<{
  /** What is missing, in a sentence of its own. */
  text: string
  /** Where it is set up. */
  place: SettingsPlace
  /** The page's name, when it is not one of the You dialog's sections (a book setting). */
  page?: string
  /** Where the writer is about to use it: it has to be seen, not come across. */
  boxed?: boolean
  icon?: Component
  /** `alert` when it answers something the writer just tried. */
  role?: 'status' | 'alert'
}>()
const emit = defineEmits<{ settings: [] }>()

const { t, te } = useI18n()
const openSettings = useOpenSettings()

const label = computed(() => {
  const key = `settings.sections.${props.place.section}`
  const page = props.page ?? (te(key) ? t(key) : null)
  return page ? t('settings.openPage', { page }) : t('settings.openSettings')
})

function open() {
  emit('settings')
  void openSettings(props.place)
}
</script>

<template>
  <span
    class="settings-note"
    :class="{ boxed }"
    :role="role ?? 'status'"
    data-testid="settings-note"
  >
    <component :is="icon ?? Info" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="say">{{ text }}</span>
    <button
      type="button"
      :class="boxed ? 'shiro-button small primary' : 'act'"
      data-testid="settings-note-open"
      @click="open"
    >
      {{ label }}
    </button>
  </span>
</template>

<style scoped>
.settings-note {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 2px 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.settings-note svg {
  flex: none;
  margin-top: 2px;
}
.settings-note.boxed {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 10px;
  padding: 10px 12px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--warning) 10%, var(--sheet));
  color: var(--ink);
  font: var(--type-ui-body);
}
.settings-note.boxed svg {
  margin-top: 3px;
}
.settings-note.boxed .say {
  text-wrap: pretty;
}
.settings-note.boxed button {
  grid-column: 2;
  justify-self: start;
}
.say {
  flex: 1 1 12em;
}
.act {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
</style>
