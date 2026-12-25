<script setup lang="ts">
import {
  appHandles,
  appScreen,
  handleWho,
  SCREEN_KINDS,
  type AppHandle,
  type Entry,
} from '@shiro/core'
import { Plus, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorld } from '../../composables/useWorld'
import ShiroSelect from '../base/ShiroSelect.vue'

// An invented app (a Notebook entry of kind `app`, docs/write/screens.md): the kind of story screen
// it is for, and each character's handle on it. A post that names a character on this app fills in
// their handle; the Write block's app field offers the book's apps.
const props = defineProps<{ entry: Entry; editable: boolean }>()
const { t } = useI18n()
const w = useWorld()

const screen = computed(() => appScreen(props.entry) ?? '')
function setScreen(v: string) {
  void w.update(props.entry.id, { screen: v || undefined })
}

/** The rows as edited: kept here so a half-typed row is not lost to a re-read. */
const rows = ref<AppHandle[]>([])
watch(
  () => [props.entry.id, props.entry.data.handles],
  () => (rows.value = appHandles(props.entry).map((h) => ({ ...h, who: handleWho(h.who) }))),
  { immediate: true },
)
const characters = computed(() => w.entries.value.filter((e) => e.kind === 'character'))
/** A name the Notebook knows is kept as a link to its entry. */
function linkOf(name: string): string {
  const n = name.trim()
  const hit = characters.value.find((c) => c.name.toLocaleLowerCase() === n.toLocaleLowerCase())
  return hit ? `[[${hit.name}]]` : n
}
function save() {
  const handles = rows.value
    .filter((r) => r.who.trim() || r.handle.trim())
    .map((r) => ({ who: linkOf(r.who), handle: r.handle.trim() }))
  void w.update(props.entry.id, { handles: handles.length ? handles : undefined })
}
function addRow() {
  rows.value.push({ who: '', handle: '' })
}
function removeRow(i: number) {
  rows.value.splice(i, 1)
  save()
}
const listId = `app-people-${Math.random().toString(36).slice(2)}`
</script>

<template>
  <section class="app-details" data-testid="app-details">
    <label class="row">
      <span class="label">{{ t('world.app.screen') }}</span>
      <ShiroSelect
        :model-value="screen"
        name="app-screen"
        :disabled="!editable"
        @update:model-value="(v: string) => setScreen(v)"
      >
        <option value="">{{ t('world.app.anyScreen') }}</option>
        <option v-for="k in SCREEN_KINDS" :key="k" :value="k">{{ t(`screens.kinds.${k}`) }}</option>
      </ShiroSelect>
    </label>

    <div class="handles">
      <h3 class="kicker">{{ t('world.app.handles') }}</h3>
      <p class="hint">{{ t('world.app.handlesHint', { app: entry.name }) }}</p>
      <datalist :id="listId">
        <option v-for="c in characters" :key="c.id" :value="c.name" />
      </datalist>
      <div v-for="(r, i) in rows" :key="i" class="handle">
        <input
          v-model="r.who"
          type="text"
          :list="listId"
          :readonly="!editable"
          :placeholder="t('world.app.who')"
          :aria-label="t('world.app.who')"
          data-testid="app-handle-who"
          @change="save"
        />
        <input
          v-model="r.handle"
          type="text"
          :readonly="!editable"
          :placeholder="t('world.app.handle')"
          :aria-label="t('world.app.handle')"
          data-testid="app-handle"
          @change="save"
        />
        <button
          v-if="editable"
          type="button"
          class="icon"
          :aria-label="t('world.app.remove', { who: r.who || r.handle })"
          :title="t('world.app.remove', { who: r.who || r.handle })"
          @click="removeRow(i)"
        >
          <Trash2 :size="14" :stroke-width="1.8" />
        </button>
      </div>
      <button
        v-if="editable"
        type="button"
        class="add"
        data-testid="app-handle-add"
        @click="addRow"
      >
        <Plus :size="14" :stroke-width="1.8" />
        {{ t('world.app.add') }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.app-details {
  display: grid;
  gap: 20px;
  margin: 8px 0 24px;
}
.row {
  display: grid;
  grid-template-columns: 140px minmax(0, 260px);
  align-items: center;
  gap: 12px;
}
.label,
.hint {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.kicker {
  font: var(--type-ui-body-strong);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
  margin: 0 0 4px;
}
.handles {
  display: grid;
  gap: 8px;
}
.handle {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 28px;
  gap: 8px;
  align-items: center;
}
.handle input {
  font: var(--type-ui-body);
  color: var(--ink);
  background: var(--field, var(--sheet-sunken));
  border: 1px solid var(--field-edge, var(--line));
  border-radius: var(--radius-sm);
  padding: 6px 8px;
  min-width: 0;
}
.handle input:focus-visible,
.icon:focus-visible,
.add:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.icon,
.add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  background: none;
  border: 0;
  border-radius: var(--radius-sm);
  padding: 4px 6px;
  cursor: pointer;
  justify-self: start;
}
.icon:hover,
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
</style>
